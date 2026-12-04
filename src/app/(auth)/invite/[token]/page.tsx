import type { Metadata } from "next";
import { Store } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import { AuthHeading } from "@/components/auth/auth-heading";
import { ROLE_LABELS } from "@/server/permissions";
import { getSession } from "@/server/context";
import { findInvitation } from "@/server/modules/tenants/service";
import { acceptInviteAction, logoutAction } from "../../actions";

export const metadata: Metadata = { title: "Invitation" };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const inv = await findInvitation(token);
  if (!inv) {
    return (
      <div className="space-y-8">
        <AuthHeading kicker="Invitation" title="This invitation can't be used">
          It may have expired, been cancelled, or already been accepted. Ask the shop owner to send you a new one.
        </AuthHeading>
        <ButtonLink href="/login" variant="secondary" size="lg" className="w-full">Go to sign in</ButtonLink>
      </div>
    );
  }
  const session = await getSession();
  const matches = session && session.user.email.toLowerCase() === inv.email.toLowerCase();
  return (
    <div>
      <AuthHeading kicker="You're invited" title={<>Join {inv.tenantName}</>} />
      <div className="mt-6 flex items-center gap-4 rounded-lg border border-border bg-surface p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface-2"><Store className="h-5 w-5" aria-hidden /></span>
        <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-1 text-[14px]">
          <dt className="text-subtle">Your role</dt>
          <dd className="font-semibold">{ROLE_LABELS[inv.role]}</dd>
          <dt className="text-subtle">For</dt>
          <dd className="truncate font-medium">{inv.email}</dd>
        </dl>
      </div>
      <div className="mt-8 space-y-3">
        {!session ? (
          <>
            <ButtonLink href={`/register?invite=${encodeURIComponent(token)}`} variant="primary" size="lg" className="w-full">Create my login and join</ButtonLink>
            <ButtonLink href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} variant="secondary" size="lg" className="w-full">I already have a login</ButtonLink>
          </>
        ) : matches ? (
          <ActionForm action={acceptInviteAction}>
            <input type="hidden" name="token" value={token} />
            <SubmitButton size="lg" className="w-full" pendingLabel="Joining…">Accept and join {inv.tenantName}</SubmitButton>
          </ActionForm>
        ) : (
          <>
            <Notice tone="warning">You&apos;re signed in as {session.user.email}. This invitation is for {inv.email}. Sign out, then sign in with that email.</Notice>
            <form action={logoutAction}><button className="h-11 w-full rounded-sm border border-border-strong/70 text-[15px] font-medium hover:bg-surface-2" type="submit">Sign out</button></form>
          </>
        )}
      </div>
    </div>
  );
}
