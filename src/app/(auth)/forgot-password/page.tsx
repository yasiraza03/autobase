import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input } from "@/components/ui/field";
import { AuthHeading } from "@/components/auth/auth-heading";
import { getT } from "@/i18n/server";
import { forgotPasswordAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Reset password") };
}

export default async function ForgotPasswordPage() {
  const t = await getT();
  return (
    <div>
      <AuthHeading kicker={t("It happens")} title={t("Forgot your password?")}>
        {t("Enter the email you sign in with. If it has an account, we'll email a 6-digit code to set a new password.")}
      </AuthHeading>
      <ActionForm action={forgotPasswordAction} className="mt-8 space-y-5">
        <Field label={t("Email")} name="email">
          <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@yourshop.pk" required autoFocus />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel={t("Sending…")}>{t("Email me a code")}</SubmitButton>
      </ActionForm>
      <Link href="/login" className="mt-8 inline-flex items-center gap-1.5 text-[14px] font-medium text-accent hover:underline"><ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> {t("Back to sign in")}</Link>
    </div>
  );
}
