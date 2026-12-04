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
import { createReturnAction } from "../../actions";

export const metadata: Metadata = { title: "Return items" };

export default async function ReturnPage({ params }: PageProps<"/sales/[id]/return">) {
  const ctx = await requireTenant("sales.return");
  const { id } = await params;
  const { d, methods } = await pageData(ctx, async (tx) => ({ d: await getSaleDetail(tx, ctx, id), methods: await listPaymentMethods(tx, ctx) })).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  if (d.sale.status !== "completed") redirect(`/sales/${id}`);
  const items = d.items.filter((i) => i.qty - i.returnedQty > 0);
  return (
    <div className="max-w-4xl">
      <PageHeader title={`Return from ${d.sale.number}`} crumbs={[{ href: "/sales", label: "Sales" }, { href: `/sales/${id}`, label: d.sale.number }, { label: "Return" }]} description="Refunds use the price actually charged, including any discount and tax." />
      <ActionForm action={createReturnAction} className="space-y-6">
        <input type="hidden" name="saleId" value={id} />
        <Card>
          <CardHeader title="Items to return" />
          <Table>
            <THead><tr><Th>Item</Th><Th className="text-right">Sold</Th><Th className="text-right">Already returned</Th><Th className="text-right">Paid per unit</Th><Th className="w-28">Return qty</Th><Th>Back to stock?</Th></tr></THead>
            <TBody>
              {items.map((i, n) => (
                <Tr key={i.id}>
                  <Td>{i.description}<div className="font-mono text-xs text-subtle">{i.sku}</div><input type="hidden" name={`items.${n}.saleItemId`} value={i.id} /></Td>
                  <Td className="tabular text-right">{i.qty}</Td>
                  <Td className="tabular text-right">{i.returnedQty}</Td>
                  <Td className="text-right"><Money value={(Number(i.lineTotal) / i.qty).toFixed(2)} /></Td>
                  <Td><input name={`items.${n}.qty`} type="number" min={0} max={i.qty - i.returnedQty} defaultValue={0} className="h-8 w-20 rounded-md border border-border bg-surface px-2 tabular" aria-label={`Return quantity for ${i.sku}`} /></Td>
                  <Td><label className="flex items-center gap-2 text-sm"><input type="checkbox" name={`items.${n}.restock`} defaultChecked className="accent-[var(--accent)]" /> Resellable</label></Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <p className="border-t border-border px-4 py-2 text-xs text-subtle">Untick “Resellable” for damaged goods: they're recorded as damage instead of returning to stock.</p>
        </Card>
        <Card>
          <CardBody className="grid gap-4 sm:grid-cols-3">
            <Field label="Reason" name="reason" className="sm:col-span-3"><Input id="reason" name="reason" placeholder="e.g. Wrong part for customer's bike" required /></Field>
            <Field label="Settle as" name="refundMode">
              <Select id="refundMode" name="refundMode" defaultValue={d.sale.customerId ? "credit" : "cash"}>
                <option value="cash">Refund money</option>
                {d.sale.customerId ? <option value="credit">Credit customer account</option> : null}
              </Select>
            </Field>
            <Field label="Refund method" name="refundMethodId" hint="For money refunds."><Select id="refundMethodId" name="refundMethodId">{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
          </CardBody>
        </Card>
        <SubmitButton pendingLabel="Recording…">Record return</SubmitButton>
      </ActionForm>
    </div>
  );
}
