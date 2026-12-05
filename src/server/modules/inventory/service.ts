import "server-only";
import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { rowsOf, type Executor, type Tx } from "@/db/client";
import {
  inventoryBalances,
  products,
  stockCountItems,
  stockCounts,
  stockMovements,
  stockTransferItems,
  stockTransfers,
  warehouses,
  users,
} from "@/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, zodFieldErrors } from "@/lib/errors";
import { audit } from "@/server/audit";
import { assertCan, type ServiceContext } from "@/server/authz";
import { msg } from "@/i18n/msg";
import { nextNumber } from "@/server/numbering";

export type MovementType = (typeof stockMovements.$inferInsert)["movementType"];

export type MovementInput = {
  warehouseId: string;
  productId: string;
  qty: number;
  type: MovementType;
  /** Cost per unit for inbound movements that bring new cost into stock. */
  unitCost?: string;
  referenceType?: string;
  referenceId?: string;
  reversalOfId?: string;
  notes?: string;
  /** Permit the balance to go below zero (offline oversell policy). */
  allowNegative?: boolean;
};

export type MovementResult = { movementId: string; unitCost: string; balanceAfter: number };

/** Types whose explicit unit cost is blended into the weighted average. */
const COST_BEARING: ReadonlySet<MovementType> = new Set(["opening_stock", "purchase_receipt", "transfer_in", "customer_return", "sale_void"]);

/* ------------------------------------------------------------------ */
/* Access helpers                                                      */
/* ------------------------------------------------------------------ */

export async function getWarehouse(tx: Executor, ctx: ServiceContext, warehouseId: string) {
  const [wh] = await tx
    .select()
    .from(warehouses)
    .where(and(eq(warehouses.tenantId, ctx.tenantId), eq(warehouses.id, warehouseId)))
    .limit(1);
  if (!wh) throw new NotFoundError(msg("Warehouse not found."));
  if (ctx.allowedBranchIds && !ctx.allowedBranchIds.includes(wh.branchId)) {
    throw new ForbiddenError(msg("You do not have access to this warehouse's branch."));
  }
  if (!wh.isActive) throw new ConflictError(msg("Warehouse \"{name}\" is inactive.")).with({ name: wh.name });
  return wh;
}

export async function listAccessibleWarehouses(tx: Executor, ctx: ServiceContext) {
  const rows = await tx
    .select()
    .from(warehouses)
    .where(and(eq(warehouses.tenantId, ctx.tenantId), eq(warehouses.isActive, true)))
    .orderBy(desc(warehouses.isDefault), asc(warehouses.name));
  return ctx.allowedBranchIds ? rows.filter((w) => ctx.allowedBranchIds!.includes(w.branchId)) : rows;
}

/**
 * Load products by id within the tenant. Foreign keys are checked by Postgres
 * outside RLS, so every service must validate referenced ids this way.
 */
export async function loadProducts(tx: Executor, ctx: ServiceContext, ids: string[]) {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map<string, typeof products.$inferSelect>();
  const rows = await tx
    .select()
    .from(products)
    .where(and(eq(products.tenantId, ctx.tenantId), inArray(products.id, unique)));
  if (rows.length !== unique.length) throw new NotFoundError(msg("One or more products were not found."));
  return new Map(rows.map((r) => [r.id, r]));
}

/* ------------------------------------------------------------------ */
/* Ledger core                                                         */
/* ------------------------------------------------------------------ */

/**
 * Apply one stock movement: lock the balance row, enforce the negative-stock
 * policy, update weighted average cost (in SQL NUMERIC), append the ledger row.
 * Must run inside a tenant transaction.
 */
export async function applyMovement(tx: Tx, ctx: ServiceContext, input: MovementInput): Promise<MovementResult> {
  if (!Number.isInteger(input.qty) || input.qty === 0) throw new ValidationError(msg("Quantity must be a non-zero whole number."));
  await tx
    .insert(inventoryBalances)
    .values({ tenantId: ctx.tenantId, warehouseId: input.warehouseId, productId: input.productId })
    .onConflictDoNothing();

  const locked = rowsOf<{ qty_on_hand: number; avg_cost: string }>(
    await tx.execute(sql`
      select qty_on_hand, avg_cost from inventory_balances
      where warehouse_id = ${input.warehouseId} and product_id = ${input.productId} and tenant_id = ${ctx.tenantId}
      for update`),
  )[0];
  if (!locked) throw new NotFoundError(msg("Inventory balance not found."));
  const onHand = Number(locked.qty_on_hand);

  if (input.qty < 0 && onHand + input.qty < 0) {
    const allow = input.allowNegative ?? ctx.tenant.allowNegativeStock;
    if (!allow) {
      const [p] = await tx.select({ sku: products.sku, name: products.name }).from(products).where(eq(products.id, input.productId));
      throw new ConflictError(msg("Not enough stock for {sku} ({name}): {available} available, {needed} needed.")).with({ sku: p?.sku ?? "—", name: p?.name ?? "", available: Math.max(onHand, 0), needed: -input.qty });
    }
  }

  const blendCost = input.qty > 0 && input.unitCost !== undefined && COST_BEARING.has(input.type);
  if (blendCost && !/^\d+(\.\d{1,4})?$/.test(input.unitCost!)) throw new ValidationError(msg("Invalid unit cost."));
  const cost = blendCost ? input.unitCost! : null;

  const updated = rowsOf<{ qty_on_hand: number; avg_cost: string; prev_avg: string }>(
    await tx.execute(sql`
      update inventory_balances b set
        qty_on_hand = b.qty_on_hand + ${input.qty},
        avg_cost = case
          when ${cost}::numeric is null then b.avg_cost
          when b.qty_on_hand <= 0 then ${cost}::numeric
          else round((b.qty_on_hand * b.avg_cost + ${input.qty} * ${cost}::numeric) / (b.qty_on_hand + ${input.qty}), 4)
        end,
        last_movement_at = now(),
        updated_at = now()
      from (select avg_cost as prev_avg from inventory_balances
            where warehouse_id = ${input.warehouseId} and product_id = ${input.productId}) prev
      where b.warehouse_id = ${input.warehouseId} and b.product_id = ${input.productId}
      returning b.qty_on_hand, b.avg_cost, prev.prev_avg`),
  )[0];

  // Outbound and non-cost movements are valued at the cost in stock before the movement.
  const movementCost = cost ?? String(updated.prev_avg);
  const [m] = await tx
    .insert(stockMovements)
    .values({
      tenantId: ctx.tenantId,
      warehouseId: input.warehouseId,
      productId: input.productId,
      movementType: input.type,
      qty: input.qty,
      unitCost: movementCost,
      balanceAfter: Number(updated.qty_on_hand),
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      reversalOfId: input.reversalOfId,
      notes: input.notes,
      createdBy: ctx.userId,
    })
    .returning({ id: stockMovements.id });
  return { movementId: m.id, unitCost: movementCost, balanceAfter: Number(updated.qty_on_hand) };
}

/* ------------------------------------------------------------------ */
/* Manual adjustments                                                  */
/* ------------------------------------------------------------------ */

export const adjustmentSchema = z
  .object({
    warehouseId: z.string().uuid(msg("Choose a warehouse.")),
    productId: z.string().uuid(msg("Choose a product.")),
    type: z.enum(["opening_stock", "adjustment", "damage"]),
    direction: z.enum(["in", "out"]).default("in"),
    qty: z.coerce.number().int(msg("Whole numbers only.")).positive(msg("Enter a quantity greater than zero.")).max(1_000_000),
    unitCost: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,4})?$/, msg("Enter a valid cost."))
      .optional()
      .or(z.literal("").transform(() => undefined)),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((d) => d.type !== "opening_stock" || d.unitCost !== undefined, { path: ["unitCost"], message: msg("Opening stock needs a unit cost.") })
  .refine((d) => d.notes || d.type === "opening_stock", { path: ["notes"], message: msg("Give a reason for this adjustment.") });

export async function adjustStock(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "inventory.adjust");
  const parsed = adjustmentSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError(undefined, zodFieldErrors(parsed.error.issues));
  const d = parsed.data;
  await getWarehouse(tx, ctx, d.warehouseId);
  const product = (await loadProducts(tx, ctx, [d.productId])).get(d.productId)!;
  const sign = d.type === "damage" ? -1 : d.type === "opening_stock" ? 1 : d.direction === "out" ? -1 : 1;
  const result = await applyMovement(tx, ctx, {
    warehouseId: d.warehouseId,
    productId: d.productId,
    qty: sign * d.qty,
    type: d.type,
    unitCost: d.unitCost,
    notes: d.notes,
    referenceType: "manual",
    allowNegative: false,
  });
  await audit(tx, {
    tenantId: ctx.tenantId,
    actorUserId: ctx.userId,
    action: "inventory.adjusted",
    entityType: "product",
    entityId: d.productId,
    summary: `${d.type} ${sign * d.qty} × ${product.sku}`,
    data: { warehouseId: d.warehouseId, qty: sign * d.qty, type: d.type, notes: d.notes },
  });
  return result;
}

/* ------------------------------------------------------------------ */
/* Transfers                                                           */
/* ------------------------------------------------------------------ */

export const transferSchema = z.object({
  fromWarehouseId: z.string().uuid(),
  toWarehouseId: z.string().uuid(),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(z.object({ productId: z.string().uuid(), qty: z.coerce.number().int().positive() }))
    .min(1, msg("Add at least one product.")),
});

export async function createTransfer(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "inventory.transfer");
  const parsed = transferSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError(undefined, zodFieldErrors(parsed.error.issues));
  const d = parsed.data;
  if (d.fromWarehouseId === d.toWarehouseId) throw new ValidationError(msg("Source and destination must differ."), { toWarehouseId: [msg("Choose a different warehouse.")] });
  await getWarehouse(tx, ctx, d.fromWarehouseId);
  await getWarehouse(tx, ctx, d.toWarehouseId);
  await loadProducts(tx, ctx, d.items.map((i) => i.productId));
  const merged = new Map<string, number>();
  for (const i of d.items) merged.set(i.productId, (merged.get(i.productId) ?? 0) + i.qty);

  const number = await nextNumber(tx, ctx.tenantId, "transfer");
  const [transfer] = await tx
    .insert(stockTransfers)
    .values({ tenantId: ctx.tenantId, number, fromWarehouseId: d.fromWarehouseId, toWarehouseId: d.toWarehouseId, notes: d.notes, createdBy: ctx.userId })
    .returning();
  for (const [productId, qty] of merged) {
    const out = await applyMovement(tx, ctx, {
      warehouseId: d.fromWarehouseId,
      productId,
      qty: -qty,
      type: "transfer_out",
      referenceType: "transfer",
      referenceId: transfer.id,
      allowNegative: false,
    });
    await tx.insert(stockTransferItems).values({ tenantId: ctx.tenantId, transferId: transfer.id, productId, qty, unitCost: out.unitCost });
  }
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "inventory.transfer_dispatched", entityType: "stock_transfer", entityId: transfer.id, summary: number });
  return transfer;
}

async function loadTransfer(tx: Executor, ctx: ServiceContext, id: string, lock = false) {
  const query = tx.select().from(stockTransfers).where(and(eq(stockTransfers.tenantId, ctx.tenantId), eq(stockTransfers.id, id)));
  const [t] = lock ? await query.for("update") : await query;
  if (!t) throw new NotFoundError(msg("Transfer not found."));
  await getWarehouse(tx, ctx, t.fromWarehouseId);
  await getWarehouse(tx, ctx, t.toWarehouseId);
  const items = await tx.select().from(stockTransferItems).where(eq(stockTransferItems.transferId, id));
  return { ...t, items };
}

export async function receiveTransfer(tx: Tx, ctx: ServiceContext, id: string) {
  assertCan(ctx, "inventory.transfer");
  const t = await loadTransfer(tx, ctx, id, true);
  if (t.status !== "in_transit") throw new ConflictError(t.status === "received" ? msg("Transfer {number} is already received.") : msg("Transfer {number} is already cancelled.")).with({ number: t.number });
  await getWarehouse(tx, ctx, t.toWarehouseId);
  for (const item of t.items) {
    await applyMovement(tx, ctx, {
      warehouseId: t.toWarehouseId,
      productId: item.productId,
      qty: item.qty,
      type: "transfer_in",
      unitCost: item.unitCost,
      referenceType: "transfer",
      referenceId: t.id,
    });
  }
  await tx.update(stockTransfers).set({ status: "received", receivedAt: new Date(), receivedBy: ctx.userId }).where(eq(stockTransfers.id, t.id));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "inventory.transfer_received", entityType: "stock_transfer", entityId: t.id, summary: t.number });
}

export async function cancelTransfer(tx: Tx, ctx: ServiceContext, id: string) {
  assertCan(ctx, "inventory.transfer");
  const t = await loadTransfer(tx, ctx, id, true);
  if (t.status !== "in_transit") throw new ConflictError(msg("Only in-transit transfers can be cancelled."));
  for (const item of t.items) {
    await applyMovement(tx, ctx, {
      warehouseId: t.fromWarehouseId,
      productId: item.productId,
      qty: item.qty,
      type: "transfer_in",
      unitCost: item.unitCost,
      referenceType: "transfer_cancel",
      referenceId: t.id,
      notes: `Cancelled transfer ${t.number}`,
    });
  }
  await tx.update(stockTransfers).set({ status: "cancelled" }).where(eq(stockTransfers.id, t.id));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "inventory.transfer_cancelled", entityType: "stock_transfer", entityId: t.id, summary: t.number });
}

export async function listTransfers(tx: Executor, ctx: ServiceContext) {
  const rows = await tx
    .select({
      id: stockTransfers.id,
      number: stockTransfers.number,
      status: stockTransfers.status,
      fromWarehouseId: stockTransfers.fromWarehouseId,
      toWarehouseId: stockTransfers.toWarehouseId,
      createdAt: stockTransfers.createdAt,
      receivedAt: stockTransfers.receivedAt,
      itemCount: sql<number>`(select count(*)::int from stock_transfer_items i where i.transfer_id = ${stockTransfers.id})`,
      unitCount: sql<number>`(select coalesce(sum(qty),0)::int from stock_transfer_items i where i.transfer_id = ${stockTransfers.id})`,
    })
    .from(stockTransfers)
    .where(and(eq(stockTransfers.tenantId, ctx.tenantId), ctx.allowedBranchIds ? sql`${stockTransfers.fromWarehouseId} in (select id from warehouses where tenant_id = ${ctx.tenantId} and branch_id = any(${ctx.allowedBranchIds}::uuid[])) and ${stockTransfers.toWarehouseId} in (select id from warehouses where tenant_id = ${ctx.tenantId} and branch_id = any(${ctx.allowedBranchIds}::uuid[]))` : undefined))
    .orderBy(desc(stockTransfers.createdAt))
    .limit(200);
  return rows;
}

export async function getTransferDetail(tx: Executor, ctx: ServiceContext, id: string) {
  const t = await loadTransfer(tx, ctx, id);
  const prods = await loadProducts(tx, ctx, t.items.map((i) => i.productId));
  return { ...t, items: t.items.map((i) => ({ ...i, product: prods.get(i.productId)! })) };
}

/* ------------------------------------------------------------------ */
/* Stock counts                                                        */
/* ------------------------------------------------------------------ */

export async function createStockCount(tx: Tx, ctx: ServiceContext, warehouseId: string, notes?: string) {
  assertCan(ctx, "inventory.count");
  await getWarehouse(tx, ctx, warehouseId);
  const number = await nextNumber(tx, ctx.tenantId, "stock_count");
  const [count] = await tx.insert(stockCounts).values({ tenantId: ctx.tenantId, number, warehouseId, notes, createdBy: ctx.userId }).returning();
  // Snapshot every active product (with or without a balance row) at this warehouse.
  await tx.execute(sql`
    insert into stock_count_items (tenant_id, count_id, product_id, expected_qty)
    select ${ctx.tenantId}, ${count.id}, p.id, coalesce(b.qty_on_hand, 0)
    from products p
    left join inventory_balances b on b.product_id = p.id and b.warehouse_id = ${warehouseId}
    where p.tenant_id = ${ctx.tenantId} and p.is_active`);
  return count;
}

export async function recordCountedQuantities(tx: Tx, ctx: ServiceContext, countId: string, counted: Record<string, number | null>) {
  assertCan(ctx, "inventory.count");
  const [count] = await tx.select().from(stockCounts).where(and(eq(stockCounts.tenantId, ctx.tenantId), eq(stockCounts.id, countId))).for("update");
  if (!count) throw new NotFoundError(msg("Stock count not found."));
  await getWarehouse(tx, ctx, count.warehouseId);
  if (count.status !== "open") throw new ConflictError(msg("This count has already been posted."));
  for (const [itemId, qty] of Object.entries(counted)) {
    if (qty !== null && (!Number.isInteger(qty) || qty < 0)) throw new ValidationError(msg("Counted quantities must be whole numbers ≥ 0."));
    await tx
      .update(stockCountItems)
      .set({ countedQty: qty })
      .where(and(eq(stockCountItems.id, itemId), eq(stockCountItems.countId, countId), eq(stockCountItems.tenantId, ctx.tenantId)));
  }
}

/** Post a count: create count_correction movements for differences against current on-hand. */
export async function postStockCount(tx: Tx, ctx: ServiceContext, countId: string) {
  assertCan(ctx, "inventory.count");
  const [count] = await tx.select().from(stockCounts).where(and(eq(stockCounts.tenantId, ctx.tenantId), eq(stockCounts.id, countId))).for("update");
  if (!count) throw new NotFoundError(msg("Stock count not found."));
  await getWarehouse(tx, ctx, count.warehouseId);
  if (count.status !== "open") throw new ConflictError(msg("This count has already been posted."));
  const items = await tx.select().from(stockCountItems).where(eq(stockCountItems.countId, countId));
  let corrections = 0;
  for (const item of items) {
    if (item.countedQty === null) continue;
    const [bal] = await tx
      .select({ qty: inventoryBalances.qtyOnHand })
      .from(inventoryBalances)
      .where(and(eq(inventoryBalances.warehouseId, count.warehouseId), eq(inventoryBalances.productId, item.productId))).for("update");
    const current = bal?.qty ?? 0;
    const delta = item.countedQty - current;
    if (delta === 0) continue;
    await applyMovement(tx, ctx, {
      warehouseId: count.warehouseId,
      productId: item.productId,
      qty: delta,
      type: "count_correction",
      referenceType: "stock_count",
      referenceId: count.id,
      allowNegative: true,
      notes: `Count ${count.number}: system ${current}, counted ${item.countedQty}`,
    });
    corrections++;
  }
  await tx.update(stockCounts).set({ status: "posted", postedAt: new Date(), postedBy: ctx.userId }).where(eq(stockCounts.id, count.id));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "inventory.count_posted", entityType: "stock_count", entityId: count.id, summary: `${count.number}: ${corrections} corrections` });
  return { corrections };
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export type StockFilter = "all" | "low" | "out" | "negative";

export async function stockOverview(
  tx: Executor,
  ctx: ServiceContext,
  opts: { q?: string; warehouseId?: string; filter?: StockFilter; page?: number; pageSize?: number },
) {
  const pageSize = opts.pageSize ?? 50;
  const page = Math.max(1, opts.page ?? 1);
  const whCond = opts.warehouseId ? sql`and b.warehouse_id = ${opts.warehouseId}` : sql``;
  const q = opts.q?.trim();
  const search = q
    ? sql`and (p.name ilike ${"%" + q + "%"} or p.sku ilike ${"%" + q + "%"} or p.barcode = ${q} or p.normalized_oem = ${q.toUpperCase().replace(/[\s\-./_]+/g, "")})`
    : sql``;
  const having =
    opts.filter === "low"
      ? sql`where s.on_hand > 0 and s.on_hand <= s.min_stock`
      : opts.filter === "out"
        ? sql`where s.on_hand <= 0`
        : opts.filter === "negative"
          ? sql`where s.on_hand < 0`
          : sql``;
  const base = sql`
    with s as (
      select p.id, p.sku, p.name, p.unit, p.min_stock, p.max_stock, p.retail_price, p.is_active,
        coalesce(sum(b.qty_on_hand), 0)::int as on_hand,
        coalesce(sum(b.qty_reserved), 0)::int as reserved,
        coalesce(sum(greatest(b.qty_on_hand, 0) * b.avg_cost), 0)::numeric(14,2) as value,
        max(b.last_movement_at) as last_movement_at
      from products p
      left join inventory_balances b on b.product_id = p.id ${whCond}
      where p.tenant_id = ${ctx.tenantId} and p.is_active ${search}
      group by p.id
    )`;
  const rows = rowsOf<{
    id: string;
    sku: string;
    name: string;
    unit: string;
    min_stock: number;
    max_stock: number | null;
    retail_price: string;
    on_hand: number;
    reserved: number;
    value: string;
    last_movement_at: string | null;
  }>(await tx.execute(sql`${base} select * from s ${having} order by s.name limit ${pageSize} offset ${(page - 1) * pageSize}`));
  const [{ total }] = rowsOf<{ total: number }>(await tx.execute(sql`${base} select count(*)::int as total from s ${having}`));
  return { rows, total: Number(total), page, pageSize };
}

export async function productStockByWarehouse(tx: Executor, ctx: ServiceContext, productId: string) {
  return tx
    .select({
      warehouseId: warehouses.id,
      warehouseName: warehouses.name,
      qtyOnHand: sql<number>`coalesce(${inventoryBalances.qtyOnHand}, 0)`,
      qtyReserved: sql<number>`coalesce(${inventoryBalances.qtyReserved}, 0)`,
      avgCost: sql<string>`coalesce(${inventoryBalances.avgCost}, 0)`,
    })
    .from(warehouses)
    .leftJoin(inventoryBalances, and(eq(inventoryBalances.warehouseId, warehouses.id), eq(inventoryBalances.productId, productId)))
    .where(and(eq(warehouses.tenantId, ctx.tenantId), eq(warehouses.isActive, true)))
    .orderBy(asc(warehouses.name));
}

export async function listMovements(
  tx: Executor,
  ctx: ServiceContext,
  opts: { productId?: string; warehouseId?: string; type?: string; q?: string; page?: number; pageSize?: number },
) {
  const pageSize = opts.pageSize ?? 50;
  const page = Math.max(1, opts.page ?? 1);
  const conds: (SQL | undefined)[] = [eq(stockMovements.tenantId, ctx.tenantId)];
  if (ctx.allowedBranchIds) conds.push(ctx.allowedBranchIds.length ? inArray(warehouses.branchId, ctx.allowedBranchIds) : sql`false`);
  if (opts.productId) conds.push(eq(stockMovements.productId, opts.productId));
  if (opts.warehouseId) conds.push(eq(stockMovements.warehouseId, opts.warehouseId));
  if (opts.type) conds.push(sql`${stockMovements.movementType} = ${opts.type}`);
  if (opts.q) conds.push(or(ilike(products.sku, `%${opts.q}%`), ilike(products.name, `%${opts.q}%`)));
  const rows = await tx
    .select({
      id: stockMovements.id,
      createdAt: stockMovements.createdAt,
      type: stockMovements.movementType,
      qty: stockMovements.qty,
      unitCost: stockMovements.unitCost,
      balanceAfter: stockMovements.balanceAfter,
      referenceType: stockMovements.referenceType,
      referenceId: stockMovements.referenceId,
      notes: stockMovements.notes,
      productId: products.id,
      sku: products.sku,
      productName: products.name,
      warehouseName: warehouses.name,
      userName: users.fullName,
    })
    .from(stockMovements)
    .innerJoin(products, eq(products.id, stockMovements.productId))
    .innerJoin(warehouses, eq(warehouses.id, stockMovements.warehouseId))
    .leftJoin(users, eq(users.id, stockMovements.createdBy))
    .where(and(...conds))
    .orderBy(desc(stockMovements.createdAt))
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);
  return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize, page };
}

export async function getStockCount(tx: Executor, ctx: ServiceContext, id: string) {
  const [count] = await tx.select().from(stockCounts).where(and(eq(stockCounts.tenantId, ctx.tenantId), eq(stockCounts.id, id)));
  if (!count) throw new NotFoundError(msg("Stock count not found."));
  const items = await tx
    .select({ id: stockCountItems.id, productId: stockCountItems.productId, expectedQty: stockCountItems.expectedQty, countedQty: stockCountItems.countedQty, sku: products.sku, name: products.name })
    .from(stockCountItems)
    .innerJoin(products, eq(products.id, stockCountItems.productId))
    .where(eq(stockCountItems.countId, id))
    .orderBy(asc(products.name));
  return { ...count, items };
}

export async function listStockCounts(tx: Executor, ctx: ServiceContext) {
  return tx
    .select({ id: stockCounts.id, number: stockCounts.number, status: stockCounts.status, warehouseName: warehouses.name, createdAt: stockCounts.createdAt, postedAt: stockCounts.postedAt })
    .from(stockCounts)
    .innerJoin(warehouses, eq(warehouses.id, stockCounts.warehouseId))
    .where(eq(stockCounts.tenantId, ctx.tenantId))
    .orderBy(desc(stockCounts.createdAt))
    .limit(100);
}
