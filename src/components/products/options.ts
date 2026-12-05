import "server-only";
import type { Executor } from "@/db/client";
import type { ServiceContext } from "@/server/authz";
import { listBrands, listCategories } from "@/server/modules/products/service";
import { listParts } from "@/server/modules/catalog/service";
import { listSupplierOptions } from "@/server/modules/parties/service";
import { listAccessibleWarehouses } from "@/server/modules/inventory/service";

export async function productFormOptions(tx: Executor, ctx: ServiceContext) {
  const parts = await listParts(tx, { limit: 1000 });
  const categories = await listCategories(tx);
  const brands = await listBrands(tx);
  const suppliers = await listSupplierOptions(tx, ctx);
  const warehouses = await listAccessibleWarehouses(tx, ctx);
  return {
    parts: parts.map((p) => ({ id: p.id, name: p.category ? `${p.name} · ${p.category}` : p.name })),
    categories: categories.map((c) => ({ id: c.id, name: c.name })),
    brands: brands.map((b) => b.name),
    suppliers: suppliers.map((s) => ({ id: s.id, name: s.name })),
    warehouses: warehouses.map((w) => ({ id: w.id, name: w.name })),
  };
}
