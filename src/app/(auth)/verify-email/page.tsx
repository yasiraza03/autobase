import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck, XCircle } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input } from "@/components/ui/field";
import { ButtonLink } from "@/components/ui/button";
import { getRequestMeta } from "@/server/context";
import { verifyEmail } from "@/server/auth/service";
import { devMailboxEnabled } from "@/server/mail";
import { resendVerificationAction } from "../actions";

export const metadata: Metadata = { title: "Verify email" };

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : null;
  const email = typeof sp.email === "string" ? sp.email : "";

  if (token) {
    const ok = await verifyEmail(token, await getRequestMeta());
    return ok ? (
      <div className="text-center">
        <MailCheck className="mx-auto h-10 w-10 text-success" />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Email verified</h1>
        <p className="mt-2 text-sm text-muted">Your account is ready. Sign in to set up your business.</p>
        <ButtonLink href="/login?verified=1" variant="primary" size="lg" className="mt-6 w-full">Continue to sign in</ButtonLink>
      </div>
    ) : (
      <div className="text-center">
        <XCircle className="mx-auto h-10 w-10 text-danger" />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Link not valid</h1>
        <p className="mt-2 text-sm text-muted">This verification link is invalid, expired or already used. Request a fresh one below.</p>
        <ResendForm email={email} />
      </div>
    );
  }

  return (
    <div>
      <MailCheck className="h-10 w-10 text-accent" />
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Check your inbox</h1>
      <p className="mt-2 text-sm text-muted">
        {email ? <>We sent a verification link to <b className="text-fg">{email}</b>.</> : "We sent you a verification link."} Open it to activate your account. The link is valid for 48 hours.
      </p>
      {devMailboxEnabled() ? (
        <p className="mt-3 text-sm text-muted">
          Local development: emails are not sent. Open the <Link href="/dev/mailbox" className="font-medium text-accent hover:underline">dev mailbox</Link>.
        </p>
      ) : null}
      <ResendForm email={email} />
    </div>
  );
}

function ResendForm({ email }: { email: string }) {
  return (
    <ActionForm action={resendVerificationAction} className="mt-8 space-y-3 text-left">
      <Field label="Didn't get it? Resend to" name="email">
        <Input id="email" name="email" type="email" defaultValue={email} required />
      </Field>
      <SubmitButton variant="secondary" className="w-full" pendingLabel="Sending…">Resend verification email</SubmitButton>
    </ActionForm>
  );
}
