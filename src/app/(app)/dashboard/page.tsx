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
import { Delta, RangePicker, rangeLabel, readRange } from "@/components/range-picker";
import { formatMoney } from "@/lib/money";
import { formatDateTime, rangeToInstants } from "@/lib/dates";
import { getT } from "@/i18n/server";
import type { T } from "@/i18n/translate";
import { can, requireTenant } from "@/server/context";
import { alerts, dailySeries, deadStockSummary, positionKpis, recentActivity, salesKpis, topProducts } from "@/server/modules/reports/service";
import { onboardingChecklist } from "@/server/modules/tenants/service";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Overview") };
}

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireTenant();
  if (!can(ctx, "dashboard.view")) redirect(can(ctx, "sales.create") ? "/pos" : "/products");
  const sp = await searchParams;
  const t = await getT();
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
    al.stock_conflicts > 0 && { tone: "danger" as const, text: al.stock_conflicts === 1 ? t("{n} offline sale sold more than recorded stock (last 30 days)", { n: al.stock_conflicts }) : t("{n} offline sales sold more than recorded stock (last 30 days)", { n: al.stock_conflicts }), href: "/sales?conflict=1" },
    al.negative_stock > 0 && { tone: "danger" as const, text: al.negative_stock === 1 ? t("{n} stock balance is below zero", { n: al.negative_stock }) : t("{n} stock balances are below zero", { n: al.negative_stock }), href: "/inventory?filter=negative" },
    al.disputed_fitments > 0 && { tone: "warning" as const, text: al.disputed_fitments === 1 ? t("{n} disputed fitment to resolve", { n: al.disputed_fitments }) : t("{n} disputed fitments to resolve", { n: al.disputed_fitments }), href: "/parts/fitment?status=disputed" },
    al.overdue_customers > 0 && { tone: "warning" as const, text: al.overdue_customers === 1 ? t("{n} customer has overdue balances", { n: al.overdue_customers }) : t("{n} customers have overdue balances", { n: al.overdue_customers }), href: "/reports?report=receivables" },
    al.open_pos_overdue > 0 && { tone: "warning" as const, text: al.open_pos_overdue === 1 ? t("{n} purchase order is past the expected date", { n: al.open_pos_overdue }) : t("{n} purchase orders are past the expected date", { n: al.open_pos_overdue }), href: "/purchases?status=open" },
    pos.low_stock > 0 && { tone: "info" as const, text: pos.low_stock === 1 ? t("{n} product is at or below minimum stock", { n: pos.low_stock }) : t("{n} products are at or below minimum stock", { n: pos.low_stock }), href: "/reports?report=replenishment" },
  ].filter((x): x is { tone: "danger" | "warning" | "info"; text: string; href: string } => Boolean(x));

  return (
    <div>
      <PageHeader
        title={greeting(t, tz, ctx.user.fullName.split(" ")[0])}
        description={t("{business} · {range} · all branches you can access", { business: ctx.settings.name, range: rangeLabel(t, range) })}
        actions={<RangePicker path="/dashboard" params={params} range={range} />}
      />

      {sp.welcome ? <div className="mb-5"><Notice tone="success" title={t("Your business is set up")}>{t("Add products and opening stock to see your numbers here.")}</Notice></div> : null}

      {pending.length > 0 ? (
        <Card className="mb-6">
          <CardHeader title={t("Finish getting started")} description={t("{done} of {total} done — these tick off automatically as you work.", { done: checklist.length - pending.length, total: checklist.length })} />
          <CardBody className="flex flex-wrap gap-2">
            {pending.map((c) => (
              <Link key={c.key} href={c.href} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm hover:border-accent hover:text-accent">
                {t(c.label)} <ArrowRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
              </Link>
            ))}
          </CardBody>
        </Card>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={t("Net sales")} value={formatMoney(k.net_sales)} sub={<Delta curr={k.net_sales} prev={prev.net_sales} />} definition={t("Completed sales total (incl. tax) minus returns created in the period. Voided sales excluded.")} />
        {financial ? (
          <Stat label={t("Gross profit")} value={formatMoney(k.gross_profit)} sub={margin ? <>{t("{pct}% margin", { pct: margin })} · <Delta curr={k.gross_profit} prev={prev.gross_profit} /></> : <Delta curr={k.gross_profit} prev={prev.gross_profit} />} definition={t("Net revenue excluding tax minus cost of goods sold. Cost is the weighted average cost recorded at the moment of each sale.")} />
        ) : (
          <Stat label={t("Sales")} value={k.sale_count.toLocaleString()} sub={<Delta curr={k.sale_count} prev={prev.sale_count} />} definition={t("Number of completed sales in the period.")} />
        )}
        <Stat label={t("Money received")} value={formatMoney(k.money_in)} sub={t("Refunds {amount}", { amount: formatMoney(k.refunds) })} definition={t("Payments taken at sale plus customer collections, minus refunds for returns and voided sales, in the period.")} />
        <Stat label={t("Sales count")} value={k.sale_count.toLocaleString()} sub={Number(k.sale_count) > 0 ? t("Avg {amount} per sale", { amount: formatMoney((Number(k.gross_sales) / k.sale_count).toFixed(2)) }) : t("No sales yet")} definition={t("Completed sales created in the period. Average = gross sales ÷ count.")} />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {can(ctx, "customers.view") ? <Stat label={t("Customers owe you")} value={formatMoney(pos.receivables)} href="/reports?report=receivables" definition={t("Sum of positive customer balances in the customer subledger, right now.")} /> : null}
        {can(ctx, "suppliers.view") ? <Stat label={t("You owe suppliers")} value={formatMoney(pos.payables)} href="/reports?report=payables" definition={t("Sum of positive supplier balances in the supplier subledger, right now.")} /> : null}
        {can(ctx, "products.view_cost") ? <Stat label={t("Inventory value")} value={formatMoney(pos.inventory_value)} sub={t("{n} active products", { n: pos.products.toLocaleString() })} href="/reports?report=valuation" definition={t("Σ max(quantity on hand, 0) × weighted average cost, across all warehouses, right now.")} /> : null}
        <Stat label={t("Out of stock")} value={pos.out_of_stock.toLocaleString()} tone={pos.out_of_stock > 0 ? "warning" : undefined} sub={t("{low} low · {negative} negative", { low: pos.low_stock, negative: pos.negative_stock })} href="/inventory?filter=out" definition={t("Active products whose total on-hand quantity across warehouses is zero or less. Low = at or below the product's minimum stock.")} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader title={t("Daily performance")} description={t("{range}, {tz} days. Returns are deducted on the day they happen.", { range: rangeLabel(t, range), tz })} />
          <CardBody><DailyChart data={series} showProfit={financial} /></CardBody>
        </Card>
        <Card>
          <CardHeader title={t("Needs attention")} />
          <CardBody className="space-y-2">
            {alertItems.length === 0 ? (
              <p className="py-6 text-center text-sm text-subtle">{t("Nothing needs attention right now.")}</p>
            ) : (
              alertItems.map((a) => (
                <Link key={a.href} href={a.href} className="flex items-start gap-2.5 rounded-lg border border-border p-3 text-sm hover:border-border-strong">
                  <AlertTriangle className={a.tone === "danger" ? "mt-0.5 h-4 w-4 shrink-0 text-danger" : a.tone === "warning" ? "mt-0.5 h-4 w-4 shrink-0 text-warning" : "mt-0.5 h-4 w-4 shrink-0 text-info"} />
                  <span className="flex-1">{a.text}</span>
                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 text-subtle rtl:-scale-x-100" />
                </Link>
              ))
            )}
            {dead.products > 0 ? (
              <Link href="/reports?report=dead-stock" className="mt-2 block rounded-lg bg-surface-2 p-3 text-sm hover:bg-surface-3">
                {can(ctx, "products.view_cost")
                  ? t("{n} products haven't sold in 90 days — {amount} tied up.", { n: dead.products, amount: formatMoney(dead.value) })
                  : t("{n} products haven't sold in 90 days.", { n: dead.products })}
              </Link>
            ) : null}
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title={t("Top products")} description={t("By units sold, net of returns")} actions={can(ctx, "reports.view") ? <ButtonLink href="/reports?report=profit" size="sm" variant="ghost">{t("Profit report")}</ButtonLink> : null} />
          {top.length === 0 ? (
            <EmptyState icon={PackageOpen} title={t("No products sold in this period")} description={t("Sales you make at the POS appear here.")} action={can(ctx, "sales.create") ? <ButtonLink href="/pos" variant="primary" size="sm"><ShoppingCart className="h-4 w-4" /> {t("Open POS")}</ButtonLink> : null} />
          ) : (
            <Table>
              <THead><tr><Th>{t("Product")}</Th><Th className="text-end">{t("Units")}</Th><Th className="text-end">{t("Revenue")}</Th>{financial ? <Th className="text-end">{t("Margin")}</Th> : null}<Th className="text-end">{t("On hand")}</Th></tr></THead>
              <TBody>
                {top.map((p) => (
                  <Tr key={p.product_id}>
                    <Td><Link href={`/products/${p.product_id}`} className="font-medium hover:text-accent">{p.name}</Link><div className="text-xs text-subtle">{p.sku}</div></Td>
                    <Td className="tabular text-end">{p.qty}</Td>
                    <Td className="text-end"><Money value={p.revenue} /></Td>
                    {financial ? <Td className="tabular text-end">{p.margin_pct ? `${p.margin_pct}%` : "—"}</Td> : null}
                    <Td className="tabular text-end">{p.on_hand <= 0 ? <Badge tone="danger">{p.on_hand}</Badge> : p.on_hand}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title={t("Recent sales")} actions={can(ctx, "sales.view") ? <ButtonLink href="/sales" size="sm" variant="ghost">{t("All sales")}</ButtonLink> : null} />
          {recent.recentSales.length === 0 ? (
            <EmptyState icon={ReceiptText} title={t("No sales yet")} description={t("Your latest invoices will show here.")} />
          ) : (
            <Table>
              <THead><tr><Th>{t("Invoice")}</Th><Th>{t("Customer")}</Th><Th className="text-end">{t("Total")}</Th><Th className="text-end">{t("Paid")}</Th></tr></THead>
              <TBody>
                {recent.recentSales.map((s) => (
                  <Tr key={s.id}>
                    <Td>
                      <Link href={`/sales/${s.id}`} className="font-medium hover:text-accent">{s.number}</Link>
                      <div className="text-xs text-subtle">{formatDateTime(s.created_at, tz)}</div>
                    </Td>
                    <Td>{s.customer ?? <span className="text-subtle">{t("Walk-in")}</span>} {s.status === "voided" ? <Badge tone="danger">{t("Voided")}</Badge> : null} {s.stock_conflict ? <Badge tone="warning">{t("Stock conflict")}</Badge> : null}</Td>
                    <Td className="text-end"><Money value={s.total} /></Td>
                    <Td className="text-end"><Money value={s.paid_total} muted /></Td>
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

function greeting(t: T, tz: string, name: string) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: tz }).format(new Date()));
  return h < 12 ? t("Good morning, {name}", { name }) : h < 17 ? t("Good afternoon, {name}", { name }) : t("Good evening, {name}", { name });
}
