"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { useT } from "@/i18n/client";

type Choice = { id: string; label: string };

/** Searches paginated APIs rather than loading the shop's whole catalog into a select. */
export function ReferencePicker({ name, resource, label, initial, required, onSelect }: { name: string; resource: string; label: string; initial?: Choice; required?: boolean; onSelect?: (choice: Choice | undefined) => void }) {
  const t = useT();
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<Choice | undefined>(initial);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [result, setResult] = useState<{ query: string; rows: Choice[]; error?: string }>({ query: "\u0000", rows: [] });
  const loading = open && result.query !== query;

  useEffect(() => {
    if (!open || picked) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/v1/${resource}?q=${encodeURIComponent(query)}&pageSize=20`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const json = await response.json() as { data: { rows: Choice[] } };
        if (!controller.signal.aborted) setResult({ query, rows: json.data.rows });
      } catch {
        if (!controller.signal.aborted) setResult({ query, rows: [], error: t("Couldn't load the choices. Please try again.") });
      }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, picked, query, resource, t]);

  useEffect(() => {
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);

  const choose = (value: Choice | undefined) => {
    if (!value) return;
    setPicked(value); setOpen(false); setQuery(""); setCursor(0);
    onSelect?.(value);
  };
  const rows = result.query === query ? result.rows : [];

  return (
    <div ref={root} className="relative">
      <input type="hidden" name={name} value={picked?.id ?? ""} />
      {picked ? (
        <div className="flex min-h-11 items-center gap-2 rounded-sm border border-border bg-surface px-3">
          <span className="min-w-0 flex-1 text-sm">{picked.label}</span>
          <button type="button" onClick={() => { setPicked(undefined); setOpen(true); onSelect?.(undefined); }} className="flex min-h-11 items-center gap-1 text-sm font-medium text-muted" aria-label={t("Change {name}", { name: label })}><X className="h-4 w-4" />{t("Change")}</button>
        </div>
      ) : (
        <div className="relative">
          {loading ? <Loader2 className="pointer-events-none absolute start-3 top-3 h-5 w-5 animate-spin text-muted" /> : <Search className="pointer-events-none absolute start-3 top-3 h-5 w-5 text-muted" />}
          <input id={name} value={query} onChange={(e) => { setQuery(e.target.value); setCursor(0); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={t("Find {name}", { name: label })} aria-label={label} role="combobox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-autocomplete="list" autoComplete="off" required={required}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              else if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setCursor((i) => Math.min(rows.length - 1, i + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setCursor((i) => Math.max(0, i - 1)); }
              else if (e.key === "Enter" && open) { e.preventDefault(); choose(rows[cursor]); }
            }} className="ab-control h-11 w-full rounded-sm border border-border-strong/70 bg-surface ps-10 pe-3 text-base focus:border-accent focus:outline-none" />
        </div>
      )}
      {open && !picked ? <ul id={listId} role="listbox" aria-label={label} className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-pop">
        {!rows.length ? <li className="px-3 py-4 text-sm text-muted">{loading ? t("Loading…") : result.error ?? t("No matches. Try another name.")}</li> : null}
        {rows.map((choice, index) => <li key={choice.id} role="none"><button type="button" role="option" aria-selected={cursor === index} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(choice)} className={`min-h-11 w-full rounded-sm px-3 py-2 text-start text-sm ${cursor === index ? "bg-accent-soft" : "hover:bg-surface-2"}`}>{choice.label}</button></li>)}
      </ul> : null}
    </div>
  );
}
