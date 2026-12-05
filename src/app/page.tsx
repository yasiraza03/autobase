import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ArrowUpRight, Bike, Building2, Car, ChevronDown, Warehouse, Wrench } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { HeroStage } from "@/components/marketing/hero-stage";
import { FitmentChain } from "@/components/marketing/fitment-chain";
import { OsSchematic } from "@/components/marketing/os-schematic";
import { Perks } from "@/components/marketing/perks";
import { SiteHeader } from "@/components/marketing/site-header";
import { LanguageMenu } from "@/components/shell/language-menu";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";
import { getSession } from "@/server/context";

export async function generateMetadata() {
  const t = await getT();
  return {
    title: t("Autobase: the right part, every time. For car and bike parts shops"),
    description: t("Find the part that fits the customer's Civic, City or CG125, sell it in seconds, and know your stock, udhaar and profit. Built for spare-parts shops in Pakistan."),
  };
}

function SectionHead({ kicker, title, children, id }: { kicker: string; title: React.ReactNode; children?: React.ReactNode; id: string }) {
  return (
    <div className="reveal max-w-3xl">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-accent">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-signal" /> {kicker}
      </p>
      <h2 id={id} className="mt-3 font-display text-[clamp(30px,4.4vw,58px)] font-bold leading-[1]">{title}</h2>
      {children ? <div className="mt-5 text-[18px] leading-relaxed text-muted">{children}</div> : null}
    </div>
  );
}

const PAINS = [
  { title: msg("Only one person knows what fits"), body: msg("When your senior salesman is off, the counter guesses, and the part comes back.") },
  { title: msg("Five names for one part"), body: msg("“Brake pad”, “pad set”, “بریک پیڈ”, a Honda number, a local number. Your notebook only knows one.") },
  { title: msg("Stock that doesn't add up"), body: msg("The register says six, the shelf says two, and nobody knows why.") },
  { title: msg("Udhaar in a diary"), body: msg("Who owes what, and since when, lives in someone's memory.") },
  { title: msg("Load-shedding stops the counter"), body: msg("Online-only software can't sell a spark plug without internet.") },
];

const BUSINESSES = [
  { icon: Bike, name: msg("Bike parts shops"), use: msg("CG125, CD70 and every other bike: fast counter sales, clutch, brake and cable parts, mechanic udhaar.") },
  { icon: Car, name: msg("Car parts dealers"), use: msg("Civic, City, Corolla and more: genuine and aftermarket side by side, with what really fits.") },
  { icon: Warehouse, name: msg("Wholesalers"), use: msg("Supplier orders, real buying costs, price changes and customer statements.") },
  { icon: Wrench, name: msg("Workshop counters"), use: msg("Parts by vehicle, job sales on credit, and returns of unused parts.") },
  { icon: Building2, name: msg("Shops with branches"), use: msg("Stock at every branch, transfers between them, and one set of reports.") },
];

const HERO_PILLS = [msg("Works without internet"), msg("Search in Urdu or English"), msg("Udhaar built in"), msg("All branches, one app")];

const STEPS = [
  { title: msg("Create your shop"), body: msg("Your name, city and phone. Takes a minute.") },
  { title: msg("Add your branch and payment methods"), body: msg("Cash, card, bank transfer or wallet: whatever you take.") },
  { title: msg("Add your products"), body: msg("One by one, or bring them in from a spreadsheet.") },
  { title: msg("Start selling"), body: msg("Your first sale, receipt and all. Invite your staff when you're ready.") },
];

const SAFE = [
  { k: msg("Your data is only yours"), v: msg("Every shop's data is kept separate inside the database itself, so one shop can never see another's.") },
  { k: msg("Nothing gets quietly changed"), v: msg("Stock and money only move by new entries. Mistakes are corrected openly, never erased.") },
  { k: msg("You can see who did what"), v: msg("Voids, price changes, exports and staff changes are recorded with the name and time.") },
  { k: msg("No guessing on fitment"), v: msg("Unchecked parts are clearly marked. Only fits your shop has checked show as checked.") },
  { k: msg("Your records, your export"), v: msg("Download your reports as spreadsheets whenever you want.") },
];

const FAQ = [
  { q: msg("Do I need internet to sell?"), a: msg("Not at the counter. If the connection drops, keep selling: sales are saved on the device and sent when you're back online. If one can't be accepted (for example, the stock ran out meanwhile), it stays on the screen for you to sort out. It is never silently dropped. Reports, buying and settings need a connection.") },
  { q: msg("Can my staff search in Urdu or Roman Urdu?"), a: msg("Yes. Vehicles and parts can have other names, in English, Urdu or Roman Urdu, so “civic 2001”, “cat eye” and “سوک” all find the same car.") },
  { q: msg("Is it for cars or bikes?"), a: msg("Both, plus rickshaws, commercial vehicles and tractors. A shop that sells Civic parts and CG125 parts uses the same app.") },
  { q: msg("How does it know a part fits?"), a: msg("Your shop records it, ideally with proof such as the customer's old part or the vehicle details. Until then it shows as “not checked yet”, never as a confirmed fit.") },
  { q: msg("Can I give credit (udhaar)?"), a: msg("Yes. Sell on credit, take part payments, keep a running statement for every customer and supplier, and see how long each balance has been pending.") },
  { q: msg("Will my cashier see my buying prices?"), a: msg("No. Each person gets a role. Cashiers can sell and take payments but can't see your costs or profit.") },
];

export default async function Home() {
  const session = await getSession();
  if (session?.user.emailVerifiedAt) redirect("/dashboard");
  const t = await getT();

  return (
    <div className="bg-bg text-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-3 focus:z-50 focus:rounded-sm focus:bg-surface focus:px-3 focus:py-2">{t("Skip to content")}</a>
      <SiteHeader />
      <main id="main">
        {/* 1 · HERO */}
        <HeroStage
          footer={
            <ul className="hidden flex-wrap gap-2 sm:flex">
              {HERO_PILLS.map((p) => (
                <li key={p} className="flex items-center gap-2 rounded-full border border-border bg-bg/70 px-3 py-1.5 text-[13px] backdrop-blur-sm">
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-signal" /> {t(p)}
                </li>
              ))}
            </ul>
          }
        >
          <div className="max-w-[680px] pt-[3vh] md:pt-[7vh]">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-accent motion-safe:animate-[ab-reveal_600ms_var(--ease-precise)_both]">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-signal" /> {t("For car and bike parts shops in Pakistan")}
            </p>
            <h1 className="mt-4 font-display text-[clamp(42px,5.6vw,92px)] font-bold leading-[0.95] motion-safe:animate-[ab-reveal_700ms_80ms_var(--ease-precise)_both]">
              <span className="block">{t("The right part.")}</span>
              <span className="block text-muted">{t("Every time.")}</span>
            </h1>
            <p className="mt-6 max-w-[520px] text-[18px] leading-relaxed text-muted motion-safe:animate-[ab-reveal_700ms_160ms_var(--ease-precise)_both]">
              {t("A customer walks in with a 2001 Civic and asks for brake pads. Autobase shows you the pads that fit, how many are on your shelf, and rings up the sale, in seconds.")}
            </p>
            <div className="mt-8 flex flex-wrap gap-3 motion-safe:animate-[ab-reveal_700ms_240ms_var(--ease-precise)_both]">
              <ButtonLink href="/register" variant="primary" size="lg">{t("Set up your shop")} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" /></ButtonLink>
              <ButtonLink href="#how" variant="secondary" size="lg">{t("See how it works")}</ButtonLink>
            </div>
          </div>
        </HeroStage>

        <div className="mx-auto max-w-[1280px] px-5 md:px-10">
          {/* 2 · TRY IT */}
          <section id="how" className="scroll-mt-20 py-20 md:py-28" aria-labelledby="how-h">
            <SectionHead id="how-h" kicker={t("How it works")} title={t("From “brake pad chahiye” to sold.")}>
              {t("Your customer says it their way. Autobase works out the vehicle, shows the parts that fit, and tells you what's on the shelf.")}
            </SectionHead>
            <div className="reveal mt-12 rounded-xl border border-border bg-surface p-5 md:p-8">
              <FitmentChain />
            </div>
          </section>

          {/* 3 · PERKS */}
          <section id="perks" className="scroll-mt-20 py-20 md:py-28" aria-labelledby="perks-h">
            <SectionHead id="perks-h" kicker={t("What you get")} title={t("Less guessing. More selling.")}>
              {t("Everything a parts counter needs, explained in plain words.")}
            </SectionHead>
            <div className="mt-12">
              <Perks />
            </div>
          </section>

          {/* 4 · THE PROBLEM */}
          <section className="py-20 md:py-28" aria-labelledby="pain-h">
            <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
              <SectionHead id="pain-h" kicker={t("Sound familiar?")} title={t("Most parts shops run on memory.")}>
                {t("It works, until the busy season, the new salesman, or the second branch. Autobase fixes these:")}
              </SectionHead>
              <ol className="self-end">
                {PAINS.map((f, i) => (
                  <li key={f.title} className="reveal grid grid-cols-[2.5rem_1fr] gap-3 border-t border-border py-5">
                    <span className="text-[13px] font-semibold tabular-nums text-accent">{String(i + 1).padStart(2, "0")}</span>
                    <div>
                      <h3 className="text-[17px] font-semibold">{t(f.title)}</h3>
                      <p className="mt-1 text-[15px] leading-relaxed text-muted">{t(f.body)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* 5 · ONE APP */}
          <section id="os" className="scroll-mt-20 py-20 md:py-28" aria-labelledby="os-h">
            <SectionHead id="os-h" kicker={t("One app")} title={t("Your whole shop, in one place.")}>
              {t("When you make a sale, your stock, cash and the customer's balance all update together, so your reports always match the counter.")}
            </SectionHead>
            <div className="reveal mt-12">
              <OsSchematic />
            </div>
          </section>

          {/* 6 · WHO IT'S FOR */}
          <section className="py-20 md:py-28" aria-labelledby="biz-h">
            <SectionHead id="biz-h" kicker={t("Who it's for")} title={t("From one counter to many branches.")} />
            <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {BUSINESSES.map((b) => (
                <li key={b.name} className="reveal rounded-lg border border-border bg-surface p-5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-md bg-surface-2"><b.icon className="h-5 w-5" aria-hidden /></span>
                  <h3 className="mt-4 text-[17px] font-semibold">{t(b.name)}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{t(b.use)}</p>
                </li>
              ))}
            </ul>
          </section>

          {/* 7 · GETTING STARTED */}
          <section className="py-20 md:py-28" aria-labelledby="start-h">
            <SectionHead id="start-h" kicker={t("Getting started")} title={t("Selling in four steps.")} />
            <ol className="mt-12 grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s.title} className="reveal bg-surface p-6">
                  <span className="font-display text-[44px] font-bold leading-none text-border-strong">{i + 1}</span>
                  <h3 className="mt-5 text-[18px] font-semibold">{t(s.title)}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{t(s.body)}</p>
                </li>
              ))}
            </ol>
          </section>

          {/* 8 · SAFE */}
          <section id="trust" className="scroll-mt-20 py-20 md:py-28" aria-labelledby="trust-h">
            <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
              <SectionHead id="trust-h" kicker={t("Your data, safe")} title={t("Built to be trusted.")}>
                {t("No badges or certificates we don't have. Just how it works.")}
              </SectionHead>
              <dl>
                {SAFE.map((x) => (
                  <div key={x.k} className="reveal border-t border-border py-5">
                    <dt className="text-[17px] font-semibold">{t(x.k)}</dt>
                    <dd className="mt-1 text-[15px] leading-relaxed text-muted">{t(x.v)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          {/* 9 · FAQ */}
          <section id="faq" className="scroll-mt-20 py-20 md:py-28" aria-labelledby="faq-h">
            <SectionHead id="faq-h" kicker={t("Questions")} title={t("Good questions, straight answers.")} />
            <div className="mt-10 max-w-3xl">
              {FAQ.map((f) => (
                <details key={f.q} className="group border-t border-border py-1 last:border-b">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">
                    {t(f.q)}
                    <ChevronDown className="h-5 w-5 shrink-0 text-subtle transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <p className="pb-5 pe-8 text-[15.5px] leading-relaxed text-muted">{t(f.a)}</p>
                </details>
              ))}
            </div>
          </section>
        </div>

        {/* 10 · FINAL CTA */}
        <section className="bg-ink text-ink-fg" aria-labelledby="cta-h">
          <div className="mx-auto grid max-w-[1280px] gap-10 px-5 py-24 md:grid-cols-[1.4fr_1fr] md:px-10 md:py-32">
            <h2 id="cta-h" className="font-display text-[clamp(36px,6vw,84px)] font-bold leading-[0.95]">{t("Your shop, sorted.")}</h2>
            <div className="flex flex-col justify-end gap-6">
              <p className="text-[18px] leading-relaxed opacity-75">{t("Set up your shop, add your products and make your first sale today. Whether it's Civic parts, CG125 parts or both.")}</p>
              <div className="flex flex-wrap gap-3">
                <ButtonLink href="/register" variant="primary" size="lg">{t("Set up your shop")} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" /></ButtonLink>
                <Link href="/login" className="inline-flex h-11 items-center gap-1.5 rounded-sm border border-current/25 px-5 text-[15px] font-medium transition-colors hover:border-current/60">{t("Sign in")} <ArrowUpRight className="h-4 w-4 rtl:-scale-x-100" /></Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER: real links only */}
      <footer className="border-t border-border">
        <div className="mx-auto grid max-w-[1280px] gap-8 px-5 py-10 md:grid-cols-[1fr_auto] md:px-10">
          <div>
            <Logo />
            <p className="mt-3 max-w-sm text-[14px] text-muted">{t("The right part, every time. For car and bike spare-parts shops in Pakistan.")}</p>
          </div>
          <div className="flex flex-col gap-6 md:items-end">
            <nav aria-label={t("Footer")} className="grid grid-cols-2 gap-x-12 gap-y-2 text-[14px]">
              <Link href="/register" className="text-muted hover:text-fg">{t("Set up your shop")}</Link>
              <Link href="/login" className="text-muted hover:text-fg">{t("Sign in")}</Link>
              <Link href="/forgot-password" className="text-muted hover:text-fg">{t("Forgot password")}</Link>
              <a href="#faq" className="text-muted hover:text-fg">{t("Questions")}</a>
            </nav>
            <LanguageMenu placement="up" />
          </div>
        </div>
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-4 text-[12.5px] text-subtle md:px-10">
          <span dir="ltr">© {new Date().getFullYear()} Autobase</span>
          <span>{t("Honda, Civic, City and CG125 are trademarks of their owners, used here only to name vehicles.")}</span>
        </div>
      </footer>
    </div>
  );
}
