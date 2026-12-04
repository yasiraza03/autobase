import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input, Select } from "@/components/ui/field";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { LineItems } from "@/components/products/line-items";
import { requireTenant } from "@/server/context";
import { listAccessibleWarehouses } from "@/server/modules/inventory/service";
import { listSupplierOptions } from "@/server/modules/parties/service";
import { createPOAction } from "../actions";

export const metadata: Metadata = { title: "New purchase order" };

export default async function NewPOPage({ searchParams }: PageProps<"/purchases/new">) {
  const ctx = await requireTenant("purchases.manage");
  const sp = await searchParams;
  const { suppliers, warehouses } = await pageData(ctx, async (tx) => ({ suppliers: await listSupplierOptions(tx, ctx), warehouses: await listAccessibleWarehouses(tx, ctx) }));
  if (suppliers.length === 0) return <div><PageHeader title="New purchase order" /><EmptyState title="Add a supplier first" description="Purchase orders are placed with a supplier." action={<ButtonLink href="/suppliers?new=1" variant="primary">Add supplier</ButtonLink>} /></div>;
  return (
    <div className="max-w-5xl">
      <PageHeader title="New purchase order" crumbs={[{ href: "/purchases", label: "Purchases" }, { label: "New" }]} />
      <Card>
        <CardBody>
          <ActionForm action={createPOAction} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Supplier" name="supplierId"><Select id="supplierId" name="supplierId" defaultValue={typeof sp.supplierId === "string" ? sp.supplierId : undefined}>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
              <Field label="Deliver to" name="warehouseId"><Select id="warehouseId" name="warehouseId">{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
              <Field label="Expected delivery" name="expectedAt"><Input id="expectedAt" name="expectedAt" type="date" /></Field>
            </div>
            <Field label="Products" name="items"><LineItems withCost costLabel="Agreed unit cost" /></Field>
            <Field label="Notes" name="notes"><Input id="notes" name="notes" /></Field>
            <div className="flex gap-2">
              <SubmitButton name="status" value="ordered" pendingLabel="Saving…">Place order</SubmitButton>
              <SubmitButton name="status" value="draft" variant="secondary">Save as draft</SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
