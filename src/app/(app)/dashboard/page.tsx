import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowRight, PackageOpen, ReceiptText, ShoppingCart } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Money, Notice, PageHeader, Stat } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { DailyChart } from "@/components/charts/daily-chart";
import { Delta, RangePicker, readRange } from "@/components/range-picker";
import { formatMoney } from "@/lib/money";
import { formatDateTime, rangeToInstants } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { alerts, dailySeries, deadStockSummary, positionKpis, recentActivity, salesKpis, topProducts } from "@/server/modules/reports/service";
import { onboardingChecklist } from "@/server/modules/tenants/service";

export const metadata: Metadata = { title: "Overview" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireTenant();
  if (!can(ctx, "dashboard.view")) redirect(can(ctx, "sales.create") ? "/pos" : "/products");
  const sp = await searchParams;
  const tz = ctx.settings.timezone;
  const { params, range, previous } = readRange(sp, tz);
  const r = { ...rangeToInstants(range, tz), tz };
  const p = { ...rangeToInstants(previous, tz), tz };
  const financial = can(ctx, "reports.financial");

  const data = await pageData(ctx, async (tx) => ({
    k: await salesKpis(tx, ctx, r),
    prev: await salesKpis(tx, ctx, p),
    pos: await positionKpis(tx, ctx),
    series: await dailySeries(tx, ctx, r),
    top: await topProducts(tx, ctx, r, 8),
    dead: await deadStockSummary(tx, ctx),
    al: await alerts(tx, ctx),
    recent: await recentActivity(tx, ctx),
    checklist: await onboardingChecklist(tx, ctx),
  }));
  const { k, prev, pos, series, top, al, recent, checklist } = data;
  const dead = data.dead.find((d) => d.days === 90) ?? { days: 90, products: 0, value: "0.00" };
  const pending = checklist.filter((c) => !c.done);
  const margin = Number(k.net_revenue) > 0 ? ((Number(k.gross_profit) / Number(k.net_revenue)) * 100).toFixed(1) : null;
  const alertItems = [
    al.stock_conflicts > 0 && { tone: "danger" as const, text: `${al.stock_conflicts} offline sale${al.stock_conflicts === 1 ? "" : "s"} sold more than recorded stock (last 30 days)`, href: "/sales?conflict=1" },
    al.negative_stock > 0 && { tone: "danger" as const, text: `${al.negative_stock} stock balance${al.negative_stock === 1 ? " is" : "s are"} below zero`, href: "/inventory?filter=negative" },
    al.disputed_fitments > 0 && { tone: "warning" as const, text: `${al.disputed_fitments} disputed fitment${al.disputed_fitments === 1 ? "" : "s"} to resolve`, href: "/parts/fitment?status=disputed" },
    al.overdue_customers > 0 && { tone: "warning" as const, text: `${al.overdue_customers} customer${al.overdue_customers === 1 ? " has" : "s have"} overdue balances`, href: "/reports?tab=receivables" },
    al.open_pos_overdue > 0 && { tone: "warning" as const, text: `${al.open_pos_overdue} purchase order${al.open_pos_overdue === 1 ? " is" : "s are"} past the expected date`, href: "/purchases?status=open" },
    pos.low_stock > 0 && { tone: "info" as const, text: `${pos.low_stock} product${pos.low_stock === 1 ? " is" : "s are"} at or below minimum stock`, href: "/reports?tab=replenishment" },
  ].filter((x): x is { tone: "danger" | "warning" | "info"; text: string; href: string } => Boolean(x));

  return (
    <div>
      <PageHeader
        title={`${greeting(tz)}, ${ctx.user.fullName.split(" ")[0]}`}
        description={`${ctx.settings.name} · ${range.label} · all branches you can access`}
        actions={<RangePicker path="/dashboard" params={params} range={range} />}
      />

      {sp.welcome ? <div className="mb-5"><Notice tone="success" title="Your business is set up">Add products and opening stock to see your numbers here.</Notice></div> : null}

      {pending.length > 0 ? (
        <Card className="mb-6">
          <CardHeader title="Finish getting started" description={`${checklist.length - pending.length} of ${checklist.length} done — these tick off automatically as you work.`} />
          <CardBody className="flex flex-wrap gap-2">
            {pending.map((c) => (
              <Link key={c.key} href={c.href} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm hover:border-accent hover:text-accent">
                {c.label} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ))}
          </CardBody>
        </Card>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Net sales" value={formatMoney(k.net_sales)} sub={<Delta curr={k.net_sales} prev={prev.net_sales} />} definition="Completed sales total (incl. tax) minus returns created in the period. Voided sales excluded." />
        {financial ? (
          <Stat label="Gross profit" value={formatMoney(k.gross_profit)} sub={margin ? <>{margin}% margin · <Delta curr={k.gross_profit} prev={prev.gross_profit} /></> : <Delta curr={k.gross_profit} prev={prev.gross_profit} />} definition="Net revenue excluding tax minus cost of goods sold. Cost is the weighted average cost recorded at the moment of each sale." />
        ) : (
          <Stat label="Sales" value={k.sale_count.toLocaleString()} sub={<Delta curr={k.sale_count} prev={prev.sale_count} />} definition="Number of completed sales in the period." />
        )}
        <Stat label="Money received" value={formatMoney(k.money_in)} sub={<>Refunds {formatMoney(k.refunds)}</>} definition="Payments taken at sale plus customer collections, minus refunds for returns and voided sales, in the period." />
        <Stat label="Sales count" value={k.sale_count.toLocaleString()} sub={Number(k.sale_count) > 0 ? <>Avg {formatMoney((Number(k.gross_sales) / k.sale_count).toFixed(2))} per sale</> : "No sales yet"} definition="Completed sales created in the period. Average = gross sales ÷ count." />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {can(ctx, "customers.view") ? <Stat label="Customers owe you" value={formatMoney(pos.receivables)} href="/reports?tab=receivables" definition="Sum of positive customer balances in the customer subledger, right now." /> : null}
        {can(ctx, "suppliers.view") ? <Stat label="You owe suppliers" value={formatMoney(pos.payables)} href="/reports?tab=payables" definition="Sum of positive supplier balances in the supplier subledger, right now." /> : null}
        {can(ctx, "products.view_cost") ? <Stat label="Inventory value" value={formatMoney(pos.inventory_value)} sub={`${pos.products.toLocaleString()} active products`} href="/reports?tab=valuation" definition="Σ max(quantity on hand, 0) × weighted average cost, across all warehouses, right now." /> : null}
        <Stat label="Out of stock" value={pos.out_of_stock.toLocaleString()} tone={pos.out_of_stock > 0 ? "warning" : undefined} sub={`${pos.low_stock} low · ${pos.negative_stock} negative`} href="/inventory?filter=out" definition="Active products whose total on-hand quantity across warehouses is zero or less. Low = at or below the product's minimum stock." />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader title="Daily performance" description={`${range.label}, ${tz} days. Returns are deducted on the day they happen.`} />
          <CardBody><DailyChart data={series} showProfit={financial} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Needs attention" />
          <CardBody className="space-y-2">
            {alertItems.length === 0 ? (
              <p className="py-6 text-center text-sm text-subtle">Nothing needs attention right now.</p>
            ) : (
              alertItems.map((a) => (
                <Link key={a.href} href={a.href} className="flex items-start gap-2.5 rounded-lg border border-border p-3 text-sm hover:border-border-strong">
                  <AlertTriangle className={a.tone === "danger" ? "mt-0.5 h-4 w-4 shrink-0 text-danger" : a.tone === "warning" ? "mt-0.5 h-4 w-4 shrink-0 text-warning" : "mt-0.5 h-4 w-4 shrink-0 text-info"} />
                  <span className="flex-1">{a.text}</span>
                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 text-subtle" />
                </Link>
              ))
            )}
            {dead.products > 0 ? (
              <Link href="/reports?tab=dead-stock" className="mt-2 block rounded-lg bg-surface-2 p-3 text-sm hover:bg-surface-3">
                <span className="font-medium">{dead.products} products</span> haven&apos;t sold in 90 days{can(ctx, "products.view_cost") ? <> — <Money value={dead.value} /> tied up</> : null}.
              </Link>
            ) : null}
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Top products" description="By units sold, net of returns" actions={can(ctx, "reports.view") ? <ButtonLink href="/reports?tab=profit" size="sm" variant="ghost">Profit report</ButtonLink> : null} />
          {top.length === 0 ? (
            <EmptyState icon={PackageOpen} title="No products sold in this period" description="Sales you make at the POS appear here." action={can(ctx, "sales.create") ? <ButtonLink href="/pos" variant="primary" size="sm"><ShoppingCart className="h-4 w-4" /> Open POS</ButtonLink> : null} />
          ) : (
            <Table>
              <THead><tr><Th>Product</Th><Th className="text-right">Units</Th><Th className="text-right">Revenue</Th>{financial ? <Th className="text-right">Margin</Th> : null}<Th className="text-right">On hand</Th></tr></THead>
              <TBody>
                {top.map((t) => (
                  <Tr key={t.product_id}>
                    <Td><Link href={`/products/${t.product_id}`} className="font-medium hover:text-accent">{t.name}</Link><div className="text-xs text-subtle">{t.sku}</div></Td>
                    <Td className="tabular text-right">{t.qty}</Td>
                    <Td className="text-right"><Money value={t.revenue} /></Td>
                    {financial ? <Td className="tabular text-right">{t.margin_pct ? `${t.margin_pct}%` : "—"}</Td> : null}
                    <Td className="tabular text-right">{t.on_hand <= 0 ? <Badge tone="danger">{t.on_hand}</Badge> : t.on_hand}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Recent sales" actions={can(ctx, "sales.view") ? <ButtonLink href="/sales" size="sm" variant="ghost">All sales</ButtonLink> : null} />
          {recent.recentSales.length === 0 ? (
            <EmptyState icon={ReceiptText} title="No sales yet" description="Your latest invoices will show here." />
          ) : (
            <Table>
              <THead><tr><Th>Invoice</Th><Th>Customer</Th><Th className="text-right">Total</Th><Th className="text-right">Paid</Th></tr></THead>
              <TBody>
                {recent.recentSales.map((s) => (
                  <Tr key={s.id}>
                    <Td>
                      <Link href={`/sales/${s.id}`} className="font-medium hover:text-accent">{s.number}</Link>
                      <div className="text-xs text-subtle">{formatDateTime(s.created_at, tz)}</div>
                    </Td>
                    <Td>{s.customer ?? <span className="text-subtle">Walk-in</span>} {s.status === "voided" ? <Badge tone="danger">Voided</Badge> : null} {s.stock_conflict ? <Badge tone="warning">Stock conflict</Badge> : null}</Td>
                    <Td className="text-right"><Money value={s.total} /></Td>
                    <Td className="text-right"><Money value={s.paid_total} muted /></Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      </div>
    </div>
  );
}

function greeting(tz: string) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: tz }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
