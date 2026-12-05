import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/misc";
import { SingleProduct } from "@/components/products/single-product";
import { can, requireTenant } from "@/server/context";
import { listAccessibleWarehouses, productStockByWarehouse } from "@/server/modules/inventory/service";
import { getProduct } from "@/server/modules/products/service";
import { getT } from "@/i18n/server";
import { adjustStockAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Adjust stock") };
}

export default async function AdjustPage({ searchParams }: PageProps<"/inventory/adjust">) {
  const ctx = await requireTenant("inventory.adjust");
  const sp = await searchParams;
  const t = await getT();
  const productId = typeof sp.productId === "string" ? sp.productId : null;
  const { warehouses, initial } = await pageData(ctx, async (tx) => {
    const warehouses = await listAccessibleWarehouses(tx, ctx);
    let initial = null;
    if (productId) {
      const p = await getProduct(tx, ctx, productId).catch(() => null);
      if (p) {
        const stock = await productStockByWarehouse(tx, ctx, productId);
        initial = { id: p.product.id, sku: p.product.sku, name: p.product.name, onHand: stock.reduce((a, s) => a + Number(s.qtyOnHand), 0) };
      }
    }
    return { warehouses, initial };
  });
  return (
    <div className="max-w-3xl">
      <PageHeader title={t("Adjust stock")} crumbs={[{ href: "/inventory", label: t("Inventory") }, { label: t("Adjust") }]} description={t("Use purchases, sales and transfers for normal stock flow. Adjustments are for opening balances, damage and corrections, and always need a reason.")} />
      <Card>
        <CardHeader title={t("New stock movement")} />
        <CardBody>
          <ActionForm action={adjustStockAction} className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Product")} name="productId" className="sm:col-span-2"><SingleProduct initial={initial} /></Field>
            <Field label={t("Warehouse")} name="warehouseId"><Select id="warehouseId" name="warehouseId">{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
            <Field label={t("Type")} name="type">
              <Select id="type" name="type" defaultValue="opening_stock">
                <option value="opening_stock">{t("Opening stock (adds, needs cost)")}</option>
                <option value="adjustment">{t("Correction (in or out)")}</option>
                <option value="damage">{t("Damage / loss (removes)")}</option>
              </Select>
            </Field>
            <Field label={t("Quantity")} name="qty"><Input id="qty" name="qty" type="number" min={1} required /></Field>
            <Field label={t("Direction (corrections only)")} name="direction"><Select id="direction" name="direction"><option value="in">{t("Add to stock")}</option><option value="out">{t("Remove from stock")}</option></Select></Field>
            {can(ctx, "products.view_cost") ? <Field label={t("Unit cost")} name="unitCost" hint={t("Required for opening stock. Used for average cost when adding.")}><Input id="unitCost" name="unitCost" inputMode="decimal" /></Field> : null}
            <Field label={t("Reason")} name="notes" className="sm:col-span-2" hint={t("Required for corrections and damage. Visible in the ledger and audit log.")}><Textarea id="notes" name="notes" rows={2} placeholder={t("e.g. Found 2 extra in back store during cleanup")} /></Field>
            <div className="sm:col-span-2"><SubmitButton pendingLabel={t("Recording…")}>{t("Record movement")}</SubmitButton></div>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
