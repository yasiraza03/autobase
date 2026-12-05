import { ChevronDown } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import type { ActionState } from "@/server/action";
import { getT } from "@/i18n/server";

type Values = Partial<{ id: string; name: string; phone: string | null; email: string | null; address: string | null; city: string | null; creditLimit: string | null; paymentTermsDays: number; notes: string | null; customerType: string; supplierType: string; verificationStatus: string }>;

export async function PartyForm({ kind, action, values = {} }: { kind: "customer" | "supplier"; action: (s: ActionState, f: FormData) => Promise<ActionState>; values?: Values }) {
  const t = await getT();
  const v = values;
  const isNew = !v.id;
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-2">
      {v.id ? <input type="hidden" name="id" value={v.id} /> : null}
      <Field label={t("Name")} name="name" required><Input id="name" name="name" defaultValue={v.name} required autoFocus /></Field>
      <Field label={t("Mobile number")} name="phone" hint={t("For calls and WhatsApp reminders.")}><Input id="phone" name="phone" type="tel" inputMode="tel" defaultValue={v.phone ?? ""} placeholder={"03xx xxxxxxx"} /></Field>
      {isNew ? <Field label={kind === "customer" ? t("Old udhaar") : t("Old balance")} name="openingBalance" hint={kind === "customer" ? t("What they already owe you from before.") : t("What you already owe them from before.")}><Input id="openingBalance" name="openingBalance" inputMode="decimal" placeholder="0" /></Field> : null}
      <details className="group sm:col-span-2" open={!isNew}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[15px] font-medium text-accent [&::-webkit-details-marker]:hidden">
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" /> {t("More details (optional)")}
        </summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
      <Field label={t("City")} name="city"><Input id="city" name="city" defaultValue={v.city ?? ""} /></Field>
      {kind === "customer" ? (
        <Field label={t("Type")} name="customerType">
          <Select id="customerType" name="customerType" defaultValue={v.customerType ?? "retail"}>
            <option value="retail">{t("Retail customer")}</option><option value="mechanic">{t("Mechanic")}</option><option value="workshop">{t("Workshop")}</option><option value="wholesale">{t("Wholesale buyer / shop")}</option><option value="fleet">{t("Fleet / company")}</option>
          </Select>
        </Field>
      ) : (
        <Field label={t("Type")} name="supplierType">
          <Select id="supplierType" name="supplierType" defaultValue={v.supplierType ?? "distributor"}>
            <option value="manufacturer">{t("Manufacturer")}</option><option value="importer">{t("Importer")}</option><option value="distributor">{t("Distributor")}</option><option value="wholesaler">{t("Wholesaler")}</option><option value="local_market">{t("Local market")}</option><option value="other">{t("Other")}</option>
          </Select>
        </Field>
      )}
      <Field label={t("Email")} name="email"><Input id="email" name="email" type="email" defaultValue={v.email ?? ""} /></Field>
      <Field label={kind === "customer" ? t("Most udhaar allowed") : t("Udhaar they give you")} name="creditLimit" hint={kind === "customer" ? t("Leave empty for no limit. Put 0 to allow no udhaar.") : t("Only for your notes.")}><Input id="creditLimit" name="creditLimit" inputMode="decimal" defaultValue={v.creditLimit ?? ""} /></Field>
      <Field label={t("Days to pay")} name="paymentTermsDays"><Input id="paymentTermsDays" name="paymentTermsDays" type="number" min={0} max={365} defaultValue={v.paymentTermsDays ?? 0} /></Field>
      {kind === "supplier" ? (
        <Field label={t("Verification")} name="verificationStatus" hint={t("Mark as verified once you have checked who they are and their terms.")}>
          <Select id="verificationStatus" name="verificationStatus" defaultValue={v.verificationStatus ?? "unverified"}><option value="unverified">{t("Unverified")}</option><option value="verified">{t("Verified")}</option></Select>
        </Field>
      ) : null}
      <Field label={t("Address")} name="address" className="sm:col-span-2"><Textarea id="address" name="address" rows={2} defaultValue={v.address ?? ""} /></Field>
      <Field label={t("Notes")} name="notes" className="sm:col-span-2"><Textarea id="notes" name="notes" rows={2} defaultValue={v.notes ?? ""} /></Field>
        </div>
      </details>
      <div className="sm:col-span-2"><SubmitButton size="lg" pendingLabel={t("Saving…")}>{isNew ? (kind === "customer" ? t("Add customer") : t("Add supplier")) : t("Save changes")}</SubmitButton></div>
    </ActionForm>
  );
}

export async function PaymentForm({ action, partyId, methods, label }: { action: (s: ActionState, f: FormData) => Promise<ActionState>; partyId: string; methods: { id: string; name: string }[]; label: string }) {
  const t = await getT();
  return (
    <ActionForm action={action} resetOnSuccess className="grid gap-3">
      <input type="hidden" name="partyId" value={partyId} />
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Amount (Rs)")} name="amount"><Input id="amount" name="amount" inputMode="decimal" required className="text-lg font-semibold" /></Field>
        <Field label={t("Paid by")} name="methodId"><Select id="methodId" name="methodId">{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
      </div>
      <Field label={t("Reference (optional)")} name="reference"><Input id="reference" name="reference" placeholder={t("Cheque or transaction number")} /></Field>
      <SubmitButton size="lg" pendingLabel={t("Saving…")}>{label}</SubmitButton>
    </ActionForm>
  );
}
