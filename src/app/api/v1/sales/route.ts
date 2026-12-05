import type { NextRequest } from "next/server";
import { z } from "zod";
import { assertSameOrigin, handle, ok } from "@/server/http";
import { requireTenantForAction } from "@/server/context";
import { createSaleIdempotent } from "@/server/modules/sales/service";
import { ConflictError, ValidationError } from "@/lib/errors";
import { manageApi } from "@/server/manage-api";

export const GET = (req: NextRequest) => manageApi(req, { params: Promise.resolve({ resource: "sales" }) });

/**
 * POST /api/v1/sales — create a sale. Idempotent on `idempotencyKey`: a retry
 * returns the original sale with `replayed: true`. `X-Offline: 1` marks sales
 * that were rung up while offline (the business's offline oversell policy
 * applies and conflicts are flagged instead of rejected).
 */
export const POST = handle(async (req: NextRequest) => {
  assertSameOrigin(req);
  const ctx = await requireTenantForAction("sales.create");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ValidationError("Request body must be JSON.");
  }
  const tenantId = z.object({ tenantId: z.string().uuid().optional() }).safeParse(body);
  if (tenantId.success && tenantId.data.tenantId && tenantId.data.tenantId !== ctx.tenantId) {
    // Queued on this device for another business; never post it into the active one.
    throw new ConflictError("This sale belongs to a different business. Switch to that business to sync it.");
  }
  const origin = req.headers.get("x-offline") === "1" ? "offline" : "online";
  const { sale, replayed } = await createSaleIdempotent(ctx, body, origin);
  return ok({ sale: { id: sale.id, number: sale.number, total: sale.total, paidTotal: sale.paidTotal, stockConflict: sale.stockConflict, origin: sale.origin }, replayed }, { status: replayed ? 200 : 201 });
});
