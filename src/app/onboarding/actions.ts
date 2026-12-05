"use server";

import { msg } from "@/i18n/msg";
import { redirect } from "next/navigation";
import { runAction, type ActionState } from "@/server/action";
import { getSession } from "@/server/context";
import { setActiveTenant } from "@/server/auth/sessions";
import { bool, str, tenantAction, tenantVoid } from "@/server/tenant-action";
import { advanceOnboarding, completeOnboarding, createBusiness, createPaymentMethod, saveBusinessConfig, saveBusinessDetails, togglePaymentMethod } from "@/server/modules/tenants/service";
import { inviteFromForm } from "@/server/team-invite";
import { UnauthenticatedError } from "@/lib/errors";

export async function createBusinessAction(_: ActionState, form: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    const session = await getSession();
    if (!session?.user.emailVerifiedAt) throw new UnauthenticatedError();
    const tenant = await createBusiness(session.user.id, { name: form.get("name"), businessType: form.get("businessType") });
    await setActiveTenant(session.sessionId, tenant.id);
  });
  if (!state.ok) return state;
  redirect("/onboarding?step=details");
}

export async function saveDetailsAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction(undefined, async (tx, ctx) => {
    await saveBusinessDetails(tx, ctx, {
      ownerName: form.get("ownerName"),
      phone: form.get("phone"),
      country: str(form, "country") ?? "PK",
      city: form.get("city"),
      address: str(form, "address"),
      currency: str(form, "currency") ?? "PKR",
      locale: str(form, "locale") ?? "en",
      timezone: str(form, "timezone") ?? "Asia/Karachi",
    });
    return { redirect: "/onboarding?step=configuration" };
  });
}

export async function saveConfigAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction(undefined, async (tx, ctx) => {
    await saveBusinessConfig(tx, ctx, {
      pricingMode: form.get("pricingMode"),
      businessHours: str(form, "businessHours"),
      warehouseName: form.get("warehouseName"),
      allowNegativeStock: bool(form, "allowNegativeStock"),
      defaultTaxPercent: str(form, "defaultTaxPercent") ?? "0",
      receiptHeader: str(form, "receiptHeader"),
      receiptFooter: str(form, "receiptFooter"),
    });
    return { redirect: "/onboarding?step=payments" };
  });
}

export async function addPaymentMethodAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("settings.manage", async (tx, ctx) => {
    await createPaymentMethod(tx, ctx, { name: form.get("name"), kind: form.get("kind") });
    return { message: msg("Payment option added.") };
  });
}

export async function togglePaymentMethodAction(form: FormData): Promise<void> {
  await tenantVoid("settings.manage", async (tx, ctx) => {
    await togglePaymentMethod(tx, ctx, String(form.get("id")), form.get("active") === "true");
  });
}

export async function finishPaymentsAction(): Promise<void> {
  await tenantVoid("settings.manage", async (tx, ctx) => {
    await advanceOnboarding(tx, ctx, 4);
    return { redirect: "/onboarding?step=team" };
  });
}

export async function inviteAction(_: ActionState, form: FormData): Promise<ActionState> {
  return inviteFromForm(form);
}

export async function finishTeamAction(): Promise<void> {
  await tenantVoid("settings.manage", async (tx, ctx) => {
    await advanceOnboarding(tx, ctx, 5);
    return { redirect: "/onboarding?step=checklist" };
  });
}

export async function completeOnboardingAction(): Promise<void> {
  await tenantVoid("settings.manage", async (tx, ctx) => {
    await completeOnboarding(tx, ctx);
    return { redirect: "/dashboard?welcome=1" };
  });
}
