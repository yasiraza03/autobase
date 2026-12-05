import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Info, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/text";
import { formatMoney } from "@/lib/money";
import { getT } from "@/i18n/server";
import { ButtonLink } from "./button";

/**
 * Page title block. `code` is the page's mono sheet reference (e.g. "PRT-01"),
 * part of the "Tolerance" drawing language: every screen is a documented sheet.
 */
export async function PageHeader({ title, description, actions, crumbs, code, manage }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; crumbs?: { href?: string; label: string }[]; code?: string; manage?: string }) {
  const t = await getT();
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
      <div className="min-w-0">
        {crumbs?.length || code ? (
          <nav aria-label={t("Breadcrumb")} className="mb-2 flex flex-wrap items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-subtle">
            {code ? <span className="me-1 rounded-sm border border-border-strong/70 px-1 py-px text-[10px] text-muted">{code}</span> : null}
            {crumbs?.map((c, i) => (
              <span key={i} className="flex items-center gap-1.5">
                {i > 0 ? <ChevronRight className="h-3 w-3 opacity-60 rtl:-scale-x-100" /> : null}
                {c.href ? <Link href={c.href} className="hover:text-fg">{c.label}</Link> : <span className="text-muted">{c.label}</span>}
              </span>
            ))}
          </nav>
        ) : null}
        <h1 className="font-wide text-[25px] font-semibold leading-tight tracking-[-0.025em] text-fg">{title}</h1>
        {description ? <p className="mt-1.5 max-w-3xl text-[13.5px] leading-relaxed text-muted">{description}</p> : null}
      </div>
      {actions || manage ? <div className="flex flex-wrap items-center gap-2">{manage ? <ButtonLink href={`/manage/${manage}`}>{manage.includes("?id=") ? t("View full details") : t("Manage records")}</ButtonLink> : null}{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className }: { icon?: LucideIcon; title: string; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      {Icon ? (
        <div className="relative mb-4 flex h-12 w-12 items-center justify-center text-subtle">
          {/* registration marks, like a drawing's empty frame */}
          <span aria-hidden className="absolute start-0 top-0 h-2.5 w-2.5 border-s border-t border-border-strong" />
          <span aria-hidden className="absolute end-0 top-0 h-2.5 w-2.5 border-e border-t border-border-strong" />
          <span aria-hidden className="absolute bottom-0 start-0 h-2.5 w-2.5 border-b border-s border-border-strong" />
          <span aria-hidden className="absolute bottom-0 end-0 h-2.5 w-2.5 border-b border-e border-border-strong" />
          <Icon className="h-5 w-5" strokeWidth={1.5} />
        </div>
      ) : null}
      <p className="text-sm font-semibold text-fg">{title}</p>
      {description ? <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** KPI readout. `definition` explains how the number is calculated (shown on hover/focus). */
export function Stat({ label, value, sub, definition, tone, href }: { label: string; value: ReactNode; sub?: ReactNode; definition?: string; tone?: "danger" | "warning" | "success"; href?: string }) {
  const body = (
    <div className={cn("group relative h-full rounded-xl border border-border bg-surface px-4 pb-3.5 pt-3", href && "transition-colors hover:border-fg/30")}>
      <div className="flex items-center gap-1.5">
        <span className="label-tech">{label}</span>
        {definition ? (
          <span title={definition} tabIndex={0} className="cursor-help text-subtle hover:text-fg" aria-label={definition}>
            <Info className="h-3 w-3" />
          </span>
        ) : null}
        {tone ? <span aria-hidden className={cn("ms-auto h-1.5 w-1.5", tone === "danger" && "bg-danger", tone === "warning" && "bg-warning", tone === "success" && "bg-success")} /> : null}
      </div>
      <div className={cn("mt-2 font-wide text-[24px] font-semibold leading-none tracking-[-0.03em] tabular", tone === "danger" && "text-danger", tone === "warning" && "text-warning", tone === "success" && "text-success")}>{value}</div>
      {sub ? <div className="mt-1.5 text-[12px] text-subtle">{sub}</div> : null}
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
            "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-[13.5px] whitespace-nowrap transition-colors",
            t.key === active ? "border-fg font-medium text-fg" : "border-transparent text-muted hover:border-border-strong hover:text-fg",
          )}
        >
          {t.label}
          {t.count !== undefined ? <span className="font-mono text-[11px] text-subtle tabular">{t.count}</span> : null}
        </Link>
      ))}
    </div>
  );
}

export async function Pagination({ page, pageSize, total, hrefFor }: { page: number; pageSize: number; total: number; hrefFor: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const t = await getT();
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex items-center justify-between border-t border-border px-4 py-3 text-[13px] text-muted">
      <span className="tabular">{t("{from}–{to} of {total}", { from, to, total })}</span>
      <div className="flex gap-1">
        <Link aria-disabled={page <= 1} href={hrefFor(Math.max(1, page - 1))} className={cn("flex h-8 w-8 items-center justify-center rounded-sm border border-border hover:bg-surface-2", page <= 1 && "pointer-events-none opacity-40")} aria-label={t("Previous page")}>
          <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" />
        </Link>
        <Link aria-disabled={page >= pages} href={hrefFor(Math.min(pages, page + 1))} className={cn("flex h-8 w-8 items-center justify-center rounded-sm border border-border hover:bg-surface-2", page >= pages && "pointer-events-none opacity-40")} aria-label={t("Next page")}>
          <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
        </Link>
      </div>
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warning" | "danger" | "success"; title?: string; children: ReactNode }) {
  const map = { info: "border-s-info bg-info-soft", warning: "border-s-warning bg-warning-soft", danger: "border-s-danger bg-danger-soft", success: "border-s-success bg-success-soft" };
  const ink = { info: "text-info", warning: "text-warning", danger: "text-danger", success: "text-success" };
  return (
    <div className={cn("rounded-sm border border-border border-s-[3px] px-4 py-3 text-sm text-fg", map[tone])} role={tone === "danger" ? "alert" : "note"}>
      {title ? <p className={cn("font-semibold", ink[tone])}>{title}</p> : null}
      <div className={cn(title && "mt-0.5", "text-[13px] leading-relaxed text-fg/85")}>{children}</div>
    </div>
  );
}

export function DescList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="label-tech">{i.label}</dt>
          <dd className="mt-1 break-words text-fg">{i.value ?? <span className="text-subtle">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
