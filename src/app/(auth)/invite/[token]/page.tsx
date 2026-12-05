import type { Metadata } from "next";
import { Store } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import { AuthHeading } from "@/components/auth/auth-heading";
import { ROLE_LABELS } from "@/server/permissions";
import { getSession } from "@/server/context";
import { findInvitation } from "@/server/modules/tenants/service";
import { getT } from "@/i18n/server";
import { acceptInviteAction, logoutAction } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Invitation") };
}

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const t = await getT();
  const inv = await findInvitation(token);
  if (!inv) {
    return (
      <div className="space-y-8">
        <AuthHeading kicker={t("Invitation")} title={t("This invitation no longer works")}>
          {t("It may be too old, cancelled, or already used. Ask the shop owner to send you a new one.")}
        </AuthHeading>
        <ButtonLink href="/login" variant="secondary" size="lg" className="w-full">{t("Go to sign in")}</ButtonLink>
      </div>
    );
  }
  const session = await getSession();
  const matches = session && session.user.email.toLowerCase() === inv.email.toLowerCase();
  return (
    <div>
      <AuthHeading kicker={t("You're invited")} title={t("Join {business}", { business: inv.tenantName })}>{t("Check the details below, then join.")}</AuthHeading>
      <div className="mt-6 flex items-center gap-4 rounded-lg border border-border bg-surface p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface-2"><Store className="h-5 w-5" aria-hidden /></span>
        <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-1 text-[14px]">
          <dt className="text-subtle">{t("Your role")}</dt>
          <dd className="font-semibold">{t(ROLE_LABELS[inv.role])}</dd>
          <dt className="text-subtle">{t("Sent to")}</dt>
          <dd className="truncate font-medium" dir="ltr">{inv.email}</dd>
        </dl>
      </div>
      <div className="mt-8 space-y-3">
        {!session ? (
          <>
            <ButtonLink href={`/register?invite=${encodeURIComponent(token)}`} variant="primary" size="lg" className="w-full">{t("Create my login and join")}</ButtonLink>
            <ButtonLink href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} variant="secondary" size="lg" className="w-full">{t("I already have a login")}</ButtonLink>
          </>
        ) : matches ? (
          <ActionForm action={acceptInviteAction}>
            <input type="hidden" name="token" value={token} />
            <SubmitButton size="lg" className="w-full" pendingLabel={t("Joining…")}>{t("Accept and join {business}", { business: inv.tenantName })}</SubmitButton>
          </ActionForm>
        ) : (
          <>
            <Notice tone="warning">{t("You're signed in as {current}, but this invitation is for {email}. Sign out, then sign in with {email}.", { current: session.user.email, email: inv.email })}</Notice>
            <form action={logoutAction}><button className="h-11 w-full rounded-sm border border-border-strong/70 text-[15px] font-medium hover:bg-surface-2" type="submit">{t("Sign out")}</button></form>
          </>
        )}
      </div>
    </div>
  );
}
