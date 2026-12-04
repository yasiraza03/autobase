import type { NextRequest } from "next/server";
import { withTenant } from "@/db/tenant";
import { handle, ok } from "@/server/http";
import { requireTenantForAction } from "@/server/context";
import { listProducts } from "@/server/modules/products/service";

/** GET /api/v1/products/lookup?q= — small product search for pickers. */
export const GET = handle(async (req: NextRequest) => {
  const ctx = await requireTenantForAction("products.view");
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  const r = await withTenant(ctx, (tx) => listProducts(tx, ctx, { q, status: "active", pageSize: 12 }));
  return ok(r.rows.map((p) => ({ id: p.id, sku: p.sku, name: p.name, onHand: p.onHand, retailPrice: p.retailPrice, costPrice: p.costPrice, oemNumber: p.oemNumber })));
});
