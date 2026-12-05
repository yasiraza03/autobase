import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { ActionState } from "@/server/action";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";

type Option = { id: string; name: string };
export type ProductFormValues = Partial<{
  id: string; sku: string; name: string; partId: string | null; categoryId: string | null; brandName: string | null; manufacturer: string | null;
  oemNumber: string | null; aftermarketNumber: string | null; barcode: string | null; unit: string; costPrice: string; retailPrice: string;
  wholesalePrice: string | null; taxRateBps: number; minStock: number; maxStock: number | null; defaultSupplierId: string | null;
  condition: string; grade: string; description: string | null; isActive: boolean;
}>;

export const GRADES: Record<string, string> = {
  genuine: msg("Genuine (vehicle maker)"),
  oem: msg("OEM supplier"),
  aftermarket_premium: msg("Aftermarket — premium"),
  aftermarket_standard: msg("Aftermarket — standard"),
  local: msg("Local manufacture"),
  unknown: msg("Not specified"),
};

export const CONDITIONS: Record<string, string> = { new: msg("New"), used: msg("Used"), refurbished: msg("Refurbished") };

export async function ProductForm({
  action, values = {}, parts, categories, brands, suppliers, warehouses, canPrice, canCost, isNew,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  values?: ProductFormValues; parts: Option[]; categories: Option[]; brands: string[]; suppliers: Option[];
  warehouses?: Option[]; canPrice: boolean; canCost: boolean; isNew: boolean;
}) {
  const t = await getT();
  const v = values;
  const priceLocked = !isNew && !canPrice;
  return (
    <ActionForm action={action} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      {v.id ? <input type="hidden" name="id" value={v.id} /> : null}
      <div className="space-y-6">
        <Card>
          <CardHeader title={t("Identity")} description={t("How staff and customers find this item.")} />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Product name")} name="name" required className="sm:col-span-2"><Input id="name" name="name" defaultValue={v.name} placeholder={t("e.g. Clutch plate set — CD 70")} required autoFocus={isNew} /></Field>
            <Field label={t("SKU")} name="sku" required hint={t("Your internal code. Must be unique.")}><Input id="sku" name="sku" defaultValue={v.sku} required className="font-mono" /></Field>
            <Field label={t("Barcode")} name="barcode" hint={t("Scan into this field.")}><Input id="barcode" name="barcode" defaultValue={v.barcode ?? ""} className="font-mono" /></Field>
            <Field label={t("OEM part number")} name="oemNumber"><Input id="oemNumber" name="oemNumber" defaultValue={v.oemNumber ?? ""} className="font-mono" /></Field>
            <Field label={t("Aftermarket number")} name="aftermarketNumber"><Input id="aftermarketNumber" name="aftermarketNumber" defaultValue={v.aftermarketNumber ?? ""} className="font-mono" /></Field>
            <Field label={t("Brand")} name="brandName" hint={t("Pick or type a new brand.")}>
              <Input id="brandName" name="brandName" list="brand-list" defaultValue={v.brandName ?? ""} />
              <datalist id="brand-list">{brands.map((b) => <option key={b} value={b} />)}</datalist>
            </Field>
            <Field label={t("Manufacturer / origin")} name="manufacturer"><Input id="manufacturer" name="manufacturer" defaultValue={v.manufacturer ?? ""} placeholder={t("e.g. Made in Pakistan")} /></Field>
            <Field label={t("Canonical part")} name="partId" hint={t("Links this product to fitment data in Parts intelligence.")}>
              <Select id="partId" name="partId" defaultValue={v.partId ?? ""}><option value="">{t("Not linked")}</option>{parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
            </Field>
            <Field label={t("Category")} name="categoryId">
              <Select id="categoryId" name="categoryId" defaultValue={v.categoryId ?? ""}><option value="">{t("None")}</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            </Field>
            <Field label={t("Quality grade")} name="grade">
              <Select id="grade" name="grade" defaultValue={v.grade ?? "unknown"}>{Object.entries(GRADES).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</Select>
            </Field>
            <Field label={t("Condition")} name="condition">
              <Select id="condition" name="condition" defaultValue={v.condition ?? "new"}>{Object.entries(CONDITIONS).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</Select>
            </Field>
            <Field label={t("Notes")} name="description" className="sm:col-span-2"><Textarea id="description" name="description" defaultValue={v.description ?? ""} rows={2} /></Field>
          </CardBody>
        </Card>
      </div>
      <div className="space-y-6">
        <Card>
          <CardHeader title={t("Pricing")} description={priceLocked ? t("You don't have permission to change prices.") : t("PKR, up to 2 decimals.")} />
          <CardBody className="grid gap-4">
            <Field label={t("Selling price (retail)")} name="retailPrice" required><Input id="retailPrice" name="retailPrice" inputMode="decimal" defaultValue={v.retailPrice ?? ""} readOnly={priceLocked} required className="tabular" /></Field>
            <Field label={t("Wholesale price")} name="wholesalePrice"><Input id="wholesalePrice" name="wholesalePrice" inputMode="decimal" defaultValue={v.wholesalePrice ?? ""} readOnly={priceLocked} className="tabular" /></Field>
            {canCost ? <Field label={t("Cost price")} name="costPrice" hint={t("Updated automatically from goods receipts.")}><Input id="costPrice" name="costPrice" inputMode="decimal" defaultValue={v.costPrice ?? "0"} readOnly={priceLocked} className="tabular" /></Field> : null}
            <Field label={t("Sales tax %")} name="taxPercent"><Input id="taxPercent" name="taxPercent" inputMode="decimal" defaultValue={((v.taxRateBps ?? 0) / 100).toString()} className="tabular" /></Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("Stock rules")} />
          <CardBody className="grid grid-cols-2 gap-4">
            <Field label={t("Min stock")} name="minStock" hint={t("Alert at or below.")}><Input id="minStock" name="minStock" type="number" min={0} defaultValue={v.minStock ?? 0} /></Field>
            <Field label={t("Max stock")} name="maxStock"><Input id="maxStock" name="maxStock" type="number" min={0} defaultValue={v.maxStock ?? ""} /></Field>
            <Field label={t("Unit")} name="unit"><Input id="unit" name="unit" defaultValue={v.unit ?? "pcs"} /></Field>
            <Field label={t("Default supplier")} name="defaultSupplierId">
              <Select id="defaultSupplierId" name="defaultSupplierId" defaultValue={v.defaultSupplierId ?? ""}><option value="">{t("None")}</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
            </Field>
            {!isNew ? (
              <div className="col-span-2"><input type="hidden" name="isActiveField" value="1" /><Checkbox name="isActive" defaultChecked={v.isActive ?? true} label={t("Active")} hint={t("Inactive products are hidden from POS and search.")} /></div>
            ) : null}
          </CardBody>
        </Card>
        {isNew && warehouses?.length ? (
          <Card>
            <CardHeader title={t("Opening stock")} description={t("Optional. Recorded as an opening-stock ledger entry at the cost price.")} />
            <CardBody className="grid grid-cols-2 gap-4">
              <Field label={t("Quantity")} name="openingQty"><Input id="openingQty" name="openingQty" type="number" min={0} defaultValue={0} /></Field>
              <Field label={t("Warehouse")} name="openingWarehouseId">
                <Select id="openingWarehouseId" name="openingWarehouseId">{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>
              </Field>
            </CardBody>
          </Card>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <SubmitButton pendingLabel={t("Saving…")}>{isNew ? t("Create product") : t("Save changes")}</SubmitButton>
          {isNew ? <SubmitButton variant="secondary" name="again" value="1">{t("Create and add another")}</SubmitButton> : null}
        </div>
      </div>
    </ActionForm>
  );
}
