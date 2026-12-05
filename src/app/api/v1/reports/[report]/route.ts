import type { NextRequest } from "next/server";
import { withTenant } from "@/db/tenant";
import { toCsv } from "@/lib/csv";
import { localDateString, rangeToInstants, resolveRange } from "@/lib/dates";
import { NotFoundError } from "@/lib/errors";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";
import { audit } from "@/server/audit";
import { requireTenantForAction } from "@/server/context";
import { errorResponse } from "@/server/http";
import { cellText, visibleColumns, visibleReports } from "@/server/modules/reports/catalog";

/** GET /api/v1/reports/:report — the same report as on screen, as CSV. Audited. Headers are in the requester's language; data stays as recorded. */
export async function GET(req: NextRequest, rc: RouteContext<"/api/v1/reports/[report]">) {
  try {
    const ctx = await requireTenantForAction("data.export");
    const { report } = await rc.params;
    const def = visibleReports(ctx).find((r) => r.key === report);
    if (!def) throw new NotFoundError(msg("Report not found."));
    const q = req.nextUrl.searchParams;
    const tz = ctx.settings.timezone;
    const range = resolveRange({ range: q.get("range") ?? "30d", from: q.get("from") ?? undefined, to: q.get("to") ?? undefined }, tz);
    const r = { ...rangeToInstants(range, tz), tz };
    const opt = def.options ? (q.get(def.options.name) ?? def.options.default) : "";
    const columns = visibleColumns(ctx, def);
    const rows = await withTenant(ctx, async (tx) => {
      const data = await def.load(tx, ctx, r, def.options?.name === "days" ? { days: Number(opt) } : { dimension: opt });
      await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "report.exported", entityType: "report", summary: `${def.key}${def.ranged ? ` ${range.from}..${range.to}` : ""} (${data.length} rows)` });
      return data;
    });
    const t = await getT();
    const csv = toCsv(columns.map((c) => t(c.label)), rows.map((row) => columns.map((c) => cellText(t, c, row[c.key] ?? ""))));
    const stamp = def.ranged ? `${range.from}_${range.to}` : localDateString(new Date(), tz);
    return new Response("﻿" + csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${def.key}_${stamp}.csv"`, "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
