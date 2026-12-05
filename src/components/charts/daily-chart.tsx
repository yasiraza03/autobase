"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";

type TipProps = TooltipContentProps<number | string | readonly (number | string)[], number | string>;
import { cn } from "@/lib/text";
import { formatMoney } from "@/lib/money";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/msg";

/** Short axis label in rupees (unit shown by the metric tab): 750, 2.3k, 1.2M. */
function axisMoney(v: number): string {
  const a = Math.abs(v);
  const s = a >= 1e6 ? `${+(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${+(a / 1e3).toFixed(1)}k` : String(Math.round(a));
  return v < 0 ? `−${s}` : s;
}

export type DailyPoint = { day: string; net_sales: string; gross_profit: string; sale_count: number };
type Metric = "net_sales" | "gross_profit" | "sale_count";
const METRICS: { key: Metric; label: string; money: boolean }[] = [
  { key: "net_sales", label: msg("Net sales"), money: true },
  { key: "gross_profit", label: msg("Gross profit"), money: true },
  { key: "sale_count", label: msg("Number of sales"), money: false },
];

const dayLabel = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** One measure at a time on a single axis; switch measures with the tabs. */
export function DailyChart({ data, showProfit }: { data: DailyPoint[]; showProfit: boolean }) {
  const t = useT();
  const [metric, setMetric] = useState<Metric>("net_sales");
  const [table, setTable] = useState(false);
  const m = METRICS.find((x) => x.key === metric)!;
  const options = METRICS.filter((x) => showProfit || x.key !== "gross_profit");
  const rows = data.map((d) => ({ day: d.day, value: metric === "sale_count" ? d.sale_count : Number(d[metric]) }));
  const empty = rows.every((r) => r.value === 0);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-border bg-surface-2 p-0.5" role="tablist" aria-label={t("Measure")}>
          {options.map((o) => (
            <button key={o.key} role="tab" aria-selected={metric === o.key} onClick={() => setMetric(o.key)} className={cn("rounded-md px-2.5 py-1 text-xs font-medium text-muted", metric === o.key && "bg-surface text-fg shadow-card")}>
              {t(o.label)}
            </button>
          ))}
        </div>
        <span className="flex items-center gap-3">{m.money ? <span className="label-tech">{t("Axis in Rs")}</span> : null}<button onClick={() => setTable((v) => !v)} className="text-xs text-muted underline-offset-2 hover:text-fg hover:underline">{table ? t("Show chart") : t("Show table")}</button></span>
      </div>
      {table ? (
        <div className="max-h-72 overflow-y-auto rounded-lg border border-border scrollbar-thin">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-2 text-start text-xs text-subtle"><tr><th className="px-3 py-2">{t("Day")}</th><th className="px-3 py-2 text-end">{t(m.label)}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.day} className="border-t border-border"><td className="px-3 py-1.5">{dayLabel(r.day)}</td><td className="tabular px-3 py-1.5 text-end">{m.money ? formatMoney(r.value.toFixed(2)) : r.value}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : empty ? (
        <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-border text-sm text-subtle">{t("No sales in this period yet.")}</div>
      ) : (
        <div className="h-64" dir="ltr" role="img" aria-label={t("{measure} per day", { measure: t(m.label) })}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap={rows.length > 45 ? 1 : "20%"}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="0" />
              <XAxis dataKey="day" tickFormatter={dayLabel} tick={{ fill: "var(--fg-subtle)", fontSize: 10.5, fontFamily: "var(--font-mono)" }} axisLine={{ stroke: "var(--border)" }} tickLine={false} minTickGap={24} />
              <YAxis tickFormatter={(v: number) => (m.money ? axisMoney(v) : String(v))} tick={{ fill: "var(--fg-subtle)", fontSize: 10.5, fontFamily: "var(--font-mono)" }} axisLine={false} tickLine={false} width={48} allowDecimals={!!m.money} />
              <Tooltip cursor={{ fill: "var(--surface-2)" }} content={(p: TipProps) => <ChartTip active={p.active} value={p.payload?.[0]?.value} day={p.label} money={m.money} label={t(m.label)} />} />
              <Bar dataKey="value" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function ChartTip({ active, value, day, money, label }: { active?: boolean; value: unknown; day: unknown; money: boolean; label: string }) {
  if (!active || value === undefined) return null;
  const v = Number(value);
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop">
      <p className="text-subtle">{typeof day === "string" ? dayLabel(day) : ""}</p>
      <p className="mt-0.5 font-medium text-fg"><span className="me-1.5 inline-block h-2 w-2 rounded-sm bg-[var(--chart-1)]" />{label}: <span className="tabular">{money ? formatMoney(v.toFixed(2)) : v}</span></p>
    </div>
  );
}
