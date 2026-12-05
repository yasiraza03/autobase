import "server-only";
import type { NextRequest } from "next/server";
import { withTenant } from "@/db/tenant";
import { assertSameOrigin, errorResponse, ok } from "@/server/http";
import { requireTenantForAction } from "@/server/context";
import { AppError, ConflictError, ValidationError } from "@/lib/errors";
import { msg } from "@/i18n/msg";
import { createManaged, getRecord, inviteManaged, listManaged, operateManaged, removeManaged, resourceFor, safeData, updateManaged } from "@/server/modules/manage/service";
import { getLocale } from "@/i18n/server";
import { sendInviteEmail } from "@/server/modules/tenants/service";
import { batchManaged } from "@/server/modules/manage/batch";
import { toCsv } from "@/lib/csv";

export type ManageRouteContext = { params: Promise<{ resource: string; id?: string; operation?: string }> };

export async function bodyOf(req: NextRequest): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 500_000) throw new ValidationError(msg("This request is too large. Save fewer items at once."));
  if (!text.trim()) return {};
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new ValidationError(msg("Please send the details as a JSON object."));
  }
}

export async function batchApi(req: NextRequest, route: ManageRouteContext): Promise<Response> {
  try {
    assertSameOrigin(req);
    const { resource } = await route.params;
    const ctx = await requireTenantForAction(resourceFor(resource).read);
    const body = await bodyOf(req);
    const result = await withTenant(ctx, (tx) => batchManaged(tx, ctx, resource, body));
    if ("records" in result) {
      const rows = result.records as Record<string, unknown>[];
      const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((key) => !["tenantId", "controls", "idempotencyKey"].includes(key));
      return new Response("\uFEFF" + toCsv(headers, rows.map((r) => headers.map((key) => typeof r[key] === "object" && r[key] !== null ? JSON.stringify(r[key]) : r[key]))), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${resource}.csv"`, "Cache-Control": "private, no-store" } });
    }
    return ok(result);
  } catch (error) { return errorResponse(managementError(error)); }
}

export function managementError(error: unknown): unknown {
  let cause = error;
  for (let i = 0; i < 5 && cause && typeof cause === "object"; i++) {
    const value = cause as { code?: string; cause?: unknown };
    if (value.code === "23505") return new ConflictError(msg("A record with these details already exists."));
    if (value.code === "23503") return new ConflictError(msg("This record is still in use. Update the linked records first."));
    if (value.code === "23514" || value.code === "22007" || value.code === "22008" || value.code === "22P02") return new ValidationError(msg("Please check these details and try again."));
    cause = value.cause;
  }
  return error;
}

export async function manageApi(req: NextRequest, route: ManageRouteContext): Promise<Response> {
  try {
    const { resource: key, id, operation } = await route.params;
    const resource = resourceFor(key);
    const ctx = await requireTenantForAction(req.method === "GET" ? resource.read : undefined);
    if (req.method !== "GET") assertSameOrigin(req);
    if (req.method === "GET") {
      const query = Object.fromEntries(req.nextUrl.searchParams);
      const result = await withTenant<unknown>(ctx, (tx) => id ? getRecord(tx, ctx, key, id) : listManaged(tx, ctx, key, query));
      return ok(safeData(ctx, result), { headers: { "Cache-Control": "private, no-store" } });
    }
    const body = await bodyOf(req);
    if ("tenantId" in body && body.tenantId !== ctx.tenantId) throw new ValidationError(msg("These details belong to a different shop."));
    if (key === "team" && req.method === "POST" && !id) {
      const invitation = await withTenant(ctx, (tx) => inviteManaged(tx, { ...ctx, inviterName: ctx.user.fullName }, body));
      let emailSent = true;
      try { await sendInviteEmail(invitation.mail, invitation.token, await getLocale()); }
      catch { emailSent = false; }
      return ok({ id: invitation.invitation.id, email: invitation.invitation.email, role: invitation.invitation.role, emailSent }, { status: 201 });
    }
    const result = await withTenant(ctx, async (tx) => {
      if (operation && id && req.method === "POST") return operateManaged(tx, ctx, key, id, operation, body);
      if (!id && req.method === "POST") return createManaged(tx, ctx, key, body);
      if (id && (req.method === "PATCH" || req.method === "PUT")) return updateManaged(tx, ctx, key, id, body);
      if (id && req.method === "DELETE") return removeManaged(tx, ctx, key, id, typeof body.reason === "string" ? body.reason : undefined);
      throw new AppError("NOT_FOUND", msg("This operation is not available here."), 405);
    });
    return ok(safeData(ctx, result), { status: req.method === "POST" && !id ? 201 : 200, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(managementError(error));
  }
}
