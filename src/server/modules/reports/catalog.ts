import "server-only";
import type { Executor } from "@/db/client";
import { msg } from "@/i18n/msg";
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
/** `values`: fixed English values the query itself produces (e.g. "No brand"); they are translated where shown. */
export type Column = { key: string; label: string; kind?: ColumnKind; total?: boolean; financial?: boolean; href?: (r: Row) => string | null; hint?: string; values?: readonly string[] };
export type ReportOptions = { dimension?: string; days?: number };
export type ReportDef = {
  key: string;
  label: string;
  group: "Sales" | "Stock" | "Customers & suppliers" | "Money";
  description: string;
  permissions: Permission[];
  ranged: boolean;
  columns: Column[];
  options?: { name: "dimension" | "days"; label: string; choices: [string, string][]; default: string };
  load: (tx: Executor, ctx: ServiceContext, r: Range, o: ReportOptions) => Promise<Row[]>;
};

const PROFIT_LABEL_VALUES = [msg("Uncategorised"), msg("No brand")] as const;
const AGE_BUCKETS = [msg("0–30 days"), msg("31–90 days"), msg("91–180 days"), msg("180+ days")] as const;

const product = (r: Row) => (r.product_id ? `/products/${r.product_id}` : null);

export const REPORTS: ReportDef[] = [
  {
    key: "profit",
    label: msg("Profit"),
    group: msg("Sales"),
    description: msg("What you earned on sales after the cost of the items. Returns are taken off and tax is not counted."),
    permissions: ["reports.financial"],
    ranged: true,
    options: { name: "dimension", label: msg("Show by"), default: "category", choices: [["category", msg("Category")], ["product", msg("Item")], ["brand", msg("Brand")], ["branch", msg("Branch")]] },
    columns: [
      { key: "label", label: msg("Name"), values: PROFIT_LABEL_VALUES },
      { key: "qty", label: msg("Qty sold"), kind: "int", total: true },
      { key: "revenue", label: msg("Sales (without tax)"), kind: "money", total: true },
      { key: "cogs", label: msg("Cost of items"), kind: "money", total: true },
      { key: "gross_profit", label: msg("Profit"), kind: "money", total: true },
      { key: "margin_pct", label: msg("Profit %"), kind: "pct" },
    ],
    load: (tx, ctx, r, o) => profitByDimension(tx, ctx, r, (["product", "category", "brand", "branch"].includes(o.dimension ?? "") ? o.dimension : "category") as "product"),
  },
  {
    key: "returns",
    label: msg("Returns"),
    group: msg("Sales"),
    description: msg("Items customers brought back, how much cash you gave back, and how much went into their account."),
    permissions: ["reports.view"],
    ranged: true,
    columns: [
      { key: "number", label: msg("Return no.") },
      { key: "sale_number", label: msg("Bill"), href: (r) => `/sales/${r.sale_id}` },
      { key: "reason", label: msg("Reason") },
      { key: "total", label: msg("Value"), kind: "money", total: true },
      { key: "refund_amount", label: msg("Cash given back"), kind: "money", total: true },
      { key: "credited_amount", label: msg("Put in their account"), kind: "money", total: true },
      { key: "created_at", label: msg("Date"), kind: "datetime" },
    ],
    load: (tx, ctx, r) => returnsReport(tx, ctx, r),
  },
  {
    key: "dead-stock",
    label: msg("Items that aren't selling"),
    group: msg("Stock"),
    description: msg("Items in stock that haven't sold or been restocked for a while. Your money is stuck in them."),
    permissions: ["reports.view"],
    ranged: false,
    options: { name: "days", label: msg("No sale or new stock for"), default: "90", choices: [["30", msg("30 days")], ["90", msg("90 days")], ["180", msg("180 days")], ["365", msg("1 year")]] },
    columns: [
      { key: "name", label: msg("Item"), href: product },
      { key: "sku", label: msg("Item code") },
      { key: "on_hand", label: msg("In stock"), kind: "int", total: true },
      { key: "value", label: msg("Value at cost"), kind: "money", total: true, financial: true },
      { key: "last_sale_at", label: msg("Last sold"), kind: "date" },
      { key: "last_receipt_at", label: msg("Last stock received"), kind: "date" },
    ],
    load: (tx, ctx, _r, o) => deadStock(tx, ctx, o.days && [30, 90, 180, 365].includes(o.days) ? o.days : 90),
  },
  {
    key: "replenishment",
    label: msg("What to reorder"),
    group: msg("Stock"),
    description: msg("Items at or below their minimum stock, with how many to order and how many sold in 30 days."),
    permissions: ["reports.view"],
    ranged: false,
    columns: [
      { key: "name", label: msg("Item"), href: product },
      { key: "sku", label: msg("Item code") },
      { key: "on_hand", label: msg("In stock"), kind: "int" },
      { key: "min_stock", label: msg("Minimum"), kind: "int" },
      { key: "sold_30d", label: msg("Sold in 30 days"), kind: "int" },
      { key: "suggested", label: msg("Order this many"), kind: "int", total: true },
      { key: "supplier", label: msg("Usual supplier"), href: (r) => (r.supplier_id ? `/suppliers/${r.supplier_id}` : null) },
      { key: "cost_price", label: msg("Cost each"), kind: "money", financial: true },
    ],
    load: (tx, ctx) => replenishment(tx, ctx),
  },
  {
    key: "out-of-stock",
    label: msg("Items that ran out"),
    group: msg("Stock"),
    description: msg("How often each item ran out in this period. If it runs out a lot, raise its minimum stock."),
    permissions: ["reports.view"],
    ranged: true,
    columns: [
      { key: "name", label: msg("Item"), href: product },
      { key: "sku", label: msg("Item code") },
      { key: "stockouts", label: msg("Times it ran out"), kind: "int", total: true },
    ],
    load: (tx, ctx, r) => frequentlyOutOfStock(tx, ctx, r),
  },
  {
    key: "valuation",
    label: msg("Stock value"),
    group: msg("Stock"),
    description: msg("What your stock is worth in each store or godown, at cost and at selling price."),
    permissions: ["reports.financial"],
    ranged: false,
    columns: [
      { key: "warehouse", label: msg("Store / godown") },
      { key: "products", label: msg("Items in stock"), kind: "int", total: true },
      { key: "units", label: msg("Pieces"), kind: "int", total: true },
      { key: "value", label: msg("Value at cost"), kind: "money", total: true },
      { key: "retail_value", label: msg("Value at selling price"), kind: "money", total: true },
    ],
    load: (tx, ctx) => inventoryValuation(tx, ctx),
  },
  {
    key: "ageing",
    label: msg("How old your stock is"),
    group: msg("Stock"),
    description: msg("Stock value grouped by how long ago each item last came in. Old stock holds up your money."),
    permissions: ["reports.financial"],
    ranged: false,
    columns: [
      { key: "bucket", label: msg("Last came in"), values: AGE_BUCKETS },
      { key: "products", label: msg("Items"), kind: "int", total: true },
      { key: "units", label: msg("Pieces"), kind: "int", total: true },
      { key: "value", label: msg("Value at cost"), kind: "money", total: true },
    ],
    load: (tx, ctx) => stockAgeing(tx, ctx),
  },
  {
    key: "receivables",
    label: msg("Who owes you and for how long"),
    group: msg("Customers & suppliers"),
    description: msg("Udhaar each customer owes, split by how long it has been unpaid. Payments clear the oldest udhaar first."),
    permissions: ["reports.view", "customers.view"],
    ranged: false,
    columns: [
      { key: "name", label: msg("Customer"), href: (r) => `/customers/${r.party_id}` },
      { key: "phone", label: msg("Phone") },
      { key: "current", label: msg("0–30 days"), kind: "money", total: true },
      { key: "d31_60", label: msg("31–60 days"), kind: "money", total: true },
      { key: "d61_90", label: msg("61–90 days"), kind: "money", total: true },
      { key: "d90_plus", label: msg("Over 90 days"), kind: "money", total: true },
      { key: "balance", label: msg("Total owed"), kind: "money", total: true },
      { key: "oldest_open_at", label: msg("Unpaid since"), kind: "date" },
    ],
    load: (tx, ctx) => receivablesAgeing(tx, ctx.tenantId) as Promise<Row[]>,
  },
  {
    key: "payables",
    label: msg("What you owe suppliers"),
    group: msg("Customers & suppliers"),
    description: msg("Money you owe each supplier, split by how long each delivery has been unpaid."),
    permissions: ["reports.financial", "suppliers.view"],
    ranged: false,
    columns: [
      { key: "name", label: msg("Supplier"), href: (r) => `/suppliers/${r.party_id}` },
      { key: "phone", label: msg("Phone") },
      { key: "current", label: msg("0–30 days"), kind: "money", total: true },
      { key: "d31_60", label: msg("31–60 days"), kind: "money", total: true },
      { key: "d61_90", label: msg("61–90 days"), kind: "money", total: true },
      { key: "d90_plus", label: msg("Over 90 days"), kind: "money", total: true },
      { key: "balance", label: msg("Total owed"), kind: "money", total: true },
      { key: "oldest_open_at", label: msg("Unpaid since"), kind: "date" },
    ],
    load: (tx, ctx) => payablesAgeing(tx, ctx.tenantId) as Promise<Row[]>,
  },
  {
    key: "suppliers",
    label: msg("Buying from suppliers"),
    group: msg("Customers & suppliers"),
    description: msg("What you bought, returned and paid to each supplier in this period, and the balance now."),
    permissions: ["reports.financial", "suppliers.view"],
    ranged: true,
    columns: [
      { key: "name", label: msg("Supplier"), href: (r) => `/suppliers/${r.supplier_id}` },
      { key: "receipts", label: msg("Deliveries"), kind: "int", total: true },
      { key: "purchased", label: msg("Bought"), kind: "money", total: true },
      { key: "returned", label: msg("Returned"), kind: "money", total: true },
      { key: "paid", label: msg("Paid"), kind: "money", total: true },
      { key: "balance", label: msg("Owed now"), kind: "money", total: true },
    ],
    load: async (tx, ctx, r) => (await supplierPurchases(tx, ctx, r)).filter((x) => x.receipts > 0 || Number(x.returned) || Number(x.paid) || Number(x.balance)),
  },
  {
    key: "price-increases",
    label: msg("Price increases"),
    group: msg("Customers & suppliers"),
    description: msg("Items that cost you more than last time from a supplier. Check your selling prices."),
    permissions: ["reports.financial"],
    ranged: false,
    columns: [
      { key: "name", label: msg("Item"), href: product },
      { key: "supplier", label: msg("Supplier") },
      { key: "previous_cost", label: msg("Old cost"), kind: "money" },
      { key: "latest_cost", label: msg("New cost"), kind: "money" },
      { key: "change_pct", label: msg("Up by"), kind: "pct" },
      { key: "latest_at", label: msg("Received on"), kind: "date" },
    ],
    load: (tx, ctx) => supplierPriceIncreases(tx, ctx),
  },
  {
    key: "payments",
    label: msg("Payments received"),
    group: msg("Money"),
    description: msg("Money you took in, and paid out, for each way to pay in this period."),
    permissions: ["reports.financial"],
    ranged: true,
    columns: [
      { key: "method", label: msg("Way to pay") },
      { key: "at_sale", label: msg("Paid at sale"), kind: "money", total: true },
      { key: "collections", label: msg("Udhaar collected"), kind: "money", total: true },
      { key: "refunds", label: msg("Refunds"), kind: "money", total: true },
      { key: "supplier_payments", label: msg("Paid to suppliers"), kind: "money", total: true },
    ],
    load: (tx, ctx, r) => paymentsByMethod(tx, ctx, r),
  },
  {
    key: "expenses",
    label: msg("Expenses"),
    group: msg("Money"),
    description: msg("Shop costs in this period, like rent and salaries, by type."),
    permissions: ["reports.financial"],
    ranged: true,
    columns: [
      { key: "category", label: msg("What for") },
      { key: "count", label: msg("Times"), kind: "int", total: true },
      { key: "total", label: msg("Total"), kind: "money", total: true },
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

/** A cell's display value: fixed query-produced labels are translated, everything else is data. */
export function cellText(t: (s: string) => string, c: Column, v: unknown): unknown {
  return typeof v === "string" && c.values?.includes(v) ? t(v) : v;
}
