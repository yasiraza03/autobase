import type { Metadata } from "next";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { DescList } from "@/components/ui/misc";
import { LocaleSwitch } from "@/components/shell/locale-switch";
import { formatDate } from "@/lib/dates";
import { getT } from "@/i18n/server";
import { requireTenant } from "@/server/context";
import { ROLE_LABELS } from "@/server/permissions";
import { saveProfileAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Profile") };
}

export default async function ProfilePage() {
  const ctx = await requireTenant();
  const t = await getT();
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title={t("Your profile")} />
        <CardBody>
          <ActionForm action={saveProfileAction} className="grid max-w-md gap-3">
            <Field label={t("Full name")} name="fullName"><Input id="fullName" name="fullName" defaultValue={ctx.user.fullName} required /></Field>
            <Field label={t("Email")} name="email" hint={t("Contact support to change your sign-in email.")}><Input id="email" value={ctx.user.email} disabled readOnly /></Field>
            <div><SubmitButton pendingLabel={t("Saving…")}>{t("Save")}</SubmitButton></div>
          </ActionForm>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("Language")} description={t("Used for the app on this device and for emails we send you.")} />
        <CardBody>
          <LocaleSwitch />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("Your businesses")} />
        <CardBody>
          <DescList items={ctx.memberships.map((m) => ({ label: m.name, value: m.tenantId === ctx.tenantId ? t("{role} · current", { role: t(ROLE_LABELS[m.role]) }) : t(ROLE_LABELS[m.role]) }))} />
          <p className="mt-3 text-xs text-subtle">{t("Email verified {date}.", { date: formatDate(ctx.user.emailVerifiedAt, ctx.settings.timezone) })}</p>
        </CardBody>
      </Card>
    </div>
  );
}
