import "server-only";
import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Executor, Tx } from "@/db/client";
import {
  goodsReceiptItems,
  goodsReceipts,
  productPriceHistory,
  products,
  purchaseOrderItems,
  purchaseOrders,
  purchaseReturnItems,
  purchaseReturns,
  suppliers,
  users,
  warehouses,
} from "@/db/schema";
import { ConflictError, NotFoundError, ValidationError, zodFieldErrors } from "@/lib/errors";
import { msg } from "@/i18n/msg";
import { divRound, fromMinor, sumMinor, toMinor } from "@/lib/money";
import { audit } from "@/server/audit";
import { assertCan, type ServiceContext } from "@/server/authz";
import { nextNumber } from "@/server/numbering";
import { postSupplierEntry } from "../finance/ledger";
import { applyMovement, getWarehouse, loadProducts } from "../inventory/service";

const money = z
  .string()
  .trim()
  .transform((v) => v.replace(/,/g, ""))
  .refine((v) => /^\d{1,12}(\.\d{1,2})?$/.test(v), msg("Enter a valid amount."));

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new ValidationError(undefined, zodFieldErrors(r.error.issues));
  return r.data;
}

/** Format an amount in 1/10000 units as a 4-decimal string. */
function fromMicro(v: bigint): string {
  const neg = v < BigInt(0);
  const a = neg ? -v : v;
  return `${neg ? "-" : ""}${(a / BigInt(10000)).toString()}.${(a % BigInt(10000)).toString().padStart(4, "0")}`;
}

export const purchaseOrderSchema = z.object({
  supplierId: z.string().uuid(msg("Choose a supplier.")),
  warehouseId: z.string().uuid(msg("Choose a warehouse.")),
  expectedAt: z
    .union([z.literal("").transform(() => null), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])
    .optional()
    .nullable(),
  notes: z.string().trim().max(500).optional(),
  status: z.enum(["draft", "ordered"]).default("ordered"),
  items: z
    .array(z.object({ productId: z.string().uuid(), qty: z.coerce.number().int().positive(msg("Quantity must be at least 1.")), unitCost: money }))
    .min(1, msg("Add at least one product.")),
});

async function assertSupplier(tx: Executor, ctx: ServiceContext, supplierId: string) {
  const [s] = await tx.select().from(suppliers).where(and(eq(suppliers.tenantId, ctx.tenantId), eq(suppliers.id, supplierId)));
  if (!s) throw new NotFoundError(msg("Supplier not found."));
  return s;
}

export async function createPurchaseOrder(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "purchases.manage");
  const d = parse(purchaseOrderSchema, input);
  await assertSupplier(tx, ctx, d.supplierId);
  await getWarehouse(tx, ctx, d.warehouseId);
  await loadProducts(tx, ctx, d.items.map((i) => i.productId));
  const number = await nextNumber(tx, ctx.tenantId, "purchase_order");
  const orderedTotal = sumMinor(d.items.map((i) => toMinor(i.unitCost) * BigInt(i.qty)));
  const [po] = await tx
    .insert(purchaseOrders)
    .values({
      tenantId: ctx.tenantId,
      number,
      supplierId: d.supplierId,
      warehouseId: d.warehouseId,
      status: d.status,
      expectedAt: d.expectedAt ?? null,
      notes: d.notes,
      orderedTotal: fromMinor(orderedTotal),
      createdBy: ctx.userId,
      orderedAt: d.status === "ordered" ? new Date() : null,
    })
    .returning();
  await tx.insert(purchaseOrderItems).values(
    d.items.map((i) => ({ tenantId: ctx.tenantId, purchaseOrderId: po.id, productId: i.productId, qtyOrdered: i.qty, unitCost: i.unitCost })),
  );
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "purchase.order_created", entityType: "purchase_order", entityId: po.id, summary: `${number} ${fromMinor(orderedTotal)}` });
  return po;
}

async function loadPO(tx: Executor, ctx: ServiceContext, id: string, lock = false) {
  const q = tx.select().from(purchaseOrders).where(and(eq(purchaseOrders.tenantId, ctx.tenantId), eq(purchaseOrders.id, id)));
  const [po] = lock ? await q.for("update") : await q;
  if (!po) throw new NotFoundError(msg("Purchase order not found."));
  return po;
}

export async function placeOrder(tx: Tx, ctx: ServiceContext, id: string) {
  assertCan(ctx, "purchases.manage");
  const po = await loadPO(tx, ctx, id, true);
  if (po.status !== "draft") throw new ConflictError(msg("Only draft orders can be placed."));
  await tx.update(purchaseOrders).set({ status: "ordered", orderedAt: new Date() }).where(eq(purchaseOrders.id, id));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "purchase.order_placed", entityType: "purchase_order", entityId: id, summary: po.number });
}

export async function cancelOrder(tx: Tx, ctx: ServiceContext, id: string) {
  assertCan(ctx, "purchases.manage");
  const po = await loadPO(tx, ctx, id, true);
  if (po.status === "received" || po.status === "cancelled") throw new ConflictError(po.status === "received" ? msg("This order has already been received.") : msg("This order has already been cancelled."));
  if (po.status === "partially_received") throw new ConflictError(msg("Goods were already received against this order. Return them to the supplier instead."));
  await tx.update(purchaseOrders).set({ status: "cancelled" }).where(eq(purchaseOrders.id, id));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "purchase.order_cancelled", entityType: "purchase_order", entityId: id, summary: po.number });
}

export const receiptSchema = z.object({
  purchaseOrderId: z.string().uuid(),
  supplierInvoiceNo: z.string().trim().max(60).optional(),
  freight: money.default("0"),
  discount: money.default("0"),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(z.object({ purchaseOrderItemId: z.string().uuid(), qty: z.coerce.number().int().min(0), unitCost: money.optional() }))
    .transform((items) => items.filter((i) => i.qty > 0))
    .refine((items) => items.length > 0, msg("Enter a received quantity for at least one item.")),
});

/**
 * Receive goods against a purchase order (fully or partially). Freight and
 * discount are allocated to lines by value to compute landed unit cost, which
 * feeds the weighted average cost. The payable is posted to the supplier ledger.
 */
export async function receiveGoods(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "purchases.receive");
  const d = parse(receiptSchema, input);
  const po = await loadPO(tx, ctx, d.purchaseOrderId, true);
  if (po.status === "draft") throw new ConflictError(msg("Place the order before receiving goods."));
  if (po.status === "received" || po.status === "cancelled") throw new ConflictError(po.status === "received" ? msg("This order has already been received.") : msg("This order has already been cancelled."));
  await getWarehouse(tx, ctx, po.warehouseId);
  const poItems = await tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, po.id));
  const byId = new Map(poItems.map((i) => [i.id, i]));

  const lines = d.items.map((ri) => {
    const item = byId.get(ri.purchaseOrderItemId);
    if (!item) throw new NotFoundError(msg("Order line not found."));
    const remaining = item.qtyOrdered - item.qtyReceived;
    if (ri.qty > remaining) throw new ConflictError(msg("Only {n} more units can be received on one of the lines.")).with({ n: remaining });
    const unitCost = ri.unitCost ?? item.unitCost;
    return { item, qty: ri.qty, unitCost, value: toMinor(unitCost) * BigInt(ri.qty) };
  });
  const goodsTotal = sumMinor(lines.map((l) => l.value));
  const freight = toMinor(d.freight);
  const discount = toMinor(d.discount);
  if (discount > goodsTotal + freight) throw new ValidationError(msg("Discount cannot exceed the receipt value."), { discount: [msg("Too large.")] });
  const adjust = freight - discount;

  const receiptId = crypto.randomUUID();
  const number = await nextNumber(tx, ctx.tenantId, "goods_receipt");
  let allocated = BigInt(0);
  const receiptItems: (typeof goodsReceiptItems.$inferInsert)[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const share = goodsTotal === BigInt(0) ? BigInt(0) : i === lines.length - 1 ? adjust - allocated : divRound(adjust * l.value, goodsTotal);
    allocated += share;
    // landed cost per unit in 1/10000 currency units
    const landedMicro = divRound((l.value + share) * BigInt(100), BigInt(l.qty));
    const landed = fromMicro(landedMicro < BigInt(0) ? BigInt(0) : landedMicro);
    await applyMovement(tx, ctx, {
      warehouseId: po.warehouseId,
      productId: l.item.productId,
      qty: l.qty,
      type: "purchase_receipt",
      unitCost: landed,
      referenceType: "goods_receipt",
      referenceId: receiptId,
      notes: `${number} (${po.number})`,
    });
    await tx.update(purchaseOrderItems).set({ qtyReceived: l.item.qtyReceived + l.qty }).where(eq(purchaseOrderItems.id, l.item.id));
    l.item.qtyReceived += l.qty;
    receiptItems.push({ tenantId: ctx.tenantId, goodsReceiptId: receiptId, purchaseOrderItemId: l.item.id, productId: l.item.productId, qty: l.qty, unitCost: l.unitCost, landedUnitCost: landed });

    // Keep the product's reference cost at the latest landed cost, with history.
    const [prod] = await tx.select({ costPrice: products.costPrice }).from(products).where(eq(products.id, l.item.productId));
    const newCost = fromMinor(divRound(landedMicro, BigInt(100)));
    if (prod && toMinor(prod.costPrice) !== toMinor(newCost)) {
      await tx.update(products).set({ costPrice: newCost }).where(eq(products.id, l.item.productId));
      await tx.insert(productPriceHistory).values({ tenantId: ctx.tenantId, productId: l.item.productId, field: "costPrice", oldValue: prod.costPrice, newValue: newCost, changedBy: ctx.userId });
    }
  }
  const payable = goodsTotal + adjust;
  await tx.insert(goodsReceipts).values({
    id: receiptId,
    tenantId: ctx.tenantId,
    number,
    purchaseOrderId: po.id,
    supplierId: po.supplierId,
    warehouseId: po.warehouseId,
    supplierInvoiceNo: d.supplierInvoiceNo,
    goodsTotal: fromMinor(goodsTotal),
    freight: fromMinor(freight),
    discount: fromMinor(discount),
    payableTotal: fromMinor(payable),
    notes: d.notes,
    createdBy: ctx.userId,
  });
  await tx.insert(goodsReceiptItems).values(receiptItems);

  const fullyReceived = poItems.every((i) => i.qtyReceived >= i.qtyOrdered);
  await tx
    .update(purchaseOrders)
    .set({ status: fullyReceived ? "received" : "partially_received" })
    .where(eq(purchaseOrders.id, po.id));
  if (payable > BigInt(0)) {
    await postSupplierEntry(tx, {
      tenantId: ctx.tenantId,
      supplierId: po.supplierId,
      entryType: "purchase",
      credit: fromMinor(payable),
      referenceType: "goods_receipt",
      referenceId: receiptId,
      memo: `${number} for ${po.number}${d.supplierInvoiceNo ? ` · inv ${d.supplierInvoiceNo}` : ""}`,
      createdBy: ctx.userId,
    });
  }
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "purchase.goods_received", entityType: "goods_receipt", entityId: receiptId, summary: `${number} ${fromMinor(payable)}` });
  return { id: receiptId, number, payableTotal: fromMinor(payable), status: fullyReceived ? "received" : "partially_received" };
}

export const purchaseReturnSchema = z.object({
  supplierId: z.string().uuid(msg("Choose a supplier.")),
  warehouseId: z.string().uuid(msg("Choose a warehouse.")),
  reason: z.string().trim().min(3, msg("Give a reason.")).max(300),
  items: z.array(z.object({ productId: z.string().uuid(), qty: z.coerce.number().int().positive(), unitCost: money })).min(1, msg("Add at least one product.")),
});

/** Return goods to a supplier: stock out, payable reduced. */
export async function createPurchaseReturn(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "purchases.manage");
  const d = parse(purchaseReturnSchema, input);
  await assertSupplier(tx, ctx, d.supplierId);
  await getWarehouse(tx, ctx, d.warehouseId);
  await loadProducts(tx, ctx, d.items.map((i) => i.productId));
  const id = crypto.randomUUID();
  const number = await nextNumber(tx, ctx.tenantId, "purchase_return");
  const total = sumMinor(d.items.map((i) => toMinor(i.unitCost) * BigInt(i.qty)));
  for (const i of d.items) {
    await applyMovement(tx, ctx, {
      warehouseId: d.warehouseId,
      productId: i.productId,
      qty: -i.qty,
      type: "supplier_return",
      referenceType: "purchase_return",
      referenceId: id,
      notes: number,
      allowNegative: false,
    });
  }
  await tx.insert(purchaseReturns).values({ id, tenantId: ctx.tenantId, number, supplierId: d.supplierId, warehouseId: d.warehouseId, reason: d.reason, total: fromMinor(total), createdBy: ctx.userId });
  await tx.insert(purchaseReturnItems).values(d.items.map((i) => ({ tenantId: ctx.tenantId, purchaseReturnId: id, productId: i.productId, qty: i.qty, unitCost: i.unitCost })));
  await postSupplierEntry(tx, { tenantId: ctx.tenantId, supplierId: d.supplierId, entryType: "purchase_return", debit: fromMinor(total), referenceType: "purchase_return", referenceId: id, memo: `Return ${number}`, createdBy: ctx.userId });
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "purchase.returned", entityType: "purchase_return", entityId: id, summary: `${number} ${fromMinor(total)}` });
  return { id, number, total: fromMinor(total) };
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export async function listPurchaseOrders(tx: Executor, ctx: ServiceContext, opts: { status?: string; supplierId?: string; page?: number; pageSize?: number }) {
  const pageSize = opts.pageSize ?? 50;
  const page = Math.max(1, opts.page ?? 1);
  const conds: (SQL | undefined)[] = [eq(purchaseOrders.tenantId, ctx.tenantId)];
  if (opts.status === "open") conds.push(sql`${purchaseOrders.status} in ('draft','ordered','partially_received')`);
  else if (opts.status) conds.push(sql`${purchaseOrders.status} = ${opts.status}`);
  if (opts.supplierId) conds.push(eq(purchaseOrders.supplierId, opts.supplierId));
  const rows = await tx
    .select({
      id: purchaseOrders.id,
      number: purchaseOrders.number,
      status: purchaseOrders.status,
      createdAt: purchaseOrders.createdAt,
      expectedAt: purchaseOrders.expectedAt,
      orderedTotal: purchaseOrders.orderedTotal,
      supplierName: suppliers.name,
      warehouseName: warehouses.name,
      received: sql<string>`(select coalesce(sum(payable_total),0)::numeric(14,2) from goods_receipts g where g.purchase_order_id = ${purchaseOrders.id})`,
      progress: sql<number>`(select coalesce(round(100.0 * sum(qty_received) / nullif(sum(qty_ordered),0)),0)::int from purchase_order_items i where i.purchase_order_id = ${purchaseOrders.id})`,
    })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .innerJoin(warehouses, eq(warehouses.id, purchaseOrders.warehouseId))
    .where(and(...conds))
    .orderBy(desc(purchaseOrders.createdAt))
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);
  return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize, page };
}

export async function getPurchaseOrderDetail(tx: Executor, ctx: ServiceContext, id: string) {
  const po = await loadPO(tx, ctx, id);
  const [supplier] = await tx.select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone }).from(suppliers).where(eq(suppliers.id, po.supplierId));
  const [wh] = await tx.select({ name: warehouses.name }).from(warehouses).where(eq(warehouses.id, po.warehouseId));
  const items = await tx
    .select({ id: purchaseOrderItems.id, productId: purchaseOrderItems.productId, qtyOrdered: purchaseOrderItems.qtyOrdered, qtyReceived: purchaseOrderItems.qtyReceived, unitCost: purchaseOrderItems.unitCost, sku: products.sku, name: products.name })
    .from(purchaseOrderItems)
    .innerJoin(products, eq(products.id, purchaseOrderItems.productId))
    .where(eq(purchaseOrderItems.purchaseOrderId, id))
    .orderBy(asc(products.name));
  const receipts = await tx
    .select({ id: goodsReceipts.id, number: goodsReceipts.number, receivedAt: goodsReceipts.receivedAt, supplierInvoiceNo: goodsReceipts.supplierInvoiceNo, goodsTotal: goodsReceipts.goodsTotal, freight: goodsReceipts.freight, discount: goodsReceipts.discount, payableTotal: goodsReceipts.payableTotal, userName: users.fullName })
    .from(goodsReceipts)
    .leftJoin(users, eq(users.id, goodsReceipts.createdBy))
    .where(eq(goodsReceipts.purchaseOrderId, id))
    .orderBy(desc(goodsReceipts.receivedAt));
  return { po, supplier, warehouseName: wh?.name ?? "", items, receipts };
}

export async function listPurchaseReturns(tx: Executor, ctx: ServiceContext, supplierId?: string) {
  return tx
    .select({ id: purchaseReturns.id, number: purchaseReturns.number, total: purchaseReturns.total, reason: purchaseReturns.reason, createdAt: purchaseReturns.createdAt, supplierName: suppliers.name })
    .from(purchaseReturns)
    .innerJoin(suppliers, eq(suppliers.id, purchaseReturns.supplierId))
    .where(and(eq(purchaseReturns.tenantId, ctx.tenantId), supplierId ? eq(purchaseReturns.supplierId, supplierId) : undefined))
    .orderBy(desc(purchaseReturns.createdAt))
    .limit(100);
}
