import { SelectionArea } from "@/components/manage/selection";
import { RowSelection } from "@/components/manage/table-interactions";
import type { Metadata } from "next";
import Link from "next/link";
import { Download, Search, UserPlus, Users } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { ContactButtons } from "@/components/parties/contact-buttons";
import { cn } from "@/lib/text";
import { formatRupees } from "@/lib/money";
import { PartyForm } from "@/components/parties/party-form";
import { CUSTOMER_TYPES } from "@/components/domain/labels";
import { formatDate } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { listCustomers } from "@/server/modules/parties/service";
import { getT } from "@/i18n/server";
import { saveCustomerAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Customers & credit") };
}

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const ctx = await requireTenant("customers.view");
  const t = await getT();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const page = Number(s("page")) || 1;
  const withBalance = s("balance") === "1";
  const data = await pageData(ctx, (tx) => listCustomers(tx, ctx, { q: s("q"), type: s("type") || undefined, withBalance, page }));
  const qs = (patch: Record<string, string>) => "/customers?" + new URLSearchParams({ ...Object.fromEntries(Object.entries({ q: s("q"), type: s("type"), balance: s("balance") }).filter(([, v]) => v)), ...patch }).toString();
  const canManage = can(ctx, "customers.manage");
  return (
    <div>
      <PageHeader manage="customers"
        title={t("Customers & credit")}
        description={t("Everyone you sell to, and who owes you how much.")}
        actions={
          <>
            {can(ctx, "data.export") ? <ButtonLink href="/api/v1/exports/customers"><Download className="h-4 w-4" /> {t("Export")}</ButtonLink> : null}
            {canManage ? <ButtonLink href="/customers?new=1" variant="primary"><UserPlus className="h-4 w-4" /> {t("Add customer")}</ButtonLink> : null}
          </>
        }
      />
      {sp.new && canManage ? (
        <Card className="mb-6">
          <CardHeader title={t("New customer")} description={t("Only the name is needed. Add a phone number to call or WhatsApp them in one tap.")} />
          <CardBody><PartyForm kind="customer" action={saveCustomerAction} /></CardBody>
        </Card>
      ) : null}
      <div className="mb-3 flex flex-wrap items-center gap-2" role="tablist" aria-label={t("Show")}>
        <Link href={qs({ balance: "", page: "1" })} role="tab" aria-selected={!withBalance} className={cn("inline-flex h-10 items-center rounded-full border px-4 text-[15px] font-medium", !withBalance ? "border-fg bg-fg text-bg" : "border-border bg-surface text-muted hover:text-fg")}>{t("Everyone")}</Link>
        <Link href={qs({ balance: "1", page: "1" })} role="tab" aria-selected={withBalance} className={cn("inline-flex h-10 items-center rounded-full border px-4 text-[15px] font-medium", withBalance ? "border-fg bg-fg text-bg" : "border-border bg-surface text-muted hover:text-fg")}>{t("Owe me money")}</Link>
      </div>
      <Card>
        <form className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          {withBalance ? <input type="hidden" name="balance" value="1" /> : null}
          <Input name="q" type="search" defaultValue={s("q")} placeholder={t("Search by name or phone")} aria-label={t("Search by name or phone")} className="min-w-0 flex-1 sm:max-w-xs" />
          <Select name="type" defaultValue={s("type")} className="w-auto" aria-label={t("Type")}>
            <option value="">{t("All types")}</option>
            {Object.entries(CUSTOMER_TYPES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
          </Select>
          <Button type="submit"><Search className="h-4 w-4" /> {t("Search")}</Button>
        </form>
        {data.rows.length === 0 ? (
          <EmptyState icon={Users} title={withBalance ? t("Nobody owes you money right now.") : t("No customers found")} description={withBalance ? undefined : t("Add the people you sell to on credit, so you always know who owes what.")} action={canManage && !withBalance ? <ButtonLink href="/customers?new=1" variant="primary"><UserPlus className="h-4 w-4" /> {t("Add customer")}</ButtonLink> : null} />
        ) : (
          <SelectionArea resource="customers"><ul className="divide-y divide-border">
            {data.rows.map((c) => {
              const owes = Number(c.balance) > 0;
              const over = c.credit_limit !== null && Number(c.balance) > Number(c.credit_limit);
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                  <RowSelection id={c.id} label={c.name} /><Link href={`/customers/${c.id}`} className="min-w-0 flex-1 basis-48">
                    <span className="block truncate text-[16px] font-medium hover:text-accent">{c.name}</span>
                    <span className="block text-[13px] text-subtle">
                      {[c.phone ? <bdi key="p" dir="ltr">{c.phone}</bdi> : null, CUSTOMER_TYPES[c.customer_type] ? t(CUSTOMER_TYPES[c.customer_type]) : c.customer_type, c.last_sale_at ? t("last bought {date}", { date: formatDate(c.last_sale_at, ctx.settings.timezone) }) : null].filter(Boolean).reduce<React.ReactNode[]>((acc, x, i) => (i ? [...acc, " · ", x] : [x]), [])}
                    </span>
                  </Link>
                  <span className="text-end">
                    {owes ? <span className={cn("block text-[16px] font-semibold tabular-nums", over && "text-danger")}><bdi dir="ltr">{formatRupees(c.balance)}</bdi></span> : <span className="block text-[14px] text-subtle">{Number(c.balance) < 0 ? t("paid in advance") : t("nothing owed")}</span>}
                    {owes ? <span className={cn("block text-[12px]", over ? "text-danger" : "text-muted")}>{over ? t("over their limit") : t("owes you")}</span> : null}
                  </span>
                  {owes ? <ContactButtons name={c.name} phone={c.phone} shop={ctx.settings.name} amount={c.balance} compact /> : null}
                </li>
              );
            })}
          </ul></SelectionArea>
        )}
        {data.page > 1 || data.hasMore ? (
          <div className="flex justify-between border-t border-border p-3 text-sm">
            {data.page > 1 ? <Link href={qs({ page: String(data.page - 1) })} className="text-muted hover:text-fg"><span className="inline-block rtl:-scale-x-100">←</span> {t("Previous")}</Link> : <span />}
            {data.hasMore ? <Link href={qs({ page: String(data.page + 1) })} className="text-muted hover:text-fg">{t("Next")} <span className="inline-block rtl:-scale-x-100">→</span></Link> : null}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
