"use server";

import { redirect } from "next/navigation";
import { withTenant } from "@/db/tenant";
import { requireTenantForAction } from "@/server/context";
import { tenantVoid } from "@/server/tenant-action";
import { markRead } from "@/server/modules/notifications/service";

export async function markAllReadAction() {
  await tenantVoid(undefined, async (tx, ctx) => {
    await markRead(tx, ctx);
    return {};
  });
}

/** Mark one notification read, then follow its link (only same-site paths). */
export async function openNotificationAction(form: FormData) {
  const ctx = await requireTenantForAction();
  const id = String(form.get("id"));
  const link = String(form.get("link") ?? "");
  await withTenant(ctx, (tx) => markRead(tx, ctx, id));
  redirect(link.startsWith("/") && !link.startsWith("//") ? link : "/notifications");
}
