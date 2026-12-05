import type { tenants } from "@/db/schema";
import { ForbiddenError } from "@/lib/errors";
import { roleHas, type Permission, type Role } from "./permissions";

/** Everything a domain service needs to act on behalf of a member. Framework-free. */
export type ServiceContext = {
  tenantId: string;
  userId: string;
  role: Role;
  /** null = all branches */
  allowedBranchIds: string[] | null;
  tenant: Pick<
    typeof tenants.$inferSelect,
    "currency" | "timezone" | "allowNegativeStock" | "allowOfflineOversell" | "defaultTaxBps" | "pricingMode" | "name" | "isDemo"
  >;
};

export function can(ctx: Pick<ServiceContext, "role">, permission: Permission): boolean {
  return roleHas(ctx.role, permission);
}

export function assertCan(ctx: Pick<ServiceContext, "role">, permission: Permission): void {
  if (!roleHas(ctx.role, permission)) throw new ForbiddenError();
}
