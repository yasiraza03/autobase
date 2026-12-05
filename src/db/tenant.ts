import { sql } from "drizzle-orm";
import { getDb, type Tx } from "./client";

export type TenantScope = { tenantId: string; userId: string | null };

/**
 * Run `fn` inside a transaction scoped to one tenant.
 *
 * The transaction sets `app.tenant_id` and switches to the restricted
 * `autobase_app` role, so PostgreSQL Row-Level Security rejects any read or
 * write of another tenant's rows. Service code still filters by tenant_id
 * explicitly; RLS is the second line of defence.
 */
export async function withTenant<T>(scope: TenantScope, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.tenant_id', ${scope.tenantId}, true), set_config('app.user_id', ${scope.userId ?? ""}, true)`,
    );
    await tx.execute(sql`set local role autobase_app`);
    return fn(tx);
  });
}

/** System-level transaction (auth, onboarding, platform catalog). Bypasses RLS: use sparingly. */
export async function withSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.transaction(fn);
}
