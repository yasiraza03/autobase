"use client";

import { useState } from "react";
import { Check, CircleAlert } from "lucide-react";
import { cn } from "@/lib/text";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/msg";

type Option = { name: string; fit: "exact" | "checked" | "unchecked"; price: number };
type Example = {
  key: string;
  tab: string;
  says: string;
  vehicle: { name: string; meta: string; aliases: string[] };
  part: string;
  options: Option[];
  stock: { branch: string; qty: number }[];
};

// Illustrative examples showing the workflow. Prices and stock are sample figures.
const EXAMPLES: Example[] = [
  {
    key: "civic",
    tab: "Civic 2001",
    says: "2001 civic ke brake pad chahiye",
    vehicle: { name: "Honda Civic 2001", meta: msg("7th generation · 1.6 · sedan"), aliases: ["civic 2001", "سوک", "cat eye", "7th gen"] },
    part: msg("Front brake pads"),
    options: [
      { name: msg("Genuine Honda"), fit: "exact", price: 8900 },
      { name: msg("Aftermarket A"), fit: "checked", price: 4200 },
      { name: msg("Aftermarket B"), fit: "unchecked", price: 3500 },
    ],
    stock: [
      { branch: msg("Main shop"), qty: 6 },
      { branch: msg("Branch 2"), qty: 4 },
    ],
  },
  {
    key: "city",
    tab: "City",
    says: "city aspire ka air filter",
    vehicle: { name: "Honda City", meta: msg("1.3 · Aspire · sedan"), aliases: ["city", "سٹی", "aspire"] },
    part: msg("Engine air filter"),
    options: [
      { name: msg("Genuine Honda"), fit: "exact", price: 2600 },
      { name: msg("Aftermarket C"), fit: "checked", price: 1150 },
      { name: msg("Aftermarket D"), fit: "unchecked", price: 900 },
    ],
    stock: [
      { branch: msg("Main shop"), qty: 14 },
      { branch: msg("Branch 2"), qty: 0 },
    ],
  },
  {
    key: "cg125",
    tab: "CG125",
    says: "125 ki clutch plate",
    vehicle: { name: "Honda CG125", meta: msg("Motorcycle · 125cc"), aliases: ["CG 125", "سی جی", "125"] },
    part: msg("Clutch plates"),
    options: [
      { name: msg("Genuine Honda"), fit: "exact", price: 2350 },
      { name: msg("Aftermarket E"), fit: "checked", price: 950 },
      { name: msg("Aftermarket F"), fit: "unchecked", price: 700 },
    ],
    stock: [
      { branch: msg("Main shop"), qty: 22 },
      { branch: msg("Branch 2"), qty: 9 },
    ],
  },
];

const FIT = {
  exact: { label: msg("Exact match"), cls: "text-success", icon: Check },
  checked: { label: msg("Fits · checked by your shop"), cls: "text-success", icon: Check },
  unchecked: { label: msg("Not checked yet · confirm first"), cls: "text-warning", icon: CircleAlert },
};

const rs = (n: number) => `Rs ${n.toLocaleString("en-PK")}`;

function Step({ n, title, children, last }: { n: number; title: string; children: React.ReactNode; last?: boolean }) {
  return (
    <li className="relative flex flex-col">
      {!last ? <span aria-hidden className="absolute -end-3 top-[15px] hidden h-px w-6 bg-border-strong lg:block" /> : null}
      <div className="flex items-center gap-2.5">
        <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full border border-border-strong bg-bg text-[12px] font-semibold tabular-nums">{n}</span>
        <span className="text-[13px] font-semibold text-muted">{title}</span>
      </div>
      <div className="mt-3 flex-1 rounded-md border border-border bg-bg/60 p-4">{children}</div>
    </li>
  );
}

export function FitmentChain() {
  const t = useT();
  const [key, setKey] = useState(EXAMPLES[0].key);
  const ex = EXAMPLES.find((e) => e.key === key)!;
  const total = ex.stock.reduce((s, b) => s + b.qty, 0);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div role="tablist" aria-label={t("Choose a Honda")} className="inline-flex rounded-full border border-border bg-surface-2 p-1">
          {EXAMPLES.map((e) => (
            <button
              key={e.key}
              role="tab"
              aria-selected={e.key === key}
              aria-controls="fitment-chain-panel"
              onClick={() => setKey(e.key)}
              className={cn("h-9 rounded-full px-4 text-[14px] font-medium text-muted transition-colors hover:text-fg", e.key === key && "bg-surface text-fg shadow-card")}
            >
              {e.tab}
            </button>
          ))}
        </div>
        <span className="text-[13px] text-subtle">{t("Tap a Honda to see it work")}</span>
      </div>

      <ol id="fitment-chain-panel" role="tabpanel" key={ex.key} className="mt-8 grid gap-6 lg:grid-cols-4 [&>li]:motion-safe:animate-[ab-reveal_420ms_var(--ease-precise)_both] [&>li:nth-child(2)]:[animation-delay:70ms] [&>li:nth-child(3)]:[animation-delay:140ms] [&>li:nth-child(4)]:[animation-delay:210ms]">
        <Step n={1} title={t("Customer says")}>
          <p dir="ltr" className="text-start text-[19px] font-semibold leading-snug rtl:text-end">“{ex.says}”</p>
          <p className="mt-3 text-[13px] text-muted">{t("You type it exactly like that. English, Urdu or Roman Urdu.")}</p>
        </Step>
        <Step n={2} title={t("Autobase understands")}>
          <div className="text-[17px] font-semibold">{ex.vehicle.name}</div>
          <div className="text-[13px] text-muted">{t(ex.vehicle.meta)}</div>
          <div className="mt-3 text-[12px] text-subtle">{t("Also known as")}</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {ex.vehicle.aliases.map((a) => <span key={a} className="rounded-full border border-border bg-surface px-2 py-0.5 text-[12px]">{a}</span>)}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[14px] font-medium">
            <span aria-hidden className="h-2 w-2 rounded-full bg-signal" /> {t(ex.part)}
          </div>
        </Step>
        <Step n={3} title={t("Parts that fit")}>
          <ul className="space-y-3">
            {ex.options.map((o) => {
              const f = FIT[o.fit];
              return (
                <li key={o.name}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{t(o.name)}</span>
                    <span dir="ltr" className="tabular-nums text-[14px]">{rs(o.price)}</span>
                  </div>
                  <div className={cn("mt-0.5 flex items-center gap-1 text-[12.5px]", f.cls)}>
                    <f.icon className="h-3.5 w-3.5" aria-hidden /> {t(f.label)}
                  </div>
                </li>
              );
            })}
          </ul>
        </Step>
        <Step n={4} title={t("On your shelf")} last>
          <div className="font-display text-[40px] font-bold leading-none tabular-nums">{total}</div>
          <div className="text-[13px] text-muted">{t("in stock right now")}</div>
          <ul className="mt-3 space-y-1.5 text-[14px]">
            {ex.stock.map((s) => (
              <li key={s.branch} className="flex justify-between gap-2 border-b border-border pb-1.5">
                <span className="text-muted">{t(s.branch)}</span>
                <span className={cn("tabular-nums", s.qty === 0 && "text-warning")}>{s.qty === 0 ? t("Out of stock") : s.qty}</span>
              </li>
            ))}
          </ul>
        </Step>
      </ol>
      <p className="mt-6 text-[12.5px] text-subtle">{t("Example for illustration. Prices and stock are sample figures; in your shop they come from your own records.")}</p>
    </div>
  );
}
