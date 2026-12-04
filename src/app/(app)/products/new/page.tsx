import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Notice, PageHeader } from "@/components/ui/misc";
import { ProductForm } from "@/components/products/product-form";
import { productFormOptions } from "@/components/products/options";
import { can, requireTenant } from "@/server/context";
import { createProductAction } from "../actions";

export const metadata: Metadata = { title: "Add product" };

export default async function NewProductPage({ searchParams }: PageProps<"/products/new">) {
  const ctx = await requireTenant("products.manage");
  const sp = await searchParams;
  const o = await pageData(ctx, (tx) => productFormOptions(tx, ctx));
  return (
    <div>
      <PageHeader title="Add product" crumbs={[{ href: "/products", label: "Products" }, { label: "New" }]} />
      {typeof sp.created === "string" ? <div className="mb-5"><Notice tone="success">Created {sp.created}. Add the next one.</Notice></div> : null}
      <ProductForm action={createProductAction} isNew canPrice canCost={can(ctx, "products.view_cost")} {...o} warehouses={can(ctx, "inventory.adjust") ? o.warehouses : []} values={{ taxRateBps: ctx.settings.defaultTaxBps, partId: typeof sp.partId === "string" ? sp.partId : null }} />
    </div>
  );
}
