import type { NextRequest } from "next/server";
import { withTenant } from "@/db/tenant";
import { handle, ok } from "@/server/http";
import { requireTenantForAction } from "@/server/context";
import { globalSearch } from "@/server/modules/search/global";
import { getT } from "@/i18n/server";

/** GET /api/v1/search?q= — permission-filtered global search for the signed-in user. */
export const GET = handle(async (req: NextRequest) => {
  const ctx = await requireTenantForAction();
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 100);
  const results = await withTenant(ctx, async (tx) => globalSearch(tx, ctx, q, await getT()));
  return ok(results);
});
