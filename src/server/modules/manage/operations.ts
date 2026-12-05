import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/db/client";
import * as db from "@/db/schema";
import type { ServiceContext } from "@/server/authz";
import { assertCan } from "@/server/authz";
import { ConflictError, ValidationError } from "@/lib/errors";
import { fromMinor, sumMinor, toMinor } from "@/lib/money";
import { msg } from "@/i18n/msg";
import { applyMovement, adjustStock, getWarehouse, loadProducts, recordCountedQuantities } from "../inventory/service";
import { createPurchaseOrder, purchaseOrderSchema, receiveGoods } from "../purchasing/service";
import { paymentSchema } from "../parties/service";
import { postCustomerEntry, postSupplierEntry } from "../finance/ledger";
import { logChange, parse, rawRecord, reasonSchema, resourceFor, updateRow, type RecordRow } from "./common";

export async function editPurchase(tx: Tx, ctx: ServiceContext, current: RecordRow, input: Record<string, unknown>) {
  if (current.status !== "draft" && current.status !== "ordered") throw new ConflictError(msg("Only orders with no deliveries can be edited. Use a return to correct received stock."));
  const d = parse(purchaseOrderSchema, input);
  await getWarehouse(tx, ctx, d.warehouseId);
  const [supplier] = await tx.select().from(db.suppliers).where(and(eq(db.suppliers.tenantId, ctx.tenantId), eq(db.suppliers.id, d.supplierId), eq(db.suppliers.isActive, true)));
  if (!supplier) throw new ValidationError(undefined, { supplierId: [msg("Choose an active supplier.")] });
  await loadProducts(tx, ctx, d.items.map((i) => i.productId));
  const received = await tx.select({ id: db.goodsReceipts.id }).from(db.goodsReceipts).where(eq(db.goodsReceipts.purchaseOrderId, current.id)).limit(1);
  if (received.length) throw new ConflictError(msg("This order has delivery history. Create a new order for further changes."));
  await tx.delete(db.purchaseOrderItems).where(and(eq(db.purchaseOrderItems.tenantId, ctx.tenantId), eq(db.purchaseOrderItems.purchaseOrderId, current.id)));
  await tx.insert(db.purchaseOrderItems).values(d.items.map((i) => ({ tenantId: ctx.tenantId, purchaseOrderId: current.id, productId: i.productId, qtyOrdered: i.qty, unitCost: i.unitCost })));
  return updateRow(tx, ctx, resourceFor("purchases"), current, { supplierId: d.supplierId, warehouseId: d.warehouseId, expectedAt: d.expectedAt ?? null, notes: d.notes, status: d.status, orderedTotal: fromMinor(sumMinor(d.items.map((i) => toMinor(i.unitCost) * BigInt(i.qty)))), orderedAt: d.status === "ordered" ? new Date() : null });
}

export async function receiveRestock(tx: Tx, ctx: ServiceContext, input: Record<string, unknown>) {
  assertCan(ctx, "purchases.receive");
  const order = await createPurchaseOrder(tx, ctx, { ...input, status: "ordered" });
  const lines = await tx.select().from(db.purchaseOrderItems).where(eq(db.purchaseOrderItems.purchaseOrderId, order.id));
  const receipt = await receiveGoods(tx, ctx, { purchaseOrderId: order.id, supplierInvoiceNo: input.supplierInvoiceNo ?? "", freight: input.freight ?? "0", discount: input.discount ?? "0", notes: input.notes ?? "", items: lines.map((i) => ({ purchaseOrderItemId: i.id, qty: i.qtyOrdered, unitCost: i.unitCost })) });
  return rawRecord(tx, ctx, resourceFor("restock"), receipt.id);
}

/** Undo a mistaken delivery with stock reversals and a supplier credit, never by erasing history. */
export async function reverseRestock(tx: Tx, ctx: ServiceContext, receipt: RecordRow, reason: string) {
  await getWarehouse(tx, ctx, String(receipt.warehouseId));
  const movements = await tx.select().from(db.stockMovements).where(and(eq(db.stockMovements.tenantId, ctx.tenantId), eq(db.stockMovements.referenceType, "goods_receipt"), eq(db.stockMovements.referenceId, receipt.id)));
  if (!movements.length) throw new ConflictError(msg("There is no stock delivery to undo."));
  const reversed = await tx.select({ id: db.stockMovements.id }).from(db.stockMovements).where(inArray(db.stockMovements.reversalOfId, movements.map((m) => m.id))).limit(1);
  if (reversed.length) throw new ConflictError(msg("This delivery has already been undone."));
  const returnId = crypto.randomUUID();
  const { nextNumber } = await import("@/server/numbering");
  const number = await nextNumber(tx, ctx.tenantId, "purchase_return");
  for (const movement of movements) {
    await applyMovement(tx, ctx, { warehouseId: movement.warehouseId, productId: movement.productId, qty: -movement.qty, type: "supplier_return", reversalOfId: movement.id, referenceType: "purchase_return", referenceId: returnId, notes: reason, allowNegative: false });
  }
  await tx.insert(db.purchaseReturns).values({ id: returnId, tenantId: ctx.tenantId, number, supplierId: String(receipt.supplierId), warehouseId: String(receipt.warehouseId), reason, total: String(receipt.payableTotal), createdBy: ctx.userId });
  const lines = await tx.select().from(db.goodsReceiptItems).where(eq(db.goodsReceiptItems.goodsReceiptId, receipt.id));
  await tx.insert(db.purchaseReturnItems).values(lines.map((i) => ({ tenantId: ctx.tenantId, purchaseReturnId: returnId, productId: i.productId, qty: i.qty, unitCost: i.unitCost })));
  await postSupplierEntry(tx, { tenantId: ctx.tenantId, supplierId: String(receipt.supplierId), entryType: "purchase_return", debit: String(receipt.payableTotal), referenceType: "purchase_return", referenceId: returnId, memo: `Undo delivery ${receipt.number}: ${reason}`, createdBy: ctx.userId });
  await logChange(tx, ctx, resourceFor("restock"), "reversed", { ...receipt, returnId, reason });
  return { ...receipt, reversed: true, returnId };
}

export async function setInventory(tx: Tx, ctx: ServiceContext, current: RecordRow | null, input: Record<string, unknown>, reason?: string) {
  const warehouseId = String(current?.warehouseId ?? input.warehouseId);
  const productId = String(current?.productId ?? input.productId);
  await getWarehouse(tx, ctx, warehouseId);
  await loadProducts(tx, ctx, [productId]);
  const counted = parse(z.coerce.number().int().min(0).max(1_000_000), input.qtyOnHand);
  const note = parse(reasonSchema, reason ?? input.notes);
  await tx.insert(db.inventoryBalances).values({ tenantId: ctx.tenantId, warehouseId, productId }).onConflictDoNothing();
  const [balance] = await tx.select().from(db.inventoryBalances).where(and(eq(db.inventoryBalances.tenantId, ctx.tenantId), eq(db.inventoryBalances.warehouseId, warehouseId), eq(db.inventoryBalances.productId, productId))).for("update");
  const delta = counted - balance.qtyOnHand;
  if (!current && balance.qtyOnHand !== 0) throw new ConflictError(msg("This item already has stock here. Edit its counted quantity instead."));
  if (counted < balance.qtyReserved) throw new ConflictError(msg("Some of this stock is reserved. Finish or cancel the related work first."));
  if (delta) {
    const unitCost = !current ? parse(z.string().regex(/^\d{1,12}(\.\d{1,4})?$/), input.unitCost ?? "0") : undefined;
    await applyMovement(tx, ctx, { warehouseId, productId, qty: delta, type: !current ? "opening_stock" : "count_correction", unitCost, referenceType: !current ? "manual" : "inventory_count", notes: note, allowNegative: false });
  }
  const row = await rawRecord(tx, ctx, resourceFor("inventory"), `${warehouseId}:${productId}`);
  await logChange(tx, ctx, resourceFor("inventory"), current ? "counted" : "created", row, current ?? undefined);
  return row;
}

export async function reverseAdjustment(tx: Tx, ctx: ServiceContext, movement: RecordRow, reason: string) {
  if (movement.referenceType !== "manual" || movement.reversalOfId) throw new ConflictError(msg("Use the original bill, delivery or transfer to undo this stock change."));
  const existing = await tx.select({ id: db.stockMovements.id }).from(db.stockMovements).where(and(eq(db.stockMovements.tenantId, ctx.tenantId), eq(db.stockMovements.reversalOfId, movement.id))).limit(1);
  if (existing.length) throw new ConflictError(msg("This stock correction has already been undone."));
  await getWarehouse(tx, ctx, String(movement.warehouseId));
  const result = await applyMovement(tx, ctx, { warehouseId: String(movement.warehouseId), productId: String(movement.productId), qty: -Number(movement.qty), type: "count_correction", referenceType: "manual_reversal", reversalOfId: movement.id, notes: reason, allowNegative: false });
  await logChange(tx, ctx, resourceFor("stock-adjustments"), "reversed", { ...movement, reversalId: result.movementId, reason });
  return result;
}

export async function replaceAdjustment(tx: Tx, ctx: ServiceContext, current: RecordRow, input: Record<string, unknown>) {
  const reason = parse(reasonSchema, input.notes);
  await reverseAdjustment(tx, ctx, current, reason);
  const result = await adjustStock(tx, ctx, input);
  return { ...(await rawRecord(tx, ctx, resourceFor("stock-adjustments"), result.movementId)), replacesId: current.id };
}

export async function editPayment(tx: Tx, ctx: ServiceContext, key: "customer-payments" | "supplier-payments", current: RecordRow, input: Record<string, unknown>, remove = false) {
  const customer = key === "customer-payments";
  const partyId = String(current[customer ? "customerId" : "supplierId"]);
  const d = remove ? null : parse(paymentSchema, { ...input, partyId });
  const reason = remove ? parse(reasonSchema, input.reason) : undefined;
  if (d && d.methodId !== current.methodId) {
    const [method] = await tx.select({ id: db.paymentMethods.id }).from(db.paymentMethods).where(and(eq(db.paymentMethods.tenantId, ctx.tenantId), eq(db.paymentMethods.id, d.methodId), eq(db.paymentMethods.isActive, true)));
    if (!method) throw new ValidationError(undefined, { methodId: [msg("Choose an active payment method.")] });
  }
  const difference = (d ? toMinor(d.amount) : BigInt(0)) - toMinor(String(current.amount));
  const debit = difference < BigInt(0) ? fromMinor(-difference) : "0";
  const credit = difference > BigInt(0) ? fromMinor(difference) : "0";
  if (difference !== BigInt(0)) {
    const entry = { tenantId: ctx.tenantId, entryType: "adjustment" as const, referenceType: "payment_correction", referenceId: current.id, memo: `${remove ? "Cancelled" : "Corrected"} payment ${current.number}${reason ? `: ${reason}` : ""}`, createdBy: ctx.userId };
    if (customer) await postCustomerEntry(tx, { ...entry, customerId: partyId, debit, credit });
    else await postSupplierEntry(tx, { ...entry, supplierId: partyId, debit: credit, credit: debit });
  }
  const resource = resourceFor(key);
  if (remove) {
    const table = customer ? db.customerPayments : db.supplierPayments;
    await tx.delete(table).where(and(eq(table.tenantId, ctx.tenantId), eq(table.id, current.id)));
    await logChange(tx, ctx, resource, "cancelled", { ...current, reason });
    return { ...current, cancelled: true, reason };
  }
  return updateRow(tx, ctx, resource, current, { amount: d!.amount, methodId: d!.methodId, reference: d!.reference, notes: d!.notes });
}

export async function saveCount(tx: Tx, ctx: ServiceContext, current: RecordRow, input: Record<string, unknown>, counted?: unknown) {
  if (current.status !== "open") throw new ConflictError(msg("Posted counts keep their history. Start a new count to correct the stock."));
  await getWarehouse(tx, ctx, String(current.warehouseId));
  if (counted !== undefined) {
    const quantities = parse(z.record(z.string().uuid(), z.number().int().min(0).max(1_000_000).nullable()).refine((v) => Object.keys(v).length <= 5000), counted);
    const ids = Object.keys(quantities);
    if (ids.length) {
      const rows = await tx.select({ id: db.stockCountItems.id }).from(db.stockCountItems).where(and(eq(db.stockCountItems.tenantId, ctx.tenantId), eq(db.stockCountItems.countId, current.id), inArray(db.stockCountItems.id, ids)));
      if (rows.length !== ids.length) throw new ValidationError(msg("One of these count lines belongs to another count."));
    }
    await recordCountedQuantities(tx, ctx, current.id, quantities);
  }
  return updateRow(tx, ctx, resourceFor("counts"), current, { notes: input.notes ?? "" });
}
