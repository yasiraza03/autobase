import "server-only";
import { sql } from "drizzle-orm";
import { rowsOf, type Executor } from "@/db/client";
import type { ServiceContext } from "@/server/authz";

/**
 * Metric definitions (also documented in docs/PRODUCT_REQUIREMENTS.md §Metrics):
 *
 *  Gross sales        Σ sales.total of completed sales created in range (incl. tax).
 *  Returns            Σ sale_returns.total created in range.
 *  Net sales          Gross sales − Returns.
 *  Net revenue ex tax Σ (total − tax_total) of sales − returns × (sale ex-tax share).
 *  COGS               Σ sales.cost_total − Σ sale_returns.cost_total (weighted average cost at time of sale).
 *  Gross profit       Net revenue ex tax − COGS.
 *  Purchases          Σ goods_receipts.payable_total received in range.
 *  Money received     Payments taken at sale + customer collections − refunds (returns and voids) in range.
 *  Receivables        Σ positive customer subledger balances (now).
 *  Payables           Σ positive supplier subledger balances (now).
 *  Inventory value    Σ max(qty_on_hand,0) × avg_cost across warehouses (now).
 *  Dead stock         Active products with stock on hand and no sale in N days.
 */

export type Range = { start: Date; end: Date; tz: string };

const one = <T>(r: unknown) => rowsOf<T>(r)[0];

export async function salesKpis(tx: Executor, ctx: ServiceContext, r: Range) {
  return one<{
    gross_sales: string;
    sale_count: number;
    returns: string;
    net_sales: string;
    net_revenue: string;
    cogs: string;
    gross_profit: string;
    discounts: string;
    tax: string;
    purchases: string;
    money_in: string;
    refunds: string;
    expenses: string;
  }>(
    await tx.execute(sql`
      with s as (
        select coalesce(sum(total),0) as gross, count(*)::int as n, coalesce(sum(total - tax_total),0) as ex_tax,
          coalesce(sum(cost_total),0) as cost, coalesce(sum(discount_total),0) as disc, coalesce(sum(tax_total),0) as tax
        from sales where tenant_id = ${ctx.tenantId} and status = 'completed' and created_at >= ${r.start} and created_at < ${r.end}
      ), rt as (
        select coalesce(sum(r.total),0) as total, coalesce(sum(r.cost_total),0) as cost,
          coalesce(sum(case when s.total > 0 then r.total * (s.total - s.tax_total) / s.total else 0 end),0) as ex_tax,
          coalesce(sum(r.refund_amount),0) as refunds
        from sale_returns r join sales s on s.id = r.sale_id
        where r.tenant_id = ${ctx.tenantId} and r.created_at >= ${r.start} and r.created_at < ${r.end}
      ), pay as (
        select coalesce(sum(p.amount),0) as amt from sale_payments p join sales s on s.id = p.sale_id
        where p.tenant_id = ${ctx.tenantId} and p.created_at >= ${r.start} and p.created_at < ${r.end}
      ), col as (
        select coalesce(sum(amount),0) as amt from customer_payments
        where tenant_id = ${ctx.tenantId} and received_at >= ${r.start} and received_at < ${r.end}
      ), vd as (
        select coalesce(sum(paid_total),0) as amt from sales
        where tenant_id = ${ctx.tenantId} and status = 'voided' and voided_at >= ${r.start} and voided_at < ${r.end}
      ), pu as (
        select coalesce(sum(payable_total),0) as amt from goods_receipts
        where tenant_id = ${ctx.tenantId} and received_at >= ${r.start} and received_at < ${r.end}
      ), ex as (
        select coalesce(sum(amount),0) as amt from expenses
        where tenant_id = ${ctx.tenantId} and spent_on >= (${r.start}::timestamptz at time zone ${r.tz})::date and spent_on < (${r.end}::timestamptz at time zone ${r.tz})::date
      )
      select s.gross::numeric(14,2) as gross_sales, s.n as sale_count, rt.total::numeric(14,2) as returns,
        (s.gross - rt.total)::numeric(14,2) as net_sales,
        (s.ex_tax - rt.ex_tax)::numeric(14,2) as net_revenue,
        (s.cost - rt.cost)::numeric(14,2) as cogs,
        ((s.ex_tax - rt.ex_tax) - (s.cost - rt.cost))::numeric(14,2) as gross_profit,
        s.disc::numeric(14,2) as discounts, s.tax::numeric(14,2) as tax,
        pu.amt::numeric(14,2) as purchases,
        (pay.amt + col.amt - rt.refunds - vd.amt)::numeric(14,2) as money_in,
        (rt.refunds + vd.amt)::numeric(14,2) as refunds,
        ex.amt::numeric(14,2) as expenses
      from s, rt, pay, col, vd, pu, ex`),
  );
}

export async function positionKpis(tx: Executor, ctx: ServiceContext) {
  return one<{ receivables: string; payables: string; inventory_value: string; products: number; low_stock: number; out_of_stock: number; negative_stock: number }>(
    await tx.execute(sql`
      with cb as (select customer_id, sum(debit - credit) as bal from customer_ledger_entries where tenant_id = ${ctx.tenantId} group by customer_id),
      sb as (select supplier_id, sum(credit - debit) as bal from supplier_ledger_entries where tenant_id = ${ctx.tenantId} group by supplier_id),
      st as (
        select p.id, p.min_stock, coalesce(sum(b.qty_on_hand),0) as on_hand
        from products p left join inventory_balances b on b.product_id = p.id
        where p.tenant_id = ${ctx.tenantId} and p.is_active group by p.id
      )
      select
        (select coalesce(sum(bal) filter (where bal > 0),0) from cb)::numeric(14,2) as receivables,
        (select coalesce(sum(bal) filter (where bal > 0),0) from sb)::numeric(14,2) as payables,
        (select coalesce(sum(greatest(qty_on_hand,0) * avg_cost),0) from inventory_balances where tenant_id = ${ctx.tenantId})::numeric(14,2) as inventory_value,
        (select count(*)::int from st) as products,
        (select count(*)::int from st where on_hand > 0 and on_hand <= min_stock) as low_stock,
        (select count(*)::int from st where on_hand <= 0) as out_of_stock,
        (select count(*)::int from st where on_hand < 0) as negative_stock`),
  );
}

export async function dailySeries(tx: Executor, ctx: ServiceContext, r: Range) {
  return rowsOf<{ day: string; net_sales: string; gross_profit: string; sale_count: number }>(
    await tx.execute(sql`
      with days as (
        select generate_series((${r.start}::timestamptz at time zone ${r.tz})::date, ((${r.end}::timestamptz at time zone ${r.tz}) - interval '1 second')::date, interval '1 day')::date as day
      ), s as (
        select (created_at at time zone ${r.tz})::date as day, sum(total) as total, sum(total - tax_total - cost_total) as gp, count(*) as n
        from sales where tenant_id = ${ctx.tenantId} and status = 'completed' and created_at >= ${r.start} and created_at < ${r.end} group by 1
      ), rt as (
        select (r.created_at at time zone ${r.tz})::date as day, sum(r.total) as total,
          sum(case when s.total > 0 then r.total * (s.total - s.tax_total) / s.total else 0 end - r.cost_total) as gp
        from sale_returns r join sales s on s.id = r.sale_id
        where r.tenant_id = ${ctx.tenantId} and r.created_at >= ${r.start} and r.created_at < ${r.end} group by 1
      )
      select to_char(d.day, 'YYYY-MM-DD') as day,
        (coalesce(s.total,0) - coalesce(rt.total,0))::numeric(14,2) as net_sales,
        (coalesce(s.gp,0) - coalesce(rt.gp,0))::numeric(14,2) as gross_profit,
        coalesce(s.n,0)::int as sale_count
      from days d left join s on s.day = d.day left join rt on rt.day = d.day
      order by d.day`),
  );
}

export async function topProducts(tx: Executor, ctx: ServiceContext, r: Range, limit = 10) {
  return rowsOf<{ product_id: string; sku: string; name: string; qty: number; revenue: string; gross_profit: string; margin_pct: string | null; on_hand: number }>(
    await tx.execute(sql`
      select p.id as product_id, p.sku, p.name, sum(i.qty - i.returned_qty)::int as qty,
        sum((i.line_total - i.tax) * (i.qty - i.returned_qty) / i.qty)::numeric(14,2) as revenue,
        sum(((i.line_total - i.tax) / i.qty - i.unit_cost) * (i.qty - i.returned_qty))::numeric(14,2) as gross_profit,
        round(100 * sum(((i.line_total - i.tax) / i.qty - i.unit_cost) * (i.qty - i.returned_qty)) / nullif(sum((i.line_total - i.tax) * (i.qty - i.returned_qty) / i.qty), 0), 1)::text as margin_pct,
        (select coalesce(sum(qty_on_hand),0)::int from inventory_balances b where b.product_id = p.id) as on_hand
      from sale_items i join sales s on s.id = i.sale_id join products p on p.id = i.product_id
      where s.tenant_id = ${ctx.tenantId} and s.status = 'completed' and s.created_at >= ${r.start} and s.created_at < ${r.end}
      group by p.id having sum(i.qty - i.returned_qty) > 0
      order by qty desc, revenue desc limit ${limit}`),
  );
}

export async function profitByDimension(tx: Executor, ctx: ServiceContext, r: Range, dimension: "product" | "category" | "brand" | "branch") {
  const key =
    dimension === "category"
      ? sql`coalesce(c.name, 'Uncategorised')`
      : dimension === "brand"
        ? sql`coalesce(b.name, 'No brand')`
        : dimension === "branch"
          ? sql`br.name`
          : sql`p.sku || ' — ' || p.name`;
  return rowsOf<{ label: string; qty: number; revenue: string; cogs: string; gross_profit: string; margin_pct: string | null }>(
    await tx.execute(sql`
      select ${key} as label, sum(i.qty - i.returned_qty)::int as qty,
        sum((i.line_total - i.tax) * (i.qty - i.returned_qty) / i.qty)::numeric(14,2) as revenue,
        sum(i.unit_cost * (i.qty - i.returned_qty))::numeric(14,2) as cogs,
        sum(((i.line_total - i.tax) / i.qty - i.unit_cost) * (i.qty - i.returned_qty))::numeric(14,2) as gross_profit,
        round(100 * sum(((i.line_total - i.tax) / i.qty - i.unit_cost) * (i.qty - i.returned_qty)) / nullif(sum((i.line_total - i.tax) * (i.qty - i.returned_qty) / i.qty), 0), 1)::text as margin_pct
      from sale_items i join sales s on s.id = i.sale_id join products p on p.id = i.product_id
      left join part_categories c on c.id = p.category_id left join part_brands b on b.id = p.brand_id
      join branches br on br.id = s.branch_id
      where s.tenant_id = ${ctx.tenantId} and s.status = 'completed' and s.created_at >= ${r.start} and s.created_at < ${r.end}
      group by 1 having sum(i.qty - i.returned_qty) > 0
      order by gross_profit desc limit 100`),
  );
}

/** Products with stock on hand and no completed sale within `days` days. */
export async function deadStock(tx: Executor, ctx: ServiceContext, days: number, limit = 200) {
  return rowsOf<{ product_id: string; sku: string; name: string; on_hand: number; value: string; last_sale_at: string | null; last_receipt_at: string | null }>(
    await tx.execute(sql`
      with st as (
        select b.product_id, sum(b.qty_on_hand)::int as on_hand, sum(greatest(b.qty_on_hand,0) * b.avg_cost)::numeric(14,2) as value
        from inventory_balances b where b.tenant_id = ${ctx.tenantId} group by b.product_id having sum(b.qty_on_hand) > 0
      ), ls as (
        select i.product_id, max(s.created_at) as last_sale_at from sale_items i join sales s on s.id = i.sale_id
        where s.tenant_id = ${ctx.tenantId} and s.status = 'completed' group by i.product_id
      ), lr as (
        select product_id, max(created_at) as last_receipt_at from stock_movements
        where tenant_id = ${ctx.tenantId} and movement_type in ('purchase_receipt','opening_stock') group by product_id
      )
      select p.id as product_id, p.sku, p.name, st.on_hand, st.value, ls.last_sale_at, lr.last_receipt_at
      from st join products p on p.id = st.product_id
      left join ls on ls.product_id = p.id left join lr on lr.product_id = p.id
      where p.is_active and (ls.last_sale_at is null or ls.last_sale_at < now() - make_interval(days => ${days}))
        and (lr.last_receipt_at is null or lr.last_receipt_at < now() - make_interval(days => ${days}))
      order by st.value desc limit ${limit}`),
  );
}

export async function deadStockSummary(tx: Executor, ctx: ServiceContext) {
  return rowsOf<{ days: number; products: number; value: string }>(
    await tx.execute(sql`
      with st as (
        select b.product_id, sum(b.qty_on_hand) as on_hand, sum(greatest(b.qty_on_hand,0) * b.avg_cost) as value
        from inventory_balances b where b.tenant_id = ${ctx.tenantId} group by b.product_id having sum(b.qty_on_hand) > 0
      ), last_activity as (
        select st.product_id, st.value,
          greatest(
            (select max(s.created_at) from sale_items i join sales s on s.id = i.sale_id where i.product_id = st.product_id and s.status = 'completed'),
            (select max(created_at) from stock_movements m where m.product_id = st.product_id and m.movement_type in ('purchase_receipt','opening_stock'))
          ) as last_at
        from st
      )
      select d.days, count(la.product_id)::int as products, coalesce(sum(la.value),0)::numeric(14,2) as value
      from (values (30),(90),(180)) d(days)
      left join last_activity la on (la.last_at is null or la.last_at < now() - make_interval(days => d.days))
      group by d.days order by d.days`),
  );
}

export async function replenishment(tx: Executor, ctx: ServiceContext, limit = 200) {
  return rowsOf<{ product_id: string; sku: string; name: string; on_hand: number; min_stock: number; max_stock: number | null; suggested: number; supplier_id: string | null; supplier: string | null; cost_price: string; sold_30d: number }>(
    await tx.execute(sql`
      with st as (
        select p.id, p.sku, p.name, p.min_stock, p.max_stock, p.cost_price, p.default_supplier_id, coalesce(sum(b.qty_on_hand),0)::int as on_hand
        from products p left join inventory_balances b on b.product_id = p.id
        where p.tenant_id = ${ctx.tenantId} and p.is_active and p.min_stock > 0 group by p.id
      )
      select st.id as product_id, st.sku, st.name, st.on_hand, st.min_stock, st.max_stock,
        greatest(coalesce(st.max_stock, st.min_stock * 2) - st.on_hand, 1)::int as suggested,
        st.default_supplier_id as supplier_id, s.name as supplier, st.cost_price,
        (select coalesce(sum(-m.qty),0)::int from stock_movements m where m.product_id = st.id and m.movement_type = 'sale' and m.created_at > now() - interval '30 days') as sold_30d
      from st left join suppliers s on s.id = st.default_supplier_id
      where st.on_hand <= st.min_stock
      order by (st.on_hand - st.min_stock), sold_30d desc limit ${limit}`),
  );
}

/**
 * Items to restock, for the home screen: at or below their warning level, or sold
 * out after selling recently. Items never stocked or sold aren't listed.
 */
export async function runningLow(tx: Executor, ctx: ServiceContext, limit = 6) {
  return rowsOf<{ product_id: string; sku: string; name: string; on_hand: number; min_stock: number; sold_30d: number }>(
    await tx.execute(sql`
      with st as (
        select p.id, p.sku, p.name, p.min_stock, coalesce(sum(b.qty_on_hand),0)::int as on_hand
        from products p left join inventory_balances b on b.product_id = p.id
        where p.tenant_id = ${ctx.tenantId} and p.is_active group by p.id
      ), sold as (
        select m.product_id,
          coalesce(sum(-m.qty) filter (where m.created_at > now() - interval '30 days'),0)::int as sold_30d
        from stock_movements m where m.tenant_id = ${ctx.tenantId} and m.movement_type = 'sale' and m.created_at > now() - interval '90 days'
        group by m.product_id
      )
      select st.id as product_id, st.sku, st.name, st.on_hand, st.min_stock, coalesce(sold.sold_30d, 0) as sold_30d
      from st left join sold on sold.product_id = st.id
      where (st.min_stock > 0 and st.on_hand <= st.min_stock) or (st.on_hand <= 0 and sold.product_id is not null)
      order by (st.on_hand <= 0) desc, coalesce(sold.sold_30d, 0) desc, (st.on_hand - st.min_stock)
      limit ${limit}`),
  );
}

export async function frequentlyOutOfStock(tx: Executor, ctx: ServiceContext, r: Range) {
  return rowsOf<{ product_id: string; sku: string; name: string; stockouts: number }>(
    await tx.execute(sql`
      select p.id as product_id, p.sku, p.name, count(*)::int as stockouts
      from stock_movements m join products p on p.id = m.product_id
      where m.tenant_id = ${ctx.tenantId} and m.qty < 0 and m.balance_after <= 0 and m.created_at >= ${r.start} and m.created_at < ${r.end}
      group by p.id order by stockouts desc limit 50`),
  );
}

export async function inventoryValuation(tx: Executor, ctx: ServiceContext) {
  return rowsOf<{ warehouse: string; products: number; units: number; value: string; retail_value: string }>(
    await tx.execute(sql`
      select w.name as warehouse, count(*) filter (where b.qty_on_hand > 0)::int as products,
        coalesce(sum(greatest(b.qty_on_hand,0)),0)::int as units,
        coalesce(sum(greatest(b.qty_on_hand,0) * b.avg_cost),0)::numeric(14,2) as value,
        coalesce(sum(greatest(b.qty_on_hand,0) * p.retail_price),0)::numeric(14,2) as retail_value
      from warehouses w left join inventory_balances b on b.warehouse_id = w.id left join products p on p.id = b.product_id
      where w.tenant_id = ${ctx.tenantId} group by w.id order by w.name`),
  );
}

/** Ageing of current stock value by days since the product's last inbound receipt. */
export async function stockAgeing(tx: Executor, ctx: ServiceContext) {
  return rowsOf<{ bucket: string; products: number; units: number; value: string }>(
    await tx.execute(sql`
      with st as (
        select b.product_id, sum(greatest(b.qty_on_hand,0)) as units, sum(greatest(b.qty_on_hand,0) * b.avg_cost) as value
        from inventory_balances b where b.tenant_id = ${ctx.tenantId} group by b.product_id having sum(b.qty_on_hand) > 0
      ), aged as (
        select st.*, extract(day from now() - coalesce((select max(created_at) from stock_movements m where m.product_id = st.product_id and m.qty > 0), now()))::int as age from st
      )
      select b.bucket, count(a.product_id)::int as products, coalesce(sum(a.units),0)::int as units, coalesce(sum(a.value),0)::numeric(14,2) as value
      from (values ('0–30 days', 0, 30, 1), ('31–90 days', 31, 90, 2), ('91–180 days', 91, 180, 3), ('180+ days', 181, 100000, 4)) b(bucket, lo, hi, ord)
      left join aged a on a.age between b.lo and b.hi
      group by b.bucket, b.ord order by b.ord`),
  );
}

export async function supplierPurchases(tx: Executor, ctx: ServiceContext, r: Range) {
  return rowsOf<{ supplier_id: string; name: string; receipts: number; purchased: string; returned: string; paid: string; balance: string }>(
    await tx.execute(sql`
      select s.id as supplier_id, s.name,
        (select count(*)::int from goods_receipts g where g.supplier_id = s.id and g.received_at >= ${r.start} and g.received_at < ${r.end}) as receipts,
        (select coalesce(sum(payable_total),0)::numeric(14,2) from goods_receipts g where g.supplier_id = s.id and g.received_at >= ${r.start} and g.received_at < ${r.end}) as purchased,
        (select coalesce(sum(total),0)::numeric(14,2) from purchase_returns pr where pr.supplier_id = s.id and pr.created_at >= ${r.start} and pr.created_at < ${r.end}) as returned,
        (select coalesce(sum(amount),0)::numeric(14,2) from supplier_payments sp where sp.supplier_id = s.id and sp.paid_at >= ${r.start} and sp.paid_at < ${r.end}) as paid,
        (select coalesce(sum(credit - debit),0)::numeric(14,2) from supplier_ledger_entries l where l.supplier_id = s.id) as balance
      from suppliers s where s.tenant_id = ${ctx.tenantId}
      order by purchased desc, s.name limit 200`),
  );
}

/** Products whose latest recorded purchase cost from a supplier is higher than the previous one. */
export async function supplierPriceIncreases(tx: Executor, ctx: ServiceContext) {
  return rowsOf<{ product_id: string; sku: string; name: string; supplier: string; previous_cost: string; latest_cost: string; change_pct: string; latest_at: string }>(
    await tx.execute(sql`
      with ranked as (
        select gri.product_id, gr.supplier_id, gri.unit_cost, gr.received_at,
          row_number() over (partition by gri.product_id, gr.supplier_id order by gr.received_at desc, gri.id desc) as rn
        from goods_receipt_items gri join goods_receipts gr on gr.id = gri.goods_receipt_id
        where gri.tenant_id = ${ctx.tenantId}
      )
      select p.id as product_id, p.sku, p.name, s.name as supplier, prev.unit_cost as previous_cost, last.unit_cost as latest_cost,
        round(100 * (last.unit_cost - prev.unit_cost) / nullif(prev.unit_cost, 0), 1)::text as change_pct, last.received_at as latest_at
      from ranked last
      join ranked prev on prev.product_id = last.product_id and prev.supplier_id = last.supplier_id and prev.rn = 2
      join products p on p.id = last.product_id join suppliers s on s.id = last.supplier_id
      where last.rn = 1 and last.unit_cost > prev.unit_cost
      order by (last.unit_cost - prev.unit_cost) / nullif(prev.unit_cost, 0) desc limit 100`),
  );
}

export async function paymentsByMethod(tx: Executor, ctx: ServiceContext, r: Range) {
  return rowsOf<{ method: string; at_sale: string; collections: string; supplier_payments: string; refunds: string }>(
    await tx.execute(sql`
      select pm.name as method,
        (select coalesce(sum(amount),0)::numeric(14,2) from sale_payments sp where sp.method_id = pm.id and sp.created_at >= ${r.start} and sp.created_at < ${r.end}) as at_sale,
        (select coalesce(sum(amount),0)::numeric(14,2) from customer_payments cp where cp.method_id = pm.id and cp.received_at >= ${r.start} and cp.received_at < ${r.end}) as collections,
        (select coalesce(sum(amount),0)::numeric(14,2) from supplier_payments sp where sp.method_id = pm.id and sp.paid_at >= ${r.start} and sp.paid_at < ${r.end}) as supplier_payments,
        (select coalesce(sum(refund_amount),0)::numeric(14,2) from sale_returns sr where sr.refund_method_id = pm.id and sr.created_at >= ${r.start} and sr.created_at < ${r.end}) as refunds
      from payment_methods pm where pm.tenant_id = ${ctx.tenantId} order by pm.sort_order, pm.name`),
  );
}

export async function returnsReport(tx: Executor, ctx: ServiceContext, r: Range) {
  return rowsOf<{ id: string; number: string; sale_number: string; sale_id: string; reason: string; total: string; refund_amount: string; credited_amount: string; created_at: string }>(
    await tx.execute(sql`
      select r.id, r.number, s.number as sale_number, s.id as sale_id, r.reason, r.total, r.refund_amount, r.credited_amount, r.created_at
      from sale_returns r join sales s on s.id = r.sale_id
      where r.tenant_id = ${ctx.tenantId} and r.created_at >= ${r.start} and r.created_at < ${r.end}
      order by r.created_at desc limit 200`),
  );
}

export async function recentActivity(tx: Executor, ctx: ServiceContext) {
  const recentSales = rowsOf<{ id: string; number: string; created_at: string; total: string; paid_total: string; customer: string | null; status: string; stock_conflict: boolean }>(
    await tx.execute(sql`
      select s.id, s.number, s.created_at, s.total, s.paid_total, c.name as customer, s.status, s.stock_conflict
      from sales s left join customers c on c.id = s.customer_id
      where s.tenant_id = ${ctx.tenantId} order by s.created_at desc limit 8`),
  );
  const recentReceipts = rowsOf<{ id: string; po_id: string; number: string; received_at: string; payable_total: string; supplier: string }>(
    await tx.execute(sql`
      select g.id, g.purchase_order_id as po_id, g.number, g.received_at, g.payable_total, s.name as supplier
      from goods_receipts g join suppliers s on s.id = g.supplier_id
      where g.tenant_id = ${ctx.tenantId} order by g.received_at desc limit 5`),
  );
  return { recentSales, recentReceipts };
}

export async function alerts(tx: Executor, ctx: ServiceContext) {
  return one<{ stock_conflicts: number; negative_stock: number; disputed_fitments: number; overdue_customers: number; open_pos_overdue: number }>(
    await tx.execute(sql`
      select
        (select count(*)::int from sales where tenant_id = ${ctx.tenantId} and stock_conflict and status = 'completed' and created_at > now() - interval '30 days') as stock_conflicts,
        (select count(*)::int from inventory_balances where tenant_id = ${ctx.tenantId} and qty_on_hand < 0) as negative_stock,
        (select count(*)::int from part_fitments where tenant_id = ${ctx.tenantId} and status = 'disputed') as disputed_fitments,
        (select count(*)::int from (
          select c.id from customers c join customer_ledger_entries l on l.customer_id = c.id
          where c.tenant_id = ${ctx.tenantId}
          group by c.id, c.payment_terms_days
          having sum(l.debit - l.credit) > 0
             and min(l.occurred_at) filter (where l.debit > 0) < now() - make_interval(days => greatest(c.payment_terms_days, 30))
        ) x) as overdue_customers,
        (select count(*)::int from purchase_orders where tenant_id = ${ctx.tenantId} and status in ('ordered','partially_received') and expected_at < current_date) as open_pos_overdue`),
  );
}

export async function expensesSummary(tx: Executor, ctx: ServiceContext, r: Range) {
  return rowsOf<{ category: string; count: number; total: string }>(
    await tx.execute(sql`
      select category, count(*)::int as count, sum(amount)::numeric(14,2) as total from expenses
      where tenant_id = ${ctx.tenantId} and spent_on >= (${r.start}::timestamptz at time zone ${r.tz})::date and spent_on < (${r.end}::timestamptz at time zone ${r.tz})::date
      group by category order by total desc`),
  );
}
