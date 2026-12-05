import "server-only";
import type { ActionState } from "./action";
import { tenantAction } from "./tenant-action";
import { MailNotConfiguredError } from "./mail";
import { inviteMember, resendInvitation, sendInviteEmail } from "./modules/tenants/service";
import { getLocale, getT } from "@/i18n/server";

type Pending = { mail?: Parameters<typeof sendInviteEmail>[0]; token?: string };

/** Email an invitation (in the inviter's language) once its transaction has committed. */
async function deliverInvite(state: ActionState, out: Pending, resent = false): Promise<ActionState> {
  if (!state.ok || !out.mail || !out.token) return state;
  const t = await getT();
  try {
    await sendInviteEmail(out.mail, out.token, await getLocale());
    const email = out.mail.to;
    return { ...state, message: resent ? t("Sent again. The earlier link no longer works.") : t("Invitation sent to {email}. It expires in 7 days.", { email }) };
  } catch (err) {
    const why =
      err instanceof MailNotConfiguredError
        ? t("Email sending isn't set up on this server yet.")
        : t("The email couldn't be sent just now.");
    return { ok: false, at: Date.now(), message: t("{why} The invitation is saved: use Resend under Pending invitations to try again.", { why }) };
  }
}

export async function inviteFromForm(form: FormData): Promise<ActionState> {
  const out: Pending = {};
  const state = await tenantAction("team.manage", async (tx, ctx) => {
    const r = await inviteMember(tx, { ...ctx, inviterName: ctx.user.fullName, tenantName: ctx.settings.name }, { email: form.get("email"), role: form.get("role") });
    out.mail = r.mail;
    out.token = r.token;
  });
  return deliverInvite(state, out);
}

export async function resendInviteFromForm(form: FormData): Promise<ActionState> {
  const out: Pending = {};
  const state = await tenantAction("team.manage", async (tx, ctx) => {
    const r = await resendInvitation(tx, { ...ctx, inviterName: ctx.user.fullName, tenantName: ctx.settings.name }, String(form.get("id")));
    out.mail = r.mail;
    out.token = r.token;
  });
  return deliverInvite(state, out, true);
}
