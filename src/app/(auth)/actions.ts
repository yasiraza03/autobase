"use server";

import { redirect } from "next/navigation";
import { runAction, type ActionState } from "@/server/action";
import { clearSessionCookie, getRequestMeta, getSession, setSessionCookie } from "@/server/context";
import { EmailNotVerifiedError, login, registerUser, requestPasswordReset, resendVerification, resetPassword } from "@/server/auth/service";
import { invalidateSession, invalidateUserSessions } from "@/server/auth/sessions";
import { acceptPendingInvite, safeNext } from "@/server/auth/post-login";
import { acceptInvitation } from "@/server/modules/tenants/service";
import { UnauthenticatedError } from "@/lib/errors";

export async function loginAction(_: ActionState, form: FormData): Promise<ActionState> {
  const email = String(form.get("email") ?? "");
  let destination = "/dashboard";
  const state = await runAction(async () => {
    const meta = await getRequestMeta();
    try {
      const s = await login({ email, password: String(form.get("password") ?? ""), remember: form.get("remember") === "on" }, meta);
      await setSessionCookie(s.token, s.expiresAt, s.persistent);
      await acceptPendingInvite(s.userId);
      destination = safeNext(form.get("next"));
    } catch (err) {
      if (err instanceof EmailNotVerifiedError) {
        destination = `/verify-email?email=${encodeURIComponent(err.email)}&pending=1`;
        return;
      }
      throw err;
    }
  });
  if (!state.ok) return state;
  redirect(destination);
}

export async function registerAction(_: ActionState, form: FormData): Promise<ActionState> {
  let email = "";
  const state = await runAction(async () => {
    const meta = await getRequestMeta();
    const invite = String(form.get("invite") ?? "") || null;
    const r = await registerUser(
      {
        fullName: form.get("fullName"),
        email: form.get("email"),
        password: form.get("password"),
        confirmPassword: form.get("confirmPassword"),
        acceptTerms: form.get("acceptTerms") === "on",
      },
      { ...meta, inviteToken: invite },
    );
    email = r.email;
  });
  if (!state.ok) return state;
  redirect(`/verify-email?email=${encodeURIComponent(email)}&pending=1`);
}

export async function resendVerificationAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await resendVerification(String(form.get("email") ?? ""), await getRequestMeta());
    return { message: "If that account still needs verification, a new link is on its way." };
  });
}

export async function forgotPasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await requestPasswordReset(String(form.get("email") ?? ""), await getRequestMeta());
    return { message: "If an account exists for that email, we've sent a reset link. It is valid for 60 minutes." };
  });
}

export async function resetPasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  let done = false;
  const state = await runAction(async () => {
    done = await resetPassword(
      { token: form.get("token"), password: form.get("password"), confirmPassword: form.get("confirmPassword") },
      await getRequestMeta(),
    );
    if (!done) throw new UnauthenticatedError("This reset link is invalid, expired or already used. Request a new one.");
  });
  if (!state.ok) return state;
  await clearSessionCookie();
  redirect("/login?reset=1");
}

export async function acceptInviteAction(_: ActionState, form: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    const session = await getSession();
    if (!session) throw new UnauthenticatedError();
    await acceptInvitation(String(form.get("token") ?? ""), { id: session.user.id, email: session.user.email });
  });
  if (!state.ok) return state;
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  const session = await getSession();
  if (session) await invalidateSession(session.sessionId);
  await clearSessionCookie();
  redirect("/login");
}

export async function logoutEverywhereAction(): Promise<void> {
  const session = await getSession();
  if (session) await invalidateUserSessions(session.user.id);
  await clearSessionCookie();
  redirect("/login?signedOut=all");
}
