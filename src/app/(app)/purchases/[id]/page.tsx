import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input } from "@/components/ui/field";
import { DescList, Money, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { PoStatus } from "@/components/domain/po-status";
import { formatDate, formatDateTime } from "@/lib/dates";
import { isAppError } from "@/lib/errors";
import { can, requireTenant } from "@/server/context";
import { getPurchaseOrderDetail } from "@/server/modules/purchasing/service";
import { getT } from "@/i18n/server";
import { cancelOrderAction, placeOrderAction, receiveAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Purchase order") };
}

export default async function POPage({ params }: PageProps<"/purchases/[id]">) {
  const ctx = await requireTenant("purchases.view");
  const t = await getT();
  const { id } = await params;
  const d = await pageData(ctx, (tx) => getPurchaseOrderDetail(tx, ctx, id)).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const { po } = d;
  const tz = ctx.settings.timezone;
  const receivable = (po.status === "ordered" || po.status === "partially_received") && can(ctx, "purchases.receive");
  const canCost = can(ctx, "products.view_cost");
  return (
    <div>
      <PageHeader manage={`purchases?id=${(await params).id}`}
        title={t("Purchase order {number}", { number: po.number })}
        crumbs={[{ href: "/purchases", label: t("Purchases") }, { label: po.number }]}
        description={<span className="flex items-center gap-2"><PoStatus status={po.status} /> {d.supplier ? <Link href={`/suppliers/${d.supplier.id}`} className="hover:text-accent">{d.supplier.name}</Link> : null} <span className="inline-block rtl:-scale-x-100">→</span> {d.warehouseName}</span>}
        actions={can(ctx, "purchases.manage") ? (
          <>
            {po.status === "draft" ? <form action={placeOrderAction}><input type="hidden" name="id" value={po.id} /><button type="submit" className={buttonClass("primary")}>{t("Place order")}</button></form> : null}
            {po.status === "draft" || po.status === "ordered" ? <form action={cancelOrderAction}><input type="hidden" name="id" value={po.id} /><button type="submit" className={buttonClass("ghost")}>{t("Cancel order")}</button></form> : null}
          </>
        ) : null}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          {receivable ? (
            <Card>
              <CardHeader title={t("Receive goods")} description={t("Enter what actually arrived. Freight and discount are spread across lines by value to compute landed cost.")} />
              <ActionForm action={receiveAction} resetOnSuccess>
                <input type="hidden" name="purchaseOrderId" value={po.id} />
                <Table>
                  <THead><Tr><Th>{t("Product")}</Th><Th className="text-end">{t("Ordered")}</Th><Th className="text-end">{t("Received")}</Th><Th className="w-28">{t("Receive now")}</Th>{canCost ? <Th className="w-36">{t("Invoice unit cost")}</Th> : null}</Tr></THead>
                  <TBody>
                    {d.items.map((i, n) => {
                      const left = i.qtyOrdered - i.qtyReceived;
                      return (
                        <Tr key={i.id}>
                          <Td>{i.name}<div className="font-mono text-xs text-subtle">{i.sku}</div><input type="hidden" name={`items.${n}.purchaseOrderItemId`} value={i.id} /></Td>
                          <Td className="tabular text-end">{i.qtyOrdered}</Td>
                          <Td className="tabular text-end">{i.qtyReceived}</Td>
                          <Td>{left > 0 ? <input name={`items.${n}.qty`} type="number" min={0} max={left} defaultValue={left} className="h-8 w-20 rounded-md border border-border bg-surface px-2 tabular" aria-label={t("Receive {sku}", { sku: i.sku })} /> : <span className="text-xs text-success">{t("Complete")}</span>}</Td>
                          {canCost ? <Td>{left > 0 ? <input name={`items.${n}.unitCost`} inputMode="decimal" placeholder={Number(i.unitCost).toFixed(2)} className="h-8 w-28 rounded-md border border-border bg-surface px-2 tabular" aria-label={t("Unit cost {sku}", { sku: i.sku })} /> : null}</Td> : null}
                        </Tr>
                      );
                    })}
                  </TBody>
                </Table>
                <CardBody className="grid gap-4 border-t border-border sm:grid-cols-4">
                  <Field label={t("Supplier invoice no.")} name="supplierInvoiceNo"><Input id="supplierInvoiceNo" name="supplierInvoiceNo" /></Field>
                  <Field label={t("Freight / transport")} name="freight"><Input id="freight" name="freight" inputMode="decimal" placeholder="0" /></Field>
                  <Field label={t("Invoice discount")} name="discount"><Input id="discount" name="discount" inputMode="decimal" placeholder="0" /></Field>
                  <div className="flex items-end"><SubmitButton pendingLabel={t("Receiving…")}>{t("Record receipt")}</SubmitButton></div>
                </CardBody>
              </ActionForm>
            </Card>
          ) : (
            <Card>
              <CardHeader title={t("Items")} />
              <Table>
                <THead><Tr><Th>{t("Product")}</Th><Th className="text-end">{t("Ordered")}</Th><Th className="text-end">{t("Received")}</Th>{canCost ? <Th className="text-end">{t("Unit cost")}</Th> : null}</Tr></THead>
                <TBody>{d.items.map((i) => <Tr key={i.id}><Td><Link href={`/products/${i.productId}`} className="hover:text-accent">{i.name}</Link><div className="font-mono text-xs text-subtle">{i.sku}</div></Td><Td className="tabular text-end">{i.qtyOrdered}</Td><Td className="tabular text-end">{i.qtyReceived}</Td>{canCost ? <Td className="text-end"><Money value={i.unitCost} /></Td> : null}</Tr>)}</TBody>
              </Table>
            </Card>
          )}
          <Card>
            <CardHeader title={t("Goods receipts")} description={t("Each receipt adds to what you owe the supplier.")} />
            {d.receipts.length === 0 ? <CardBody className="text-sm text-subtle">{t("Nothing received yet.")}</CardBody> : (
              <Table>
                <THead><Tr><Th>{t("Receipt")}</Th><Th>{t("Date")}</Th><Th>{t("Supplier invoice")}</Th><Th className="text-end">{t("Goods")}</Th><Th className="text-end">{t("Freight")}</Th><Th className="text-end">{t("Discount")}</Th><Th className="text-end">{t("Payable")}</Th></Tr></THead>
                <TBody>{d.receipts.map((r) => <Tr key={r.id} recordId={r.id} href={`/manage/restock?id=${r.id}`}><Td className="font-medium">{r.number}</Td><Td className="text-xs text-muted">{formatDateTime(r.receivedAt, tz)}<div>{r.userName}</div></Td><Td>{r.supplierInvoiceNo ?? "—"}</Td><Td className="text-end"><Money value={r.goodsTotal} /></Td><Td className="text-end"><Money value={r.freight} muted /></Td><Td className="text-end"><Money value={r.discount} muted /></Td><Td className="text-end font-medium"><Money value={r.payableTotal} /></Td></Tr>)}</TBody>
              </Table>
            )}
          </Card>
        </div>
        <Card>
          <CardHeader title={t("Order")} />
          <CardBody>
            <DescList items={[
              { label: t("Ordered value"), value: <Money value={po.orderedTotal} /> },
              { label: t("Created"), value: formatDateTime(po.createdAt, tz) },
              { label: t("Expected"), value: po.expectedAt ? formatDate(po.expectedAt, tz) : null },
              { label: t("Supplier phone"), value: d.supplier?.phone },
              { label: t("Notes"), value: po.notes },
            ]} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
