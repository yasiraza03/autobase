import { msg } from "@/i18n/msg";
/**
 * Role-based access control. Roles are fixed per release and map to a set of
 * permissions defined in code (reviewable, testable, versioned with the app).
 * Custom roles are a documented future extension (docs/SECURITY_MODEL.md).
 */

export const PERMISSIONS = [
  "dashboard.view",
  "catalog.view",
  "catalog.manage",
  "fitment.submit",
  "fitment.review",
  "products.view",
  "products.manage",
  "products.import",
  "products.price",
  "products.view_cost",
  "inventory.view",
  "inventory.adjust",
  "inventory.transfer",
  "inventory.count",
  "sales.create",
  "sales.view",
  "sales.discount",
  "sales.return",
  "sales.void",
  "purchases.view",
  "purchases.manage",
  "purchases.receive",
  "suppliers.view",
  "suppliers.manage",
  "suppliers.pay",
  "customers.view",
  "customers.manage",
  "customers.collect",
  "reports.view",
  "reports.financial",
  "expenses.manage",
  "assistant.use",
  "data.export",
  "audit.view",
  "settings.manage",
  "team.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLES = ["owner", "admin", "manager", "inventory_manager", "salesperson", "cashier", "accountant", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: msg("Owner"),
  admin: msg("Admin"),
  manager: msg("Manager"),
  inventory_manager: msg("Stock manager"),
  salesperson: msg("Salesperson"),
  cashier: msg("Cashier"),
  accountant: msg("Accountant"),
  viewer: msg("View only"),
};

/** One plain line per role: what the person can and can't do. Keep in step with ROLE_PERMISSIONS below. */
export const ROLE_HINTS: Record<Role, string> = {
  owner: msg("Can do everything, including staff and settings."),
  admin: msg("Can do everything, except make someone an owner or admin."),
  manager: msg("Runs the shop: selling, buying, stock and reports. Can't change staff or settings."),
  inventory_manager: msg("Looks after items, stock and stock received. Can see costs. Can't sell or change prices."),
  salesperson: msg("Can sell, give discounts, take returns and add customers. Can't see costs or profit."),
  cashier: msg("Can sell and take payments. Can't give discounts, take returns or see costs."),
  accountant: msg("Sees sales, costs, profit and reports. Records payments and expenses. Can't sell."),
  viewer: msg("Can look at items, stock, sales and reports. Can't change anything or see costs."),
};

const ALL = new Set<Permission>(PERMISSIONS);
const without = (...p: Permission[]) => new Set<Permission>(PERMISSIONS.filter((x) => !p.includes(x)));

const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  owner: ALL,
  admin: ALL,
  manager: without("team.manage", "settings.manage"),
  inventory_manager: new Set<Permission>([
    "dashboard.view",
    "catalog.view",
    "catalog.manage",
    "fitment.submit",
    "fitment.review",
    "products.view",
    "products.manage",
    "products.import",
    "products.view_cost",
    "inventory.view",
    "inventory.adjust",
    "inventory.transfer",
    "inventory.count",
    "purchases.view",
    "purchases.receive",
    "suppliers.view",
    "reports.view",
    "assistant.use",
  ]),
  salesperson: new Set<Permission>([
    "dashboard.view",
    "catalog.view",
    "fitment.submit",
    "products.view",
    "inventory.view",
    "sales.create",
    "sales.view",
    "sales.discount",
    "sales.return",
    "customers.view",
    "customers.manage",
    "assistant.use",
  ]),
  cashier: new Set<Permission>([
    "catalog.view",
    "products.view",
    "inventory.view",
    "sales.create",
    "sales.view",
    "customers.view",
    "customers.collect",
    "assistant.use",
  ]),
  accountant: new Set<Permission>([
    "dashboard.view",
    "catalog.view",
    "products.view",
    "products.view_cost",
    "inventory.view",
    "sales.view",
    "purchases.view",
    "suppliers.view",
    "suppliers.pay",
    "customers.view",
    "customers.collect",
    "reports.view",
    "reports.financial",
    "expenses.manage",
    "data.export",
    "audit.view",
    "assistant.use",
  ]),
  viewer: new Set<Permission>([
    "dashboard.view",
    "catalog.view",
    "products.view",
    "inventory.view",
    "sales.view",
    "purchases.view",
    "suppliers.view",
    "customers.view",
    "reports.view",
  ]),
};

export function roleHas(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function permissionsFor(role: Role): Permission[] {
  return [...ROLE_PERMISSIONS[role]];
}

/** Roles a member with `actor` role may assign. Only owners can create owners/admins. */
export function assignableRoles(actor: Role): Role[] {
  if (actor === "owner") return [...ROLES];
  if (actor === "admin") return ROLES.filter((r) => r !== "owner" && r !== "admin");
  return [];
}
