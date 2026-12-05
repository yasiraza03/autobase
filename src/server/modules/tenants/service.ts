import "server-only";
import { inviteEmail } from "@/server/emails";
import { translate } from "@/i18n/translate";
import { msg } from "@/i18n/msg";
import type { Locale } from "@/i18n/config";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Executor, type Tx } from "@/db/client";
import { withSystem } from "@/db/tenant";
import { branches, invitations, paymentMethods, tenantUsers, tenants, users, warehouses } from "@/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, zodFieldErrors } from "@/lib/errors";
import { audit } from "@/server/audit";
import { generateToken, sha256Hex } from "@/server/auth/crypto";
import { appUrl, sendMail } from "@/server/mail";
import { assignableRoles, ROLE_LABELS, ROLES, type Role } from "@/server/permissions";
import { assertCan, type ServiceContext } from "@/server/authz";

export const ONBOARDING_STEPS = ["business", "details", "configuration", "payments", "team", "checklist"] as const;

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new ValidationError(undefined, zodFieldErrors(r.error.issues));
  return r.data;
}

export const createBusinessSchema = z.object({
  name: z.string().trim().min(2, msg("Enter your business name.")).max(120),
  businessType: z.enum(["motorcycle", "car", "mixed", "wholesale"], { error: msg("Choose a business type.") }),
});

/**
 * Create a tenant with its owner membership, a main branch and warehouse, and
 * default payment methods. Runs as a system transaction (no tenant yet).
 */
export async function createBusiness(userId: string, input: unknown) {
  const data = parse(createBusinessSchema, input);
  return withSystem(async (tx) => {
    const [tenant] = await tx.insert(tenants).values({ name: data.name, businessType: data.businessType, onboardingStep: 1 }).returning();
    await tx.insert(tenantUsers).values({ tenantId: tenant.id, userId, role: "owner" });
    const [branch] = await tx.insert(branches).values({ tenantId: tenant.id, name: "Main branch", code: "MAIN" }).returning();
    await tx.insert(warehouses).values({ tenantId: tenant.id, branchId: branch.id, name: "Main store", code: "MAIN", isDefault: true });
    await tx.insert(paymentMethods).values([
      { tenantId: tenant.id, name: "Cash", kind: "cash", sortOrder: 0 },
      { tenantId: tenant.id, name: "Bank transfer", kind: "bank", sortOrder: 1 },
      { tenantId: tenant.id, name: "Mobile wallet (JazzCash / Easypaisa)", kind: "wallet", sortOrder: 2 },
    ]);
    await audit(tx, { tenantId: tenant.id, actorUserId: userId, action: "tenant.created", entityType: "tenant", entityId: tenant.id, summary: data.name });
    return tenant;
  });
}

export const businessDetailsSchema = z.object({
  ownerName: z.string().trim().min(2, msg("Enter the owner's name.")).max(120),
  phone: z
    .string()
    .trim()
    .regex(/^[+\d][\d\s-]{6,19}$/, msg("Enter a valid phone number.")),
  country: z.string().trim().length(2, msg("Choose a country.")).default("PK"),
  city: z.string().trim().min(2, msg("Enter a city.")).max(80),
  address: z.string().trim().max(300).optional(),
  currency: z.string().trim().length(3).default("PKR"),
  locale: z.enum(["en", "ur"]).default("en"),
  timezone: z.string().trim().min(3).max(64).default("Asia/Karachi"),
});

export const businessConfigSchema = z.object({
  pricingMode: z.enum(["retail", "wholesale", "both"]),
  businessHours: z.string().trim().max(120).optional(),
  warehouseName: z.string().trim().min(2, msg("Name your main warehouse.")).max(80),
  allowNegativeStock: z.boolean().default(false),
  defaultTaxPercent: z.coerce.number().min(0).max(100).default(0),
  receiptHeader: z.string().trim().max(200).optional(),
  receiptFooter: z.string().trim().max(300).optional(),
});

export async function saveBusinessDetails(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "settings.manage");
  const d = parse(businessDetailsSchema, input);
  await tx
    .update(tenants)
    .set({ ...d, onboardingStep: sql`greatest(${tenants.onboardingStep}, 2)` })
    .where(eq(tenants.id, ctx.tenantId));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "tenant.details_updated", entityType: "tenant", entityId: ctx.tenantId });
}

export async function saveBusinessConfig(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "settings.manage");
  const d = parse(businessConfigSchema, input);
  await tx
    .update(tenants)
    .set({
      pricingMode: d.pricingMode,
      businessHours: d.businessHours,
      allowNegativeStock: d.allowNegativeStock,
      defaultTaxBps: Math.round(d.defaultTaxPercent * 100),
      receiptHeader: d.receiptHeader,
      receiptFooter: d.receiptFooter,
      onboardingStep: sql`greatest(${tenants.onboardingStep}, 3)`,
    })
    .where(eq(tenants.id, ctx.tenantId));
  await tx
    .update(warehouses)
    .set({ name: d.warehouseName })
    .where(and(eq(warehouses.tenantId, ctx.tenantId), eq(warehouses.isDefault, true)));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "tenant.config_updated", entityType: "tenant", entityId: ctx.tenantId, data: { ...d } });
}

export async function advanceOnboarding(tx: Tx, ctx: ServiceContext, step: number) {
  await tx
    .update(tenants)
    .set({ onboardingStep: sql`greatest(${tenants.onboardingStep}, ${step})` })
    .where(eq(tenants.id, ctx.tenantId));
}

export async function completeOnboarding(tx: Tx, ctx: ServiceContext) {
  assertCan(ctx, "settings.manage");
  await tx
    .update(tenants)
    .set({ onboardingStep: ONBOARDING_STEPS.length, onboardingCompletedAt: sql`coalesce(${tenants.onboardingCompletedAt}, now())` })
    .where(eq(tenants.id, ctx.tenantId));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "tenant.onboarding_completed", entityType: "tenant", entityId: ctx.tenantId });
}

/** Checklist derived from real data, not from flags a user can tick. */
export async function onboardingChecklist(tx: Executor, ctx: ServiceContext) {
  const r = await tx.execute(sql`
    select
      (select count(*) from products where tenant_id = ${ctx.tenantId})::int as products,
      (select count(*) from suppliers where tenant_id = ${ctx.tenantId})::int as suppliers,
      (select count(*) from customers where tenant_id = ${ctx.tenantId})::int as customers,
      (select count(*) from stock_movements where tenant_id = ${ctx.tenantId})::int as movements,
      (select count(*) from sales where tenant_id = ${ctx.tenantId})::int as sales,
      (select count(*) from tenant_users where tenant_id = ${ctx.tenantId})::int as members,
      (select count(*) from invitations where tenant_id = ${ctx.tenantId} and revoked_at is null)::int as invites`);
  const row = (Array.isArray(r) ? r[0] : (r as { rows: Record<string, number>[] }).rows[0]) as Record<string, number>;
  return [
    { key: "product", label: msg("Add your first product"), done: row.products > 0, href: "/products/new" },
    { key: "stock", label: msg("Record opening stock"), done: row.movements > 0, href: "/inventory/adjust" },
    { key: "supplier", label: msg("Add a supplier"), done: row.suppliers > 0, href: "/suppliers?new=1" },
    { key: "customer", label: msg("Add a customer or workshop"), done: row.customers > 0, href: "/customers?new=1" },
    { key: "team", label: msg("Invite a team member"), done: row.members > 1 || row.invites > 0, href: "/settings/team" },
    { key: "sale", label: msg("Make your first sale"), done: row.sales > 0, href: "/pos" },
  ];
}

export async function updateTenantSettings(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "settings.manage");
  const schema = businessDetailsSchema.extend({
    name: z.string().trim().min(2).max(120),
    pricingMode: z.enum(["retail", "wholesale", "both"]),
    businessHours: z.string().trim().max(120).optional(),
    allowNegativeStock: z.boolean(),
    allowOfflineOversell: z.boolean(),
    defaultTaxPercent: z.coerce.number().min(0).max(100),
    receiptHeader: z.string().trim().max(200).optional(),
    receiptFooter: z.string().trim().max(300).optional(),
  });
  const d = parse(schema, input);
  const { defaultTaxPercent, ...rest } = d;
  await tx
    .update(tenants)
    .set({ ...rest, defaultTaxBps: Math.round(defaultTaxPercent * 100) })
    .where(eq(tenants.id, ctx.tenantId));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "tenant.settings_updated", entityType: "tenant", entityId: ctx.tenantId, data: { ...d } });
}

/* ------------------------------------------------------------------ */
/* Team & invitations                                                  */
/* ------------------------------------------------------------------ */

const INVITE_TTL_MS = 7 * 86_400_000;

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email(msg("Enter a valid email address.")),
  role: z.enum(ROLES),
});

export async function inviteMember(tx: Tx, ctx: ServiceContext & { inviterName: string; tenantName: string }, input: unknown) {
  assertCan(ctx, "team.manage");
  const d = parse(inviteSchema, input);
  if (!assignableRoles(ctx.role).includes(d.role)) throw new ForbiddenError(msg("You cannot assign that role."));
  const existing = await tx
    .select({ id: tenantUsers.id })
    .from(tenantUsers)
    .innerJoin(users, eq(users.id, tenantUsers.userId))
    .where(and(eq(tenantUsers.tenantId, ctx.tenantId), sql`lower(${users.email}) = ${d.email}`));
  if (existing.length) throw new ConflictError(msg("This person is already a member of your business."));
  const token = generateToken();
  const [inv] = await tx
    .insert(invitations)
    .values({ tenantId: ctx.tenantId, email: d.email, role: d.role, tokenHash: sha256Hex(token), invitedBy: ctx.userId, expiresAt: new Date(Date.now() + INVITE_TTL_MS) })
    .returning();
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "team.invited", entityType: "invitation", entityId: inv.id, summary: `${d.email} as ${d.role}` });
  // Mail is sent after the transaction commits by the caller (see sendInviteEmail).
  return { invitation: inv, token, mail: { to: d.email, inviterName: ctx.inviterName, tenantName: ctx.tenantName, role: d.role } };
}

export async function sendInviteEmail(mail: { to: string; inviterName: string; tenantName: string; role: Role }, token: string, locale: Locale = "en") {
  const role = translate(locale, ROLE_LABELS[mail.role]);
  await sendMail(inviteEmail(locale, mail.to, mail.tenantName, role, mail.inviterName, appUrl(`/invite/${token}`), 7));
}

/** Issue a fresh link for a pending invitation (the old link stops working) and restart its 7 days. */
export async function resendInvitation(tx: Tx, ctx: ServiceContext & { inviterName: string; tenantName: string }, id: string) {
  assertCan(ctx, "team.manage");
  const token = generateToken();
  const [inv] = await tx
    .update(invitations)
    .set({ tokenHash: sha256Hex(token), expiresAt: new Date(Date.now() + INVITE_TTL_MS) })
    .where(and(eq(invitations.tenantId, ctx.tenantId), eq(invitations.id, id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
    .returning();
  if (!inv) throw new NotFoundError(msg("That invitation is no longer pending."));
  if (!assignableRoles(ctx.role).includes(inv.role)) throw new ForbiddenError(msg("You cannot assign that role."));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "team.invitation_resent", entityType: "invitation", entityId: inv.id, summary: inv.email });
  return { invitation: inv, token, mail: { to: inv.email, inviterName: ctx.inviterName, tenantName: ctx.tenantName, role: inv.role } };
}

export async function revokeInvitation(tx: Tx, ctx: ServiceContext, id: string) {
  assertCan(ctx, "team.manage");
  await tx
    .update(invitations)
    .set({ revokedAt: new Date() })
    .where(and(eq(invitations.tenantId, ctx.tenantId), eq(invitations.id, id), isNull(invitations.acceptedAt)));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "team.invitation_revoked", entityType: "invitation", entityId: id });
}

/** Look up a pending invitation by raw token (system scope: invitee is not a member yet). */
export async function findInvitation(token: string) {
  const db = await getDb();
  const [inv] = await db
    .select({ id: invitations.id, email: invitations.email, role: invitations.role, tenantId: invitations.tenantId, tenantName: tenants.name, expiresAt: invitations.expiresAt })
    .from(invitations)
    .innerJoin(tenants, eq(tenants.id, invitations.tenantId))
    .where(and(eq(invitations.tokenHash, sha256Hex(token)), isNull(invitations.acceptedAt), isNull(invitations.revokedAt), gt(invitations.expiresAt, new Date())));
  return inv ?? null;
}

export async function acceptInvitation(token: string, user: { id: string; email: string }) {
  const inv = await findInvitation(token);
  if (!inv) throw new NotFoundError(msg("This invitation is invalid or has expired."));
  if (inv.email.toLowerCase() !== user.email.toLowerCase()) {
    throw new ForbiddenError(msg("This invitation was sent to {email}. Sign in with that email to accept it.")).with({ email: inv.email });
  }
  return withSystem(async (tx) => {
    await tx.insert(tenantUsers).values({ tenantId: inv.tenantId, userId: user.id, role: inv.role }).onConflictDoNothing();
    await tx.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, inv.id));
    await tx.update(users).set({ pendingInviteToken: null }).where(eq(users.id, user.id));
    await audit(tx, { tenantId: inv.tenantId, actorUserId: user.id, action: "team.invitation_accepted", entityType: "invitation", entityId: inv.id });
    return inv;
  });
}

export async function listTeam(tx: Executor, ctx: ServiceContext) {
  const members = await tx
    .select({ id: tenantUsers.id, userId: users.id, fullName: users.fullName, email: users.email, role: tenantUsers.role, status: tenantUsers.status, allBranches: tenantUsers.allBranches, createdAt: tenantUsers.createdAt })
    .from(tenantUsers)
    .innerJoin(users, eq(users.id, tenantUsers.userId))
    .where(eq(tenantUsers.tenantId, ctx.tenantId))
    .orderBy(asc(tenantUsers.createdAt));
  const invites = await tx
    .select()
    .from(invitations)
    .where(and(eq(invitations.tenantId, ctx.tenantId), isNull(invitations.acceptedAt), isNull(invitations.revokedAt), gt(invitations.expiresAt, new Date())));
  return { members, invites };
}

export async function changeMemberRole(tx: Tx, ctx: ServiceContext, memberId: string, role: Role) {
  assertCan(ctx, "team.manage");
  if (!assignableRoles(ctx.role).includes(role)) throw new ForbiddenError(msg("You cannot assign that role."));
  const [m] = await tx.select().from(tenantUsers).where(and(eq(tenantUsers.tenantId, ctx.tenantId), eq(tenantUsers.id, memberId)));
  if (!m) throw new NotFoundError(msg("Member not found."));
  if (m.userId === ctx.userId) throw new ConflictError(msg("You cannot change your own role."));
  if (!assignableRoles(ctx.role).includes(m.role)) throw new ForbiddenError(msg("Only an owner can manage another owner or admin."));
  if (m.role === "owner" && ctx.role !== "owner") throw new ForbiddenError(msg("Only an owner can change another owner's role."));
  if (m.role === "owner") {
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(tenantUsers)
      .where(and(eq(tenantUsers.tenantId, ctx.tenantId), eq(tenantUsers.role, "owner"), eq(tenantUsers.status, "active")));
    if (n <= 1 && role !== "owner") throw new ConflictError(msg("A business must keep at least one owner."));
  }
  await tx.update(tenantUsers).set({ role }).where(eq(tenantUsers.id, memberId));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "team.role_changed", entityType: "tenant_user", entityId: memberId, data: { from: m.role, to: role } });
}

export async function setMemberStatus(tx: Tx, ctx: ServiceContext, memberId: string, status: "active" | "disabled") {
  assertCan(ctx, "team.manage");
  const [m] = await tx.select().from(tenantUsers).where(and(eq(tenantUsers.tenantId, ctx.tenantId), eq(tenantUsers.id, memberId)));
  if (!m) throw new NotFoundError(msg("Member not found."));
  if (m.userId === ctx.userId) throw new ConflictError(msg("You cannot disable yourself."));
  if (!assignableRoles(ctx.role).includes(m.role)) throw new ForbiddenError(msg("Only an owner can manage another owner or admin."));
  if (m.role === "owner" && ctx.role !== "owner") throw new ForbiddenError(msg("Only an owner can disable an owner."));
  await tx.update(tenantUsers).set({ status }).where(eq(tenantUsers.id, memberId));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: `team.member_${status}`, entityType: "tenant_user", entityId: memberId });
}

/* ------------------------------------------------------------------ */
/* Branches, warehouses, payment methods                               */
/* ------------------------------------------------------------------ */

export async function createBranchWithWarehouse(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "settings.manage");
  const d = parse(
    z.object({ branchName: z.string().trim().min(2).max(80), warehouseName: z.string().trim().min(2).max(80), address: z.string().trim().max(300).optional() }),
    input,
  );
  const [branch] = await tx.insert(branches).values({ tenantId: ctx.tenantId, name: d.branchName, address: d.address }).returning();
  const [wh] = await tx.insert(warehouses).values({ tenantId: ctx.tenantId, branchId: branch.id, name: d.warehouseName }).returning();
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "settings.branch_created", entityType: "branch", entityId: branch.id, summary: d.branchName });
  return { branch, warehouse: wh };
}

export async function createWarehouse(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "settings.manage");
  const d = parse(z.object({ branchId: z.string().uuid(), name: z.string().trim().min(2).max(80), code: z.string().trim().max(12).optional() }), input);
  const [b] = await tx.select({ id: branches.id }).from(branches).where(and(eq(branches.tenantId, ctx.tenantId), eq(branches.id, d.branchId)));
  if (!b) throw new NotFoundError(msg("Branch not found."));
  const [wh] = await tx.insert(warehouses).values({ tenantId: ctx.tenantId, branchId: d.branchId, name: d.name, code: d.code }).returning();
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "settings.warehouse_created", entityType: "warehouse", entityId: wh.id, summary: d.name });
  return wh;
}

export async function listBranches(tx: Executor, ctx: ServiceContext) {
  return tx.select().from(branches).where(eq(branches.tenantId, ctx.tenantId)).orderBy(asc(branches.createdAt));
}

export async function listAllWarehouses(tx: Executor, ctx: ServiceContext) {
  return tx.select().from(warehouses).where(eq(warehouses.tenantId, ctx.tenantId)).orderBy(asc(warehouses.createdAt));
}

export async function listPaymentMethods(tx: Executor, ctx: ServiceContext, activeOnly = true) {
  return tx
    .select()
    .from(paymentMethods)
    .where(and(eq(paymentMethods.tenantId, ctx.tenantId), activeOnly ? eq(paymentMethods.isActive, true) : undefined))
    .orderBy(asc(paymentMethods.sortOrder), asc(paymentMethods.name));
}

export async function createPaymentMethod(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "settings.manage");
  const d = parse(z.object({ name: z.string().trim().min(2).max(60), kind: z.enum(["cash", "bank", "wallet", "card", "cheque", "other"]) }), input);
  const [pm] = await tx.insert(paymentMethods).values({ tenantId: ctx.tenantId, name: d.name, kind: d.kind, sortOrder: 10 }).returning();
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "settings.payment_method_created", entityType: "payment_method", entityId: pm.id, summary: d.name });
  return pm;
}

export async function togglePaymentMethod(tx: Tx, ctx: ServiceContext, id: string, isActive: boolean) {
  assertCan(ctx, "settings.manage");
  await tx.update(paymentMethods).set({ isActive }).where(and(eq(paymentMethods.tenantId, ctx.tenantId), eq(paymentMethods.id, id)));
}
