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
import { voidSaleAction } from "../actions";

export const metadata: Metadata = { title: "Sale" };

export default async function SalePage({ params, searchParams }: PageProps<"/sales/[id]">) {
  const ctx = await requireTenant("sales.view");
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
      <PageHeader
        title={`Invoice ${s.number}`}
        crumbs={[{ href: "/sales", label: "Sales" }, { label: s.number }]}
        description={<span className="flex flex-wrap items-center gap-2">{formatDateTime(s.createdAt, tz)} · {d.warehouseName} · by {d.userName}{s.status === "voided" ? <Badge tone="danger">Voided</Badge> : <Badge tone="success">Completed</Badge>}{s.origin === "offline" ? <Badge tone="info">Rung up offline</Badge> : null}{s.stockConflict ? <Badge tone="warning">Stock conflict</Badge> : null}</span>}
        actions={
          <>
            <a href={`/print/sales/${s.id}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-3.5 text-sm font-medium shadow-card hover:bg-surface-2"><Printer className="h-4 w-4" /> Receipt</a>
            {returnable && can(ctx, "sales.return") ? <ButtonLink href={`/sales/${s.id}/return`}><Undo2 className="h-4 w-4" /> Return items</ButtonLink> : null}
          </>
        }
      />
      <div className="space-y-3">
        {sp.voided ? <Notice tone="success">Sale voided. Stock was returned and payments reversed.</Notice> : null}
        {typeof sp.returned === "string" ? <Notice tone="success">Return {sp.returned} recorded.</Notice> : null}
        {s.stockConflict ? <Notice tone="warning" title="Sold more than recorded stock">This sale was made offline when the system showed less stock than was sold. Count the item and correct stock if needed.</Notice> : null}
        {s.status === "voided" ? <Notice tone="danger" title="Voided">{s.voidReason} — {formatDateTime(s.voidedAt, tz)}</Notice> : null}
      </div>
      <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Items" />
            <Table>
              <THead><tr><Th>Item</Th><Th className="text-right">Qty</Th><Th className="text-right">Unit price</Th><Th className="text-right">Discount</Th><Th className="text-right">Tax</Th><Th className="text-right">Total</Th>{d.canSeeCost ? <Th className="text-right">Unit cost</Th> : null}</tr></THead>
              <TBody>
                {d.items.map((i) => (
                  <Tr key={i.id}>
                    <Td><Link href={`/products/${i.productId}`} className="hover:text-accent">{i.description}</Link><div className="font-mono text-xs text-subtle">{i.sku}</div>{i.returnedQty > 0 ? <Badge tone="warning">{i.returnedQty} returned</Badge> : null}</Td>
                    <Td className="tabular text-right">{i.qty}</Td>
                    <Td className="text-right"><Money value={i.unitPrice} /></Td>
                    <Td className="text-right"><Money value={i.discount} muted /></Td>
                    <Td className="text-right"><Money value={i.tax} muted /></Td>
                    <Td className="text-right font-medium"><Money value={i.lineTotal} /></Td>
                    {d.canSeeCost ? <Td className="text-right"><Money value={i.unitCost} muted /></Td> : null}
                  </Tr>
                ))}
              </TBody>
            </Table>
          </Card>
          {d.returns.length ? (
            <Card>
              <CardHeader title="Returns" />
              <Table>
                <THead><tr><Th>Return</Th><Th>Date</Th><Th>Reason</Th><Th className="text-right">Value</Th><Th className="text-right">Refunded</Th><Th className="text-right">Credited</Th></tr></THead>
                <TBody>{d.returns.map((r) => (
                  <Tr key={r.id}><Td className="font-medium">{r.number}</Td><Td className="text-xs text-muted">{formatDateTime(r.createdAt, tz)}</Td><Td>{r.reason}</Td><Td className="text-right"><Money value={r.total} /></Td><Td className="text-right"><Money value={r.refundAmount} /></Td><Td className="text-right"><Money value={r.creditedAmount} /></Td></Tr>
                ))}</TBody>
              </Table>
            </Card>
          ) : null}
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Summary" />
            <CardBody className="space-y-1.5 text-sm">
              <div className="flex justify-between"><span className="text-muted">Subtotal</span><Money value={s.subtotal} /></div>
              <div className="flex justify-between"><span className="text-muted">Discounts</span><Money value={s.discountTotal} /></div>
              <div className="flex justify-between"><span className="text-muted">Tax</span><Money value={s.taxTotal} /></div>
              <div className="flex justify-between border-t border-border pt-1.5 font-semibold"><span>Total</span><Money value={s.total} /></div>
              {d.payments.map((p) => <div key={p.id} className="flex justify-between text-muted"><span>{p.methodName}{p.reference ? ` · ${p.reference}` : ""}</span><Money value={p.amount} muted /></div>)}
              {due > 0 && s.status === "completed" ? <div className="flex justify-between font-medium text-warning"><span>On account</span><Money value={due.toFixed(2)} /></div> : null}
              {profit !== null ? <div className="flex justify-between border-t border-border pt-1.5"><span className="text-muted">Gross profit (at sale)</span><Money value={profit.toFixed(2)} /></div> : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Customer" />
            <CardBody>
              <DescList items={[{ label: "Name", value: d.customerName && s.customerId ? <Link href={`/customers/${s.customerId}`} className="text-accent hover:underline">{d.customerName}</Link> : "Walk-in" }, { label: "Phone", value: d.customerPhone }, { label: "Price tier", value: s.priceTier }, { label: "Note", value: s.notes }]} />
            </CardBody>
          </Card>
          {s.status === "completed" && can(ctx, "sales.void") && d.returns.length === 0 ? (
            <Card className="border-danger/30">
              <CardHeader title="Void sale" description="Reverses stock, payments and the customer balance. Use only for mistakes; use returns for goods coming back." />
              <CardBody>
                <ActionForm action={voidSaleAction} className="space-y-3">
                  <input type="hidden" name="id" value={s.id} />
                  <Field label="Reason" name="reason"><Input id="reason" name="reason" placeholder="e.g. Entered twice" /></Field>
                  <Field label="Type VOID to confirm" name="confirm"><Input id="confirm" name="confirm" autoComplete="off" /></Field>
                  <SubmitButton variant="danger" pendingLabel="Voiding…">Void this sale</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
