import type { Metadata } from "next";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { requireTenant } from "@/server/context";
import { saveBusinessAction } from "../actions";

export const metadata: Metadata = { title: "Business settings" };

export default async function BusinessSettingsPage() {
  const ctx = await requireTenant("settings.manage");
  const t = ctx.settings;
  return (
    <ActionForm action={saveBusinessAction} className="space-y-6">
      <Card>
        <CardHeader title="Business details" />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name" name="name" className="sm:col-span-2"><Input id="name" name="name" defaultValue={t.name} required /></Field>
          <Field label="Owner name" name="ownerName"><Input id="ownerName" name="ownerName" defaultValue={t.ownerName ?? ""} required /></Field>
          <Field label="Phone" name="phone"><Input id="phone" name="phone" type="tel" defaultValue={t.phone ?? ""} required /></Field>
          <Field label="City" name="city"><Input id="city" name="city" defaultValue={t.city ?? ""} required /></Field>
          <Field label="Business hours" name="businessHours"><Input id="businessHours" name="businessHours" defaultValue={t.businessHours ?? ""} placeholder="Mon–Sat 10am–9pm" /></Field>
          <Field label="Address" name="address" className="sm:col-span-2"><Textarea id="address" name="address" rows={2} defaultValue={t.address ?? ""} /></Field>
          <Field label="Currency" name="currency" hint="Prices and reports use this currency."><Select id="currency" name="currency" defaultValue={t.currency}><option value="PKR">PKR — Pakistani rupee</option></Select></Field>
          <Field label="Timezone" name="timezone" hint="Day boundaries in reports follow this timezone."><Select id="timezone" name="timezone" defaultValue={t.timezone}><option value="Asia/Karachi">Asia/Karachi (PKT)</option></Select></Field>
          <input type="hidden" name="country" value={t.country ?? "PK"} />
          <input type="hidden" name="locale" value={t.locale ?? "en"} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Selling" />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Price lists" name="pricingMode"><Select id="pricingMode" name="pricingMode" defaultValue={t.pricingMode}><option value="retail">Retail only</option><option value="wholesale">Wholesale only</option><option value="both">Retail and wholesale</option></Select></Field>
          <Field label="Default tax %" name="defaultTaxPercent" hint="Applied to new products. 0 if you don't charge sales tax."><Input id="defaultTaxPercent" name="defaultTaxPercent" inputMode="decimal" defaultValue={(t.defaultTaxBps / 100).toString()} /></Field>
          <div className="sm:col-span-2 space-y-3">
            <Checkbox name="allowNegativeStock" defaultChecked={t.allowNegativeStock} label="Allow selling more than the stock on hand" hint="Off: the POS blocks sales that would take stock below zero (online)." />
            <Checkbox name="allowOfflineOversell" defaultChecked={t.allowOfflineOversell} label="Accept offline sales even if stock ran out meanwhile" hint="On: the sale is posted and flagged as a stock conflict to review. Off: the server refuses it and it stays on the till device as a failed sale for a manager to review. Either way it is never dropped." />
          </div>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Receipts" />
        <CardBody className="grid gap-4">
          <Field label="Header" name="receiptHeader" hint="Shown under your business name, e.g. NTN or address line."><Input id="receiptHeader" name="receiptHeader" defaultValue={t.receiptHeader ?? ""} /></Field>
          <Field label="Footer" name="receiptFooter" hint="e.g. return policy."><Textarea id="receiptFooter" name="receiptFooter" rows={2} defaultValue={t.receiptFooter ?? ""} /></Field>
        </CardBody>
      </Card>
      <SubmitButton pendingLabel="Saving…">Save settings</SubmitButton>
    </ActionForm>
  );
}
