import type { Metadata } from "next";
import Link from "next/link";
import { PackageCheck, Truck, Undo2 } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, LinkTabs, Money, Notice, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { PoStatus } from "@/components/domain/po-status";
import { formatDate, formatDateTime } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { listPurchaseOrders, listPurchaseReturns } from "@/server/modules/purchasing/service";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Purchases") };
}

export default async function PurchasesPage({ searchParams }: PageProps<"/purchases">) {
  const ctx = await requireTenant("purchases.view");
  const t = await getT();
  const sp = await searchParams;
  const tab = sp.tab === "returns" ? "returns" : "orders";
  const status = typeof sp.status === "string" ? sp.status : "";
  const tz = ctx.settings.timezone;
  const data = await pageData(ctx, async (tx) => (tab === "orders" ? { orders: await listPurchaseOrders(tx, ctx, { status }), returns: null } : { orders: null, returns: await listPurchaseReturns(tx, ctx) }));
  const statuses = [["", t("All")], ["open", t("Open")], ["draft", t("Drafts")], ["received", t("Received")], ["cancelled", t("Cancelled")]];
  return (
    <div>
      <PageHeader manage="purchases"
        title={t("Purchases")}
        description={t("Order from suppliers, receive in full or in parts, and track what you owe.")}
        actions={can(ctx, "purchases.manage") ? (
          <>
            <ButtonLink href="/purchases/returns/new"><Undo2 className="h-4 w-4" /> {t("Return to supplier")}</ButtonLink>
            <ButtonLink href="/purchases/new" variant="primary"><Truck className="h-4 w-4" /> {t("New purchase order")}</ButtonLink>
          </>
        ) : null}
      />
      <LinkTabs active={tab} tabs={[{ key: "orders", label: t("Purchase orders"), href: "/purchases" }, { key: "returns", label: t("Supplier returns"), href: "/purchases?tab=returns" }]} />
      {sp.created ? <div className="mb-4"><Notice tone="success">{t("Supplier return recorded. Stock and the supplier balance were reduced.")}</Notice></div> : null}
      {data.orders ? (
        <Card>
          <div className="flex flex-wrap gap-1 border-b border-border p-3">
            {statuses.map(([v, l]) => <Link key={v} href={v ? `/purchases?status=${v}` : "/purchases"} className={status === v ? "rounded-md bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent" : "rounded-md px-2.5 py-1 text-xs font-medium text-muted hover:text-fg"}>{l}</Link>)}
          </div>
          {data.orders.rows.length === 0 ? <EmptyState icon={PackageCheck} title={t("No purchase orders")} description={t("Create a purchase order to record what you've ordered, then receive goods against it.")} /> : (
            <Table resource="purchases">
              <THead><Tr><Th>{t("Order")}</Th><Th>{t("Supplier")}</Th><Th>{t("Warehouse")}</Th><Th>{t("Status")}</Th><Th className="text-end">{t("Ordered")}</Th><Th className="text-end">{t("Received value")}</Th><Th>{t("Expected")}</Th></Tr></THead>
              <TBody>
                {data.orders.rows.map((o) => (
                  <Tr key={o.id} recordId={o.id} href={`/manage/purchases?id=${o.id}`}>
                    <Td><Link href={`/purchases/${o.id}`} className="font-medium hover:text-accent">{o.number}</Link><div className="text-xs text-subtle">{formatDateTime(o.createdAt, tz)}</div></Td>
                    <Td>{o.supplierName}</Td>
                    <Td className="text-muted">{o.warehouseName}</Td>
                    <Td><PoStatus status={o.status} />{o.status === "partially_received" ? <span className="ms-1 text-xs text-subtle">{o.progress}%</span> : null}</Td>
                    <Td className="text-end"><Money value={o.orderedTotal} /></Td>
                    <Td className="text-end"><Money value={o.received} muted /></Td>
                    <Td className="text-xs text-muted">{o.expectedAt ? formatDate(o.expectedAt, tz) : "—"}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      ) : (
        <Card>
          {data.returns!.length === 0 ? <EmptyState icon={Undo2} title={t("No supplier returns")} /> : (
            <Table resource="purchase-returns">
              <THead><Tr><Th>{t("Return")}</Th><Th>{t("Supplier")}</Th><Th>{t("Reason")}</Th><Th className="text-end">{t("Value")}</Th><Th>{t("Date")}</Th></Tr></THead>
              <TBody>{data.returns!.map((r) => <Tr key={r.id} recordId={r.id} href={`/manage/purchase-returns?id=${r.id}`}><Td className="font-medium">{r.number}</Td><Td>{r.supplierName}</Td><Td>{r.reason}</Td><Td className="text-end"><Money value={r.total} /></Td><Td className="text-xs text-muted">{formatDateTime(r.createdAt, tz)}</Td></Tr>)}</TBody>
            </Table>
          )}
        </Card>
      )}
    </div>
  );
}
