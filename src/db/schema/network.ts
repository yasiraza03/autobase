/**
 * Automotive Parts Network — reserved boundary for future releases.
 *
 * These tables define the extension points for supplier catalogs, stock feeds
 * and cross-business sourcing. No UI or service writes to them yet; they exist
 * so the identity model (tenants, products, suppliers) does not need to change
 * when the network ships. See docs/SYSTEM_ARCHITECTURE.md §Network.
 */
import { boolean, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, money, ts } from "./_shared";
import { tenants } from "./identity";
import { parts } from "./catalog";
import { products } from "./operations";

export const networkMemberships = pgTable(
  "network_memberships",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // buyer | supplier
    status: text("status").notNull().default("pending"),
    visibility: text("visibility").notNull().default("private"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("network_memberships_tenant_role_uq").on(t.tenantId, t.role)],
);

export const supplierCatalogs = pgTable("supplier_catalogs", {
  id: id(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  isPublished: boolean("is_published").notNull().default(false),
  createdAt: createdAt(),
});

export const publishedProducts = pgTable(
  "published_products",
  {
    id: id(),
    catalogId: uuid("catalog_id")
      .notNull()
      .references(() => supplierCatalogs.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    wholesalePrice: money("wholesale_price"),
    minOrderQty: integer("min_order_qty").notNull().default(1),
    createdAt: createdAt(),
  },
  (t) => [index("published_products_catalog_idx").on(t.catalogId)],
);

export const supplierStockFeeds = pgTable("supplier_stock_feeds", {
  id: id(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  catalogId: uuid("catalog_id").references(() => supplierCatalogs.id, { onDelete: "cascade" }),
  format: text("format").notNull().default("csv"),
  lastSyncedAt: ts("last_synced_at"),
  config: jsonb("config"),
  createdAt: createdAt(),
});

export const sourcingRequests = pgTable("sourcing_requests", {
  id: id(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  partId: uuid("part_id").references(() => parts.id, { onDelete: "set null" }),
  description: text("description").notNull(),
  qty: integer("qty").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: createdAt(),
});

export const sourcingResponses = pgTable("sourcing_responses", {
  id: id(),
  requestId: uuid("request_id")
    .notNull()
    .references(() => sourcingRequests.id, { onDelete: "cascade" }),
  responderTenantId: uuid("responder_tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  unitPrice: money("unit_price"),
  availableQty: integer("available_qty"),
  message: text("message"),
  createdAt: createdAt(),
});
