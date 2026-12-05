import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input, Select } from "@/components/ui/field";
import { Money, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { isAppError } from "@/lib/errors";
import { requireTenant } from "@/server/context";
import { getSaleDetail } from "@/server/modules/sales/service";
import { listPaymentMethods } from "@/server/modules/tenants/service";
import { getT } from "@/i18n/server";
import { createReturnAction } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Return items") };
}

export default async function ReturnPage({ params }: PageProps<"/sales/[id]/return">) {
  const ctx = await requireTenant("sales.return");
  const t = await getT();
  const { id } = await params;
  const { d, methods } = await pageData(ctx, async (tx) => ({ d: await getSaleDetail(tx, ctx, id), methods: await listPaymentMethods(tx, ctx) })).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  if (d.sale.status !== "completed") redirect(`/sales/${id}`);
  const items = d.items.filter((i) => i.qty - i.returnedQty > 0);
  return (
    <div className="max-w-4xl">
      <PageHeader title={t("Return items from bill {number}", { number: d.sale.number })} crumbs={[{ href: "/sales", label: t("Past sales") }, { href: `/sales/${id}`, label: d.sale.number }, { label: t("Return") }]} description={t("Money back is the price the customer actually paid, after discount and with tax.")} />
      <ActionForm action={createReturnAction} className="space-y-6">
        <input type="hidden" name="saleId" value={id} />
        <Card>
          <CardHeader title={t("Items to return")} />
          <Table>
            <THead><Tr><Th>{t("Item")}</Th><Th className="text-end">{t("Sold")}</Th><Th className="text-end">{t("Already returned")}</Th><Th className="text-end">{t("Paid for each")}</Th><Th className="w-28">{t("How many back")}</Th><Th>{t("Put back in stock?")}</Th></Tr></THead>
            <TBody>
              {items.map((i, n) => (
                <Tr key={i.id}>
                  <Td>{i.description}<div className="font-mono text-xs text-subtle">{i.sku}</div><input type="hidden" name={`items.${n}.saleItemId`} value={i.id} /></Td>
                  <Td className="tabular text-end">{i.qty}</Td>
                  <Td className="tabular text-end">{i.returnedQty}</Td>
                  <Td className="text-end"><Money value={(Number(i.lineTotal) / i.qty).toFixed(2)} /></Td>
                  <Td><input name={`items.${n}.qty`} type="number" min={0} max={i.qty - i.returnedQty} defaultValue={0} className="h-8 w-20 rounded-md border border-border bg-surface px-2 tabular" aria-label={t("Return quantity for {sku}", { sku: i.sku })} /></Td>
                  <Td><label className="flex items-center gap-2 text-sm"><input type="checkbox" name={`items.${n}.restock`} defaultChecked className="accent-[var(--accent)]" /> {t("Can sell again")}</label></Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <p className="border-t border-border px-4 py-2 text-xs text-subtle">{t("Damaged item? Untick “Can sell again”. It will be noted as damaged and will not go back to stock.")}</p>
        </Card>
        <Card>
          <CardBody className="grid gap-4 sm:grid-cols-3">
            <Field label={t("Reason")} name="reason" className="sm:col-span-3"><Input id="reason" name="reason" placeholder={t("e.g. Wrong part for customer's bike")} required /></Field>
            <Field label={t("Give back as")} name="refundMode">
              <Select id="refundMode" name="refundMode" defaultValue={d.sale.customerId ? "credit" : "cash"}>
                <option value="cash">{t("Give money back")}</option>
                {d.sale.customerId ? <option value="credit">{t("Take off customer's udhaar")}</option> : null}
              </Select>
            </Field>
            <Field label={t("Give money back by")} name="refundMethodId" hint={t("Only when giving money back.")}><Select id="refundMethodId" name="refundMethodId">{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
          </CardBody>
        </Card>
        <SubmitButton pendingLabel={t("Saving…")}>{t("Save return")}</SubmitButton>
      </ActionForm>
    </div>
  );
}
