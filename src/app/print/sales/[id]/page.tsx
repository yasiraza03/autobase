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

export const metadata: Metadata = { title: "Receipt", robots: { index: false } };

export default async function ReceiptPage({ params, searchParams }: PageProps<"/print/sales/[id]">) {
  const ctx = await requireTenant("sales.view");
  const { id } = await params;
  const sp = await searchParams;
  const a4 = sp.format === "a4";
  const d = await pageData(ctx, (tx) => getSaleDetail(tx, ctx, id)).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const s = d.sale;
  const t = ctx.settings;
  const due = Number(s.total) - Number(s.paidTotal);
  return (
    <div className="min-h-screen bg-white py-6 text-black print:py-0" data-theme="light">
      <div className="no-print mx-auto mb-4 flex max-w-md items-center justify-center gap-3 text-sm">
        <PrintButton auto={sp.auto === "1"} />
        <Link href={`/print/sales/${id}?format=${a4 ? "thermal" : "a4"}`} className="underline">{a4 ? "Thermal 80mm" : "A4 invoice"}</Link>
        <Link href={`/sales/${id}`} className="underline">Back to sale</Link>
      </div>
      <article className={cn("mx-auto bg-white font-mono text-[12px] leading-snug", a4 ? "max-w-[190mm] p-8 text-[13px]" : "w-[76mm] px-1")}>
        <header className="text-center">
          <h1 className="text-[15px] font-bold uppercase">{t.name}</h1>
          {t.address ? <p>{t.address}</p> : null}
          {t.phone ? <p>Tel: {t.phone}</p> : null}
          {t.receiptHeader ? <p className="mt-1 whitespace-pre-line">{t.receiptHeader}</p> : null}
        </header>
        <div className="my-2 border-t border-dashed border-black" />
        <p className="flex justify-between"><span>{s.status === "voided" ? "VOIDED " : ""}Invoice</span><b>{s.number}</b></p>
        <p className="flex justify-between"><span>Date</span><span>{formatDateTime(s.createdAt, t.timezone)}</span></p>
        <p className="flex justify-between"><span>Cashier</span><span>{d.userName ?? "—"}</span></p>
        {d.customerName ? <p className="flex justify-between"><span>Customer</span><span>{d.customerName}</span></p> : null}
        {s.origin === "offline" ? <p className="text-[11px]">Recorded offline{s.clientCreatedAt ? ` at ${formatDateTime(s.clientCreatedAt, t.timezone)}` : ""}</p> : null}
        <div className="my-2 border-t border-dashed border-black" />
        <table className="w-full">
          <thead><tr className="text-left"><th className="font-normal">Item</th><th className="text-right font-normal">Qty</th><th className="text-right font-normal">Amount</th></tr></thead>
          <tbody>
            {d.items.map((i) => (
              <tr key={i.id} className="align-top">
                <td className="pr-1 pt-1">{i.description}<div className="text-[10px]">{i.sku} @ {Number(i.unitPrice).toFixed(2)}{Number(i.discount) > 0 ? ` −${Number(i.discount).toFixed(2)}` : ""}</div></td>
                <td className="pt-1 text-right">{i.qty}</td>
                <td className="pt-1 text-right">{Number(i.lineTotal).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="my-2 border-t border-dashed border-black" />
        <p className="flex justify-between"><span>Subtotal</span><span>{formatMoney(s.subtotal)}</span></p>
        {Number(s.discountTotal) > 0 ? <p className="flex justify-between"><span>Discount</span><span>−{formatMoney(s.discountTotal)}</span></p> : null}
        {Number(s.taxTotal) > 0 ? <p className="flex justify-between"><span>Tax</span><span>{formatMoney(s.taxTotal)}</span></p> : null}
        <p className="flex justify-between text-[14px] font-bold"><span>TOTAL</span><span>{formatMoney(s.total)}</span></p>
        {d.payments.map((p) => <p key={p.id} className="flex justify-between"><span>{p.methodName}{p.reference ? ` (${p.reference})` : ""}</span><span>{formatMoney(p.amount)}</span></p>)}
        {due > 0 ? <p className="flex justify-between font-bold"><span>Balance on account</span><span>{formatMoney(due.toFixed(2))}</span></p> : null}
        {d.returns.length ? <p className="mt-1">Returns recorded: {d.returns.map((r) => r.number).join(", ")}</p> : null}
        {s.notes ? <p className="mt-2">Note: {s.notes}</p> : null}
        <div className="my-2 border-t border-dashed border-black" />
        <footer className="text-center">
          {t.receiptFooter ? <p className="whitespace-pre-line">{t.receiptFooter}</p> : <p>Thank you for your business.</p>}
        </footer>
      </article>
      <style>{`@media print { @page { size: ${a4 ? "A4" : "80mm auto"}; margin: ${a4 ? "12mm" : "2mm"}; } }`}</style>
    </div>
  );
}
