import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Bike, Car, Check, CircleDashed, Layers, Warehouse } from "lucide-react";
import { withTenant } from "@/db/tenant";
import { Logo } from "@/components/brand/logo";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/text";
import { can, getTenantContextOrNull, requireUser, type TenantContext } from "@/server/context";
import { assignableRoles, ROLE_LABELS } from "@/server/permissions";
import { listAllWarehouses, listPaymentMethods, listTeam, onboardingChecklist, ONBOARDING_STEPS } from "@/server/modules/tenants/service";
import { logoutAction } from "../(auth)/actions";
import {
  addPaymentMethodAction,
  completeOnboardingAction,
  createBusinessAction,
  finishPaymentsAction,
  finishTeamAction,
  inviteAction,
  saveConfigAction,
  saveDetailsAction,
  togglePaymentMethodAction,
} from "./actions";

export const metadata: Metadata = { title: "Set up your business" };

type Step = (typeof ONBOARDING_STEPS)[number];
const LABELS: Record<Step, { title: string; blurb: string }> = {
  business: { title: "Your business", blurb: "Name and type" },
  details: { title: "Business details", blurb: "Owner, phone, location" },
  configuration: { title: "How you sell", blurb: "Pricing, stock policy, receipts" },
  payments: { title: "Payment methods", blurb: "Cash, bank, wallets" },
  team: { title: "Your team", blurb: "Invite staff (optional)" },
  checklist: { title: "Get started", blurb: "First products and sale" },
};

export default async function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  const sp = await searchParams;
  const session = await requireUser();
  const ctx = await getTenantContextOrNull();
  if (ctx?.settings.onboardingCompletedAt) redirect("/dashboard");

  const progress = ctx ? ctx.settings.onboardingStep : 0;
  const requested = ONBOARDING_STEPS.find((s) => s === sp.step);
  const requestedIdx = requested ? ONBOARDING_STEPS.indexOf(requested) : -1;
  const idx = !ctx ? 0 : requestedIdx >= 1 && requestedIdx <= progress ? requestedIdx : Math.min(Math.max(progress, 1), ONBOARDING_STEPS.length - 1);
  const step = ONBOARDING_STEPS[idx];
  const isManager = ctx ? can(ctx, "settings.manage") : true;

  return (
    <div className="min-h-screen bg-bg">
      <header className="flex items-center justify-between border-b border-border bg-surface px-6 py-3">
        <Logo />
        <div className="flex items-center gap-3 text-sm text-muted">
          <span className="hidden sm:inline">{session.user.email}</span>
          <form action={logoutAction}><button className="text-accent hover:underline" type="submit">Sign out</button></form>
        </div>
      </header>
      <div className="mx-auto grid max-w-5xl gap-8 px-6 py-10 md:grid-cols-[240px_1fr]">
        <nav aria-label="Setup steps">
          <ol className="space-y-1">
            {[{ title: "Create account", blurb: session.user.email, done: true }, { title: "Verify email", blurb: "Confirmed", done: true }].map((s) => (
              <li key={s.title} className="flex items-start gap-3 rounded-lg px-2 py-2">
                <span className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-success text-white"><Check className="h-3 w-3" /></span>
                <span><span className="block text-sm font-medium text-fg">{s.title}</span><span className="block truncate text-xs text-subtle">{s.blurb}</span></span>
              </li>
            ))}
            {ONBOARDING_STEPS.map((s, i) => {
              const done = i < progress;
              const active = i === idx;
              const reachable = ctx && i >= 1 && i <= progress;
              const inner = (
                <>
                  <span className={cn("mt-0.5 flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-semibold", done ? "border-success bg-success text-white" : active ? "border-accent text-accent" : "border-border-strong text-subtle")}>
                    {done ? <Check className="h-3 w-3" /> : i + 3}
                  </span>
                  <span><span className={cn("block text-sm font-medium", active ? "text-fg" : "text-muted")}>{LABELS[s].title}</span><span className="block text-xs text-subtle">{LABELS[s].blurb}</span></span>
                </>
              );
              return (
                <li key={s}>
                  {reachable && !active ? (
                    <Link href={`/onboarding?step=${s}`} className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-surface-2">{inner}</Link>
                  ) : (
                    <div className={cn("flex items-start gap-3 rounded-lg px-2 py-2", active && "bg-surface shadow-card ring-1 ring-border")} aria-current={active ? "step" : undefined}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ol>
          <p className="mt-4 px-2 text-xs text-subtle">Progress is saved after each step. You can leave and continue later.</p>
        </nav>

        <div>
          {!isManager ? (
            <Notice tone="info" title="Setup in progress">The owner of {ctx?.settings.name} is still setting up the business. You&apos;ll have access once setup is finished.</Notice>
          ) : step === "business" ? (
            <BusinessStep />
          ) : ctx ? (
            <StepBody step={step} ctx={ctx} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function StepShell({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardBody className="p-6 sm:p-8">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted">{description}</p>
        <div className="mt-6">{children}</div>
      </CardBody>
    </Card>
  );
}

function BusinessStep() {
  const types = [
    { value: "motorcycle", label: "Motorcycle parts", icon: Bike, hint: "CD 70, CG 125, YBR…" },
    { value: "car", label: "Car parts", icon: Car, hint: "Corolla, City, Alto…" },
    { value: "mixed", label: "Both", icon: Layers, hint: "Cars and motorcycles" },
    { value: "wholesale", label: "Wholesale / distributor", icon: Warehouse, hint: "Selling to shops and workshops" },
  ];
  return (
    <StepShell title="Tell us about your business" description="This creates your business account. You'll be its owner.">
      <ActionForm action={createBusinessAction} className="space-y-5">
        <Field label="Business name" name="name" required>
          <Input id="name" name="name" placeholder="e.g. Al-Madina Autos" autoFocus required />
        </Field>
        <fieldset>
          <legend className="text-[13px] font-medium">What do you sell?</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {types.map((t) => (
              <label key={t.value} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 hover:border-border-strong has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                <input type="radio" name="businessType" value={t.value} className="mt-1 accent-[var(--accent)]" defaultChecked={t.value === "motorcycle"} />
                <t.icon className="mt-0.5 h-5 w-5 text-muted" />
                <span><span className="block text-sm font-medium">{t.label}</span><span className="block text-xs text-subtle">{t.hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <SubmitButton size="lg" pendingLabel="Creating…">Create business</SubmitButton>
      </ActionForm>
    </StepShell>
  );
}

async function StepBody({ step, ctx }: { step: Step; ctx: TenantContext }) {
  const s = ctx.settings;
  if (step === "details") {
    return (
      <StepShell title="Business details" description="Used on receipts, invoices and statements.">
        <ActionForm action={saveDetailsAction} className="grid gap-4 sm:grid-cols-2">
          <Field label="Owner name" name="ownerName" required><Input id="ownerName" name="ownerName" defaultValue={s.ownerName ?? ctx.user.fullName} required /></Field>
          <Field label="Phone" name="phone" required><Input id="phone" name="phone" type="tel" defaultValue={s.phone ?? ""} placeholder="+92 300 1234567" required /></Field>
          <Field label="City" name="city" required><Input id="city" name="city" defaultValue={s.city ?? ""} placeholder="Lahore" required /></Field>
          <Field label="Country" name="country">
            <Select id="country" name="country" defaultValue={s.country}><option value="PK">Pakistan</option><option value="AE">United Arab Emirates</option><option value="SA">Saudi Arabia</option></Select>
          </Field>
          <Field label="Address" name="address" className="sm:col-span-2"><Textarea id="address" name="address" defaultValue={s.address ?? ""} rows={2} /></Field>
          <Field label="Currency" name="currency" hint="Prices are stored in this currency.">
            <Select id="currency" name="currency" defaultValue={s.currency}><option value="PKR">PKR — Pakistani rupee</option><option value="AED">AED</option><option value="SAR">SAR</option></Select>
          </Field>
          <Field label="Time zone" name="timezone">
            <Select id="timezone" name="timezone" defaultValue={s.timezone}><option value="Asia/Karachi">Asia/Karachi (PKT)</option><option value="Asia/Dubai">Asia/Dubai</option><option value="Asia/Riyadh">Asia/Riyadh</option></Select>
          </Field>
          <Field label="Language" name="locale" hint="Urdu interface text is planned; search already understands Urdu and Roman Urdu.">
            <Select id="locale" name="locale" defaultValue={s.locale}><option value="en">English</option><option value="ur">اردو (Urdu)</option></Select>
          </Field>
          <div className="sm:col-span-2"><SubmitButton pendingLabel="Saving…">Save and continue</SubmitButton></div>
        </ActionForm>
      </StepShell>
    );
  }
  if (step === "configuration") {
    const [wh] = (await withTenant(ctx, (tx) => listAllWarehouses(tx, ctx))).filter((w) => w.isDefault);
    return (
      <StepShell title="How you sell" description="You can change all of this later in Settings.">
        <ActionForm action={saveConfigAction} className="grid gap-4 sm:grid-cols-2">
          <Field label="Pricing" name="pricingMode" hint="Wholesale price is used for workshops and dealers.">
            <Select id="pricingMode" name="pricingMode" defaultValue={s.pricingMode}><option value="retail">Retail only</option><option value="wholesale">Wholesale only</option><option value="both">Retail and wholesale</option></Select>
          </Field>
          <Field label="Main warehouse / store name" name="warehouseName" required><Input id="warehouseName" name="warehouseName" defaultValue={wh?.name ?? "Main store"} required /></Field>
          <Field label="Business hours" name="businessHours"><Input id="businessHours" name="businessHours" defaultValue={s.businessHours ?? ""} placeholder="Mon–Sat 10:00–21:00" /></Field>
          <Field label="Default sales tax %" name="defaultTaxPercent" hint="Leave 0 if you don't charge tax on receipts.">
            <Input id="defaultTaxPercent" name="defaultTaxPercent" type="number" min={0} max={100} step="0.01" defaultValue={(s.defaultTaxBps / 100).toString()} />
          </Field>
          <Field label="Receipt header" name="receiptHeader" className="sm:col-span-2"><Input id="receiptHeader" name="receiptHeader" defaultValue={s.receiptHeader ?? ""} placeholder="NTN / address line" /></Field>
          <Field label="Receipt footer" name="receiptFooter" className="sm:col-span-2"><Input id="receiptFooter" name="receiptFooter" defaultValue={s.receiptFooter ?? ""} placeholder="Returns accepted within 7 days with receipt" /></Field>
          <div className="sm:col-span-2">
            <Checkbox name="allowNegativeStock" defaultChecked={s.allowNegativeStock} label="Allow selling more than recorded stock at the counter" hint="Off is safer: the POS blocks sales that would make stock negative. Offline sales are always recorded and flagged for review." />
          </div>
          <div className="sm:col-span-2"><SubmitButton pendingLabel="Saving…">Save and continue</SubmitButton></div>
        </ActionForm>
      </StepShell>
    );
  }
  if (step === "payments") {
    const methods = await withTenant(ctx, (tx) => listPaymentMethods(tx, ctx, false));
    return (
      <StepShell title="Payment methods" description="These appear at checkout and in customer and supplier payments.">
        <ul className="divide-y divide-border rounded-lg border border-border">
          {methods.map((m) => (
            <li key={m.id} className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="flex items-center gap-2">{m.name} <Badge>{m.kind}</Badge></span>
              <form action={togglePaymentMethodAction}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="active" value={String(!m.isActive)} />
                <button type="submit" className={cn("text-xs font-medium", m.isActive ? "text-success" : "text-subtle")}>{m.isActive ? "Enabled" : "Disabled"} · change</button>
              </form>
            </li>
          ))}
        </ul>
        <ActionForm action={addPaymentMethodAction} resetOnSuccess className="mt-5 grid items-end gap-3 sm:grid-cols-[1fr_160px_auto]">
          <Field label="Add a method" name="name"><Input id="name" name="name" placeholder="e.g. Meezan Bank" /></Field>
          <Field label="Type" name="kind">
            <Select id="kind" name="kind" defaultValue="bank">{["cash", "bank", "wallet", "card", "cheque", "other"].map((k) => <option key={k} value={k}>{k}</option>)}</Select>
          </Field>
          <SubmitButton variant="secondary">Add</SubmitButton>
        </ActionForm>
        <form action={finishPaymentsAction} className="mt-6"><button type="submit" className={buttonClass("primary")}>Continue</button></form>
      </StepShell>
    );
  }
  if (step === "team") {
    const team = await withTenant(ctx, (tx) => listTeam(tx, ctx));
    return (
      <StepShell title="Invite your team" description="Each person gets their own login and a role that limits what they can see and do. You can skip this.">
        <ul className="mb-5 space-y-2 text-sm">
          {team.members.map((m) => (
            <li key={m.id} className="flex items-center justify-between rounded-lg border border-border px-4 py-2.5"><span>{m.fullName} <span className="text-subtle">· {m.email}</span></span><Badge tone="accent">{ROLE_LABELS[m.role]}</Badge></li>
          ))}
          {team.invites.map((i) => (
            <li key={i.id} className="flex items-center justify-between rounded-lg border border-dashed border-border px-4 py-2.5"><span>{i.email}</span><Badge tone="warning">Invited · {ROLE_LABELS[i.role]}</Badge></li>
          ))}
        </ul>
        <ActionForm action={inviteAction} resetOnSuccess className="grid items-end gap-3 sm:grid-cols-[1fr_180px_auto]">
          <Field label="Email" name="email"><Input id="email" name="email" type="email" placeholder="staff@example.com" /></Field>
          <Field label="Role" name="role">
            <Select id="role" name="role" defaultValue="salesperson">{assignableRoles(ctx.role).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select>
          </Field>
          <SubmitButton variant="secondary" pendingLabel="Sending…">Send invite</SubmitButton>
        </ActionForm>
        <form action={finishTeamAction} className="mt-6"><button type="submit" className={buttonClass("primary")}>Continue</button></form>
      </StepShell>
    );
  }
  const checklist = await withTenant(ctx, (tx) => onboardingChecklist(tx, ctx));
  return (
    <StepShell title="You're ready to go" description="Here's what most shops do first. These items tick themselves off as you use Autobase.">
      <ul className="space-y-2">
        {checklist.map((c) => (
          <li key={c.key} className="flex items-center gap-3 rounded-lg border border-border px-4 py-3 text-sm">
            {c.done ? <Check className="h-4 w-4 text-success" /> : <CircleDashed className="h-4 w-4 text-subtle" />}
            <span className={cn("flex-1", c.done && "text-muted line-through")}>{c.label}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted">Have a spreadsheet? You can import products, customers, suppliers and opening stock from CSV after setup.</p>
      <form action={completeOnboardingAction} className="mt-6"><button type="submit" className={buttonClass("primary", "lg")}>Open my dashboard</button></form>
    </StepShell>
  );
}
