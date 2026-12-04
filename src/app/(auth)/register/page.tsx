import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { AuthHeading } from "@/components/auth/auth-heading";
import { PasswordInput } from "@/components/auth/password-input";
import { findInvitation } from "@/server/modules/tenants/service";
import { registerAction } from "../actions";

export const metadata: Metadata = { title: "Set up your shop" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const sp = await searchParams;
  const invite = typeof sp.invite === "string" ? sp.invite : "";
  const inv = invite ? await findInvitation(invite) : null;
  return (
    <div>
      {inv ? (
        <AuthHeading kicker="You're invited" title={<>Join {inv.tenantName}</>}>
          Create your login with <b className="text-fg">{inv.email}</b> to accept. Already have one? <Link href={`/login?next=${encodeURIComponent(`/invite/${invite}`)}`} className="font-medium text-accent hover:underline">Sign in</Link>
        </AuthHeading>
      ) : (
        <AuthHeading kicker="Start here" title="Set up your shop">
          First your own login. Next you&apos;ll name your shop and add your branch. Already have an account? <Link href="/login" className="font-medium text-accent hover:underline">Sign in</Link>
        </AuthHeading>
      )}
      {inv ? <div className="mt-6"><Notice tone="info">Use the invited email address, <b>{inv.email}</b>, so we can link you to the shop.</Notice></div> : null}
      <ActionForm action={registerAction} className="mt-8 space-y-5">
        <input type="hidden" name="invite" value={inv ? invite : ""} />
        <Field label="Your full name" name="fullName">
          <Input id="fullName" name="fullName" autoComplete="name" placeholder="e.g. Yasir Khan" required autoFocus />
        </Field>
        <Field label="Email" name="email" hint="We'll send a link to confirm it.">
          <Input id="email" name="email" type="email" autoComplete="email" defaultValue={inv?.email} placeholder="you@yourshop.pk" required />
        </Field>
        <Field label="Password" name="password" htmlFor="password" hint="At least 10 characters. A short sentence is easy to remember and hard to guess.">
          <PasswordInput id="password" name="password" autoComplete="new-password" minLength={10} required />
        </Field>
        <Field label="Type the password again" name="confirmPassword" htmlFor="confirmPassword">
          <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" required />
        </Field>
        <Checkbox name="acceptTerms" label="I agree to the terms of service and privacy policy" />
        <SubmitButton size="lg" className="w-full" pendingLabel="Creating your account…">{inv ? "Create login and join" : "Continue"}</SubmitButton>
      </ActionForm>
    </div>
  );
}
