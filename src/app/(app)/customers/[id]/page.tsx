import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, ShoppingCart } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { DescList, Money, Notice, PageHeader, Stat } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { PaymentForm } from "@/components/parties/party-form";
import { Statement } from "@/components/parties/statement";
import { ContactButtons } from "@/components/parties/contact-buttons";
import { CUSTOMER_TYPES } from "@/components/domain/labels";
import { formatDateTime } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { getCustomer } from "@/server/modules/parties/service";
import { customerStatement } from "@/server/modules/finance/ledger";
import { listSales } from "@/server/modules/sales/service";
import { listPaymentMethods } from "@/server/modules/tenants/service";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";
import { addVehicleAction, customerPaymentAction } from "../actions";

const SALE_STATUS: Record<string, string> = { completed: msg("Completed"), voided: msg("Cancelled") };

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Customer") };
}

export default async function CustomerPage({ params, searchParams }: PageProps<"/customers/[id]">) {
  const ctx = await requireTenant("customers.view");
  const t = await getT();
  const { id } = await params;
  const sp = await searchParams;
  const tz = ctx.settings.timezone;
  const data = await pageData(ctx, async (tx) => {
    const customer = await getCustomer(tx, ctx, id);
    const statement = await customerStatement(tx, ctx.tenantId, id);
    const sales = can(ctx, "sales.view") ? (await listSales(tx, ctx, { customerId: id, pageSize: 10 })).rows : [];
    const methods = can(ctx, "customers.collect") ? await listPaymentMethods(tx, ctx) : [];
    return { customer, statement: statement.slice().reverse(), sales, methods };
  });
  const c = data.customer;
  const balance = Number(c.balance);
  const available = c.creditLimit === null ? null : Number(c.creditLimit) - balance;
  return (
    <div>
      <PageHeader manage={`customers?id=${(await params).id}`}
        crumbs={[{ href: "/customers", label: t("Customers & credit") }, { label: c.name }]}
        title={<span className="flex items-center gap-2">{c.name} <Badge>{CUSTOMER_TYPES[c.customerType] ? t(CUSTOMER_TYPES[c.customerType]) : c.customerType}</Badge></span>}
        description={[c.phone, c.city].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            <ContactButtons name={c.name} phone={c.phone} shop={ctx.settings.name} amount={c.balance} />
            {can(ctx, "customers.manage") ? <ButtonLink href={`/customers/${c.id}/edit`}><Pencil className="h-4 w-4" /> {t("Edit")}</ButtonLink> : null}
            {can(ctx, "sales.create") ? <ButtonLink href="/pos" variant="primary"><ShoppingCart className="h-4 w-4" /> {t("New sale")}</ButtonLink> : null}
          </>
        }
      />
      {sp.created ? <div className="mb-4"><Notice tone="success">{t("Customer added.")}</Notice></div> : null}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label={balance < 0 ? t("Paid in advance") : t("Owes you")} value={<Money value={balance < 0 ? String(-balance) : c.balance} />} tone={available !== null && available < 0 ? "danger" : undefined} definition={t("Everything they bought on credit, minus what they paid back and returned.")} />
        <Stat label={t("Most udhaar allowed")} value={c.creditLimit === null ? t("No limit") : <Money value={c.creditLimit} />} />
        <Stat label={t("Can still take on credit")} value={available === null ? "—" : <Money value={available.toFixed(2)} />} tone={available !== null && available < 0 ? "danger" : undefined} sub={c.paymentTermsDays ? t("{n} days to pay", { n: c.paymentTermsDays }) : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="order-2 space-y-6 lg:order-1 lg:col-span-2">
          <Card>
            <CardHeader title={t("Account history")} description={t("Every bill and payment, newest first.")} />
            <Statement resource="customer-ledger" lines={data.statement} tz={tz} debitLabel={t("Bought on credit")} creditLabel={t("Paid back")} />
          </Card>
          {data.sales.length ? (
            <Card>
              <CardHeader title={t("Recent bills")} />
              <Table resource="sales">
                <THead><Tr><Th>{t("Bill no.")}</Th><Th>{t("Date")}</Th><Th>{t("Status")}</Th><Th className="text-end">{t("Total")}</Th><Th className="text-end">{t("Paid")}</Th></Tr></THead>
                <TBody>
                  {data.sales.map((s) => (
                    <Tr key={s.id}>
                      <Td><Link href={`/sales/${s.id}`} className="font-medium hover:text-accent">{s.number}</Link></Td>
                      <Td className="text-xs text-muted">{formatDateTime(s.createdAt, tz)}</Td>
                      <Td><Badge tone={s.status === "completed" ? "success" : s.status === "voided" ? "danger" : "neutral"}>{SALE_STATUS[s.status] ? t(SALE_STATUS[s.status]) : s.status}</Badge></Td>
                      <Td className="text-end"><Money value={s.total} /></Td>
                      <Td className="text-end"><Money value={s.paidTotal} muted /></Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </Card>
          ) : null}
        </div>
        <div className="order-1 space-y-6 lg:order-2">
          {data.methods.length ? (
            <Card>
              <CardHeader title={t("Take payment")} description={t("Write down money they paid you. Part payments are fine.")} />
              <CardBody><PaymentForm action={customerPaymentAction} partyId={c.id} methods={data.methods} label={t("Save payment")} /></CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title={t("Vehicles")} description={t("Their vehicles. Helps you find the right part next time.")} />
            <CardBody className="space-y-3">
              {c.vehicles.length === 0 ? <p className="text-sm text-subtle">{t("No vehicles added yet.")}</p> : (
                <ul className="space-y-2 text-sm">
                  {c.vehicles.map((v) => <li key={v.id} className="rounded-md border border-border px-3 py-2"><div className="font-medium">{v.description}{v.year ? ` (${v.year})` : ""}</div>{v.registrationNo ? <div className="text-xs text-subtle">{v.registrationNo}</div> : null}</li>)}
                </ul>
              )}
              {can(ctx, "customers.manage") ? (
                <ActionForm action={addVehicleAction} resetOnSuccess className="grid gap-2 border-t border-border pt-3">
                  <input type="hidden" name="customerId" value={c.id} />
                  <Field label={t("Vehicle")} name="description"><Input id="description" name="description" placeholder={t("e.g. Honda CD 70, Suzuki Mehran VXR")} required /></Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label={t("Year")} name="year"><Input id="year" name="year" type="number" min={1950} max={2100} /></Field>
                    <Field label={t("Number plate")} name="registrationNo"><Input id="registrationNo" name="registrationNo" placeholder={"LEA-1234"} /></Field>
                  </div>
                  <SubmitButton size="sm" pendingLabel={t("Adding…")}>{t("Add vehicle")}</SubmitButton>
                </ActionForm>
              ) : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("Details")} />
            <CardBody>
              <DescList items={[
                { label: t("Email"), value: c.email ?? "—" },
                { label: t("Address"), value: c.address ?? "—" },
                { label: t("Days to pay"), value: c.paymentTermsDays ? t("{n} days", { n: c.paymentTermsDays }) : t("Pays at once") },
                { label: t("Notes"), value: c.notes ?? "—" },
              ]} />
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
