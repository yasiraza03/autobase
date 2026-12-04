import "server-only";
import type { ActionState } from "./action";
import { tenantAction } from "./tenant-action";
import { inviteMember, sendInviteEmail } from "./modules/tenants/service";

/** Create an invitation, then email it once the transaction has committed. */
export async function inviteFromForm(form: FormData): Promise<ActionState> {
  const out: { mail?: Parameters<typeof sendInviteEmail>[0]; token?: string } = {};
  const state = await tenantAction("team.manage", async (tx, ctx) => {
    const r = await inviteMember(tx, { ...ctx, inviterName: ctx.user.fullName, tenantName: ctx.settings.name }, { email: form.get("email"), role: form.get("role") });
    out.mail = r.mail;
    out.token = r.token;
    return { message: `Invitation sent to ${r.mail.to}. It expires in 7 days.` };
  });
  if (state.ok && out.mail && out.token) await sendInviteEmail(out.mail, out.token);
  return state;
}
