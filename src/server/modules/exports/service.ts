import "server-only";
import { sql } from "drizzle-orm";
import { rowsOf, type Executor } from "@/db/client";
import { toCsv } from "@/lib/csv";
import { audit } from "@/server/audit";
import { assertCan, can, type ServiceContext } from "@/server/authz";
import { NotFoundError } from "@/lib/errors";

export const EXPORTS = ["products", "stock", "customers", "suppliers", "sales"] as const;
export type ExportEntity = (typeof EXPORTS)[number];

/**
 * CSV exports. Requires data.export plus the module's view permission; cost
 * columns only for users who may see costs. Every export is audited.
 */
export async function exportCsv(tx: Executor, ctx: ServiceContext, entity: string, opts: { from?: Date; to?: Date } = {}): Promise<{ filename: string; csv: string }> {
  assertCan(ctx, "data.export");
  const cost = can(ctx, "products.view_cost");
  let header: string[];
  let rows: unknown[][];
  if (entity === "products") {
    assertCan(ctx, "products.view");
    const r = rowsOf<Record<string, string | number | null>>(await tx.execute(sql`
      select p.sku, p.name, b.name as brand, p.oem_number, p.aftermarket_number, p.barcode, p.unit, p.cost_price, p.retail_price, p.wholesale_price,
        (p.tax_rate_bps / 100.0)::numeric(6,2) as tax_percent, p.min_stock, p.max_stock, p.condition, p.grade, p.is_active,
        (select coalesce(sum(qty_on_hand),0) from inventory_balances ib where ib.product_id = p.id)::int as on_hand
      from products p left join part_brands b on b.id = p.brand_id where p.tenant_id = ${ctx.tenantId} order by p.sku`));
    header = ["sku", "name", "brand", "oem_number", "aftermarket_number", "barcode", "unit", ...(cost ? ["cost_price"] : []), "retail_price", "wholesale_price", "tax_percent", "min_stock", "max_stock", "condition", "grade", "active", "on_hand"];
    rows = r.map((x) => [x.sku, x.name, x.brand, x.oem_number, x.aftermarket_number, x.barcode, x.unit, ...(cost ? [x.cost_price] : []), x.retail_price, x.wholesale_price, x.tax_percent, x.min_stock, x.max_stock, x.condition, x.grade, x.is_active, x.on_hand]);
  } else if (entity === "stock") {
    assertCan(ctx, "inventory.view");
    const r = rowsOf<Record<string, string | number | null>>(await tx.execute(sql`
      select w.name as warehouse, p.sku, p.name, b.qty_on_hand, b.qty_reserved, b.avg_cost, (greatest(b.qty_on_hand,0) * b.avg_cost)::numeric(14,2) as value
      from inventory_balances b join products p on p.id = b.product_id join warehouses w on w.id = b.warehouse_id
      where b.tenant_id = ${ctx.tenantId} order by w.name, p.sku`));
    header = ["warehouse", "sku", "name", "on_hand", "reserved", ...(cost ? ["avg_cost", "value"] : [])];
    rows = r.map((x) => [x.warehouse, x.sku, x.name, x.qty_on_hand, x.qty_reserved, ...(cost ? [x.avg_cost, x.value] : [])]);
  } else if (entity === "customers") {
    assertCan(ctx, "customers.view");
    const r = rowsOf<Record<string, string | number | null>>(await tx.execute(sql`
      select c.name, c.phone, c.email, c.city, c.customer_type, c.credit_limit, c.payment_terms_days,
        coalesce((select sum(debit - credit) from customer_ledger_entries l where l.customer_id = c.id),0)::numeric(14,2) as balance
      from customers c where c.tenant_id = ${ctx.tenantId} order by c.name`));
    header = ["name", "phone", "email", "city", "customer_type", "credit_limit", "payment_terms_days", "balance"];
    rows = r.map((x) => header.map((h) => x[h]));
  } else if (entity === "suppliers") {
    assertCan(ctx, "suppliers.view");
    const r = rowsOf<Record<string, string | number | null>>(await tx.execute(sql`
      select s.name, s.phone, s.email, s.city, s.payment_terms_days,
        coalesce((select sum(credit - debit) from supplier_ledger_entries l where l.supplier_id = s.id),0)::numeric(14,2) as balance
      from suppliers s where s.tenant_id = ${ctx.tenantId} order by s.name`));
    header = ["name", "phone", "email", "city", "payment_terms_days", "balance"];
    rows = r.map((x) => header.map((h) => x[h]));
  } else if (entity === "sales") {
    assertCan(ctx, "sales.view");
    const from = opts.from ?? new Date(Date.now() - 30 * 86_400_000);
    const to = opts.to ?? new Date();
    const r = rowsOf<Record<string, string | number | null>>(await tx.execute(sql`
      select s.number, to_char(s.created_at at time zone ${ctx.tenant.timezone}, 'YYYY-MM-DD HH24:MI') as created_at, s.status, c.name as customer, s.subtotal, s.discount_total, s.tax_total, s.total, s.paid_total, s.cost_total, s.origin, s.stock_conflict
      from sales s left join customers c on c.id = s.customer_id
      where s.tenant_id = ${ctx.tenantId} and s.created_at >= ${from} and s.created_at < ${to} order by s.created_at`));
    header = ["number", "created_at", "status", "customer", "subtotal", "discount", "tax", "total", "paid", ...(cost ? ["cost"] : []), "origin", "stock_conflict"];
    rows = r.map((x) => [x.number, x.created_at, x.status, x.customer, x.subtotal, x.discount_total, x.tax_total, x.total, x.paid_total, ...(cost ? [x.cost_total] : []), x.origin, x.stock_conflict]);
  } else {
    throw new NotFoundError("Unknown export.");
  }
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "data.exported", entityType: entity, summary: `${rows.length} rows` });
  const date = new Date().toISOString().slice(0, 10);
  return { filename: `autobase-${entity}-${date}.csv`, csv: toCsv(header, rows.map((r) => r.map((v) => (v === null || v === undefined ? "" : String(v))))) };
}
