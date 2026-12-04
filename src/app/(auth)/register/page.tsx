import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { findInvitation } from "@/server/modules/tenants/service";
import { registerAction } from "../actions";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const sp = await searchParams;
  const invite = typeof sp.invite === "string" ? sp.invite : "";
  const inv = invite ? await findInvitation(invite) : null;
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
      <p className="mt-1 text-sm text-muted">
        Already have one? <Link href="/login" className="font-medium text-accent hover:underline">Sign in</Link>
      </p>
      {inv ? <div className="mt-5"><Notice tone="info">You&apos;re joining <b>{inv.tenantName}</b>. Register with <b>{inv.email}</b> to accept the invitation.</Notice></div> : null}
      <ActionForm action={registerAction} className="mt-6 space-y-4">
        <input type="hidden" name="invite" value={inv ? invite : ""} />
        <Field label="Full name" name="fullName">
          <Input id="fullName" name="fullName" autoComplete="name" required autoFocus />
        </Field>
        <Field label="Email" name="email">
          <Input id="email" name="email" type="email" autoComplete="email" defaultValue={inv?.email} required />
        </Field>
        <Field label="Password" name="password" hint="At least 10 characters. A short sentence works well.">
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
        </Field>
        <Field label="Confirm password" name="confirmPassword">
          <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required />
        </Field>
        <div>
          <Checkbox name="acceptTerms" label="I agree to the terms of service and privacy policy" />
        </div>
        <SubmitButton size="lg" className="w-full" pendingLabel="Creating account…">Create account</SubmitButton>
      </ActionForm>
    </div>
  );
}
