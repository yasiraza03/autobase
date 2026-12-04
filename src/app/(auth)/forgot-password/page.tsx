import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input } from "@/components/ui/field";
import { AuthHeading } from "@/components/auth/auth-heading";
import { forgotPasswordAction } from "../actions";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <div>
      <AuthHeading kicker="It happens" title="Forgot your password?">
        Enter the email you sign in with. If it has an account, we&apos;ll send a link to choose a new password. The link works once.
      </AuthHeading>
      <ActionForm action={forgotPasswordAction} className="mt-8 space-y-5">
        <Field label="Email" name="email">
          <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@yourshop.pk" required autoFocus />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel="Sending…">Send me a reset link</SubmitButton>
      </ActionForm>
      <Link href="/login" className="mt-8 inline-flex items-center gap-1.5 text-[14px] font-medium text-accent hover:underline"><ArrowLeft className="h-4 w-4" /> Back to sign in</Link>
    </div>
  );
}
