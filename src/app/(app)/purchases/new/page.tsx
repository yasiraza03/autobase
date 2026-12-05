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
import { getT } from "@/i18n/server";
import { createPOAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("New purchase order") };
}

export default async function NewPOPage({ searchParams }: PageProps<"/purchases/new">) {
  const ctx = await requireTenant("purchases.manage");
  const t = await getT();
  const sp = await searchParams;
  const { suppliers, warehouses } = await pageData(ctx, async (tx) => ({ suppliers: await listSupplierOptions(tx, ctx), warehouses: await listAccessibleWarehouses(tx, ctx) }));
  if (suppliers.length === 0) return <div><PageHeader title={t("New purchase order")} /><EmptyState title={t("Add a supplier first")} description={t("Purchase orders are placed with a supplier.")} action={<ButtonLink href="/suppliers?new=1" variant="primary">{t("Add supplier")}</ButtonLink>} /></div>;
  return (
    <div className="max-w-5xl">
      <PageHeader title={t("New purchase order")} crumbs={[{ href: "/purchases", label: t("Purchases") }, { label: t("New") }]} />
      <Card>
        <CardBody>
          <ActionForm action={createPOAction} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t("Supplier")} name="supplierId"><Select id="supplierId" name="supplierId" defaultValue={typeof sp.supplierId === "string" ? sp.supplierId : undefined}>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
              <Field label={t("Deliver to")} name="warehouseId"><Select id="warehouseId" name="warehouseId">{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
              <Field label={t("Expected delivery")} name="expectedAt"><Input id="expectedAt" name="expectedAt" type="date" /></Field>
            </div>
            <Field label={t("Products")} name="items"><LineItems withCost costLabel={t("Agreed unit cost")} /></Field>
            <Field label={t("Notes")} name="notes"><Input id="notes" name="notes" /></Field>
            <div className="flex gap-2">
              <SubmitButton name="status" value="ordered" pendingLabel={t("Saving…")}>{t("Place order")}</SubmitButton>
              <SubmitButton name="status" value="draft" variant="secondary">{t("Save as draft")}</SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
