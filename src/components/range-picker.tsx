import Link from "next/link";
import { Calendar } from "lucide-react";
import { cn } from "@/lib/text";
import { addDays, resolveRange, type DateRange } from "@/lib/dates";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";
import type { T } from "@/i18n/translate";

const PRESETS = [
  { key: "today", label: msg("Today") },
  { key: "7d", label: msg("7 days") },
  { key: "30d", label: msg("30 days") },
  { key: "mtd", label: msg("Month to date") },
  { key: "90d", label: msg("90 days") },
];

/** Range labels produced by `resolveRange` (custom ranges are dates and need no translation). */
const RANGE_LABELS: readonly string[] = [msg("Today"), msg("Last 7 days"), msg("Last 30 days"), msg("Last 90 days"), msg("Month to date"), msg("previous period")];

/** The range's label in the reader's language. */
export function rangeLabel(t: T, range: DateRange): string {
  return RANGE_LABELS.includes(range.label) ? t(range.label) : range.label;
}

export type RangeParams = { range?: string; from?: string; to?: string };

export function readRange(sp: Record<string, string | string[] | undefined>, tz: string): { params: RangeParams; range: DateRange; previous: DateRange } {
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const params = { range: s("range") ?? "30d", from: s("from"), to: s("to") };
  const range = resolveRange(params, tz);
  const days = Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86_400_000) + 1;
  const previous = { from: addDays(range.from, -days), to: addDays(range.from, -1), label: msg("previous period") };
  return { params, range, previous };
}

/** Preset links plus a no-JS custom range form. `base` keeps other query params. */
export async function RangePicker({ path, params, range, extra = {} }: { path: string; params: RangeParams; range: DateRange; extra?: Record<string, string> }) {
  const t = await getT();
  const qs = (p: Record<string, string>) => `${path}?${new URLSearchParams({ ...extra, ...p }).toString()}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 shadow-card">
        {PRESETS.map((p) => (
          <Link key={p.key} href={qs({ range: p.key })} className={cn("rounded-md px-2.5 py-1 text-xs font-medium text-muted hover:text-fg", params.range === p.key && "bg-accent-soft text-accent")}>
            {t(p.label)}
          </Link>
        ))}
      </div>
      <details className="relative">
        <summary className={cn("flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-muted shadow-card hover:text-fg [&::-webkit-details-marker]:hidden", params.range === "custom" && "text-accent")}>
          <Calendar className="h-3.5 w-3.5" /> {params.range === "custom" ? rangeLabel(t, range) : t("Custom")}
        </summary>
        <form action={path} className="absolute end-0 z-30 mt-2 flex w-64 flex-col gap-2 rounded-xl border border-border bg-surface p-3 shadow-pop">
          {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <input type="hidden" name="range" value="custom" />
          <label className="text-xs text-muted">{t("From date")}<input type="date" name="from" defaultValue={range.from} className="mt-1 h-8 w-full rounded-md border border-border bg-surface px-2 text-sm" /></label>
          <label className="text-xs text-muted">{t("To date")}<input type="date" name="to" defaultValue={range.to} className="mt-1 h-8 w-full rounded-md border border-border bg-surface px-2 text-sm" /></label>
          <button type="submit" className="mt-1 h-8 rounded-md bg-accent text-xs font-medium text-accent-fg">{t("Apply")}</button>
        </form>
      </details>
    </div>
  );
}

/** Percentage change, or null when the base is zero (shown as "new"). */
export function pctChange(curr: string | number, prev: string | number): number | null {
  const c = Number(curr);
  const p = Number(prev);
  if (!Number.isFinite(c) || !Number.isFinite(p) || p === 0) return null;
  return ((c - p) / Math.abs(p)) * 100;
}

export async function Delta({ curr, prev, invert = false }: { curr: string | number; prev: string | number; invert?: boolean }) {
  const t = await getT();
  const pct = pctChange(curr, prev);
  if (pct === null) return Number(curr) === 0 ? <span>{t("No change vs previous period")}</span> : <span>{t("No data in previous period")}</span>;
  const good = invert ? pct < 0 : pct > 0;
  const flat = Math.abs(pct) < 0.05;
  const arrow = ["▼", "", "▲"][Math.sign(pct) + 1];
  return (
    <span>
      <span className={cn("font-medium", flat ? "text-subtle" : good ? "text-success" : "text-danger")}>{arrow} {Math.abs(pct).toFixed(1)}%</span> {t("vs previous period")}
    </span>
  );
}
