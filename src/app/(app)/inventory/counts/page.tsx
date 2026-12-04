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
import { InventoryTabs } from "@/components/domain/inventory-tabs";
import { formatDateTime } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { listAccessibleWarehouses, listStockCounts } from "@/server/modules/inventory/service";
import { createCountAction } from "../actions";

export const metadata: Metadata = { title: "Stock counts" };

export default async function CountsPage() {
  const ctx = await requireTenant("inventory.view");
  const { counts, whs } = await pageData(ctx, async (tx) => ({ counts: await listStockCounts(tx, ctx), whs: await listAccessibleWarehouses(tx, ctx) }));
  return (
    <div>
      <PageHeader title="Inventory" />
      <InventoryTabs active="counts" />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          {counts.length === 0 ? <EmptyState icon={ClipboardList} title="No stock counts yet" description="A count snapshots expected quantities, you enter what's on the shelf, and posting writes the differences to the ledger." /> : (
            <Table>
              <THead><tr><Th>Count</Th><Th>Warehouse</Th><Th>Status</Th><Th>Started</Th><Th>Posted</Th></tr></THead>
              <TBody>{counts.map((c) => (
                <Tr key={c.id}>
                  <Td><Link href={`/inventory/counts/${c.id}`} className="font-medium hover:text-accent">{c.number}</Link></Td>
                  <Td>{c.warehouseName}</Td>
                  <Td><Badge tone={c.status === "open" ? "warning" : "success"}>{c.status}</Badge></Td>
                  <Td className="text-xs text-muted">{formatDateTime(c.createdAt, ctx.settings.timezone)}</Td>
                  <Td className="text-xs text-muted">{c.postedAt ? formatDateTime(c.postedAt, ctx.settings.timezone) : "—"}</Td>
                </Tr>
              ))}</TBody>
            </Table>
          )}
        </Card>
        {can(ctx, "inventory.count") ? (
          <Card>
            <CardHeader title="Start a count" description="Snapshots current balances for every active product in the warehouse." />
            <CardBody>
              <ActionForm action={createCountAction} className="space-y-4">
                <Field label="Warehouse" name="warehouseId"><Select id="warehouseId" name="warehouseId">{whs.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
                <Field label="Notes" name="notes"><Input id="notes" name="notes" placeholder="e.g. Month-end count, aisle A" /></Field>
                <SubmitButton>Start count</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
