import type { Metadata } from "next";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { getT } from "@/i18n/server";
import { requireTenant } from "@/server/context";
import { saveBusinessAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Business settings") };
}

export default async function BusinessSettingsPage() {
  const ctx = await requireTenant("settings.manage");
  const tr = await getT();
  const t = ctx.settings;
  return (
    <ActionForm action={saveBusinessAction} className="space-y-6">
      <Card>
        <CardHeader title={tr("Business details")} />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Business name")} name="name" className="sm:col-span-2"><Input id="name" name="name" defaultValue={t.name} required /></Field>
          <Field label={tr("Owner name")} name="ownerName"><Input id="ownerName" name="ownerName" defaultValue={t.ownerName ?? ""} required /></Field>
          <Field label={tr("Phone")} name="phone"><Input id="phone" name="phone" type="tel" defaultValue={t.phone ?? ""} required /></Field>
          <Field label={tr("City")} name="city"><Input id="city" name="city" defaultValue={t.city ?? ""} required /></Field>
          <Field label={tr("Business hours")} name="businessHours"><Input id="businessHours" name="businessHours" defaultValue={t.businessHours ?? ""} placeholder={tr("Mon–Sat 10am–9pm")} /></Field>
          <Field label={tr("Address")} name="address" className="sm:col-span-2"><Textarea id="address" name="address" rows={2} defaultValue={t.address ?? ""} /></Field>
          <Field label={tr("Currency")} name="currency" hint={tr("Prices and reports use this currency.")}><Select id="currency" name="currency" defaultValue={t.currency}><option value="PKR">{tr("PKR — Pakistani rupee")}</option></Select></Field>
          <Field label={tr("Timezone")} name="timezone" hint={tr("Day boundaries in reports follow this timezone.")}><Select id="timezone" name="timezone" defaultValue={t.timezone}><option value="Asia/Karachi">Asia/Karachi (PKT)</option></Select></Field>
          <input type="hidden" name="country" value={t.country ?? "PK"} />
          <Field label={tr("Default language")} name="locale" hint={tr("Your business's main language. Each person can still choose their own language for the app.")}><Select id="locale" name="locale" defaultValue={t.locale ?? "en"}><option value="en">English</option><option value="ur" lang="ur">اردو</option></Select></Field>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={tr("Selling")} />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Price lists")} name="pricingMode"><Select id="pricingMode" name="pricingMode" defaultValue={t.pricingMode}><option value="retail">{tr("Retail only")}</option><option value="wholesale">{tr("Wholesale only")}</option><option value="both">{tr("Retail and wholesale")}</option></Select></Field>
          <Field label={tr("Default tax %")} name="defaultTaxPercent" hint={tr("Applied to new products. 0 if you don't charge sales tax.")}><Input id="defaultTaxPercent" name="defaultTaxPercent" inputMode="decimal" defaultValue={(t.defaultTaxBps / 100).toString()} /></Field>
          <div className="sm:col-span-2 space-y-3">
            <Checkbox name="allowNegativeStock" defaultChecked={t.allowNegativeStock} label={tr("Allow selling more than the stock on hand")} hint={tr("Off: the POS blocks sales that would take stock below zero (online).")} />
            <Checkbox name="allowOfflineOversell" defaultChecked={t.allowOfflineOversell} label={tr("Accept offline sales even if stock ran out meanwhile")} hint={tr("On: the sale is posted and flagged as a stock conflict to review. Off: the server refuses it and it stays on the till device as a failed sale for a manager to review. Either way it is never dropped.")} />
          </div>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={tr("Receipts")} />
        <CardBody className="grid gap-4">
          <Field label={tr("Header")} name="receiptHeader" hint={tr("Shown under your business name, e.g. NTN or address line.")}><Input id="receiptHeader" name="receiptHeader" defaultValue={t.receiptHeader ?? ""} /></Field>
          <Field label={tr("Footer")} name="receiptFooter" hint={tr("e.g. return policy.")}><Textarea id="receiptFooter" name="receiptFooter" rows={2} defaultValue={t.receiptFooter ?? ""} /></Field>
        </CardBody>
      </Card>
      <SubmitButton pendingLabel={tr("Saving…")}>{tr("Save settings")}</SubmitButton>
    </ActionForm>
  );
}
