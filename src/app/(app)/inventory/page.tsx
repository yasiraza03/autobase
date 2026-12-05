import type { Metadata } from "next";
import Link from "next/link";
import { Boxes, Download, Search, SlidersHorizontal } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { EmptyState, Money, PageHeader, Pagination } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { InventoryTabs } from "@/components/domain/inventory-tabs";
import { QtyBadge } from "@/components/domain/labels";
import { formatDateTime } from "@/lib/dates";
import { getT } from "@/i18n/server";
import { can, requireTenant } from "@/server/context";
import { listAccessibleWarehouses, stockOverview, type StockFilter } from "@/server/modules/inventory/service";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Inventory") };
}

export default async function InventoryPage({ searchParams }: PageProps<"/inventory">) {
  const ctx = await requireTenant("inventory.view");
  const sp = await searchParams;
  const t = await getT();
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const filter = (["all", "low", "out", "negative"].includes(s("filter") ?? "") ? s("filter") : "all") as StockFilter;
  const opts = { q: s("q"), warehouseId: s("warehouseId"), filter, page: Number(s("page") ?? 1) || 1 };
  const { data, warehouses } = await pageData(ctx, async (tx) => ({ data: await stockOverview(tx, ctx, opts), warehouses: await listAccessibleWarehouses(tx, ctx) }));
  const canCost = can(ctx, "products.view_cost");
  const qs = (patch: Record<string, string | number>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: opts.q ?? "", warehouseId: opts.warehouseId ?? "", filter, ...patch })) if (v !== "" && v !== "all") p.set(k, String(v));
    return `/inventory?${p.toString()}`;
  };
  return (
    <div>
      <PageHeader manage="inventory"
        title={t("Inventory")}
        description={t("Balances are the running total of the stock ledger. Every change is a movement you can trace.")}
        actions={
          <>
            {/* A file download, not a page: a plain link is intended. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            {can(ctx, "data.export") ? <a href="/api/v1/exports/stock" className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-surface-2 hover:text-fg"><Download className="h-4 w-4" /> {t("Export")}</a> : null}
            {can(ctx, "inventory.adjust") ? <ButtonLink href="/inventory/adjust" variant="primary"><SlidersHorizontal className="h-4 w-4" /> {t("Adjust stock")}</ButtonLink> : null}
          </>
        }
      />
      <InventoryTabs active="stock" />
      <Card>
        <form action="/inventory" className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <div className="relative min-w-60 flex-1"><Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-subtle" /><Input name="q" defaultValue={opts.q} placeholder={t("Product, SKU, barcode, OEM number")} className="ps-9" /></div>
          <Select name="warehouseId" defaultValue={opts.warehouseId ?? ""} className="w-48"><option value="">{t("All warehouses")}</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>
          <Select name="filter" defaultValue={filter} className="w-40"><option value="all">{t("All products")}</option><option value="low">{t("Low stock")}</option><option value="out">{t("Out of stock")}</option><option value="negative">{t("Negative")}</option></Select>
          <button className="h-9 rounded-lg bg-ink px-4 text-sm font-medium text-ink-fg" type="submit">{t("Filter")}</button>
        </form>
        {data.rows.length === 0 ? (
          <EmptyState icon={Boxes} title={filter !== "all" || opts.q ? t("Nothing matches these filters") : t("No products yet")} description={filter === "negative" ? t("No balance is below zero.") : t("Add products and record opening stock to see balances.")} />
        ) : (
          <Table resource="products" allowChanges={false}>
            <THead><Tr><Th>{t("Product")}</Th><Th className="text-end">{t("On hand")}</Th><Th className="text-end">{t("Min / max")}</Th>{canCost ? <Th className="text-end">{t("Value at cost")}</Th> : null}<Th>{t("Last movement")}</Th></Tr></THead>
            <TBody>
              {data.rows.map((r) => (
                <Tr key={r.id}>
                  <Td><Link href={`/products/${r.id}`} className="font-medium hover:text-accent">{r.name}</Link><div className="font-mono text-xs text-subtle">{r.sku}</div></Td>
                  <Td className="text-end"><QtyBadge qty={r.on_hand} min={r.min_stock} /></Td>
                  <Td className="tabular text-end text-muted">{r.min_stock} / {r.max_stock ?? "—"}</Td>
                  {canCost ? <Td className="text-end"><Money value={r.value} /></Td> : null}
                  <Td className="text-xs text-muted">{r.last_movement_at ? <Link href={`/inventory/movements?productId=${r.id}`} className="hover:text-fg">{formatDateTime(r.last_movement_at, ctx.settings.timezone)}</Link> : t("Never")}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} hrefFor={(page) => qs({ page })} />
      </Card>
    </div>
  );
}
