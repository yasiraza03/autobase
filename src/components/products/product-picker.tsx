"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { cn } from "@/lib/text";
import { useT } from "@/i18n/client";

export type PickedProduct = { id: string; sku: string; name: string; onHand: number; retailPrice: string; costPrice: string | null; oemNumber: string | null };

/** Debounced product search box. Calls onPick with the chosen product. */
export function ProductPicker({ onPick, placeholder, autoFocus, className }: { onPick: (p: PickedProduct) => void; placeholder?: string; autoFocus?: boolean; className?: string }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PickedProduct[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 1) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/v1/products/lookup?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        setResults(((await res.json()) as { data: PickedProduct[] }).data);
        setError(null);
        setOpen(true);
        setCursor(0);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError(t("Product search failed. Check your connection."));
      } finally {
        setLoading(false);
      }
    }, 160);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, t]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (p: PickedProduct | undefined) => {
    if (!p) return;
    onPick(p);
    setQ("");
    setResults([]);
    setOpen(false);
  };

  return (
    <div ref={boxRef} className={cn("relative", className)}>
      {loading ? <Loader2 className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 animate-spin text-subtle" /> : <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-subtle" />}
      <input
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => {
          setQ(e.target.value);
          if (!e.target.value.trim()) setResults([]);
        }}
        onFocus={() => results.length && setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(results.length - 1, c + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
          else if (e.key === "Enter") { e.preventDefault(); pick(results[cursor]); }
          else if (e.key === "Escape") setOpen(false);
        }}
        placeholder={placeholder ?? t("Search product by name, SKU, barcode or part number")}
        aria-label={t("Search products")}
        className="h-9 w-full rounded-lg border border-border bg-surface ps-9 pe-3 text-sm shadow-card placeholder:text-subtle focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
      />
      {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
      {open && q.trim() ? (
        <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-pop scrollbar-thin" role="listbox">
          {results.length === 0 && !loading ? <li className="px-3 py-3 text-sm text-subtle">{t("No matching products.")}</li> : null}
          {results.map((p, i) => (
            <li key={p.id}>
              <button type="button" onMouseEnter={() => setCursor(i)} onClick={() => pick(p)} className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm", i === cursor && "bg-accent-soft")}>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="block truncate font-mono text-xs text-subtle">{p.sku}{p.oemNumber ? ` · ${p.oemNumber}` : ""}</span></span>
                <span className={cn("tabular text-xs", p.onHand <= 0 ? "text-danger" : "text-muted")}>{t("{n} on hand", { n: p.onHand })}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
