import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, ShieldCheck, Truck } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { DescList, LinkTabs, Money, Notice, PageHeader, Stat } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { PaymentForm } from "@/components/parties/party-form";
import { Statement } from "@/components/parties/statement";
import { SUPPLIER_TYPES } from "@/components/domain/labels";
import { formatDate, formatDateTime } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { getSupplier, listSupplierPayments, supplierPriceSummary } from "@/server/modules/parties/service";
import { supplierStatement } from "@/server/modules/finance/ledger";
import { listPaymentMethods } from "@/server/modules/tenants/service";
import { supplierPaymentAction } from "../../customers/actions";

export const metadata: Metadata = { title: "Supplier" };

export default async function SupplierPage({ params, searchParams }: PageProps<"/suppliers/[id]">) {
  const ctx = await requireTenant("suppliers.view");
  const { id } = await params;
  const sp = await searchParams;
  const tab = sp.tab === "prices" ? "prices" : sp.tab === "payments" ? "payments" : "statement";
  const tz = ctx.settings.timezone;
  const viewCost = can(ctx, "products.view_cost");
  const data = await pageData(ctx, async (tx) => {
    const supplier = await getSupplier(tx, ctx, id);
    const statement = tab === "statement" ? (await supplierStatement(tx, ctx.tenantId, id)).slice().reverse() : [];
    const payments = tab === "payments" ? await listSupplierPayments(tx, ctx, id) : [];
    const prices = tab === "prices" && viewCost ? await supplierPriceSummary(tx, ctx, id) : [];
    const methods = can(ctx, "suppliers.pay") ? await listPaymentMethods(tx, ctx) : [];
    return { supplier, statement, payments, prices, methods };
  });
  const s = data.supplier;
  const base = `/suppliers/${s.id}`;
  return (
    <div>
      <PageHeader
        crumbs={[{ href: "/suppliers", label: "Suppliers" }, { label: s.name }]}
        title={<span className="flex items-center gap-2">{s.name} <Badge>{SUPPLIER_TYPES[s.supplierType] ?? s.supplierType}</Badge>{s.verificationStatus === "verified" ? <Badge tone="success"><ShieldCheck className="h-3 w-3" /> Verified</Badge> : null}</span>}
        description={[s.phone, s.city].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            {can(ctx, "suppliers.manage") ? <ButtonLink href={`${base}/edit`}><Pencil className="h-4 w-4" /> Edit</ButtonLink> : null}
            {can(ctx, "purchases.manage") ? <ButtonLink href={`/purchases/new?supplierId=${s.id}`} variant="primary"><Truck className="h-4 w-4" /> New purchase order</ButtonLink> : null}
          </>
        }
      />
      {sp.created ? <div className="mb-4"><Notice tone="success">Supplier added.</Notice></div> : null}
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="You owe" value={<Money value={s.balance} />} definition="Goods received minus payments and returns, from this supplier's subledger." />
        <Stat label="Purchased" value={<Money value={s.stats.purchased} />} sub={`${s.stats.receipts} deliveries`} />
        <Stat label="Returned" value={<Money value={s.stats.returned} />} sub={`${s.stats.returns} returns`} />
        <Stat label="On-time deliveries" value={s.stats.on_time === null ? "—" : `${s.stats.on_time}%`} definition="Share of deliveries received on or before the PO's expected date. Only POs with an expected date count." />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <LinkTabs active={tab} tabs={[
            { key: "statement", label: "Statement", href: base },
            { key: "payments", label: "Payments", href: `${base}?tab=payments` },
            ...(viewCost ? [{ key: "prices", label: "Price history", href: `${base}?tab=prices` }] : []),
          ]} />
          <Card>
            {tab === "statement" ? <Statement lines={data.statement} tz={tz} debitLabel="Paid / returned" creditLabel="Received" /> : null}
            {tab === "payments" ? (data.payments.length === 0 ? <p className="px-5 py-6 text-sm text-subtle">No payments yet.</p> : (
              <Table>
                <THead><tr><Th>Payment</Th><Th>Date</Th><Th>Method</Th><Th>Reference</Th><Th className="text-right">Amount</Th></tr></THead>
                <TBody>
                  {data.payments.map((p) => (
                    <Tr key={p.id}><Td className="font-medium">{p.number}</Td><Td className="text-xs text-muted">{formatDateTime(p.paidAt, tz)}</Td><Td>{p.methodName}</Td><Td className="text-muted">{p.reference ?? "—"}</Td><Td className="text-right"><Money value={p.amount} /></Td></Tr>
                  ))}
                </TBody>
              </Table>
            )) : null}
            {tab === "prices" ? (data.prices.length === 0 ? <p className="px-5 py-6 text-sm text-subtle">No goods received from this supplier yet.</p> : (
              <Table>
                <THead><tr><Th>Product</Th><Th className="text-right">Qty bought</Th><Th className="text-right">Last cost</Th><Th className="text-right">Average</Th><Th className="text-right">Range</Th><Th>Last bought</Th></tr></THead>
                <TBody>
                  {data.prices.map((r) => {
                    const change = Number(r.first_cost) ? ((Number(r.last_cost) - Number(r.first_cost)) / Number(r.first_cost)) * 100 : 0;
                    return (
                      <Tr key={r.product_id}>
                        <Td><Link href={`/products/${r.product_id}`} className="font-medium hover:text-accent">{r.name}</Link><div className="text-xs text-subtle">{r.sku}</div></Td>
                        <Td className="text-right tabular">{r.qty}</Td>
                        <Td className="text-right"><Money value={r.last_cost} />{Math.abs(change) >= 0.5 ? <div className={change > 0 ? "text-xs text-danger" : "text-xs text-success"}>{change > 0 ? "▲" : "▼"} {Math.abs(change).toFixed(1)}% since first</div> : null}</Td>
                        <Td className="text-right"><Money value={r.avg_cost} muted /></Td>
                        <Td className="text-right text-xs text-muted"><Money value={r.min_cost} muted /> – <Money value={r.max_cost} muted /></Td>
                        <Td className="text-xs text-muted">{formatDate(r.last_at, tz)}</Td>
                      </Tr>
                    );
                  })}
                </TBody>
              </Table>
            )) : null}
          </Card>
        </div>
        <div className="space-y-6">
          {data.methods.length ? (
            <Card>
              <CardHeader title="Pay supplier" description="Recorded against this supplier's balance." />
              <CardBody><PaymentForm action={supplierPaymentAction} partyId={s.id} methods={data.methods} label="Record payment" /></CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <DescList items={[
                { label: "Email", value: s.email ?? "—" },
                { label: "Address", value: s.address ?? "—" },
                { label: "Payment terms", value: s.paymentTermsDays ? `${s.paymentTermsDays} days` : "Cash on delivery" },
                { label: "Credit limit", value: s.creditLimit ? <Money value={s.creditLimit} /> : "—" },
                { label: "Notes", value: s.notes ?? "—" },
              ]} />
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
