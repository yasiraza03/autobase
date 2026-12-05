import type { Metadata } from "next";
import Link from "next/link";
import { pageData } from "@/server/page-data";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { InventoryTabs } from "@/components/domain/inventory-tabs";
import { MOVEMENT_LABELS } from "@/components/domain/labels";
import { formatDateTime } from "@/lib/dates";
import { getT } from "@/i18n/server";
import { can, requireTenant } from "@/server/context";
import { listAccessibleWarehouses, listMovements } from "@/server/modules/inventory/service";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Stock movements") };
}

const REF_LINK: Record<string, (id: string) => string> = {
  sale: (id) => `/sales/${id}`,
  goods_receipt: (id) => `/purchases/receipts/${id}`,
  purchase_return: () => `/purchases?tab=returns`,
  transfer: (id) => `/inventory/transfers/${id}`,
  transfer_cancel: (id) => `/inventory/transfers/${id}`,
  stock_count: (id) => `/inventory/counts/${id}`,
  import: (id) => `/imports/${id}`,
};

export default async function MovementsPage({ searchParams }: PageProps<"/inventory/movements">) {
  const ctx = await requireTenant("inventory.view");
  const sp = await searchParams;
  const t = await getT();
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const page = Number(s("page") ?? 1) || 1;
  const opts = { productId: s("productId"), warehouseId: s("warehouseId"), type: s("type"), q: s("q"), page };
  const { data, warehouses } = await pageData(ctx, async (tx) => ({ data: await listMovements(tx, ctx, opts), warehouses: await listAccessibleWarehouses(tx, ctx) }));
  const canCost = can(ctx, "products.view_cost");
  const next = new URLSearchParams(Object.entries({ ...opts, page: String(page + 1) }).filter(([, v]) => v) as [string, string][]);
  return (
    <div>
      <PageHeader title={t("Inventory")} description={t("The stock ledger is append-only: corrections are new movements, never edits.")} />
      <InventoryTabs active="movements" />
      <Card>
        <form action="/inventory/movements" className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          {opts.productId ? <input type="hidden" name="productId" value={opts.productId} /> : null}
          <Input name="q" defaultValue={opts.q} placeholder={t("Product or SKU")} className="max-w-xs" />
          <Select name="warehouseId" defaultValue={opts.warehouseId ?? ""} className="w-48"><option value="">{t("All warehouses")}</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>
          <Select name="type" defaultValue={opts.type ?? ""} className="w-48"><option value="">{t("All types")}</option>{Object.entries(MOVEMENT_LABELS).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</Select>
          <button className="h-9 rounded-lg bg-ink px-4 text-sm font-medium text-ink-fg" type="submit">{t("Filter")}</button>
          {opts.productId ? <Link href="/inventory/movements" className="text-sm text-accent">{t("Clear product filter")}</Link> : null}
        </form>
        {data.rows.length === 0 ? <EmptyState title={t("No movements")} description={t("Stock movements appear here as you buy, sell, adjust and transfer.")} /> : (
          <Table resource="stock-movements">
            <THead><Tr><Th>{t("When")}</Th><Th>{t("Product")}</Th><Th>{t("Type")}</Th><Th>{t("Warehouse")}</Th><Th className="text-end">{t("Qty")}</Th><Th className="text-end">{t("Balance after")}</Th>{canCost ? <Th className="text-end">{t("Unit cost")}</Th> : null}<Th>{t("By")}</Th></Tr></THead>
            <TBody>
              {data.rows.map((m) => {
                const label = MOVEMENT_LABELS[m.type] ? t(MOVEMENT_LABELS[m.type]) : m.type;
                const href = m.referenceType && m.referenceId ? REF_LINK[m.referenceType]?.(m.referenceId) : undefined;
                return (
                  <Tr key={m.id} recordId={m.id} href={`/manage/stock-movements?id=${m.id}`}>
                    <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(m.createdAt, ctx.settings.timezone)}</Td>
                    <Td><Link href={`/products/${m.productId}`} className="hover:text-accent">{m.productName}</Link><div className="font-mono text-xs text-subtle">{m.sku}</div></Td>
                    <Td>{href ? <Link href={href} className="hover:text-accent">{label}</Link> : label}{m.notes ? <div className="max-w-xs truncate text-xs text-subtle" title={m.notes}>{m.notes}</div> : null}</Td>
                    <Td>{m.warehouseName}</Td>
                    <Td className={m.qty < 0 ? "tabular text-end text-danger" : "tabular text-end text-success"}>{m.qty > 0 ? `+${m.qty}` : m.qty}</Td>
                    <Td className="tabular text-end">{m.balanceAfter}</Td>
                    {canCost ? <Td className="tabular text-end text-muted">{m.unitCost ? Number(m.unitCost).toFixed(2) : "—"}</Td> : null}
                    <Td className="text-xs text-muted">{m.userName ?? t("System")}</Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}
        {data.hasMore || page > 1 ? (
          <div className="flex justify-between border-t border-border px-4 py-3 text-sm">
            {page > 1 ? <Link className="text-accent" href={`/inventory/movements?${new URLSearchParams(Object.entries({ ...opts, page: String(page - 1) }).filter(([, v]) => v) as [string, string][])}`}>{t("← Newer")}</Link> : <span />}
            {data.hasMore ? <Link className="text-accent" href={`/inventory/movements?${next}`}>{t("Older →")}</Link> : null}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
