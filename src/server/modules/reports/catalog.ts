import "server-only";
import type { Executor } from "@/db/client";
import { fromMinor, toMinor } from "@/lib/money";
import { can, type ServiceContext } from "@/server/authz";
import type { Permission } from "@/server/permissions";
import { payablesAgeing, receivablesAgeing } from "@/server/modules/finance/ledger";
import {
  deadStock,
  expensesSummary,
  frequentlyOutOfStock,
  inventoryValuation,
  paymentsByMethod,
  profitByDimension,
  replenishment,
  returnsReport,
  stockAgeing,
  supplierPriceIncreases,
  supplierPurchases,
  type Range,
} from "./service";

/**
 * Report registry: one definition drives the on-screen table and the CSV
 * export, so both always show the same numbers with the same permissions.
 */
export type ColumnKind = "text" | "money" | "int" | "pct" | "date" | "datetime";
export type Row = Record<string, unknown>;
export type Column = { key: string; label: string; kind?: ColumnKind; total?: boolean; financial?: boolean; href?: (r: Row) => string | null; hint?: string };
export type ReportOptions = { dimension?: string; days?: number };
export type ReportDef = {
  key: string;
  label: string;
  group: "Sales" | "Inventory" | "Customers & suppliers" | "Money";
  description: string;
  permissions: Permission[];
  ranged: boolean;
  columns: Column[];
  options?: { name: "dimension" | "days"; label: string; choices: [string, string][]; default: string };
  load: (tx: Executor, ctx: ServiceContext, r: Range, o: ReportOptions) => Promise<Row[]>;
};

const product = (r: Row) => (r.product_id ? `/products/${r.product_id}` : null);

export const REPORTS: ReportDef[] = [
  {
    key: "profit",
    label: "Profit",
    group: "Sales",
    description: "Revenue (ex tax), cost of goods sold at weighted average cost, and gross profit for completed sales in the period, net of returns.",
    permissions: ["reports.financial"],
    ranged: true,
    options: { name: "dimension", label: "Group by", default: "category", choices: [["category", "Category"], ["product", "Product"], ["brand", "Brand"], ["branch", "Branch"]] },
    columns: [
      { key: "label", label: "Name" },
      { key: "qty", label: "Units", kind: "int", total: true },
      { key: "revenue", label: "Revenue ex tax", kind: "money", total: true },
      { key: "cogs", label: "COGS", kind: "money", total: true },
      { key: "gross_profit", label: "Gross profit", kind: "money", total: true },
      { key: "margin_pct", label: "Margin", kind: "pct" },
    ],
    load: (tx, ctx, r, o) => profitByDimension(tx, ctx, r, (["product", "category", "brand", "branch"].includes(o.dimension ?? "") ? o.dimension : "category") as "product"),
  },
  {
    key: "returns",
    label: "Returns",
    group: "Sales",
    description: "Customer returns recorded in the period, with how much was refunded and how much was credited to the customer's account.",
    permissions: ["reports.view"],
    ranged: true,
    columns: [
      { key: "number", label: "Return" },
      { key: "sale_number", label: "Sale", href: (r) => `/sales/${r.sale_id}` },
      { key: "reason", label: "Reason" },
      { key: "total", label: "Value", kind: "money", total: true },
      { key: "refund_amount", label: "Refunded", kind: "money", total: true },
      { key: "credited_amount", label: "Credited", kind: "money", total: true },
      { key: "created_at", label: "Date", kind: "datetime" },
    ],
    load: (tx, ctx, r) => returnsReport(tx, ctx, r),
  },
  {
    key: "dead-stock",
    label: "Dead stock",
    group: "Inventory",
    description: "Products with stock on hand that have neither sold nor been restocked within the chosen window. Value is at weighted average cost.",
    permissions: ["reports.view"],
    ranged: false,
    options: { name: "days", label: "No movement for", default: "90", choices: [["30", "30 days"], ["90", "90 days"], ["180", "180 days"], ["365", "1 year"]] },
    columns: [
      { key: "name", label: "Product", href: product },
      { key: "sku", label: "SKU" },
      { key: "on_hand", label: "On hand", kind: "int", total: true },
      { key: "value", label: "Value at cost", kind: "money", total: true, financial: true },
      { key: "last_sale_at", label: "Last sold", kind: "date" },
      { key: "last_receipt_at", label: "Last received", kind: "date" },
    ],
    load: (tx, ctx, _r, o) => deadStock(tx, ctx, o.days && [30, 90, 180, 365].includes(o.days) ? o.days : 90),
  },
  {
    key: "replenishment",
    label: "Reorder",
    group: "Inventory",
    description: "Products at or below their minimum stock, with a suggested order quantity (up to max stock, or 2 × minimum when no max is set) and 30-day sales.",
    permissions: ["reports.view"],
    ranged: false,
    columns: [
      { key: "name", label: "Product", href: product },
      { key: "sku", label: "SKU" },
      { key: "on_hand", label: "On hand", kind: "int" },
      { key: "min_stock", label: "Min", kind: "int" },
      { key: "sold_30d", label: "Sold (30d)", kind: "int" },
      { key: "suggested", label: "Suggested order", kind: "int", total: true },
      { key: "supplier", label: "Default supplier", href: (r) => (r.supplier_id ? `/suppliers/${r.supplier_id}` : null) },
      { key: "cost_price", label: "Unit cost", kind: "money", financial: true },
    ],
    load: (tx, ctx) => replenishment(tx, ctx),
  },
  {
    key: "out-of-stock",
    label: "Stock-outs",
    group: "Inventory",
    description: "How many times each product's stock reached zero or below in the period — a signal to raise its minimum stock.",
    permissions: ["reports.view"],
    ranged: true,
    columns: [
      { key: "name", label: "Product", href: product },
      { key: "sku", label: "SKU" },
      { key: "stockouts", label: "Times out of stock", kind: "int", total: true },
    ],
    load: (tx, ctx, r) => frequentlyOutOfStock(tx, ctx, r),
  },
  {
    key: "valuation",
    label: "Valuation",
    group: "Inventory",
    description: "Current stock value per warehouse at weighted average cost, and at retail price for comparison. Negative stock counts as zero.",
    permissions: ["reports.financial"],
    ranged: false,
    columns: [
      { key: "warehouse", label: "Warehouse" },
      { key: "products", label: "Products in stock", kind: "int", total: true },
      { key: "units", label: "Units", kind: "int", total: true },
      { key: "value", label: "Value at cost", kind: "money", total: true },
      { key: "retail_value", label: "Value at retail", kind: "money", total: true },
    ],
    load: (tx, ctx) => inventoryValuation(tx, ctx),
  },
  {
    key: "ageing",
    label: "Stock age",
    group: "Inventory",
    description: "Current stock value bucketed by days since each product was last received. Old stock ties up cash.",
    permissions: ["reports.financial"],
    ranged: false,
    columns: [
      { key: "bucket", label: "Since last received" },
      { key: "products", label: "Products", kind: "int", total: true },
      { key: "units", label: "Units", kind: "int", total: true },
      { key: "value", label: "Value at cost", kind: "money", total: true },
    ],
    load: (tx, ctx) => stockAgeing(tx, ctx),
  },
  {
    key: "receivables",
    label: "Receivables",
    group: "Customers & suppliers",
    description: "What customers owe, aged by how long each unpaid amount has been open (payments settle the oldest charges first).",
    permissions: ["reports.view", "customers.view"],
    ranged: false,
    columns: [
      { key: "name", label: "Customer", href: (r) => `/customers/${r.party_id}` },
      { key: "phone", label: "Phone" },
      { key: "current", label: "0–30 days", kind: "money", total: true },
      { key: "d31_60", label: "31–60", kind: "money", total: true },
      { key: "d61_90", label: "61–90", kind: "money", total: true },
      { key: "d90_plus", label: "90+", kind: "money", total: true },
      { key: "balance", label: "Total owed", kind: "money", total: true },
      { key: "oldest_open_at", label: "Oldest unpaid", kind: "date" },
    ],
    load: (tx, ctx) => receivablesAgeing(tx, ctx.tenantId) as Promise<Row[]>,
  },
  {
    key: "payables",
    label: "Payables",
    group: "Customers & suppliers",
    description: "What you owe suppliers, aged by how long each unpaid delivery has been open.",
    permissions: ["reports.financial", "suppliers.view"],
    ranged: false,
    columns: [
      { key: "name", label: "Supplier", href: (r) => `/suppliers/${r.party_id}` },
      { key: "phone", label: "Phone" },
      { key: "current", label: "0–30 days", kind: "money", total: true },
      { key: "d31_60", label: "31–60", kind: "money", total: true },
      { key: "d61_90", label: "61–90", kind: "money", total: true },
      { key: "d90_plus", label: "90+", kind: "money", total: true },
      { key: "balance", label: "Total owed", kind: "money", total: true },
      { key: "oldest_open_at", label: "Oldest unpaid", kind: "date" },
    ],
    load: (tx, ctx) => payablesAgeing(tx, ctx.tenantId) as Promise<Row[]>,
  },
  {
    key: "suppliers",
    label: "Supplier purchases",
    group: "Customers & suppliers",
    description: "Goods received, returned and paid per supplier in the period, with each supplier's current balance.",
    permissions: ["reports.financial", "suppliers.view"],
    ranged: true,
    columns: [
      { key: "name", label: "Supplier", href: (r) => `/suppliers/${r.supplier_id}` },
      { key: "receipts", label: "Deliveries", kind: "int", total: true },
      { key: "purchased", label: "Purchased", kind: "money", total: true },
      { key: "returned", label: "Returned", kind: "money", total: true },
      { key: "paid", label: "Paid", kind: "money", total: true },
      { key: "balance", label: "Balance now", kind: "money", total: true },
    ],
    load: async (tx, ctx, r) => (await supplierPurchases(tx, ctx, r)).filter((x) => x.receipts > 0 || Number(x.returned) || Number(x.paid) || Number(x.balance)),
  },
  {
    key: "price-increases",
    label: "Cost increases",
    group: "Customers & suppliers",
    description: "Products whose latest purchase cost from a supplier is higher than the previous delivery. Check your selling prices.",
    permissions: ["reports.financial"],
    ranged: false,
    columns: [
      { key: "name", label: "Product", href: product },
      { key: "supplier", label: "Supplier" },
      { key: "previous_cost", label: "Previous cost", kind: "money" },
      { key: "latest_cost", label: "Latest cost", kind: "money" },
      { key: "change_pct", label: "Change", kind: "pct" },
      { key: "latest_at", label: "Received", kind: "date" },
    ],
    load: (tx, ctx) => supplierPriceIncreases(tx, ctx),
  },
  {
    key: "payments",
    label: "Payments by method",
    group: "Money",
    description: "Money in (taken at sale and collected from customers) and out (paid to suppliers, refunded) per payment method in the period.",
    permissions: ["reports.financial"],
    ranged: true,
    columns: [
      { key: "method", label: "Method" },
      { key: "at_sale", label: "Taken at sale", kind: "money", total: true },
      { key: "collections", label: "Collected", kind: "money", total: true },
      { key: "refunds", label: "Refunded", kind: "money", total: true },
      { key: "supplier_payments", label: "Paid to suppliers", kind: "money", total: true },
    ],
    load: (tx, ctx, r) => paymentsByMethod(tx, ctx, r),
  },
  {
    key: "expenses",
    label: "Expenses",
    group: "Money",
    description: "Shop running costs recorded in the period (rent, salaries, utilities…), by category.",
    permissions: ["reports.financial"],
    ranged: true,
    columns: [
      { key: "category", label: "Category" },
      { key: "count", label: "Entries", kind: "int", total: true },
      { key: "total", label: "Total", kind: "money", total: true },
    ],
    load: (tx, ctx, r) => expensesSummary(tx, ctx, r),
  },
];

export function visibleReports(ctx: Pick<ServiceContext, "role">) {
  return REPORTS.filter((r) => r.permissions.every((p) => can(ctx, p)));
}

export function visibleColumns(ctx: Pick<ServiceContext, "role">, def: ReportDef) {
  return def.columns.filter((c) => !c.financial || can(ctx, "reports.financial"));
}

/** Sum of each `total` column, computed in integer paisa to avoid float drift. */
export function totalsFor(columns: Column[], rows: Row[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of columns.filter((x) => x.total)) {
    if (c.kind === "money") {
      out[c.key] = fromMinor(rows.reduce((sum, r) => sum + toMinor(String(r[c.key] ?? "0")), BigInt(0)));
    } else {
      out[c.key] = String(rows.reduce((s, r) => s + Number(r[c.key] ?? 0), 0));
    }
  }
  return out;
}
