import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/misc";
import { AuthHeading } from "@/components/auth/auth-heading";
import { PasswordInput } from "@/components/auth/password-input";
import { getSession } from "@/server/context";
import { getT } from "@/i18n/server";
import { loginAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Sign in") };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const t = await getT();
  const session = await getSession();
  if (session?.user.emailVerifiedAt) redirect("/dashboard");
  const next = typeof sp.next === "string" ? sp.next : "";
  return (
    <div>
      <AuthHeading kicker={t("Welcome back")} title={t("Sign in to your shop")}>
        {t("Enter your email and password.")} {t("New here?")} <Link href="/register" className="font-medium text-accent hover:underline">{t("Set up your shop")}</Link>
      </AuthHeading>
      <div className="mt-6 space-y-3 empty:hidden">
        {sp.reset ? <Notice tone="success">{t("Password changed. Please sign in again with your new password.")}</Notice> : null}
        {sp.signedOut === "all" ? <Notice tone="info">{t("You are now signed out on all your devices.")}</Notice> : null}
      </div>
      <ActionForm action={loginAction} className="mt-8 space-y-5">
        <input type="hidden" name="next" value={next} />
        <Field label={t("Email")} name="email">
          <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@yourshop.pk" required autoFocus />
        </Field>
        <Field
          htmlFor="password"
          label={<span className="flex w-full justify-between">{t("Password")} <Link href="/forgot-password" className="font-normal text-accent hover:underline">{t("Forgot password?")}</Link></span>}
          name="password"
        >
          <PasswordInput id="password" name="password" autoComplete="current-password" required />
        </Field>
        <Checkbox name="remember" label={t("Keep me signed in on this device")} hint={t("For 30 days. Don't tick this on a computer other people use.")} />
        <SubmitButton size="lg" className="w-full" pendingLabel={t("Signing in…")}>{t("Sign in")}</SubmitButton>
      </ActionForm>
    </div>
  );
}
