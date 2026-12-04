"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Loader2, Plus, Search } from "lucide-react";
import { cn } from "@/lib/text";
import { visibleNav } from "./nav";

type Item = { id: string; group: string; label: string; meta?: string; href: string };

const ACTIONS: { label: string; href: string; permission: string; keywords: string }[] = [
  { label: "New sale", href: "/pos", permission: "sales.create", keywords: "sell checkout invoice" },
  { label: "Add product", href: "/products/new", permission: "products.manage", keywords: "create item sku" },
  { label: "Import products from CSV", href: "/imports?entity=products", permission: "products.import", keywords: "upload spreadsheet excel" },
  { label: "Adjust stock", href: "/inventory/adjust", permission: "inventory.adjust", keywords: "opening damage correction" },
  { label: "Transfer stock", href: "/inventory/transfers/new", permission: "inventory.transfer", keywords: "move warehouse branch" },
  { label: "New purchase order", href: "/purchases/new", permission: "purchases.manage", keywords: "po supplier order" },
  { label: "Add customer", href: "/customers?new=1", permission: "customers.manage", keywords: "workshop mechanic" },
  { label: "Add supplier", href: "/suppliers?new=1", permission: "suppliers.manage", keywords: "vendor" },
  { label: "Add fitment", href: "/parts/fitment/new", permission: "fitment.submit", keywords: "compatibility vehicle" },
  { label: "Invite team member", href: "/settings/team", permission: "team.manage", keywords: "user staff role" },
];

export function CommandPalette({ permissions }: { permissions: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const local = useMemo<Item[]>(() => {
    const set = new Set(permissions);
    const term = q.trim().toLowerCase();
    const nav = visibleNav(permissions).flatMap((s) => s.items.map((i) => ({ id: `nav:${i.href}`, group: "Go to", label: i.label, href: i.href, kw: `${i.label} ${i.keywords ?? ""}`.toLowerCase() })));
    const acts = ACTIONS.filter((a) => set.has(a.permission)).map((a) => ({ id: `act:${a.href}`, group: "Actions", label: a.label, href: a.href, kw: `${a.label} ${a.keywords}`.toLowerCase() }));
    return [...acts, ...nav].filter((i) => !term || term.split(/\s+/).every((w) => i.kw.includes(w))).slice(0, term ? 8 : 14);
  }, [permissions, q]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setRemote([]);
      setError(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/v1/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`Search failed (${res.status})`);
        const json = (await res.json()) as { data: Omit<Item, "id">[] };
        setRemote(json.data.map((r, i) => ({ ...r, id: `r:${i}:${r.href}` })));
        setError(null);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError("Search is unavailable right now.");
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const items = useMemo(() => [...local, ...remote], [local, remote]);

  const close = useCallback(() => {
    setOpen(false);
    setQ("");
    setCursor(0);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "F2" && permissions.includes("sales.create")) {
        e.preventDefault();
        router.push("/pos");
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-command-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-command-palette", onOpen);
    };
  }, [permissions, router]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  const go = (item: Item | undefined) => {
    if (!item) return;
    close();
    router.push(item.href);
  };

  if (!open) return null;
  let lastGroup = "";
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="absolute inset-0 bg-ink/35" onClick={close} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-xl border border-border-strong bg-surface shadow-pop">
        <div className="flex items-center gap-3 border-b border-border px-4">
          {loading ? <Loader2 className="h-4 w-4 animate-spin text-subtle" /> : <Search className="h-4 w-4 text-subtle" />}
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setCursor((c) => Math.min(items.length - 1, c + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCursor((c) => Math.max(0, c - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(items[cursor]);
              }
            }}
            placeholder="Search products, part numbers, vehicles, customers, invoices…"
            className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-subtle"
            aria-label="Search"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
          />
          <kbd className="rounded-sm border border-border px-1.5 font-mono text-[10px] text-subtle">Esc</kbd>
        </div>
        <ul id="cmdk-list" role="listbox" className="max-h-[52vh] overflow-y-auto p-2 scrollbar-thin">
          {items.length === 0 && !loading ? <li className="px-3 py-8 text-center text-sm text-subtle">{error ?? (q.trim().length >= 2 ? "No matches." : "Type to search.")}</li> : null}
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <li key={item.id} role="none">
                {header ? <p className="label-tech px-3 pb-1 pt-2.5">{header}</p> : null}
                <button
                  role="option"
                  aria-selected={i === cursor}
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => go(item)}
                  className={cn("relative flex w-full items-center gap-3 rounded-sm px-3 py-2 text-left text-sm", i === cursor ? "bg-surface-2 text-fg before:absolute before:inset-y-1.5 before:left-0 before:w-[2px] before:bg-signal" : "text-fg")}
                >
                  {item.group === "Actions" ? <Plus className="h-4 w-4 text-accent" /> : null}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.meta ? <span className="max-w-[45%] truncate font-mono text-[11px] text-subtle">{item.meta}</span> : null}
                  {i === cursor ? <CornerDownLeft className="h-3.5 w-3.5 text-subtle" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex gap-4 border-t border-border bg-surface-2/50 px-4 py-2 font-mono text-[10.5px] uppercase tracking-[0.06em] text-subtle">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>Ctrl K or / to toggle</span>
        </div>
      </div>
    </div>
  );
}

export function SearchTrigger() {
  return (
    <button
      onClick={() => window.dispatchEvent(new Event("open-command-palette"))}
      className="flex h-9 w-full max-w-md items-center gap-2 rounded-sm border border-border bg-surface px-3 text-sm text-subtle transition-colors hover:border-fg/30"
    >
      <Search className="h-4 w-4" />
      <span className="flex-1 truncate text-left">Search parts, products, customers…</span>
      <kbd className="hidden rounded-sm border border-border bg-surface-2 px-1.5 font-mono text-[10px] sm:inline">Ctrl K</kbd>
    </button>
  );
}
