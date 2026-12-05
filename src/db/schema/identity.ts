import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, ts, updatedAt } from "./_shared";

export const businessType = pgEnum("business_type", ["motorcycle", "car", "mixed", "wholesale"]);
export const pricingMode = pgEnum("pricing_mode", ["retail", "wholesale", "both"]);
export const memberRole = pgEnum("member_role", [
  "owner",
  "admin",
  "manager",
  "inventory_manager",
  "salesperson",
  "cashier",
  "accountant",
  "viewer",
]);
export const memberStatus = pgEnum("member_status", ["active", "disabled"]);
export const authTokenPurpose = pgEnum("auth_token_purpose", ["verify_email", "reset_password"]);

export const tenants = pgTable("tenants", {
  id: id(),
  name: text("name").notNull(),
  businessType: businessType("business_type").notNull().default("mixed"),
  ownerName: text("owner_name"),
  phone: text("phone"),
  country: text("country").notNull().default("PK"),
  city: text("city"),
  address: text("address"),
  currency: text("currency").notNull().default("PKR"),
  locale: text("locale").notNull().default("en"),
  timezone: text("timezone").notNull().default("Asia/Karachi"),
  pricingMode: pricingMode("pricing_mode").notNull().default("retail"),
  businessHours: text("business_hours"),
  allowNegativeStock: boolean("allow_negative_stock").notNull().default(false),
  allowOfflineOversell: boolean("allow_offline_oversell").notNull().default(true),
  defaultTaxBps: integer("default_tax_bps").notNull().default(0),
  receiptHeader: text("receipt_header"),
  receiptFooter: text("receipt_footer"),
  onboardingStep: integer("onboarding_step").notNull().default(0),
  onboardingCompletedAt: ts("onboarding_completed_at"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    fullName: text("full_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    emailVerifiedAt: ts("email_verified_at"),
    isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
    // MFA is prepared for but not yet implemented; see docs/SECURITY_MODEL.md.
    mfaEnabled: boolean("mfa_enabled").notNull().default(false),
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: ts("locked_until"),
    lastLoginAt: ts("last_login_at"),
    pendingInviteToken: text("pending_invite_token"),
    /** Preferred language for emails and the interface: "en" or "ur". */
    locale: text("locale").notNull().default("en"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_lower_uq").on(sql`lower(${t.email})`)],
);

export const userSessions = pgTable(
  "user_sessions",
  {
    /** SHA-256 hex of the opaque session token. The raw token only lives in the cookie. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activeTenantId: uuid("active_tenant_id").references(() => tenants.id, { onDelete: "set null" }),
    persistent: boolean("persistent").notNull().default(false),
    expiresAt: ts("expires_at").notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [index("user_sessions_user_idx").on(t.userId)],
);

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: authTokenPurpose("purpose").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    /** Wrong guesses against a one-time code; the code dies after 5. */
    attempts: integer("attempts").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("auth_tokens_hash_uq").on(t.tokenHash), index("auth_tokens_user_idx").on(t.userId, t.purpose)],
);

export const branches = pgTable(
  "branches",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    code: text("code"),
    address: text("address"),
    phone: text("phone"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("branches_tenant_idx").on(t.tenantId)],
);

export const tenantUsers = pgTable(
  "tenant_users",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull(),
    status: memberStatus("status").notNull().default("active"),
    /** When false, access is limited to branches in member_branches. */
    allBranches: boolean("all_branches").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("tenant_users_uq").on(t.tenantId, t.userId), index("tenant_users_user_idx").on(t.userId)],
);

export const memberBranches = pgTable(
  "member_branches",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tenantUserId: uuid("tenant_user_id")
      .notNull()
      .references(() => tenantUsers.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.tenantUserId, t.branchId] })],
);

export const invitations = pgTable(
  "invitations",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: memberRole("role").notNull(),
    tokenHash: text("token_hash").notNull(),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: ts("expires_at").notNull(),
    acceptedAt: ts("accepted_at"),
    revokedAt: ts("revoked_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("invitations_token_uq").on(t.tokenHash), index("invitations_tenant_idx").on(t.tenantId)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: ts("reset_at").notNull(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    summary: text("summary"),
    data: jsonb("data"),
    ip: text("ip"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_logs_tenant_created_idx").on(t.tenantId, t.createdAt), index("audit_logs_entity_idx").on(t.entityType, t.entityId)],
);

export const mailOutbox = pgTable("mail_outbox", {
  id: id(),
  toAddress: text("to_address").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  sentAt: ts("sent_at"),
  error: text("error"),
  createdAt: createdAt(),
});

export const tenantCounters = pgTable(
  "tenant_counters",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: bigint("value", { mode: "number" }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.key] })],
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    severity: text("severity").notNull().default("info"),
    /** English template; translated for the reader with `params` when shown. */
    title: text("title").notNull(),
    body: text("body"),
    params: jsonb("params").$type<Record<string, string | number>>(),
    link: text("link"),
    readAt: ts("read_at"),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.tenantId, t.userId, t.readAt)],
);

export const paymentMethodKind = pgEnum("payment_method_kind", ["cash", "bank", "wallet", "card", "cheque", "other"]);

export const paymentMethods = pgTable(
  "payment_methods",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: paymentMethodKind("kind").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("payment_methods_tenant_idx").on(t.tenantId)],
);

export const importJobs = pgTable(
  "import_jobs",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    entity: text("entity").notNull(),
    status: text("status").notNull().default("previewed"),
    filename: text("filename"),
    duplicatePolicy: text("duplicate_policy").notNull().default("skip"),
    totalRows: integer("total_rows").notNull().default(0),
    validRows: integer("valid_rows").notNull().default(0),
    errorRows: integer("error_rows").notNull().default(0),
    duplicateRows: integer("duplicate_rows").notNull().default(0),
    rows: jsonb("rows").notNull(),
    result: jsonb("result"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    completedAt: ts("completed_at"),
  },
  (t) => [index("import_jobs_tenant_idx").on(t.tenantId, t.createdAt)],
);
