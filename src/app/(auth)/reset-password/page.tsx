import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { AuthHeading } from "@/components/auth/auth-heading";
import { CodeInput } from "@/components/auth/code-input";
import { PasswordInput } from "@/components/auth/password-input";
import { ResendCode } from "@/components/auth/resend-code";
import { devMailboxEnabled } from "@/server/mail";
import { getT } from "@/i18n/server";
import { resendResetCodeAction, resetPasswordAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Choose a new password") };
}

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const sp = await searchParams;
  const t = await getT();
  const email = typeof sp.email === "string" ? sp.email.trim().toLowerCase() : "";
  if (!email) redirect("/forgot-password");
  return (
    <div>
      <AuthHeading kicker={t("Check your email")} title={t("Choose a new password")}>
        {t("If {email} has an account, we've sent it a 6-digit code. It works for 10 minutes.", { email })}
      </AuthHeading>
      {devMailboxEnabled() ? (
        <p className="mt-6 rounded-md border border-dashed border-border-strong px-3 py-2 text-[13.5px] text-muted">
          {t("Running locally without an email service: codes appear in the")} <Link href="/dev/mailbox" target="_blank" className="font-medium text-accent hover:underline">{t("dev mailbox")}</Link>.
        </p>
      ) : null}
      <ActionForm action={resetPasswordAction} className="mt-8 space-y-5">
        <input type="hidden" name="email" value={email} />
        <Field label={t("Code from the email")} name="code">
          <CodeInput />
        </Field>
        <Field label={t("New password")} name="password" htmlFor="password" hint={t("At least 10 characters.")}>
          <PasswordInput id="password" name="password" autoComplete="new-password" required />
        </Field>
        <Field label={t("Type it again")} name="confirmPassword" htmlFor="confirmPassword">
          <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" required />
        </Field>
        <Notice tone="info">{t("For safety, every device signed in to your account will be signed out.")}</Notice>
        <SubmitButton size="lg" className="w-full" pendingLabel={t("Saving…")}>{t("Save new password")}</SubmitButton>
      </ActionForm>
      <div className="mt-10 border-t border-border pt-6">
        <ResendCode action={resendResetCodeAction} email={email} label={t("Send a new code")} />
        <p className="mt-5 text-[13.5px] text-subtle">
          <Link href="/forgot-password" className="font-medium text-accent hover:underline">{t("Use a different email")}</Link>
        </p>
      </div>
    </div>
  );
}
