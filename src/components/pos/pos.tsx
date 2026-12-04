"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, CloudOff, Loader2, Minus, Plus, Printer, RefreshCw, ScanLine, Search, Trash2, UserRound, X } from "lucide-react";
import { cn, normalizePartNumber } from "@/lib/text";
import { formatMoney, fromMinor, toMinor } from "@/lib/money";
import { priceLines } from "@/lib/pricing";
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

export function Pos({ tenantId, warehouses, canDiscount, canCustomers, pricingMode, userName }: PosProps) {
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

  // Restore last warehouse on this device.
  useEffect(() => {
    const saved = localStorage.getItem(`pos:wh:${tenantId}`);
    if (saved && warehouses.some((w) => w.id === saved)) setWarehouseId(saved);
  }, [tenantId, warehouses]);

  const loadCatalog = useCallback(async () => {
    if (!warehouseId) return;
    setLoadingCatalog(true);
    const key = `${tenantId}:${warehouseId}`;
    try {
      const res = await fetch(`/api/v1/pos/catalog?warehouseId=${warehouseId}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`Catalog request failed (${res.status})`);
      const json = (await res.json()) as { data: Omit<Catalog, "source"> };
      setCatalog({ ...json.data, source: "live" });
      setCatalogError(null);
      await saveCatalogSnapshot({ key, savedAt: json.data.savedAt, products: json.data.products, methods: json.data.methods, customers: json.data.customers } as Parameters<typeof saveCatalogSnapshot>[0]);
    } catch {
      const snap = (await loadCatalogSnapshot(key).catch(() => undefined)) as (Omit<Catalog, "source"> & { key: string }) | undefined;
      if (snap) {
        setCatalog({ products: snap.products, methods: snap.methods, customers: snap.customers ?? [], savedAt: snap.savedAt, source: "device" });
        setCatalogError(null);
      } else {
        setCatalogError("Can't load products and no saved copy exists on this device yet. Connect once to enable offline selling.");
      }
    } finally {
      setLoadingCatalog(false);
    }
  }, [tenantId, warehouseId]);

  useEffect(() => {
    if (warehouseId) localStorage.setItem(`pos:wh:${tenantId}`, warehouseId);
    loadCatalog();
  }, [loadCatalog, tenantId, warehouseId]);

  // Background sync of queued sales.
  useEffect(() => {
    const refreshCount = () => pendingSaleCount().then(setPending, () => undefined);
    const sync = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) syncQueue(tenantId).finally(refreshCount);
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

  // Default payment method once methods are known.
  useEffect(() => {
    if (catalog && payments.length === 0 && catalog.methods.length) setPayments([{ methodId: (catalog.methods.find((m) => m.kind === "cash") ?? catalog.methods[0]).id, amount: "" }]);
  }, [catalog, payments.length]);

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
      return { ok: false as const, message: e instanceof Error ? e.message : "Check discounts." };
    }
  }, [cart, orderDiscount, listPrice]);

  const paid = payments.reduce((a, p) => a + (isMoney(p.amount) ? toMinor(p.amount) : BigInt(0)), BigInt(0));
  const total = totals.ok ? totals.total : BigInt(0);
  const remaining = total - paid;
  const change = tendered && isMoney(tendered) ? toMinor(tendered) - paid : null;
  const oversold = cart.filter((l) => l.qty > l.onHand);

  const reset = () => {
    setCart([]);
    setCustomer(null);
    setOrderDiscount("");
    setNotes("");
    setTendered("");
    setPayments(catalog?.methods.length ? [{ methodId: (catalog.methods.find((m) => m.kind === "cash") ?? catalog.methods[0]).id, amount: "" }] : []);
    setTier(pricingMode === "wholesale" ? "wholesale" : "retail");
    setError(null);
    setSelected(0);
  };

  const complete = useCallback(async () => {
    if (submitting || cart.length === 0 || !totals.ok) return;
    if (paid > total) return setError("Payments are more than the total. Reduce a payment; give change from the cash tendered.");
    if (!customer && paid < total) return setError("Walk-in sales must be paid in full. Choose a customer to sell on credit.");
    setSubmitting(true);
    setError(null);
    const key = crypto.randomUUID();
    const payload = {
      warehouseId,
      customerId: customer?.id ?? null,
      priceTier: tier,
      items: cart.map((l) => ({ productId: l.productId, qty: l.qty, ...(l.unitPrice && isMoney(l.unitPrice) ? { unitPrice: l.unitPrice } : {}), ...(l.discount && isMoney(l.discount) && toMinor(l.discount) > BigInt(0) ? { discount: l.discount } : {}) })),
      ...(orderDiscount && isMoney(orderDiscount) && toMinor(orderDiscount) > BigInt(0) ? { orderDiscount } : {}),
      payments: payments.filter((p) => isMoney(p.amount) && toMinor(p.amount) > BigInt(0)).map((p) => ({ methodId: p.methodId, amount: p.amount })),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    const outcome = await submitSale({ idempotencyKey: key, tenantId, warehouseId, payload, summary: { items: cart.reduce((a, l) => a + l.qty, 0), total: fromMinor(total), customer: customer?.name ?? null } });
    setSubmitting(false);
    if (outcome.kind === "rejected") {
      setError(outcome.message + (outcome.fieldErrors ? " " + Object.values(outcome.fieldErrors).flat().join(" ") : ""));
      return;
    }
    // Reflect the sale in local stock so the next sale sees it.
    setCatalog((c) => (c ? { ...c, products: c.products.map((p) => { const l = cart.find((x) => x.productId === p.id); return l ? { ...p, onHand: p.onHand - l.qty } : p; }) } : c));
    setResult(outcome.kind === "synced" ? { kind: "synced", number: outcome.sale.number, id: outcome.sale.id, total: outcome.sale.total, stockConflict: outcome.sale.stockConflict } : { kind: "queued", reason: outcome.reason, key, total: fromMinor(total) });
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitting, cart, totals, paid, total, customer, warehouseId, tier, orderDiscount, payments, notes, tenantId]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const inInput = t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT";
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
    <div className="grid h-[calc(100vh-3.5rem)] grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px]">
      {/* Left: search and cart */}
      <section className="flex min-h-0 flex-col border-r border-border">
        <div className="border-b border-border bg-surface p-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <ScanLine className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-subtle" />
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
                placeholder="Scan barcode or type name, SKU or part number  (F3)"
                className="h-11 w-full rounded-xl border border-border bg-surface-2 pl-11 pr-3 text-[15px] placeholder:text-subtle focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/20"
                aria-label="Find product"
                disabled={!catalog}
              />
            </div>
            <select value={warehouseId} onChange={(e) => { setWarehouseId(e.target.value); setCart([]); }} className="h-11 rounded-xl border border-border bg-surface px-3 text-sm" aria-label="Sell from warehouse">
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-subtle">
            {loadingCatalog ? <span className="flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> Loading products…</span> : catalog ? (
              <span className={cn("flex items-center gap-1", catalog.source === "device" && "text-warning")}>
                {catalog.source === "device" ? <CloudOff className="h-3 w-3" /> : null}
                {catalog.products.length.toLocaleString()} products · {catalog.source === "device" ? `offline copy from ${new Date(catalog.savedAt).toLocaleString()}` : "live stock"}
              </span>
            ) : null}
            <button onClick={loadCatalog} className="flex items-center gap-1 hover:text-fg"><RefreshCw className="h-3 w-3" /> Refresh</button>
            {!online ? <span className="flex items-center gap-1 font-medium text-warning"><CloudOff className="h-3 w-3" /> Offline — sales will be queued on this device</span> : null}
            {pending > 0 ? <Link href="/pos/sync" className="font-medium text-warning hover:underline">{pending} sale{pending === 1 ? "" : "s"} waiting to sync</Link> : null}
            <span className="ml-auto hidden xl:inline">F3 search · F4 customer · F8 pay · F9 complete · +/− qty · Del remove</span>
          </div>
          {catalogError ? <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{catalogError}</p> : null}
        </div>

        {query.trim() ? (
          <ul className="min-h-0 flex-1 overflow-y-auto p-2 scrollbar-thin" role="listbox" aria-label="Search results">
            {results.length === 0 ? <li className="px-4 py-10 text-center text-sm text-subtle">No product matches “{query}”. Check the part number, or use Parts intelligence to find a compatible item.</li> : null}
            {results.map((p, i) => (
              <li key={p.id}>
                <button onClick={() => addProduct(p)} onMouseEnter={() => setCursor(i)} className={cn("flex w-full items-center gap-4 rounded-xl px-4 py-2.5 text-left", i === cursor ? "bg-accent-soft" : "hover:bg-surface-2")} role="option" aria-selected={i === cursor}>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="block truncate font-mono text-xs text-subtle">{p.sku}{p.oemNumber ? ` · OEM ${p.oemNumber}` : ""}{p.barcode ? ` · ${p.barcode}` : ""}</span></span>
                  <span className={cn("tabular text-sm", p.onHand <= 0 ? "text-danger" : "text-muted")}>{p.onHand} {p.unit}</span>
                  <span className="tabular w-28 text-right font-semibold">{money(tier === "wholesale" && p.wholesalePrice ? p.wholesalePrice : p.retailPrice)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
            {result ? <ResultBanner result={result} onDismiss={() => setResult(null)} /> : null}
            {cart.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-10 text-center text-sm text-subtle">
                <Search className="mb-3 h-8 w-8" />
                <p className="font-medium text-muted">Scan or search to add items</p>
                <p className="mt-1">Barcode scanners work directly in the search box.</p>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface-2 text-left text-[11px] font-semibold uppercase tracking-wide text-subtle">
                  <tr><th className="px-4 py-2">Item</th><th className="px-2 py-2 text-center">Qty</th><th className="px-2 py-2 text-right">Price</th>{canDiscount ? <th className="px-2 py-2 text-right">Discount</th> : null}<th className="px-4 py-2 text-right">Total</th><th className="w-8" /></tr>
                </thead>
                <tbody>
                  {cart.map((l, i) => (
                    <tr key={l.productId} onClick={() => setSelected(i)} className={cn("border-b border-border", i === selected && "bg-accent-soft/60")}>
                      <td className="px-4 py-2.5">
                        <span className="block font-medium">{l.name}</span>
                        <span className="font-mono text-xs text-subtle">{l.sku}</span>
                        {l.qty > l.onHand ? <span className="ml-2 inline-flex items-center gap-1 text-xs text-warning"><AlertTriangle className="h-3 w-3" />only {l.onHand} in stock</span> : null}
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex items-center justify-center gap-1">
                          <button onClick={() => updateLine(i, { qty: Math.max(1, l.qty - 1) })} className="rounded-md border border-border p-1 hover:bg-surface-2" aria-label="Decrease quantity"><Minus className="h-3 w-3" /></button>
                          <input value={l.qty} onChange={(e) => updateLine(i, { qty: Math.max(1, Math.floor(Number(e.target.value) || 1)) })} className="h-7 w-12 rounded-md border border-border bg-surface text-center tabular" aria-label={`Quantity of ${l.sku}`} inputMode="numeric" />
                          <button onClick={() => updateLine(i, { qty: l.qty + 1 })} className="rounded-md border border-border p-1 hover:bg-surface-2" aria-label="Increase quantity"><Plus className="h-3 w-3" /></button>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        {canDiscount ? (
                          <input value={l.unitPrice} placeholder={Number(listPrice(l)).toFixed(2)} onChange={(e) => updateLine(i, { unitPrice: e.target.value })} className={cn("h-7 w-24 rounded-md border bg-surface px-2 text-right tabular", l.unitPrice && !isMoney(l.unitPrice) ? "border-danger" : "border-border")} aria-label={`Unit price of ${l.sku}`} inputMode="decimal" />
                        ) : <span className="tabular">{money(listPrice(l))}</span>}
                      </td>
                      {canDiscount ? <td className="px-2 py-2.5 text-right"><input value={l.discount} placeholder="0" onChange={(e) => updateLine(i, { discount: e.target.value })} className={cn("h-7 w-20 rounded-md border bg-surface px-2 text-right tabular", l.discount && !isMoney(l.discount) ? "border-danger" : "border-border")} aria-label={`Discount on ${l.sku}`} inputMode="decimal" /></td> : null}
                      <td className="tabular px-4 py-2.5 text-right font-medium">{totals.ok && totals.lineTotals[i] !== undefined ? money(totals.lineTotals[i]) : "—"}</td>
                      <td className="pr-2"><button onClick={(e) => { e.stopPropagation(); setCart((c) => c.filter((_, j) => j !== i)); }} className="rounded p-1.5 text-subtle hover:bg-danger-soft hover:text-danger" aria-label={`Remove ${l.sku}`}><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>

      {/* Right: customer, totals, payment */}
      <aside className="flex min-h-0 flex-col bg-surface">
        <div className="space-y-3 border-b border-border p-4">
          {canCustomers ? (
            <div className="relative">
              {customer ? (
                <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-2 px-3 py-2">
                  <UserRound className="h-4 w-4 text-subtle" />
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{customer.name}</span><span className="text-xs text-subtle">{customer.phone ?? customer.type} · credit sale allowed</span></span>
                  <button onClick={() => setCustomer(null)} className="rounded p-1 text-subtle hover:text-fg" aria-label="Remove customer"><X className="h-4 w-4" /></button>
                </div>
              ) : (
                <>
                  <input ref={customerRef} value={customerQuery} onFocus={() => setCustomerOpen(true)} onChange={(e) => { setCustomerQuery(e.target.value); setCustomerOpen(true); }} onBlur={() => setTimeout(() => setCustomerOpen(false), 150)} placeholder="Walk-in customer · F4 to choose" className="h-10 w-full rounded-xl border border-border bg-surface-2 px-3 text-sm placeholder:text-subtle focus:border-accent focus:outline-none" aria-label="Customer" />
                  {customerOpen && customerMatches.length ? (
                    <ul className="absolute z-20 mt-1 w-full rounded-xl border border-border bg-surface p-1 shadow-pop">
                      {customerMatches.map((c) => (
                        <li key={c.id}><button onMouseDown={() => { setCustomer(c); setCustomerQuery(""); setCustomerOpen(false); }} className="flex w-full justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2"><span>{c.name}</span><span className="text-xs text-subtle">{c.phone}</span></button></li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
          {pricingMode === "both" ? (
            <div className="inline-flex w-full rounded-xl border border-border bg-surface-2 p-0.5 text-sm" role="radiogroup" aria-label="Price tier (F6)">
              {(["retail", "wholesale"] as const).map((t) => <button key={t} role="radio" aria-checked={tier === t} onClick={() => setTier(t)} className={cn("flex-1 rounded-lg py-1.5 capitalize text-muted", tier === t && "bg-surface font-medium text-fg shadow-card")}>{t}</button>)}
            </div>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 scrollbar-thin">
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular">{totals.ok ? money(totals.subtotal) : "—"}</dd></div>
            {canDiscount ? (
              <div className="flex items-center justify-between gap-2"><dt className="text-muted">Order discount</dt><dd><input value={orderDiscount} onChange={(e) => setOrderDiscount(e.target.value)} placeholder="0" className={cn("h-7 w-28 rounded-md border bg-surface px-2 text-right tabular", orderDiscount && !isMoney(orderDiscount) ? "border-danger" : "border-border")} inputMode="decimal" aria-label="Order discount" /></dd></div>
            ) : null}
            {totals.ok && totals.discount > BigInt(0) ? <div className="flex justify-between"><dt className="text-muted">Discounts</dt><dd className="tabular text-success">−{money(totals.discount)}</dd></div> : null}
            {totals.ok && totals.tax > BigInt(0) ? <div className="flex justify-between"><dt className="text-muted">Tax</dt><dd className="tabular">{money(totals.tax)}</dd></div> : null}
            <div className="flex items-end justify-between border-t border-border pt-2"><dt className="font-medium">Total</dt><dd className="tabular text-3xl font-semibold tracking-tight">{totals.ok ? money(total) : "—"}</dd></div>
          </dl>
          {!totals.ok ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{totals.message}</p> : null}

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">Payment (F8)</p>
            {payments.map((p, i) => (
              <div key={i} className="flex gap-2">
                <select value={p.methodId} onChange={(e) => setPayments((ps) => ps.map((x, j) => (j === i ? { ...x, methodId: e.target.value } : x)))} className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-sm" aria-label="Payment method">
                  {catalog?.methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <input ref={i === 0 ? payRef : undefined} value={p.amount} onChange={(e) => setPayments((ps) => ps.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} placeholder="0" inputMode="decimal" className={cn("h-10 w-32 rounded-lg border bg-surface px-2 text-right tabular", p.amount && !isMoney(p.amount) ? "border-danger" : "border-border")} aria-label="Amount" />
                {payments.length > 1 ? <button onClick={() => setPayments((ps) => ps.filter((_, j) => j !== i))} className="rounded p-2 text-subtle hover:text-danger" aria-label="Remove payment"><X className="h-4 w-4" /></button> : null}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setPayments((ps) => { const rest = total - ps.slice(1).reduce((a, x) => a + (isMoney(x.amount) ? toMinor(x.amount) : BigInt(0)), BigInt(0)); return ps.map((x, j) => (j === 0 ? { ...x, amount: fromMinor(rest > BigInt(0) ? rest : BigInt(0)) } : x)); })} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-surface-2" disabled={!totals.ok || cart.length === 0}>Exact amount</button>
              {catalog && catalog.methods.length > 1 && payments.length < 5 ? <button onClick={() => setPayments((ps) => [...ps, { methodId: catalog.methods.find((m) => !ps.some((x) => x.methodId === m.id))?.id ?? catalog.methods[0].id, amount: remaining > BigInt(0) ? fromMinor(remaining) : "" }])} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-surface-2">Split payment</button> : null}
            </div>
            <div className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-sm">
              <span className="text-muted">{remaining > BigInt(0) ? (customer ? "On customer's account" : "Still to pay") : remaining < BigInt(0) ? "Over-paid" : "Fully paid"}</span>
              <span className={cn("tabular font-semibold", remaining < BigInt(0) && "text-danger", remaining > BigInt(0) && !customer && "text-warning")}>{money(remaining < BigInt(0) ? -remaining : remaining)}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <label htmlFor="tendered" className="text-muted">Cash tendered</label>
              <input id="tendered" value={tendered} onChange={(e) => setTendered(e.target.value)} placeholder="optional" inputMode="decimal" className="h-8 w-28 rounded-md border border-border bg-surface px-2 text-right tabular" />
              {change !== null ? <span className={cn("ml-auto tabular font-semibold", change < BigInt(0) ? "text-danger" : "text-success")}>{change < BigInt(0) ? "Short " : "Change "}{money(change < BigInt(0) ? -change : change)}</span> : null}
            </div>
          </div>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Note on receipt (optional)" rows={2} className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm placeholder:text-subtle" />
          {oversold.length ? <p className="flex gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning"><AlertTriangle className="h-4 w-4 shrink-0" />{oversold.length === 1 ? `${oversold[0].sku} has` : `${oversold.length} items have`} less stock than you&apos;re selling. Online sales follow your stock policy; offline sales are recorded and flagged.</p> : null}
          {error ? <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
        </div>

        <div className="border-t border-border p-4">
          <button onClick={complete} disabled={submitting || cart.length === 0 || !totals.ok} className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-accent text-lg font-semibold text-accent-fg shadow-card transition-colors hover:bg-accent-hover disabled:opacity-50">
            {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
            {submitting ? "Saving…" : `Complete sale ${totals.ok && cart.length ? money(total) : ""}`}
          </button>
          <p className="mt-2 text-center text-[11px] text-subtle">F9 or Ctrl+Enter · Cashier: {userName}</p>
        </div>
      </aside>
    </div>
  );
}

function ResultBanner({ result, onDismiss }: { result: NonNullable<Result>; onDismiss: () => void }) {
  if (result.kind === "synced") {
    return (
      <div className="m-4 rounded-xl border border-success/30 bg-success-soft p-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 text-success" />
          <div className="flex-1">
            <p className="font-semibold text-success">Sale {result.number} saved · {formatMoney(result.total)}</p>
            {result.stockConflict ? <p className="mt-0.5 text-sm text-warning">Sold more than recorded stock — flagged for review.</p> : null}
            <div className="mt-3 flex gap-2">
              <a href={`/print/sales/${result.id}`} target="_blank" rel="noopener" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 text-xs font-medium text-ink-fg"><Printer className="h-3.5 w-3.5" /> Print receipt</a>
              <Link href={`/sales/${result.id}`} className="inline-flex h-8 items-center rounded-lg border border-border bg-surface px-3 text-xs font-medium">View sale</Link>
            </div>
          </div>
          <button onClick={onDismiss} aria-label="Dismiss" className="text-subtle hover:text-fg"><X className="h-4 w-4" /></button>
        </div>
      </div>
    );
  }
  return (
    <div className="m-4 rounded-xl border border-warning/30 bg-warning-soft p-4">
      <div className="flex items-start gap-3">
        <CloudOff className="mt-0.5 h-5 w-5 text-warning" />
        <div className="flex-1 text-sm">
          <p className="font-semibold text-warning">Sale saved on this device · {formatMoney(result.total)}</p>
          <p className="mt-0.5 text-muted">{result.reason} It will sync automatically when the connection returns and get its invoice number then. Reference: <span className="font-mono">{result.key.slice(0, 8)}</span></p>
          <Link href="/pos/sync" className="mt-2 inline-block text-xs font-medium text-accent hover:underline">View sync queue</Link>
        </div>
        <button onClick={onDismiss} aria-label="Dismiss" className="text-subtle hover:text-fg"><X className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
