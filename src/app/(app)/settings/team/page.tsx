import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDate } from "@/lib/dates";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";
import { requireTenant } from "@/server/context";
import { assignableRoles, ROLE_LABELS, type Role } from "@/server/permissions";
import { listTeam } from "@/server/modules/tenants/service";
import { changeRoleAction, inviteMemberAction, memberStatusAction, resendInviteAction, revokeInviteAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Team") };
}

const ROLE_HINTS: Record<Role, string> = {
  owner: msg("Everything, including billing and deleting the business."),
  admin: msg("Everything except managing owners."),
  manager: msg("Runs the shop: sales, purchasing, stock, reports. No team or settings."),
  inventory_manager: msg("Products, stock, transfers, counts, receiving."),
  salesperson: msg("POS, customers and parts lookup."),
  cashier: msg("POS only."),
  accountant: msg("Reports, subledgers, payments and expenses."),
  viewer: msg("Read-only."),
};

export default async function TeamPage() {
  const ctx = await requireTenant("team.manage");
  const t = await getT();
  const { members, invites } = await pageData(ctx, (tx) => listTeam(tx, ctx));
  const roles = assignableRoles(ctx.role);
  const tz = ctx.settings.timezone;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title={t("Members")} description={t("Each person signs in with their own account. Roles decide what they can see and do.")} />
        <Table resource="team">
          <THead><Tr><Th>{t("Name")}</Th><Th>{t("Role")}</Th><Th>{t("Status")}</Th><Th>{t("Joined")}</Th><Th /></Tr></THead>
          <TBody>
            {members.map((m) => {
              const self = m.userId === ctx.userId;
              const editable = !self && (m.role !== "owner" || ctx.role === "owner") && roles.includes(m.role);
              return (
                <Tr key={m.id} recordId={m.id} href={`/manage/team?id=${m.id}`}>
                  <Td><div className="font-medium">{m.fullName}{self ? <span className="ms-1 text-xs text-subtle">{t("(you)")}</span> : null}</div><div className="text-xs text-subtle">{m.email}</div></Td>
                  <Td>
                    {editable ? (
                      <ActionForm action={changeRoleAction} showSuccess={false} className="flex items-center gap-2">
                        <input type="hidden" name="memberId" value={m.id} />
                        <Select name="role" defaultValue={m.role} className="h-8 w-auto text-xs" aria-label={t("Role for {name}", { name: m.fullName })}>{roles.map((r) => <option key={r} value={r}>{t(ROLE_LABELS[r])}</option>)}</Select>
                        <SubmitButton size="sm" variant="ghost">{t("Save")}</SubmitButton>
                      </ActionForm>
                    ) : <Badge>{t(ROLE_LABELS[m.role])}</Badge>}
                  </Td>
                  <Td><Badge tone={m.status === "active" ? "success" : "neutral"}>{m.status === "active" ? t("Active") : m.status === "disabled" ? t("Disabled") : m.status}</Badge></Td>
                  <Td className="text-xs text-muted">{formatDate(m.createdAt, tz)}</Td>
                  <Td className="text-end">
                    {editable ? (
                      <form action={memberStatusAction}>
                        <input type="hidden" name="memberId" value={m.id} />
                        <input type="hidden" name="status" value={m.status === "active" ? "disabled" : "active"} />
                        <Button type="submit" size="sm" variant={m.status === "active" ? "ghost" : "secondary"}>{m.status === "active" ? t("Disable") : t("Re-enable")}</Button>
                      </form>
                    ) : null}
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      </Card>
      {invites.length ? (
        <Card>
          <CardHeader title={t("Pending invitations")} />
          <ul className="divide-y divide-border">
            {invites.map((i) => (
              <li key={i.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                <span><span className="font-medium">{i.email}</span> <Badge>{t(ROLE_LABELS[i.role])}</Badge> <span className="text-xs text-subtle">{t("expires {date}", { date: formatDate(i.expiresAt, tz) })}</span></span>
                <span className="flex items-start gap-1">
                  <ActionForm action={resendInviteAction} inlineMessage className="flex flex-col items-end text-end"><input type="hidden" name="id" value={i.id} /><SubmitButton size="sm" variant="ghost" pendingLabel={t("Sending…")}>{t("Resend")}</SubmitButton></ActionForm>
                  <form action={revokeInviteAction}><input type="hidden" name="id" value={i.id} /><Button type="submit" size="sm" variant="ghost">{t("Revoke")}</Button></form>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card>
        <CardHeader title={t("Invite someone")} description={t("They'll get an email link valid for 7 days. If they don't have an account yet, they'll create one.")} />
        <CardBody>
          <ActionForm action={inviteMemberAction} resetOnSuccess className="grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
            <Field label={t("Email")} name="email"><Input id="email" name="email" type="email" required placeholder="staff@example.com" /></Field>
            <Field label={t("Role")} name="role"><Select id="role" name="role" defaultValue="salesperson">{roles.map((r) => <option key={r} value={r}>{t(ROLE_LABELS[r])}</option>)}</Select></Field>
            <SubmitButton pendingLabel={t("Sending…")}>{t("Send invite")}</SubmitButton>
          </ActionForm>
          <dl className="mt-5 grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
            {(Object.keys(ROLE_HINTS) as Role[]).map((r) => <div key={r}><dt className="inline font-medium">{t("{role}:", { role: t(ROLE_LABELS[r]) })}</dt> <dd className="inline text-muted">{t(ROLE_HINTS[r])}</dd></div>)}
          </dl>
        </CardBody>
      </Card>
    </div>
  );
}
