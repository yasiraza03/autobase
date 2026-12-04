import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { AuthHeading } from "@/components/auth/auth-heading";
import { PasswordInput } from "@/components/auth/password-input";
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
      <AuthHeading kicker="Welcome back" title="Sign in to your shop">
        New here? <Link href="/register" className="font-medium text-accent hover:underline">Set up your shop</Link>
      </AuthHeading>
      <div className="mt-6 space-y-3 empty:hidden">
        {sp.reset ? <Notice tone="success">Password updated, and every other device was signed out. Sign in with your new password.</Notice> : null}
        {sp.verified ? <Notice tone="success">Email confirmed. Sign in to set up your shop.</Notice> : null}
        {sp.signedOut === "all" ? <Notice tone="info">You were signed out on every device.</Notice> : null}
        {sp.unverified ? <Notice tone="warning">Please confirm your email first. <Link className="underline" href="/verify-email?pending=1">Send the link again</Link></Notice> : null}
      </div>
      <ActionForm action={loginAction} className="mt-8 space-y-5">
        <input type="hidden" name="next" value={next} />
        <Field label="Email" name="email">
          <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@yourshop.pk" required autoFocus />
        </Field>
        <Field
          htmlFor="password"
          label={<span className="flex w-full justify-between">Password <Link href="/forgot-password" className="font-normal text-accent hover:underline">Forgot it?</Link></span>}
          name="password"
        >
          <PasswordInput id="password" name="password" autoComplete="current-password" required />
        </Field>
        <Checkbox name="remember" label="Keep me signed in on this device" hint="For 30 days. Leave it off on a shared shop computer." />
        <SubmitButton size="lg" className="w-full" pendingLabel="Signing in…">Sign in</SubmitButton>
      </ActionForm>
    </div>
  );
}
