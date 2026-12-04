import type { Metadata } from "next";
import { Users } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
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
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Invitation not available</h1>
        <Notice tone="warning">This invitation is invalid, expired, revoked or already accepted. Ask the business owner to send a new one.</Notice>
        <ButtonLink href="/login" variant="secondary" className="w-full">Go to sign in</ButtonLink>
      </div>
    );
  }
  const session = await getSession();
  const matches = session && session.user.email.toLowerCase() === inv.email.toLowerCase();
  return (
    <div>
      <Users className="h-10 w-10 text-accent" />
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Join {inv.tenantName}</h1>
      <p className="mt-2 text-sm text-muted">
        You&apos;ve been invited as <b className="text-fg">{ROLE_LABELS[inv.role]}</b> using <b className="text-fg">{inv.email}</b>.
      </p>
      <div className="mt-6 space-y-3">
        {!session ? (
          <>
            <ButtonLink href={`/register?invite=${encodeURIComponent(token)}`} variant="primary" size="lg" className="w-full">Create account and join</ButtonLink>
            <ButtonLink href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} variant="secondary" size="lg" className="w-full">I already have an account</ButtonLink>
          </>
        ) : matches ? (
          <ActionForm action={acceptInviteAction}>
            <input type="hidden" name="token" value={token} />
            <SubmitButton size="lg" className="w-full" pendingLabel="Joining…">Accept invitation</SubmitButton>
          </ActionForm>
        ) : (
          <>
            <Notice tone="warning">You&apos;re signed in as {session.user.email}. Sign out and sign in as {inv.email} to accept.</Notice>
            <form action={logoutAction}><button className="w-full text-sm text-accent hover:underline" type="submit">Sign out</button></form>
          </>
        )}
      </div>
    </div>
  );
}
