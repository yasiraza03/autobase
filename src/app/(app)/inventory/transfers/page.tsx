import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowRightLeft } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { InventoryTabs } from "@/components/domain/inventory-tabs";
import { formatDateTime } from "@/lib/dates";
import { TRANSFER_TONE } from "@/components/domain/labels";
import { can, requireTenant } from "@/server/context";
import { listTransfers } from "@/server/modules/inventory/service";
import { listAllWarehouses } from "@/server/modules/tenants/service";

export const metadata: Metadata = { title: "Transfers" };

export default async function TransfersPage() {
  const ctx = await requireTenant("inventory.view");
  const { rows, whs } = await pageData(ctx, async (tx) => ({ rows: await listTransfers(tx, ctx), whs: await listAllWarehouses(tx, ctx) }));
  const name = new Map(whs.map((w) => [w.id, w.name]));
  return (
    <div>
      <PageHeader title="Inventory" actions={can(ctx, "inventory.transfer") && whs.length > 1 ? <ButtonLink href="/inventory/transfers/new" variant="primary"><ArrowRightLeft className="h-4 w-4" /> New transfer</ButtonLink> : null} />
      <InventoryTabs active="transfers" />
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={ArrowRightLeft} title="No transfers yet" description={whs.length > 1 ? "Move stock between warehouses or branches. Stock leaves the source immediately and arrives when received." : "Add a second warehouse in Settings to transfer stock between locations."} action={whs.length <= 1 && can(ctx, "settings.manage") ? <ButtonLink href="/settings/warehouses" size="sm">Add warehouse</ButtonLink> : null} />
        ) : (
          <Table>
            <THead><tr><Th>Transfer</Th><Th>Route</Th><Th className="text-right">Units</Th><Th>Status</Th><Th>Created</Th></tr></THead>
            <TBody>
              {rows.map((t) => (
                <Tr key={t.id}>
                  <Td><Link href={`/inventory/transfers/${t.id}`} className="font-medium hover:text-accent">{t.number}</Link></Td>
                  <Td><span className="flex items-center gap-1.5">{name.get(t.fromWarehouseId)} <ArrowRight className="h-3.5 w-3.5 text-subtle" /> {name.get(t.toWarehouseId)}</span></Td>
                  <Td className="tabular text-right">{t.unitCount} <span className="text-xs text-subtle">({t.itemCount} items)</span></Td>
                  <Td><Badge tone={TRANSFER_TONE[t.status as keyof typeof TRANSFER_TONE] ?? "neutral"}>{t.status.replace("_", " ")}</Badge></Td>
                  <Td className="text-xs text-muted">{formatDateTime(t.createdAt, ctx.settings.timezone)}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
