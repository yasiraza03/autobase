import { BarChart3, Boxes, Building2, Car, ClipboardCheck, Home, MessageCircleQuestion, Package, PackagePlus, ReceiptText, Settings, ShoppingCart, Store, Truck, Users, Wallet, Wrench, type LucideIcon } from "lucide-react";
import type { Permission } from "@/server/permissions";
import { msg } from "@/i18n/msg";

export type NavItem = { href: string; label: string; icon: LucideIcon; permission?: Permission; keywords?: string; shortcut?: string };
export type NavSection = { label?: string; items: NavItem[] };

/**
 * Plain words, everyday things first. Labels name what people do or look for
 * ("Sell", "Customers & credit"), not software modules. Keywords include the
 * Roman Urdu words shopkeepers use, for the search box.
 */
export const NAV: NavSection[] = [
  {
    items: [
      { href: "/dashboard", label: msg("Home"), icon: Home, permission: "dashboard.view", keywords: "home dashboard today aaj hisaab overview" },
      { href: "/pos", label: msg("Sell"), icon: ShoppingCart, permission: "sales.create", keywords: "sell pos sale bill bechna becho counter checkout billing", shortcut: "F2" },
      { href: "/customers", label: msg("Customers & credit"), icon: Users, permission: "customers.view", keywords: "customers udhaar udhar khata grahak gahak credit baqi mechanics workshops" },
      { href: "/products", label: msg("Items & prices"), icon: Package, permission: "products.view", keywords: "products items saman maal stock price qeemat sku barcode" },
      { href: "/sales", label: msg("Past sales"), icon: ReceiptText, permission: "sales.view", keywords: "sales bills invoices receipts returns wapsi" },
      { href: "/expenses", label: msg("Expenses"), icon: Wallet, permission: "expenses.manage", keywords: "expenses kharcha kharche rent kiraya salary bijli" },
      { href: "/assistant", label: msg("Ask a question"), icon: MessageCircleQuestion, permission: "assistant.use", keywords: "ask question help sawal poochna assistant" },
    ],
  },
  {
    label: msg("Buying stock"),
    items: [
      { href: "/manage/restock", label: msg("Restock"), icon: PackagePlus, permission: "purchases.view", keywords: "restock delivery receive maal aya stock kharidari" },
      { href: "/purchases", label: msg("Purchases"), icon: Truck, permission: "purchases.view", keywords: "purchase orders kharidari maal mangwana receive" },
      { href: "/suppliers", label: msg("Suppliers"), icon: Building2, permission: "suppliers.view", keywords: "suppliers vendors dealer payables" },
    ],
  },
  {
    label: msg("More tools"),
    items: [
      { href: "/manage", label: msg("Manage shop"), icon: Store, keywords: "manage edit delete archive restore crud records admin control ikhtiyar" },
      { href: "/inventory", label: msg("Stock count & moves"), icon: Boxes, permission: "inventory.view", keywords: "inventory stock ginti count transfer warehouse godown" },
      { href: "/parts", label: msg("Find a part"), icon: Wrench, permission: "catalog.view", keywords: "parts purza fitment compatibility vehicle part number oem" },
      { href: "/parts/vehicles", label: msg("Vehicles"), icon: Car, permission: "catalog.view", keywords: "vehicles gari gaari bike make model" },
      { href: "/parts/fitment", label: msg("Check part fitting"), icon: ClipboardCheck, permission: "catalog.view", keywords: "fitment verify dispute evidence" },
      { href: "/reports", label: msg("Reports"), icon: BarChart3, permission: "reports.view", keywords: "reports hisaab profit munafa dead stock valuation" },
      { href: "/settings", label: msg("Settings"), icon: Settings, keywords: "settings business team staff warehouses payment methods security password" },
    ],
  },
];

export function visibleNav(permissions: readonly string[]): NavSection[] {
  const set = new Set(permissions);
  return NAV.map((s) => ({ ...s, items: s.items.filter((i) => !i.permission || set.has(i.permission)) })).filter((s) => s.items.length > 0);
}

/** The phone bottom bar: the four things people do every day. "More" opens the full menu. */
const TAB_HREFS = ["/dashboard", "/pos", "/customers", "/products"];
export function bottomTabs(permissions: readonly string[]): NavItem[] {
  const all = visibleNav(permissions).flatMap((s) => s.items);
  return TAB_HREFS.map((h) => all.find((i) => i.href === h)).filter((i): i is NavItem => Boolean(i));
}
