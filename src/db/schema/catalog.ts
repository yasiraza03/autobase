/**
 * Vehicle catalog and parts intelligence.
 *
 * Catalog rows with tenant_id = NULL are the shared platform catalog (readable
 * by every tenant, writable only by platform admins). Rows with a tenant_id are
 * private to that business. RLS enforces this (see drizzle/0001_security.sql).
 */
import { sql } from "drizzle-orm";
import { boolean, index, integer, pgEnum, pgTable, text, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createdAt, id, ts, updatedAt } from "./_shared";
import { tenants, users } from "./identity";

export const aliasLang = pgEnum("alias_lang", ["en", "ur", "roman_ur"]);
export const identifierKind = pgEnum("identifier_kind", ["oem", "aftermarket", "supersession"]);
export const fitmentType = pgEnum("fitment_type", ["direct", "conditional", "requires_modification", "similar_unverified"]);
export const fitmentStatus = pgEnum("fitment_status", ["unverified", "reviewed", "verified", "disputed", "rejected"]);
export const fitmentSource = pgEnum("fitment_source", ["manual", "import", "demo_seed", "supplier", "oem_catalog"]);
export const evidenceKind = pgEnum("evidence_kind", [
  "oem_catalog",
  "supplier_document",
  "physical_verification",
  "mechanic_confirmation",
  "customer_feedback",
  "other",
]);
export const fitmentAction = pgEnum("fitment_action", [
  "created",
  "edited",
  "evidence_added",
  "reviewed",
  "verified",
  "disputed",
  "rejected",
  "reopened",
  "dispute_resolved",
]);
export const disputeStatus = pgEnum("dispute_status", ["open", "upheld", "dismissed"]);
export const equivalenceKind = pgEnum("equivalence_kind", ["same_part_number", "verified_equivalent", "conditional", "unverified_alternative"]);

/** Treat NULL (global) tenant as one scope for uniqueness. */
const scope = (col: AnyPgColumn) => sql`coalesce(${col}, '00000000-0000-0000-0000-000000000000'::uuid)`;

const tenantRef = () => uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" });

export const vehicleCategories = pgTable("vehicle_categories", {
  id: id(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
});

export const vehicleManufacturers = pgTable(
  "vehicle_manufacturers",
  {
    id: id(),
    tenantId: tenantRef(),
    name: text("name").notNull(),
    country: text("country"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("vehicle_manufacturers_name_uq").on(scope(t.tenantId), sql`lower(${t.name})`)],
);

export const vehicleModels = pgTable(
  "vehicle_models",
  {
    id: id(),
    tenantId: tenantRef(),
    manufacturerId: uuid("manufacturer_id")
      .notNull()
      .references(() => vehicleManufacturers.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => vehicleCategories.id),
    name: text("name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("vehicle_models_name_uq").on(scope(t.tenantId), t.manufacturerId, sql`lower(${t.name})`),
    index("vehicle_models_manufacturer_idx").on(t.manufacturerId),
  ],
);

export const vehicleGenerations = pgTable(
  "vehicle_generations",
  {
    id: id(),
    tenantId: tenantRef(),
    modelId: uuid("model_id")
      .notNull()
      .references(() => vehicleModels.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    yearFrom: integer("year_from"),
    yearTo: integer("year_to"),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("vehicle_generations_model_idx").on(t.modelId)],
);

/** Variants carry engine details (vehicle_engine_specs folded in; see docs/DATABASE_DESIGN.md). */
export const vehicleVariants = pgTable(
  "vehicle_variants",
  {
    id: id(),
    tenantId: tenantRef(),
    generationId: uuid("generation_id")
      .notNull()
      .references(() => vehicleGenerations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    engineCode: text("engine_code"),
    engineCc: integer("engine_cc"),
    fuel: text("fuel"),
    transmission: text("transmission"),
    yearFrom: integer("year_from"),
    yearTo: integer("year_to"),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("vehicle_variants_generation_idx").on(t.generationId)],
);

export const vehicleAliases = pgTable(
  "vehicle_aliases",
  {
    id: id(),
    tenantId: tenantRef(),
    modelId: uuid("model_id")
      .notNull()
      .references(() => vehicleModels.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
    lang: aliasLang("lang").notNull().default("en"),
  },
  (t) => [index("vehicle_aliases_model_idx").on(t.modelId)],
);

export const partCategories = pgTable(
  "part_categories",
  {
    id: id(),
    tenantId: tenantRef(),
    parentId: uuid("parent_id").references((): AnyPgColumn => partCategories.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("part_categories_name_uq").on(scope(t.tenantId), scope(t.parentId), sql`lower(${t.name})`)],
);

/** Canonical part identities (what the part *is*), separate from sellable products. */
export const parts = pgTable(
  "parts",
  {
    id: id(),
    tenantId: tenantRef(),
    categoryId: uuid("category_id").references(() => partCategories.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    description: text("description"),
    isSafetyCritical: boolean("is_safety_critical").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    mergedIntoId: uuid("merged_into_id").references((): AnyPgColumn => parts.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("parts_category_idx").on(t.categoryId), index("parts_tenant_idx").on(t.tenantId)],
);

export const partAliases = pgTable(
  "part_aliases",
  {
    id: id(),
    tenantId: tenantRef(),
    partId: uuid("part_id")
      .notNull()
      .references(() => parts.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
    lang: aliasLang("lang").notNull().default("en"),
  },
  (t) => [index("part_aliases_part_idx").on(t.partId)],
);

export const partBrands = pgTable(
  "part_brands",
  {
    id: id(),
    tenantId: tenantRef(),
    name: text("name").notNull(),
    isOem: boolean("is_oem").notNull().default(false),
    country: text("country"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("part_brands_name_uq").on(scope(t.tenantId), sql`lower(${t.name})`)],
);

export const partIdentifiers = pgTable(
  "part_identifiers",
  {
    id: id(),
    tenantId: tenantRef(),
    partId: uuid("part_id")
      .notNull()
      .references(() => parts.id, { onDelete: "cascade" }),
    brandId: uuid("brand_id").references(() => partBrands.id, { onDelete: "set null" }),
    kind: identifierKind("kind").notNull(),
    number: text("number").notNull(),
    normalizedNumber: text("normalized_number").notNull(),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("part_identifiers_number_idx").on(t.normalizedNumber), index("part_identifiers_part_idx").on(t.partId)],
);

export const partEquivalences = pgTable(
  "part_equivalences",
  {
    id: id(),
    tenantId: tenantRef(),
    identifierAId: uuid("identifier_a_id")
      .notNull()
      .references(() => partIdentifiers.id, { onDelete: "cascade" }),
    identifierBId: uuid("identifier_b_id")
      .notNull()
      .references(() => partIdentifiers.id, { onDelete: "cascade" }),
    kind: equivalenceKind("kind").notNull(),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("part_equivalences_a_idx").on(t.identifierAId), index("part_equivalences_b_idx").on(t.identifierBId)],
);

export const partFitments = pgTable(
  "part_fitments",
  {
    id: id(),
    tenantId: tenantRef(),
    partId: uuid("part_id")
      .notNull()
      .references(() => parts.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => vehicleVariants.id, { onDelete: "cascade" }),
    yearFrom: integer("year_from"),
    yearTo: integer("year_to"),
    engineCode: text("engine_code"),
    identifierId: uuid("identifier_id").references(() => partIdentifiers.id, { onDelete: "set null" }),
    brandId: uuid("brand_id").references(() => partBrands.id, { onDelete: "set null" }),
    fitmentType: fitmentType("fitment_type").notNull(),
    status: fitmentStatus("status").notNull().default("unverified"),
    source: fitmentSource("source").notNull().default("manual"),
    conditions: text("conditions"),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: ts("reviewed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("part_fitments_variant_idx").on(t.variantId, t.status),
    index("part_fitments_part_idx").on(t.partId),
    index("part_fitments_status_idx").on(t.tenantId, t.status),
  ],
);

export const fitmentEvidence = pgTable(
  "fitment_evidence",
  {
    id: id(),
    tenantId: tenantRef(),
    fitmentId: uuid("fitment_id")
      .notNull()
      .references(() => partFitments.id, { onDelete: "cascade" }),
    kind: evidenceKind("kind").notNull(),
    description: text("description").notNull(),
    reference: text("reference"),
    submittedBy: uuid("submitted_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("fitment_evidence_fitment_idx").on(t.fitmentId)],
);

/** Append-only verification history for every fitment. */
export const fitmentReviews = pgTable(
  "fitment_reviews",
  {
    id: id(),
    tenantId: tenantRef(),
    fitmentId: uuid("fitment_id")
      .notNull()
      .references(() => partFitments.id, { onDelete: "cascade" }),
    action: fitmentAction("action").notNull(),
    fromStatus: fitmentStatus("from_status"),
    toStatus: fitmentStatus("to_status"),
    note: text("note"),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("fitment_reviews_fitment_idx").on(t.fitmentId, t.createdAt)],
);

export const fitmentDisputes = pgTable(
  "fitment_disputes",
  {
    id: id(),
    tenantId: tenantRef(),
    fitmentId: uuid("fitment_id")
      .notNull()
      .references(() => partFitments.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    details: text("details"),
    status: disputeStatus("status").notNull().default("open"),
    raisedBy: uuid("raised_by").references(() => users.id, { onDelete: "set null" }),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
    resolutionNote: text("resolution_note"),
    createdAt: createdAt(),
    resolvedAt: ts("resolved_at"),
  },
  (t) => [index("fitment_disputes_fitment_idx").on(t.fitmentId)],
);
