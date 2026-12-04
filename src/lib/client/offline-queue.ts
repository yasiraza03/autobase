"use client";

/**
 * Offline POS queue (IndexedDB).
 *
 * Every POS sale is written here first with a client-generated idempotency
 * key, then posted to /api/v1/sales. If the network or server is unavailable
 * the sale stays "pending" and is retried; the server deduplicates by key, so
 * retries can never create duplicates. Sales the server rejects are kept as
 * "failed" for a person to review — nothing is dropped silently.
 */

export type QueuedSaleStatus = "pending" | "syncing" | "synced" | "failed";

export type QueuedSale = {
  idempotencyKey: string;
  tenantId: string;
  warehouseId: string;
  payload: Record<string, unknown>;
  summary: { items: number; total: string; customer?: string | null };
  createdAt: string;
  status: QueuedSaleStatus;
  attempts: number;
  lastError?: string | null;
  saleId?: string | null;
  saleNumber?: string | null;
  stockConflict?: boolean;
  syncedAt?: string | null;
  /** Rung up while the server was unreachable: synced with X-Offline. */
  offline: boolean;
};

export type CatalogSnapshot = { key: string; savedAt: string; products: unknown[]; methods: unknown[] };

const DB_NAME = "autobase-pos";
const VERSION = 1;
const SALES = "sales";
const CATALOG = "catalog";
const CHANNEL = "autobase-pos-queue";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SALES)) {
        const s = db.createObjectStore(SALES, { keyPath: "idempotencyKey" });
        s.createIndex("status", "status");
        s.createIndex("tenantId", "tenantId");
      }
      if (!db.objectStoreNames.contains(CATALOG)) db.createObjectStore(CATALOG, { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  return new Promise<T | undefined>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const r = fn(t.objectStore(store));
    t.oncomplete = () => {
      db.close();
      resolve(r ? r.result : undefined);
    };
    t.onerror = () => {
      db.close();
      reject(t.error);
    };
    t.onabort = () => {
      db.close();
      reject(t.error);
    };
  });
}

function notify() {
  try {
    const bc = new BroadcastChannel(CHANNEL);
    bc.postMessage("changed");
    bc.close();
  } catch {
    // BroadcastChannel unsupported: same-tab listeners still get the event below.
  }
  window.dispatchEvent(new Event(CHANNEL));
}

export function subscribeQueue(cb: () => void): () => void {
  let bc: BroadcastChannel | null = null;
  try {
    bc = new BroadcastChannel(CHANNEL);
    bc.onmessage = cb;
  } catch {
    bc = null;
  }
  window.addEventListener(CHANNEL, cb);
  return () => {
    bc?.close();
    window.removeEventListener(CHANNEL, cb);
  };
}

export async function enqueueSale(sale: Omit<QueuedSale, "status" | "attempts" | "createdAt" | "offline">): Promise<QueuedSale> {
  const row: QueuedSale = { ...sale, status: "pending", attempts: 0, createdAt: new Date().toISOString(), offline: !navigator.onLine };
  await tx(SALES, "readwrite", (s) => s.put(row));
  notify();
  return row;
}

type ServerSale = { id: string; number: string; total: string; paidTotal: string; stockConflict: boolean; origin: string };
export type SubmitOutcome =
  | { kind: "synced"; sale: ServerSale }
  | { kind: "rejected"; message: string; fieldErrors?: Record<string, string[]> }
  | { kind: "queued"; reason: string };

/**
 * Write the sale to the device queue first (so a crash can't lose it), then
 * try to post it right away. A definite rejection removes it from the queue
 * and is shown to the cashier, who still has the cart; a network failure
 * keeps it queued as an offline sale.
 */
export async function submitSale(sale: Omit<QueuedSale, "status" | "attempts" | "createdAt" | "offline">): Promise<SubmitOutcome> {
  const row = await enqueueSale(sale);
  if (row.offline) return { kind: "queued", reason: "You're offline." };
  try {
    const res = await fetch("/api/v1/sales", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...row.payload, tenantId: row.tenantId, idempotencyKey: row.idempotencyKey }),
    });
    const json = (await res.json().catch(() => null)) as { data?: { sale: ServerSale }; error?: { message: string; fieldErrors?: Record<string, string[]> } } | null;
    if (res.ok && json?.data) {
      await update(row.idempotencyKey, { status: "synced", saleId: json.data.sale.id, saleNumber: json.data.sale.number, stockConflict: json.data.sale.stockConflict, syncedAt: new Date().toISOString(), attempts: 1 });
      return { kind: "synced", sale: json.data.sale };
    }
    if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
      await removeQueuedSale(row.idempotencyKey);
      return { kind: "rejected", message: json?.error?.message ?? `The server refused this sale (${res.status}).`, fieldErrors: json?.error?.fieldErrors };
    }
    await update(row.idempotencyKey, { offline: true, attempts: 1, lastError: json?.error?.message ?? `Server unavailable (${res.status})` });
    return { kind: "queued", reason: "The server is unavailable." };
  } catch {
    await update(row.idempotencyKey, { offline: true, attempts: 1, lastError: "Network unavailable" });
    return { kind: "queued", reason: "The connection dropped." };
  }
}

export async function listQueuedSales(): Promise<QueuedSale[]> {
  const rows = (await tx<QueuedSale[]>(SALES, "readonly", (s) => s.getAll())) ?? [];
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function pendingSaleCount(): Promise<number> {
  const rows = await listQueuedSales();
  return rows.filter((r) => r.status === "pending" || r.status === "syncing" || r.status === "failed").length;
}

async function update(key: string, patch: Partial<QueuedSale>) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(SALES, "readwrite");
    const store = t.objectStore(SALES);
    const get = store.get(key);
    get.onsuccess = () => {
      if (get.result) store.put({ ...get.result, ...patch });
    };
    t.oncomplete = () => {
      db.close();
      resolve();
    };
    t.onerror = () => {
      db.close();
      reject(t.error);
    };
  });
  notify();
}

/** Remove a reviewed record from this device (only synced or failed-and-reviewed sales). */
export async function removeQueuedSale(key: string): Promise<void> {
  await tx(SALES, "readwrite", (s) => s.delete(key));
  notify();
}

export async function retryQueuedSale(key: string): Promise<void> {
  await update(key, { status: "pending", lastError: null });
}

type SyncOutcome = { synced: number; failed: number; remaining: number };
let syncing: Promise<SyncOutcome> | null = null;

/** Push pending sales for the current business. Safe to call repeatedly. */
export function syncQueue(tenantId: string): Promise<SyncOutcome> {
  if (syncing) return syncing;
  syncing = (async () => {
    let synced = 0;
    let failed = 0;
    const rows = (await listQueuedSales()).filter((r) => r.tenantId === tenantId && (r.status === "pending" || r.status === "syncing")).reverse();
    for (const row of rows) {
      if (!navigator.onLine) break;
      await update(row.idempotencyKey, { status: "syncing", attempts: row.attempts + 1 });
      try {
        const res = await fetch("/api/v1/sales", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(row.offline ? { "X-Offline": "1" } : {}) },
          body: JSON.stringify({ ...row.payload, tenantId: row.tenantId, idempotencyKey: row.idempotencyKey, ...(row.offline ? { clientCreatedAt: row.createdAt } : {}) }),
        });
        const json = (await res.json().catch(() => null)) as { data?: { sale: { id: string; number: string; stockConflict: boolean } }; error?: { message: string } } | null;
        if (res.ok && json?.data) {
          await update(row.idempotencyKey, { status: "synced", saleId: json.data.sale.id, saleNumber: json.data.sale.number, stockConflict: json.data.sale.stockConflict, syncedAt: new Date().toISOString(), lastError: null });
          synced++;
        } else if (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 408 && res.status !== 429) {
          // The server understood and refused it: keep it for review, don't retry blindly.
          await update(row.idempotencyKey, { status: "failed", lastError: json?.error?.message ?? `Rejected (${res.status})` });
          failed++;
        } else {
          await update(row.idempotencyKey, { status: "pending", lastError: json?.error?.message ?? `Server unavailable (${res.status})` });
          if (res.status === 401) break; // signed out: stop until the user signs in again
        }
      } catch {
        await update(row.idempotencyKey, { status: "pending", lastError: "Network unavailable" });
        break;
      }
    }
    const remaining = (await listQueuedSales()).filter((r) => r.tenantId === tenantId && r.status === "pending").length;
    return { synced, failed, remaining };
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

export async function saveCatalogSnapshot(snapshot: CatalogSnapshot): Promise<void> {
  await tx(CATALOG, "readwrite", (s) => s.put(snapshot));
}

export async function loadCatalogSnapshot(key: string): Promise<CatalogSnapshot | undefined> {
  return tx<CatalogSnapshot>(CATALOG, "readonly", (s) => s.get(key));
}
