import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input, Select } from "@/components/ui/field";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { COUNT_STATUS, InventoryTabs } from "@/components/domain/inventory-tabs";
import { formatDateTime } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { listAccessibleWarehouses, listStockCounts } from "@/server/modules/inventory/service";
import { getT } from "@/i18n/server";
import { createCountAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Stock counts") };
}

export default async function CountsPage() {
  const ctx = await requireTenant("inventory.view");
  const t = await getT();
  const { counts, whs } = await pageData(ctx, async (tx) => ({ counts: await listStockCounts(tx, ctx), whs: await listAccessibleWarehouses(tx, ctx) }));
  return (
    <div>
      <PageHeader title={t("Inventory")} />
      <InventoryTabs active="counts" />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          {counts.length === 0 ? <EmptyState icon={ClipboardList} title={t("No stock counts yet")} description={t("A count snapshots expected quantities, you enter what's on the shelf, and posting writes the differences to the ledger.")} /> : (
            <Table resource="counts">
              <THead><Tr><Th>{t("Count")}</Th><Th>{t("Warehouse")}</Th><Th>{t("Status")}</Th><Th>{t("Started")}</Th><Th>{t("Posted")}</Th></Tr></THead>
              <TBody>{counts.map((c) => (
                <Tr key={c.id}>
                  <Td><Link href={`/inventory/counts/${c.id}`} className="font-medium hover:text-accent">{c.number}</Link></Td>
                  <Td>{c.warehouseName}</Td>
                  <Td><Badge tone={c.status === "open" ? "warning" : "success"}>{COUNT_STATUS[c.status] ? t(COUNT_STATUS[c.status]) : c.status}</Badge></Td>
                  <Td className="text-xs text-muted">{formatDateTime(c.createdAt, ctx.settings.timezone)}</Td>
                  <Td className="text-xs text-muted">{c.postedAt ? formatDateTime(c.postedAt, ctx.settings.timezone) : "—"}</Td>
                </Tr>
              ))}</TBody>
            </Table>
          )}
        </Card>
        {can(ctx, "inventory.count") ? (
          <Card>
            <CardHeader title={t("Start a count")} description={t("Snapshots current balances for every active product in the warehouse.")} />
            <CardBody>
              <ActionForm action={createCountAction} className="space-y-4">
                <Field label={t("Warehouse")} name="warehouseId"><Select id="warehouseId" name="warehouseId">{whs.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
                <Field label={t("Notes")} name="notes"><Input id="notes" name="notes" placeholder={t("e.g. Month-end count, aisle A")} /></Field>
                <SubmitButton>{t("Start count")}</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
