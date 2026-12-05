import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowRightLeft } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { InventoryTabs, TRANSFER_STATUS } from "@/components/domain/inventory-tabs";
import { formatDateTime } from "@/lib/dates";
import { getT } from "@/i18n/server";
import { TRANSFER_TONE } from "@/components/domain/labels";
import { can, requireTenant } from "@/server/context";
import { listTransfers } from "@/server/modules/inventory/service";
import { listAllWarehouses } from "@/server/modules/tenants/service";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Transfers") };
}

export default async function TransfersPage() {
  const ctx = await requireTenant("inventory.view");
  const t = await getT();
  const { rows, whs } = await pageData(ctx, async (tx) => ({ rows: await listTransfers(tx, ctx), whs: await listAllWarehouses(tx, ctx) }));
  const name = new Map(whs.map((w) => [w.id, w.name]));
  return (
    <div>
      <PageHeader title={t("Inventory")} actions={can(ctx, "inventory.transfer") && whs.length > 1 ? <ButtonLink href="/inventory/transfers/new" variant="primary"><ArrowRightLeft className="h-4 w-4" /> {t("New transfer")}</ButtonLink> : null} />
      <InventoryTabs active="transfers" />
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={ArrowRightLeft} title={t("No transfers yet")} description={whs.length > 1 ? t("Move stock between warehouses or branches. Stock leaves the source immediately and arrives when received.") : t("Add a second warehouse in Settings to transfer stock between locations.")} action={whs.length <= 1 && can(ctx, "settings.manage") ? <ButtonLink href="/settings/warehouses" size="sm">{t("Add warehouse")}</ButtonLink> : null} />
        ) : (
          <Table resource="transfers">
            <THead><Tr><Th>{t("Transfer")}</Th><Th>{t("Route")}</Th><Th className="text-end">{t("Units")}</Th><Th>{t("Status")}</Th><Th>{t("Created")}</Th></Tr></THead>
            <TBody>
              {rows.map((tr) => (
                <Tr key={tr.id}>
                  <Td><Link href={`/inventory/transfers/${tr.id}`} className="font-medium hover:text-accent">{tr.number}</Link></Td>
                  <Td><span className="flex items-center gap-1.5">{name.get(tr.fromWarehouseId)} <ArrowRight className="h-3.5 w-3.5 text-subtle rtl:-scale-x-100" /> {name.get(tr.toWarehouseId)}</span></Td>
                  <Td className="tabular text-end">{tr.unitCount} <span className="text-xs text-subtle">{t("({n} items)", { n: tr.itemCount })}</span></Td>
                  <Td><Badge tone={TRANSFER_TONE[tr.status as keyof typeof TRANSFER_TONE] ?? "neutral"}>{TRANSFER_STATUS[tr.status] ? t(TRANSFER_STATUS[tr.status]) : tr.status.replace("_", " ")}</Badge></Td>
                  <Td className="text-xs text-muted">{formatDateTime(tr.createdAt, ctx.settings.timezone)}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
