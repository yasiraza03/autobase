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
import { RangePicker, readRange } from "@/components/range-picker";
import { formatDateTime, rangeToInstants } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { listSales } from "@/server/modules/sales/service";

export const metadata: Metadata = { title: "Sales" };

export default async function SalesPage({ searchParams }: PageProps<"/sales">) {
  const ctx = await requireTenant("sales.view");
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
      <PageHeader
        title="Sales"
        description={conflicts ? "Offline sales that sold more than the recorded stock. Check the shelf and correct stock with a count or adjustment." : `${range.label} · invoices, returns and voids`}
        actions={
          <>
            {can(ctx, "data.export") ? <a href={`/api/v1/exports/sales?from=${start.toISOString()}&to=${end.toISOString()}`} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-surface-2 hover:text-fg"><Download className="h-4 w-4" /> Export</a> : null}
            {can(ctx, "sales.create") ? <ButtonLink href="/pos" variant="primary"><ShoppingCart className="h-4 w-4" /> New sale</ButtonLink> : null}
          </>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <form action="/sales" className="flex flex-1 flex-wrap items-center gap-2">
            {Object.entries(params).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
            <Input name="q" defaultValue={s("q")} placeholder="Invoice number or customer" className="max-w-xs" />
            <Select name="status" defaultValue={s("status") ?? ""} className="w-40"><option value="">All statuses</option><option value="completed">Completed</option><option value="voided">Voided</option></Select>
            <button className="h-9 rounded-lg bg-ink px-4 text-sm font-medium text-ink-fg" type="submit">Filter</button>
            <Link href={conflicts ? "/sales" : "/sales?conflict=1"} className="text-sm text-accent hover:underline">{conflicts ? "Show all sales" : "Stock conflicts"}</Link>
          </form>
          {!conflicts ? <RangePicker path="/sales" params={params} range={range} extra={extra} /> : null}
        </div>
        {data.rows.length === 0 ? <EmptyState icon={ReceiptText} title={conflicts ? "No stock conflicts" : "No sales in this period"} description={conflicts ? "All offline sales matched available stock." : "Try a wider date range."} /> : (
          <Table>
            <THead><tr><Th>Invoice</Th><Th>Date</Th><Th>Customer</Th><Th className="text-right">Items</Th><Th className="text-right">Total</Th><Th className="text-right">Paid</Th><Th>By</Th></tr></THead>
            <TBody>
              {data.rows.map((r) => (
                <Tr key={r.id}>
                  <Td>
                    <Link href={`/sales/${r.id}`} className="font-medium hover:text-accent">{r.number}</Link>
                    <div className="mt-0.5 flex gap-1">{r.status === "voided" ? <Badge tone="danger">Voided</Badge> : null}{r.origin === "offline" ? <Badge tone="info">Offline</Badge> : null}{r.stockConflict ? <Badge tone="warning">Stock conflict</Badge> : null}</div>
                  </Td>
                  <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(r.createdAt, tz)}</Td>
                  <Td>{r.customerName ?? <span className="text-subtle">Walk-in</span>}</Td>
                  <Td className="tabular text-right">{r.itemCount}</Td>
                  <Td className="text-right"><Money value={r.total} /></Td>
                  <Td className="text-right">{Number(r.paidTotal) < Number(r.total) ? <span className="text-warning"><Money value={r.paidTotal} muted /></span> : <Money value={r.paidTotal} muted />}</Td>
                  <Td className="text-xs text-muted">{r.userName}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
        {data.hasMore || page > 1 ? (
          <div className="flex justify-between border-t border-border px-4 py-3 text-sm">
            {page > 1 ? <Link className="text-accent" href={pageHref(page - 1)}>← Newer</Link> : <span />}
            {data.hasMore ? <Link className="text-accent" href={pageHref(page + 1)}>Older →</Link> : null}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
