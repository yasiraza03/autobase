import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import type { ActionState } from "@/server/action";

type Values = Partial<{ id: string; name: string; phone: string | null; email: string | null; address: string | null; city: string | null; creditLimit: string | null; paymentTermsDays: number; notes: string | null; customerType: string; supplierType: string; verificationStatus: string }>;

export function PartyForm({ kind, action, values = {} }: { kind: "customer" | "supplier"; action: (s: ActionState, f: FormData) => Promise<ActionState>; values?: Values }) {
  const v = values;
  const isNew = !v.id;
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-2">
      {v.id ? <input type="hidden" name="id" value={v.id} /> : null}
      <Field label="Name" name="name" required className="sm:col-span-2"><Input id="name" name="name" defaultValue={v.name} required autoFocus /></Field>
      <Field label="Phone" name="phone"><Input id="phone" name="phone" type="tel" defaultValue={v.phone ?? ""} placeholder="+92 3xx xxxxxxx" /></Field>
      <Field label="City" name="city"><Input id="city" name="city" defaultValue={v.city ?? ""} /></Field>
      {kind === "customer" ? (
        <Field label="Type" name="customerType">
          <Select id="customerType" name="customerType" defaultValue={v.customerType ?? "retail"}>
            <option value="retail">Retail customer</option><option value="mechanic">Mechanic</option><option value="workshop">Workshop</option><option value="wholesale">Wholesale buyer / shop</option><option value="fleet">Fleet / company</option>
          </Select>
        </Field>
      ) : (
        <Field label="Type" name="supplierType">
          <Select id="supplierType" name="supplierType" defaultValue={v.supplierType ?? "distributor"}>
            <option value="manufacturer">Manufacturer</option><option value="importer">Importer</option><option value="distributor">Distributor</option><option value="wholesaler">Wholesaler</option><option value="local_market">Local market</option><option value="other">Other</option>
          </Select>
        </Field>
      )}
      <Field label="Email" name="email"><Input id="email" name="email" type="email" defaultValue={v.email ?? ""} /></Field>
      <Field label="Credit limit" name="creditLimit" hint={kind === "customer" ? "Blank = no limit. 0 = no credit allowed." : "Credit the supplier allows you (for reference)."}><Input id="creditLimit" name="creditLimit" inputMode="decimal" defaultValue={v.creditLimit ?? ""} /></Field>
      <Field label="Payment terms (days)" name="paymentTermsDays"><Input id="paymentTermsDays" name="paymentTermsDays" type="number" min={0} max={365} defaultValue={v.paymentTermsDays ?? 0} /></Field>
      {kind === "supplier" ? (
        <Field label="Verification" name="verificationStatus" hint="Mark verified once you've confirmed the supplier's identity and terms.">
          <Select id="verificationStatus" name="verificationStatus" defaultValue={v.verificationStatus ?? "unverified"}><option value="unverified">Unverified</option><option value="verified">Verified</option></Select>
        </Field>
      ) : null}
      {isNew ? <Field label="Opening balance" name="openingBalance" hint={kind === "customer" ? "What they already owe you." : "What you already owe them."}><Input id="openingBalance" name="openingBalance" inputMode="decimal" /></Field> : null}
      <Field label="Address" name="address" className="sm:col-span-2"><Textarea id="address" name="address" rows={2} defaultValue={v.address ?? ""} /></Field>
      <Field label="Notes" name="notes" className="sm:col-span-2"><Textarea id="notes" name="notes" rows={2} defaultValue={v.notes ?? ""} /></Field>
      <div className="sm:col-span-2"><SubmitButton pendingLabel="Saving…">{isNew ? `Add ${kind}` : "Save changes"}</SubmitButton></div>
    </ActionForm>
  );
}

export function PaymentForm({ action, partyId, methods, label }: { action: (s: ActionState, f: FormData) => Promise<ActionState>; partyId: string; methods: { id: string; name: string }[]; label: string }) {
  return (
    <ActionForm action={action} resetOnSuccess className="grid gap-3">
      <input type="hidden" name="partyId" value={partyId} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount" name="amount"><Input id="amount" name="amount" inputMode="decimal" required /></Field>
        <Field label="Method" name="methodId"><Select id="methodId" name="methodId">{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
      </div>
      <Field label="Reference" name="reference"><Input id="reference" name="reference" placeholder="Cheque / transaction ID" /></Field>
      <SubmitButton pendingLabel="Recording…">{label}</SubmitButton>
    </ActionForm>
  );
}
