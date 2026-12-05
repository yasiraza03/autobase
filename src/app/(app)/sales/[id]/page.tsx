import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Printer, Undo2 } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input } from "@/components/ui/field";
import { DescList, Money, Notice, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDateTime } from "@/lib/dates";
import { isAppError } from "@/lib/errors";
import { can, requireTenant } from "@/server/context";
import { getSaleDetail } from "@/server/modules/sales/service";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";
import { voidSaleAction } from "../actions";

const PRICE_TIER_LABELS: Record<string, string> = { retail: msg("Retail"), wholesale: msg("Wholesale") };

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Bill") };
}

export default async function SalePage({ params, searchParams }: PageProps<"/sales/[id]">) {
  const ctx = await requireTenant("sales.view");
  const t = await getT();
  const { id } = await params;
  const sp = await searchParams;
  const d = await pageData(ctx, (tx) => getSaleDetail(tx, ctx, id)).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const s = d.sale;
  const tz = ctx.settings.timezone;
  const returnable = s.status === "completed" && d.items.some((i) => i.qty - i.returnedQty > 0);
  const due = Number(s.total) - Number(s.paidTotal);
  const profit = d.canSeeCost ? Number(s.total) - Number(s.taxTotal) - Number(s.costTotal) : null;
  return (
    <div>
      <PageHeader manage={`sales?id=${(await params).id}`}
        title={t("Bill {number}", { number: s.number })}
        crumbs={[{ href: "/sales", label: t("Past sales") }, { label: s.number }]}
        description={<span className="flex flex-wrap items-center gap-2"><span dir="ltr">{formatDateTime(s.createdAt, tz)}</span> · {d.warehouseName} · {t("sold by {name}", { name: d.userName ?? "—" })}{s.status === "voided" ? <Badge tone="danger">{t("Cancelled")}</Badge> : <Badge tone="success">{t("Completed")}</Badge>}{s.origin === "offline" ? <Badge tone="info">{t("Sold offline")}</Badge> : null}{s.stockConflict ? <Badge tone="warning">{t("Sold more than stock")}</Badge> : null}</span>}
        actions={
          <>
            <a href={`/print/sales/${s.id}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-3.5 text-sm font-medium shadow-card hover:bg-surface-2"><Printer className="h-4 w-4" /> {t("Print bill")}</a>
            {returnable && can(ctx, "sales.return") ? <ButtonLink href={`/sales/${s.id}/return`}><Undo2 className="h-4 w-4" /> {t("Return items")}</ButtonLink> : null}
          </>
        }
      />
      <div className="space-y-3">
        {sp.voided ? <Notice tone="success">{t("Bill cancelled. The items are back in stock, and the payments and udhaar from this bill are undone.")}</Notice> : null}
        {typeof sp.returned === "string" ? <Notice tone="success">{t("Return {number} saved.", { number: sp.returned })}</Notice> : null}
        {s.stockConflict ? <Notice tone="warning" title={t("You sold more than the stock shows")}>{t("This sale was made without internet. Please check the count and fix the stock if needed.")}</Notice> : null}
        {s.status === "voided" ? <Notice tone="danger" title={t("Cancelled")}>{s.voidReason} — <span dir="ltr">{formatDateTime(s.voidedAt, tz)}</span></Notice> : null}
      </div>
      <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title={t("Items")} />
            <Table>
              <THead><Tr><Th>{t("Item")}</Th><Th className="text-end">{t("Qty")}</Th><Th className="text-end">{t("Price each")}</Th><Th className="text-end">{t("Discount")}</Th><Th className="text-end">{t("Tax")}</Th><Th className="text-end">{t("Total")}</Th>{d.canSeeCost ? <Th className="text-end">{t("Cost each")}</Th> : null}</Tr></THead>
              <TBody>
                {d.items.map((i) => (
                  <Tr key={i.id}>
                    <Td><Link href={`/products/${i.productId}`} className="hover:text-accent">{i.description}</Link><div className="font-mono text-xs text-subtle">{i.sku}</div>{i.returnedQty > 0 ? <Badge tone="warning">{t("{n} returned", { n: i.returnedQty })}</Badge> : null}</Td>
                    <Td className="tabular text-end">{i.qty}</Td>
                    <Td className="text-end"><Money value={i.unitPrice} /></Td>
                    <Td className="text-end"><Money value={i.discount} muted /></Td>
                    <Td className="text-end"><Money value={i.tax} muted /></Td>
                    <Td className="text-end font-medium"><Money value={i.lineTotal} /></Td>
                    {d.canSeeCost ? <Td className="text-end"><Money value={i.unitCost} muted /></Td> : null}
                  </Tr>
                ))}
              </TBody>
            </Table>
          </Card>
          {d.returns.length ? (
            <Card>
              <CardHeader title={t("Returns")} />
              <Table>
                <THead><Tr><Th>{t("Return")}</Th><Th>{t("Date")}</Th><Th>{t("Reason")}</Th><Th className="text-end">{t("Amount")}</Th><Th className="text-end">{t("Money back")}</Th><Th className="text-end">{t("Taken off udhaar")}</Th></Tr></THead>
                <TBody>{d.returns.map((r) => (
                  <Tr key={r.id} recordId={r.id} href={`/manage/sale-returns?id=${r.id}`}><Td className="font-medium">{r.number}</Td><Td className="text-xs text-muted"><span dir="ltr">{formatDateTime(r.createdAt, tz)}</span></Td><Td>{r.reason}</Td><Td className="text-end"><Money value={r.total} /></Td><Td className="text-end"><Money value={r.refundAmount} /></Td><Td className="text-end"><Money value={r.creditedAmount} /></Td></Tr>
                ))}</TBody>
              </Table>
            </Card>
          ) : null}
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title={t("Summary")} />
            <CardBody className="space-y-1.5 text-sm">
              <div className="flex justify-between"><span className="text-muted">{t("Subtotal")}</span><Money value={s.subtotal} /></div>
              <div className="flex justify-between"><span className="text-muted">{t("Discounts")}</span><Money value={s.discountTotal} /></div>
              <div className="flex justify-between"><span className="text-muted">{t("Tax")}</span><Money value={s.taxTotal} /></div>
              <div className="flex justify-between border-t border-border pt-1.5 font-semibold"><span>{t("Total")}</span><Money value={s.total} /></div>
              {d.payments.map((p) => <div key={p.id} className="flex justify-between text-muted"><span>{p.methodName}{p.reference ? ` · ${p.reference}` : ""}</span><Money value={p.amount} muted /></div>)}
              {due > 0 && s.status === "completed" ? <div className="flex justify-between font-medium text-warning"><span>{t("On udhaar")}</span><Money value={due.toFixed(2)} /></div> : null}
              {profit !== null ? <div className="flex justify-between border-t border-border pt-1.5"><span className="text-muted">{t("Profit on this bill")}</span><Money value={profit.toFixed(2)} /></div> : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("Customer")} />
            <CardBody>
              <DescList items={[{ label: t("Name"), value: d.customerName && s.customerId ? <Link href={`/customers/${s.customerId}`} className="text-accent hover:underline">{d.customerName}</Link> : t("Walk-in") }, { label: t("Phone"), value: d.customerPhone ? <span dir="ltr">{d.customerPhone}</span> : null }, { label: t("Price list"), value: s.priceTier ? t(PRICE_TIER_LABELS[s.priceTier] ?? s.priceTier) : null }, { label: t("Note"), value: s.notes }]} />
            </CardBody>
          </Card>
          {s.status === "completed" && can(ctx, "sales.void") && d.returns.length === 0 ? (
            <Card className="border-danger/30">
              <CardHeader title={t("Cancel bill")} description={t("Use only if this bill was a mistake. Items go back to stock, and payments and udhaar from this bill are undone. If the customer brings items back, use Return items instead.")} />
              <CardBody>
                <ActionForm action={voidSaleAction} className="space-y-3">
                  <input type="hidden" name="id" value={s.id} />
                  <Field label={t("Reason")} name="reason"><Input id="reason" name="reason" placeholder={t("e.g. Entered twice")} /></Field>
                  <Field label={t("Type VOID here to confirm")} name="confirm"><Input id="confirm" name="confirm" autoComplete="off" /></Field>
                  <SubmitButton variant="danger" pendingLabel={t("Cancelling…")}>{t("Cancel this bill")}</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
