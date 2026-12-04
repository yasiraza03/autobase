import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Boxes, ReceiptText, ScanSearch, ShieldCheck, WifiOff, Wrench } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { getSession } from "@/server/context";

export default async function Home() {
  const session = await getSession();
  if (session?.user.emailVerifiedAt) redirect("/dashboard");
  const features = [
    { icon: ScanSearch, title: "Parts intelligence", body: "Search by vehicle, part name, OEM or aftermarket number — in English, Urdu or Roman Urdu. Fitment shows as verified, unverified or disputed. Never guessed." },
    { icon: ReceiptText, title: "Fast counter POS", body: "Keyboard-first checkout with barcode scanning, split and credit payments, returns and thermal receipts." },
    { icon: WifiOff, title: "Works offline", body: "Sales made during an outage are queued on the device and synced safely. Nothing is silently dropped." },
    { icon: Boxes, title: "Stock you can trust", body: "Every unit is a ledger entry: purchases, sales, returns, damage, transfers and counts, with landed cost." },
    { icon: Wrench, title: "Workshops & credit", body: "Customer and supplier balances, statements, ageing and collections in one place." },
    { icon: ShieldCheck, title: "Roles & audit", body: "Owners, managers, cashiers and accountants each see what they need. Sensitive actions are logged." },
  ];
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <ButtonLink href="/login" variant="ghost">Sign in</ButtonLink>
          <ButtonLink href="/register" variant="primary">Create account</ButtonLink>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-6">
        <section className="py-16 sm:py-24">
          <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-accent">Car & motorcycle spare parts</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-[1.1] tracking-tight sm:text-[52px]">The operating system for your parts business.</h1>
          <p className="mt-5 max-w-2xl text-lg text-muted">Find the right part for the customer&apos;s vehicle, sell it in seconds, and know your stock, margins and balances — across every branch.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/register" variant="primary" size="lg">Start free <ArrowRight className="h-4 w-4" /></ButtonLink>
            <ButtonLink href="/login" variant="secondary" size="lg">I have an account</ButtonLink>
          </div>
        </section>
        <section className="grid gap-4 pb-20 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="rounded-xl border border-border bg-surface p-5 shadow-card">
              <f.icon className="h-5 w-5 text-accent" />
              <h2 className="mt-3 font-semibold">{f.title}</h2>
              <p className="mt-1.5 text-sm text-muted">{f.body}</p>
            </div>
          ))}
        </section>
      </main>
      <footer className="border-t border-border py-6 text-center text-xs text-subtle">
        Autobase · Built for Pakistan&apos;s spare-parts markets · <Link href="/login" className="hover:text-fg">Sign in</Link>
      </footer>
    </div>
  );
}
