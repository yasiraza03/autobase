import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/misc";
import { LineItems } from "@/components/products/line-items";
import { requireTenant } from "@/server/context";
import { listAccessibleWarehouses } from "@/server/modules/inventory/service";
import { listAllWarehouses } from "@/server/modules/tenants/service";
import { createTransferAction } from "../../actions";

export const metadata: Metadata = { title: "New transfer" };

export default async function NewTransferPage() {
  const ctx = await requireTenant("inventory.transfer");
  const { from, to } = await pageData(ctx, async (tx) => ({ from: await listAccessibleWarehouses(tx, ctx), to: await listAllWarehouses(tx, ctx) }));
  return (
    <div className="max-w-4xl">
      <PageHeader title="New transfer" crumbs={[{ href: "/inventory/transfers", label: "Transfers" }, { label: "New" }]} description="Stock is deducted from the source now and added to the destination when someone there marks it received." />
      <Card>
        <CardBody>
          <ActionForm action={createTransferAction} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="From" name="fromWarehouseId"><Select id="fromWarehouseId" name="fromWarehouseId">{from.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
              <Field label="To" name="toWarehouseId"><Select id="toWarehouseId" name="toWarehouseId" defaultValue={to.find((w) => w.id !== from[0]?.id)?.id}>{to.filter((w) => w.isActive).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
            </div>
            <Field label="Products" name="items"><LineItems /></Field>
            <Field label="Notes" name="notes"><Input id="notes" name="notes" placeholder="e.g. Rickshaw delivery, driver Imran" /></Field>
            <SubmitButton pendingLabel="Creating…">Send transfer</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
