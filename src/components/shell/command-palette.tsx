"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Loader2, Plus, Search, X } from "lucide-react";
import { cn } from "@/lib/text";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/msg";
import { visibleNav } from "./nav";
import { VoiceButton } from "@/components/ui/voice-button";
import { Dialog } from "@/components/ui/dialog";

type Item = { id: string; group: string; label: string; meta?: string; href: string };

const ACTIONS: { label: string; href: string; permission: string; keywords: string }[] = [
  { label: msg("New sale"), href: "/pos", permission: "sales.create", keywords: "sell checkout invoice" },
  { label: msg("Add item"), href: "/products/new", permission: "products.manage", keywords: "create product item saman sku" },
  { label: msg("Add many items from a file"), href: "/imports?entity=products", permission: "products.import", keywords: "import csv upload spreadsheet excel" },
  { label: msg("Correct stock"), href: "/inventory/adjust", permission: "inventory.adjust", keywords: "adjust opening damage correction ginti" },
  { label: msg("Move stock"), href: "/inventory/transfers/new", permission: "inventory.transfer", keywords: "transfer warehouse godown branch" },
  { label: msg("New order to supplier"), href: "/purchases/new", permission: "purchases.manage", keywords: "purchase order po supplier mangwana" },
  { label: msg("Add customer"), href: "/customers?new=1", permission: "customers.manage", keywords: "workshop mechanic gahak grahak udhaar" },
  { label: msg("Add supplier"), href: "/suppliers?new=1", permission: "suppliers.manage", keywords: "vendor dealer" },
  { label: msg("Add part fitting"), href: "/parts/fitment/new", permission: "fitment.submit", keywords: "fitment compatibility vehicle" },
  { label: msg("Add staff member"), href: "/settings/team", permission: "team.manage", keywords: "invite team user staff role mulazim" },
];

export function CommandPalette({ permissions }: { permissions: string[] }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<{ query: string; items: Item[]; error?: string }>({ query: "", items: [] });
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const local = useMemo<Item[]>(() => {
    const set = new Set(permissions);
    const term = q.trim().toLowerCase();
    const nav = visibleNav(permissions).flatMap((s) => s.items.map((i) => ({ id: `nav:${i.href}`, group: "Go to", label: t(i.label), href: i.href, kw: `${i.label} ${t(i.label)} ${i.keywords ?? ""}`.toLowerCase() })));
    const acts = ACTIONS.filter((a) => set.has(a.permission)).map((a) => ({ id: `act:${a.href}`, group: "Actions", label: t(a.label), href: a.href, kw: `${a.label} ${t(a.label)} ${a.keywords}`.toLowerCase() }));
    return [...acts, ...nav].filter((i) => !term || term.split(/\s+/).every((w) => i.kw.includes(w))).slice(0, term ? 8 : 14);
  }, [permissions, q, t]);

  useEffect(() => {
    const term = q.trim();
    if (!open || term.length < 2) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`Search failed (${res.status})`);
        const json = (await res.json()) as { data: Omit<Item, "id">[] };
        if (!ctrl.signal.aborted) setRemote({ query: term, items: json.data.map((r, i) => ({ ...r, id: `r:${i}:${r.href}` })) });
      } catch (e) {
        if (!ctrl.signal.aborted && (e as Error).name !== "AbortError") setRemote({ query: term, items: [], error: t("Search is unavailable right now.") });
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, t, open]);

  const short = q.trim().length < 2;
  const current = remote.query === q.trim();
  const loading = !short && !current;
  const error = current ? remote.error : undefined;
  const items = useMemo(() => (short || !current ? local : [...local, ...remote.items]), [local, remote, short, current]);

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
    <Dialog label={t("Search")} onClose={close} className="px-3 pt-[8dvh] sm:px-4 sm:pt-[12dvh]">
      <div className="relative mx-auto w-full max-w-xl overflow-hidden rounded-xl border border-border-strong bg-surface shadow-pop">
        <div className="flex items-center gap-3 border-b border-border px-4">
          {loading ? <Loader2 className="h-4 w-4 animate-spin text-subtle" /> : <Search className="h-4 w-4 text-subtle" />}
          <input
            ref={inputRef}
            autoFocus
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
            placeholder={t("Search items, part numbers, customers, bills…")}
            className="h-14 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-subtle"
            aria-label={t("Search")}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={items[cursor] ? `cmdk-option-${cursor}` : undefined}
          />
          <VoiceButton onText={(text) => { setQ(text); setCursor(0); }} />
          <button type="button" onClick={close} aria-label={t("Close")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-surface-2"><X className="h-5 w-5" /></button>
        </div>
        <ul id="cmdk-list" role="listbox" className="max-h-[52vh] overflow-y-auto p-2 scrollbar-thin">
          {items.length === 0 && !loading ? <li className="px-3 py-8 text-center text-sm text-subtle">{(!short && error) || (!short ? t("No matches.") : t("Type to search."))}</li> : null}
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <li key={item.id} role="none">
                {header ? <p className="label-tech px-3 pb-1 pt-2.5">{t(header)}</p> : null}
                <button
                  role="option"
                  id={`cmdk-option-${i}`}
                  aria-selected={i === cursor}
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => go(item)}
                  className={cn("relative flex w-full items-center gap-3 rounded-sm px-3 py-2 text-start text-sm", i === cursor ? "bg-surface-2 text-fg before:absolute before:inset-y-1.5 before:start-0 before:w-[2px] before:bg-signal" : "text-fg")}
                >
                  {item.group === "Actions" ? <Plus className="h-4 w-4 text-accent" /> : null}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.meta ? <span className="max-w-[45%] truncate font-mono text-[11px] text-subtle">{item.meta}</span> : null}
                  {i === cursor ? <CornerDownLeft className="h-3.5 w-3.5 text-subtle rtl:-scale-x-100" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="hidden gap-4 border-t border-border sm:flex bg-surface-2/50 px-4 py-2 font-mono text-[10.5px] uppercase tracking-[0.06em] text-subtle">
          <span>{t("↑↓ navigate")}</span>
          <span>{t("↵ open")}</span>
          <span>{t("Ctrl K or / to toggle")}</span>
        </div>
      </div>
    </Dialog>
  );
}

export function SearchTrigger() {
  const t = useT();
  return (
    <button
      onClick={() => window.dispatchEvent(new Event("open-command-palette"))}
      className="flex h-9 w-full max-w-md items-center gap-2 rounded-sm border border-border bg-surface px-3 text-sm text-subtle transition-colors hover:border-fg/30"
    >
      <Search className="h-4 w-4" />
      <span className="flex-1 truncate text-start">{t("Search items, customers, bills…")}</span>
      <kbd className="hidden rounded-sm border border-border bg-surface-2 px-1.5 font-mono text-[10px] sm:inline" dir="ltr">{"Ctrl K"}</kbd>
    </button>
  );
}
