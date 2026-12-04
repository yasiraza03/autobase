import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { ActionState } from "@/server/action";

type Option = { id: string; name: string };
export type ProductFormValues = Partial<{
  id: string; sku: string; name: string; partId: string | null; categoryId: string | null; brandName: string | null; manufacturer: string | null;
  oemNumber: string | null; aftermarketNumber: string | null; barcode: string | null; unit: string; costPrice: string; retailPrice: string;
  wholesalePrice: string | null; taxRateBps: number; minStock: number; maxStock: number | null; defaultSupplierId: string | null;
  condition: string; grade: string; description: string | null; isActive: boolean;
}>;

export const GRADES: Record<string, string> = {
  genuine: "Genuine (vehicle maker)",
  oem: "OEM supplier",
  aftermarket_premium: "Aftermarket — premium",
  aftermarket_standard: "Aftermarket — standard",
  local: "Local manufacture",
  unknown: "Not specified",
};

export function ProductForm({
  action, values = {}, parts, categories, brands, suppliers, warehouses, canPrice, canCost, isNew,
}: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  values?: ProductFormValues; parts: Option[]; categories: Option[]; brands: string[]; suppliers: Option[];
  warehouses?: Option[]; canPrice: boolean; canCost: boolean; isNew: boolean;
}) {
  const v = values;
  const priceLocked = !isNew && !canPrice;
  return (
    <ActionForm action={action} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      {v.id ? <input type="hidden" name="id" value={v.id} /> : null}
      <div className="space-y-6">
        <Card>
          <CardHeader title="Identity" description="How staff and customers find this item." />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Product name" name="name" required className="sm:col-span-2"><Input id="name" name="name" defaultValue={v.name} placeholder="e.g. Clutch plate set — CD 70" required autoFocus={isNew} /></Field>
            <Field label="SKU" name="sku" required hint="Your internal code. Must be unique."><Input id="sku" name="sku" defaultValue={v.sku} required className="font-mono" /></Field>
            <Field label="Barcode" name="barcode" hint="Scan into this field."><Input id="barcode" name="barcode" defaultValue={v.barcode ?? ""} className="font-mono" /></Field>
            <Field label="OEM part number" name="oemNumber"><Input id="oemNumber" name="oemNumber" defaultValue={v.oemNumber ?? ""} className="font-mono" /></Field>
            <Field label="Aftermarket number" name="aftermarketNumber"><Input id="aftermarketNumber" name="aftermarketNumber" defaultValue={v.aftermarketNumber ?? ""} className="font-mono" /></Field>
            <Field label="Brand" name="brandName" hint="Pick or type a new brand.">
              <Input id="brandName" name="brandName" list="brand-list" defaultValue={v.brandName ?? ""} />
              <datalist id="brand-list">{brands.map((b) => <option key={b} value={b} />)}</datalist>
            </Field>
            <Field label="Manufacturer / origin" name="manufacturer"><Input id="manufacturer" name="manufacturer" defaultValue={v.manufacturer ?? ""} placeholder="e.g. Made in Pakistan" /></Field>
            <Field label="Canonical part" name="partId" hint="Links this product to fitment data in Parts intelligence.">
              <Select id="partId" name="partId" defaultValue={v.partId ?? ""}><option value="">Not linked</option>{parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
            </Field>
            <Field label="Category" name="categoryId">
              <Select id="categoryId" name="categoryId" defaultValue={v.categoryId ?? ""}><option value="">None</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            </Field>
            <Field label="Quality grade" name="grade">
              <Select id="grade" name="grade" defaultValue={v.grade ?? "unknown"}>{Object.entries(GRADES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            </Field>
            <Field label="Condition" name="condition">
              <Select id="condition" name="condition" defaultValue={v.condition ?? "new"}><option value="new">New</option><option value="used">Used</option><option value="refurbished">Refurbished</option></Select>
            </Field>
            <Field label="Notes" name="description" className="sm:col-span-2"><Textarea id="description" name="description" defaultValue={v.description ?? ""} rows={2} /></Field>
          </CardBody>
        </Card>
      </div>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Pricing" description={priceLocked ? "You don't have permission to change prices." : "PKR, up to 2 decimals."} />
          <CardBody className="grid gap-4">
            <Field label="Selling price (retail)" name="retailPrice" required><Input id="retailPrice" name="retailPrice" inputMode="decimal" defaultValue={v.retailPrice ?? ""} readOnly={priceLocked} required className="tabular" /></Field>
            <Field label="Wholesale price" name="wholesalePrice"><Input id="wholesalePrice" name="wholesalePrice" inputMode="decimal" defaultValue={v.wholesalePrice ?? ""} readOnly={priceLocked} className="tabular" /></Field>
            {canCost ? <Field label="Cost price" name="costPrice" hint="Updated automatically from goods receipts."><Input id="costPrice" name="costPrice" inputMode="decimal" defaultValue={v.costPrice ?? "0"} readOnly={priceLocked} className="tabular" /></Field> : null}
            <Field label="Sales tax %" name="taxPercent"><Input id="taxPercent" name="taxPercent" inputMode="decimal" defaultValue={((v.taxRateBps ?? 0) / 100).toString()} className="tabular" /></Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Stock rules" />
          <CardBody className="grid grid-cols-2 gap-4">
            <Field label="Min stock" name="minStock" hint="Alert at or below."><Input id="minStock" name="minStock" type="number" min={0} defaultValue={v.minStock ?? 0} /></Field>
            <Field label="Max stock" name="maxStock"><Input id="maxStock" name="maxStock" type="number" min={0} defaultValue={v.maxStock ?? ""} /></Field>
            <Field label="Unit" name="unit"><Input id="unit" name="unit" defaultValue={v.unit ?? "pcs"} /></Field>
            <Field label="Default supplier" name="defaultSupplierId">
              <Select id="defaultSupplierId" name="defaultSupplierId" defaultValue={v.defaultSupplierId ?? ""}><option value="">None</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
            </Field>
            {!isNew ? (
              <div className="col-span-2"><input type="hidden" name="isActiveField" value="1" /><Checkbox name="isActive" defaultChecked={v.isActive ?? true} label="Active" hint="Inactive products are hidden from POS and search." /></div>
            ) : null}
          </CardBody>
        </Card>
        {isNew && warehouses?.length ? (
          <Card>
            <CardHeader title="Opening stock" description="Optional. Recorded as an opening-stock ledger entry at the cost price." />
            <CardBody className="grid grid-cols-2 gap-4">
              <Field label="Quantity" name="openingQty"><Input id="openingQty" name="openingQty" type="number" min={0} defaultValue={0} /></Field>
              <Field label="Warehouse" name="openingWarehouseId">
                <Select id="openingWarehouseId" name="openingWarehouseId">{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>
              </Field>
            </CardBody>
          </Card>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <SubmitButton pendingLabel="Saving…">{isNew ? "Create product" : "Save changes"}</SubmitButton>
          {isNew ? <SubmitButton variant="secondary" name="again" value="1">Create and add another</SubmitButton> : null}
        </div>
      </div>
    </ActionForm>
  );
}
