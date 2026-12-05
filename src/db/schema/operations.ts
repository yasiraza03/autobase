/**
 * Business operations: warehouses, products, stock ledger, customers,
 * suppliers, sales, purchasing, subledgers and expenses. Every table here is
 * tenant-owned and protected by RLS.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { createdAt, id, money, ts, unitCost, updatedAt } from "./_shared";
import { branches, paymentMethods, tenants, users } from "./identity";
import { partBrands, partCategories, parts, vehicleVariants } from "./catalog";

const tenantId = () =>
  uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" });
const userRef = (name: string) => uuid(name).references(() => users.id, { onDelete: "set null" });

/* ------------------------------------------------------------------ */
/* Warehouses & products                                               */
/* ------------------------------------------------------------------ */

export const warehouses = pgTable(
  "warehouses",
  {
    id: id(),
    tenantId: tenantId(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    name: text("name").notNull(),
    code: text("code"),
    isDefault: boolean("is_default").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("warehouses_tenant_idx").on(t.tenantId)],
);

export const productCondition = pgEnum("product_condition", ["new", "used", "refurbished"]);
export const productGrade = pgEnum("product_grade", ["genuine", "oem", "aftermarket_premium", "aftermarket_standard", "local", "unknown"]);

export const suppliers = pgTable(
  "suppliers",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    city: text("city"),
    supplierType: text("supplier_type").notNull().default("distributor"),
    paymentTermsDays: integer("payment_terms_days").notNull().default(0),
    creditLimit: money("credit_limit"),
    verificationStatus: text("verification_status").notNull().default("unverified"),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("suppliers_tenant_name_idx").on(t.tenantId, t.name)],
);

export const products = pgTable(
  "products",
  {
    id: id(),
    tenantId: tenantId(),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    partId: uuid("part_id").references(() => parts.id, { onDelete: "set null" }),
    categoryId: uuid("category_id").references(() => partCategories.id, { onDelete: "set null" }),
    brandId: uuid("brand_id").references(() => partBrands.id, { onDelete: "set null" }),
    manufacturer: text("manufacturer"),
    oemNumber: text("oem_number"),
    aftermarketNumber: text("aftermarket_number"),
    normalizedOem: text("normalized_oem"),
    normalizedAftermarket: text("normalized_aftermarket"),
    barcode: text("barcode"),
    unit: text("unit").notNull().default("pcs"),
    costPrice: money("cost_price").notNull().default("0"),
    retailPrice: money("retail_price").notNull().default("0"),
    wholesalePrice: money("wholesale_price"),
    taxRateBps: integer("tax_rate_bps").notNull().default(0),
    minStock: integer("min_stock").notNull().default(0),
    maxStock: integer("max_stock"),
    defaultSupplierId: uuid("default_supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
    condition: productCondition("condition").notNull().default("new"),
    grade: productGrade("grade").notNull().default("unknown"),
    /** Simple variants: a product may be a variant (size/colour/etc.) of another. */
    variantOfId: uuid("variant_of_id").references((): AnyPgColumn => products.id, { onDelete: "set null" }),
    variantLabel: text("variant_label"),
    description: text("description"),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("products_sku_uq").on(t.tenantId, sql`lower(${t.sku})`),
    uniqueIndex("products_barcode_uq").on(t.tenantId, t.barcode).where(sql`${t.barcode} is not null`),
    index("products_part_idx").on(t.tenantId, t.partId),
    index("products_oem_idx").on(t.tenantId, t.normalizedOem),
    index("products_aftermarket_idx").on(t.tenantId, t.normalizedAftermarket),
  ],
);

export const productPriceHistory = pgTable(
  "product_price_history",
  {
    id: id(),
    tenantId: tenantId(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    field: text("field").notNull(),
    oldValue: money("old_value"),
    newValue: money("new_value"),
    changedBy: userRef("changed_by"),
    createdAt: createdAt(),
  },
  (t) => [index("product_price_history_product_idx").on(t.productId, t.createdAt)],
);

/* ------------------------------------------------------------------ */
/* Stock ledger                                                        */
/* ------------------------------------------------------------------ */

export const movementType = pgEnum("movement_type", [
  "opening_stock",
  "purchase_receipt",
  "sale",
  "customer_return",
  "supplier_return",
  "damage",
  "adjustment",
  "transfer_out",
  "transfer_in",
  "count_correction",
  "sale_void",
]);

/**
 * Materialized per-warehouse balance. Only ever changed inside the inventory
 * service together with an inserted stock_movement row.
 */
export const inventoryBalances = pgTable(
  "inventory_balances",
  {
    tenantId: tenantId(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    qtyOnHand: integer("qty_on_hand").notNull().default(0),
    qtyReserved: integer("qty_reserved").notNull().default(0),
    avgCost: unitCost("avg_cost").notNull().default("0"),
    lastMovementAt: ts("last_movement_at"),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.warehouseId, t.productId] }), index("inventory_balances_product_idx").on(t.tenantId, t.productId)],
);

/** Append-only. UPDATE/DELETE are revoked from the application role. */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: id(),
    tenantId: tenantId(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    movementType: movementType("movement_type").notNull(),
    qty: integer("qty").notNull(),
    unitCost: unitCost("unit_cost").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    referenceType: text("reference_type"),
    referenceId: uuid("reference_id"),
    reversalOfId: uuid("reversal_of_id").references((): AnyPgColumn => stockMovements.id),
    notes: text("notes"),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
  },
  (t) => [
    index("stock_movements_product_idx").on(t.tenantId, t.productId, t.createdAt),
    index("stock_movements_wh_idx").on(t.warehouseId, t.createdAt),
    index("stock_movements_ref_idx").on(t.referenceType, t.referenceId),
  ],
);

export const transferStatus = pgEnum("transfer_status", ["in_transit", "received", "cancelled"]);

export const stockTransfers = pgTable(
  "stock_transfers",
  {
    id: id(),
    tenantId: tenantId(),
    number: text("number").notNull(),
    fromWarehouseId: uuid("from_warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    toWarehouseId: uuid("to_warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    status: transferStatus("status").notNull().default("in_transit"),
    notes: text("notes"),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
    receivedBy: userRef("received_by"),
    receivedAt: ts("received_at"),
  },
  (t) => [uniqueIndex("stock_transfers_number_uq").on(t.tenantId, t.number)],
);

export const stockTransferItems = pgTable(
  "stock_transfer_items",
  {
    id: id(),
    tenantId: tenantId(),
    transferId: uuid("transfer_id")
      .notNull()
      .references(() => stockTransfers.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    qty: integer("qty").notNull(),
    unitCost: unitCost("unit_cost").notNull(),
  },
  (t) => [index("stock_transfer_items_transfer_idx").on(t.transferId)],
);

export const stockCounts = pgTable(
  "stock_counts",
  {
    id: id(),
    tenantId: tenantId(),
    number: text("number").notNull(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    status: text("status").notNull().default("open"),
    notes: text("notes"),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
    postedBy: userRef("posted_by"),
    postedAt: ts("posted_at"),
  },
  (t) => [uniqueIndex("stock_counts_number_uq").on(t.tenantId, t.number)],
);

export const stockCountItems = pgTable(
  "stock_count_items",
  {
    id: id(),
    tenantId: tenantId(),
    countId: uuid("count_id")
      .notNull()
      .references(() => stockCounts.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    expectedQty: integer("expected_qty").notNull(),
    countedQty: integer("counted_qty"),
  },
  (t) => [uniqueIndex("stock_count_items_uq").on(t.countId, t.productId)],
);

/* ------------------------------------------------------------------ */
/* Customers                                                           */
/* ------------------------------------------------------------------ */

export const customerType = pgEnum("customer_type", ["retail", "wholesale", "mechanic", "workshop", "fleet"]);

export const customers = pgTable(
  "customers",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    city: text("city"),
    customerType: customerType("customer_type").notNull().default("retail"),
    /** NULL = no limit enforced; 0 = credit not allowed. */
    creditLimit: money("credit_limit"),
    paymentTermsDays: integer("payment_terms_days").notNull().default(0),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("customers_tenant_name_idx").on(t.tenantId, t.name), index("customers_tenant_phone_idx").on(t.tenantId, t.phone)],
);

export const customerVehicles = pgTable(
  "customer_vehicles",
  {
    id: id(),
    tenantId: tenantId(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").references(() => vehicleVariants.id, { onDelete: "set null" }),
    description: text("description").notNull(),
    registrationNo: text("registration_no"),
    year: integer("year"),
    createdAt: createdAt(),
  },
  (t) => [index("customer_vehicles_customer_idx").on(t.customerId)],
);

/* ------------------------------------------------------------------ */
/* Sales                                                               */
/* ------------------------------------------------------------------ */

export const saleStatus = pgEnum("sale_status", ["completed", "voided"]);
export const priceTier = pgEnum("price_tier", ["retail", "wholesale"]);
export const saleOrigin = pgEnum("sale_origin", ["online", "offline"]);

export const sales = pgTable(
  "sales",
  {
    id: id(),
    tenantId: tenantId(),
    number: text("number").notNull(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    customerId: uuid("customer_id").references(() => customers.id),
    status: saleStatus("status").notNull().default("completed"),
    priceTier: priceTier("price_tier").notNull().default("retail"),
    subtotal: money("subtotal").notNull(),
    discountTotal: money("discount_total").notNull(),
    taxTotal: money("tax_total").notNull(),
    total: money("total").notNull(),
    paidTotal: money("paid_total").notNull(),
    costTotal: money("cost_total").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    origin: saleOrigin("origin").notNull().default("online"),
    clientCreatedAt: ts("client_created_at"),
    stockConflict: boolean("stock_conflict").notNull().default(false),
    notes: text("notes"),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
    voidedAt: ts("voided_at"),
    voidedBy: userRef("voided_by"),
    voidReason: text("void_reason"),
  },
  (t) => [
    uniqueIndex("sales_number_uq").on(t.tenantId, t.number),
    uniqueIndex("sales_idempotency_uq").on(t.tenantId, t.idempotencyKey),
    index("sales_tenant_created_idx").on(t.tenantId, t.createdAt),
    index("sales_customer_idx").on(t.tenantId, t.customerId),
  ],
);

export const saleItems = pgTable(
  "sale_items",
  {
    id: id(),
    tenantId: tenantId(),
    saleId: uuid("sale_id")
      .notNull()
      .references(() => sales.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    sku: text("sku").notNull(),
    description: text("description").notNull(),
    qty: integer("qty").notNull(),
    unitPrice: money("unit_price").notNull(),
    discount: money("discount").notNull(),
    taxRateBps: integer("tax_rate_bps").notNull(),
    tax: money("tax").notNull(),
    lineTotal: money("line_total").notNull(),
    unitCost: unitCost("unit_cost").notNull(),
    returnedQty: integer("returned_qty").notNull().default(0),
  },
  (t) => [index("sale_items_sale_idx").on(t.saleId), index("sale_items_product_idx").on(t.tenantId, t.productId)],
);

export const salePayments = pgTable(
  "sale_payments",
  {
    id: id(),
    tenantId: tenantId(),
    saleId: uuid("sale_id")
      .notNull()
      .references(() => sales.id, { onDelete: "cascade" }),
    methodId: uuid("method_id")
      .notNull()
      .references(() => paymentMethods.id),
    amount: money("amount").notNull(),
    reference: text("reference"),
    createdAt: createdAt(),
  },
  (t) => [index("sale_payments_sale_idx").on(t.saleId)],
);

export const saleReturns = pgTable(
  "sale_returns",
  {
    id: id(),
    tenantId: tenantId(),
    number: text("number").notNull(),
    saleId: uuid("sale_id")
      .notNull()
      .references(() => sales.id),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    reason: text("reason").notNull(),
    total: money("total").notNull(),
    costTotal: money("cost_total").notNull(),
    refundAmount: money("refund_amount").notNull(),
    refundMethodId: uuid("refund_method_id").references(() => paymentMethods.id),
    creditedAmount: money("credited_amount").notNull(),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("sale_returns_number_uq").on(t.tenantId, t.number), index("sale_returns_sale_idx").on(t.saleId)],
);

export const saleReturnItems = pgTable(
  "sale_return_items",
  {
    id: id(),
    tenantId: tenantId(),
    returnId: uuid("return_id")
      .notNull()
      .references(() => saleReturns.id, { onDelete: "cascade" }),
    saleItemId: uuid("sale_item_id")
      .notNull()
      .references(() => saleItems.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    qty: integer("qty").notNull(),
    unitPrice: money("unit_price").notNull(),
    unitCost: unitCost("unit_cost").notNull(),
    lineTotal: money("line_total").notNull(),
    restock: boolean("restock").notNull().default(true),
  },
  (t) => [index("sale_return_items_return_idx").on(t.returnId)],
);

export const customerPayments = pgTable(
  "customer_payments",
  {
    id: id(),
    tenantId: tenantId(),
    number: text("number").notNull(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    methodId: uuid("method_id")
      .notNull()
      .references(() => paymentMethods.id),
    amount: money("amount").notNull(),
    reference: text("reference"),
    notes: text("notes"),
    receivedAt: ts("received_at").notNull().defaultNow(),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("customer_payments_number_uq").on(t.tenantId, t.number), index("customer_payments_customer_idx").on(t.customerId)],
);

/* ------------------------------------------------------------------ */
/* Purchasing                                                          */
/* ------------------------------------------------------------------ */

export const poStatus = pgEnum("po_status", ["draft", "ordered", "partially_received", "received", "cancelled"]);

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: id(),
    tenantId: tenantId(),
    number: text("number").notNull(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    status: poStatus("status").notNull().default("draft"),
    expectedAt: date("expected_at"),
    notes: text("notes"),
    orderedTotal: money("ordered_total").notNull().default("0"),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
    orderedAt: ts("ordered_at"),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("purchase_orders_number_uq").on(t.tenantId, t.number),
    index("purchase_orders_supplier_idx").on(t.tenantId, t.supplierId),
    index("purchase_orders_status_idx").on(t.tenantId, t.status),
  ],
);

export const purchaseOrderItems = pgTable(
  "purchase_order_items",
  {
    id: id(),
    tenantId: tenantId(),
    purchaseOrderId: uuid("purchase_order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    qtyOrdered: integer("qty_ordered").notNull(),
    qtyReceived: integer("qty_received").notNull().default(0),
    unitCost: money("unit_cost").notNull(),
  },
  (t) => [index("purchase_order_items_po_idx").on(t.purchaseOrderId)],
);

/** A goods receipt also records the supplier invoice reference and the payable amount. */
export const goodsReceipts = pgTable(
  "goods_receipts",
  {
    id: id(),
    tenantId: tenantId(),
    number: text("number").notNull(),
    purchaseOrderId: uuid("purchase_order_id")
      .notNull()
      .references(() => purchaseOrders.id),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    supplierInvoiceNo: text("supplier_invoice_no"),
    goodsTotal: money("goods_total").notNull(),
    freight: money("freight").notNull().default("0"),
    discount: money("discount").notNull().default("0"),
    payableTotal: money("payable_total").notNull(),
    notes: text("notes"),
    receivedAt: ts("received_at").notNull().defaultNow(),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("goods_receipts_number_uq").on(t.tenantId, t.number), index("goods_receipts_po_idx").on(t.purchaseOrderId)],
);

export const goodsReceiptItems = pgTable(
  "goods_receipt_items",
  {
    id: id(),
    tenantId: tenantId(),
    goodsReceiptId: uuid("goods_receipt_id")
      .notNull()
      .references(() => goodsReceipts.id, { onDelete: "cascade" }),
    purchaseOrderItemId: uuid("purchase_order_item_id")
      .notNull()
      .references(() => purchaseOrderItems.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    qty: integer("qty").notNull(),
    unitCost: money("unit_cost").notNull(),
    landedUnitCost: unitCost("landed_unit_cost").notNull(),
  },
  (t) => [index("goods_receipt_items_receipt_idx").on(t.goodsReceiptId), index("goods_receipt_items_product_idx").on(t.tenantId, t.productId)],
);

export const supplierPayments = pgTable(
  "supplier_payments",
  {
    id: id(),
    tenantId: tenantId(),
    number: text("number").notNull(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    methodId: uuid("method_id")
      .notNull()
      .references(() => paymentMethods.id),
    amount: money("amount").notNull(),
    reference: text("reference"),
    notes: text("notes"),
    paidAt: ts("paid_at").notNull().defaultNow(),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("supplier_payments_number_uq").on(t.tenantId, t.number), index("supplier_payments_supplier_idx").on(t.supplierId)],
);

export const purchaseReturns = pgTable(
  "purchase_returns",
  {
    id: id(),
    tenantId: tenantId(),
    number: text("number").notNull(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    reason: text("reason").notNull(),
    total: money("total").notNull(),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("purchase_returns_number_uq").on(t.tenantId, t.number)],
);

export const purchaseReturnItems = pgTable(
  "purchase_return_items",
  {
    id: id(),
    tenantId: tenantId(),
    purchaseReturnId: uuid("purchase_return_id")
      .notNull()
      .references(() => purchaseReturns.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    qty: integer("qty").notNull(),
    unitCost: money("unit_cost").notNull(),
  },
  (t) => [index("purchase_return_items_return_idx").on(t.purchaseReturnId)],
);

/* ------------------------------------------------------------------ */
/* Operational subledgers (not a general ledger)                       */
/* ------------------------------------------------------------------ */

export const customerEntryType = pgEnum("customer_entry_type", ["opening_balance", "sale", "payment", "sale_return", "refund", "sale_void", "adjustment"]);
export const supplierEntryType = pgEnum("supplier_entry_type", ["opening_balance", "purchase", "payment", "purchase_return", "adjustment"]);

/** Receivable: balance = SUM(debit) - SUM(credit). Append-only. */
export const customerLedgerEntries = pgTable(
  "customer_ledger_entries",
  {
    id: id(),
    tenantId: tenantId(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    entryType: customerEntryType("entry_type").notNull(),
    debit: money("debit").notNull().default("0"),
    credit: money("credit").notNull().default("0"),
    referenceType: text("reference_type"),
    referenceId: uuid("reference_id"),
    memo: text("memo"),
    occurredAt: ts("occurred_at").notNull().defaultNow(),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
  },
  (t) => [index("customer_ledger_customer_idx").on(t.tenantId, t.customerId, t.occurredAt)],
);

/** Payable: balance = SUM(credit) - SUM(debit). Append-only. */
export const supplierLedgerEntries = pgTable(
  "supplier_ledger_entries",
  {
    id: id(),
    tenantId: tenantId(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    entryType: supplierEntryType("entry_type").notNull(),
    debit: money("debit").notNull().default("0"),
    credit: money("credit").notNull().default("0"),
    referenceType: text("reference_type"),
    referenceId: uuid("reference_id"),
    memo: text("memo"),
    occurredAt: ts("occurred_at").notNull().defaultNow(),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
  },
  (t) => [index("supplier_ledger_supplier_idx").on(t.tenantId, t.supplierId, t.occurredAt)],
);

export const expenses = pgTable(
  "expenses",
  {
    id: id(),
    tenantId: tenantId(),
    branchId: uuid("branch_id").references(() => branches.id),
    category: text("category").notNull(),
    amount: money("amount").notNull(),
    methodId: uuid("method_id").references(() => paymentMethods.id),
    spentOn: date("spent_on").notNull(),
    notes: text("notes"),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
  },
  (t) => [index("expenses_tenant_date_idx").on(t.tenantId, t.spentOn)],
);
