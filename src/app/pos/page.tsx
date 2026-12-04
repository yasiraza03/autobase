import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Pos } from "@/components/pos/pos";
import { EmptyState } from "@/components/ui/misc";
import { can, requireTenant } from "@/server/context";
import { listAccessibleWarehouses } from "@/server/modules/inventory/service";

export const metadata: Metadata = { title: "Point of sale" };

export default async function PosPage() {
  const ctx = await requireTenant("sales.create");
  const warehouses = await pageData(ctx, (tx) => listAccessibleWarehouses(tx, ctx));
  if (warehouses.length === 0) return <EmptyState title="No warehouse available" description="You aren't assigned to a branch with an active warehouse. Ask the owner to give you access." />;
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
