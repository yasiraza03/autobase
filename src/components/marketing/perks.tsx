import type { ReactNode } from "react";
import { Check, CircleAlert, CloudOff, RefreshCw, Lock } from "lucide-react";
import { getT } from "@/i18n/server";
import type { T } from "@/i18n/translate-core";

/**
 * Perks, each with a small visual "vignette" made from the app's own visual
 * language. All figures are sample data and the section says so.
 */
type Perk = { title: string; body: string; visual: ReactNode; wide?: boolean };

const Row = ({ l, r, tone }: { l: ReactNode; r: ReactNode; tone?: "warn" | "ok" }) => (
  <div className="flex items-center justify-between gap-3 border-b border-border py-2 text-[13.5px] last:border-0">
    <span className="min-w-0 truncate">{l}</span>
    <span className={tone === "warn" ? "shrink-0 tabular-nums text-warning" : tone === "ok" ? "shrink-0 tabular-nums text-success" : "shrink-0 tabular-nums text-muted"}>{r}</span>
  </div>
);

const perks = (t: T): Perk[] => [
  {
    title: t("Never sell the wrong part"),
    body: t("Every part shows whether it really fits the customer's car or bike. Checked fits look different from guesses, so a new salesman can sell like your most experienced one."),
    wide: true,
    visual: (
      <div className="space-y-2">
        {[
          { n: t("Brake pads · Genuine Honda"), s: t("Fits your 2001 Civic"), ok: true },
          { n: t("Brake pads · Aftermarket A"), s: t("Fits · checked by your shop"), ok: true },
          { n: t("Brake pads · Aftermarket B"), s: t("Not checked yet"), ok: false },
        ].map((x) => (
          <div key={x.n} className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2.5">
            <span className="text-[13.5px] font-medium">{x.n}</span>
            <span className={`flex shrink-0 items-center gap-1 text-[12.5px] ${x.ok ? "text-success" : "text-warning"}`}>
              {x.ok ? <Check className="h-3.5 w-3.5" aria-hidden /> : <CircleAlert className="h-3.5 w-3.5" aria-hidden />}
              {x.s}
            </span>
          </div>
        ))}
      </div>
    ),
  },
  {
    title: t("Search the way customers talk"),
    body: t("“Civic 2001”, “cat eye”, “سوک”: they all find the same car. Part names and numbers work too."),
    visual: (
      <div className="flex flex-col items-start gap-2">
        {["civic 2001 brake pad", "cat eye pads", "سوک بریک پیڈ"].map((q) => (
          <span key={q} dir="auto" className="rounded-full border border-border bg-surface px-3 py-1.5 text-[13.5px]">{q}</span>
        ))}
        <span className="mt-1 flex items-center gap-2 text-[13.5px] font-semibold"><span aria-hidden className="h-2 w-2 rounded-full bg-signal" /> {t("Honda Civic 2001 · Front brake pads")}</span>
      </div>
    ),
  },
  {
    title: t("Keep selling when the light goes"),
    body: t("No internet, no problem at the counter. Sales are saved on the device and sent once you're back online. Nothing gets lost."),
    visual: (
      <div className="space-y-2">
        <div className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-[13.5px] text-warning">
          <CloudOff className="h-4 w-4" aria-hidden /> {t("Offline · still selling")}
        </div>
        <div className="flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-[13.5px] text-muted">
          <RefreshCw className="h-4 w-4" aria-hidden /> {t("{n} sales saved, will sync", { n: 3 })}
        </div>
      </div>
    ),
  },
  {
    title: t("Know exactly who owes you"),
    body: t("Udhaar for mechanics and workshops, with balances, statements and how long each payment has been pending. No more diaries."),
    visual: (
      <div className="rounded-md border border-border bg-surface px-3 py-1">
        <Row l="Khan Autos" r={t("Rs {amount} · {n} days", { amount: "18,500", n: 32 })} tone="warn" />
        <Row l="Bilal Motors" r={t("Rs {amount} · {n} days", { amount: "6,200", n: 9 })} />
        <Row l="City Workshop" r={t("Paid up")} tone="ok" />
      </div>
    ),
  },
  {
    title: t("Reorder before you run out"),
    body: t("See what's running low and turn it into a supplier order in a few taps. Fast-moving Civic and CG125 parts stay on the shelf."),
    visual: (
      <div className="rounded-md border border-border bg-surface px-3 py-1">
        <Row l={t("Civic brake pads")} r={t("{n} left", { n: 2 })} tone="warn" />
        <Row l={t("CG125 clutch plates")} r={t("{n} left", { n: 4 })} tone="warn" />
        <Row l={t("City air filter")} r={t("{n} in stock", { n: 14 })} />
      </div>
    ),
  },
  {
    title: t("See today's profit, today"),
    body: t("Sales, profit and cash for the day, ready at closing time. Every number shows how it was worked out."),
    visual: (
      <div>
        <div className="text-[12.5px] text-subtle">{t("Profit today")}</div>
        <div className="font-display text-[44px] font-bold leading-none tabular-nums" dir="ltr">Rs 42,300</div>
        <div className="mt-2 text-[13px] text-muted">{t("from {n} sales · cash Rs {cash}", { n: 61, cash: "96,800" })}</div>
      </div>
    ),
  },
  {
    title: t("All your branches, one screen"),
    body: t("Stock at every shop and godown, transfers between them, and one set of reports."),
    visual: (
      <div className="rounded-md border border-border bg-surface px-3 py-1">
        <Row l={t("Main shop")} r={t("{n} pads", { n: 6 })} />
        <Row l={t("Branch 2")} r={t("{n} pads", { n: 4 })} />
        <Row l={t("Godown")} r={t("{n} pads", { n: 40 })} />
      </div>
    ),
  },
  {
    title: t("Staff see only what they should"),
    body: t("Cashiers sell, managers manage, the owner sees everything. Cashiers never see what you paid for a part."),
    visual: (
      <div className="space-y-1.5 text-[13.5px]">
        {[
          [t("Owner"), t("Everything")],
          [t("Manager"), t("Stock, buying, reports")],
          [t("Cashier"), t("Sell and take payments")],
        ].map(([r, d]) => (
          <div key={r} className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface px-3 py-2">
            <span className="font-medium">{r}</span>
            <span className="flex items-center gap-1.5 text-muted"><Lock className="h-3 w-3" aria-hidden />{d}</span>
          </div>
        ))}
      </div>
    ),
  },
];

export async function Perks() {
  const t = await getT();
  return (
    <div>
      <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {perks(t).map((p) => (
          <li key={p.title} className={`reveal flex flex-col rounded-lg border border-border bg-surface-2/60 p-6 ${p.wide ? "lg:col-span-2" : ""}`}>
            <h3 className="text-[20px] font-semibold leading-tight tracking-[-0.015em]">{p.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">{p.body}</p>
            <div className="mt-6 flex-1" />
            <div aria-hidden>{p.visual}</div>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-[12.5px] text-subtle">{t("Names and figures above are samples to show the idea.")}</p>
    </div>
  );
}
