import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { AuthHeading } from "@/components/auth/auth-heading";
import { PasswordInput } from "@/components/auth/password-input";
import { findInvitation } from "@/server/modules/tenants/service";
import { getT } from "@/i18n/server";
import { registerAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Set up your shop") };
}

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const sp = await searchParams;
  const t = await getT();
  const invite = typeof sp.invite === "string" ? sp.invite : "";
  const inv = invite ? await findInvitation(invite) : null;
  return (
    <div>
      {inv ? (
        <AuthHeading kicker={t("You're invited")} title={t("Join {business}", { business: inv.tenantName })}>
          {t("Create your login with {email} to accept.", { email: inv.email })}{" "}
          {t("Already have one?")} <Link href={`/login?next=${encodeURIComponent(`/invite/${invite}`)}`} className="font-medium text-accent hover:underline">{t("Sign in")}</Link>
        </AuthHeading>
      ) : (
        <AuthHeading kicker={t("Start here")} title={t("Set up your shop")}>
          {t("First your own login. We'll email you a 6-digit code to confirm it, then you'll name your shop.")}{" "}
          {t("Already have an account?")} <Link href="/login" className="font-medium text-accent hover:underline">{t("Sign in")}</Link>
        </AuthHeading>
      )}
      {inv ? <div className="mt-6"><Notice tone="info">{t("Use the invited email address, {email}, so we can link you to the shop.", { email: inv.email })}</Notice></div> : null}
      <ActionForm action={registerAction} className="mt-8 space-y-5">
        <input type="hidden" name="invite" value={inv ? invite : ""} />
        <Field label={t("Your full name")} name="fullName">
          <Input id="fullName" name="fullName" autoComplete="name" placeholder={t("e.g. Yasir Khan")} required autoFocus />
        </Field>
        <Field label={t("Email")} name="email" hint={t("We'll send a code to this address.")}>
          <Input id="email" name="email" type="email" autoComplete="email" defaultValue={inv?.email} placeholder="you@yourshop.pk" required />
        </Field>
        <Field label={t("Password")} name="password" htmlFor="password" hint={t("At least 10 characters. A short sentence is easy to remember and hard to guess.")}>
          <PasswordInput id="password" name="password" autoComplete="new-password" minLength={10} required />
        </Field>
        <Field label={t("Type the password again")} name="confirmPassword" htmlFor="confirmPassword">
          <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" required />
        </Field>
        <Checkbox name="acceptTerms" label={t("I agree to the terms of service and privacy policy")} />
        <SubmitButton size="lg" className="w-full" pendingLabel={t("Creating your account…")}>{inv ? t("Create login and join") : t("Continue")}</SubmitButton>
      </ActionForm>
    </div>
  );
}
