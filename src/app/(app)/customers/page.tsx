import type { Metadata } from "next";
import Link from "next/link";
import { Download, UserPlus, Users } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { EmptyState, Money, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { PartyForm } from "@/components/parties/party-form";
import { CUSTOMER_TYPES } from "@/components/domain/labels";
import { formatDate } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { listCustomers } from "@/server/modules/parties/service";
import { getT } from "@/i18n/server";
import { saveCustomerAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Customers") };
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
      <PageHeader
        title={t("Customers")}
        description={t("Walk-in, mechanics, workshops and wholesale buyers — with credit limits and what they owe.")}
        actions={
          <>
            {can(ctx, "data.export") ? <ButtonLink href="/api/v1/exports/customers"><Download className="h-4 w-4" /> {t("Export")}</ButtonLink> : null}
            {canManage ? <ButtonLink href="/customers?new=1" variant="primary"><UserPlus className="h-4 w-4" /> {t("Add customer")}</ButtonLink> : null}
          </>
        }
      />
      {sp.new && canManage ? (
        <Card className="mb-6">
          <CardHeader title={t("New customer")} />
          <CardBody><PartyForm kind="customer" action={saveCustomerAction} /></CardBody>
        </Card>
      ) : null}
      <Card>
        <form className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <Input name="q" defaultValue={s("q")} placeholder={t("Name or phone")} className="max-w-xs" />
          <Select name="type" defaultValue={s("type")} className="w-auto">
            <option value="">{t("All types")}</option>
            {Object.entries(CUSTOMER_TYPES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
          </Select>
          <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" name="balance" value="1" defaultChecked={withBalance} /> {t("Owes money")}</label>
          <button className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface-2">{t("Filter")}</button>
        </form>
        {data.rows.length === 0 ? (
          <EmptyState icon={Users} title={t("No customers found")} description={t("Add regular customers to sell on credit, track their vehicles and collect payments.")} />
        ) : (
          <Table>
            <THead><tr><Th>{t("Customer")}</Th><Th>{t("Type")}</Th><Th>{t("City")}</Th><Th className="text-end">{t("Credit limit")}</Th><Th className="text-end">{t("Balance")}</Th><Th>{t("Last sale")}</Th></tr></THead>
            <TBody>
              {data.rows.map((c) => {
                const over = c.credit_limit !== null && Number(c.balance) > Number(c.credit_limit);
                return (
                  <Tr key={c.id}>
                    <Td><Link href={`/customers/${c.id}`} className="font-medium hover:text-accent">{c.name}</Link>{c.phone ? <div className="text-xs text-subtle">{c.phone}</div> : null}</Td>
                    <Td><Badge>{CUSTOMER_TYPES[c.customer_type] ? t(CUSTOMER_TYPES[c.customer_type]) : c.customer_type}</Badge></Td>
                    <Td className="text-muted">{c.city ?? "—"}</Td>
                    <Td className="text-end">{c.credit_limit === null ? <span className="text-xs text-subtle">{t("No limit")}</span> : <Money value={c.credit_limit} muted />}</Td>
                    <Td className="text-end"><Money value={c.balance} className={over ? "font-semibold text-danger" : Number(c.balance) > 0 ? "font-medium" : "text-muted"} />{over ? <div className="text-xs text-danger">{t("Over limit")}</div> : null}</Td>
                    <Td className="text-xs text-muted">{c.last_sale_at ? formatDate(c.last_sale_at, ctx.settings.timezone) : "—"}</Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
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
