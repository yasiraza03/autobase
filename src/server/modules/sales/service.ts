import "server-only";
import { and, desc, eq, gte, ilike, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Executor, Tx } from "@/db/client";
import { withTenant } from "@/db/tenant";
import { customers, paymentMethods, products, saleItems, salePayments, saleReturnItems, saleReturns, sales, users, warehouses } from "@/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, zodFieldErrors } from "@/lib/errors";
import { applyBps, divRound, fromMinor, sumMinor, toMinor, type Minor } from "@/lib/money";
import { audit } from "@/server/audit";
import { assertCan, can, type ServiceContext } from "@/server/authz";
import { nextNumber } from "@/server/numbering";
import { customerBalance, postCustomerEntry } from "../finance/ledger";
import { applyMovement, getWarehouse, loadProducts } from "../inventory/service";
import { notifyMembers } from "../notifications/service";

const moneyStr = z
  .string()
  .trim()
  .transform((v) => v.replace(/,/g, ""))
  .refine((v) => /^\d{1,12}(\.\d{1,2})?$/.test(v), "Enter a valid amount.");

export const saleInputSchema = z.object({
  idempotencyKey: z.string().min(8).max(100),
  warehouseId: z.string().uuid("Choose a warehouse."),
  customerId: z.string().uuid().nullable().optional(),
  priceTier: z.enum(["retail", "wholesale"]).default("retail"),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        qty: z.coerce.number().int("Whole quantities only.").positive("Quantity must be at least 1.").max(100_000),
        unitPrice: moneyStr.optional(),
        discount: moneyStr.optional(),
      }),
    )
    .min(1, "Add at least one item.")
    .max(200),
  orderDiscount: moneyStr.optional(),
  payments: z.array(z.object({ methodId: z.string().uuid(), amount: moneyStr, reference: z.string().trim().max(80).optional() })).max(5).default([]),
  notes: z.string().trim().max(500).optional(),
  clientCreatedAt: z.string().datetime().optional(),
});

export type SaleInput = z.input<typeof saleInputSchema>;
export type SaleOrigin = "online" | "offline";

type Line = {
  productId: string;
  sku: string;
  description: string;
  qty: number;
  unitPrice: Minor;
  gross: Minor;
  discount: Minor;
  taxRateBps: number;
  tax: Minor;
  lineTotal: Minor;
  minStock: number;
};

/** Pure pricing calculation (also used by tests). Order discount is allocated pro-rata to lines. */
export function priceLines(
  lines: Array<Omit<Line, "gross" | "tax" | "lineTotal">>,
  orderDiscount: Minor,
): { lines: Line[]; subtotal: Minor; discountTotal: Minor; taxTotal: Minor; total: Minor } {
  const withGross = lines.map((l) => ({ ...l, gross: l.unitPrice * BigInt(l.qty) }));
  for (const l of withGross) {
    if (l.discount < BigInt(0) || l.discount > l.gross) throw new ValidationError(`Discount on ${l.sku} cannot exceed the line amount.`);
  }
  const netBefore = withGross.map((l) => l.gross - l.discount);
  const sumNet = sumMinor(netBefore);
  if (orderDiscount < BigInt(0) || orderDiscount > sumNet) throw new ValidationError("Order discount cannot exceed the order amount.");
  let allocated = BigInt(0);
  const priced: Line[] = withGross.map((l, i) => {
    let share = BigInt(0);
    if (orderDiscount > BigInt(0) && sumNet > BigInt(0)) {
      share = i === withGross.length - 1 ? orderDiscount - allocated : divRound(orderDiscount * netBefore[i], sumNet);
      if (share > netBefore[i]) share = netBefore[i];
      allocated += share;
    }
    const discount = l.discount + share;
    const net = l.gross - discount;
    const tax = applyBps(net, l.taxRateBps);
    return { ...l, discount, tax, lineTotal: net + tax };
  });
  const subtotal = sumMinor(priced.map((l) => l.gross));
  const discountTotal = sumMinor(priced.map((l) => l.discount));
  const taxTotal = sumMinor(priced.map((l) => l.tax));
  return { lines: priced, subtotal, discountTotal, taxTotal, total: subtotal - discountTotal + taxTotal };
}

export class DuplicateSaleKey extends Error {}

/**
 * Create a completed sale atomically: price lines server-side, validate
 * payments and credit, deduct stock through the ledger (capturing cost basis
 * for gross profit), post customer subledger entries and audit.
 */
export async function createSale(tx: Tx, ctx: ServiceContext, input: unknown, origin: SaleOrigin = "online") {
  assertCan(ctx, "sales.create");
  const parsed = saleInputSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError(undefined, zodFieldErrors(parsed.error.issues));
  const d = parsed.data;

  const [existing] = await tx.select().from(sales).where(and(eq(sales.tenantId, ctx.tenantId), eq(sales.idempotencyKey, d.idempotencyKey)));
  if (existing) return { sale: existing, replayed: true as const };

  const wh = await getWarehouse(tx, ctx, d.warehouseId);
  const prodMap = await loadProducts(tx, ctx, d.items.map((i) => i.productId));
  let customer: typeof customers.$inferSelect | undefined;
  if (d.customerId) {
    [customer] = await tx.select().from(customers).where(and(eq(customers.tenantId, ctx.tenantId), eq(customers.id, d.customerId)));
    if (!customer) throw new NotFoundError("Customer not found.");
  }

  let needsDiscountPermission = !!d.orderDiscount && toMinor(d.orderDiscount) > BigInt(0);
  const rawLines = d.items.map((item) => {
    const p = prodMap.get(item.productId)!;
    if (!p.isActive) throw new ConflictError(`${p.sku} is inactive and cannot be sold.`);
    const listPrice = toMinor(d.priceTier === "wholesale" && p.wholesalePrice !== null ? p.wholesalePrice : p.retailPrice);
    const unitPrice = item.unitPrice !== undefined ? toMinor(item.unitPrice) : listPrice;
    if (unitPrice !== listPrice) needsDiscountPermission = true;
    const discount = item.discount ? toMinor(item.discount) : BigInt(0);
    if (discount > BigInt(0)) needsDiscountPermission = true;
    return {
      productId: p.id,
      sku: p.sku,
      description: p.variantLabel ? `${p.name} (${p.variantLabel})` : p.name,
      qty: item.qty,
      unitPrice,
      discount,
      taxRateBps: p.taxRateBps,
      minStock: p.minStock,
    };
  });
  if (needsDiscountPermission && !can(ctx, "sales.discount")) throw new ForbiddenError("You do not have permission to change prices or give discounts.");

  const priced = priceLines(rawLines, d.orderDiscount ? toMinor(d.orderDiscount) : BigInt(0));

  // Payments
  if (d.payments.length) {
    const methodIds = [...new Set(d.payments.map((p) => p.methodId))];
    const methods = await tx
      .select({ id: paymentMethods.id })
      .from(paymentMethods)
      .where(and(eq(paymentMethods.tenantId, ctx.tenantId), inArray(paymentMethods.id, methodIds), eq(paymentMethods.isActive, true)));
    if (methods.length !== methodIds.length) throw new ValidationError("A payment method is invalid or inactive.");
  }
  const paid = sumMinor(d.payments.map((p) => toMinor(p.amount)));
  if (d.payments.some((p) => toMinor(p.amount) <= BigInt(0))) throw new ValidationError("Payment amounts must be greater than zero.");
  if (paid > priced.total) throw new ValidationError("Payments exceed the sale total. Enter the amount applied to the sale; give change separately.");
  const due = priced.total - paid;

  const notices: { title: string; body: string; severity: "warning" | "critical" }[] = [];
  if (due > BigInt(0)) {
    if (!customer) throw new ValidationError("Walk-in sales must be paid in full. Select a customer to sell on credit.");
    if (customer.creditLimit !== null) {
      const balance = toMinor(await customerBalance(tx, ctx.tenantId, customer.id));
      if (balance + due > toMinor(customer.creditLimit)) {
        if (origin === "online") {
          throw new ConflictError(`Credit limit exceeded for ${customer.name}: balance ${fromMinor(balance)}, limit ${customer.creditLimit}, this sale adds ${fromMinor(due)}.`);
        }
        notices.push({ title: `Offline credit sale exceeded ${customer.name}'s credit limit`, body: `Sale added ${fromMinor(due)} on account.`, severity: "warning" });
      }
    }
  }

  const saleId = crypto.randomUUID();
  const number = await nextNumber(tx, ctx.tenantId, "sale");
  const allowNegative = origin === "offline" ? ctx.tenant.allowOfflineOversell || ctx.tenant.allowNegativeStock : ctx.tenant.allowNegativeStock;
  let stockConflict = false;
  const costs: string[] = [];
  let costTotal = BigInt(0);
  for (const line of priced.lines) {
    const m = await applyMovement(tx, ctx, {
      warehouseId: wh.id,
      productId: line.productId,
      qty: -line.qty,
      type: "sale",
      referenceType: "sale",
      referenceId: saleId,
      allowNegative,
      notes: number,
    });
    costs.push(m.unitCost);
    // Cost basis per line, rounded to minor units: round(unit_cost(4dp) × qty).
    costTotal += divRound(toMinor4(m.unitCost) * BigInt(line.qty), BigInt(100));
    if (m.balanceAfter < 0) stockConflict = origin === "offline" || stockConflict;
    if (m.balanceAfter <= line.minStock && m.balanceAfter + line.qty > line.minStock) {
      await notifyMembers(tx, ctx.tenantId, "inventory.adjust", {
        kind: "low_stock",
        title: `Low stock: ${line.sku}`,
        body: `${line.description} is at ${m.balanceAfter} in ${wh.name} (minimum ${line.minStock}).`,
        link: `/products/${line.productId}`,
        severity: m.balanceAfter <= 0 ? "critical" : "warning",
      });
    }
  }

  const [sale] = await tx
    .insert(sales)
    .values({
      id: saleId,
      tenantId: ctx.tenantId,
      number,
      branchId: wh.branchId,
      warehouseId: wh.id,
      customerId: customer?.id ?? null,
      priceTier: d.priceTier,
      subtotal: fromMinor(priced.subtotal),
      discountTotal: fromMinor(priced.discountTotal),
      taxTotal: fromMinor(priced.taxTotal),
      total: fromMinor(priced.total),
      paidTotal: fromMinor(paid),
      costTotal: fromMinor(costTotal),
      idempotencyKey: d.idempotencyKey,
      origin,
      clientCreatedAt: d.clientCreatedAt ? new Date(d.clientCreatedAt) : null,
      stockConflict,
      notes: d.notes,
      createdBy: ctx.userId,
    })
    .returning();
  await tx.insert(saleItems).values(
    priced.lines.map((l, i) => ({
      tenantId: ctx.tenantId,
      saleId,
      productId: l.productId,
      sku: l.sku,
      description: l.description,
      qty: l.qty,
      unitPrice: fromMinor(l.unitPrice),
      discount: fromMinor(l.discount),
      taxRateBps: l.taxRateBps,
      tax: fromMinor(l.tax),
      lineTotal: fromMinor(l.lineTotal),
      unitCost: costs[i],
    })),
  );
  if (d.payments.length) {
    await tx.insert(salePayments).values(d.payments.map((p) => ({ tenantId: ctx.tenantId, saleId, methodId: p.methodId, amount: p.amount, reference: p.reference })));
  }
  if (customer) {
    await postCustomerEntry(tx, { tenantId: ctx.tenantId, customerId: customer.id, entryType: "sale", debit: sale.total, referenceType: "sale", referenceId: saleId, memo: `Sale ${number}`, createdBy: ctx.userId });
    if (paid > BigInt(0)) {
      await postCustomerEntry(tx, { tenantId: ctx.tenantId, customerId: customer.id, entryType: "payment", credit: fromMinor(paid), referenceType: "sale", referenceId: saleId, memo: `Paid at sale ${number}`, createdBy: ctx.userId });
    }
  }
  if (stockConflict) {
    notices.push({ title: `Stock conflict on offline sale ${number}`, body: "Stock went below zero when this offline sale synced. Review and recount the affected products.", severity: "critical" });
  }
  for (const n of notices) {
    await notifyMembers(tx, ctx.tenantId, "inventory.adjust", { kind: "sale_conflict", title: n.title, body: n.body, link: `/sales/${saleId}`, severity: n.severity });
  }
  await audit(tx, {
    tenantId: ctx.tenantId,
    actorUserId: ctx.userId,
    action: "sale.created",
    entityType: "sale",
    entityId: saleId,
    summary: `${number} total ${sale.total}${origin === "offline" ? " (offline)" : ""}`,
  });
  return { sale, replayed: false as const };
}

/** 4-decimal unit cost string → integer in 1/10000 units, scaled to minor×100. */
function toMinor4(cost: string): bigint {
  const [w, f = ""] = cost.split(".");
  return BigInt(w) * BigInt(10000) + BigInt((f + "0000").slice(0, 4));
}

/**
 * Idempotent entry point used by the POS and offline sync. A concurrent retry
 * with the same key hits the unique index; we then return the stored sale.
 */
export async function createSaleIdempotent(ctx: ServiceContext, input: unknown, origin: SaleOrigin) {
  try {
    return await withTenant(ctx, (tx) => createSale(tx, ctx, input, origin));
  } catch (err) {
    const key = (input as { idempotencyKey?: unknown })?.idempotencyKey;
    const code = (err as { code?: string; cause?: { code?: string } })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505" && typeof key === "string") {
      const sale = await withTenant(ctx, async (tx) => {
        const [s] = await tx.select().from(sales).where(and(eq(sales.tenantId, ctx.tenantId), eq(sales.idempotencyKey, key)));
        return s;
      });
      if (sale) return { sale, replayed: true as const };
    }
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/* Void & returns                                                      */
/* ------------------------------------------------------------------ */

export async function voidSale(tx: Tx, ctx: ServiceContext, saleId: string, reason: string) {
  assertCan(ctx, "sales.void");
  if (!reason || reason.trim().length < 3) throw new ValidationError("Give a reason for voiding this sale.", { reason: ["Required."] });
  const [sale] = await tx.select().from(sales).where(and(eq(sales.tenantId, ctx.tenantId), eq(sales.id, saleId))).for("update");
  if (!sale) throw new NotFoundError("Sale not found.");
  if (sale.status !== "completed") throw new ConflictError("This sale is already voided.");
  const items = await tx.select().from(saleItems).where(eq(saleItems.saleId, saleId));
  if (items.some((i) => i.returnedQty > 0)) throw new ConflictError("This sale has returns. Process remaining items as a return instead of voiding.");
  for (const item of items) {
    await applyMovement(tx, ctx, {
      warehouseId: sale.warehouseId,
      productId: item.productId,
      qty: item.qty,
      type: "sale_void",
      unitCost: item.unitCost,
      referenceType: "sale",
      referenceId: sale.id,
      notes: `Void ${sale.number}: ${reason}`,
    });
  }
  if (sale.customerId) {
    await postCustomerEntry(tx, { tenantId: ctx.tenantId, customerId: sale.customerId, entryType: "sale_void", credit: sale.total, referenceType: "sale", referenceId: sale.id, memo: `Void ${sale.number}`, createdBy: ctx.userId });
    if (toMinor(sale.paidTotal) > BigInt(0)) {
      await postCustomerEntry(tx, { tenantId: ctx.tenantId, customerId: sale.customerId, entryType: "refund", debit: sale.paidTotal, referenceType: "sale", referenceId: sale.id, memo: `Refund on void ${sale.number}`, createdBy: ctx.userId });
    }
  }
  await tx.update(sales).set({ status: "voided", voidedAt: new Date(), voidedBy: ctx.userId, voidReason: reason.trim() }).where(eq(sales.id, sale.id));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "sale.voided", entityType: "sale", entityId: sale.id, summary: `${sale.number}: ${reason}` });
}

export const returnSchema = z.object({
  saleId: z.string().uuid(),
  reason: z.string().trim().min(3, "Give a reason.").max(300),
  refundMode: z.enum(["cash", "credit"]),
  refundMethodId: z.string().uuid().optional().nullable(),
  items: z
    .array(z.object({ saleItemId: z.string().uuid(), qty: z.coerce.number().int().min(0), restock: z.boolean().default(true) }))
    .transform((items) => items.filter((i) => i.qty > 0))
    .refine((items) => items.length > 0, "Choose at least one item to return."),
});

export async function createReturn(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "sales.return");
  const r = returnSchema.safeParse(input);
  if (!r.success) throw new ValidationError(undefined, zodFieldErrors(r.error.issues));
  const d = r.data;
  const [sale] = await tx.select().from(sales).where(and(eq(sales.tenantId, ctx.tenantId), eq(sales.id, d.saleId))).for("update");
  if (!sale) throw new NotFoundError("Sale not found.");
  if (sale.status !== "completed") throw new ConflictError("Voided sales cannot be returned.");
  if (d.refundMode === "credit" && !sale.customerId) throw new ValidationError("Walk-in returns must be refunded, not credited to an account.");
  if (d.refundMode === "cash") {
    if (!d.refundMethodId) throw new ValidationError(undefined, { refundMethodId: ["Choose how the refund is paid."] });
    const [m] = await tx.select({ id: paymentMethods.id }).from(paymentMethods).where(and(eq(paymentMethods.tenantId, ctx.tenantId), eq(paymentMethods.id, d.refundMethodId)));
    if (!m) throw new ValidationError(undefined, { refundMethodId: ["Payment method not found."] });
  }
  const items = await tx.select().from(saleItems).where(eq(saleItems.saleId, sale.id));
  const byId = new Map(items.map((i) => [i.id, i]));
  const returnId = crypto.randomUUID();
  const number = await nextNumber(tx, ctx.tenantId, "sale_return");
  let total = BigInt(0);
  let costTotal = BigInt(0);
  const rows: (typeof saleReturnItems.$inferInsert)[] = [];
  for (const ri of d.items) {
    const item = byId.get(ri.saleItemId);
    if (!item) throw new NotFoundError("Sale item not found.");
    if (ri.qty > item.qty - item.returnedQty) throw new ConflictError(`Only ${item.qty - item.returnedQty} of ${item.sku} can still be returned.`);
    const lineValue = divRound(toMinor(item.lineTotal) * BigInt(ri.qty), BigInt(item.qty));
    total += lineValue;
    costTotal += divRound(toMinor4(item.unitCost) * BigInt(ri.qty), BigInt(100));
    await applyMovement(tx, ctx, {
      warehouseId: sale.warehouseId,
      productId: item.productId,
      qty: ri.qty,
      type: "customer_return",
      unitCost: item.unitCost,
      referenceType: "sale_return",
      referenceId: returnId,
      notes: `${number} for ${sale.number}`,
    });
    if (!ri.restock) {
      await applyMovement(tx, ctx, {
        warehouseId: sale.warehouseId,
        productId: item.productId,
        qty: -ri.qty,
        type: "damage",
        referenceType: "sale_return",
        referenceId: returnId,
        notes: `Returned item not resaleable (${number})`,
        allowNegative: true,
      });
    }
    await tx.update(saleItems).set({ returnedQty: item.returnedQty + ri.qty }).where(eq(saleItems.id, item.id));
    rows.push({
      tenantId: ctx.tenantId,
      returnId,
      saleItemId: item.id,
      productId: item.productId,
      qty: ri.qty,
      unitPrice: fromMinor(divRound(lineValue, BigInt(ri.qty))),
      unitCost: item.unitCost,
      lineTotal: fromMinor(lineValue),
      restock: ri.restock,
    });
  }
  const refundAmount = d.refundMode === "cash" ? total : BigInt(0);
  const creditedAmount = d.refundMode === "credit" ? total : BigInt(0);
  await tx.insert(saleReturns).values({
    id: returnId,
    tenantId: ctx.tenantId,
    number,
    saleId: sale.id,
    warehouseId: sale.warehouseId,
    reason: d.reason,
    total: fromMinor(total),
    costTotal: fromMinor(costTotal),
    refundAmount: fromMinor(refundAmount),
    refundMethodId: d.refundMode === "cash" ? d.refundMethodId : null,
    creditedAmount: fromMinor(creditedAmount),
    createdBy: ctx.userId,
  });
  await tx.insert(saleReturnItems).values(rows);
  if (sale.customerId) {
    await postCustomerEntry(tx, { tenantId: ctx.tenantId, customerId: sale.customerId, entryType: "sale_return", credit: fromMinor(total), referenceType: "sale_return", referenceId: returnId, memo: `Return ${number} (${sale.number})`, createdBy: ctx.userId });
    if (refundAmount > BigInt(0)) {
      await postCustomerEntry(tx, { tenantId: ctx.tenantId, customerId: sale.customerId, entryType: "refund", debit: fromMinor(refundAmount), referenceType: "sale_return", referenceId: returnId, memo: `Refund ${number}`, createdBy: ctx.userId });
    }
  }
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "sale.returned", entityType: "sale_return", entityId: returnId, summary: `${number} for ${sale.number}: ${fromMinor(total)}` });
  return { id: returnId, number, total: fromMinor(total) };
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export async function listSales(
  tx: Executor,
  ctx: ServiceContext,
  opts: { q?: string; status?: string; customerId?: string; from?: Date; to?: Date; conflicts?: boolean; page?: number; pageSize?: number },
) {
  const pageSize = opts.pageSize ?? 50;
  const page = Math.max(1, opts.page ?? 1);
  const conds: (SQL | undefined)[] = [eq(sales.tenantId, ctx.tenantId)];
  if (opts.status === "completed" || opts.status === "voided") conds.push(eq(sales.status, opts.status));
  if (opts.customerId) conds.push(eq(sales.customerId, opts.customerId));
  if (opts.from) conds.push(gte(sales.createdAt, opts.from));
  if (opts.to) conds.push(lt(sales.createdAt, opts.to));
  if (opts.conflicts) conds.push(eq(sales.stockConflict, true));
  if (ctx.allowedBranchIds) conds.push(inArray(sales.branchId, ctx.allowedBranchIds.length ? ctx.allowedBranchIds : ["00000000-0000-0000-0000-000000000000"]));
  if (opts.q?.trim()) conds.push(or(ilike(sales.number, `%${opts.q.trim()}%`), ilike(customers.name, `%${opts.q.trim()}%`)));
  const rows = await tx
    .select({
      id: sales.id,
      number: sales.number,
      createdAt: sales.createdAt,
      status: sales.status,
      total: sales.total,
      paidTotal: sales.paidTotal,
      costTotal: sales.costTotal,
      origin: sales.origin,
      stockConflict: sales.stockConflict,
      customerName: customers.name,
      userName: users.fullName,
      itemCount: sql<number>`(select coalesce(sum(qty),0)::int from sale_items i where i.sale_id = ${sales.id})`,
    })
    .from(sales)
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .leftJoin(users, eq(users.id, sales.createdBy))
    .where(and(...conds))
    .orderBy(desc(sales.createdAt))
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);
  const canSeeCost = can(ctx, "products.view_cost");
  return { rows: rows.slice(0, pageSize).map((r) => ({ ...r, costTotal: canSeeCost ? r.costTotal : null })), hasMore: rows.length > pageSize, page };
}

export async function getSaleDetail(tx: Executor, ctx: ServiceContext, id: string) {
  const [row] = await tx
    .select({ sale: sales, customerName: customers.name, customerPhone: customers.phone, userName: users.fullName, warehouseName: warehouses.name })
    .from(sales)
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .leftJoin(users, eq(users.id, sales.createdBy))
    .innerJoin(warehouses, eq(warehouses.id, sales.warehouseId))
    .where(and(eq(sales.tenantId, ctx.tenantId), eq(sales.id, id)));
  if (!row) throw new NotFoundError("Sale not found.");
  if (ctx.allowedBranchIds && !ctx.allowedBranchIds.includes(row.sale.branchId)) throw new ForbiddenError();
  const items = await tx.select().from(saleItems).where(eq(saleItems.saleId, id));
  const payments = await tx
    .select({ id: salePayments.id, amount: salePayments.amount, reference: salePayments.reference, methodName: paymentMethods.name })
    .from(salePayments)
    .innerJoin(paymentMethods, eq(paymentMethods.id, salePayments.methodId))
    .where(eq(salePayments.saleId, id));
  const returns = await tx.select().from(saleReturns).where(eq(saleReturns.saleId, id)).orderBy(desc(saleReturns.createdAt));
  const canSeeCost = can(ctx, "products.view_cost");
  return {
    ...row,
    sale: canSeeCost ? row.sale : { ...row.sale, costTotal: "0" },
    items: items.map((i) => ({ ...i, unitCost: canSeeCost ? i.unitCost : "0" })),
    payments,
    returns,
    canSeeCost,
  };
}

/** Products for the POS: active products with current stock in the selected warehouse. */
export async function posCatalog(tx: Executor, ctx: ServiceContext, warehouseId: string) {
  await getWarehouse(tx, ctx, warehouseId);
  return tx
    .select({
      id: products.id,
      sku: products.sku,
      name: products.name,
      barcode: products.barcode,
      oemNumber: products.oemNumber,
      retailPrice: products.retailPrice,
      wholesalePrice: products.wholesalePrice,
      taxRateBps: products.taxRateBps,
      unit: products.unit,
      onHand: sql<number>`coalesce((select qty_on_hand from inventory_balances b where b.product_id = ${products.id} and b.warehouse_id = ${warehouseId}), 0)`,
    })
    .from(products)
    .where(and(eq(products.tenantId, ctx.tenantId), eq(products.isActive, true)))
    .orderBy(products.name)
    .limit(5000);
}
