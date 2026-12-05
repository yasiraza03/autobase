"use server";

import type { ActionState } from "@/server/action";
import { bool, str, tenantAction } from "@/server/tenant-action";
import { can } from "@/server/context";
import { bulkChangePrices, createProduct, updateProduct } from "@/server/modules/products/service";
import { adjustStock } from "@/server/modules/inventory/service";
import { ForbiddenError } from "@/lib/errors";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";
import { and, eq } from "drizzle-orm";
import { products } from "@/db/schema";

function productInput(form: FormData) {
  return {
    sku: form.get("sku"),
    name: form.get("name"),
    partId: str(form, "partId"),
    categoryId: str(form, "categoryId"),
    brandName: str(form, "brandName"),
    manufacturer: str(form, "manufacturer"),
    oemNumber: str(form, "oemNumber"),
    aftermarketNumber: str(form, "aftermarketNumber"),
    barcode: str(form, "barcode"),
    unit: str(form, "unit") ?? "pcs",
    costPrice: str(form, "costPrice") ?? "0",
    retailPrice: form.get("retailPrice"),
    wholesalePrice: str(form, "wholesalePrice"),
    taxPercent: str(form, "taxPercent") ?? "0",
    minStock: str(form, "minStock") ?? "0",
    maxStock: str(form, "maxStock") ?? "",
    defaultSupplierId: str(form, "defaultSupplierId"),
    condition: str(form, "condition") ?? "new",
    grade: str(form, "grade") ?? "unknown",
    description: str(form, "description"),
    isActive: form.has("isActiveField") ? bool(form, "isActive") : true,
  };
}

export async function createProductAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("products.manage", async (tx, ctx) => {
    const p = await createProduct(tx, ctx, productInput(form));
    const qty = Number(str(form, "openingQty") ?? 0);
    if (qty > 0) {
      if (!can(ctx, "inventory.adjust")) throw new ForbiddenError(msg("You can create products but not record stock."));
      await adjustStock(tx, ctx, { warehouseId: form.get("openingWarehouseId"), productId: p.id, type: "opening_stock", qty, unitCost: str(form, "costPrice") ?? "0", notes: "Opening stock entered with new product" });
    }
    return { redirect: form.get("again") === "1" ? `/products/new?created=${encodeURIComponent(p.sku)}` : `/products/${p.id}?created=1` };
  });
}

export async function updateProductAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  return tenantAction("products.manage", async (tx, ctx) => {
    const input = productInput(form);
    if (!can(ctx, "products.view_cost")) {
      // The form never receives the cost for these users; keep the stored value.
      const [row] = await tx.select({ costPrice: products.costPrice }).from(products).where(and(eq(products.tenantId, ctx.tenantId), eq(products.id, id)));
      input.costPrice = row?.costPrice ?? "0";
    }
    await updateProduct(tx, ctx, id, input);
    return { redirect: `/products/${id}?saved=1` };
  });
}

export async function bulkPriceAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("products.price", async (tx, ctx) => {
    const r = await bulkChangePrices(tx, ctx, { productIds: form.getAll("productIds").map(String), field: form.get("field"), mode: form.get("mode"), value: form.get("value") });
    const t = await getT();
    return { message: r.changed === 1 ? t("Updated 1 price. Each change is recorded in price history.") : t("Updated {n} prices. Each change is recorded in price history.", { n: r.changed }) };
  });
}
