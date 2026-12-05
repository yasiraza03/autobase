import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { rowsOf, type Executor } from "@/db/client";
import { customerLedgerEntries, supplierLedgerEntries } from "@/db/schema";

/**
 * Operational subledgers. These are customer receivables and supplier payables
 * derived from recorded transactions — not a general ledger and not audited
 * financial statements.
 */

type CustomerEntry = typeof customerLedgerEntries.$inferInsert;
type SupplierEntry = typeof supplierLedgerEntries.$inferInsert;

export async function postCustomerEntry(tx: Executor, entry: CustomerEntry) {
  await tx.insert(customerLedgerEntries).values(entry);
}

export async function postSupplierEntry(tx: Executor, entry: SupplierEntry) {
  await tx.insert(supplierLedgerEntries).values(entry);
}

/** Receivable balance (positive = customer owes the business). */
export async function customerBalance(tx: Executor, tenantId: string, customerId: string): Promise<string> {
  const [r] = await tx
    .select({ balance: sql<string>`coalesce(sum(${customerLedgerEntries.debit} - ${customerLedgerEntries.credit}), 0)::numeric(14,2)` })
    .from(customerLedgerEntries)
    .where(and(eq(customerLedgerEntries.tenantId, tenantId), eq(customerLedgerEntries.customerId, customerId)));
  return String(r?.balance ?? "0.00");
}

/** Payable balance (positive = business owes the supplier). */
export async function supplierBalance(tx: Executor, tenantId: string, supplierId: string): Promise<string> {
  const [r] = await tx
    .select({ balance: sql<string>`coalesce(sum(${supplierLedgerEntries.credit} - ${supplierLedgerEntries.debit}), 0)::numeric(14,2)` })
    .from(supplierLedgerEntries)
    .where(and(eq(supplierLedgerEntries.tenantId, tenantId), eq(supplierLedgerEntries.supplierId, supplierId)));
  return String(r?.balance ?? "0.00");
}

export type StatementLine = {
  id: string;
  occurred_at: string;
  entry_type: string;
  memo: string | null;
  reference_type: string | null;
  reference_id: string | null;
  debit: string;
  credit: string;
  running_balance: string;
};

export async function customerStatement(tx: Executor, tenantId: string, customerId: string, limit = 500): Promise<StatementLine[]> {
  return rowsOf<StatementLine>(
    await tx.execute(sql`
      select id, occurred_at, entry_type, memo, reference_type, reference_id, debit, credit,
        sum(debit - credit) over (order by occurred_at, created_at, id rows unbounded preceding)::numeric(14,2) as running_balance
      from customer_ledger_entries
      where tenant_id = ${tenantId} and customer_id = ${customerId}
      order by occurred_at desc, created_at desc, id desc
      limit ${limit}`),
  );
}

export async function supplierStatement(tx: Executor, tenantId: string, supplierId: string, limit = 500): Promise<StatementLine[]> {
  return rowsOf<StatementLine>(
    await tx.execute(sql`
      select id, occurred_at, entry_type, memo, reference_type, reference_id, debit, credit,
        sum(credit - debit) over (order by occurred_at, created_at, id rows unbounded preceding)::numeric(14,2) as running_balance
      from supplier_ledger_entries
      where tenant_id = ${tenantId} and supplier_id = ${supplierId}
      order by occurred_at desc, created_at desc, id desc
      limit ${limit}`),
  );
}

export type AgeingRow = {
  party_id: string;
  name: string;
  phone: string | null;
  balance: string;
  current: string;
  d31_60: string;
  d61_90: string;
  d90_plus: string;
  oldest_open_at: string | null;
};

/**
 * Receivables ageing using FIFO allocation: credits settle the oldest debits
 * first; the unsettled remainder of each debit is bucketed by its age.
 */
export async function receivablesAgeing(tx: Executor, tenantId: string): Promise<AgeingRow[]> {
  return rowsOf<AgeingRow>(
    await tx.execute(sql`
      with d as (
        select customer_id, occurred_at, debit,
          sum(debit) over (partition by customer_id order by occurred_at, id) as cum_debit
        from customer_ledger_entries where tenant_id = ${tenantId} and debit > 0
      ), c as (
        select customer_id, sum(credit) as total_credit from customer_ledger_entries where tenant_id = ${tenantId} group by customer_id
      ), open_items as (
        select d.customer_id, d.occurred_at,
          least(d.debit, greatest(d.cum_debit - coalesce(c.total_credit, 0), 0)) as open_amount
        from d left join c on c.customer_id = d.customer_id
      ), agg as (
        select customer_id,
          sum(open_amount) as balance,
          sum(open_amount) filter (where occurred_at > now() - interval '30 days') as current,
          sum(open_amount) filter (where occurred_at <= now() - interval '30 days' and occurred_at > now() - interval '60 days') as d31_60,
          sum(open_amount) filter (where occurred_at <= now() - interval '60 days' and occurred_at > now() - interval '90 days') as d61_90,
          sum(open_amount) filter (where occurred_at <= now() - interval '90 days') as d90_plus,
          min(occurred_at) filter (where open_amount > 0) as oldest_open_at
        from open_items group by customer_id
      )
      select cu.id as party_id, cu.name, cu.phone,
        coalesce(a.balance,0)::numeric(14,2) as balance, coalesce(a.current,0)::numeric(14,2) as current,
        coalesce(a.d31_60,0)::numeric(14,2) as d31_60, coalesce(a.d61_90,0)::numeric(14,2) as d61_90,
        coalesce(a.d90_plus,0)::numeric(14,2) as d90_plus, a.oldest_open_at
      from agg a join customers cu on cu.id = a.customer_id
      where a.balance > 0
      order by a.balance desc`),
  );
}

export async function payablesAgeing(tx: Executor, tenantId: string): Promise<AgeingRow[]> {
  return rowsOf<AgeingRow>(
    await tx.execute(sql`
      with cr as (
        select supplier_id, occurred_at, credit,
          sum(credit) over (partition by supplier_id order by occurred_at, id) as cum_credit
        from supplier_ledger_entries where tenant_id = ${tenantId} and credit > 0
      ), dr as (
        select supplier_id, sum(debit) as total_debit from supplier_ledger_entries where tenant_id = ${tenantId} group by supplier_id
      ), open_items as (
        select cr.supplier_id, cr.occurred_at,
          least(cr.credit, greatest(cr.cum_credit - coalesce(dr.total_debit, 0), 0)) as open_amount
        from cr left join dr on dr.supplier_id = cr.supplier_id
      ), agg as (
        select supplier_id,
          sum(open_amount) as balance,
          sum(open_amount) filter (where occurred_at > now() - interval '30 days') as current,
          sum(open_amount) filter (where occurred_at <= now() - interval '30 days' and occurred_at > now() - interval '60 days') as d31_60,
          sum(open_amount) filter (where occurred_at <= now() - interval '60 days' and occurred_at > now() - interval '90 days') as d61_90,
          sum(open_amount) filter (where occurred_at <= now() - interval '90 days') as d90_plus,
          min(occurred_at) filter (where open_amount > 0) as oldest_open_at
        from open_items group by supplier_id
      )
      select s.id as party_id, s.name, s.phone,
        coalesce(a.balance,0)::numeric(14,2) as balance, coalesce(a.current,0)::numeric(14,2) as current,
        coalesce(a.d31_60,0)::numeric(14,2) as d31_60, coalesce(a.d61_90,0)::numeric(14,2) as d61_90,
        coalesce(a.d90_plus,0)::numeric(14,2) as d90_plus, a.oldest_open_at
      from agg a join suppliers s on s.id = a.supplier_id
      where a.balance > 0
      order by a.balance desc`),
  );
}
