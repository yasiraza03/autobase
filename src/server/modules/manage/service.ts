import "server-only";
import { and, eq, getTableColumns, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Executor, Tx } from "@/db/client";
import * as db from "@/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { MANAGE_RESOURCES, type ManageResource } from "@/lib/manage-resources";
import { normalizePartNumber } from "@/lib/text";
import { msg } from "@/i18n/msg";
import { assertCan, can, type ServiceContext } from "@/server/authz";
import { assignableRoles, type Role } from "@/server/permissions";
import { createProduct, updateProduct } from "../products/service";
import { createCustomer, createSupplier, recordCustomerPayment, recordSupplierPayment, updateCustomer, updateSupplier } from "../parties/service";
import { expenseSchema, recordExpense } from "../expenses/service";
import { addIdentifier, createGeneration, createManufacturer, createModel, createPart, createVariant, generationSchema, identifierSchema, manufacturerSchema, modelSchema, partSchema, variantSchema } from "../catalog/service";
import { addEvidence, createFitment, disputeFitment, fitmentSchema, reviewFitment } from "../catalog/fitment";
import { adjustStock, cancelTransfer, createStockCount, createTransfer, getWarehouse, postStockCount, receiveTransfer } from "../inventory/service";
import { cancelOrder, createPurchaseOrder, createPurchaseReturn, placeOrder, receiveGoods } from "../purchasing/service";
import { createReturn, voidSale } from "../sales/service";
import { changeMemberRole, inviteMember, setMemberStatus } from "../tenants/service";
import { assertOwned, insertRow, listRecords, logChange, parse, rawRecord, reasonSchema, resourceFor, scopeFor, TABLES, updateRow, validateInput, validateReferences, type RecordRow } from "./common";
import { relationOptions } from "./references";
import { buildDetails } from "./details";
import { editPayment, editPurchase, receiveRestock, replaceAdjustment, reverseAdjustment, reverseRestock, saveCount, setInventory } from "./operations";

export { resourceFor, safeData } from "./common";

async function enrich(tx: Executor, ctx: ServiceContext, resource: ManageResource, row: RecordRow): Promise<RecordRow> {
  if (resource.key === "products") row.taxPercent = Number(row.taxRateBps) / 100;
  if (resource.key === "vehicles") {
    const [category] = await tx.select().from(db.vehicleCategories).where(eq(db.vehicleCategories.id, String(row.categoryId)));
    row.categoryCode = category?.code;
  }
  if (resource.key === "stock-adjustments") {
    const [reverse] = await tx.select({ id: db.stockMovements.id }).from(db.stockMovements).where(and(eq(db.stockMovements.tenantId, ctx.tenantId), eq(db.stockMovements.reversalOfId, row.id))).limit(1);
    row.reversed = !!reverse;
    row.type = row.movementType;
    row.direction = Number(row.qty) < 0 ? "out" : "in";
    row.qty = Math.abs(Number(row.qty));
  }
  if (resource.key === "restock") {
    const [reverse] = await tx.select({ id: db.stockMovements.id }).from(db.stockMovements).where(sql`${db.stockMovements.tenantId} = ${ctx.tenantId} and ${db.stockMovements.reversalOfId} in (select id from stock_movements where tenant_id = ${ctx.tenantId} and reference_type = 'goods_receipt' and reference_id = ${row.id})`).limit(1);
    row.reversed = !!reverse;
  }
  if (resource.key === "team") {
    const [user] = await tx.select({ fullName: db.users.fullName, email: db.users.email }).from(db.users).where(eq(db.users.id, String(row.userId)));
    Object.assign(row, user);
  }
  if (resource.key === "audit" && row.actorUserId) {
    const [actor] = await tx.select({ name: db.users.fullName }).from(db.users).where(eq(db.users.id, String(row.actorUserId)));
    row.actorName = actor?.name;
  }
  return row;
}

export function recordControls(ctx: ServiceContext, resource: ManageResource, row: RecordRow) {
  const own = row.tenantId === ctx.tenantId;
  let edit = own && can(ctx, resource.write);
  let remove = own && can(ctx, resource.remove ?? resource.write);
  if (resource.readOnly) edit = remove = false;
  if (row.mergedIntoId || row.reversed) edit = remove = false;
  if (resource.key === "purchases") { edit &&= row.status === "draft" || row.status === "ordered"; remove &&= row.status === "draft" || row.status === "ordered"; }
  if (resource.key === "counts") { edit &&= row.status === "open"; remove &&= row.status === "open"; }
  if (resource.key === "transfers") { edit &&= row.status === "in_transit"; remove &&= row.status === "in_transit"; }
  if (resource.key === "sales") { edit &&= row.status === "completed"; remove &&= row.status === "completed"; }
  if (resource.key === "fitments") remove &&= row.status !== "rejected";
  if (resource.key === "team") edit = remove = edit && row.userId !== ctx.userId && assignableRoles(ctx.role).includes(row.role as Role);
  return { edit, remove, shared: !own };
}

export async function getRecord(tx: Executor, ctx: ServiceContext, key: string, id: string, detailed = true): Promise<RecordRow & { controls: ReturnType<typeof recordControls> }> {
  const resource = resourceFor(key);
  assertCan(ctx, resource.read);
  const row = await enrich(tx, ctx, resource, await rawRecord(tx, ctx, resource, id));
  if (key === "purchases") {
    const lines = await tx.select({ id: db.purchaseOrderItems.id, productId: db.purchaseOrderItems.productId, qty: db.purchaseOrderItems.qtyOrdered, qtyReceived: db.purchaseOrderItems.qtyReceived, unitCost: db.purchaseOrderItems.unitCost, name: db.products.name, sku: db.products.sku }).from(db.purchaseOrderItems).innerJoin(db.products, eq(db.products.id, db.purchaseOrderItems.productId)).where(eq(db.purchaseOrderItems.purchaseOrderId, id));
    row.items = lines;
  }
  if (key === "restock") row.items = await tx.select({ productId: db.goodsReceiptItems.productId, qty: db.goodsReceiptItems.qty, unitCost: db.goodsReceiptItems.unitCost, name: db.products.name, sku: db.products.sku }).from(db.goodsReceiptItems).innerJoin(db.products, eq(db.products.id, db.goodsReceiptItems.productId)).where(eq(db.goodsReceiptItems.goodsReceiptId, id));
  if (key === "transfers") row.items = await tx.select({ productId: db.stockTransferItems.productId, qty: db.stockTransferItems.qty, name: db.products.name, sku: db.products.sku }).from(db.stockTransferItems).innerJoin(db.products, eq(db.products.id, db.stockTransferItems.productId)).where(eq(db.stockTransferItems.transferId, id));
  if (key === "counts") row.items = await tx.select({ id: db.stockCountItems.id, productId: db.stockCountItems.productId, expectedQty: db.stockCountItems.expectedQty, countedQty: db.stockCountItems.countedQty, name: db.products.name, sku: db.products.sku }).from(db.stockCountItems).innerJoin(db.products, eq(db.products.id, db.stockCountItems.productId)).where(eq(db.stockCountItems.countId, id));
  if (key === "sales") row.items = await tx.select().from(db.saleItems).where(eq(db.saleItems.saleId, id));
  return { ...row, ...(detailed ? { details: await buildDetails(tx, ctx, resource, row) } : {}), controls: recordControls(ctx, resource, row) };
}

export async function listManaged(tx: Executor, ctx: ServiceContext, key: string, options: unknown = {}) {
  const resource = resourceFor(key);
  const result = await listRecords(tx, ctx, resource, options);
  const labels = ["products", "vehicles", "vehicle-generations", "vehicle-variants"].includes(key)
    ? new Map((await relationOptions(tx, ctx, key, result.rows.map((r) => r.id))).map((r) => [r.id, r.label])) : new Map<string, string>();
  const rows: RecordRow[] = [];
  for (const row of result.rows) {
    const data = await enrich(tx, ctx, resource, row);
    rows.push({ ...data, label: labels.get(row.id) ?? String(data[resource.display] ?? row.id), controls: recordControls(ctx, resource, data) });
  }
  return { ...result, rows };
}

export { relationOptions } from "./references";

async function uniqueName(tx: Executor, ctx: ServiceContext, resource: ManageResource, data: Record<string, unknown>, except?: string) {
  const c = getTableColumns(TABLES[resource.key]);
  if (!c.name || !data.name) return;
  const conditions = [scopeFor(ctx, resource), sql`lower(${c.name}) = ${String(data.name).toLowerCase()}`];
  if (except) conditions.push(ne(c.id, except));
  if (resource.key === "vehicles") conditions.push(eq(c.manufacturerId, data.manufacturerId));
  if (resource.key === "categories") conditions.push(data.parentId ? eq(c.parentId, data.parentId) : isNull(c.parentId));
  const [duplicate] = await tx.select({ id: c.id }).from(TABLES[resource.key]).where(and(...conditions)).limit(1);
  if (duplicate) throw new ConflictError(msg("A record with this name already exists. Open it from the list."));
}

async function categoryParent(tx: Executor, ctx: ServiceContext, data: Record<string, unknown>, id?: string) {
  let parentId = data.parentId ? String(data.parentId) : null;
  const seen = new Set<string>(id ? [id] : []);
  while (parentId) {
    if (seen.has(parentId)) throw new ValidationError(msg("A category cannot contain itself."));
    seen.add(parentId);
    const parent = await rawRecord(tx, ctx, resourceFor("categories"), parentId);
    parentId = parent.parentId ? String(parent.parentId) : null;
  }
}

export async function createManaged(tx: Tx, ctx: ServiceContext, key: string, input: unknown): Promise<RecordRow> {
  const resource = resourceFor(key);
  assertCan(ctx, resource.write);
  if (key === "sale-returns" || key === "purchase-returns") {
    const body = parse(z.record(z.string(), z.unknown()), input);
    if (key === "sale-returns") await rawRecord(tx, ctx, resourceFor("sales"), String(body.saleId));
    const result = key === "sale-returns" ? await createReturn(tx, ctx, input) : await createPurchaseReturn(tx, ctx, input);
    return rawRecord(tx, ctx, resource, result.id);
  }
  if (resource.readOnly) throw new ConflictError(msg("This history is kept permanently. Open the original record to make a correction."));
  const body = parse(z.record(z.string(), z.unknown()), input);
  if (key === "team") throw new ValidationError(msg("Use Invite staff to add a person to the shop."));
  if (key === "sales") throw new ValidationError(msg("Use Sell to create a bill."));
  const d = validateInput(resource, body, true);
  await validateReferences(tx, ctx, resource, d);
  let row: Record<string, unknown>;
  switch (key) {
    case "products": row = await createProduct(tx, ctx, { ...body, ...d, costPrice: d.costPrice ?? "0" }); break;
    case "customers": row = await createCustomer(tx, ctx, d); break;
    case "suppliers": row = await createSupplier(tx, ctx, d); break;
    case "expenses": row = await recordExpense(tx, ctx, d); break;
    case "parts": row = await createPart(tx, ctx, d); break;
    case "manufacturers": row = await createManufacturer(tx, ctx, d); break;
    case "vehicles": row = await createModel(tx, ctx, d); break;
    case "vehicle-generations": row = await createGeneration(tx, ctx, d); break;
    case "vehicle-variants": row = await createVariant(tx, ctx, d); break;
    case "part-identifiers": row = await addIdentifier(tx, ctx, d); break;
    case "fitments": row = await createFitment(tx, ctx, d); break;
    case "purchases": row = await createPurchaseOrder(tx, ctx, d); break;
    case "restock": return receiveRestock(tx, ctx, d);
    case "inventory": return setInventory(tx, ctx, null, d);
    case "stock-adjustments": { const result = await adjustStock(tx, ctx, d); return rawRecord(tx, ctx, resource, result.movementId); }
    case "transfers": row = await createTransfer(tx, ctx, d); break;
    case "counts": row = await createStockCount(tx, ctx, String(d.warehouseId), String(d.notes ?? "")); break;
    case "customer-payments": row = await recordCustomerPayment(tx, ctx, { ...d, partyId: d.customerId }); break;
    case "supplier-payments": row = await recordSupplierPayment(tx, ctx, { ...d, partyId: d.supplierId }); break;
    case "customer-vehicles": {
      const { customerVehicleSchema } = await import("../parties/service");
      row = await insertRow(tx, ctx, resource, { ...parse(customerVehicleSchema, d), customerId: d.customerId });
      break;
    }
    default:
      if (key === "categories") await categoryParent(tx, ctx, d);
      await uniqueName(tx, ctx, resource, d);
      return insertRow(tx, ctx, resource, d);
  }
  return row as RecordRow;
}

export async function updateManaged(tx: Tx, ctx: ServiceContext, key: string, id: string, input: unknown): Promise<RecordRow> {
  const resource = resourceFor(key);
  assertCan(ctx, resource.write);
  if (resource.readOnly) throw new ConflictError(msg("This history is kept permanently. Open the original record to make a correction."));
  const current = await rawRecord(tx, ctx, resource, id, true);
  assertOwned(ctx, current);
  const body = parse(z.record(z.string(), z.unknown()), input);
  const original = await getRecord(tx, ctx, key, id, false);
  if (key === "team" && !assignableRoles(ctx.role).includes(current.role as Role)) throw new ForbiddenError(msg("Only an owner can manage another owner or admin."));
  if (!recordControls(ctx, resource, original).edit) throw new ConflictError(msg("This record is closed or already reversed. Open its history to make a correction."));
  for (const f of resource.fields.filter((f) => f.createOnly)) {
    if (f.key in body && JSON.stringify(body[f.key]) !== JSON.stringify(original[f.key])) throw new ConflictError(msg("These details are already recorded. Undo the original operation before changing them."));
  }
  if (key === "products" && !can(ctx, "products.view_cost") && "costPrice" in body) throw new ForbiddenError();
  const merged = { ...original, ...body };
  const d = validateInput(resource, merged, false);
  await validateReferences(tx, ctx, resource, d, current);
  if (key === "products") return await updateProduct(tx, ctx, id, { ...merged, ...d }) as RecordRow;
  if (key === "customers" || key === "suppliers") {
    if (key === "customers") await updateCustomer(tx, ctx, id, d); else await updateSupplier(tx, ctx, id, d);
    return updateRow(tx, ctx, resource, current, { isActive: d.isActive ?? current.isActive });
  }
  if (key === "purchases") return editPurchase(tx, ctx, current, d);
  if (key === "restock") return updateRow(tx, ctx, resource, current, parse(z.object({ supplierInvoiceNo: z.string().max(60).optional(), notes: z.string().max(500).optional() }), d));
  if (key === "inventory") return setInventory(tx, ctx, current, d);
  if (key === "stock-adjustments") return replaceAdjustment(tx, ctx, current, d);
  if (key === "customer-payments" || key === "supplier-payments") return editPayment(tx, ctx, key, current, d);
  if (key === "counts") return saveCount(tx, ctx, current, d, body.counted);
  if (key === "transfers" || key === "sales") return updateRow(tx, ctx, resource, current, parse(z.object({ notes: z.string().max(500).optional() }), d));
  if (key === "team") {
    if (d.role !== current.role) await changeMemberRole(tx, ctx, id, d.role as Role);
    if (d.status !== current.status) await setMemberStatus(tx, ctx, id, d.status as "active" | "disabled");
    return rawRecord(tx, ctx, resource, id);
  }
  if (key === "expenses") {
    const values = parse(expenseSchema, d);
    return updateRow(tx, ctx, resource, current, values);
  }
  if (key === "parts") {
    const values = parse(partSchema, d);
    return updateRow(tx, ctx, resource, current, { name: values.name, categoryId: values.categoryId, description: values.description, isSafetyCritical: values.isSafetyCritical, isActive: d.isActive ?? current.isActive });
  }
  if (key === "manufacturers") { await uniqueName(tx, ctx, resource, d, id); return updateRow(tx, ctx, resource, current, parse(manufacturerSchema, d)); }
  if (key === "vehicles") {
    const values = parse(modelSchema, d);
    await uniqueName(tx, ctx, resource, d, id);
    const [category] = await tx.select().from(db.vehicleCategories).where(eq(db.vehicleCategories.code, values.categoryCode));
    if (!category) throw new ValidationError(msg("Choose a vehicle type."));
    return updateRow(tx, ctx, resource, current, { name: values.name, manufacturerId: values.manufacturerId, categoryId: category.id });
  }
  if (key === "vehicle-generations") return updateRow(tx, ctx, resource, current, parse(generationSchema, d));
  if (key === "vehicle-variants") return updateRow(tx, ctx, resource, current, parse(variantSchema, d));
  if (key === "part-identifiers") {
    const values = parse(identifierSchema, d);
    const normalizedNumber = normalizePartNumber(values.number);
    const [duplicate] = await tx.select({ id: db.partIdentifiers.id }).from(db.partIdentifiers).where(and(ne(db.partIdentifiers.id, id), eq(db.partIdentifiers.normalizedNumber, normalizedNumber), values.brandId ? eq(db.partIdentifiers.brandId, values.brandId) : isNull(db.partIdentifiers.brandId))).limit(1);
    if (duplicate) throw new ConflictError(msg("This part number is already recorded."));
    const [fitment] = await tx.select({ id: db.partFitments.id }).from(db.partFitments).where(eq(db.partFitments.identifierId, id)).limit(1);
    if (fitment && (values.partId !== current.partId || values.brandId !== current.brandId || normalizedNumber !== current.normalizedNumber)) throw new ConflictError(msg("This part number is used by a fitting. Review that fitting before changing the number."));
    return updateRow(tx, ctx, resource, current, { partId: values.partId, kind: values.kind, number: values.number, brandId: values.brandId, notes: values.notes, normalizedNumber });
  }
  if (key === "fitments") {
    const values = parse(fitmentSchema, d);
    const [dispute] = await tx.select({ id: db.fitmentDisputes.id }).from(db.fitmentDisputes).where(and(eq(db.fitmentDisputes.fitmentId, id), eq(db.fitmentDisputes.status, "open"))).limit(1);
    if (dispute) throw new ConflictError(msg("Resolve the open fitting problem before editing this record."));
    if (values.identifierId) {
      const identifier = await rawRecord(tx, ctx, resourceFor("part-identifiers"), values.identifierId);
      if (identifier.partId !== values.partId) throw new ValidationError(msg("That part number does not belong to this part."));
    }
    const { evidence: _evidence, ...fields } = values;
    void _evidence;
    const updated = await updateRow(tx, ctx, resource, current, { ...fields, status: "unverified", reviewedBy: null, reviewedAt: null });
    await tx.insert(db.fitmentReviews).values({ tenantId: ctx.tenantId, fitmentId: id, action: "edited", fromStatus: current.status as typeof db.partFitments.$inferSelect.status, toStatus: "unverified", actorId: ctx.userId, note: String(d.notes ?? "Fitting details changed") });
    return updated;
  }
  if (key === "customer-vehicles") {
    const { customerVehicleSchema } = await import("../parties/service");
    return updateRow(tx, ctx, resource, current, { ...parse(customerVehicleSchema, d), customerId: d.customerId });
  }
  if (key === "categories") await categoryParent(tx, ctx, d, id);
  await uniqueName(tx, ctx, resource, d, id);
  if (key === "warehouses" && d.isDefault === true) {
    if (d.isActive === false) throw new ConflictError(msg("The default stock location must stay active."));
    await tx.update(db.warehouses).set({ isDefault: false }).where(and(eq(db.warehouses.tenantId, ctx.tenantId), ne(db.warehouses.id, id)));
  }
  if (["branches", "warehouses", "payment-methods"].includes(key) && d.isActive === false && current.isActive !== false) await assertCanArchive(tx, ctx, key, current);
  return updateRow(tx, ctx, resource, current, d);
}

async function assertCanArchive(tx: Executor, ctx: ServiceContext, key: string, row: RecordRow) {
  if (key === "warehouses") {
    if (row.isDefault) throw new ConflictError(msg("Choose another default stock location before archiving this one."));
    const [stock] = await tx.select({ id: db.inventoryBalances.productId }).from(db.inventoryBalances).where(and(eq(db.inventoryBalances.tenantId, ctx.tenantId), eq(db.inventoryBalances.warehouseId, row.id), sql`(${db.inventoryBalances.qtyOnHand} <> 0 or ${db.inventoryBalances.qtyReserved} <> 0)`)).limit(1);
    if (stock) throw new ConflictError(msg("Move or correct the remaining stock before archiving this location."));
  }
  if (key === "branches") {
    const [warehouse] = await tx.select({ id: db.warehouses.id }).from(db.warehouses).where(and(eq(db.warehouses.tenantId, ctx.tenantId), eq(db.warehouses.branchId, row.id), eq(db.warehouses.isActive, true))).limit(1);
    if (warehouse) throw new ConflictError(msg("Archive this branch's stock locations first."));
  }
  if (key === "payment-methods") {
    const others = await tx.select({ id: db.paymentMethods.id }).from(db.paymentMethods).where(and(eq(db.paymentMethods.tenantId, ctx.tenantId), ne(db.paymentMethods.id, row.id), eq(db.paymentMethods.isActive, true)));
    if (!others.length) throw new ConflictError(msg("Keep at least one active way to pay."));
  }
}

async function protectReferenced(tx: Executor, ctx: ServiceContext, resource: ManageResource, row: RecordRow) {
  if (resource.key === "part-identifiers") {
    const [equivalence] = await tx.select({ id: db.partEquivalences.id }).from(db.partEquivalences).where(sql`${db.partEquivalences.identifierAId} = ${row.id} or ${db.partEquivalences.identifierBId} = ${row.id}`).limit(1);
    if (equivalence) throw new ConflictError(msg("This record is still in use. Update the linked records first."));
  }
  const references: [keyof typeof TABLES, string][] = resource.key === "manufacturers" ? [["vehicles", "manufacturerId"]]
    : resource.key === "vehicles" ? [] : resource.key === "vehicle-generations" ? []
    : resource.key === "categories" ? [["products", "categoryId"], ["parts", "categoryId"], ["categories", "parentId"]]
    : resource.key === "brands" ? [["products", "brandId"], ["part-identifiers", "brandId"], ["fitments", "brandId"]]
    : resource.key === "part-identifiers" ? [["fitments", "identifierId"]] : [];
  for (const [key, field] of references) {
    const related = resourceFor(key);
    const c = getTableColumns(TABLES[key]);
    const [record] = await tx.select({ id: c.id }).from(TABLES[key]).where(and(scopeFor(ctx, related), eq(c[field], row.id))).limit(1);
    if (record) throw new ConflictError(msg("This record is still in use. Update the linked records first."));
  }
  if (["vehicles", "vehicle-generations", "vehicle-variants"].includes(resource.key)) {
    const variants = resource.key === "vehicle-variants" ? [row.id] : (await tx.select({ id: db.vehicleVariants.id }).from(db.vehicleVariants).innerJoin(db.vehicleGenerations, eq(db.vehicleGenerations.id, db.vehicleVariants.generationId)).where(resource.key === "vehicles" ? eq(db.vehicleGenerations.modelId, row.id) : eq(db.vehicleVariants.generationId, row.id))).map((v) => v.id);
    if (variants.length) {
      const [fitment] = await tx.select({ id: db.partFitments.id }).from(db.partFitments).where(inArray(db.partFitments.variantId, variants)).limit(1);
      const [vehicle] = await tx.select({ id: db.customerVehicles.id }).from(db.customerVehicles).where(inArray(db.customerVehicles.variantId, variants)).limit(1);
      if (fitment || vehicle) throw new ConflictError(msg("This vehicle is used by fittings or customer records. Update those links first."));
    }
  }
}

export async function removeManaged(tx: Tx, ctx: ServiceContext, key: string, id: string, reason?: string): Promise<Record<string, unknown>> {
  const resource = resourceFor(key);
  assertCan(ctx, resource.remove ?? resource.write);
  if (resource.readOnly) throw new ConflictError(msg("This history is kept permanently. Open the original record to make a correction."));
  const current = await rawRecord(tx, ctx, resource, id, true);
  assertOwned(ctx, current);
  if (resource.removal === "archive") {
    await assertCanArchive(tx, ctx, key, current);
    return updateRow(tx, ctx, resource, current, { isActive: false });
  }
  if (key === "team") { await setMemberStatus(tx, ctx, id, "disabled"); return { id, status: "disabled" }; }
  if (key === "purchases") { await cancelOrder(tx, ctx, id); return { id, status: "cancelled" }; }
  if (key === "transfers") { await getWarehouse(tx, ctx, String(current.fromWarehouseId)); await cancelTransfer(tx, ctx, id); return { id, status: "cancelled" }; }
  if (key === "sales") { await voidSale(tx, ctx, id, parse(reasonSchema, reason)); return { id, status: "voided" }; }
  if (key === "inventory") return setInventory(tx, ctx, current, { qtyOnHand: 0 }, parse(reasonSchema, reason));
  if (key === "stock-adjustments") return { id, ...(await reverseAdjustment(tx, ctx, current, parse(reasonSchema, reason))), reversed: true };
  if (key === "restock") return reverseRestock(tx, ctx, current, parse(reasonSchema, reason));
  if (key === "customer-payments" || key === "supplier-payments") return editPayment(tx, ctx, key, current, { reason: parse(reasonSchema, reason) }, true);
  if (key === "fitments") {
    await reviewFitment(tx, ctx, id, "rejected", parse(reasonSchema, reason));
    return { id, status: "rejected" };
  }
  if (key === "counts") {
    if (current.status !== "open") throw new ConflictError(msg("Posted counts keep their history. Start a new count to correct the stock."));
    await getWarehouse(tx, ctx, String(current.warehouseId));
  }
  await protectReferenced(tx, ctx, resource, current);
  const c = getTableColumns(TABLES[key]);
  await tx.delete(TABLES[key]).where(and(scopeFor(ctx, resource), eq(c.id, id)));
  await logChange(tx, ctx, resource, "deleted", current);
  return { id, deleted: true };
}

export async function operateManaged(tx: Tx, ctx: ServiceContext, key: string, id: string, operation: string, input: unknown = {}) {
  const resource = resourceFor(key);
  if (resource.readOnly) throw new ConflictError(msg("This history is kept permanently. Open the original record to make a correction."));
  const body = parse(z.record(z.string(), z.unknown()), input);
  const row = await rawRecord(tx, ctx, resource, id, true);
  assertOwned(ctx, row);
  if (operation === "restore" && resource.removal === "archive") return updateManaged(tx, ctx, key, id, { isActive: true });
  if (key === "purchases" && operation === "place") { await getWarehouse(tx, ctx, String(row.warehouseId)); await placeOrder(tx, ctx, id); return { id, status: "ordered" }; }
  if (key === "purchases" && operation === "receive") return receiveGoods(tx, ctx, { ...body, purchaseOrderId: id });
  if (key === "transfers" && operation === "receive") { await receiveTransfer(tx, ctx, id); return { id, status: "received" }; }
  if (key === "counts" && operation === "post") { await getWarehouse(tx, ctx, String(row.warehouseId)); return { id, ...(await postStockCount(tx, ctx, id)) }; }
  if (key === "fitments" && operation === "evidence") { await addEvidence(tx, ctx, id, body); return { id }; }
  if (key === "fitments" && operation === "dispute") { return disputeFitment(tx, ctx, id, body); }
  if (key === "fitments" && operation === "review") {
    const d = parse(z.object({ decision: z.enum(["reviewed", "verified", "rejected", "reopened"]), note: reasonSchema }), body);
    await reviewFitment(tx, ctx, id, d.decision, d.note); return { id };
  }
  if (key === "team" && operation === "enable") { await setMemberStatus(tx, ctx, id, "active"); return { id }; }
  throw new NotFoundError();
}

export async function inviteManaged(tx: Tx, ctx: ServiceContext & { inviterName: string }, input: unknown) {
  return inviteMember(tx, { ...ctx, tenant: ctx.tenant, tenantName: ctx.tenant.name }, input);
}

/** Public resource descriptions for authenticated API clients. */
export function availableResources(ctx: ServiceContext) {
  return MANAGE_RESOURCES.filter((r) => can(ctx, r.read)).map((r) => ({ key: r.key, label: r.label, read: true, create: (!r.readOnly || ["sale-returns", "purchase-returns"].includes(r.key)) && can(ctx, r.write), update: !r.readOnly && can(ctx, r.write), delete: !r.readOnly && can(ctx, r.remove ?? r.write), deletion: r.readOnly ? null : r.removal ?? "delete" }));
}
