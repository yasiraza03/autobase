"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, CloudOff, Loader2, Minus, Plus, Printer, RefreshCw, ScanLine, Search, Trash2, UserRound, X } from "lucide-react";
import { cn, normalizePartNumber } from "@/lib/text";
import { formatMoney, fromMinor, toMinor } from "@/lib/money";
import { priceLines } from "@/lib/pricing";
import { isAppError } from "@/lib/errors";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/msg";
import { VoiceButton } from "@/components/ui/voice-button";
import { loadCatalogSnapshot, saveCatalogSnapshot, submitSale, subscribeQueue, syncQueue, pendingSaleCount } from "@/lib/client/offline-queue";

type CatalogProduct = { id: string; sku: string; name: string; barcode: string | null; oemNumber: string | null; retailPrice: string; wholesalePrice: string | null; taxRateBps: number; unit: string; onHand: number };
type Method = { id: string; name: string; kind: string };
type Customer = { id: string; name: string; phone: string | null; type: string };
type Catalog = { products: CatalogProduct[]; methods: Method[]; customers: Customer[]; savedAt: string; source: "live" | "device" };
type CartLine = { productId: string; sku: string; name: string; qty: number; retailPrice: string; wholesalePrice: string | null; taxRateBps: number; onHand: number; unitPrice: string; discount: string };
type Payment = { methodId: string; amount: string };
type Result = { kind: "synced"; number: string; id: string; total: string; stockConflict: boolean } | { kind: "queued"; reason: string; key: string; total: string } | null;

export type PosProps = {
  tenantId: string;
  warehouses: { id: string; name: string }[];
  canDiscount: boolean;
  canCustomers: boolean;
  pricingMode: "retail" | "wholesale" | "both";
  userName: string;
};

const isMoney = (v: string) => /^\d{1,12}(\.\d{1,2})?$/.test(v.replace(/,/g, "").trim());
const money = (v: string | bigint) => formatMoney(typeof v === "bigint" ? fromMinor(v) : v);

/** Keeps a date or code left-to-right when it sits inside a translated (possibly Urdu) sentence. */
const ltr = (s: string) => `\u2066${s}\u2069`;

const TIER_LABELS: Record<"retail" | "wholesale", string> = { retail: msg("Retail"), wholesale: msg("Wholesale") };
const CUSTOMER_TYPE_LABELS: Record<string, string> = { retail: msg("Retail"), mechanic: msg("Mechanic"), workshop: msg("Workshop"), wholesale: msg("Wholesale"), fleet: msg("Fleet") };
const CATALOG_UNAVAILABLE = msg("Can't load your items, and none are saved on this device yet. Connect to the internet once, so you can sell without internet later.");
/**
 * Fixed English reasons the offline queue returns (src/lib/client/offline-queue.ts).
 * They are kept in English and translated when shown.
 */
msg("No internet.");
msg("Autobase can't be reached right now.");
msg("The internet connection broke.");

export function Pos({ tenantId, warehouses, canDiscount, canCustomers, pricingMode, userName }: PosProps) {
  const t = useT();
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selected, setSelected] = useState(0);
  const [tier, setTier] = useState<"retail" | "wholesale">(pricingMode === "wholesale" ? "wholesale" : "retail");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerOpen, setCustomerOpen] = useState(false);
  const [orderDiscount, setOrderDiscount] = useState("");
  const [payments, setPayments] = useState<Payment[]>([]);
  const [autoPay, setAutoPay] = useState(true);
  const [tendered, setTendered] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result>(null);
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);
  const payRef = useRef<HTMLInputElement>(null);
  const customerRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);
  const lastAttempt = useRef<{ payload: string; key: string } | null>(null);

  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ block: "nearest" });
  }, [result]);

  // Restore last warehouse on this device.
  useEffect(() => {
    const saved = localStorage.getItem(`pos:wh:${tenantId}`);
    // Device storage only exists after hydration, so this can't be initial state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved && warehouses.some((w) => w.id === saved)) setWarehouseId(saved);
  }, [tenantId, warehouses]);

  // Default payment method once methods are known (cash first).
  const defaultPayment = useCallback((methods: Catalog["methods"]) => {
    if (!methods.length) return;
    setPayments((prev) => (prev.length ? prev : [{ methodId: (methods.find((m) => m.kind === "cash") ?? methods[0]).id, amount: "" }]));
  }, []);

  const loadCatalog = useCallback(async () => {
    if (!warehouseId) return;
    setLoadingCatalog(true);
    const key = `${tenantId}:${warehouseId}`;
    try {
      const res = await fetch(`/api/v1/pos/catalog?warehouseId=${warehouseId}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`Catalog request failed (${res.status})`);
      const json = (await res.json()) as { data: Omit<Catalog, "source"> };
      setCatalog({ ...json.data, source: "live" });
      defaultPayment(json.data.methods);
      setCatalogError(null);
      await saveCatalogSnapshot({ key, savedAt: json.data.savedAt, products: json.data.products, methods: json.data.methods, customers: json.data.customers } as Parameters<typeof saveCatalogSnapshot>[0]);
    } catch {
      const snap = (await loadCatalogSnapshot(key).catch(() => undefined)) as (Omit<Catalog, "source"> & { key: string }) | undefined;
      if (snap) {
        setCatalog({ products: snap.products, methods: snap.methods, customers: snap.customers ?? [], savedAt: snap.savedAt, source: "device" });
        defaultPayment(snap.methods);
        setCatalogError(null);
      } else {
        setCatalogError(CATALOG_UNAVAILABLE);
      }
    } finally {
      setLoadingCatalog(false);
    }
  }, [tenantId, warehouseId, defaultPayment]);

  useEffect(() => {
    if (warehouseId) localStorage.setItem(`pos:wh:${tenantId}`, warehouseId);
    // Fetching the catalog is the external sync; it flips the loading flag as it starts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadCatalog();
  }, [loadCatalog, tenantId, warehouseId]);

  // Background sync of queued sales.
  useEffect(() => {
    const refreshCount = () => pendingSaleCount().then(setPending, () => undefined);
    const sync = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) syncQueue(tenantId).then(refreshCount, refreshCount);
    };
    sync();
    refreshCount();
    const id = setInterval(sync, 30_000);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    const unsub = subscribeQueue(refreshCount);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      unsub();
    };
  }, [tenantId]);


  const results = useMemo(() => {
    if (!catalog) return [];
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const norm = normalizePartNumber(query);
    const words = q.split(/\s+/);
    const scored: { p: CatalogProduct; score: number }[] = [];
    for (const p of catalog.products) {
      let score = 0;
      if (p.barcode && p.barcode === query.trim()) score = 100;
      else if (p.sku.toLowerCase() === q) score = 90;
      else if (norm && p.oemNumber && normalizePartNumber(p.oemNumber) === norm) score = 80;
      else if (p.sku.toLowerCase().startsWith(q)) score = 60;
      else if (norm.length >= 3 && p.oemNumber && normalizePartNumber(p.oemNumber).includes(norm)) score = 50;
      else {
        const hay = `${p.name} ${p.sku}`.toLowerCase();
        if (words.every((w) => hay.includes(w))) score = 30 + (p.name.toLowerCase().startsWith(words[0]) ? 5 : 0);
      }
      if (score) scored.push({ p, score });
    }
    return scored.sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name)).slice(0, 30).map((x) => x.p);
  }, [catalog, query]);

  const listPrice = useCallback((l: Pick<CartLine, "retailPrice" | "wholesalePrice">) => (tier === "wholesale" && l.wholesalePrice !== null ? l.wholesalePrice : l.retailPrice), [tier]);

  const addProduct = useCallback(
    (p: CatalogProduct) => {
      setCart((c) => {
        const i = c.findIndex((l) => l.productId === p.id);
        if (i >= 0) {
          setSelected(i);
          return c.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l));
        }
        setSelected(c.length);
        return [...c, { productId: p.id, sku: p.sku, name: p.name, qty: 1, retailPrice: p.retailPrice, wholesalePrice: p.wholesalePrice, taxRateBps: p.taxRateBps, onHand: p.onHand, unitPrice: "", discount: "" }];
      });
      setQuery("");
      setCursor(0);
      setError(null);
      setResult(null);
      searchRef.current?.focus();
    },
    [],
  );

  const totals = useMemo(() => {
    if (cart.length === 0) return { ok: true as const, subtotal: BigInt(0), discount: BigInt(0), tax: BigInt(0), total: BigInt(0), lineTotals: [] as bigint[] };
    try {
      const priced = priceLines(
        cart.map((l) => ({
          productId: l.productId,
          sku: l.sku,
          description: l.name,
          qty: l.qty,
          unitPrice: toMinor(l.unitPrice && isMoney(l.unitPrice) ? l.unitPrice : listPrice(l)),
          discount: l.discount && isMoney(l.discount) ? toMinor(l.discount) : BigInt(0),
          taxRateBps: l.taxRateBps,
          minStock: 0,
        })),
        orderDiscount && isMoney(orderDiscount) ? toMinor(orderDiscount) : BigInt(0),
      );
      return { ok: true as const, subtotal: priced.subtotal, discount: priced.discountTotal, tax: priced.taxTotal, total: priced.total, lineTotals: priced.lines.map((l) => l.lineTotal) };
    } catch (e) {
      return { ok: false as const, message: e instanceof Error ? e.message : msg("Check discounts."), params: isAppError(e) ? e.params : undefined };
    }
  }, [cart, orderDiscount, listPrice]);

  const total = totals.ok ? totals.total : BigInt(0);
  const effectivePayments = autoPay && payments.length === 1 ? [{ ...payments[0], amount: fromMinor(total) }] : payments;
  const paid = effectivePayments.reduce((a, p) => a + (isMoney(p.amount) ? toMinor(p.amount) : BigInt(0)), BigInt(0));
  const cashPaid = effectivePayments.filter((p) => catalog?.methods.some((m) => m.id === p.methodId && m.kind === "cash")).reduce((a, p) => a + (isMoney(p.amount) ? toMinor(p.amount) : BigInt(0)), BigInt(0));
  const invalidAmounts = cart.some((l) => (l.unitPrice !== "" && !isMoney(l.unitPrice)) || (l.discount !== "" && !isMoney(l.discount))) || (orderDiscount !== "" && !isMoney(orderDiscount)) || effectivePayments.some((p) => p.amount !== "" && !isMoney(p.amount));
  const remaining = total - paid;
  const change = tendered && isMoney(tendered) ? toMinor(tendered) - cashPaid : null;
  const oversold = cart.filter((l) => l.qty > l.onHand);

  const reset = () => {
    setCart([]);
    setCustomer(null);
    setOrderDiscount("");
    setNotes("");
    setTendered("");
    setPayments(catalog?.methods.length ? [{ methodId: (catalog.methods.find((m) => m.kind === "cash") ?? catalog.methods[0]).id, amount: "" }] : []);
    setAutoPay(true);
    setCustomerQuery("");
    setTier(pricingMode === "wholesale" ? "wholesale" : "retail");
    setError(null);
    setSelected(0);
  };

  const complete = useCallback(async () => {
    if (submittingRef.current || cart.length === 0 || !totals.ok || invalidAmounts) return;
    if (paid > total) return setError(t("Paid is more than the bill. Enter only the bill amount and give the rest back as change."));
    if (!customer && paid < total) return setError(t("A walk-in customer must pay the full bill. To put the rest on udhaar, choose a customer first."));
    setSubmitting(true);
    submittingRef.current = true;
    setError(null);
    const payload = {
      warehouseId,
      customerId: customer?.id ?? null,
      priceTier: tier,
      items: cart.map((l) => ({ productId: l.productId, qty: l.qty, ...(l.unitPrice && isMoney(l.unitPrice) ? { unitPrice: l.unitPrice } : {}), ...(l.discount && isMoney(l.discount) && toMinor(l.discount) > BigInt(0) ? { discount: l.discount } : {}) })),
      ...(orderDiscount && isMoney(orderDiscount) && toMinor(orderDiscount) > BigInt(0) ? { orderDiscount } : {}),
      payments: effectivePayments.filter((p) => isMoney(p.amount) && toMinor(p.amount) > BigInt(0)).map((p) => ({ methodId: p.methodId, amount: p.amount })),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    const fingerprint = JSON.stringify(payload);
    if (lastAttempt.current?.payload !== fingerprint) lastAttempt.current = { payload: fingerprint, key: crypto.randomUUID() };
    const key = lastAttempt.current.key;
    let outcome: Awaited<ReturnType<typeof submitSale>>;
    try {
      outcome = await submitSale({ idempotencyKey: key, tenantId, warehouseId, payload, summary: { items: cart.reduce((a, l) => a + l.qty, 0), total: fromMinor(total), customer: customer?.name ?? null } });
    } catch {
      setError(t("We couldn't finish saving. Your bill is still here. Check Sales not sent yet, then try again."));
      return;
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
    lastAttempt.current = null;
    if (outcome.kind === "rejected") {
      setError(t(outcome.message) + (outcome.fieldErrors ? " " + Object.values(outcome.fieldErrors).flat().map((m) => t(m)).join(" ") : ""));
      return;
    }
    // Reflect the sale in local stock so the next sale sees it.
    setCatalog((c) => (c ? { ...c, products: c.products.map((p) => { const l = cart.find((x) => x.productId === p.id); return l ? { ...p, onHand: p.onHand - l.qty } : p; }) } : c));
    setResult(outcome.kind === "synced" ? { kind: "synced", number: outcome.sale.number, id: outcome.sale.id, total: outcome.sale.total, stockConflict: outcome.sale.stockConflict } : { kind: "queued", reason: outcome.reason, key, total: fromMinor(total) });
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, totals, invalidAmounts, paid, total, customer, warehouseId, tier, orderDiscount, effectivePayments, notes, tenantId, t]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const inInput = el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT";
      if (e.key === "F3" || (e.key === "/" && !inInput)) { e.preventDefault(); searchRef.current?.focus(); }
      else if (e.key === "F4" && canCustomers) { e.preventDefault(); setCustomerOpen(true); setTimeout(() => customerRef.current?.focus(), 0); }
      else if (e.key === "F6" && pricingMode === "both") { e.preventDefault(); setTier((x) => (x === "retail" ? "wholesale" : "retail")); }
      else if (e.key === "F8") { e.preventDefault(); payRef.current?.focus(); payRef.current?.select(); }
      else if (e.key === "F9" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); complete(); }
      else if (!inInput && cart.length) {
        if (e.key === "+" || e.key === "=") setCart((c) => c.map((l, i) => (i === selected ? { ...l, qty: l.qty + 1 } : l)));
        else if (e.key === "-") setCart((c) => c.map((l, i) => (i === selected ? { ...l, qty: Math.max(1, l.qty - 1) } : l)));
        else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); setCart((c) => c.filter((_, i) => i !== selected)); setSelected((s) => Math.max(0, s - 1)); }
        else if (e.key === "ArrowDown") setSelected((s) => Math.min(cart.length - 1, s + 1));
        else if (e.key === "ArrowUp") setSelected((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cart.length, selected, complete, canCustomers, pricingMode]);

  const customerMatches = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    const list = catalog?.customers ?? [];
    return (q ? list.filter((c) => c.name.toLowerCase().includes(q) || (c.phone ?? "").replace(/\D/g, "").includes(q.replace(/\D/g, "") || "~")) : list).slice(0, 8);
  }, [catalog, customerQuery]);

  const updateLine = (i: number, patch: Partial<CartLine>) => setCart((c) => c.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <fieldset disabled={submitting} aria-label={t("Sell")} className="m-0 grid min-h-[calc(100dvh-3.5rem)] min-w-0 grid-cols-1 border-0 p-0 pb-40 lg:h-[calc(100dvh-3.5rem)] lg:grid-cols-[minmax(0,1fr)_400px] lg:pb-0">
      {/* Left: search and cart */}
      <section className="flex min-h-0 min-w-0 flex-col border-b border-border lg:border-b-0 lg:border-e">
        <div className="border-b border-border bg-surface p-3">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <ScanLine className="pointer-events-none absolute start-3 top-3 h-5 w-5 text-subtle" />
              <input
                ref={searchRef}
                autoFocus
                value={query}
                onChange={(e) => { setQuery(e.target.value); setCursor(0); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); const pick = results[cursor]; if (pick) addProduct(pick); }
                  else if (e.key === "ArrowDown" && results.length) { e.preventDefault(); setCursor((c) => Math.min(results.length - 1, c + 1)); }
                  else if (e.key === "ArrowUp" && results.length) { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
                  else if (e.key === "Escape") setQuery("");
                }}
                placeholder={t("Search or scan item")}
                className="h-11 w-full rounded-xl border border-border bg-surface-2 ps-11 pe-3 text-[15px] placeholder:text-subtle focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/20"
                aria-label={t("Search or scan item")}
                disabled={!catalog}
              />
            </div>
            <VoiceButton onText={(text) => { setQuery(text); setCursor(0); }} disabled={!catalog} />
            {warehouses.length > 1 ? <select value={warehouseId} onChange={(e) => { setWarehouseId(e.target.value); setCart([]); }} className="h-11 max-w-[35%] rounded-xl border border-border bg-surface px-3 text-sm" aria-label={t("Sell from store or godown")}>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select> : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-subtle">
            {loadingCatalog ? <span className="flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> {t("Loading items…")}</span> : catalog ? (
              <span className={cn("flex items-center gap-1", catalog.source === "device" && "text-warning")}>
                {catalog.source === "device" ? <CloudOff className="h-3 w-3" /> : null}
                {t("{n} items", { n: catalog.products.length.toLocaleString() })} · {catalog.source === "device" ? t("saved on this device {date}", { date: ltr(new Date(catalog.savedAt).toLocaleString()) }) : t("stock is up to date")}
              </span>
            ) : null}
            <button onClick={loadCatalog} className="flex items-center gap-1 hover:text-fg"><RefreshCw className="h-3 w-3" /> {t("Refresh")}</button>
            {!online ? <span className="flex items-center gap-1 font-medium text-warning"><CloudOff className="h-3 w-3" /> {t("No internet. Sales are saved here and sent later.")}</span> : null}
            {pending > 0 ? <Link href="/pos/sync" className="font-medium text-warning hover:underline">{pending === 1 ? t("1 sale not sent yet") : t("{n} sales not sent yet", { n: pending })}</Link> : null}
            <span className="ms-auto hidden xl:inline">{t("Keys: F3 search · F4 customer · F8 paid · F9 complete sale · +/− quantity · Del remove")}</span>
          </div>
          {catalogError ? <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(catalogError)}</p> : null}
        </div>

        {query.trim() ? (
          <ul className="max-h-[50dvh] min-h-0 flex-1 overflow-y-auto p-2 scrollbar-thin lg:max-h-none" role="listbox" aria-label={t("Search results")}>
            {results.length === 0 ? <li className="px-4 py-10 text-center text-sm text-subtle">{t("Nothing found for “{query}”. Check the part number, or try Find a part.", { query })}</li> : null}
            {results.map((p, i) => (
              <li key={p.id}>
                <button onClick={() => addProduct(p)} onMouseEnter={() => setCursor(i)} className={cn("flex min-h-16 w-full items-center gap-2 rounded-xl px-3 py-3 text-start sm:gap-4", i === cursor ? "bg-accent-soft" : "hover:bg-surface-2")} role="option" aria-selected={i === cursor}>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="block truncate font-mono text-xs text-subtle">{p.sku}{p.oemNumber ? ` · OEM ${p.oemNumber}` : ""}{p.barcode ? ` · ${p.barcode}` : ""}</span></span>
                  <span className={cn("tabular text-sm", p.onHand <= 0 ? "text-danger" : "text-muted")}>{p.onHand} {p.unit}</span>
                  <span dir="ltr" className="tabular shrink-0 text-end font-semibold sm:w-28">{money(tier === "wholesale" && p.wholesalePrice ? p.wholesalePrice : p.retailPrice)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="min-h-0 flex-1 lg:overflow-y-auto scrollbar-thin">
            {result ? <div ref={resultRef}><ResultBanner result={result} onDismiss={() => setResult(null)} /></div> : null}
            {cart.length === 0 ? (
              <div className="flex min-h-40 flex-col items-center justify-center p-6 text-center text-[15px] text-subtle lg:h-full lg:p-10">
                <Search className="mb-3 h-8 w-8" />
                <p className="font-medium text-muted">{t("Search or scan an item to start a bill")}</p>
                <p className="mt-1">{t("A barcode scanner works right in the search box.")}</p>
              </div>
            ) : (
              <>
              <ul className="divide-y divide-border lg:hidden" aria-label={t("Items on this bill")}>
                {cart.map((l, i) => (
                  <li key={l.productId} className="space-y-3 p-4">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-semibold">{l.name}</p>
                        <p className="font-mono text-xs text-subtle">{l.sku}</p>
                        {l.onHand < l.qty ? <p className="mt-1 flex items-center gap-1 text-sm text-warning"><AlertTriangle className="h-4 w-4" />{t("stock shows only {n}", { n: l.onHand })}</p> : null}
                      </div>
                      <button onClick={() => setCart((c) => c.filter((_, j) => j !== i))} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border text-muted hover:bg-danger-soft hover:text-danger" aria-label={t("Remove {sku}", { sku: l.sku })}><Trash2 className="h-5 w-5" /></button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-1">
                        <button onClick={() => updateLine(i, { qty: Math.max(1, l.qty - 1) })} className="flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-surface hover:bg-surface-2" aria-label={t("Decrease quantity")}><Minus className="h-5 w-5" /></button>
                        <input value={l.qty} onChange={(e) => updateLine(i, { qty: Math.max(1, Math.floor(Number(e.target.value) || 1)) })} className="h-11 w-14 rounded-lg border border-border bg-surface text-center text-base tabular" aria-label={t("Quantity of {sku}", { sku: l.sku })} inputMode="numeric" dir="ltr" />
                        <button onClick={() => updateLine(i, { qty: l.qty + 1 })} className="flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-surface hover:bg-surface-2" aria-label={t("Increase quantity")}><Plus className="h-5 w-5" /></button>
                      </div>
                      <div className="text-end">
                        <p dir="ltr" className="tabular text-lg font-semibold">{totals.ok && totals.lineTotals[i] !== undefined ? money(totals.lineTotals[i]) : "—"}</p>
                        <p className="text-sm text-muted">{t("Each {amount}", { amount: money(l.unitPrice && isMoney(l.unitPrice) ? l.unitPrice : listPrice(l)) })}</p>
                      </div>
                    </div>
                    {canDiscount ? <details>
                      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-muted">{t("Change price or discount")}</summary>
                      <div className="mt-2 grid grid-cols-2 gap-3">
                        <label className="space-y-1 text-sm"><span>{t("Price each")}</span><input value={l.unitPrice} placeholder={Number(listPrice(l)).toFixed(2)} onChange={(e) => updateLine(i, { unitPrice: e.target.value })} className="h-11 w-full rounded-lg border border-border bg-surface px-3 text-base tabular" aria-label={t("Price of {sku}", { sku: l.sku })} inputMode="decimal" dir="ltr" /></label>
                        <label className="space-y-1 text-sm"><span>{t("Discount")}</span><input value={l.discount} placeholder="0" onChange={(e) => updateLine(i, { discount: e.target.value })} className="h-11 w-full rounded-lg border border-border bg-surface px-3 text-base tabular" aria-label={t("Discount on {sku}", { sku: l.sku })} inputMode="decimal" dir="ltr" /></label>
                      </div>
                    </details> : null}
                  </li>
                ))}
              </ul>
              <table className="hidden w-full text-sm lg:table">
                <thead className="sticky top-0 bg-surface-2 text-start text-[11px] font-semibold uppercase tracking-wide text-subtle">
                  <tr><th className="px-4 py-2">{t("Item")}</th><th className="px-2 py-2 text-center">{t("Qty")}</th><th className="px-2 py-2 text-end">{t("Price")}</th>{canDiscount ? <th className="px-2 py-2 text-end">{t("Discount")}</th> : null}<th className="px-4 py-2 text-end">{t("Total")}</th><th className="w-8" /></tr>
                </thead>
                <tbody>
                  {cart.map((l, i) => (
                    <tr key={l.productId} onClick={() => setSelected(i)} className={cn("border-b border-border", i === selected && "bg-accent-soft/60")}>
                      <td className="px-4 py-2.5">
                        <span className="block font-medium">{l.name}</span>
                        <span className="font-mono text-xs text-subtle">{l.sku}</span>
                        {l.onHand < l.qty ? <span className="ms-2 inline-flex items-center gap-1 text-xs text-warning"><AlertTriangle className="h-3 w-3" />{t("stock shows only {n}", { n: l.onHand })}</span> : null}
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex items-center justify-center gap-1">
                          <button onClick={() => updateLine(i, { qty: Math.max(1, l.qty - 1) })} className="rounded-md border border-border p-1 hover:bg-surface-2" aria-label={t("Decrease quantity")}><Minus className="h-3 w-3" /></button>
                          <input value={l.qty} onChange={(e) => updateLine(i, { qty: Math.max(1, Math.floor(Number(e.target.value) || 1)) })} className="h-7 w-12 rounded-md border border-border bg-surface text-center tabular" aria-label={t("Quantity of {sku}", { sku: l.sku })} inputMode="numeric" />
                          <button onClick={() => updateLine(i, { qty: l.qty + 1 })} className="rounded-md border border-border p-1 hover:bg-surface-2" aria-label={t("Increase quantity")}><Plus className="h-3 w-3" /></button>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-end">
                        {canDiscount ? (
                          <input value={l.unitPrice} placeholder={Number(listPrice(l)).toFixed(2)} onChange={(e) => updateLine(i, { unitPrice: e.target.value })} className={cn("h-7 w-24 rounded-md border bg-surface px-2 text-end tabular", l.unitPrice && !isMoney(l.unitPrice) ? "border-danger" : "border-border")} aria-label={t("Price of {sku}", { sku: l.sku })} inputMode="decimal" />
                        ) : <span dir="ltr" className="tabular">{money(listPrice(l))}</span>}
                      </td>
                      {canDiscount ? <td className="px-2 py-2.5 text-end"><input value={l.discount} placeholder="0" onChange={(e) => updateLine(i, { discount: e.target.value })} className={cn("h-7 w-20 rounded-md border bg-surface px-2 text-end tabular", l.discount && !isMoney(l.discount) ? "border-danger" : "border-border")} aria-label={t("Discount on {sku}", { sku: l.sku })} inputMode="decimal" /></td> : null}
                      <td dir="ltr" className="tabular px-4 py-2.5 text-end font-medium">{totals.ok && totals.lineTotals[i] !== undefined ? money(totals.lineTotals[i]) : "—"}</td>
                      <td className="pe-2"><button onClick={(e) => { e.stopPropagation(); setCart((c) => c.filter((_, j) => j !== i)); }} className="rounded p-1.5 text-subtle hover:bg-danger-soft hover:text-danger" aria-label={t("Remove {sku}", { sku: l.sku })}><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </>
            )}
          </div>
        )}
      </section>

      {/* Right: customer, totals, payment */}
      <aside className="flex min-h-0 min-w-0 flex-col bg-surface">
        <div className="space-y-3 border-b border-border p-4">
          {canCustomers ? (
            <div className="relative">
              {customer ? (
                <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2">
                  <UserRound className="h-4 w-4 text-subtle" />
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{customer.name}</span><span className="text-xs text-subtle">{customer.phone ?? t(CUSTOMER_TYPE_LABELS[customer.type] ?? customer.type)} · {t("rest can go to udhaar")}</span></span>
                  <button onClick={() => setCustomer(null)} className="rounded p-1 text-subtle hover:text-fg" aria-label={t("Remove customer")}><X className="h-4 w-4" /></button>
                </div>
              ) : (
                <>
                  <input ref={customerRef} value={customerQuery} onFocus={() => setCustomerOpen(true)} onChange={(e) => { setCustomerQuery(e.target.value); setCustomerOpen(true); }} onBlur={() => setTimeout(() => setCustomerOpen(false), 150)} placeholder={t("Customer name or phone (for udhaar)")} className="h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-base placeholder:text-subtle focus:border-accent focus:outline-none lg:text-sm" aria-label={t("Customer")} />
                  {customerOpen && customerMatches.length ? (
                    <ul className="absolute z-20 mt-1 w-full rounded-xl border border-border bg-surface p-1 shadow-pop">
                      {customerMatches.map((c) => (
                        <li key={c.id}><button onMouseDown={(e) => e.preventDefault()} onClick={() => { setCustomer(c); setCustomerQuery(""); setCustomerOpen(false); }} className="flex min-h-11 w-full justify-between rounded-lg px-3 py-2 text-start text-sm hover:bg-surface-2"><span>{c.name}</span><span dir="ltr" className="text-xs text-subtle">{c.phone}</span></button></li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
          {pricingMode === "both" ? (
            <div className="inline-flex w-full rounded-xl border border-border bg-surface-2 p-0.5 text-sm" role="radiogroup" aria-label={t("Price list (F6)")}>
              {(["retail", "wholesale"] as const).map((x) => <button key={x} role="radio" aria-checked={tier === x} onClick={() => setTier(x)} className={cn("flex-1 rounded-lg py-1.5 capitalize text-muted", tier === x && "bg-surface font-medium text-fg shadow-card")}>{t(TIER_LABELS[x])}</button>)}
            </div>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 space-y-4 p-4 lg:overflow-y-auto scrollbar-thin">
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-muted">{t("Subtotal")}</dt><dd dir="ltr" className="tabular">{totals.ok ? money(totals.subtotal) : "—"}</dd></div>
            {canDiscount ? (
              <div className="flex items-center justify-between gap-2"><dt className="text-muted">{t("Discount on whole bill")}</dt><dd><input value={orderDiscount} onChange={(e) => setOrderDiscount(e.target.value)} placeholder="0" className={cn("h-11 w-28 rounded-md border bg-surface px-2 text-end text-base tabular lg:h-7 lg:text-sm", orderDiscount && !isMoney(orderDiscount) ? "border-danger" : "border-border")} inputMode="decimal" dir="ltr" aria-label={t("Discount on whole bill")} /></dd></div>
            ) : null}
            {totals.ok && totals.discount > BigInt(0) ? <div className="flex justify-between"><dt className="text-muted">{t("Discounts")}</dt><dd dir="ltr" className="tabular text-success">−{money(totals.discount)}</dd></div> : null}
            {totals.ok && totals.tax > BigInt(0) ? <div className="flex justify-between"><dt className="text-muted">{t("Tax")}</dt><dd dir="ltr" className="tabular">{money(totals.tax)}</dd></div> : null}
            <div className="flex items-end justify-between border-t border-border pt-2"><dt className="font-medium">{t("Total")}</dt><dd dir="ltr" className="tabular text-3xl font-semibold tracking-tight">{totals.ok ? money(total) : "—"}</dd></div>
          </dl>
          {!totals.ok ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(totals.message, totals.params)}</p> : null}
          {invalidAmounts ? <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t("Check the price, discount and payment amounts. Use numbers like 1500.")}</p> : null}

          <div className="space-y-2">
            <p className="text-sm font-semibold text-muted">{t("Paid")} <span className="hidden lg:inline">{"(F8)"}</span></p>
            {effectivePayments.map((p, i) => (
              <div key={i} className="flex gap-2">
                <select value={p.methodId} onChange={(e) => setPayments((ps) => ps.map((x, j) => (j === i ? { ...x, methodId: e.target.value } : x)))} className="h-11 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-base lg:text-sm" aria-label={t("Paid by")}>
                  {catalog?.methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <input ref={i === 0 ? payRef : undefined} value={p.amount} onChange={(e) => { setAutoPay(false); setPayments((ps) => ps.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x))); }} placeholder="0" inputMode="decimal" dir="ltr" className={cn("h-11 w-32 rounded-lg border bg-surface px-2 text-end text-base tabular", p.amount && !isMoney(p.amount) ? "border-danger" : "border-border")} aria-label={t("Amount")} />
                {payments.length > 1 ? <button onClick={() => setPayments((ps) => ps.filter((_, j) => j !== i))} className="rounded p-2 text-subtle hover:text-danger" aria-label={t("Remove payment")}><X className="h-4 w-4" /></button> : null}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <button onClick={() => { if (payments.length === 1) setAutoPay(true); setPayments((ps) => { const rest = total - ps.slice(1).reduce((a, x) => a + (isMoney(x.amount) ? toMinor(x.amount) : BigInt(0)), BigInt(0)); return ps.map((x, j) => (j === 0 ? { ...x, amount: fromMinor(rest > BigInt(0) ? rest : BigInt(0)) } : x)); }); }} className="min-h-11 rounded-lg border border-border px-3 text-sm font-medium hover:bg-surface-2" disabled={!totals.ok || cart.length === 0}>{t("Full amount")}</button>
              {customer ? <button onClick={() => { setAutoPay(false); setPayments((ps) => ps.slice(0, 1).map((p) => ({ ...p, amount: "0" }))); }} className="min-h-11 rounded-lg border border-border px-3 text-sm font-medium hover:bg-surface-2" disabled={cart.length === 0}>{t("All on udhaar")}</button> : null}
              {catalog && catalog.methods.length > 1 && payments.length < 5 ? <button onClick={() => { setAutoPay(false); setPayments([...effectivePayments, { methodId: catalog.methods.find((m) => !effectivePayments.some((x) => x.methodId === m.id))?.id ?? catalog.methods[0].id, amount: remaining > BigInt(0) ? fromMinor(remaining) : "" }]); }} className="min-h-11 rounded-lg border border-border px-3 text-sm font-medium hover:bg-surface-2">{t("Add another payment")}</button> : null}
            </div>
            <div className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-sm">
              <span className="text-muted">{remaining > BigInt(0) ? (customer ? t("Goes to udhaar") : t("Still to pay (walk-in pays in full)")) : remaining < BigInt(0) ? t("Paid too much") : t("Paid in full")}</span>
              <span dir="ltr" className={cn("tabular font-semibold", remaining < BigInt(0) && "text-danger", remaining > BigInt(0) && !customer && "text-warning")}>{money(remaining < BigInt(0) ? -remaining : remaining)}</span>
            </div>
            {cashPaid > BigInt(0) ? <div className="flex flex-wrap items-center gap-2 text-sm">
              <label htmlFor="tendered" className="text-muted">{t("Cash received")}</label>
              <input id="tendered" value={tendered} onChange={(e) => setTendered(e.target.value)} placeholder={t("optional")} inputMode="decimal" dir="ltr" className="h-11 w-28 rounded-md border border-border bg-surface px-2 text-end text-base tabular lg:h-8 lg:text-sm" />
              {change !== null ? <span className={cn("ms-auto tabular font-semibold", change < BigInt(0) ? "text-danger" : "text-success")}>{change < BigInt(0) ? t("Short {amount}", { amount: money(-change) }) : t("Change to give {amount}", { amount: money(change) })}</span> : null}
            </div> : null}
          </div>
          <details><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-muted">{t("Note on bill (optional)")}</summary><textarea value={notes} onChange={(e) => setNotes(e.target.value)} aria-label={t("Note on bill (optional)")} rows={2} className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-base placeholder:text-subtle" /></details>
          {oversold.length ? <p className="flex gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning"><AlertTriangle className="h-4 w-4 shrink-0" />{oversold.length === 1 ? t("You are selling more {sku} than the stock shows. Please check the count.", { sku: oversold[0].sku }) : t("You are selling more of {n} items than the stock shows. Please check the count.", { n: oversold.length })}</p> : null}
          {error ? <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:static">
          <button onClick={complete} disabled={submitting || cart.length === 0 || !totals.ok || invalidAmounts} aria-busy={submitting} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-accent px-2 py-3 text-lg font-semibold text-accent-fg shadow-card transition-colors hover:bg-accent-hover disabled:opacity-50">
            {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
            {submitting ? t("Saving…") : totals.ok && cart.length ? t("Complete sale {amount}", { amount: money(total) }) : t("Complete sale")}
          </button>
          <p className="mt-2 text-center text-xs text-subtle"><span className="lg:hidden">{t("Sold by {name}", { name: userName })}</span><span className="hidden lg:inline">{t("F9 or Ctrl+Enter · Sold by {name}", { name: userName })}</span></p>
        </div>
      </aside>
    </fieldset>
  );
}

function ResultBanner({ result, onDismiss }: { result: NonNullable<Result>; onDismiss: () => void }) {
  const t = useT();
  if (result.kind === "synced") {
    return (
      <div role="status" className="m-4 rounded-xl border border-success/30 bg-success-soft p-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 text-success" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-success">{t("Sale done · Bill {number} · {amount}", { number: result.number, amount: formatMoney(result.total) })}</p>
            {result.stockConflict ? <p className="mt-0.5 text-sm text-warning">{t("You sold more than the stock shows. Please check the count.")}</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={`/print/sales/${result.id}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-ink px-3 text-sm font-medium text-ink-fg"><Printer className="h-4 w-4" /> {t("Print bill")}</a>
              <Link href={`/sales/${result.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-3 text-sm font-medium">{t("Open bill")}</Link>
            </div>
          </div>
          <button onClick={onDismiss} aria-label={t("Close")} className="flex h-11 w-11 shrink-0 items-center justify-center text-subtle hover:text-fg"><X className="h-5 w-5" /></button>
        </div>
      </div>
    );
  }
  return (
    <div role="status" className="m-4 rounded-xl border border-warning/30 bg-warning-soft p-4">
      <div className="flex items-start gap-3">
        <CloudOff className="mt-0.5 h-5 w-5 text-warning" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold text-warning">{t("Sale saved on this device · {amount}", { amount: formatMoney(result.total) })}</p>
          <p className="mt-0.5 text-muted">{t(result.reason)} {t("It will be sent by itself when the internet is back, and get its bill number then.")} {t("Sale code:")} <span dir="ltr" className="font-mono">{result.key.slice(0, 8)}</span></p>
          <Link href="/pos/sync" className="mt-2 inline-block text-xs font-medium text-accent hover:underline">{t("See sales not sent yet")}</Link>
        </div>
        <button onClick={onDismiss} aria-label={t("Close")} className="flex h-11 w-11 shrink-0 items-center justify-center text-subtle hover:text-fg"><X className="h-5 w-5" /></button>
      </div>
    </div>
  );
}
