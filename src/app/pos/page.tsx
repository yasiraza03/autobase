import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Pos } from "@/components/pos/pos";
import { EmptyState } from "@/components/ui/misc";
import { can, requireTenant } from "@/server/context";
import { listAccessibleWarehouses } from "@/server/modules/inventory/service";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Point of sale") };
}

export default async function PosPage() {
  const ctx = await requireTenant("sales.create");
  const t = await getT();
  const warehouses = await pageData(ctx, (tx) => listAccessibleWarehouses(tx, ctx));
  if (warehouses.length === 0) return <EmptyState title={t("No warehouse available")} description={t("You aren't assigned to a branch with an active warehouse. Ask the owner to give you access.")} />;
  return (
    <Pos
      tenantId={ctx.tenantId}
      warehouses={warehouses.map((w) => ({ id: w.id, name: w.name }))}
      canDiscount={can(ctx, "sales.discount")}
      canCustomers={can(ctx, "customers.view")}
      pricingMode={ctx.settings.pricingMode}
      userName={ctx.user.fullName}
    />
  );
}
