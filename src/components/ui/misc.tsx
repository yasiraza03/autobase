import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Info, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/text";
import { formatMoney } from "@/lib/money";

export function PageHeader({ title, description, actions, crumbs }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; crumbs?: { href?: string; label: string }[] }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {crumbs?.length ? (
          <nav aria-label="Breadcrumb" className="mb-1.5 flex flex-wrap items-center gap-1 text-xs text-subtle">
            {crumbs.map((c, i) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 ? <ChevronRight className="h-3 w-3" /> : null}
                {c.href ? <Link href={c.href} className="hover:text-fg">{c.label}</Link> : <span>{c.label}</span>}
              </span>
            ))}
          </nav>
        ) : null}
        <h1 className="text-[22px] font-semibold tracking-tight text-fg">{title}</h1>
        {description ? <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className }: { icon?: LucideIcon; title: string; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {Icon ? (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-2 text-muted">
          <Icon className="h-5 w-5" />
        </div>
      ) : null}
      <p className="text-sm font-semibold text-fg">{title}</p>
      {description ? <p className="mt-1 max-w-md text-[13px] text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** KPI tile. `definition` explains how the number is calculated. */
export function Stat({ label, value, sub, definition, tone, href }: { label: string; value: ReactNode; sub?: ReactNode; definition?: string; tone?: "danger" | "warning" | "success"; href?: string }) {
  const body = (
    <div className={cn("h-full rounded-xl border border-border bg-surface p-4 shadow-card", href && "transition-colors hover:border-border-strong")}>
      <div className="flex items-center gap-1.5 text-[12px] font-medium text-muted">
        <span>{label}</span>
        {definition ? (
          <span title={definition} className="cursor-help text-subtle" aria-label={definition}>
            <Info className="h-3.5 w-3.5" />
          </span>
        ) : null}
      </div>
      <div className={cn("mt-1.5 text-[22px] font-semibold tracking-tight tabular", tone === "danger" && "text-danger", tone === "warning" && "text-warning", tone === "success" && "text-success")}>{value}</div>
      {sub ? <div className="mt-0.5 text-xs text-subtle">{sub}</div> : null}
    </div>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}

export function Money({ value, className, muted }: { value: string | number | null | undefined; className?: string; muted?: boolean }) {
  if (value === null || value === undefined) return <span className="text-subtle">—</span>;
  const s = typeof value === "number" ? value.toFixed(2) : value;
  const negative = s.startsWith("-");
  return <span className={cn("tabular whitespace-nowrap", negative && !muted && "text-danger", muted && "text-muted", className)}>{formatMoney(s)}</span>;
}

export function LinkTabs({ tabs, active }: { tabs: { href: string; label: string; key: string; count?: number }[]; active: string }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b border-border scrollbar-thin" role="tablist">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          role="tab"
          aria-selected={t.key === active}
          className={cn(
            "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors",
            t.key === active ? "border-accent font-medium text-fg" : "border-transparent text-muted hover:text-fg",
          )}
        >
          {t.label}
          {t.count !== undefined ? <span className="rounded bg-surface-2 px-1.5 text-[11px] text-subtle">{t.count}</span> : null}
        </Link>
      ))}
    </div>
  );
}

export function Pagination({ page, pageSize, total, hrefFor }: { page: number; pageSize: number; total: number; hrefFor: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex items-center justify-between border-t border-border px-4 py-3 text-[13px] text-muted">
      <span className="tabular">
        {from}–{to} of {total}
      </span>
      <div className="flex gap-1">
        <Link aria-disabled={page <= 1} href={hrefFor(Math.max(1, page - 1))} className={cn("flex h-8 w-8 items-center justify-center rounded-lg border border-border hover:bg-surface-2", page <= 1 && "pointer-events-none opacity-40")} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <Link aria-disabled={page >= pages} href={hrefFor(Math.min(pages, page + 1))} className={cn("flex h-8 w-8 items-center justify-center rounded-lg border border-border hover:bg-surface-2", page >= pages && "pointer-events-none opacity-40")} aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warning" | "danger" | "success"; title?: string; children: ReactNode }) {
  const map = { info: "border-info/30 bg-info-soft text-info", warning: "border-warning/30 bg-warning-soft text-warning", danger: "border-danger/30 bg-danger-soft text-danger", success: "border-success/30 bg-success-soft text-success" };
  return (
    <div className={cn("rounded-lg border px-4 py-3 text-sm", map[tone])} role={tone === "danger" ? "alert" : "note"}>
      {title ? <p className="font-semibold">{title}</p> : null}
      <div className={cn(title && "mt-0.5", "text-[13px] opacity-90")}>{children}</div>
    </div>
  );
}

export function DescList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-xs text-subtle">{i.label}</dt>
          <dd className="mt-0.5 break-words text-fg">{i.value ?? <span className="text-subtle">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
