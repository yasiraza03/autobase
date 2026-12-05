import "server-only";
import { sql } from "drizzle-orm";
import { rowsOf, type Executor } from "@/db/client";
import type { ServiceContext } from "@/server/authz";
import { receivablesAgeing } from "../finance/ledger";

export { deadStock, replenishment, runningLow, salesKpis } from "../reports/service";

export async function receivablesAgeingSafe(tx: Executor, ctx: ServiceContext) {
  return receivablesAgeing(tx, ctx.tenantId);
}

/** Customers whose name contains `name`, with what they owe (positive) or have in credit (negative). */
export async function customersByName(tx: Executor, ctx: ServiceContext, name: string) {
  return rowsOf<{ id: string; name: string; phone: string | null; balance: string }>(
    await tx.execute(sql`
      select c.id, c.name, c.phone,
        coalesce((select sum(debit - credit) from customer_ledger_entries l where l.customer_id = c.id), 0)::numeric(14,2) as balance
      from customers c
      where c.tenant_id = ${ctx.tenantId} and c.is_active and c.name ilike ${"%" + name.replace(/[%_\\]/g, (m) => `\\${m}`) + "%"}
      order by (lower(c.name) = lower(${name})) desc, c.name
      limit 6`),
  );
}
