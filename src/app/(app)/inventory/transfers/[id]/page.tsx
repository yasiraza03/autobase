import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { DescList, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDateTime } from "@/lib/dates";
import { isAppError } from "@/lib/errors";
import { can, requireTenant } from "@/server/context";
import { getTransferDetail } from "@/server/modules/inventory/service";
import { listAllWarehouses } from "@/server/modules/tenants/service";
import { cancelTransferAction, receiveTransferAction } from "../../actions";
import { TRANSFER_TONE } from "@/components/domain/labels";

export const metadata: Metadata = { title: "Transfer" };

export default async function TransferPage({ params }: PageProps<"/inventory/transfers/[id]">) {
  const ctx = await requireTenant("inventory.view");
  const { id } = await params;
  const data = await pageData(ctx, async (tx) => ({ t: await getTransferDetail(tx, ctx, id), whs: await listAllWarehouses(tx, ctx) })).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const { t } = data;
  const name = new Map(data.whs.map((w) => [w.id, w.name]));
  const open = t.status === "in_transit" && can(ctx, "inventory.transfer");
  return (
    <div className="max-w-4xl">
      <PageHeader title={`Transfer ${t.number}`} crumbs={[{ href: "/inventory/transfers", label: "Transfers" }, { label: t.number }]}
        actions={open ? (
          <>
            <form action={cancelTransferAction}><input type="hidden" name="id" value={t.id} /><button className={buttonClass("ghost")} type="submit">Cancel and return stock</button></form>
            <form action={receiveTransferAction}><input type="hidden" name="id" value={t.id} /><button className={buttonClass("primary")} type="submit">Mark as received</button></form>
          </>
        ) : null} />
      <Card className="mb-6">
        <CardBody>
          <DescList items={[
            { label: "Status", value: <Badge tone={TRANSFER_TONE[t.status as keyof typeof TRANSFER_TONE] ?? "neutral"}>{t.status.replace("_", " ")}</Badge> },
            { label: "Route", value: `${name.get(t.fromWarehouseId)} → ${name.get(t.toWarehouseId)}` },
            { label: "Sent", value: formatDateTime(t.createdAt, ctx.settings.timezone) },
            { label: "Received", value: t.receivedAt ? formatDateTime(t.receivedAt, ctx.settings.timezone) : null },
            { label: "Notes", value: t.notes },
          ]} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Items" />
        <Table>
          <THead><tr><Th>Product</Th><Th className="text-right">Qty</Th></tr></THead>
          <TBody>{t.items.map((i) => <Tr key={i.id}><Td><Link href={`/products/${i.productId}`} className="hover:text-accent">{i.product.name}</Link><div className="font-mono text-xs text-subtle">{i.product.sku}</div></Td><Td className="tabular text-right">{i.qty}</Td></Tr>)}</TBody>
        </Table>
      </Card>
    </div>
  );
}
