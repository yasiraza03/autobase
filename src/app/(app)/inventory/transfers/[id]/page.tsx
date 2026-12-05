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
import { TRANSFER_STATUS } from "@/components/domain/inventory-tabs";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Transfer") };
}

export default async function TransferPage({ params }: PageProps<"/inventory/transfers/[id]">) {
  const ctx = await requireTenant("inventory.view");
  const { id } = await params;
  const data = await pageData(ctx, async (tx) => ({ t: await getTransferDetail(tx, ctx, id), whs: await listAllWarehouses(tx, ctx) })).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const tr = data.t;
  const t = await getT();
  const name = new Map(data.whs.map((w) => [w.id, w.name]));
  const open = tr.status === "in_transit" && can(ctx, "inventory.transfer");
  return (
    <div className="max-w-4xl">
      <PageHeader title={t("Transfer {number}", { number: tr.number })} crumbs={[{ href: "/inventory/transfers", label: t("Transfers") }, { label: tr.number }]}
        actions={open ? (
          <>
            <form action={cancelTransferAction}><input type="hidden" name="id" value={tr.id} /><button className={buttonClass("ghost")} type="submit">{t("Cancel and return stock")}</button></form>
            <form action={receiveTransferAction}><input type="hidden" name="id" value={tr.id} /><button className={buttonClass("primary")} type="submit">{t("Mark as received")}</button></form>
          </>
        ) : null} />
      <Card className="mb-6">
        <CardBody>
          <DescList items={[
            { label: t("Status"), value: <Badge tone={TRANSFER_TONE[tr.status as keyof typeof TRANSFER_TONE] ?? "neutral"}>{TRANSFER_STATUS[tr.status] ? t(TRANSFER_STATUS[tr.status]) : tr.status.replace("_", " ")}</Badge> },
            { label: t("Route"), value: t("{from} → {to}", { from: name.get(tr.fromWarehouseId), to: name.get(tr.toWarehouseId) }) },
            { label: t("Sent"), value: formatDateTime(tr.createdAt, ctx.settings.timezone) },
            { label: t("Received"), value: tr.receivedAt ? formatDateTime(tr.receivedAt, ctx.settings.timezone) : null },
            { label: t("Notes"), value: tr.notes },
          ]} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("Items")} />
        <Table>
          <THead><tr><Th>{t("Product")}</Th><Th className="text-end">{t("Qty")}</Th></tr></THead>
          <TBody>{tr.items.map((i) => <Tr key={i.id}><Td><Link href={`/products/${i.productId}`} className="hover:text-accent">{i.product.name}</Link><div className="font-mono text-xs text-subtle">{i.product.sku}</div></Td><Td className="tabular text-end">{i.qty}</Td></Tr>)}</TBody>
        </Table>
      </Card>
    </div>
  );
}
