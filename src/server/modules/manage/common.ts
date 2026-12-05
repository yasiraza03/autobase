import "server-only";
import { and, asc, eq, getTableColumns, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Executor, Tx } from "@/db/client";
import * as db from "@/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, zodFieldErrors } from "@/lib/errors";
import { manageResource, type ManageResource } from "@/lib/manage-resources";
import { assertCan, can, type ServiceContext } from "@/server/authz";
import { msg } from "@/i18n/msg";
import { audit } from "@/server/audit";

export type RecordRow = Record<string, unknown> & { id: string };
export const TABLES: Record<string, PgTable> = {
  products: db.products, parts: db.parts, categories: db.partCategories, brands: db.partBrands,
  manufacturers: db.vehicleManufacturers, vehicles: db.vehicleModels, "vehicle-generations": db.vehicleGenerations, "vehicle-variants": db.vehicleVariants,
  "part-aliases": db.partAliases, "vehicle-aliases": db.vehicleAliases, "part-identifiers": db.partIdentifiers,
  customers: db.customers, suppliers: db.suppliers, "customer-vehicles": db.customerVehicles, expenses: db.expenses,
  purchases: db.purchaseOrders, restock: db.goodsReceipts, inventory: db.inventoryBalances, "stock-adjustments": db.stockMovements,
  transfers: db.stockTransfers, counts: db.stockCounts, "customer-payments": db.customerPayments, "supplier-payments": db.supplierPayments,
  branches: db.branches, warehouses: db.warehouses, "payment-methods": db.paymentMethods, sales: db.sales, team: db.tenantUsers, fitments: db.partFitments,
  "stock-movements": db.stockMovements, "sale-returns": db.saleReturns, "purchase-returns": db.purchaseReturns,
  "customer-ledger": db.customerLedgerEntries, "supplier-ledger": db.supplierLedgerEntries,
  audit: db.auditLogs,
};
export const SHARED = new Set(["parts", "categories", "brands", "manufacturers", "vehicles", "vehicle-generations", "vehicle-variants", "part-aliases", "vehicle-aliases", "part-identifiers", "fitments"]);

export function resourceFor(key: string) {
  const resource = manageResource(key);
  if (!resource || !TABLES[key]) throw new NotFoundError();
  return resource;
}

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw new ValidationError(undefined, zodFieldErrors(result.error.issues));
  return result.data;
}
export const idSchema = z.string().uuid(msg("This record address is not valid. Please open it from the list."));
export const reasonSchema = z.string().trim().min(3, msg("Please write a reason.")).max(500);
export const listSchema = z.object({
  q: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  archived: z.enum(["active", "archived", "all"]).default("active"),
  status: z.string().max(30).optional(),
});

export function scopeFor(ctx: ServiceContext, resource: ManageResource): SQL {
  const c = getTableColumns(TABLES[resource.key]);
  const conditions: (SQL | undefined)[] = [SHARED.has(resource.key) ? or(eq(c.tenantId, ctx.tenantId), isNull(c.tenantId)) : eq(c.tenantId, ctx.tenantId)];
  if (resource.key === "stock-adjustments") conditions.push(eq(c.referenceType, "manual"));
  if (ctx.allowedBranchIds) {
    const ids = ctx.allowedBranchIds.length ? ctx.allowedBranchIds : ["00000000-0000-0000-0000-000000000000"];
    if (resource.key === "branches") conditions.push(inArray(c.id, ids));
    if (c.branchId) conditions.push(inArray(c.branchId, ids));
    for (const key of ["warehouseId", "fromWarehouseId", "toWarehouseId"]) {
      if (c[key]) conditions.push(sql`${c[key]} in (select id from warehouses where tenant_id = ${ctx.tenantId} and branch_id in ${ids})`);
    }
  }
  return and(...conditions)!;
}

export function recordIdWhere(resource: ManageResource, id: string) {
  const columns = getTableColumns(TABLES[resource.key]);
  if (resource.key === "inventory") {
    const parts = id.split(":");
    if (parts.length !== 2) throw new NotFoundError();
    const [warehouseId, productId] = parts.map((value) => parse(idSchema, value));
    return and(eq(columns.warehouseId, warehouseId), eq(columns.productId, productId))!;
  }
  return eq(columns.id, parse(idSchema, id));
}

function withId(resource: ManageResource, value: Record<string, unknown>): RecordRow {
  return { ...value, id: resource.key === "inventory" ? `${value.warehouseId}:${value.productId}` : String(value.id) };
}

export async function rawRecord(tx: Executor, ctx: ServiceContext, resource: ManageResource, id: string, lock = false): Promise<RecordRow> {
  const query = tx.select().from(TABLES[resource.key]).where(and(scopeFor(ctx, resource), recordIdWhere(resource, id)));
  if (lock && SHARED.has(resource.key)) {
    const [visible] = await query;
    if (!visible) throw new NotFoundError();
    assertOwned(ctx, withId(resource, visible));
  }
  if (lock && resource.key === "stock-adjustments") {
    const [movement] = await query;
    if (!movement) throw new NotFoundError();
    // History is append-only, so serialize corrections on its product instead.
    await tx.select({ id: db.products.id }).from(db.products).where(and(eq(db.products.tenantId, ctx.tenantId), eq(db.products.id, String(movement.productId)))).for("update");
    return rawRecord(tx, ctx, resource, id);
  }
  const [row] = lock ? await query.for("update") : await query;
  if (!row) throw new NotFoundError();
  return withId(resource, row);
}

export function assertOwned(ctx: ServiceContext, row: RecordRow) {
  if (row.tenantId !== ctx.tenantId) throw new ForbiddenError(msg("This is a shared catalog record. Add your own shop record to make changes."));
}

export async function validateReferences(tx: Executor, ctx: ServiceContext, resource: ManageResource, input: Record<string, unknown>, before?: RecordRow) {
  for (const field of resource.fields) {
    if (!field.relation || !input[field.key]) continue;
    if (before && before[field.key] === input[field.key]) continue;
    const related = resourceFor(field.relation);
    const id = parse(idSchema, input[field.key]);
    const row = await rawRecord(tx, ctx, related, id);
    if (row.isActive === false) throw new ConflictError(msg("A selected record is archived. Restore it or choose another."));
  }
}

export function validateInput(resource: ManageResource, input: unknown, creating: boolean): Record<string, unknown> {
  const body = parse(z.record(z.string(), z.unknown()), input);
  const shape: Record<string, z.ZodType> = {};
  for (const f of resource.fields) {
    if (f.type === "items" || (creating && f.editOnly) || (!creating && f.createOnly)) continue;
    let schema: z.ZodType;
    if (f.type === "checkbox") schema = z.boolean();
    else if (f.relation) schema = z.union([idSchema, z.literal("").transform(() => null), z.null()]);
    else if (f.choices) schema = z.enum(f.choices.map((o) => o.value) as [string, ...string[]]);
    else if (f.type === "number") schema = z.union([z.literal("").transform(() => null), z.null(), f.key === "taxPercent" ? z.coerce.number().min(0).max(100) : z.coerce.number().int().min(0).max(1_000_000)]);
    else if (f.type === "money") schema = z.union([z.literal(""), z.null(), z.string().trim().transform((v) => v.replace(/,/g, "")).pipe(z.string().regex(/^\d{1,12}(\.\d{1,4})?$/, msg("That amount doesn't look right.")))]);
    else if (f.type === "date") schema = z.union([z.literal(""), z.null(), z.iso.date()]);
    else schema = z.string().trim().max(f.type === "textarea" ? 2000 : 300);
    if (f.required) schema = schema.refine((v) => v !== "" && v !== null && v !== undefined, msg("Please fill in this detail."));
    if (f.initial !== undefined && creating) schema = schema.default(f.initial);
    else if (!f.required) schema = schema.optional();
    shape[f.key] = schema;
  }
  const clean = Object.fromEntries(Object.entries(body).map(([key, value]) => [key, value === null && !resource.fields.find((f) => f.key === key)?.relation && !["number", "money", "date"].includes(resource.fields.find((f) => f.key === key)?.type ?? "") ? "" : value]));
  return { ...parse(z.object(shape), clean), ...(body.items !== undefined ? { items: parse(z.array(z.record(z.string(), z.unknown())).max(200), body.items) } : {}) };
}

const COST_KEYS = new Set(["costPrice", "unitCost", "avgCost", "costTotal", "landedUnitCost", "grossProfit", "marginPct"]);
const SECRET_KEYS = new Set(["passwordHash", "tokenHash", "pendingInviteToken"]);
export function safeData(ctx: ServiceContext, value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((v) => safeData(ctx, v));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([key]) => !SECRET_KEYS.has(key) && !/password|token|secret/i.test(key) && (can(ctx, "products.view_cost") || !COST_KEYS.has(key))).map(([key, val]) => [key, safeData(ctx, val)]));
  return value;
}

export async function listRecords(tx: Executor, ctx: ServiceContext, resource: ManageResource, options: unknown = {}) {
  assertCan(ctx, resource.read);
  const opts = parse(listSchema, options);
  const table = TABLES[resource.key];
  const c = getTableColumns(table);
  const conditions: (SQL | undefined)[] = [scopeFor(ctx, resource)];
  if (opts.status && c.status) {
    const statuses: Record<string, string[]> = { purchases: ["draft", "ordered", "partially_received", "received", "cancelled"], sales: ["completed", "voided"], counts: ["open", "posted"], transfers: ["in_transit", "received", "cancelled"], team: ["active", "disabled"], fitments: ["unverified", "reviewed", "verified", "disputed", "rejected"] };
    if (!statuses[resource.key]?.includes(opts.status)) throw new ValidationError(msg("Please choose a valid status."));
    conditions.push(eq(c.status, opts.status));
  }
  const raw = options as Record<string, unknown>;
  const filters = new Set([...resource.fields.filter((f) => f.relation).map((f) => f.key), "customerId", "supplierId", "productId", "partId", "warehouseId", "purchaseOrderId", "saleId", "modelId", "generationId", "manufacturerId", "variantId", "categoryId", "brandId", "branchId", "methodId", "referenceId", "reversalOfId"]);
  for (const key of filters) if (c[key] && raw[key]) conditions.push(eq(c[key], parse(idSchema, raw[key])));
  if (resource.key === "sales" && raw.productId) conditions.push(sql`${c.id} in (select sale_id from sale_items where tenant_id = ${ctx.tenantId} and product_id = ${parse(idSchema, raw.productId)})`);
  if (c.isActive && opts.archived !== "all") conditions.push(eq(c.isActive, opts.archived === "active"));
  if (opts.q) {
    const searchable = ["name", "number", "phone", "email", "alias", "description", "sku", "notes", "registrationNo"].filter((key) => c[key]);
    const query = `%${opts.q}%`;
    if (resource.key === "vehicle-variants") conditions.push(sql`${c.id} in (select v.id from vehicle_variants v join vehicle_generations g on g.id = v.generation_id join vehicle_models m on m.id = g.model_id join vehicle_manufacturers mf on mf.id = m.manufacturer_id where concat_ws(' ', mf.name, m.name, g.name, v.name, v.engine_code) ilike ${query})`);
    else if (resource.key === "vehicle-generations") conditions.push(sql`${c.id} in (select g.id from vehicle_generations g join vehicle_models m on m.id = g.model_id join vehicle_manufacturers mf on mf.id = m.manufacturer_id where concat_ws(' ', mf.name, m.name, g.name) ilike ${query})`);
    else if (resource.key === "vehicles") conditions.push(sql`${c.id} in (select m.id from vehicle_models m join vehicle_manufacturers mf on mf.id = m.manufacturer_id where concat_ws(' ', mf.name, m.name) ilike ${query})`);
    else if (searchable.length) conditions.push(or(...searchable.map((key) => ilike(c[key], query))));
    else if (c.productId) conditions.push(sql`${c.productId} in (select id from products where tenant_id = ${ctx.tenantId} and (name ilike ${`%${opts.q}%`} or sku ilike ${`%${opts.q}%`}))`);
  }
  let rows: RecordRow[];
  if (resource.key === "team") {
    const result = await tx.select({ id: db.tenantUsers.id, userId: db.users.id, fullName: db.users.fullName, email: db.users.email, role: db.tenantUsers.role, status: db.tenantUsers.status, tenantId: db.tenantUsers.tenantId, createdAt: db.tenantUsers.createdAt }).from(db.tenantUsers).innerJoin(db.users, eq(db.users.id, db.tenantUsers.userId)).where(and(scopeFor(ctx, resource), opts.q ? or(ilike(db.users.fullName, `%${opts.q}%`), ilike(db.users.email, `%${opts.q}%`)) : undefined)).orderBy(asc(db.users.fullName), asc(db.tenantUsers.id)).limit(opts.pageSize + 1).offset((opts.page - 1) * opts.pageSize);
    rows = result;
  } else {
    const sort = c[resource.display] ?? c.createdAt ?? c.productId ?? c.id;
    const data = await tx.select().from(table).where(and(...conditions)).orderBy(asc(sort), ...(c.id && c.id !== sort ? [asc(c.id)] : c.warehouseId ? [asc(c.warehouseId)] : [])).limit(opts.pageSize + 1).offset((opts.page - 1) * opts.pageSize);
    rows = data.map((row) => withId(resource, row));
  }
  return { rows: rows.slice(0, opts.pageSize), page: opts.page, pageSize: opts.pageSize, hasMore: rows.length > opts.pageSize };
}

export async function logChange(tx: Executor, ctx: ServiceContext, resource: ManageResource, action: string, row: RecordRow, before?: Record<string, unknown>) {
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: `manage.${resource.key}.${action}`, entityType: resource.key, entityId: resource.key === "inventory" ? String(row.productId) : row.id, summary: String(row[resource.display] ?? row.id), data: before ? { before, after: row } : { record: row } });
}

export async function insertRow(tx: Tx, ctx: ServiceContext, resource: ManageResource, values: Record<string, unknown>): Promise<RecordRow> {
  const [row] = await tx.insert(TABLES[resource.key]).values({ ...values, tenantId: ctx.tenantId }).returning();
  const result = withId(resource, row);
  await logChange(tx, ctx, resource, "created", result);
  return result;
}

export async function updateRow(tx: Tx, ctx: ServiceContext, resource: ManageResource, before: RecordRow, values: Record<string, unknown>): Promise<RecordRow> {
  const [row] = await tx.update(TABLES[resource.key]).set(values).where(and(scopeFor(ctx, resource), recordIdWhere(resource, before.id))).returning();
  if (!row) throw new NotFoundError();
  const result = withId(resource, row);
  await logChange(tx, ctx, resource, "updated", result, before);
  return result;
}
