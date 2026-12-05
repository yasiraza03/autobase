import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Mail } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Notice } from "@/components/ui/misc";
import { AuthHeading } from "@/components/auth/auth-heading";
import { CodeInput } from "@/components/auth/code-input";
import { ResendCode } from "@/components/auth/resend-code";
import { getSession } from "@/server/context";
import { getT } from "@/i18n/server";
import { resendVerificationAction, verifyCodeAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Confirm your email") };
}

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const sp = await searchParams;
  const t = await getT();
  const email = typeof sp.email === "string" ? sp.email.trim().toLowerCase() : "";
  const session = await getSession();
  if (session?.user.emailVerifiedAt) redirect("/dashboard");
  if (!email) redirect("/register");

  return (
    <div>
      <span className="mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent"><Mail className="h-6 w-6" aria-hidden /></span>
      <AuthHeading kicker={t("One more step")} title={t("Enter the 6-digit code we emailed to you")}>
        {t("We sent it to")} <b className="text-fg" dir="ltr">{email}</b>. {t("It works for 10 minutes. Not there? Look in Spam or Promotions.")}
      </AuthHeading>
      {sp.from === "login" ? <div className="mt-6"><Notice tone="warning">{t("Please confirm your email first. We've sent you a new code.")}</Notice></div> : null}
      <ActionForm action={verifyCodeAction} className="mt-8 space-y-5">
        <input type="hidden" name="email" value={email} />
        <CodeInput autoFocus />
        <SubmitButton size="lg" className="w-full" pendingLabel={t("Checking…")}>{t("Confirm and continue")}</SubmitButton>
      </ActionForm>
      <div className="mt-10 border-t border-border pt-6">
        <p className="mb-3 text-[14px] text-muted">{t("Didn't get the email?")}</p>
        <ResendCode action={resendVerificationAction} email={email} label={t("Send a new code")} />
        <p className="mt-5 text-[13.5px] text-subtle">
          {t("Wrong email?")} <Link href="/register" className="font-medium text-accent hover:underline">{t("Start again")}</Link>
        </p>
      </div>
    </div>
  );
}
