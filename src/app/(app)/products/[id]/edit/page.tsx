import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageData } from "@/server/page-data";
import { PageHeader } from "@/components/ui/misc";
import { ProductForm } from "@/components/products/product-form";
import { productFormOptions } from "@/components/products/options";
import { can, requireTenant } from "@/server/context";
import { getProduct } from "@/server/modules/products/service";
import { isAppError } from "@/lib/errors";
import { updateProductAction } from "../../actions";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProductPage({ params }: PageProps<"/products/[id]/edit">) {
  const ctx = await requireTenant("products.manage");
  const { id } = await params;
  const data = await pageData(ctx, async (tx) => ({ row: await getProduct(tx, ctx, id), o: await productFormOptions(tx, ctx) })).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const p = data.row.product;
  return (
    <div>
      <PageHeader title={`Edit ${p.name}`} crumbs={[{ href: "/products", label: "Products" }, { href: `/products/${p.id}`, label: p.sku }, { label: "Edit" }]} />
      <ProductForm action={updateProductAction} isNew={false} canPrice={can(ctx, "products.price")} canCost={can(ctx, "products.view_cost")} {...data.o} values={{ ...p, brandName: data.row.brandName }} />
    </div>
  );
}
