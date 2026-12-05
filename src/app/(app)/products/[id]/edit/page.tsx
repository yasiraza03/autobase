import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageData } from "@/server/page-data";
import { PageHeader } from "@/components/ui/misc";
import { ProductForm } from "@/components/products/product-form";
import { productFormOptions } from "@/components/products/options";
import { can, requireTenant } from "@/server/context";
import { getProduct } from "@/server/modules/products/service";
import { isAppError } from "@/lib/errors";
import { getT } from "@/i18n/server";
import { updateProductAction } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Edit product") };
}

export default async function EditProductPage({ params }: PageProps<"/products/[id]/edit">) {
  const ctx = await requireTenant("products.manage");
  const { id } = await params;
  const t = await getT();
  const data = await pageData(ctx, async (tx) => ({ row: await getProduct(tx, ctx, id), o: await productFormOptions(tx, ctx) })).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const p = data.row.product;
  return (
    <div>
      <PageHeader title={t("Edit {name}", { name: p.name })} crumbs={[{ href: "/products", label: t("Products") }, { href: `/products/${p.id}`, label: p.sku }, { label: t("Edit") }]} />
      <ProductForm action={updateProductAction} isNew={false} canPrice={can(ctx, "products.price")} canCost={can(ctx, "products.view_cost")} {...data.o} values={{ ...p, brandName: data.row.brandName }} />
    </div>
  );
}
