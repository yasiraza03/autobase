import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { resetPasswordAction } from "../actions";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  if (!token) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Reset link missing</h1>
        <Notice tone="warning">Open the link from your email, or <Link className="underline" href="/forgot-password">request a new one</Link>.</Notice>
      </div>
    );
  }
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
      <p className="mt-1 text-sm text-muted">Every device signed in to your account will be signed out.</p>
      <ActionForm action={resetPasswordAction} className="mt-6 space-y-4">
        <input type="hidden" name="token" value={token} />
        <Field label="New password" name="password" hint="At least 10 characters.">
          <Input id="password" name="password" type="password" autoComplete="new-password" required autoFocus />
        </Field>
        <Field label="Confirm new password" name="confirmPassword">
          <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required />
        </Field>
        <SubmitButton size="lg" className="w-full" pendingLabel="Saving…">Update password</SubmitButton>
      </ActionForm>
    </div>
  );
}
