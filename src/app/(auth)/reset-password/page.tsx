import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { AuthHeading } from "@/components/auth/auth-heading";
import { PasswordInput } from "@/components/auth/password-input";
import { resetPasswordAction } from "../actions";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  if (!token) {
    return (
      <div className="space-y-6">
        <AuthHeading kicker="Reset link missing" title="Open the link from your email">
          This page needs the link we emailed you. If you can&apos;t find it, ask for a new one.
        </AuthHeading>
        <ButtonLink href="/forgot-password" variant="primary" size="lg" className="w-full">Send me a new link</ButtonLink>
        <p className="text-[14px]"><Link href="/login" className="font-medium text-accent hover:underline">Back to sign in</Link></p>
      </div>
    );
  }
  return (
    <div>
      <AuthHeading kicker="Almost done" title="Choose a new password" />
      <div className="mt-6"><Notice tone="info">For safety, every device signed in to your account will be signed out.</Notice></div>
      <ActionForm action={resetPasswordAction} className="mt-8 space-y-5">
        <input type="hidden" name="token" value={token} />
        <Field label="New password" name="password" htmlFor="password" hint="At least 10 characters.">
          <PasswordInput id="password" name="password" autoComplete="new-password" required autoFocus />
        </Field>
        <Field label="Type it again" name="confirmPassword" htmlFor="confirmPassword">
          <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" required />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel="Saving…">Save new password</SubmitButton>
      </ActionForm>
    </div>
  );
}
