import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, Download } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Money, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { DailyChart } from "@/components/charts/daily-chart";
import { RangePicker, rangeLabel, readRange } from "@/components/range-picker";
import { cn } from "@/lib/text";
import { formatDate, formatDateTime, rangeToInstants } from "@/lib/dates";
import { getT } from "@/i18n/server";
import type { T } from "@/i18n/translate";
import { can, requireTenant } from "@/server/context";
import { cellText, totalsFor, visibleColumns, visibleReports, type Column, type Row } from "@/server/modules/reports/catalog";
import { dailySeries } from "@/server/modules/reports/service";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Reports") };
}

function Cell({ c, r, tz, t }: { c: Column; r: Row; tz: string; t: T }) {
  const v = cellText(t, c, r[c.key]);
  if (v === null || v === undefined || v === "") return <span className="text-subtle">—</span>;
  const href = c.href?.(r);
  const content =
    c.kind === "money" ? <Money value={String(v)} /> :
    c.kind === "pct" ? <span className="tabular">{String(v)}%</span> :
    c.kind === "int" ? <span className="tabular">{Number(v).toLocaleString("en-PK")}</span> :
    c.kind === "date" ? formatDate(String(v), tz) :
    c.kind === "datetime" ? formatDateTime(String(v), tz) :
    String(v);
  return href ? <Link href={href} className="font-medium hover:text-accent">{content}</Link> : <>{content}</>;
}

const numeric = (c: Column) => c.kind === "money" || c.kind === "int" || c.kind === "pct";

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const ctx = await requireTenant("reports.view");
  const t = await getT();
  const sp = await searchParams;
  const tz = ctx.settings.timezone;
  const reports = visibleReports(ctx);
  const def = reports.find((r) => r.key === sp.report) ?? reports[0];
  if (!def) return <EmptyState icon={BarChart3} title={t("No reports available")} description={t("Your role doesn't include any reports.")} />;
  const { params, range } = readRange(sp, tz);
  const r = { ...rangeToInstants(range, tz), tz };
  const optValue = def.options ? (typeof sp[def.options.name] === "string" ? (sp[def.options.name] as string) : def.options.default) : "";
  const opts = def.options?.name === "days" ? { days: Number(optValue) } : { dimension: optValue };
  const data = await pageData(ctx, async (tx) => ({ rows: await def.load(tx, ctx, r, opts), series: def.key === "profit" ? await dailySeries(tx, ctx, r) : null }));
  const columns = visibleColumns(ctx, def);
  const totals = totalsFor(columns, data.rows);
  const keep: Record<string, string> = { report: def.key, ...(def.options ? { [def.options.name]: optValue } : {}) };
  const rangeQs: Record<string, string> = def.ranged ? { range: params.range ?? "30d", ...(params.from ? { from: params.from } : {}), ...(params.to ? { to: params.to } : {}) } : {};
  const exportHref = `/api/v1/reports/${def.key}?${new URLSearchParams({ ...keep, ...rangeQs })}`;
  const groups = [...new Set(reports.map((x) => x.group))];
  return (
    <div>
      <PageHeader
        title={t("Reports")}
        description={t("Operational reports from your sales, stock and subledgers. Figures are management numbers, not audited accounts.")}
        actions={def.ranged ? <RangePicker path="/reports" params={params} range={range} extra={keep} /> : null}
      />
      <div className="grid gap-6 lg:grid-cols-[13rem_1fr]">
        <nav aria-label={t("Reports")} className="space-y-4">
          {groups.map((g) => (
            <div key={g}>
              <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wide text-subtle">{t(g)}</div>
              <ul>
                {reports.filter((x) => x.group === g).map((x) => (
                  <li key={x.key}>
                    <Link href={`/reports?report=${x.key}`} aria-current={x.key === def.key ? "page" : undefined} className={cn("block rounded-md px-2 py-1.5 text-sm text-muted hover:bg-surface-2 hover:text-fg", x.key === def.key && "bg-accent-soft font-medium text-accent hover:bg-accent-soft hover:text-accent")}>
                      {t(x.label)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="min-w-0 space-y-6">
          {data.series ? (
            <Card>
              <CardHeader title={t("Daily trend")} description={rangeLabel(t, range)} />
              <CardBody><DailyChart data={data.series} showProfit /></CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader
              title={t(def.label)}
              description={<>{t(def.description)}{def.ranged ? <span className="ms-1 text-subtle">· {rangeLabel(t, range)}</span> : null}</>}
              actions={
                <div className="flex items-center gap-2">
                  {def.options ? (
                    <div className="inline-flex rounded-lg border border-border bg-surface p-0.5" role="group" aria-label={t(def.options.label)}>
                      {def.options.choices.map(([v, l]) => (
                        <Link key={v} href={`/reports?${new URLSearchParams({ ...rangeQs, report: def.key, [def.options!.name]: v })}`} className={cn("rounded-md px-2 py-1 text-xs font-medium text-muted hover:text-fg", optValue === v && "bg-accent-soft text-accent")}>{t(l)}</Link>
                      ))}
                    </div>
                  ) : null}
                  {can(ctx, "data.export") && data.rows.length ? <ButtonLink href={exportHref} size="sm"><Download className="h-3.5 w-3.5" /> CSV</ButtonLink> : null}
                </div>
              }
            />
            {data.rows.length === 0 ? <EmptyState icon={BarChart3} title={t("Nothing to show")} description={def.ranged ? t("No data for this period. Try a wider date range.") : t("No data yet.")} /> : (
              <Table>
                <THead><tr>{columns.map((c) => <Th key={c.key} className={numeric(c) ? "text-end" : undefined}>{t(c.label)}</Th>)}</tr></THead>
                <TBody>
                  {data.rows.map((row, i) => (
                    <Tr key={i}>{columns.map((c) => <Td key={c.key} className={numeric(c) ? "text-end" : undefined}><Cell c={c} r={row} tz={tz} t={t} /></Td>)}</Tr>
                  ))}
                </TBody>
                {Object.keys(totals).length ? (
                  <tfoot>
                    <tr className="border-t-2 border-border-strong bg-surface-2 font-semibold">
                      {columns.map((c, i) => (
                        <td key={c.key} className={cn("px-4 py-2.5 text-sm", numeric(c) && "text-end")}>
                          {c.key in totals ? (c.kind === "money" ? <Money value={totals[c.key]} /> : <span className="tabular">{Number(totals[c.key]).toLocaleString("en-PK")}</span>) : i === 0 ? t("Total ({n})", { n: data.rows.length }) : null}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                ) : null}
              </Table>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
