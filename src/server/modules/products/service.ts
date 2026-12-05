import "server-only";
import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { rowsOf, type Executor, type Tx } from "@/db/client";
import { partBrands, partCategories, parts, productPriceHistory, products, suppliers, users } from "@/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, zodFieldErrors } from "@/lib/errors";
import { applyBps, fromMinor, toMinor } from "@/lib/money";
import { normalizePartNumber } from "@/lib/text";
import { audit } from "@/server/audit";
import { assertCan, can, type ServiceContext } from "@/server/authz";
import { msg } from "@/i18n/msg";

const moneyField = (message: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/,/g, ""))
    .refine((v) => /^\d{1,12}(\.\d{1,2})?$/.test(v), message);
const optionalMoney = (message: string) => z.union([z.literal("").transform(() => null), moneyField(message)]).optional().nullable();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
const optionalUuid = z
  .union([z.literal("").transform(() => null), z.string().uuid()])
  .optional()
  .nullable();

export const productSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1, msg("SKU is required."))
    .max(64)
    .regex(/^[A-Za-z0-9._\-/]+$/, msg("Use letters, numbers, dot, dash, slash or underscore.")),
  name: z.string().trim().min(2, msg("Enter a product name.")).max(200),
  partId: optionalUuid,
  categoryId: optionalUuid,
  brandId: optionalUuid,
  brandName: optionalText(80),
  manufacturer: optionalText(120),
  oemNumber: optionalText(64),
  aftermarketNumber: optionalText(64),
  barcode: optionalText(64),
  unit: z.string().trim().min(1).max(16).default("pcs"),
  costPrice: moneyField(msg("Enter a valid cost price.")),
  retailPrice: moneyField(msg("Enter a valid selling price.")),
  wholesalePrice: optionalMoney(msg("Enter a valid wholesale price.")),
  taxPercent: z.coerce.number().min(0).max(100).default(0),
  minStock: z.coerce.number().int().min(0).max(1_000_000).default(0),
  maxStock: z.union([z.literal("").transform(() => null), z.coerce.number().int().min(0).max(1_000_000)]).optional().nullable(),
  defaultSupplierId: optionalUuid,
  condition: z.enum(["new", "used", "refurbished"]).default("new"),
  grade: z.enum(["genuine", "oem", "aftermarket_premium", "aftermarket_standard", "local", "unknown"]).default("unknown"),
  variantOfId: optionalUuid,
  variantLabel: optionalText(60),
  description: optionalText(2000),
  isActive: z.boolean().default(true),
});

export type ProductInput = z.input<typeof productSchema>;

function parseProduct(input: unknown) {
  const r = productSchema.safeParse(input);
  if (!r.success) throw new ValidationError(undefined, zodFieldErrors(r.error.issues));
  const d = r.data;
  if (d.maxStock !== null && d.maxStock !== undefined && d.maxStock < d.minStock) {
    throw new ValidationError(undefined, { maxStock: [msg("Maximum stock must be at least the minimum.")] });
  }
  return d;
}

/** Resolve a brand by id (global or own) or by name (find or create a tenant-private brand). */
async function resolveBrand(tx: Tx, ctx: ServiceContext, brandId: string | null | undefined, brandName: string | null | undefined) {
  if (brandId) {
    const [b] = await tx.select({ id: partBrands.id }).from(partBrands).where(eq(partBrands.id, brandId));
    if (!b) throw new ValidationError(undefined, { brandId: [msg("Brand not found.")] });
    return b.id;
  }
  if (!brandName) return null;
  const [existing] = await tx
    .select({ id: partBrands.id })
    .from(partBrands)
    .where(sql`lower(${partBrands.name}) = ${brandName.toLowerCase()}`)
    .orderBy(sql`${partBrands.tenantId} nulls first`)
    .limit(1);
  if (existing) return existing.id;
  const [created] = await tx.insert(partBrands).values({ tenantId: ctx.tenantId, name: brandName }).returning({ id: partBrands.id });
  return created.id;
}

async function assertRefs(tx: Tx, ctx: ServiceContext, d: ReturnType<typeof parseProduct>) {
  if (d.partId) {
    const [p] = await tx.select({ id: parts.id }).from(parts).where(eq(parts.id, d.partId));
    if (!p) throw new ValidationError(undefined, { partId: [msg("Canonical part not found.")] });
  }
  if (d.categoryId) {
    const [c] = await tx.select({ id: partCategories.id }).from(partCategories).where(eq(partCategories.id, d.categoryId));
    if (!c) throw new ValidationError(undefined, { categoryId: [msg("Category not found.")] });
  }
  if (d.defaultSupplierId) {
    const [s] = await tx.select({ id: suppliers.id }).from(suppliers).where(and(eq(suppliers.tenantId, ctx.tenantId), eq(suppliers.id, d.defaultSupplierId)));
    if (!s) throw new ValidationError(undefined, { defaultSupplierId: [msg("Supplier not found.")] });
  }
  if (d.variantOfId) {
    const [v] = await tx.select({ id: products.id }).from(products).where(and(eq(products.tenantId, ctx.tenantId), eq(products.id, d.variantOfId)));
    if (!v) throw new ValidationError(undefined, { variantOfId: [msg("Parent product not found.")] });
  }
}

/** Duplicate detection: SKU (case-insensitive), barcode, or same brand + OEM/aftermarket number. */
export async function findDuplicates(
  tx: Executor,
  ctx: ServiceContext,
  d: { sku: string; barcode?: string | null; oemNumber?: string | null; aftermarketNumber?: string | null; brandId?: string | null },
  excludeId?: string,
) {
  const conds: SQL[] = [sql`lower(${products.sku}) = ${d.sku.toLowerCase()}`];
  if (d.barcode) conds.push(eq(products.barcode, d.barcode));
  if (d.oemNumber && d.brandId) conds.push(and(eq(products.normalizedOem, normalizePartNumber(d.oemNumber)), eq(products.brandId, d.brandId))!);
  if (d.aftermarketNumber && d.brandId)
    conds.push(and(eq(products.normalizedAftermarket, normalizePartNumber(d.aftermarketNumber)), eq(products.brandId, d.brandId))!);
  return tx
    .select({ id: products.id, sku: products.sku, name: products.name, barcode: products.barcode })
    .from(products)
    .where(and(eq(products.tenantId, ctx.tenantId), or(...conds), excludeId ? ne(products.id, excludeId) : undefined))
    .limit(5);
}

/** Next free automatic code: ITEM-0001, ITEM-0002, … (for people who don't use their own codes). */
async function nextItemCode(tx: Executor, ctx: ServiceContext): Promise<string> {
  const [row] = rowsOf<{ n: number | null }>(
    await tx.execute(sql`select max(substring(sku from 6)::int) as n from products where tenant_id = ${ctx.tenantId} and sku ~ '^ITEM-[0-9]{1,9}$'`),
  );
  return `ITEM-${String((row?.n ?? 0) + 1).padStart(4, "0")}`;
}

export async function createProduct(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "products.manage");
  const raw = (input ?? {}) as Record<string, unknown>;
  // The code is optional: leave it empty and one is made.
  const withSku = typeof raw.sku === "string" && raw.sku.trim() ? raw : { ...raw, sku: await nextItemCode(tx, ctx) };
  const d = parseProduct(withSku);
  await assertRefs(tx, ctx, d);
  const brandId = await resolveBrand(tx, ctx, d.brandId, d.brandName);
  const dups = await findDuplicates(tx, ctx, { ...d, brandId });
  if (dups.length) {
    const first = dups[0];
    const field = first.sku.toLowerCase() === d.sku.toLowerCase() ? "sku" : first.barcode && first.barcode === d.barcode ? "barcode" : "oemNumber";
    throw new ValidationError(msg("A matching product already exists."), { [field]: [msg("Already used by {sku} — {name}.")] }).with({ sku: first.sku, name: first.name });
  }
  const [p] = await tx
    .insert(products)
    .values({
      tenantId: ctx.tenantId,
      sku: d.sku,
      name: d.name,
      partId: d.partId,
      categoryId: d.categoryId,
      brandId,
      manufacturer: d.manufacturer,
      oemNumber: d.oemNumber,
      aftermarketNumber: d.aftermarketNumber,
      normalizedOem: d.oemNumber ? normalizePartNumber(d.oemNumber) : null,
      normalizedAftermarket: d.aftermarketNumber ? normalizePartNumber(d.aftermarketNumber) : null,
      barcode: d.barcode,
      unit: d.unit,
      costPrice: d.costPrice,
      retailPrice: d.retailPrice,
      wholesalePrice: d.wholesalePrice ?? null,
      taxRateBps: Math.round(d.taxPercent * 100),
      minStock: d.minStock,
      maxStock: d.maxStock ?? null,
      defaultSupplierId: d.defaultSupplierId,
      condition: d.condition,
      grade: d.grade,
      variantOfId: d.variantOfId,
      variantLabel: d.variantLabel,
      description: d.description,
      isActive: d.isActive,
      createdBy: ctx.userId,
    })
    .returning();
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "product.created", entityType: "product", entityId: p.id, summary: `${p.sku} ${p.name}` });
  return p;
}

const PRICE_FIELDS = ["costPrice", "retailPrice", "wholesalePrice"] as const;

export async function updateProduct(tx: Tx, ctx: ServiceContext, id: string, input: unknown) {
  assertCan(ctx, "products.manage");
  const d = parseProduct(input);
  const [current] = await tx.select().from(products).where(and(eq(products.tenantId, ctx.tenantId), eq(products.id, id)));
  if (!current) throw new NotFoundError(msg("Product not found."));
  await assertRefs(tx, ctx, d);
  if (d.variantOfId === id) throw new ValidationError(undefined, { variantOfId: [msg("A product cannot be a variant of itself.")] });
  const brandId = await resolveBrand(tx, ctx, d.brandId, d.brandName);
  const dups = await findDuplicates(tx, ctx, { ...d, brandId }, id);
  if (dups.length) throw new ValidationError(msg("A matching product already exists."), { sku: [msg("Conflicts with {sku} — {name}.")] }).with({ sku: dups[0].sku, name: dups[0].name });

  const priceChanges = PRICE_FIELDS.filter((f) => {
    const before = current[f];
    const after = d[f] ?? null;
    if (before === null || after === null) return before !== after;
    return toMinor(before) !== toMinor(after);
  });
  if (priceChanges.length && !can(ctx, "products.price")) throw new ForbiddenError(msg("You do not have permission to change prices."));

  const [p] = await tx
    .update(products)
    .set({
      sku: d.sku,
      name: d.name,
      partId: d.partId,
      categoryId: d.categoryId,
      brandId,
      manufacturer: d.manufacturer,
      oemNumber: d.oemNumber,
      aftermarketNumber: d.aftermarketNumber,
      normalizedOem: d.oemNumber ? normalizePartNumber(d.oemNumber) : null,
      normalizedAftermarket: d.aftermarketNumber ? normalizePartNumber(d.aftermarketNumber) : null,
      barcode: d.barcode,
      unit: d.unit,
      costPrice: d.costPrice,
      retailPrice: d.retailPrice,
      wholesalePrice: d.wholesalePrice ?? null,
      taxRateBps: Math.round(d.taxPercent * 100),
      minStock: d.minStock,
      maxStock: d.maxStock ?? null,
      defaultSupplierId: d.defaultSupplierId,
      condition: d.condition,
      grade: d.grade,
      variantOfId: d.variantOfId,
      variantLabel: d.variantLabel,
      description: d.description,
      isActive: d.isActive,
    })
    .where(eq(products.id, id))
    .returning();
  for (const f of priceChanges) {
    await tx.insert(productPriceHistory).values({
      tenantId: ctx.tenantId,
      productId: id,
      field: f,
      oldValue: current[f],
      newValue: d[f] ?? null,
      changedBy: ctx.userId,
    });
  }
  await audit(tx, {
    tenantId: ctx.tenantId,
    actorUserId: ctx.userId,
    action: priceChanges.length ? "product.price_changed" : "product.updated",
    entityType: "product",
    entityId: id,
    summary: `${p.sku} ${p.name}`,
    data: priceChanges.length ? Object.fromEntries(priceChanges.map((f) => [f, { from: current[f], to: d[f] ?? null }])) : undefined,
  });
  return p;
}

export const bulkPriceSchema = z.object({
  productIds: z.array(z.string().uuid()).min(1, msg("Select at least one product.")).max(1000),
  field: z.enum(["retailPrice", "wholesalePrice", "costPrice"]),
  mode: z.enum(["percent", "set"]),
  value: z.string().trim().regex(/^-?\d{1,9}(\.\d{1,2})?$/, msg("Enter a number.")),
});

/** Bulk price change: percent adjustment (e.g. +7.5) or set an exact price. Every change is logged. */
export async function bulkChangePrices(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "products.price");
  const r = bulkPriceSchema.safeParse(input);
  if (!r.success) throw new ValidationError(undefined, zodFieldErrors(r.error.issues));
  const d = r.data;
  const rows = await tx.select().from(products).where(and(eq(products.tenantId, ctx.tenantId), inArray(products.id, d.productIds)));
  if (rows.length !== new Set(d.productIds).size) throw new NotFoundError(msg("One or more products were not found."));
  let changed = 0;
  for (const p of rows) {
    const before = p[d.field];
    let next: bigint;
    if (d.mode === "set") {
      next = toMinor(d.value);
    } else {
      if (before === null) continue;
      const bps = Math.round(Number(d.value) * 100);
      next = toMinor(before) + applyBps(toMinor(before), bps);
    }
    if (next < BigInt(0)) throw new ValidationError(msg("Price for {sku} would become negative.")).with({ sku: p.sku });
    if (before !== null && toMinor(before) === next) continue;
    const nextStr = fromMinor(next);
    await tx.update(products).set({ [d.field]: nextStr }).where(eq(products.id, p.id));
    await tx.insert(productPriceHistory).values({ tenantId: ctx.tenantId, productId: p.id, field: d.field, oldValue: before, newValue: nextStr, changedBy: ctx.userId });
    changed++;
  }
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "product.bulk_price_change", entityType: "product", summary: `${changed} products: ${d.field} ${d.mode} ${d.value}` });
  return { changed };
}

export type ProductListOptions = {
  q?: string;
  status?: "active" | "inactive" | "all";
  brandId?: string;
  categoryId?: string;
  sort?: "name" | "sku" | "updated" | "price";
  page?: number;
  pageSize?: number;
};

export async function listProducts(tx: Executor, ctx: ServiceContext, opts: ProductListOptions) {
  const pageSize = opts.pageSize ?? 50;
  const page = Math.max(1, opts.page ?? 1);
  const conds: (SQL | undefined)[] = [eq(products.tenantId, ctx.tenantId)];
  if (opts.status !== "all") conds.push(eq(products.isActive, opts.status !== "inactive"));
  if (opts.brandId) conds.push(eq(products.brandId, opts.brandId));
  if (opts.categoryId) conds.push(eq(products.categoryId, opts.categoryId));
  const q = opts.q?.trim();
  if (q) {
    const norm = normalizePartNumber(q);
    conds.push(
      or(
        ilike(products.name, `%${q}%`),
        ilike(products.sku, `%${q}%`),
        eq(products.barcode, q),
        norm ? ilike(products.normalizedOem, `%${norm}%`) : undefined,
        norm ? ilike(products.normalizedAftermarket, `%${norm}%`) : undefined,
      ),
    );
  }
  const order =
    opts.sort === "sku" ? asc(products.sku) : opts.sort === "updated" ? desc(products.updatedAt) : opts.sort === "price" ? desc(products.retailPrice) : asc(products.name);
  const where = and(...conds);
  const rows = await tx
    .select({
      id: products.id,
      sku: products.sku,
      name: products.name,
      oemNumber: products.oemNumber,
      barcode: products.barcode,
      brandName: partBrands.name,
      partName: parts.name,
      retailPrice: products.retailPrice,
      wholesalePrice: products.wholesalePrice,
      costPrice: products.costPrice,
      minStock: products.minStock,
      isActive: products.isActive,
      grade: products.grade,
      onHand: sql<number>`(select coalesce(sum(b.qty_on_hand),0)::int from inventory_balances b where b.product_id = ${products.id})`,
    })
    .from(products)
    .leftJoin(partBrands, eq(partBrands.id, products.brandId))
    .leftJoin(parts, eq(parts.id, products.partId))
    .where(where)
    .orderBy(order, asc(products.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(products).where(where);
  const canSeeCost = can(ctx, "products.view_cost");
  return { rows: rows.map((r) => ({ ...r, costPrice: canSeeCost ? r.costPrice : null })), total, page, pageSize };
}

export async function getProduct(tx: Executor, ctx: ServiceContext, id: string) {
  const [row] = await tx
    .select({
      product: products,
      brandName: partBrands.name,
      partName: parts.name,
      categoryName: partCategories.name,
      supplierName: suppliers.name,
    })
    .from(products)
    .leftJoin(partBrands, eq(partBrands.id, products.brandId))
    .leftJoin(parts, eq(parts.id, products.partId))
    .leftJoin(partCategories, eq(partCategories.id, products.categoryId))
    .leftJoin(suppliers, eq(suppliers.id, products.defaultSupplierId))
    .where(and(eq(products.tenantId, ctx.tenantId), eq(products.id, id)));
  if (!row) throw new NotFoundError(msg("Product not found."));
  if (!can(ctx, "products.view_cost")) row.product = { ...row.product, costPrice: "0" };
  return row;
}

export async function priceHistory(tx: Executor, ctx: ServiceContext, productId: string) {
  return tx
    .select({ id: productPriceHistory.id, field: productPriceHistory.field, oldValue: productPriceHistory.oldValue, newValue: productPriceHistory.newValue, createdAt: productPriceHistory.createdAt, userName: users.fullName })
    .from(productPriceHistory)
    .leftJoin(users, eq(users.id, productPriceHistory.changedBy))
    .where(and(eq(productPriceHistory.tenantId, ctx.tenantId), eq(productPriceHistory.productId, productId)))
    .orderBy(desc(productPriceHistory.createdAt))
    .limit(50);
}

/** Recorded purchase prices for a product (from goods receipts), newest first. */
export async function purchasePriceHistory(tx: Executor, ctx: ServiceContext, productId: string) {
  return rowsOf<{ received_at: string; supplier_name: string; supplier_id: string; qty: number; unit_cost: string; landed_unit_cost: string; number: string }>(
    await tx.execute(sql`
      select gr.received_at, s.name as supplier_name, s.id as supplier_id, gri.qty, gri.unit_cost, gri.landed_unit_cost, gr.number
      from goods_receipt_items gri
      join goods_receipts gr on gr.id = gri.goods_receipt_id
      join suppliers s on s.id = gr.supplier_id
      where gri.tenant_id = ${ctx.tenantId} and gri.product_id = ${productId}
      order by gr.received_at desc limit 50`),
  );
}

/** Exact lookup used by POS barcode scanning. */
export async function findByCode(tx: Executor, ctx: ServiceContext, code: string) {
  const c = code.trim();
  if (!c) return null;
  const [p] = await tx
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.tenantId, ctx.tenantId), eq(products.isActive, true), or(eq(products.barcode, c), sql`lower(${products.sku}) = ${c.toLowerCase()}`)))
    .limit(1);
  return p?.id ?? null;
}

export async function listBrands(tx: Executor) {
  return tx.select({ id: partBrands.id, name: partBrands.name, isOem: partBrands.isOem }).from(partBrands).orderBy(asc(partBrands.name));
}

export async function listCategories(tx: Executor) {
  return tx.select({ id: partCategories.id, name: partCategories.name, parentId: partCategories.parentId }).from(partCategories).orderBy(asc(partCategories.name));
}

export async function assertSkuFree(tx: Executor, ctx: ServiceContext, sku: string) {
  const [p] = await tx.select({ id: products.id }).from(products).where(and(eq(products.tenantId, ctx.tenantId), sql`lower(${products.sku}) = ${sku.toLowerCase()}`));
  if (p) throw new ConflictError(msg("SKU {sku} is already in use.")).with({ sku });
}
