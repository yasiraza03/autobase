import { ChevronDown } from "lucide-react";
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
  const priceField = <Field label={t("Selling price")} name="retailPrice" required hint={t("Rs, what the customer pays.")}><Input id="retailPrice" name="retailPrice" inputMode="decimal" defaultValue={v.retailPrice ?? ""} readOnly={priceLocked} required className="tabular" /></Field>;
  const costField = canCost ? <Field label={t("Cost price")} name="costPrice" hint={isNew ? t("What you paid for one. Helps show your profit.") : t("Updated automatically from goods receipts.")}><Input id="costPrice" name="costPrice" inputMode="decimal" defaultValue={v.costPrice ?? (isNew ? "" : "0")} placeholder="0" readOnly={priceLocked} className="tabular" /></Field> : null;
  return (
    <ActionForm action={action} className="mx-auto grid max-w-3xl gap-6">
      {v.id ? <input type="hidden" name="id" value={v.id} /> : null}
      <Card>
        <CardHeader title={isNew ? t("The basics") : t("Item")} description={isNew ? t("Only the name and selling price are needed. You can add the rest later.") : priceLocked ? t("You don't have permission to change prices.") : undefined} />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Item name")} name="name" required className="sm:col-span-2"><Input id="name" name="name" defaultValue={v.name} placeholder={t("e.g. Clutch plate set — CD 70")} required autoFocus={isNew} /></Field>
          {priceField}
          {costField}
          {isNew && warehouses?.length ? (
            <>
              <Field label={t("How many do you have now?")} name="openingQty" hint={t("Leave 0 if you'll add stock later.")}><Input id="openingQty" name="openingQty" type="number" inputMode="numeric" min={0} defaultValue={0} /></Field>
              {warehouses.length > 1 ? (
                <Field label={t("Kept at")} name="openingWarehouseId">
                  <Select id="openingWarehouseId" name="openingWarehouseId">{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>
                </Field>
              ) : <input type="hidden" name="openingWarehouseId" value={warehouses[0].id} />}
            </>
          ) : null}
        </CardBody>
      </Card>

      <details className="group rounded-xl border border-border bg-surface" open={!isNew}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block text-[15px] font-semibold">{t("More details")}</span>
            <span className="block text-sm text-muted">{t("Optional: code, barcode, brand, part numbers, wholesale price, tax, stock alert")}</span>
          </span>
          <ChevronDown className="h-5 w-5 shrink-0 text-subtle transition-transform group-open:rotate-180" />
        </summary>
        <div className="grid gap-4 border-t border-border p-5 sm:grid-cols-2">
          <Field label={t("Item code (SKU)")} name="sku" hint={isNew ? t("Leave empty and we'll make one, like ITEM-0001.") : t("Your internal code. Must be unique.")}><Input id="sku" name="sku" defaultValue={v.sku} required={!isNew} className="font-mono" /></Field>
          <Field label={t("Barcode")} name="barcode" hint={t("Scan into this field.")}><Input id="barcode" name="barcode" defaultValue={v.barcode ?? ""} className="font-mono" /></Field>
          <Field label={t("Wholesale price")} name="wholesalePrice"><Input id="wholesalePrice" name="wholesalePrice" inputMode="decimal" defaultValue={v.wholesalePrice ?? ""} readOnly={priceLocked} className="tabular" /></Field>
          <Field label={t("Sales tax %")} name="taxPercent"><Input id="taxPercent" name="taxPercent" inputMode="decimal" defaultValue={((v.taxRateBps ?? 0) / 100).toString()} className="tabular" /></Field>
          <Field label={t("Brand")} name="brandName" hint={t("Pick or type a new brand.")}>
            <Input id="brandName" name="brandName" list="brand-list" defaultValue={v.brandName ?? ""} />
            <datalist id="brand-list">{brands.map((b) => <option key={b} value={b} />)}</datalist>
          </Field>
          <Field label={t("Manufacturer / origin")} name="manufacturer"><Input id="manufacturer" name="manufacturer" defaultValue={v.manufacturer ?? ""} placeholder={t("e.g. Made in Pakistan")} /></Field>
          <Field label={t("OEM part number")} name="oemNumber"><Input id="oemNumber" name="oemNumber" defaultValue={v.oemNumber ?? ""} className="font-mono" /></Field>
          <Field label={t("Aftermarket number")} name="aftermarketNumber"><Input id="aftermarketNumber" name="aftermarketNumber" defaultValue={v.aftermarketNumber ?? ""} className="font-mono" /></Field>
          <Field label={t("Warn me when stock is at or below")} name="minStock" hint={t("0 = no warning.")}><Input id="minStock" name="minStock" type="number" inputMode="numeric" min={0} defaultValue={v.minStock ?? 0} /></Field>
          <Field label={t("Max stock")} name="maxStock"><Input id="maxStock" name="maxStock" type="number" inputMode="numeric" min={0} defaultValue={v.maxStock ?? ""} /></Field>
          <Field label={t("Unit")} name="unit" hint={t("e.g. pcs, set, litre")}><Input id="unit" name="unit" defaultValue={v.unit ?? "pcs"} /></Field>
          <Field label={t("Usual supplier")} name="defaultSupplierId">
            <Select id="defaultSupplierId" name="defaultSupplierId" defaultValue={v.defaultSupplierId ?? ""}><option value="">{t("None")}</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          </Field>
          <Field label={t("Category")} name="categoryId">
            <Select id="categoryId" name="categoryId" defaultValue={v.categoryId ?? ""}><option value="">{t("None")}</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          </Field>
          <Field label={t("Canonical part")} name="partId" hint={t("Links this item to the fitment data in Find a part.")}>
            <Select id="partId" name="partId" defaultValue={v.partId ?? ""}><option value="">{t("Not linked")}</option>{parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          </Field>
          <Field label={t("Quality grade")} name="grade">
            <Select id="grade" name="grade" defaultValue={v.grade ?? "unknown"}>{Object.entries(GRADES).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</Select>
          </Field>
          <Field label={t("Condition")} name="condition">
            <Select id="condition" name="condition" defaultValue={v.condition ?? "new"}>{Object.entries(CONDITIONS).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</Select>
          </Field>
          <Field label={t("Notes")} name="description" className="sm:col-span-2"><Textarea id="description" name="description" defaultValue={v.description ?? ""} rows={2} /></Field>
          {!isNew ? (
            <div className="sm:col-span-2"><input type="hidden" name="isActiveField" value="1" /><Checkbox name="isActive" defaultChecked={v.isActive ?? true} label={t("Active")} hint={t("Inactive products are hidden from POS and search.")} /></div>
          ) : null}
        </div>
      </details>

      <div className="flex flex-wrap gap-2">
        <SubmitButton size="lg" pendingLabel={t("Saving…")}>{isNew ? t("Save item") : t("Save changes")}</SubmitButton>
        {isNew ? <SubmitButton size="lg" variant="secondary" name="again" value="1">{t("Save and add another")}</SubmitButton> : null}
      </div>
    </ActionForm>
  );
}
