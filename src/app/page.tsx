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
import { getSession } from "@/server/context";

export const metadata = {
  title: "Autobase: the right part, every time. For car and bike parts shops",
  description: "Find the part that fits the customer's Civic, City or CG125, sell it in seconds, and know your stock, udhaar and profit. Built for spare-parts shops in Pakistan.",
};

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
  { title: "Only one person knows what fits", body: "When your senior salesman is off, the counter guesses, and the part comes back." },
  { title: "Five names for one part", body: "“Brake pad”, “pad set”, “بریک پیڈ”, a Honda number, a local number. Your notebook only knows one." },
  { title: "Stock that doesn't add up", body: "The register says six, the shelf says two, and nobody knows why." },
  { title: "Udhaar in a diary", body: "Who owes what, and since when, lives in someone's memory." },
  { title: "Load-shedding stops the counter", body: "Online-only software can't sell a spark plug without internet." },
];

const BUSINESSES = [
  { icon: Bike, name: "Bike parts shops", use: "CG125, CD70 and every other bike: fast counter sales, clutch, brake and cable parts, mechanic udhaar." },
  { icon: Car, name: "Car parts dealers", use: "Civic, City, Corolla and more: genuine and aftermarket side by side, with what really fits." },
  { icon: Warehouse, name: "Wholesalers", use: "Supplier orders, real buying costs, price changes and customer statements." },
  { icon: Wrench, name: "Workshop counters", use: "Parts by vehicle, job sales on credit, and returns of unused parts." },
  { icon: Building2, name: "Shops with branches", use: "Stock at every branch, transfers between them, and one set of reports." },
];

const STEPS = [
  { title: "Create your shop", body: "Your name, city and phone. Takes a minute." },
  { title: "Add your branch and payment methods", body: "Cash, card, bank transfer or wallet: whatever you take." },
  { title: "Add your products", body: "One by one, or bring them in from a spreadsheet." },
  { title: "Start selling", body: "Your first sale, receipt and all. Invite your staff when you're ready." },
];

const SAFE = [
  { k: "Your data is only yours", v: "Every shop's data is kept separate inside the database itself, so one shop can never see another's." },
  { k: "Nothing gets quietly changed", v: "Stock and money only move by new entries. Mistakes are corrected openly, never erased." },
  { k: "You can see who did what", v: "Voids, price changes, exports and staff changes are recorded with the name and time." },
  { k: "No guessing on fitment", v: "Unchecked parts are clearly marked. Only fits your shop has checked show as checked." },
  { k: "Your records, your export", v: "Download your reports as spreadsheets whenever you want." },
];

const FAQ = [
  { q: "Do I need internet to sell?", a: "Not at the counter. If the connection drops, keep selling: sales are saved on the device and sent when you're back online. If one can't be accepted (for example, the stock ran out meanwhile), it stays on the screen for you to sort out. It is never silently dropped. Reports, buying and settings need a connection." },
  { q: "Can my staff search in Urdu or Roman Urdu?", a: "Yes. Vehicles and parts can have other names, in English, Urdu or Roman Urdu, so “civic 2001”, “cat eye” and “سوک” all find the same car." },
  { q: "Is it for cars or bikes?", a: "Both, plus rickshaws, commercial vehicles and tractors. A shop that sells Civic parts and CG125 parts uses the same app." },
  { q: "How does it know a part fits?", a: "Your shop records it, ideally with proof such as the customer's old part or the vehicle details. Until then it shows as “not checked yet”, never as a confirmed fit." },
  { q: "Can I give credit (udhaar)?", a: "Yes. Sell on credit, take part payments, keep a running statement for every customer and supplier, and see how long each balance has been pending." },
  { q: "Will my cashier see my buying prices?", a: "No. Each person gets a role. Cashiers can sell and take payments but can't see your costs or profit." },
];

export default async function Home() {
  const session = await getSession();
  if (session?.user.emailVerifiedAt) redirect("/dashboard");

  return (
    <div className="bg-bg text-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-sm focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <SiteHeader />
      <main id="main">
        {/* 1 · HERO */}
        <HeroStage
          footer={
            <ul className="hidden flex-wrap gap-2 sm:flex">
              {["Works without internet", "Search in Urdu or English", "Udhaar built in", "All branches, one app"].map((p) => (
                <li key={p} className="flex items-center gap-2 rounded-full border border-border bg-bg/70 px-3 py-1.5 text-[13px] backdrop-blur-sm">
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-signal" /> {p}
                </li>
              ))}
            </ul>
          }
        >
          <div className="max-w-[680px] pt-[3vh] md:pt-[7vh]">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-accent motion-safe:animate-[ab-reveal_600ms_var(--ease-precise)_both]">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-signal" /> For car and bike parts shops in Pakistan
            </p>
            <h1 className="mt-4 font-display text-[clamp(42px,5.6vw,92px)] font-bold leading-[0.95] motion-safe:animate-[ab-reveal_700ms_80ms_var(--ease-precise)_both]">
              <span className="block">The right part.</span>
              <span className="block text-muted">Every time.</span>
            </h1>
            <p className="mt-6 max-w-[520px] text-[18px] leading-relaxed text-muted motion-safe:animate-[ab-reveal_700ms_160ms_var(--ease-precise)_both]">
              A customer walks in with a 2001 Civic and asks for brake pads. Autobase shows you the pads that fit, how many are on your shelf, and rings up the sale, in seconds.
            </p>
            <div className="mt-8 flex flex-wrap gap-3 motion-safe:animate-[ab-reveal_700ms_240ms_var(--ease-precise)_both]">
              <ButtonLink href="/register" variant="primary" size="lg">Set up your shop <ArrowRight className="h-4 w-4" /></ButtonLink>
              <ButtonLink href="#how" variant="secondary" size="lg">See how it works</ButtonLink>
            </div>
          </div>
        </HeroStage>

        <div className="mx-auto max-w-[1280px] px-5 md:px-10">
          {/* 2 · TRY IT */}
          <section id="how" className="scroll-mt-20 py-20 md:py-28" aria-labelledby="how-h">
            <SectionHead id="how-h" kicker="How it works" title="From “brake pad chahiye” to sold.">
              Your customer says it their way. Autobase works out the vehicle, shows the parts that fit, and tells you what&apos;s on the shelf.
            </SectionHead>
            <div className="reveal mt-12 rounded-xl border border-border bg-surface p-5 md:p-8">
              <FitmentChain />
            </div>
          </section>

          {/* 3 · PERKS */}
          <section id="perks" className="scroll-mt-20 py-20 md:py-28" aria-labelledby="perks-h">
            <SectionHead id="perks-h" kicker="What you get" title="Less guessing. More selling.">
              Everything a parts counter needs, explained in plain words.
            </SectionHead>
            <div className="mt-12">
              <Perks />
            </div>
          </section>

          {/* 4 · THE PROBLEM */}
          <section className="py-20 md:py-28" aria-labelledby="pain-h">
            <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
              <SectionHead id="pain-h" kicker="Sound familiar?" title="Most parts shops run on memory.">
                It works, until the busy season, the new salesman, or the second branch. Autobase fixes these:
              </SectionHead>
              <ol className="self-end">
                {PAINS.map((f, i) => (
                  <li key={f.title} className="reveal grid grid-cols-[2.5rem_1fr] gap-3 border-t border-border py-5">
                    <span className="text-[13px] font-semibold tabular-nums text-accent">{String(i + 1).padStart(2, "0")}</span>
                    <div>
                      <h3 className="text-[17px] font-semibold">{f.title}</h3>
                      <p className="mt-1 text-[15px] leading-relaxed text-muted">{f.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* 5 · ONE APP */}
          <section id="os" className="scroll-mt-20 py-20 md:py-28" aria-labelledby="os-h">
            <SectionHead id="os-h" kicker="One app" title="Your whole shop, in one place.">
              When you make a sale, your stock, cash and the customer&apos;s balance all update together, so your reports always match the counter.
            </SectionHead>
            <div className="reveal mt-12">
              <OsSchematic />
            </div>
          </section>

          {/* 6 · WHO IT'S FOR */}
          <section className="py-20 md:py-28" aria-labelledby="biz-h">
            <SectionHead id="biz-h" kicker="Who it's for" title="From one counter to many branches." />
            <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {BUSINESSES.map((b) => (
                <li key={b.name} className="reveal rounded-lg border border-border bg-surface p-5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-md bg-surface-2"><b.icon className="h-5 w-5" aria-hidden /></span>
                  <h3 className="mt-4 text-[17px] font-semibold">{b.name}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{b.use}</p>
                </li>
              ))}
            </ul>
          </section>

          {/* 7 · GETTING STARTED */}
          <section className="py-20 md:py-28" aria-labelledby="start-h">
            <SectionHead id="start-h" kicker="Getting started" title="Selling in four steps." />
            <ol className="mt-12 grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s.title} className="reveal bg-surface p-6">
                  <span className="font-display text-[44px] font-bold leading-none text-border-strong">{i + 1}</span>
                  <h3 className="mt-5 text-[18px] font-semibold">{s.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{s.body}</p>
                </li>
              ))}
            </ol>
          </section>

          {/* 8 · SAFE */}
          <section id="trust" className="scroll-mt-20 py-20 md:py-28" aria-labelledby="trust-h">
            <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
              <SectionHead id="trust-h" kicker="Your data, safe" title="Built to be trusted.">
                No badges or certificates we don&apos;t have. Just how it works.
              </SectionHead>
              <dl>
                {SAFE.map((t) => (
                  <div key={t.k} className="reveal border-t border-border py-5">
                    <dt className="text-[17px] font-semibold">{t.k}</dt>
                    <dd className="mt-1 text-[15px] leading-relaxed text-muted">{t.v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          {/* 9 · FAQ */}
          <section id="faq" className="scroll-mt-20 py-20 md:py-28" aria-labelledby="faq-h">
            <SectionHead id="faq-h" kicker="Questions" title="Good questions, straight answers." />
            <div className="mt-10 max-w-3xl">
              {FAQ.map((f) => (
                <details key={f.q} className="group border-t border-border py-1 last:border-b">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <ChevronDown className="h-5 w-5 shrink-0 text-subtle transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <p className="pb-5 pr-8 text-[15.5px] leading-relaxed text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        </div>

        {/* 10 · FINAL CTA */}
        <section className="bg-ink text-ink-fg" aria-labelledby="cta-h">
          <div className="mx-auto grid max-w-[1280px] gap-10 px-5 py-24 md:grid-cols-[1.4fr_1fr] md:px-10 md:py-32">
            <h2 id="cta-h" className="font-display text-[clamp(36px,6vw,84px)] font-bold leading-[0.95]">Your shop, sorted.</h2>
            <div className="flex flex-col justify-end gap-6">
              <p className="text-[18px] leading-relaxed opacity-75">Set up your shop, add your products and make your first sale today. Whether it&apos;s Civic parts, CG125 parts or both.</p>
              <div className="flex flex-wrap gap-3">
                <ButtonLink href="/register" variant="primary" size="lg">Set up your shop <ArrowRight className="h-4 w-4" /></ButtonLink>
                <Link href="/login" className="inline-flex h-11 items-center gap-1.5 rounded-sm border border-current/25 px-5 text-[15px] font-medium transition-colors hover:border-current/60">Sign in <ArrowUpRight className="h-4 w-4" /></Link>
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
            <p className="mt-3 max-w-sm text-[14px] text-muted">The right part, every time. For car and bike spare-parts shops in Pakistan.</p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-2 text-[14px]">
            <Link href="/register" className="text-muted hover:text-fg">Set up your shop</Link>
            <Link href="/login" className="text-muted hover:text-fg">Sign in</Link>
            <Link href="/forgot-password" className="text-muted hover:text-fg">Forgot password</Link>
            <a href="#faq" className="text-muted hover:text-fg">Questions</a>
          </nav>
        </div>
        <div className="mx-auto flex max-w-[1280px] items-center justify-between border-t border-border px-5 py-4 text-[12.5px] text-subtle md:px-10">
          <span>© {new Date().getFullYear()} Autobase</span>
          <span>Honda, Civic, City and CG125 are trademarks of their owners, used here only to name vehicles.</span>
        </div>
      </footer>
    </div>
  );
}
