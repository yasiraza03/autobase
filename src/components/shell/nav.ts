import { BarChart3, Bot, Boxes, Building2, Car, ClipboardCheck, Gauge, Package, ReceiptText, Settings, ShoppingCart, Truck, Users, Wallet, Wrench, type LucideIcon } from "lucide-react";
import type { Permission } from "@/server/permissions";

export type NavItem = { href: string; label: string; icon: LucideIcon; permission?: Permission; keywords?: string; shortcut?: string };
export type NavSection = { label?: string; items: NavItem[] };

export const NAV: NavSection[] = [
  {
    items: [
      { href: "/dashboard", label: "Overview", icon: Gauge, permission: "dashboard.view", keywords: "home dashboard kpi" },
      { href: "/pos", label: "Point of sale", icon: ShoppingCart, permission: "sales.create", keywords: "sell checkout counter billing", shortcut: "F2" },
    ],
  },
  {
    label: "Catalog",
    items: [
      { href: "/parts", label: "Parts intelligence", icon: Wrench, permission: "catalog.view", keywords: "fitment compatibility search vehicle part number oem" },
      { href: "/parts/vehicles", label: "Vehicles", icon: Car, permission: "catalog.view", keywords: "make model generation variant" },
      { href: "/parts/fitment", label: "Fitment review", icon: ClipboardCheck, permission: "catalog.view", keywords: "verify dispute evidence queue" },
      { href: "/products", label: "Products", icon: Package, permission: "products.view", keywords: "sku items price barcode" },
      { href: "/inventory", label: "Inventory", icon: Boxes, permission: "inventory.view", keywords: "stock movements transfers counts warehouse" },
    ],
  },
  {
    label: "Trade",
    items: [
      { href: "/sales", label: "Sales", icon: ReceiptText, permission: "sales.view", keywords: "invoices receipts returns voids" },
      { href: "/purchases", label: "Purchases", icon: Truck, permission: "purchases.view", keywords: "purchase orders grn receive" },
      { href: "/suppliers", label: "Suppliers", icon: Building2, permission: "suppliers.view", keywords: "vendors payables" },
      { href: "/customers", label: "Customers", icon: Users, permission: "customers.view", keywords: "workshops mechanics credit receivables" },
      { href: "/expenses", label: "Expenses", icon: Wallet, permission: "expenses.manage", keywords: "rent salaries utilities costs" },
    ],
  },
  {
    label: "Insight",
    items: [
      { href: "/reports", label: "Reports", icon: BarChart3, permission: "reports.view", keywords: "profit dead stock valuation analytics" },
      { href: "/assistant", label: "Parts assistant", icon: Bot, permission: "assistant.use", keywords: "ask question help ai" },
      { href: "/settings", label: "Settings", icon: Settings, keywords: "business team warehouses payment methods security audit" },
    ],
  },
];

export function visibleNav(permissions: readonly string[]): NavSection[] {
  const set = new Set(permissions);
  return NAV.map((s) => ({ ...s, items: s.items.filter((i) => !i.permission || set.has(i.permission)) })).filter((s) => s.items.length > 0);
}
