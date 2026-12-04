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
import { cancelOrderAction, placeOrderAction, receiveAction } from "../actions";

export const metadata: Metadata = { title: "Purchase order" };

export default async function POPage({ params }: PageProps<"/purchases/[id]">) {
  const ctx = await requireTenant("purchases.view");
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
      <PageHeader
        title={`Purchase order ${po.number}`}
        crumbs={[{ href: "/purchases", label: "Purchases" }, { label: po.number }]}
        description={<span className="flex items-center gap-2"><PoStatus status={po.status} /> {d.supplier ? <Link href={`/suppliers/${d.supplier.id}`} className="hover:text-accent">{d.supplier.name}</Link> : null} → {d.warehouseName}</span>}
        actions={can(ctx, "purchases.manage") ? (
          <>
            {po.status === "draft" ? <form action={placeOrderAction}><input type="hidden" name="id" value={po.id} /><button type="submit" className={buttonClass("primary")}>Place order</button></form> : null}
            {po.status === "draft" || po.status === "ordered" ? <form action={cancelOrderAction}><input type="hidden" name="id" value={po.id} /><button type="submit" className={buttonClass("ghost")}>Cancel order</button></form> : null}
          </>
        ) : null}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          {receivable ? (
            <Card>
              <CardHeader title="Receive goods" description="Enter what actually arrived. Freight and discount are spread across lines by value to compute landed cost." />
              <ActionForm action={receiveAction} resetOnSuccess>
                <input type="hidden" name="purchaseOrderId" value={po.id} />
                <Table>
                  <THead><tr><Th>Product</Th><Th className="text-right">Ordered</Th><Th className="text-right">Received</Th><Th className="w-28">Receive now</Th>{canCost ? <Th className="w-36">Invoice unit cost</Th> : null}</tr></THead>
                  <TBody>
                    {d.items.map((i, n) => {
                      const left = i.qtyOrdered - i.qtyReceived;
                      return (
                        <Tr key={i.id}>
                          <Td>{i.name}<div className="font-mono text-xs text-subtle">{i.sku}</div><input type="hidden" name={`items.${n}.purchaseOrderItemId`} value={i.id} /></Td>
                          <Td className="tabular text-right">{i.qtyOrdered}</Td>
                          <Td className="tabular text-right">{i.qtyReceived}</Td>
                          <Td>{left > 0 ? <input name={`items.${n}.qty`} type="number" min={0} max={left} defaultValue={left} className="h-8 w-20 rounded-md border border-border bg-surface px-2 tabular" aria-label={`Receive ${i.sku}`} /> : <span className="text-xs text-success">Complete</span>}</Td>
                          {canCost ? <Td>{left > 0 ? <input name={`items.${n}.unitCost`} inputMode="decimal" placeholder={Number(i.unitCost).toFixed(2)} className="h-8 w-28 rounded-md border border-border bg-surface px-2 tabular" aria-label={`Unit cost ${i.sku}`} /> : null}</Td> : null}
                        </Tr>
                      );
                    })}
                  </TBody>
                </Table>
                <CardBody className="grid gap-4 border-t border-border sm:grid-cols-4">
                  <Field label="Supplier invoice no." name="supplierInvoiceNo"><Input id="supplierInvoiceNo" name="supplierInvoiceNo" /></Field>
                  <Field label="Freight / transport" name="freight"><Input id="freight" name="freight" inputMode="decimal" placeholder="0" /></Field>
                  <Field label="Invoice discount" name="discount"><Input id="discount" name="discount" inputMode="decimal" placeholder="0" /></Field>
                  <div className="flex items-end"><SubmitButton pendingLabel="Receiving…">Record receipt</SubmitButton></div>
                </CardBody>
              </ActionForm>
            </Card>
          ) : (
            <Card>
              <CardHeader title="Items" />
              <Table>
                <THead><tr><Th>Product</Th><Th className="text-right">Ordered</Th><Th className="text-right">Received</Th>{canCost ? <Th className="text-right">Unit cost</Th> : null}</tr></THead>
                <TBody>{d.items.map((i) => <Tr key={i.id}><Td><Link href={`/products/${i.productId}`} className="hover:text-accent">{i.name}</Link><div className="font-mono text-xs text-subtle">{i.sku}</div></Td><Td className="tabular text-right">{i.qtyOrdered}</Td><Td className="tabular text-right">{i.qtyReceived}</Td>{canCost ? <Td className="text-right"><Money value={i.unitCost} /></Td> : null}</Tr>)}</TBody>
              </Table>
            </Card>
          )}
          <Card>
            <CardHeader title="Goods receipts" description="Each receipt adds to what you owe the supplier." />
            {d.receipts.length === 0 ? <CardBody className="text-sm text-subtle">Nothing received yet.</CardBody> : (
              <Table>
                <THead><tr><Th>Receipt</Th><Th>Date</Th><Th>Supplier invoice</Th><Th className="text-right">Goods</Th><Th className="text-right">Freight</Th><Th className="text-right">Discount</Th><Th className="text-right">Payable</Th></tr></THead>
                <TBody>{d.receipts.map((r) => <Tr key={r.id}><Td className="font-medium">{r.number}</Td><Td className="text-xs text-muted">{formatDateTime(r.receivedAt, tz)}<div>{r.userName}</div></Td><Td>{r.supplierInvoiceNo ?? "—"}</Td><Td className="text-right"><Money value={r.goodsTotal} /></Td><Td className="text-right"><Money value={r.freight} muted /></Td><Td className="text-right"><Money value={r.discount} muted /></Td><Td className="text-right font-medium"><Money value={r.payableTotal} /></Td></Tr>)}</TBody>
              </Table>
            )}
          </Card>
        </div>
        <Card>
          <CardHeader title="Order" />
          <CardBody>
            <DescList items={[
              { label: "Ordered value", value: <Money value={po.orderedTotal} /> },
              { label: "Created", value: formatDateTime(po.createdAt, tz) },
              { label: "Expected", value: po.expectedAt ? formatDate(po.expectedAt, tz) : null },
              { label: "Supplier phone", value: d.supplier?.phone },
              { label: "Notes", value: po.notes },
            ]} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
