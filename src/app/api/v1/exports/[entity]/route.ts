import type { NextRequest } from "next/server";
import { withTenant } from "@/db/tenant";
import { errorResponse } from "@/server/http";
import { requireTenantForAction } from "@/server/context";
import { exportCsv } from "@/server/modules/exports/service";

/** GET /api/v1/exports/:entity — CSV download, audited. */
export async function GET(req: NextRequest, rc: RouteContext<"/api/v1/exports/[entity]">) {
  try {
    const ctx = await requireTenantForAction("data.export");
    const { entity } = await rc.params;
    const from = req.nextUrl.searchParams.get("from");
    const to = req.nextUrl.searchParams.get("to");
    const { filename, csv } = await withTenant(ctx, (tx) => exportCsv(tx, ctx, entity, { from: from ? new Date(from) : undefined, to: to ? new Date(to) : undefined }));
    return new Response("﻿" + csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
