import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { Executor, Tx } from "@/db/client";
import { importJobs, products, warehouses } from "@/db/schema";
import { parseCsvRecords } from "@/lib/csv";
import { ConflictError, isAppError, NotFoundError, ValidationError } from "@/lib/errors";
import { audit } from "@/server/audit";
import { assertCan, type ServiceContext } from "@/server/authz";
import type { Permission } from "@/server/permissions";
import { applyMovement } from "../inventory/service";
import { createCustomer, createSupplier, customerSchema, supplierSchema } from "../parties/service";
import { createProduct, findDuplicates, productSchema, updateProduct } from "../products/service";

export const IMPORT_ENTITIES = ["products", "customers", "suppliers", "opening_stock"] as const;
export type ImportEntity = (typeof IMPORT_ENTITIES)[number];

const MAX_ROWS = 5000;
const MAX_BYTES = 2 * 1024 * 1024;

/** Column aliases → canonical field. Headers are normalized to snake_case first. */
const COLUMN_MAP: Record<ImportEntity, Record<string, string[]>> = {
  products: {
    sku: ["sku", "item_code", "code", "product_code"],
    name: ["name", "product_name", "item_name", "title"],
    brandName: ["brand", "brand_name", "make"],
    manufacturer: ["manufacturer"],
    oemNumber: ["oem_number", "oem", "oem_no", "part_number", "part_no"],
    aftermarketNumber: ["aftermarket_number", "aftermarket_no", "alt_number"],
    barcode: ["barcode", "ean", "upc"],
    unit: ["unit", "uom"],
    costPrice: ["cost_price", "cost", "purchase_price"],
    retailPrice: ["retail_price", "price", "sale_price", "selling_price"],
    wholesalePrice: ["wholesale_price", "wholesale"],
    taxPercent: ["tax_percent", "tax", "gst"],
    minStock: ["min_stock", "reorder_point", "minimum"],
    maxStock: ["max_stock", "maximum"],
    condition: ["condition"],
    grade: ["grade", "quality"],
    description: ["description", "notes"],
  },
  customers: {
    name: ["name", "customer_name", "customer"],
    phone: ["phone", "mobile", "contact"],
    email: ["email"],
    address: ["address"],
    city: ["city"],
    customerType: ["customer_type", "type"],
    creditLimit: ["credit_limit"],
    paymentTermsDays: ["payment_terms_days", "terms"],
    openingBalance: ["opening_balance", "balance"],
    notes: ["notes"],
  },
  suppliers: {
    name: ["name", "supplier_name", "supplier"],
    phone: ["phone", "mobile", "contact"],
    email: ["email"],
    address: ["address"],
    city: ["city"],
    supplierType: ["supplier_type", "type"],
    paymentTermsDays: ["payment_terms_days", "terms"],
    creditLimit: ["credit_limit"],
    openingBalance: ["opening_balance", "balance"],
    notes: ["notes"],
  },
  opening_stock: {
    sku: ["sku", "item_code", "code"],
    warehouse: ["warehouse", "warehouse_code", "location"],
    qty: ["qty", "quantity", "stock", "opening_qty"],
    unitCost: ["unit_cost", "cost", "cost_price"],
  },
};

const PERMISSION: Record<ImportEntity, Permission> = {
  products: "products.import",
  customers: "customers.manage",
  suppliers: "suppliers.manage",
  opening_stock: "inventory.adjust",
};

export type ImportRow = {
  row: number;
  data: Record<string, unknown>;
  status: "valid" | "error" | "duplicate";
  errors: string[];
  duplicateOf?: { id: string; label: string };
  result?: "created" | "updated" | "skipped" | "failed";
  resultMessage?: string;
};

function mapRecord(entity: ImportEntity, rec: Record<string, string>) {
  const out: Record<string, unknown> = {};
  for (const [field, aliases] of Object.entries(COLUMN_MAP[entity])) {
    const key = aliases.find((a) => a in rec && rec[a] !== "");
    if (key) out[field] = rec[key];
  }
  return out;
}

export function detectColumns(entity: ImportEntity, headers: string[]) {
  const mapped: Record<string, string> = {};
  for (const [field, aliases] of Object.entries(COLUMN_MAP[entity])) {
    const h = aliases.find((a) => headers.includes(a));
    if (h) mapped[field] = h;
  }
  const unmapped = headers.filter((h) => !Object.values(mapped).includes(h));
  return { mapped, unmapped };
}

export async function previewImport(tx: Tx, ctx: ServiceContext, entity: ImportEntity, csvText: string, filename: string, duplicatePolicy: "skip" | "update") {
  assertCan(ctx, PERMISSION[entity]);
  if (!IMPORT_ENTITIES.includes(entity)) throw new ValidationError("Unknown import type.");
  if (csvText.length > MAX_BYTES) throw new ValidationError("File is larger than 2 MB. Split it into smaller files.");
  if (duplicatePolicy === "update" && entity !== "products") throw new ValidationError("Updating existing records is only supported for products.");
  let parsed: ReturnType<typeof parseCsvRecords>;
  try {
    parsed = parseCsvRecords(csvText);
  } catch (e) {
    throw new ValidationError(e instanceof Error ? e.message : "Could not read the CSV file.");
  }
  if (parsed.records.length === 0) throw new ValidationError("The file has no data rows.");
  if (parsed.records.length > MAX_ROWS) throw new ValidationError(`The file has ${parsed.records.length} rows; the limit is ${MAX_ROWS}.`);
  const { mapped, unmapped } = detectColumns(entity, parsed.headers);
  const required = entity === "products" ? ["sku", "name", "retailPrice"] : entity === "opening_stock" ? ["sku", "qty", "unitCost"] : ["name"];
  const missing = required.filter((f) => !mapped[f]);
  if (missing.length) throw new ValidationError(`Missing required column(s): ${missing.join(", ")}. Detected columns: ${parsed.headers.join(", ")}`);

  const rows: ImportRow[] = [];
  const seen = new Map<string, number>();
  const whs = entity === "opening_stock" ? await tx.select().from(warehouses).where(eq(warehouses.tenantId, ctx.tenantId)) : [];

  for (let i = 0; i < parsed.records.length; i++) {
    const data = mapRecord(entity, parsed.records[i]);
    const row: ImportRow = { row: i + 2, data, status: "valid", errors: [] };
    if (entity === "products") {
      const r = productSchema.safeParse({ costPrice: "0", ...data });
      if (!r.success) row.errors = r.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`);
      else {
        const key = r.data.sku.toLowerCase();
        if (seen.has(key)) row.errors.push(`Duplicate SKU in file (also on row ${seen.get(key)}).`);
        seen.set(key, row.row);
        const dups = await findDuplicates(tx, ctx, { sku: r.data.sku, barcode: r.data.barcode });
        if (dups.length) {
          row.status = "duplicate";
          row.duplicateOf = { id: dups[0].id, label: `${dups[0].sku} — ${dups[0].name}` };
        }
      }
    } else if (entity === "customers" || entity === "suppliers") {
      const schema = entity === "customers" ? customerSchema : supplierSchema;
      const r = schema.safeParse(data);
      if (!r.success) row.errors = r.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`);
      else {
        const key = `${r.data.name.toLowerCase()}|${r.data.phone ?? ""}`;
        if (seen.has(key)) row.errors.push(`Duplicate of row ${seen.get(key)} in this file.`);
        seen.set(key, row.row);
        const table = entity === "customers" ? "customers" : "suppliers";
        const existing = await tx.execute(
          sql`select id, name from ${sql.identifier(table)} where tenant_id = ${ctx.tenantId} and lower(name) = ${r.data.name.toLowerCase()} and coalesce(phone,'') = ${r.data.phone ?? ""} limit 1`,
        );
        const ex = (Array.isArray(existing) ? existing : (existing as { rows: { id: string; name: string }[] }).rows)[0] as { id: string; name: string } | undefined;
        if (ex) {
          row.status = "duplicate";
          row.duplicateOf = { id: ex.id, label: ex.name };
        }
      }
    } else {
      const sku = String(data.sku ?? "").trim();
      const qty = Number(data.qty);
      const cost = String(data.unitCost ?? "").replace(/,/g, "");
      if (!sku) row.errors.push("sku: required");
      if (!Number.isInteger(qty) || qty <= 0) row.errors.push("qty: must be a whole number greater than 0");
      if (!/^\d{1,12}(\.\d{1,4})?$/.test(cost)) row.errors.push("unitCost: enter a valid cost");
      if (sku) {
        const [p] = await tx.select({ id: products.id }).from(products).where(and(eq(products.tenantId, ctx.tenantId), sql`lower(${products.sku}) = ${sku.toLowerCase()}`));
        if (!p) row.errors.push(`sku: no product with SKU ${sku}`);
        else data.productId = p.id;
      }
      const whName = String(data.warehouse ?? "").trim().toLowerCase();
      const wh = whName ? whs.find((w) => w.name.toLowerCase() === whName || (w.code ?? "").toLowerCase() === whName) : whs.find((w) => w.isDefault);
      if (!wh) row.errors.push(`warehouse: ${whName ? `"${data.warehouse}" not found` : "no default warehouse"}`);
      else data.warehouseId = wh.id;
      data.unitCost = cost;
    }
    if (row.errors.length) row.status = "error";
    rows.push(row);
  }
  const counts = { total: rows.length, valid: rows.filter((r) => r.status === "valid").length, error: rows.filter((r) => r.status === "error").length, duplicate: rows.filter((r) => r.status === "duplicate").length };
  const [job] = await tx
    .insert(importJobs)
    .values({
      tenantId: ctx.tenantId,
      entity,
      filename: filename.slice(0, 200),
      duplicatePolicy,
      totalRows: counts.total,
      validRows: counts.valid,
      errorRows: counts.error,
      duplicateRows: counts.duplicate,
      rows,
      result: { mapped, unmapped },
      createdBy: ctx.userId,
    })
    .returning();
  return job;
}

export async function getImportJob(tx: Executor, ctx: ServiceContext, id: string) {
  const [job] = await tx.select().from(importJobs).where(and(eq(importJobs.tenantId, ctx.tenantId), eq(importJobs.id, id)));
  if (!job) throw new NotFoundError("Import not found.");
  return job;
}

/**
 * Apply a previewed import. Each row runs in its own savepoint so one bad row
 * never rolls back or hides the others; every row ends with an explicit result.
 * Invalid rows are reported as failed, never silently dropped.
 */
export async function commitImport(tx: Tx, ctx: ServiceContext, jobId: string) {
  const job = await getImportJob(tx, ctx, jobId);
  const entity = job.entity as ImportEntity;
  assertCan(ctx, PERMISSION[entity]);
  if (job.status !== "previewed") throw new ConflictError("This import was already processed.");
  await tx.update(importJobs).set({ status: "processing" }).where(eq(importJobs.id, job.id));
  const rows = job.rows as ImportRow[];
  let created = 0,
    updated = 0,
    skipped = 0,
    failed = 0;
  for (const row of rows) {
    if (row.status === "error") {
      row.result = "failed";
      row.resultMessage = row.errors.join("; ");
      failed++;
      continue;
    }
    if (row.status === "duplicate" && job.duplicatePolicy === "skip") {
      row.result = "skipped";
      row.resultMessage = `Already exists: ${row.duplicateOf?.label}`;
      skipped++;
      continue;
    }
    try {
      await tx.transaction(async (sp) => {
        if (entity === "products") {
          if (row.status === "duplicate" && row.duplicateOf) {
            // Start from the stored product so columns missing from the file keep their values.
            const [cur] = await sp.select().from(products).where(and(eq(products.tenantId, ctx.tenantId), eq(products.id, row.duplicateOf.id)));
            if (!cur) throw new NotFoundError("Product to update no longer exists.");
            const base = {
              sku: cur.sku, name: cur.name, partId: cur.partId ?? undefined, categoryId: cur.categoryId ?? undefined, brandId: cur.brandId ?? undefined,
              manufacturer: cur.manufacturer ?? undefined, oemNumber: cur.oemNumber ?? undefined, aftermarketNumber: cur.aftermarketNumber ?? undefined,
              barcode: cur.barcode ?? undefined, unit: cur.unit, costPrice: cur.costPrice, retailPrice: cur.retailPrice, wholesalePrice: cur.wholesalePrice ?? undefined,
              taxPercent: cur.taxRateBps / 100, minStock: cur.minStock, maxStock: cur.maxStock ?? undefined, defaultSupplierId: cur.defaultSupplierId ?? undefined,
              condition: cur.condition, grade: cur.grade, description: cur.description ?? undefined, isActive: cur.isActive,
            };
            await updateProduct(sp, ctx, row.duplicateOf.id, { ...base, ...(row.data.brandName ? { brandId: undefined } : {}), ...row.data });
            row.result = "updated";
          } else {
            await createProduct(sp, ctx, { costPrice: "0", ...row.data });
            row.result = "created";
          }
        } else if (entity === "customers") {
          await createCustomer(sp, ctx, row.data);
          row.result = "created";
        } else if (entity === "suppliers") {
          await createSupplier(sp, ctx, row.data);
          row.result = "created";
        } else {
          await applyMovement(sp, ctx, {
            warehouseId: String(row.data.warehouseId),
            productId: String(row.data.productId),
            qty: Number(row.data.qty),
            type: "opening_stock",
            unitCost: String(row.data.unitCost),
            referenceType: "import",
            referenceId: job.id,
            notes: `Import row ${row.row}`,
          });
          row.result = "created";
        }
      });
      if (row.result === "updated") updated++;
      else created++;
    } catch (err) {
      row.result = "failed";
      row.resultMessage = isAppError(err) ? `${err.message}${err.fieldErrors ? " " + Object.values(err.fieldErrors).flat().join("; ") : ""}` : "Unexpected error";
      failed++;
    }
  }
  const summary = { created, updated, skipped, failed };
  await tx.update(importJobs).set({ status: "completed", rows, result: { ...(job.result as object), summary }, completedAt: new Date() }).where(eq(importJobs.id, job.id));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "data.imported", entityType: "import_job", entityId: job.id, summary: `${entity}: ${JSON.stringify(summary)}` });
  return summary;
}

export const IMPORT_TEMPLATES: Record<ImportEntity, string> = {
  products: "sku,name,brand,oem_number,barcode,unit,cost_price,retail_price,wholesale_price,tax_percent,min_stock,max_stock,condition,grade,description\n",
  customers: "name,phone,email,address,city,customer_type,credit_limit,payment_terms_days,opening_balance,notes\n",
  suppliers: "name,phone,email,address,city,supplier_type,payment_terms_days,credit_limit,opening_balance,notes\n",
  opening_stock: "sku,warehouse,qty,unit_cost\n",
};
