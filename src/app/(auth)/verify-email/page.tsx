import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck, MailX, Mail } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input } from "@/components/ui/field";
import { ButtonLink } from "@/components/ui/button";
import { AuthHeading } from "@/components/auth/auth-heading";
import { getRequestMeta } from "@/server/context";
import { verifyEmail } from "@/server/auth/service";
import { devMailboxEnabled } from "@/server/mail";
import { resendVerificationAction } from "../actions";

export const metadata: Metadata = { title: "Confirm your email" };

function Glyph({ icon: Icon, tone }: { icon: typeof Mail; tone: "accent" | "success" | "danger" }) {
  const cls = tone === "success" ? "bg-success-soft text-success" : tone === "danger" ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent";
  return <span className={`mb-6 flex h-14 w-14 items-center justify-center rounded-full ${cls}`}><Icon className="h-6 w-6" aria-hidden /></span>;
}

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : null;
  const email = typeof sp.email === "string" ? sp.email : "";

  if (token) {
    const ok = await verifyEmail(token, await getRequestMeta());
    return ok ? (
      <div>
        <Glyph icon={MailCheck} tone="success" />
        <AuthHeading kicker="Email confirmed" title="You're in.">
          Your login is ready. Sign in and we&apos;ll set up your shop together. It takes about five minutes.
        </AuthHeading>
        <ButtonLink href="/login?verified=1" variant="primary" size="lg" className="mt-8 w-full">Continue to sign in</ButtonLink>
      </div>
    ) : (
      <div>
        <Glyph icon={MailX} tone="danger" />
        <AuthHeading kicker="Link not working" title="That link has expired">
          It may be old, already used, or copied incompletely. Ask for a fresh one below.
        </AuthHeading>
        <ResendForm email={email} />
      </div>
    );
  }

  return (
    <div>
      <Glyph icon={Mail} tone="accent" />
      <AuthHeading kicker="One more step" title="Check your inbox">
        {email ? <>We sent a link to <b className="text-fg">{email}</b>.</> : "We sent you a link."} Open it to confirm your email. It works for 48 hours. Can&apos;t see it? Check spam.
      </AuthHeading>
      {devMailboxEnabled() ? (
        <p className="mt-4 rounded-md border border-dashed border-border-strong px-3 py-2 text-[13.5px] text-muted">
          Running locally: emails aren&apos;t sent. Open the <Link href="/dev/mailbox" className="font-medium text-accent hover:underline">dev mailbox</Link>.
        </p>
      ) : null}
      <ResendForm email={email} />
    </div>
  );
}

function ResendForm({ email }: { email: string }) {
  return (
    <ActionForm action={resendVerificationAction} className="mt-10 space-y-4 border-t border-border pt-6">
      <Field label="Didn't get it? Send it again to" name="email">
        <Input id="email" name="email" type="email" defaultValue={email} required />
      </Field>
      <SubmitButton variant="secondary" size="lg" className="w-full" pendingLabel="Sending…">Send the link again</SubmitButton>
    </ActionForm>
  );
}
