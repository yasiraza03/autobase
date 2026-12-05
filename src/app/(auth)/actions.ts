"use server";

import { redirect } from "next/navigation";
import { runAction, type ActionState } from "@/server/action";
import { clearSessionCookie, getRequestMeta, getSession, setSessionCookie } from "@/server/context";
import { EmailNotVerifiedError, login, registerUser, requestPasswordReset, resendVerification, resetPassword, verifyEmailCode } from "@/server/auth/service";
import { createSession, invalidateSession, invalidateUserSessions } from "@/server/auth/sessions";
import { acceptPendingInvite, safeNext } from "@/server/auth/post-login";
import { acceptInvitation } from "@/server/modules/tenants/service";
import { isAppError, UnauthenticatedError, ValidationError } from "@/lib/errors";
import { getLocale } from "@/i18n/server";
import { msg } from "@/i18n/msg";

const WRONG_CODE = msg("That code is wrong or has expired. Check the latest email, or send a new code.");
const q = (email: string) => encodeURIComponent(email);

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
        // Right password, unconfirmed email: send a fresh code and ask for it.
        try {
          await resendVerification(err.email, { ...meta, locale: await getLocale() });
        } catch (sendErr) {
          if (!isAppError(sendErr)) throw sendErr;
        }
        destination = `/verify-email?email=${q(err.email)}&from=login`;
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
      { ...meta, inviteToken: invite, locale: await getLocale() },
    );
    email = r.email;
  });
  if (!state.ok) return state;
  redirect(`/verify-email?email=${q(email)}`);
}

/** Check the emailed code; on success the person is signed in and continues to setup. */
export async function verifyCodeAction(_: ActionState, form: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    const meta = await getRequestMeta();
    const userId = await verifyEmailCode({ email: form.get("email"), code: form.get("code") }, meta);
    if (!userId) throw new ValidationError(WRONG_CODE, { code: [WRONG_CODE] });
    const s = await createSession(userId, { persistent: false, ip: meta.ip, userAgent: meta.userAgent });
    await setSessionCookie(s.token, s.expiresAt, false);
    await acceptPendingInvite(userId);
  });
  if (!state.ok) return state;
  redirect("/dashboard");
}

export async function resendVerificationAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await resendVerification(String(form.get("email") ?? ""), { ...(await getRequestMeta()), locale: await getLocale() });
    return { message: msg("If that email still needs confirming, a new code is on its way. It works for 10 minutes.") };
  });
}

export async function forgotPasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const state = await runAction(async () => {
    await requestPasswordReset(email, { ...(await getRequestMeta()), locale: await getLocale() });
  });
  if (!state.ok) return state;
  redirect(`/reset-password?email=${q(email)}`);
}

export async function resendResetCodeAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(async () => {
    await requestPasswordReset(String(form.get("email") ?? ""), { ...(await getRequestMeta()), locale: await getLocale() });
    return { message: msg("If an account exists for that email, a new code is on its way. It works for 10 minutes.") };
  });
}

export async function resetPasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  const state = await runAction(async () => {
    const done = await resetPassword(
      { email: form.get("email"), code: form.get("code"), password: form.get("password"), confirmPassword: form.get("confirmPassword") },
      await getRequestMeta(),
    );
    if (!done) throw new ValidationError(WRONG_CODE, { code: [WRONG_CODE] });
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
