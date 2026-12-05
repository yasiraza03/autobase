import "server-only";
import { and, desc, eq, getTableColumns, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Executor } from "@/db/client";
import * as db from "@/db/schema";
import { msg } from "@/i18n/msg";
import { can, type ServiceContext } from "@/server/authz";
import type { ManageResource } from "@/lib/manage-resources";
import { COST_FIELDS, DETAIL_LABELS, MONEY_FIELDS, RECORD_RELATIONS as RELATIONS, type DetailCell, type DetailSection, type RecordDetailsData } from "@/lib/record-details";
import { customerBalance, supplierBalance } from "../finance/ledger";
import { resourceFor, scopeFor, TABLES, type RecordRow } from "./common";
import { relationOptions } from "./references";

const SOURCES: Record<string, string> = { sale: "sales", sale_return: "sale-returns", purchase_order: "purchases", goods_receipt: "restock", purchase_return: "purchase-returns", stock_transfer: "transfers", transfer: "transfers", stock_count: "counts", inventory_count: "counts", customer_payment: "customer-payments", supplier_payment: "supplier-payments" };
const ACTORS = new Set(["createdBy", "updatedBy", "receivedBy", "postedBy", "voidedBy", "changedBy", "actorUserId", "actorId", "userId", "reviewedBy", "submittedBy", "raisedBy", "resolvedBy"]);
const href = (key: string, id: string) => `/manage/${key}?id=${encodeURIComponent(id)}`;

type PendingSection = { key: string; title: string; columns: string[]; rows: Record<string, unknown>[]; resource?: string; moreHref?: string };

/** Summaries and child records use exactly the same tenant, branch and cost visibility as the parent API. */
export async function buildDetails(tx: Executor, ctx: ServiceContext, resource: ManageResource, row: RecordRow): Promise<RecordDetailsData> {
  const pending: PendingSection[] = [];
  const key = resource.key;
  const add = async (related: string, column: string, value: string, title: string, columns?: string[], extra?: SQL, moreFilters?: Record<string, string>) => {
    const r = resourceFor(related);
    if (!can(ctx, r.read)) return;
    const c = getTableColumns(TABLES[related]);
    const rows = await tx.select().from(TABLES[related]).where(and(scopeFor(ctx, r), eq(c[column], value), extra)).orderBy(desc(c.createdAt ?? c.updatedAt ?? c.id ?? c.productId)).limit(101);
    pending.push({ key: `${related}:${column}`, title, resource: related, columns: columns ?? r.columns, rows: rows.slice(0, 100), moreHref: rows.length > 100 ? `/manage/${related}?${new URLSearchParams({ ...(moreFilters ?? { [column]: value }), archived: "all" })}` : undefined });
  };
  const children = async (table: PgTable, column: string, title: string, columns: string[]) => {
    const c = getTableColumns(table);
    const rows = await tx.select().from(table).where(and(or(eq(c.tenantId, ctx.tenantId), isNull(c.tenantId)), eq(c[column], row.id))).orderBy(c.createdAt ?? c.id).limit(200);
    pending.push({ key: title, title, columns, rows });
  };
  if (key === "sales") {
    if (row.customerId && can(ctx, "customers.view")) {
      const [customer] = await tx.select({ customerPhone: db.customers.phone, customerAddress: db.customers.address }).from(db.customers).where(and(eq(db.customers.tenantId, ctx.tenantId), eq(db.customers.id, String(row.customerId))));
      Object.assign(row, customer);
    }
    await children(db.saleItems, "saleId", msg("Items sold"), ["productId", "sku", "description", "qty", "unitPrice", "discount", "tax", "lineTotal", "unitCost", "returnedQty"]);
    await children(db.salePayments, "saleId", msg("Payments"), ["createdAt", "methodId", "amount", "reference"]);
    await add("sale-returns", "saleId", row.id, msg("Returns"));
  }
  if (key === "sale-returns") await children(db.saleReturnItems, "returnId", msg("Returned items"), ["productId", "qty", "unitPrice", "lineTotal", "unitCost", "restock"]);
  if (key === "purchase-returns") await children(db.purchaseReturnItems, "purchaseReturnId", msg("Returned items"), ["productId", "qty", "unitCost"]);
  if (key === "purchases") {
    await children(db.purchaseOrderItems, "purchaseOrderId", msg("Order items"), ["productId", "qtyOrdered", "qtyReceived", "unitCost"]);
    await add("restock", "purchaseOrderId", row.id, msg("Deliveries received"));
  }
  if (key === "restock") await children(db.goodsReceiptItems, "goodsReceiptId", msg("Delivery items"), ["productId", "qty", "unitCost", "landedUnitCost"]);
  if (key === "transfers") await children(db.stockTransferItems, "transferId", msg("Transferred items"), ["productId", "qty", "unitCost"]);
  if (key === "counts") await children(db.stockCountItems, "countId", msg("Counted items"), ["productId", "expectedQty", "countedQty"]);
  if (key === "customers") {
    row.balance = await customerBalance(tx, ctx.tenantId, row.id);
    await add("sales", "customerId", row.id, msg("Bills"), ["number", "createdAt", "warehouseId", "total", "paidTotal", "status", "createdBy"]);
    await add("customer-payments", "customerId", row.id, msg("Payments"));
    await add("customer-vehicles", "customerId", row.id, msg("Customer vehicles"));
    await add("customer-ledger", "customerId", row.id, msg("Account history"));
  }
  if (key === "suppliers") {
    row.balance = await supplierBalance(tx, ctx.tenantId, row.id);
    await add("purchases", "supplierId", row.id, msg("Purchase orders"));
    await add("restock", "supplierId", row.id, msg("Deliveries received"));
    await add("supplier-payments", "supplierId", row.id, msg("Payments"));
    await add("purchase-returns", "supplierId", row.id, msg("Returns"));
    await add("supplier-ledger", "supplierId", row.id, msg("Account history"));
  }
  if (["products", "inventory", "warehouses"].includes(key)) {
    const column = key === "warehouses" ? "warehouseId" : "productId";
    const id = key === "inventory" ? String(row.productId) : row.id;
    if (key !== "inventory") await add("inventory", column, id, msg("Stock by location"));
    await add("stock-movements", column, id, msg("Stock history"), undefined, key === "inventory" ? eq(db.stockMovements.warehouseId, String(row.warehouseId)) : undefined, key === "inventory" ? { productId: id, warehouseId: String(row.warehouseId) } : undefined);
    if (key === "products") {
      await add("sales", "tenantId", ctx.tenantId, msg("Bills containing this item"), ["number", "createdAt", "customerId", "warehouseId", "total", "createdBy"], sql`${db.sales.id} in (select sale_id from sale_items where tenant_id = ${ctx.tenantId} and product_id = ${row.id})`, { productId: row.id });
      if (can(ctx, "products.price") || can(ctx, "products.view_cost")) {
        const history = await tx.select().from(db.productPriceHistory).where(and(eq(db.productPriceHistory.tenantId, ctx.tenantId), eq(db.productPriceHistory.productId, row.id))).orderBy(desc(db.productPriceHistory.createdAt)).limit(100);
        pending.push({ key: "prices", title: msg("Price history"), columns: ["createdAt", "field", "oldValue", "newValue", "changedBy"], rows: can(ctx, "products.view_cost") ? history : history.filter((r) => r.field !== "costPrice") });
      }
    }
  }
  if (key === "parts") {
    await add("products", "partId", row.id, msg("Shop items"));
    await add("part-aliases", "partId", row.id, msg("Other names"));
    await add("part-identifiers", "partId", row.id, msg("Part numbers"));
    await add("fitments", "partId", row.id, msg("Vehicle fittings"));
  }
  if (key === "manufacturers") await add("vehicles", "manufacturerId", row.id, msg("Vehicles"));
  if (key === "vehicles") {
    await add("vehicle-generations", "modelId", row.id, msg("Generations"));
    await add("vehicle-aliases", "modelId", row.id, msg("Other names"));
  }
  if (key === "vehicle-generations") await add("vehicle-variants", "generationId", row.id, msg("Variants"));
  if (key === "vehicle-variants") {
    await add("fitments", "variantId", row.id, msg("Parts that fit"));
    await add("customer-vehicles", "variantId", row.id, msg("Customer vehicles"));
  }
  if (key === "categories") { await add("parts", "categoryId", row.id, msg("Parts")); await add("products", "categoryId", row.id, msg("Shop items")); }
  if (key === "brands") { await add("products", "brandId", row.id, msg("Shop items")); await add("part-identifiers", "brandId", row.id, msg("Part numbers")); }
  if (key === "branches") await add("warehouses", "branchId", row.id, msg("Stores & godowns"));
  if (key === "part-identifiers") await add("fitments", "identifierId", row.id, msg("Vehicle fittings"));
  if (key === "fitments") {
    await children(db.fitmentEvidence, "fitmentId", msg("Evidence"), ["kind", "description", "reference", "submittedBy", "createdAt"]);
    await children(db.fitmentReviews, "fitmentId", msg("Review history"), ["action", "fromStatus", "toStatus", "note", "actorId", "createdAt"]);
    await children(db.fitmentDisputes, "fitmentId", msg("Reported problems"), ["reason", "details", "status", "raisedBy", "resolutionNote", "resolvedBy", "resolvedAt", "createdAt"]);
  }
  if (["sales", "restock", "transfers", "counts", "sale-returns", "purchase-returns"].includes(key)) {
    await add("stock-movements", "referenceId", row.id, msg("Stock history"));
    await add("customer-ledger", "referenceId", row.id, msg("Customer account entries"));
    await add("supplier-ledger", "referenceId", row.id, msg("Supplier account entries"));
  }
  if (key.endsWith("-payments")) await add(key.startsWith("customer") ? "customer-ledger" : "supplier-ledger", "referenceId", row.id, msg("Account history"));
  if (key === "stock-movements" || key === "stock-adjustments") await add("stock-movements", "reversalOfId", row.id, msg("Corrections to this entry"));
  if (key === "audit" && row.data && typeof row.data === "object") {
    const data = row.data as Record<string, unknown>;
    for (const [name, title] of [["before", msg("Before")], ["after", msg("After")], ["record", msg("Recorded details")]]) {
      const value = data[name];
      if (value && typeof value === "object" && !Array.isArray(value)) pending.push({ key: name, title, columns: Object.keys(value).filter((k) => k in DETAIL_LABELS), rows: [value as Record<string, unknown>] });
    }
  }
  if (key !== "audit" && can(ctx, "audit.view")) {
    const history = await tx.select({ id: db.auditLogs.id, createdAt: db.auditLogs.createdAt, actorUserId: db.auditLogs.actorUserId, action: db.auditLogs.action, summary: db.auditLogs.summary }).from(db.auditLogs).where(and(eq(db.auditLogs.tenantId, ctx.tenantId), eq(db.auditLogs.entityId, key === "inventory" ? String(row.productId) : row.id))).orderBy(desc(db.auditLogs.createdAt)).limit(100);
    if (history.length) pending.push({ key: "history", title: msg("Change history"), resource: "audit", columns: ["createdAt", "actorUserId", "action", "summary"], rows: history });
  }

  const all = [row, ...pending.flatMap((s) => s.rows)];
  const referenceIds = new Map<string, Set<string>>();
  const actorIds = new Set<string>();
  for (const record of all) for (const [field, value] of Object.entries(record)) {
    if (!value || typeof value !== "string") continue;
    if (ACTORS.has(field)) actorIds.add(value);
    const relation = field === "referenceId" ? SOURCES[String(record.referenceType)] : RELATIONS[field];
    // Vehicle category ids refer to a separate fixed lookup, not part categories.
    if (!relation || (field === "categoryId" && key === "vehicles")) continue;
    if (!referenceIds.has(relation)) referenceIds.set(relation, new Set());
    referenceIds.get(relation)!.add(value);
  }
  const names = new Map<string, Map<string, string>>();
  for (const [related, ids] of referenceIds) {
    const r = resourceFor(related);
    if (related === "stock-movements") {
      const records = await tx.select({ id: db.stockMovements.id, label: db.stockMovements.movementType }).from(db.stockMovements).where(and(scopeFor(ctx, r), inArray(db.stockMovements.id, [...ids])));
      names.set(related, new Map(records.map((record) => [record.id, record.label])));
    } else names.set(related, new Map((await relationOptions(tx, ctx, related, [...ids])).map((record) => [record.id, record.label])));
  }
  const people = actorIds.size ? await tx.select({ id: db.users.id, name: db.users.fullName }).from(db.users).where(inArray(db.users.id, [...actorIds])) : [];
  const actors = new Map(people.map((p) => [p.id, p.name]));
  const cell = (record: Record<string, unknown>, field: string): DetailCell | null => {
    if (!DETAIL_LABELS[field] || (!can(ctx, "products.view_cost") && COST_FIELDS.has(field))) return null;
    let value = record[field];
    if (value !== null && value !== undefined && !(value instanceof Date) && typeof value === "object") return null;
    const label = resource.fields.find((f) => f.key === field)?.label ?? DETAIL_LABELS[field];
    const result: DetailCell = { key: field, label, value: value == null ? null : value instanceof Date ? value.toISOString() : typeof value === "boolean" || typeof value === "number" ? value : String(value) };
    if (ACTORS.has(field)) { result.value = value ? actors.get(String(value)) ?? msg("Former staff member") : null; return result; }
    const related = field === "referenceId" ? SOURCES[String(record.referenceType)] : RELATIONS[field];
    if (related && !(field === "categoryId" && key === "vehicles")) {
      value = value ? names.get(related)?.get(String(value)) : null;
      result.value = value == null ? (field === "customerId" && key === "sales" ? msg("Walk-in") : null) : String(value);
      if (value != null && can(ctx, resourceFor(related).read)) result.href = href(related, String(record[field]));
    } else if (MONEY_FIELDS.has(field)) result.kind = "money";
    else if (field.endsWith("At")) result.kind = "datetime";
    else if (field === "spentOn") result.kind = "date";
    return result;
  };
  const fields = Object.keys(row).map((field) => cell(row, field)).filter((c): c is DetailCell => !!c);
  const sections: DetailSection[] = pending.filter((s) => s.rows.length > 0).map((s) => {
    const columns = s.columns.filter((c) => DETAIL_LABELS[c] && (can(ctx, "products.view_cost") || !COST_FIELDS.has(c)));
    return { key: s.key, title: s.title, columns: columns.map((c) => ({ key: c, label: DETAIL_LABELS[c] })), moreHref: s.moreHref,
      rows: s.rows.map((r, index) => ({ id: String(r.id ?? `${r.warehouseId}:${r.productId}:${index}`), href: s.resource ? href(s.resource, String(r.id ?? `${r.warehouseId}:${r.productId}`)) : r.productId ? href("products", String(r.productId)) : undefined, cells: columns.map((c) => cell(r, c)).filter((c): c is DetailCell => !!c) })) };
  });
  return { fields, sections };
}
