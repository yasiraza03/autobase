import type { Metadata } from "next";
import Link from "next/link";
import { Download, PackagePlus, Search, Upload } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { EmptyState, Money, PageHeader, Pagination } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { can, requireTenant } from "@/server/context";
import { listProducts, type ProductListOptions } from "@/server/modules/products/service";
import { getT } from "@/i18n/server";
import { bulkPriceAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Products") };
}

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const ctx = await requireTenant("products.view");
  const t = await getT();
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const opts: ProductListOptions = {
    q: s("q"),
    status: (s("status") as ProductListOptions["status"]) ?? "active",
    sort: (s("sort") as ProductListOptions["sort"]) ?? "name",
    page: Number(s("page") ?? 1) || 1,
    pageSize: 50,
  };
  const data = await pageData(ctx, (tx) => listProducts(tx, ctx, opts));
  const canCost = can(ctx, "products.view_cost");
  const canPrice = can(ctx, "products.price");
  const qs = (patch: Record<string, string | number>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: opts.q ?? "", status: opts.status ?? "", sort: opts.sort ?? "", ...patch })) if (v !== "" && v !== undefined) p.set(k, String(v));
    return `/products?${p.toString()}`;
  };

  return (
    <div>
      <PageHeader
        title={t("Products")}
        description={t("Everything you sell. Stock is the live total across warehouses.")}
        actions={
          <>
            {can(ctx, "data.export") ? <a href={`/api/v1/exports/products?status=${opts.status}`} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-surface-2 hover:text-fg"><Download className="h-4 w-4" /> {t("Export CSV")}</a> : null}
            {can(ctx, "products.import") ? <ButtonLink href="/imports?entity=products"><Upload className="h-4 w-4" /> {t("Import")}</ButtonLink> : null}
            {can(ctx, "products.manage") ? <ButtonLink href="/products/new" variant="primary"><PackagePlus className="h-4 w-4" /> {t("Add product")}</ButtonLink> : null}
          </>
        }
      />
      <Card>
        <form className="flex flex-wrap items-center gap-2 border-b border-border p-3" action="/products">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-subtle" />
            <Input name="q" defaultValue={opts.q} placeholder={t("Name, SKU, barcode, OEM or aftermarket number")} className="ps-9" />
          </div>
          <Select name="status" defaultValue={opts.status} className="w-36"><option value="active">{t("Active")}</option><option value="inactive">{t("Inactive")}</option><option value="all">{t("All")}</option></Select>
          <Select name="sort" defaultValue={opts.sort} className="w-40"><option value="name">{t("Sort: name")}</option><option value="sku">{t("Sort: SKU")}</option><option value="updated">{t("Recently updated")}</option><option value="price">{t("Highest price")}</option></Select>
          <button className="h-9 rounded-lg bg-ink px-4 text-sm font-medium text-ink-fg" type="submit">{t("Search")}</button>
        </form>
        {data.rows.length === 0 ? (
          <EmptyState
            icon={PackagePlus}
            title={opts.q ? t("No products match “{q}”", { q: opts.q }) : t("No products yet")}
            description={opts.q ? t("Try a part number without dashes, or a shorter name.") : t("Add products one by one or import your existing list from a spreadsheet.")}
            action={!opts.q && can(ctx, "products.manage") ? <div className="flex gap-2"><ButtonLink href="/products/new" variant="primary">{t("Add product")}</ButtonLink><ButtonLink href="/imports?entity=products">{t("Import CSV")}</ButtonLink></div> : null}
          />
        ) : (
          <ActionForm action={bulkPriceAction}>
            <Table>
              <THead>
                <tr>
                  {canPrice ? <Th className="w-8"><span className="sr-only">{t("Select")}</span></Th> : null}
                  <Th>{t("Product")}</Th><Th>{t("Part numbers")}</Th><Th className="text-end">{t("Retail")}</Th><Th className="text-end">{t("Wholesale")}</Th>{canCost ? <Th className="text-end">{t("Cost")}</Th> : null}<Th className="text-end">{t("On hand")}</Th>
                </tr>
              </THead>
              <TBody>
                {data.rows.map((p) => (
                  <Tr key={p.id}>
                    {canPrice ? <Td><input type="checkbox" name="productIds" value={p.id} aria-label={t("Select {sku}", { sku: p.sku })} className="h-4 w-4 accent-[var(--accent)]" /></Td> : null}
                    <Td className="max-w-[340px]">
                      <Link href={`/products/${p.id}`} className="font-medium hover:text-accent">{p.name}</Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-subtle">
                        <span className="font-mono">{p.sku}</span>
                        {p.brandName ? <span>· {p.brandName}</span> : null}
                        {p.partName ? <Badge tone="info">{p.partName}</Badge> : null}
                        {!p.isActive ? <Badge>{t("Inactive")}</Badge> : null}
                      </div>
                    </Td>
                    <Td className="font-mono text-xs text-muted">{p.oemNumber ?? "—"}{p.barcode ? <div className="text-subtle">{p.barcode}</div> : null}</Td>
                    <Td className="text-end"><Money value={p.retailPrice} /></Td>
                    <Td className="text-end"><Money value={p.wholesalePrice} muted /></Td>
                    {canCost ? <Td className="text-end"><Money value={p.costPrice} muted /></Td> : null}
                    <Td className="text-end tabular">
                      {p.onHand < 0 ? <Badge tone="danger">{p.onHand}</Badge> : p.onHand === 0 ? <Badge tone="warning">0</Badge> : p.minStock >= p.onHand ? <Badge tone="warning">{t("{qty} low", { qty: p.onHand })}</Badge> : p.onHand}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            {canPrice ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-border bg-surface-2/50 px-4 py-3 text-sm">
                <span className="text-muted">{t("Change prices of selected:")}</span>
                <Select name="field" className="w-40"><option value="retailPrice">{t("Retail price")}</option><option value="wholesalePrice">{t("Wholesale price")}</option>{canCost ? <option value="costPrice">{t("Cost price")}</option> : null}</Select>
                <Select name="mode" className="w-40"><option value="percent">{t("By percent (±)")}</option><option value="set">{t("Set to exactly")}</option></Select>
                <Input name="value" placeholder={t("e.g. 7.5 or -5")} className="w-32" inputMode="decimal" />
                <SubmitButton variant="secondary" size="md" pendingLabel={t("Updating…")}>{t("Apply")}</SubmitButton>
              </div>
            ) : null}
          </ActionForm>
        )}
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} hrefFor={(page) => qs({ page })} />
      </Card>
    </div>
  );
}
