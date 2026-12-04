import "server-only";
import { sql } from "drizzle-orm";
import { rowsOf, type Executor } from "@/db/client";

const PREFIX = {
  sale: "INV",
  sale_return: "RET",
  customer_payment: "RCPT",
  purchase_order: "PO",
  goods_receipt: "GRN",
  supplier_payment: "PAY",
  purchase_return: "PRT",
  transfer: "TRF",
  stock_count: "CNT",
} as const;

export type DocKind = keyof typeof PREFIX;

/** Gap-free per-tenant document numbers, allocated inside the caller's transaction. */
export async function nextNumber(tx: Executor, tenantId: string, kind: DocKind): Promise<string> {
  const result = await tx.execute(sql`
    insert into tenant_counters (tenant_id, key, value) values (${tenantId}, ${kind}, 1)
    on conflict (tenant_id, key) do update set value = tenant_counters.value + 1
    returning value
  `);
  const value = Number(rowsOf<{ value: number | string }>(result)[0].value);
  return `${PREFIX[kind]}-${String(value).padStart(6, "0")}`;
}
