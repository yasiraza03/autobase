import type { Metadata } from "next";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { DescList } from "@/components/ui/misc";
import { formatDate } from "@/lib/dates";
import { requireTenant } from "@/server/context";
import { ROLE_LABELS } from "@/server/permissions";
import { saveProfileAction } from "../actions";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const ctx = await requireTenant();
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Your profile" />
        <CardBody>
          <ActionForm action={saveProfileAction} className="grid max-w-md gap-3">
            <Field label="Full name" name="fullName"><Input id="fullName" name="fullName" defaultValue={ctx.user.fullName} required /></Field>
            <Field label="Email" name="email" hint="Contact support to change your sign-in email."><Input id="email" value={ctx.user.email} disabled readOnly /></Field>
            <div><SubmitButton pendingLabel="Saving…">Save</SubmitButton></div>
          </ActionForm>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Your businesses" />
        <CardBody>
          <DescList items={ctx.memberships.map((m) => ({ label: m.name, value: `${ROLE_LABELS[m.role]}${m.tenantId === ctx.tenantId ? " · current" : ""}` }))} />
          <p className="mt-3 text-xs text-subtle">Email verified {formatDate(ctx.user.emailVerifiedAt, ctx.settings.timezone)}.</p>
        </CardBody>
      </Card>
    </div>
  );
}
