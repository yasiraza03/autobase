import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Notice, PageHeader } from "@/components/ui/misc";
import { ProductForm } from "@/components/products/product-form";
import { productFormOptions } from "@/components/products/options";
import { can, requireTenant } from "@/server/context";
import { getT } from "@/i18n/server";
import { createProductAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Add product") };
}

export default async function NewProductPage({ searchParams }: PageProps<"/products/new">) {
  const ctx = await requireTenant("products.manage");
  const sp = await searchParams;
  const t = await getT();
  const o = await pageData(ctx, (tx) => productFormOptions(tx, ctx));
  return (
    <div>
      <PageHeader title={t("Add product")} crumbs={[{ href: "/products", label: t("Products") }, { label: t("New") }]} />
      {typeof sp.created === "string" ? <div className="mb-5"><Notice tone="success">{t("Created {sku}. Add the next one.", { sku: sp.created })}</Notice></div> : null}
      <ProductForm action={createProductAction} isNew canPrice canCost={can(ctx, "products.view_cost")} {...o} warehouses={can(ctx, "inventory.adjust") ? o.warehouses : []} values={{ taxRateBps: ctx.settings.defaultTaxBps, partId: typeof sp.partId === "string" ? sp.partId : null }} />
    </div>
  );
}
