"use server";

import { redirect } from "next/navigation";
import { getTenantContextOrNull } from "@/server/context";
import { setActiveTenant } from "@/server/auth/sessions";
import { ForbiddenError, UnauthenticatedError } from "@/lib/errors";

/** Switch the session's active business. Membership is checked server-side. */
export async function switchTenantAction(form: FormData): Promise<void> {
  const ctx = await getTenantContextOrNull();
  if (!ctx) throw new UnauthenticatedError();
  const target = String(form.get("tenantId") ?? "");
  if (!ctx.memberships.some((m) => m.tenantId === target)) throw new ForbiddenError();
  await setActiveTenant(ctx.sessionId, target);
  redirect("/dashboard");
}
