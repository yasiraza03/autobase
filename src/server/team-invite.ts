import "server-only";
import type { ActionState } from "./action";
import { tenantAction } from "./tenant-action";
import { inviteMember, sendInviteEmail } from "./modules/tenants/service";
import { getLocale, getT } from "@/i18n/server";

/** Create an invitation, then email it (in the inviter's language) once the transaction has committed. */
export async function inviteFromForm(form: FormData): Promise<ActionState> {
  const out: { mail?: Parameters<typeof sendInviteEmail>[0]; token?: string } = {};
  const state = await tenantAction("team.manage", async (tx, ctx) => {
    const r = await inviteMember(tx, { ...ctx, inviterName: ctx.user.fullName, tenantName: ctx.settings.name }, { email: form.get("email"), role: form.get("role") });
    out.mail = r.mail;
    out.token = r.token;
  });
  if (!state.ok || !out.mail || !out.token) return state;
  const t = await getT();
  try {
    await sendInviteEmail(out.mail, out.token, await getLocale());
    return { ...state, message: t("Invitation sent to {email}. It expires in 7 days.", { email: out.mail.to }) };
  } catch {
    return { ok: false, at: Date.now(), message: t("The invitation was saved, but the email couldn't be sent. Revoke it and invite again in a minute.") };
  }
}
