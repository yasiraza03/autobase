import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { getSession } from "@/server/context";
import { loginAction } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const session = await getSession();
  if (session?.user.emailVerifiedAt) redirect("/dashboard");
  const next = typeof sp.next === "string" ? sp.next : "";
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-1 text-sm text-muted">
        New to Autobase? <Link href="/register" className="font-medium text-accent hover:underline">Create an account</Link>
      </p>
      <div className="mt-6 space-y-3">
        {sp.reset ? <Notice tone="success">Password updated. All other sessions were signed out. Sign in with your new password.</Notice> : null}
        {sp.verified ? <Notice tone="success">Email verified. You can sign in now.</Notice> : null}
        {sp.signedOut === "all" ? <Notice tone="info">You were signed out on every device.</Notice> : null}
        {sp.unverified ? <Notice tone="warning">Verify your email address to continue. <Link className="underline" href="/verify-email?pending=1">Resend the link</Link></Notice> : null}
      </div>
      <ActionForm action={loginAction} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <Field label="Email" name="email">
          <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
        </Field>
        <Field label={<span className="flex w-full justify-between">Password <Link href="/forgot-password" className="font-normal text-accent hover:underline">Forgot?</Link></span>} name="password">
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        <Checkbox name="remember" label="Keep me signed in on this device" hint="For 30 days. Leave unchecked on shared computers." />
        <SubmitButton size="lg" className="w-full" pendingLabel="Signing in…">Sign in</SubmitButton>
      </ActionForm>
    </div>
  );
}
