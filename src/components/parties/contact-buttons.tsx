import { MessageCircle, Phone } from "lucide-react";
import { cn } from "@/lib/text";
import { formatRupees } from "@/lib/money";
import { telHref, whatsappHref } from "@/lib/phone";
import { getT } from "@/i18n/server";

/**
 * Call or WhatsApp a customer in one tap. With an amount, the WhatsApp message
 * is a polite payment reminder, ready to send.
 */
export async function ContactButtons({ name, phone, shop, amount, compact = false, className }: { name: string; phone: string | null; shop: string; amount?: string | null; compact?: boolean; className?: string }) {
  if (!phone) return null;
  const t = await getT();
  const due = amount && Number(amount) > 0 ? amount : null;
  const text = due
    ? t("Assalam o Alaikum {name}, a reminder from {shop}: {amount} is due on your account. Thank you.", { name, shop, amount: formatRupees(due) })
    : t("Assalam o Alaikum {name}, this is {shop}.", { name, shop });
  const wa = whatsappHref(phone, text);
  const tel = telHref(phone);
  const btn = compact
    ? "ab-btn inline-flex h-9 items-center justify-center gap-1.5 rounded-sm border px-2.5 text-[13px] font-medium"
    : "ab-btn inline-flex h-11 items-center justify-center gap-2 rounded-sm border px-4 text-[15px] font-medium";
  return (
    <span className={cn("inline-flex flex-wrap gap-2", className)}>
      {tel ? (
        <a href={tel} className={cn(btn, "border-border-strong/70 bg-surface hover:bg-surface-2")} aria-label={t("Call {name}", { name })}>
          <Phone className="h-4 w-4" /> {t("Call")}
        </a>
      ) : null}
      {wa ? (
        <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(btn, "border-success/40 bg-success-soft text-success hover:border-success")} aria-label={due ? t("Send {name} a payment reminder on WhatsApp", { name }) : t("WhatsApp {name}", { name })}>
          <MessageCircle className="h-4 w-4" /> {due ? t("Remind") : t("WhatsApp")}
        </a>
      ) : null}
    </span>
  );
}
