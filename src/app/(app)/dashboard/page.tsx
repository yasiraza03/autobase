import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowRight, BarChart3, ChevronDown, HandCoins, PackageOpen, PackagePlus, ShoppingCart, UserPlus, Wallet, type LucideIcon } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Notice, Stat } from "@/components/ui/misc";
import { AskBox } from "@/components/ui/ask-box";
import { ContactButtons } from "@/components/parties/contact-buttons";
import { DailyChart } from "@/components/charts/daily-chart";
import { readRange } from "@/components/range-picker";
import { formatMoney, formatRupees } from "@/lib/money";
import { addDays, formatDate, localDateString, rangeToInstants } from "@/lib/dates";
import { cn } from "@/lib/text";
import { getT } from "@/i18n/server";
import type { T } from "@/i18n/translate";
import { can, requireTenant } from "@/server/context";
import { alerts, dailySeries, positionKpis, runningLow, salesKpis, topProducts } from "@/server/modules/reports/service";
import { receivablesAgeing } from "@/server/modules/finance/ledger";
import { onboardingChecklist } from "@/server/modules/tenants/service";
import { askAction } from "../assistant/actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Home") };
}

/**
 * The home screen answers what a shopkeeper asks first: how much did I sell
 * today, who owes me, what's running out, and puts the everyday actions one tap
 * away. Charts and detail sit below, folded away.
 */
export default async function HomePage({ searchParams }: PageProps<"/dashboard">) {
  const ctx = await requireTenant();
  if (!can(ctx, "dashboard.view")) redirect(can(ctx, "sales.create") ? "/pos" : "/products");
  const sp = await searchParams;
  const t = await getT();
  const tz = ctx.settings.timezone;
  const today = localDateString(new Date(), tz);
  const day = (ymd: string) => ({ ...rangeToInstants({ from: ymd, to: ymd }, tz), tz });
  const { range } = readRange({}, tz);
  const month = { ...rangeToInstants(range, tz), tz };
  const financial = can(ctx, "reports.financial");
  const seeCustomers = can(ctx, "customers.view");
  const seeStock = can(ctx, "products.view");

  const data = await pageData(ctx, async (tx) => ({
    today: await salesKpis(tx, ctx, day(today)),
    yesterday: await salesKpis(tx, ctx, day(addDays(today, -1))),
    month: await salesKpis(tx, ctx, month),
    pos: await positionKpis(tx, ctx),
    owing: seeCustomers ? await receivablesAgeing(tx, ctx.tenantId) : [],
    low: seeStock ? await runningLow(tx, ctx, 6) : [],
    series: await dailySeries(tx, ctx, month),
    top: await topProducts(tx, ctx, month, 6),
    al: await alerts(tx, ctx),
    checklist: await onboardingChecklist(tx, ctx),
  }));
  const { pos, al, checklist } = data;
  const pending = checklist.filter((c) => !c.done);

  const actions: { href: string; label: string; icon: LucideIcon; primary?: boolean }[] = [
    can(ctx, "sales.create") && { href: "/pos", label: t("Sell"), icon: ShoppingCart, primary: true },
    can(ctx, "customers.collect") && { href: "/customers?balance=1", label: t("Take payment"), icon: HandCoins },
    can(ctx, "expenses.manage") && { href: "/expenses", label: t("Add expense"), icon: Wallet },
    can(ctx, "products.manage") && { href: "/products/new", label: t("Add item"), icon: PackagePlus },
    can(ctx, "customers.manage") && { href: "/customers?new=1", label: t("Add customer"), icon: UserPlus },
  ].filter((a): a is { href: string; label: string; icon: LucideIcon; primary?: boolean } => Boolean(a)).slice(0, 4);

  const attention = [
    al.stock_conflicts > 0 && { text: al.stock_conflicts === 1 ? t("{n} offline sale sold more than recorded stock (last 30 days)", { n: al.stock_conflicts }) : t("{n} offline sales sold more than recorded stock (last 30 days)", { n: al.stock_conflicts }), href: "/sales?conflict=1" },
    al.negative_stock > 0 && { text: al.negative_stock === 1 ? t("{n} item shows less than zero in stock. Please count it.", { n: al.negative_stock }) : t("{n} items show less than zero in stock. Please count them.", { n: al.negative_stock }), href: "/inventory?filter=negative" },
    al.overdue_customers > 0 && seeCustomers && { text: al.overdue_customers === 1 ? t("{n} customer hasn't paid for over 30 days", { n: al.overdue_customers }) : t("{n} customers haven't paid for over 30 days", { n: al.overdue_customers }), href: "/reports?report=receivables" },
    al.open_pos_overdue > 0 && { text: al.open_pos_overdue === 1 ? t("{n} order from a supplier is late", { n: al.open_pos_overdue }) : t("{n} orders from suppliers are late", { n: al.open_pos_overdue }), href: "/purchases?status=open" },
    al.disputed_fitments > 0 && { text: al.disputed_fitments === 1 ? t("{n} disputed fitment to resolve", { n: al.disputed_fitments }) : t("{n} disputed fitments to resolve", { n: al.disputed_fitments }), href: "/parts/fitment?status=disputed" },
  ].filter((x): x is { text: string; href: string } => Boolean(x));

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] sm:text-3xl">{greeting(t, tz, ctx.user.fullName.split(" ")[0])}</h1>
        <p className="mt-1 text-[15px] text-muted">{ctx.settings.name} · {formatDate(new Date(), tz)}</p>
      </div>

      {sp.welcome ? <Notice tone="success" title={t("Your business is set up")}>{t("Add your items and how many you have, then make your first sale.")}</Notice> : null}

      {can(ctx, "assistant.use") ? (
        <AskBox action={askAction} goTo="/assistant" big placeholder={t("Ask anything, e.g. How much did I sell today?")} />
      ) : null}

      {/* Today */}
      <section className="rounded-xl border border-border bg-surface p-5 shadow-card" aria-labelledby="today-h">
        <h2 id="today-h" className="text-[15px] font-medium text-muted">{t("Today's sales")}</h2>
        <p className="mt-1 text-[40px] font-semibold leading-none tracking-[-0.02em] tabular-nums"><bdi dir="ltr">{formatRupees(data.today.net_sales)}</bdi></p>
        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-border pt-4 sm:grid-cols-3">
          <Figure label={t("Bills today")} value={data.today.sale_count.toLocaleString()} />
          <Figure label={t("Money received today")} value={formatRupees(data.today.money_in)} />
          <Figure label={t("Yesterday's sales")} value={formatRupees(data.yesterday.net_sales)} className="col-span-2 sm:col-span-1" />
        </div>
        {can(ctx, "sales.view") ? <Link href="/sales" className="mt-4 inline-flex min-h-10 items-center gap-1.5 text-[15px] font-medium text-accent hover:underline">{t("See today's bills")} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" /></Link> : null}
      </section>

      {actions.length ? (
        <nav aria-label={t("Quick actions")} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {actions.map((a) => (
            <Link key={a.href} href={a.href} className={cn("flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border p-3 text-center text-[16px] font-semibold transition-colors", a.primary ? "border-accent bg-accent text-accent-fg hover:bg-accent-hover" : "border-border bg-surface hover:border-fg/30 hover:bg-surface-2")}>
              <a.icon className="h-7 w-7" strokeWidth={1.9} />
              {a.label}
            </Link>
          ))}
        </nav>
      ) : null}

      {pending.length > 0 ? (
        <Card>
          <CardHeader title={t("Finish getting started")} description={t("{done} of {total} done. These tick off by themselves as you work.", { done: checklist.length - pending.length, total: checklist.length })} />
          <CardBody className="grid gap-2 sm:grid-cols-2">
            {pending.map((c) => (
              <Link key={c.key} href={c.href} className="flex min-h-12 items-center justify-between gap-2 rounded-lg border border-border px-4 text-[15px] font-medium hover:border-accent hover:text-accent">
                {t(c.label)} <ArrowRight className="h-4 w-4 shrink-0 rtl:-scale-x-100" />
              </Link>
            ))}
          </CardBody>
        </Card>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        {seeCustomers ? (
          <Card>
            <CardHeader
              title={t("Who owes you")}
              description={data.owing.length ? (data.owing.length === 1 ? t("{amount} in total, from 1 person", { amount: formatRupees(pos.receivables) }) : t("{amount} in total, from {n} people", { amount: formatRupees(pos.receivables), n: data.owing.length })) : undefined}
              actions={data.owing.length ? <ButtonLink href="/customers?balance=1" size="sm" variant="ghost">{t("See all")}</ButtonLink> : null}
            />
            {data.owing.length === 0 ? (
              <p className="px-5 pb-6 pt-1 text-[15px] text-muted">{t("Nobody owes you money right now.")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {data.owing.slice(0, 5).map((c) => (
                  <li key={c.party_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3">
                    <Link href={`/customers/${c.party_id}`} className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium hover:text-accent">{c.name}</span>
                      <span className="block text-[15px] font-semibold tabular-nums"><bdi dir="ltr">{formatRupees(c.balance)}</bdi></span>
                    </Link>
                    <ContactButtons name={c.name} phone={c.phone} shop={ctx.settings.name} amount={c.balance} compact />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}

        {seeStock ? (
          <Card>
            <CardHeader title={t("Running low")} description={data.low.length ? t("Order these soon.") : undefined} actions={data.low.length && can(ctx, "reports.view") ? <ButtonLink href="/reports?report=replenishment" size="sm" variant="ghost">{t("See all")}</ButtonLink> : null} />
            {data.low.length === 0 ? (
              <p className="px-5 pb-6 pt-1 text-[15px] text-muted">{t("Nothing is running low. Set a warning level on an item to be told here.")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {data.low.map((p) => (
                  <li key={p.product_id}>
                    <Link href={`/products/${p.product_id}`} className="flex min-h-14 items-center gap-3 px-5 py-2.5 hover:bg-surface-2">
                      <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{p.name}</span>
                      <span className={cn("shrink-0 rounded-sm px-2 py-1 text-[13px] font-semibold", p.on_hand <= 0 ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>
                        {p.on_hand <= 0 ? t("Finished") : t("{n} left", { n: p.on_hand })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}
      </div>

      {attention.length ? (
        <Card>
          <CardHeader title={t("Needs your attention")} />
          <CardBody className="space-y-2">
            {attention.map((a) => (
              <Link key={a.href} href={a.href} className="flex min-h-12 items-center gap-3 rounded-lg border border-border px-3 py-2 text-[15px] hover:border-border-strong">
                <AlertTriangle className="h-5 w-5 shrink-0 text-warning" />
                <span className="flex-1">{a.text}</span>
                <ArrowRight className="h-4 w-4 text-subtle rtl:-scale-x-100" />
              </Link>
            ))}
          </CardBody>
        </Card>
      ) : null}

      {/* Detail for those who want it, folded away by default. */}
      <details className="group rounded-xl border border-border bg-surface">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2 text-[15px] font-semibold"><BarChart3 className="h-5 w-5 text-muted" /> {t("Last 30 days")}</span>
          <ChevronDown className="h-5 w-5 text-subtle transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-5 border-t border-border p-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label={t("Sales")} value={formatMoney(data.month.net_sales)} definition={t("Completed sales total (incl. tax) minus returns created in the period. Voided sales excluded.")} />
            {financial ? <Stat label={t("Profit")} value={formatMoney(data.month.gross_profit)} definition={t("Net revenue excluding tax minus cost of goods sold. Cost is the weighted average cost recorded at the moment of each sale.")} /> : null}
            <Stat label={t("Money received")} value={formatMoney(data.month.money_in)} definition={t("Payments taken at sale plus customer collections, minus refunds for returns and voided sales, in the period.")} />
            {can(ctx, "suppliers.view") ? <Stat label={t("You owe suppliers")} value={formatMoney(pos.payables)} href="/reports?report=payables" /> : null}
          </div>
          <DailyChart data={data.series} showProfit={financial} />
          <div>
            <h3 className="mb-2 text-[15px] font-semibold">{t("Best sellers")}</h3>
            {data.top.length === 0 ? (
              <EmptyState icon={PackageOpen} title={t("No items sold yet")} description={t("Items you sell will show here.")} />
            ) : (
              <ol className="divide-y divide-border rounded-lg border border-border">
                {data.top.map((p) => (
                  <li key={p.product_id}>
                    <Link href={`/products/${p.product_id}`} className="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-surface-2">
                      <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{p.name}</span>
                      <span className="text-sm text-muted">{t("{n} sold", { n: p.qty })}</span>
                      <span className="w-28 text-end text-sm font-medium tabular-nums"><bdi dir="ltr">{formatRupees(p.revenue)}</bdi></span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </div>
          {can(ctx, "reports.view") ? <ButtonLink href="/reports">{t("All reports")} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" /></ButtonLink> : null}
        </div>
      </details>
    </div>
  );
}

function Figure({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={className}>
      <p className="text-[13px] text-muted">{label}</p>
      <p className="mt-0.5 text-[19px] font-semibold tabular-nums"><bdi dir="ltr">{value}</bdi></p>
    </div>
  );
}

function greeting(t: T, tz: string, name: string) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: tz }).format(new Date()));
  return h < 12 ? t("Good morning, {name}", { name }) : h < 17 ? t("Good afternoon, {name}", { name }) : t("Good evening, {name}", { name });
}
