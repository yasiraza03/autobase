import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pageData } from "@/server/page-data";
import { PrintButton } from "@/components/pos/print-button";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { cn } from "@/lib/text";
import { isAppError } from "@/lib/errors";
import { requireTenant } from "@/server/context";
import { getSaleDetail } from "@/server/modules/sales/service";
import { getLocale, getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Bill"), robots: { index: false } };
}

/** Keeps a date or code left-to-right when it sits inside a translated (possibly Urdu) sentence. */
const ltr = (s: string) => `\u2066${s}\u2069`;

export default async function ReceiptPage({ params, searchParams }: PageProps<"/print/sales/[id]">) {
  const ctx = await requireTenant("sales.view");
  const t = await getT();
  // Urdu receipts read right to left in Naskh (monospace fonts have no Urdu letters) with a little more size and leading for thermal print.
  const ur = (await getLocale()) === "ur";
  const { id } = await params;
  const sp = await searchParams;
  const a4 = sp.format === "a4";
  const d = await pageData(ctx, (tx) => getSaleDetail(tx, ctx, id)).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const s = d.sale;
  const shop = ctx.settings;
  const due = Number(s.total) - Number(s.paidTotal);
  return (
    <div className="min-h-screen bg-white py-6 text-black print:py-0" data-theme="light">
      <div className="no-print mx-auto mb-4 flex max-w-md items-center justify-center gap-3 text-sm">
        <PrintButton auto={sp.auto === "1"} />
        <Link href={`/print/sales/${id}?format=${a4 ? "thermal" : "a4"}`} className="underline">{a4 ? t("Small receipt printer (80mm)") : t("Full page (A4)")}</Link>
        <Link href={`/sales/${id}`} className="underline">{t("Back to bill")}</Link>
      </div>
      <article dir={ur ? "rtl" : "ltr"} className={cn("mx-auto bg-white", ur ? "font-sans leading-normal" : "font-mono leading-snug", a4 ? "max-w-[190mm] p-8" : "w-[76mm] px-1", a4 ? (ur ? "text-[14px]" : "text-[13px]") : ur ? "text-[13px]" : "text-[12px]")}>
        <header className="text-center">
          <h1 className="text-[15px] font-bold uppercase">{shop.name}</h1>
          {shop.address ? <p>{shop.address}</p> : null}
          {shop.phone ? <p>{t("Phone:")} <span dir="ltr">{shop.phone}</span></p> : null}
          {shop.receiptHeader ? <p className="mt-1 whitespace-pre-line">{shop.receiptHeader}</p> : null}
        </header>
        <div className="my-2 border-t border-dashed border-black" />
        <p className="flex justify-between"><span>{s.status === "voided" ? t("CANCELLED bill") : t("Bill")}</span><b dir="ltr">{s.number}</b></p>
        <p className="flex justify-between"><span>{t("Date")}</span><span dir="ltr">{formatDateTime(s.createdAt, shop.timezone)}</span></p>
        <p className="flex justify-between"><span>{t("Sold by")}</span><span>{d.userName ?? "—"}</span></p>
        {d.customerName ? <p className="flex justify-between"><span>{t("Customer")}</span><span>{d.customerName}</span></p> : null}
        {s.origin === "offline" ? <p className="text-[11px]">{s.clientCreatedAt ? t("Sold offline, {date}", { date: ltr(formatDateTime(s.clientCreatedAt, shop.timezone)) }) : t("Sold offline")}</p> : null}
        <div className="my-2 border-t border-dashed border-black" />
        <table className="w-full">
          <thead><tr className="text-start"><th className="text-start font-normal">{t("Item")}</th><th className="text-end font-normal">{t("Qty")}</th><th className="text-end font-normal">{t("Amount")}</th></tr></thead>
          <tbody>
            {d.items.map((i) => (
              <tr key={i.id} className="align-top">
                <td className="pe-1 pt-1">{i.description}<div className="text-[10px]"><span dir="ltr">{i.sku} @ {Number(i.unitPrice).toFixed(2)}{Number(i.discount) > 0 ? ` −${Number(i.discount).toFixed(2)}` : ""}</span></div></td>
                <td className="pt-1 text-end">{i.qty}</td>
                <td className="pt-1 text-end">{Number(i.lineTotal).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="my-2 border-t border-dashed border-black" />
        <p className="flex justify-between"><span>{t("Subtotal")}</span><span>{formatMoney(s.subtotal)}</span></p>
        {Number(s.discountTotal) > 0 ? <p className="flex justify-between"><span>{t("Discount")}</span><span dir="ltr">−{formatMoney(s.discountTotal)}</span></p> : null}
        {Number(s.taxTotal) > 0 ? <p className="flex justify-between"><span>{t("Tax")}</span><span>{formatMoney(s.taxTotal)}</span></p> : null}
        <p className="flex justify-between text-[14px] font-bold"><span>{t("TOTAL")}</span><span>{formatMoney(s.total)}</span></p>
        {d.payments.map((p) => <p key={p.id} className="flex justify-between"><span>{p.methodName}{p.reference ? ` (${p.reference})` : ""}</span><span>{formatMoney(p.amount)}</span></p>)}
        {due > 0 ? <p className="flex justify-between font-bold"><span>{t("Added to udhaar")}</span><span>{formatMoney(due.toFixed(2))}</span></p> : null}
        {d.returns.length ? <p className="mt-1">{t("Items returned: {numbers}", { numbers: ltr(d.returns.map((r) => r.number).join(", ")) })}</p> : null}
        {s.notes ? <p className="mt-2">{t("Note: {note}", { note: s.notes })}</p> : null}
        <div className="my-2 border-t border-dashed border-black" />
        <footer className="text-center">
          {shop.receiptFooter ? <p className="whitespace-pre-line">{shop.receiptFooter}</p> : <p>{t("Thank you for shopping with us.")}</p>}
        </footer>
      </article>
      <style>{`@media print { @page { size: ${a4 ? "A4" : "80mm auto"}; margin: ${a4 ? "12mm" : "2mm"}; } }`}</style>
    </div>
  );
}
