import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/misc";
import { LineItems } from "@/components/products/line-items";
import { requireTenant } from "@/server/context";
import { listAccessibleWarehouses } from "@/server/modules/inventory/service";
import { listSupplierOptions } from "@/server/modules/parties/service";
import { createPurchaseReturnAction } from "../../actions";

export const metadata: Metadata = { title: "Return to supplier" };

export default async function NewPurchaseReturnPage() {
  const ctx = await requireTenant("purchases.manage");
  const { suppliers, warehouses } = await pageData(ctx, async (tx) => ({ suppliers: await listSupplierOptions(tx, ctx), warehouses: await listAccessibleWarehouses(tx, ctx) }));
  return (
    <div className="max-w-5xl">
      <PageHeader title="Return to supplier" crumbs={[{ href: "/purchases?tab=returns", label: "Supplier returns" }, { label: "New" }]} description="Removes stock and reduces what you owe the supplier by the credited value." />
      <Card>
        <CardBody>
          <ActionForm action={createPurchaseReturnAction} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Supplier" name="supplierId"><Select id="supplierId" name="supplierId">{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
              <Field label="From warehouse" name="warehouseId"><Select id="warehouseId" name="warehouseId">{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
            </div>
            <Field label="Products" name="items"><LineItems withCost costLabel="Credit per unit" /></Field>
            <Field label="Reason" name="reason"><Input id="reason" name="reason" placeholder="e.g. Wrong size delivered" /></Field>
            <SubmitButton pendingLabel="Recording…">Record return</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
