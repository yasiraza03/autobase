"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { ValidationError } from "@/lib/errors";
import { msg } from "@/i18n/msg";
import { runAction, type ActionState } from "@/server/action";
import { getRequestMeta, requireTenantForAction } from "@/server/context";
import { bool, str, tenantAction, tenantVoid } from "@/server/tenant-action";
import { inviteFromForm, resendInviteFromForm } from "@/server/team-invite";
import { changePassword } from "@/server/auth/service";
import { invalidateUserSessions } from "@/server/auth/sessions";
import type { Role } from "@/server/permissions";
import { revokeOwnSession, updateProfile } from "@/server/modules/account/service";
import { changeMemberRole, createBranchWithWarehouse, createWarehouse, revokeInvitation, setMemberStatus, updateTenantSettings } from "@/server/modules/tenants/service";

export async function saveBusinessAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("settings.manage", async (tx, ctx) => {
    await updateTenantSettings(tx, ctx, {
      name: form.get("name"),
      ownerName: form.get("ownerName"),
      phone: form.get("phone"),
      country: str(form, "country") ?? "PK",
      city: form.get("city"),
      address: str(form, "address"),
      currency: str(form, "currency") ?? "PKR",
      locale: str(form, "locale") ?? "en",
      timezone: str(form, "timezone") ?? "Asia/Karachi",
      pricingMode: form.get("pricingMode"),
      businessHours: str(form, "businessHours"),
      allowNegativeStock: bool(form, "allowNegativeStock"),
      allowOfflineOversell: bool(form, "allowOfflineOversell"),
      defaultTaxPercent: str(form, "defaultTaxPercent") ?? "0",
      receiptHeader: str(form, "receiptHeader"),
      receiptFooter: str(form, "receiptFooter"),
    });
    return { message: msg("Settings saved.") };
  });
}

export async function inviteMemberAction(_: ActionState, form: FormData): Promise<ActionState> {
  return inviteFromForm(form);
}

export async function resendInviteAction(_: ActionState, form: FormData): Promise<ActionState> {
  return resendInviteFromForm(form);
}

export async function revokeInviteAction(form: FormData) {
  await tenantVoid("team.manage", async (tx, ctx) => {
    await revokeInvitation(tx, ctx, String(form.get("id")));
    return {};
  });
}

export async function changeRoleAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("team.manage", async (tx, ctx) => {
    await changeMemberRole(tx, ctx, String(form.get("memberId")), String(form.get("role")) as Role);
    return { message: msg("Role updated.") };
  });
}

export async function memberStatusAction(form: FormData) {
  await tenantVoid("team.manage", async (tx, ctx) => {
    await setMemberStatus(tx, ctx, String(form.get("memberId")), form.get("status") === "active" ? "active" : "disabled");
    return {};
  });
}

export async function createBranchAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("settings.manage", async (tx, ctx) => {
    await createBranchWithWarehouse(tx, ctx, { branchName: form.get("branchName"), warehouseName: form.get("warehouseName"), address: str(form, "address") });
    return { message: msg("Branch added.") };
  });
}

export async function createWarehouseAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("settings.manage", async (tx, ctx) => {
    await createWarehouse(tx, ctx, { branchId: form.get("branchId"), name: form.get("name"), code: str(form, "code") });
    return { message: msg("Warehouse added.") };
  });
}

export async function saveProfileAction(_: ActionState, form: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    const ctx = await requireTenantForAction();
    await updateProfile(ctx.userId, { fullName: form.get("fullName") });
    return { message: msg("Profile saved.") };
  });
  if (state.ok) refresh();
  return state;
}

export async function changePasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    const ctx = await requireTenantForAction();
    const next = String(form.get("newPassword") ?? "");
    if (next !== String(form.get("confirmPassword") ?? "")) throw new ValidationError(msg("Passwords don't match."), { confirmPassword: [msg("Passwords don't match.")] });
    await changePassword(ctx.userId, String(form.get("currentPassword") ?? ""), next, ctx.sessionId, await getRequestMeta());
    return { message: msg("Password changed. Your other sessions were signed out.") };
  });
}

export async function revokeSessionAction(form: FormData) {
  const ctx = await requireTenantForAction();
  await revokeOwnSession(ctx.userId, String(form.get("sessionId")));
  refresh();
}

export async function signOutOtherSessionsAction() {
  const ctx = await requireTenantForAction();
  await invalidateUserSessions(ctx.userId, ctx.sessionId);
  redirect("/settings/security?others=1");
}
