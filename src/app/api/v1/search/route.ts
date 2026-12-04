import type { NextRequest } from "next/server";
import { withTenant } from "@/db/tenant";
import { handle, ok } from "@/server/http";
import { requireTenantForAction } from "@/server/context";
import { globalSearch } from "@/server/modules/search/global";

/** GET /api/v1/search?q= — permission-filtered global search for the signed-in user. */
export const GET = handle(async (req: NextRequest) => {
  const ctx = await requireTenantForAction();
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 100);
  const results = await withTenant(ctx, (tx) => globalSearch(tx, ctx, q));
  return ok(results);
});
