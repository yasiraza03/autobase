import type { NextRequest } from "next/server";
import { asc, eq } from "drizzle-orm";
import { withTenant } from "@/db/tenant";
import { customers } from "@/db/schema";
import { handle, ok } from "@/server/http";
import { can, requireTenantForAction } from "@/server/context";
import { posCatalog } from "@/server/modules/sales/service";
import { listPaymentMethods } from "@/server/modules/tenants/service";
import { ValidationError } from "@/lib/errors";

/**
 * GET /api/v1/pos/catalog?warehouseId= — everything the POS needs to keep
 * selling offline: active products with stock at the warehouse, payment
 * methods and (if permitted) customers. Cached by the client in IndexedDB.
 */
export const GET = handle(async (req: NextRequest) => {
  const ctx = await requireTenantForAction("sales.create");
  const warehouseId = req.nextUrl.searchParams.get("warehouseId");
  if (!warehouseId) throw new ValidationError("warehouseId is required.");
  const data = await withTenant(ctx, async (tx) => ({
    products: await posCatalog(tx, ctx, warehouseId),
    methods: (await listPaymentMethods(tx, ctx)).map((m) => ({ id: m.id, name: m.name, kind: m.kind })),
    customers: can(ctx, "customers.view")
      ? await tx.select({ id: customers.id, name: customers.name, phone: customers.phone, type: customers.customerType }).from(customers).where(eq(customers.tenantId, ctx.tenantId)).orderBy(asc(customers.name)).limit(5000)
      : [],
  }));
  return ok({ ...data, savedAt: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
});
