import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";
import { requireTenant } from "@/server/context";
import { listPaymentMethods } from "@/server/modules/tenants/service";
import { addPaymentMethodAction, togglePaymentMethodAction } from "@/app/onboarding/actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Payment methods") };
}

const KINDS: Record<string, string> = { cash: msg("Cash"), bank: msg("Bank transfer"), wallet: msg("Mobile wallet"), card: msg("Card"), cheque: msg("Cheque"), other: msg("Other") };

export default async function PaymentMethodsPage() {
  const ctx = await requireTenant("settings.manage");
  const t = await getT();
  const methods = await pageData(ctx, (tx) => listPaymentMethods(tx, ctx, false));
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title={t("Payment methods")} description={t("Shown at the POS and when recording payments. Disabled methods stay in history but can't be used for new payments.")} />
        <ul className="divide-y divide-border">
          {methods.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="flex items-center gap-2"><span className={m.isActive ? "font-medium" : "text-muted line-through"}>{m.name}</span><Badge>{KINDS[m.kind] ? t(KINDS[m.kind]) : m.kind}</Badge></span>
              <form action={togglePaymentMethodAction}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="active" value={m.isActive ? "false" : "true"} />
                <Button type="submit" size="sm" variant="ghost">{m.isActive ? t("Disable") : t("Enable")}</Button>
              </form>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader title={t("Add a method")} description={t("e.g. JazzCash, Easypaisa, Meezan Bank, HBL.")} />
        <CardBody>
          <ActionForm action={addPaymentMethodAction} resetOnSuccess className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
            <Field label={t("Name")} name="name"><Input id="name" name="name" required /></Field>
            <Field label={t("Type")} name="kind"><Select id="kind" name="kind" defaultValue="wallet">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select></Field>
            <SubmitButton>{t("Add")}</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
