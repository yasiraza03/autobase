import type { ReactNode } from "react";
import { can, requireTenant } from "@/server/context";
import { manageResource } from "@/lib/manage-resources";
import { TableSelection } from "./table-interactions";

export async function SelectionArea({ resource, children, allowChanges = true }: { resource: string; children: ReactNode; allowChanges?: boolean }) {
  const metadata = manageResource(resource);
  if (!metadata) return children;
  const ctx = await requireTenant(metadata.read);
  return <TableSelection resource={resource} capabilities={{ write: allowChanges && can(ctx, metadata.write), remove: allowChanges && can(ctx, metadata.remove ?? metadata.write), export: can(ctx, "data.export"), price: allowChanges && can(ctx, "products.price"), cost: can(ctx, "products.view_cost") }}>{children}</TableSelection>;
}
