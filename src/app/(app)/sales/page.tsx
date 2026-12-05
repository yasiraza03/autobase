import type { Metadata } from "next";
import Link from "next/link";
import { Download, ReceiptText, ShoppingCart } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { EmptyState, Money, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { RangePicker, rangeLabel, readRange } from "@/components/range-picker";
import { formatDateTime, rangeToInstants } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { listSales } from "@/server/modules/sales/service";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Past sales") };
}

export default async function SalesPage({ searchParams }: PageProps<"/sales">) {
  const ctx = await requireTenant("sales.view");
  const t = await getT();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const tz = ctx.settings.timezone;
  const { params, range } = readRange(sp, tz);
  const { start, end } = rangeToInstants(range, tz);
  const page = Number(s("page") ?? 1) || 1;
  const conflicts = s("conflict") === "1";
  const data = await pageData(ctx, (tx) => listSales(tx, ctx, { q: s("q"), status: s("status"), from: conflicts ? undefined : start, to: conflicts ? undefined : end, conflicts, page }));
  const extra: Record<string, string> = Object.fromEntries(Object.entries({ q: s("q") ?? "", status: s("status") ?? "" }).filter(([, v]) => v));
  const pageHref = (p: number) => `/sales?${new URLSearchParams({ ...extra, ...params, ...(conflicts ? { conflict: "1" } : {}), page: String(p) } as Record<string, string>)}`;
  return (
    <div>
      <PageHeader manage="sales"
        title={t("Past sales")}
        description={conflicts ? t("Sales made without internet that sold more than the stock showed. Check the shelf, then fix the count in Stock count & moves.") : t("{range} · bills, returns and cancelled bills", { range: rangeLabel(t, range) })}
        actions={
          <>
            {can(ctx, "data.export") ? <a href={`/api/v1/exports/sales?from=${start.toISOString()}&to=${end.toISOString()}`} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-surface-2 hover:text-fg"><Download className="h-4 w-4" /> {t("Download")}</a> : null}
            {can(ctx, "sales.create") ? <ButtonLink href="/pos" variant="primary"><ShoppingCart className="h-4 w-4" /> {t("New sale")}</ButtonLink> : null}
          </>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <form action="/sales" className="flex flex-1 flex-wrap items-center gap-2">
            {Object.entries(params).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
            <Input name="q" defaultValue={s("q")} placeholder={t("Bill number or customer")} className="max-w-xs" />
            <Select name="status" defaultValue={s("status") ?? ""} className="w-40"><option value="">{t("All bills")}</option><option value="completed">{t("Completed")}</option><option value="voided">{t("Cancelled")}</option></Select>
            <button className="h-9 rounded-lg bg-ink px-4 text-sm font-medium text-ink-fg" type="submit">{t("Search")}</button>
            <Link href={conflicts ? "/sales" : "/sales?conflict=1"} className="text-sm text-accent hover:underline">{conflicts ? t("Show all sales") : t("Sold more than stock")}</Link>
          </form>
          {!conflicts ? <RangePicker path="/sales" params={params} range={range} extra={extra} /> : null}
        </div>
        {data.rows.length === 0 ? <EmptyState icon={ReceiptText} title={conflicts ? t("No sales above stock") : t("No sales in this period")} description={conflicts ? t("No sale went above the stock count.") : t("Try a longer date range.")} /> : (
          <Table resource="sales">
            <THead><Tr><Th>{t("Bill")}</Th><Th>{t("Date")}</Th><Th>{t("Customer")}</Th><Th className="text-end">{t("Items")}</Th><Th className="text-end">{t("Total")}</Th><Th className="text-end">{t("Paid")}</Th><Th>{t("Sold by")}</Th></Tr></THead>
            <TBody>
              {data.rows.map((r) => (
                <Tr key={r.id}>
                  <Td>
                    <Link href={`/sales/${r.id}`} className="font-medium hover:text-accent">{r.number}</Link>
                    <div className="mt-0.5 flex gap-1">{r.status === "voided" ? <Badge tone="danger">{t("Cancelled")}</Badge> : null}{r.origin === "offline" ? <Badge tone="info">{t("Sold offline")}</Badge> : null}{r.stockConflict ? <Badge tone="warning">{t("Sold more than stock")}</Badge> : null}</div>
                  </Td>
                  <Td className="whitespace-nowrap text-xs text-muted"><span dir="ltr">{formatDateTime(r.createdAt, tz)}</span></Td>
                  <Td>{r.customerName ?? <span className="text-subtle">{t("Walk-in")}</span>}</Td>
                  <Td className="tabular text-end">{r.itemCount}</Td>
                  <Td className="text-end"><Money value={r.total} /></Td>
                  <Td className="text-end">{Number(r.paidTotal) < Number(r.total) ? <span className="text-warning"><Money value={r.paidTotal} muted /></span> : <Money value={r.paidTotal} muted />}</Td>
                  <Td className="text-xs text-muted">{r.userName}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
        {data.hasMore || page > 1 ? (
          <div className="flex justify-between border-t border-border px-4 py-3 text-sm">
            {page > 1 ? <Link className="text-accent" href={pageHref(page - 1)}><span className="inline-block rtl:-scale-x-100">←</span> {t("Newer")}</Link> : <span />}
            {data.hasMore ? <Link className="text-accent" href={pageHref(page + 1)}>{t("Older")} <span className="inline-block rtl:-scale-x-100">→</span></Link> : null}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
