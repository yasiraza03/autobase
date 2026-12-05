import Link from "next/link";
import { redirect } from "next/navigation";
import { Bike, Car, Check, CircleDashed, Layers, Warehouse } from "lucide-react";
import { withTenant } from "@/db/tenant";
import { Logo } from "@/components/brand/logo";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/text";
import { can, getTenantContextOrNull, requireUser, type TenantContext } from "@/server/context";
import { assignableRoles, ROLE_HINTS, ROLE_LABELS } from "@/server/permissions";
import { listAllWarehouses, listPaymentMethods, listTeam, onboardingChecklist, ONBOARDING_STEPS } from "@/server/modules/tenants/service";
import { LanguageMenu } from "@/components/shell/language-menu";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";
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

export async function generateMetadata() {
  return { title: (await getT())("Set up your shop") };
}

type Step = (typeof ONBOARDING_STEPS)[number];
const LABELS: Record<Step, { title: string; blurb: string }> = {
  business: { title: msg("Your shop"), blurb: msg("Name and what you sell") },
  details: { title: msg("Shop details"), blurb: msg("Phone, city, address") },
  configuration: { title: msg("How you sell"), blurb: msg("Prices, stock, receipts") },
  payments: { title: msg("Payments"), blurb: msg("Cash, bank, JazzCash") },
  team: { title: msg("Your staff"), blurb: msg("Add staff (optional)") },
  checklist: { title: msg("Ready to go"), blurb: msg("Your first items and sale") },
};
const TOTAL = ONBOARDING_STEPS.length + 2; // + create account, confirm email

const KIND_LABELS: Record<string, string> = {
  cash: msg("Cash"),
  bank: msg("Bank transfer"),
  wallet: msg("Mobile wallet"),
  card: msg("Card"),
  cheque: msg("Cheque"),
  other: msg("Other"),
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
  const done = progress + 2;
  const pct = Math.round((done / TOTAL) * 100);
  const t = await getT();

  return (
    <div className="min-h-svh bg-bg">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5 sm:px-8">
          <Logo />
          <div className="hidden flex-1 items-center gap-3 sm:flex" aria-label={t("Setup {pct}% complete", { pct })}>
            <span className="text-[13px] font-medium text-muted">{t("Shop setup")}</span>
            <div className="h-1.5 max-w-[260px] flex-1 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-signal transition-[width] duration-500" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[13px] tabular-nums text-subtle">{pct}%</span>
          </div>
          <div className="ms-auto flex items-center gap-3 text-[13px] text-muted">
            <span className="hidden max-w-[200px] truncate md:inline" dir="ltr">{session.user.email}</span>
            <LanguageMenu compact />
            <form action={logoutAction}><button className="font-medium text-accent hover:underline" type="submit">{t("Sign out")}</button></form>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-8 sm:px-8 md:grid-cols-[250px_minmax(0,1fr)] md:py-12">
        {/* Mobile: compact progress */}
        <div className="md:hidden">
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-semibold">{t("Step {n} of {total}", { n: idx + 3, total: TOTAL })} · {t(LABELS[step].title)}</span>
            <span className="tabular-nums text-subtle">{pct}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-signal" style={{ width: `${pct}%` }} /></div>
        </div>

        <nav aria-label={t("Setup steps")} className="hidden md:block">
          <ol className="relative">
            <span aria-hidden className="absolute bottom-4 start-[13px] top-4 w-px bg-border" />
            {[{ title: t("Create account"), blurb: session.user.email }, { title: t("Confirm email"), blurb: t("Done") }].map((s) => (
              <li key={s.title} className="relative flex items-start gap-3 py-2.5">
                <span className="relative flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-full bg-success text-[var(--bg)]"><Check className="h-3.5 w-3.5" /></span>
                <span className="min-w-0 pt-0.5"><span className="block text-[14px] font-medium text-muted">{s.title}</span><span className="block truncate text-[12.5px] text-subtle">{s.blurb}</span></span>
              </li>
            ))}
            {ONBOARDING_STEPS.map((s, i) => {
              const isDone = i < progress;
              const active = i === idx;
              const reachable = ctx && i >= 1 && i <= progress;
              const inner = (
                <>
                  <span className={cn("relative flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-full border text-[12px] font-semibold tabular-nums", isDone ? "border-success bg-success text-[var(--bg)]" : active ? "border-fg bg-fg text-[var(--bg)]" : "border-border-strong bg-bg text-subtle")}>
                    {isDone ? <Check className="h-3.5 w-3.5" /> : i + 3}
                  </span>
                  <span className="min-w-0 pt-0.5"><span className={cn("block text-[14px] font-medium", active ? "text-fg" : "text-muted")}>{t(LABELS[s].title)}</span><span className="block text-[12.5px] text-subtle">{t(LABELS[s].blurb)}</span></span>
                </>
              );
              return (
                <li key={s}>
                  {reachable && !active ? (
                    <Link href={`/onboarding?step=${s}`} className="relative flex items-start gap-3 rounded-md py-2.5 transition-colors hover:text-fg [&:hover_span]:text-fg">{inner}</Link>
                  ) : (
                    <div className="relative flex items-start gap-3 py-2.5" aria-current={active ? "step" : undefined}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ol>
          <p className="mt-6 text-[12.5px] leading-relaxed text-subtle">{t("Each step is saved. You can stop now and finish later.")}</p>
        </nav>

        <div className="min-w-0">
          {!isManager ? (
            <StepShell n={idx + 3} title={t("Almost there")} description={t("The owner of {shop} is still setting things up. You'll get access as soon as they finish.", { shop: ctx?.settings.name ?? t("the shop") })}>
              <Notice tone="info">{t("Nothing to do for now. Check back soon, or ask the owner.")}</Notice>
            </StepShell>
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

async function StepShell({ n, title, description, children }: { n: number; title: string; description: string; children: React.ReactNode }) {
  const t = await getT();
  return (
    <section className="motion-safe:animate-[ab-reveal_450ms_var(--ease-precise)_both]">
      <p className="hidden items-center gap-2 text-[13px] font-semibold text-accent md:flex">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-signal" /> {t("Step {n} of {total}", { n, total: TOTAL })}
      </p>
      <h1 className="mt-2 font-display text-[30px] font-bold leading-[1.05] sm:text-[38px]">{title}</h1>
      <p className="mt-2 max-w-2xl text-[15.5px] leading-relaxed text-muted">{description}</p>
      <div className="mt-8 rounded-lg border border-border bg-surface p-5 sm:p-8">{children}</div>
    </section>
  );
}

async function BusinessStep() {
  const t = await getT();
  const types = [
    { value: "motorcycle", label: t("Bike parts"), icon: Bike, hint: "CG125, CD70, Pridor…" },
    { value: "car", label: t("Car parts"), icon: Car, hint: "Civic, City, Corolla…" },
    { value: "mixed", label: t("Both"), icon: Layers, hint: t("Cars and bikes") },
    { value: "wholesale", label: t("Wholesale"), icon: Warehouse, hint: t("Selling to shops and workshops") },
  ];
  return (
    <StepShell n={3} title={t("What's your shop called?")} description={t("Your shop name goes on your receipts. You can change it later.")}>
      <ActionForm action={createBusinessAction} className="space-y-7">
        <Field label={t("Shop name")} name="name" required>
          <Input id="name" name="name" placeholder={t("e.g. Al-Madina Autos")} autoFocus required />
        </Field>
        <fieldset>
          <legend className="text-[12.5px] font-medium">{t("What do you sell?")}</legend>
          <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
            {types.map((ty) => (
              <label key={ty.value} className="group flex cursor-pointer items-center gap-4 rounded-lg border border-border bg-bg p-4 transition-colors hover:border-fg/30 has-[:checked]:border-fg has-[:checked]:bg-surface has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-signal/30">
                <input type="radio" name="businessType" value={ty.value} className="sr-only" defaultChecked={ty.value === "motorcycle"} />
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface-2 transition-colors group-has-[:checked]:bg-accent group-has-[:checked]:text-accent-fg"><ty.icon className="h-5 w-5" aria-hidden /></span>
                <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{ty.label}</span><span className="block text-[13px] text-subtle">{ty.hint}</span></span>
                <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full border border-border-strong group-has-[:checked]:border-fg group-has-[:checked]:bg-fg"><Check className="h-3 w-3 text-[var(--bg)] opacity-0 group-has-[:checked]:opacity-100" /></span>
              </label>
            ))}
          </div>
        </fieldset>
        <SubmitButton size="lg" pendingLabel={t("Creating your shop…")}>{t("Create my shop")}</SubmitButton>
      </ActionForm>
    </StepShell>
  );
}

async function StepBody({ step, ctx }: { step: Step; ctx: TenantContext }) {
  const s = ctx.settings;
  const t = await getT();
  if (step === "details") {
    return (
      <StepShell n={4} title={t("Shop details")} description={t("These go on your receipts, so customers know how to reach you.")}>
        <ActionForm action={saveDetailsAction} className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Owner name")} name="ownerName" required><Input id="ownerName" name="ownerName" defaultValue={s.ownerName ?? ctx.user.fullName} required /></Field>
          <Field label={t("Mobile number")} name="phone" required><Input id="phone" name="phone" type="tel" defaultValue={s.phone ?? ""} placeholder={"+92 300 1234567"} required /></Field>
          <Field label={t("City")} name="city" required><Input id="city" name="city" defaultValue={s.city ?? ""} placeholder={t("Lahore")} required /></Field>
          <Field label={t("Country")} name="country">
            <Select id="country" name="country" defaultValue={s.country}><option value="PK">{t("Pakistan")}</option><option value="AE">{t("United Arab Emirates")}</option><option value="SA">{t("Saudi Arabia")}</option></Select>
          </Field>
          <Field label={t("Address")} name="address" className="sm:col-span-2"><Textarea id="address" name="address" defaultValue={s.address ?? ""} rows={2} /></Field>
          <Field label={t("Currency")} name="currency" hint={t("All prices will be in this currency.")}>
            <Select id="currency" name="currency" defaultValue={s.currency}><option value="PKR">{t("PKR — Pakistani rupee")}</option><option value="AED">AED</option><option value="SAR">SAR</option></Select>
          </Field>
          <Field label={t("Time zone")} name="timezone">
            <Select id="timezone" name="timezone" defaultValue={s.timezone}><option value="Asia/Karachi">{"Asia/Karachi (PKT)"}</option><option value="Asia/Dubai">{"Asia/Dubai"}</option><option value="Asia/Riyadh">{"Asia/Riyadh"}</option></Select>
          </Field>
          <Field label={t("Shop language")} name="locale" hint={t("For printed receipts and new staff. Each person can still pick English or اردو for themselves.")}>
            <Select id="locale" name="locale" defaultValue={s.locale}><option value="en">English</option><option value="ur">اردو</option></Select>
          </Field>
          <div className="sm:col-span-2"><SubmitButton pendingLabel={t("Saving…")}>{t("Save and continue")}</SubmitButton></div>
        </ActionForm>
      </StepShell>
    );
  }
  if (step === "configuration") {
    const [wh] = (await withTenant(ctx, (tx) => listAllWarehouses(tx, ctx))).filter((w) => w.isDefault);
    return (
      <StepShell n={5} title={t("How you sell")} description={t("A few choices for selling. Not sure? Keep what is filled in. You can change it later in Settings.")}>
        <ActionForm action={saveConfigAction} className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Which prices do you use?")} name="pricingMode" hint={t("Wholesale prices are for workshops and dealers.")}>
            <Select id="pricingMode" name="pricingMode" defaultValue={s.pricingMode}><option value="retail">{t("Retail only")}</option><option value="wholesale">{t("Wholesale only")}</option><option value="both">{t("Retail and wholesale")}</option></Select>
          </Field>
          <Field label={t("Store or godown name")} name="warehouseName" hint={t("Where you keep most of your stock, e.g. Main store or Godown.")} required><Input id="warehouseName" name="warehouseName" defaultValue={wh?.name ?? t("Main store")} required /></Field>
          <Field label={t("Shop timings (optional)")} name="businessHours"><Input id="businessHours" name="businessHours" defaultValue={s.businessHours ?? ""} placeholder={t("Mon–Sat 10:00–21:00")} /></Field>
          <Field label={t("Sales tax %")} name="defaultTaxPercent" hint={t("Leave 0 if you don't charge sales tax.")}>
            <Input id="defaultTaxPercent" name="defaultTaxPercent" type="number" min={0} max={100} step="0.01" defaultValue={(s.defaultTaxBps / 100).toString()} />
          </Field>
          <Field label={t("Top line on receipts (optional)")} name="receiptHeader" className="sm:col-span-2"><Input id="receiptHeader" name="receiptHeader" defaultValue={s.receiptHeader ?? ""} placeholder={t("e.g. NTN number or address")} /></Field>
          <Field label={t("Bottom line on receipts (optional)")} name="receiptFooter" className="sm:col-span-2"><Input id="receiptFooter" name="receiptFooter" defaultValue={s.receiptFooter ?? ""} placeholder={t("Returns accepted within 7 days with receipt")} /></Field>
          <div className="sm:col-span-2">
            <Checkbox name="allowNegativeStock" defaultChecked={s.allowNegativeStock} label={t("Allow selling more than the stock shown")} hint={t("Best left off, so the app won't sell more than it shows in stock. Sales made without internet are never lost.")} />
          </div>
          <div className="sm:col-span-2"><SubmitButton pendingLabel={t("Saving…")}>{t("Save and continue")}</SubmitButton></div>
        </ActionForm>
      </StepShell>
    );
  }
  if (step === "payments") {
    const methods = await withTenant(ctx, (tx) => listPaymentMethods(tx, ctx, false));
    return (
      <StepShell n={6} title={t("How customers pay you")} description={t("These show up whenever you take or pay money. Turn off the ones you don't use.")}>
        <ul className="divide-y divide-border rounded-md border border-border">
          {methods.map((m) => (
            <li key={m.id} className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="flex items-center gap-2.5"><span className="font-medium">{m.name}</span> {m.name.toLowerCase().startsWith((KIND_LABELS[m.kind] ?? m.kind).toLowerCase()) ? null : <Badge>{t(KIND_LABELS[m.kind] ?? m.kind)}</Badge>}</span>
              <form action={togglePaymentMethodAction}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="active" value={String(!m.isActive)} />
                <button type="submit" role="switch" aria-checked={m.isActive} aria-label={m.isActive ? t("{name}: on", { name: m.name }) : t("{name}: off", { name: m.name })} className="flex items-center gap-2 text-[13px] font-medium">
                  <span className={cn("relative h-5 w-9 rounded-full transition-colors", m.isActive ? "bg-success" : "bg-surface-3")}>
                    <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-[var(--bg)] shadow-sm transition-[left]", m.isActive ? "start-[18px]" : "start-0.5")} />
                  </span>
                  <span className={m.isActive ? "text-success" : "text-subtle"}>{m.isActive ? t("On") : t("Off")}</span>
                </button>
              </form>
            </li>
          ))}
        </ul>
        <ActionForm action={addPaymentMethodAction} resetOnSuccess className="mt-5 grid items-end gap-3 sm:grid-cols-[1fr_160px_auto]">
          <Field label={t("Add another way to pay")} name="name"><Input id="name" name="name" placeholder={t("e.g. Meezan Bank, JazzCash")} /></Field>
          <Field label={t("Type")} name="kind">
            <Select id="kind" name="kind" defaultValue="bank">{["cash", "bank", "wallet", "card", "cheque", "other"].map((k) => <option key={k} value={k}>{t(KIND_LABELS[k])}</option>)}</Select>
          </Field>
          <SubmitButton variant="secondary">{t("Add")}</SubmitButton>
        </ActionForm>
        <form action={finishPaymentsAction} className="mt-8 border-t border-border pt-6"><button type="submit" className={buttonClass("primary", "lg")}>{t("Continue")}</button></form>
      </StepShell>
    );
  }
  if (step === "team") {
    const team = await withTenant(ctx, (tx) => listTeam(tx, ctx));
    return (
      <StepShell n={7} title={t("Add your staff")} description={t("Give each worker their own login. Their role decides what they can see and do. No staff, or want to do this later? Choose Skip for now.")}>
        <ul className="mb-5 space-y-2 text-sm">
          {team.members.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 rounded-md border border-border px-4 py-3"><span>{m.fullName} <span className="text-subtle" dir="ltr">· {m.email}</span></span><Badge tone="accent">{t(ROLE_LABELS[m.role])}</Badge></li>
          ))}
          {team.invites.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 rounded-md border border-dashed border-border-strong px-4 py-3"><span>{i.email}</span><Badge tone="warning">{t("Invited · {role}", { role: t(ROLE_LABELS[i.role]) })}</Badge></li>
          ))}
        </ul>
        <ActionForm action={inviteAction} resetOnSuccess className="grid items-end gap-3 sm:grid-cols-[1fr_180px_auto]">
          <Field label={t("Email")} name="email"><Input id="email" name="email" type="email" placeholder={"staff@example.com"} /></Field>
          <Field label={t("Role")} name="role">
            <Select id="role" name="role" defaultValue="salesperson">{assignableRoles(ctx.role).map((r) => <option key={r} value={r}>{t(ROLE_LABELS[r])}</option>)}</Select>
          </Field>
          <SubmitButton variant="secondary" pendingLabel={t("Sending…")}>{t("Send invite")}</SubmitButton>
        </ActionForm>
        <dl className="mt-4 space-y-1 text-[13px]">
          {assignableRoles(ctx.role).map((r) => <div key={r}><dt className="inline font-medium">{t("{role}:", { role: t(ROLE_LABELS[r]) })}</dt> <dd className="inline text-muted">{t(ROLE_HINTS[r])}</dd></div>)}
        </dl>
        <form action={finishTeamAction} className="mt-8 flex flex-wrap items-center gap-4 border-t border-border pt-6"><button type="submit" className={buttonClass("primary", "lg")}>{team.invites.length || team.members.length > 1 ? t("Continue") : t("Skip for now")}</button><span className="text-[13px] text-subtle">{t("You can add staff later in Settings.")}</span></form>
      </StepShell>
    );
  }
  const checklist = await withTenant(ctx, (tx) => onboardingChecklist(tx, ctx));
  return (
    <StepShell n={8} title={t("Your shop is ready")} description={t("Here is what to do first. Each one gets a tick when you do it.")}>
      <ul className="space-y-2">
        {checklist.map((c) => (
          <li key={c.key} className="flex items-center gap-3 rounded-md border border-border bg-bg px-4 py-3.5 text-[15px]">
            {c.done ? <span className="flex h-6 w-6 items-center justify-center rounded-full bg-success text-[var(--bg)]"><Check className="h-3.5 w-3.5" /></span> : <CircleDashed className="h-6 w-6 text-subtle" />}
            <span className={cn("flex-1", c.done && "text-muted line-through")}>{t(c.label)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-[14px] text-muted">{t("Have your items in an Excel sheet? After setup, you can bring in items, customers, suppliers and stock from a CSV file.")}</p>
      <form action={completeOnboardingAction} className="mt-8 border-t border-border pt-6"><button type="submit" className={buttonClass("primary", "lg")}>{t("Open my shop")}</button></form>
    </StepShell>
  );
}
