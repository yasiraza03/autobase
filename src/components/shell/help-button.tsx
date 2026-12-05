"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown, LifeBuoy, MessageCircle, MessageCircleQuestion, Phone, X } from "lucide-react";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/msg";
import { telHref, whatsappHref } from "@/lib/phone";

/** Short answers to what people ask most, each with a button that takes them there. */
const HOW_TO: { q: string; a: string; href: string; go: string; permission?: string }[] = [
  { q: msg("How do I make a sale?"), a: msg("Tap Sell. Search or scan the items, check the total, then tap Complete sale."), href: "/pos", go: msg("Open Sell"), permission: "sales.create" },
  { q: msg("How do I give an item on credit (udhaar)?"), a: msg("In Sell, choose the customer first. Take whatever they pay now; the rest is added to what they owe you."), href: "/pos", go: msg("Open Sell"), permission: "sales.create" },
  { q: msg("A customer paid back money. Where do I write it?"), a: msg("Open Customers & credit, tap the customer's name, and enter the amount under Take payment."), href: "/customers?balance=1", go: msg("See who owes you"), permission: "customers.collect" },
  { q: msg("How do I add a new item?"), a: msg("Open Items & prices and tap Add item. Only the name and price are needed; you can add the rest later."), href: "/products/new", go: msg("Add an item"), permission: "products.manage" },
  { q: msg("How do I write down an expense?"), a: msg("Open Expenses, type what it was for and how much, and save."), href: "/expenses", go: msg("Open Expenses"), permission: "expenses.manage" },
  { q: msg("How do I add a staff member?"), a: msg("Open Settings, then Team, and type their email. They get a link to join."), href: "/settings/team", go: msg("Open Team"), permission: "team.manage" },
];

export function HelpButton({ permissions, whatsapp, phone }: { permissions: string[]; whatsapp?: string; phone?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const allowed = new Set(permissions);
  const wa = whatsappHref(whatsapp, t("Assalam o Alaikum, I need help with Autobase."));
  const tel = telHref(phone);
  const tips = HOW_TO.filter((h) => !h.permission || allowed.has(h.permission));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="no-print fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] end-3 z-30 flex h-12 items-center gap-2 rounded-full border border-border bg-ink px-4 text-[15px] font-medium text-ink-fg shadow-pop lg:bottom-6 lg:end-6"
        aria-haspopup="dialog"
      >
        <LifeBuoy className="h-5 w-5" /> {t("Help")}
      </button>
      {open ? (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={t("Help")}>
          <div className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto rounded-t-2xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-pop sm:inset-x-auto sm:end-6 sm:bottom-6 sm:w-[26rem] sm:rounded-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{t("Need help?")}</h2>
              <button onClick={() => setOpen(false)} className="flex h-11 w-11 items-center justify-center rounded-sm hover:bg-surface-2" aria-label={t("Close")}><X className="h-5 w-5" /></button>
            </div>

            <div className="grid gap-2">
              {wa ? (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="flex h-14 items-center gap-3 rounded-lg bg-[#1f8f4e] px-4 text-[16px] font-semibold text-white hover:opacity-95">
                  <MessageCircle className="h-6 w-6" /> {t("Message us on WhatsApp")}
                </a>
              ) : null}
              {tel ? (
                <a href={tel} className="flex h-14 items-center gap-3 rounded-lg border border-border-strong/70 px-4 text-[16px] font-semibold hover:bg-surface-2">
                  <Phone className="h-6 w-6" /> {t("Call us")} <span className="ms-auto text-sm font-normal text-muted" dir="ltr">{phone}</span>
                </a>
              ) : null}
              {allowed.has("assistant.use") ? (
                <Link href="/assistant" onClick={() => setOpen(false)} className="flex h-14 items-center gap-3 rounded-lg border border-border-strong/70 px-4 text-[16px] font-semibold hover:bg-surface-2">
                  <MessageCircleQuestion className="h-6 w-6" /> {t("Ask a question")}
                  <span className="ms-auto text-sm font-normal text-muted">{t("type or speak")}</span>
                </Link>
              ) : null}
            </div>

            {tips.length ? (
              <div className="mt-5">
                <p className="mb-2 text-sm font-medium text-muted">{t("Quick answers")}</p>
                <div className="divide-y divide-border rounded-lg border border-border">
                  {tips.map((h) => (
                    <details key={h.q} className="group">
                      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
                        <span className="flex-1">{t(h.q)}</span>
                        <ChevronDown className="h-4 w-4 shrink-0 text-subtle transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="px-3 pb-3 text-[15px] text-muted">
                        <p>{t(h.a)}</p>
                        <Link href={h.href} onClick={() => setOpen(false)} className="mt-2 inline-flex h-10 items-center rounded-sm bg-accent px-3 text-sm font-medium text-accent-fg">{t(h.go)}</Link>
                      </div>
                    </details>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
