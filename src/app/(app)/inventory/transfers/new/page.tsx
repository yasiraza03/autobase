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
import { getT } from "@/i18n/server";
import { createTransferAction } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("New transfer") };
}

export default async function NewTransferPage() {
  const ctx = await requireTenant("inventory.transfer");
  const t = await getT();
  const { from, to } = await pageData(ctx, async (tx) => ({ from: await listAccessibleWarehouses(tx, ctx), to: await listAllWarehouses(tx, ctx) }));
  return (
    <div className="max-w-4xl">
      <PageHeader title={t("New transfer")} crumbs={[{ href: "/inventory/transfers", label: t("Transfers") }, { label: t("New") }]} description={t("Stock is deducted from the source now and added to the destination when someone there marks it received.")} />
      <Card>
        <CardBody>
          <ActionForm action={createTransferAction} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("From")} name="fromWarehouseId"><Select id="fromWarehouseId" name="fromWarehouseId">{from.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
              <Field label={t("To")} name="toWarehouseId"><Select id="toWarehouseId" name="toWarehouseId" defaultValue={to.find((w) => w.id !== from[0]?.id)?.id}>{to.filter((w) => w.isActive).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
            </div>
            <Field label={t("Products")} name="items"><LineItems /></Field>
            <Field label={t("Notes")} name="notes"><Input id="notes" name="notes" placeholder={t("e.g. Rickshaw delivery, driver Imran")} /></Field>
            <SubmitButton pendingLabel={t("Creating…")}>{t("Send transfer")}</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
