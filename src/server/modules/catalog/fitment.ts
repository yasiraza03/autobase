import "server-only";
import { msg } from "@/i18n/msg";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { rowsOf, type Executor, type Tx } from "@/db/client";
import { fitmentDisputes, fitmentEvidence, fitmentReviews, partBrands, partFitments, partIdentifiers, parts, users, vehicleVariants } from "@/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError, zodFieldErrors } from "@/lib/errors";
import { audit } from "@/server/audit";
import { assertCan, type ServiceContext } from "@/server/authz";
import { notifyMembers } from "../notifications/service";
import { getVariantPaths } from "./service";

type FitmentStatus = (typeof partFitments.$inferSelect)["status"];

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new ValidationError(undefined, zodFieldErrors(r.error.issues));
  return r.data;
}

const year = z.union([z.literal("").transform(() => null), z.coerce.number().int().min(1950).max(2100)]).optional().nullable();
const optUuid = z
  .union([z.literal("").transform(() => null), z.string().uuid()])
  .optional()
  .nullable();

export const EVIDENCE_KINDS = ["oem_catalog", "supplier_document", "physical_verification", "mechanic_confirmation", "customer_feedback", "other"] as const;

export const evidenceSchema = z.object({
  kind: z.enum(EVIDENCE_KINDS),
  description: z.string().trim().min(5, msg("Describe the evidence.")).max(1000),
  reference: z
    .string()
    .trim()
    .max(300)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
});

export const fitmentSchema = z
  .object({
    partId: z.string().uuid(msg("Choose a part.")),
    variantId: z.string().uuid(msg("Choose a vehicle variant.")),
    yearFrom: year,
    yearTo: year,
    engineCode: z
      .string()
      .trim()
      .max(40)
      .optional()
      .nullable()
      .transform((v) => (v ? v : null)),
    identifierId: optUuid,
    brandId: optUuid,
    fitmentType: z.enum(["direct", "conditional", "requires_modification", "similar_unverified"]),
    conditions: z
      .string()
      .trim()
      .max(500)
      .optional()
      .nullable()
      .transform((v) => (v ? v : null)),
    notes: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .nullable()
      .transform((v) => (v ? v : null)),
    evidence: evidenceSchema.optional(),
  })
  .refine((d) => !d.yearFrom || !d.yearTo || d.yearFrom <= d.yearTo, { path: ["yearTo"], message: msg("End year must be after start year.") })
  .refine((d) => d.fitmentType !== "conditional" || !!d.conditions, { path: ["conditions"], message: msg("Describe the condition for a conditional fit.") });

async function history(tx: Tx, ctx: ServiceContext, fitmentId: string, action: (typeof fitmentReviews.$inferInsert)["action"], from: FitmentStatus | null, to: FitmentStatus | null, note?: string | null) {
  await tx.insert(fitmentReviews).values({ tenantId: ctx.tenantId, fitmentId, action, fromStatus: from, toStatus: to, note: note ?? null, actorId: ctx.userId });
}

/** New mappings always start as `unverified`, whoever creates them. */
export async function createFitment(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "fitment.submit");
  const d = parse(fitmentSchema, input);
  const [part] = await tx.select({ id: parts.id, name: parts.name }).from(parts).where(eq(parts.id, d.partId));
  if (!part) throw new NotFoundError(msg("Part not found."));
  const [variant] = await tx.select({ id: vehicleVariants.id }).from(vehicleVariants).where(eq(vehicleVariants.id, d.variantId));
  if (!variant) throw new NotFoundError(msg("Vehicle variant not found."));
  if (d.identifierId) {
    const [i] = await tx.select({ partId: partIdentifiers.partId }).from(partIdentifiers).where(eq(partIdentifiers.id, d.identifierId));
    if (!i || i.partId !== d.partId) throw new ValidationError(undefined, { identifierId: [msg("That part number does not belong to this part.")] });
  }
  if (d.brandId) {
    const [b] = await tx.select({ id: partBrands.id }).from(partBrands).where(eq(partBrands.id, d.brandId));
    if (!b) throw new ValidationError(undefined, { brandId: [msg("Brand not found.")] });
  }
  const [dupe] = await tx
    .select({ id: partFitments.id })
    .from(partFitments)
    .where(
      and(
        eq(partFitments.tenantId, ctx.tenantId),
        eq(partFitments.partId, d.partId),
        eq(partFitments.variantId, d.variantId),
        d.identifierId ? eq(partFitments.identifierId, d.identifierId) : sql`${partFitments.identifierId} is null`,
        sql`${partFitments.status} <> 'rejected'`,
      ),
    );
  if (dupe) throw new ConflictError(msg("This part is already mapped to this vehicle. Add evidence to the existing mapping instead."));
  const [f] = await tx
    .insert(partFitments)
    .values({
      tenantId: ctx.tenantId,
      partId: d.partId,
      variantId: d.variantId,
      yearFrom: d.yearFrom ?? null,
      yearTo: d.yearTo ?? null,
      engineCode: d.engineCode,
      identifierId: d.identifierId ?? null,
      brandId: d.brandId ?? null,
      fitmentType: d.fitmentType,
      conditions: d.conditions,
      notes: d.notes,
      status: "unverified",
      source: "manual",
      createdBy: ctx.userId,
    })
    .returning();
  await history(tx, ctx, f.id, "created", null, "unverified");
  if (d.evidence) {
    await tx.insert(fitmentEvidence).values({ tenantId: ctx.tenantId, fitmentId: f.id, ...d.evidence, submittedBy: ctx.userId });
    await history(tx, ctx, f.id, "evidence_added", "unverified", "unverified", d.evidence.kind);
  }
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "fitment.created", entityType: "part_fitment", entityId: f.id, summary: part.name });
  return f;
}

async function loadFitment(tx: Executor, id: string) {
  const [f] = await tx.select().from(partFitments).where(eq(partFitments.id, id));
  if (!f) throw new NotFoundError(msg("Compatibility record not found."));
  return f;
}

export async function addEvidence(tx: Tx, ctx: ServiceContext, fitmentId: string, input: unknown) {
  assertCan(ctx, "fitment.submit");
  const d = parse(evidenceSchema, input);
  const f = await loadFitment(tx, fitmentId);
  await tx.insert(fitmentEvidence).values({ tenantId: ctx.tenantId, fitmentId, ...d, submittedBy: ctx.userId });
  if (f.tenantId === ctx.tenantId) await history(tx, ctx, fitmentId, "evidence_added", f.status, f.status, d.kind);
}

export type ReviewAction = "reviewed" | "verified" | "rejected" | "reopened";

export const REVIEW_TRANSITIONS: Record<ReviewAction, { to: FitmentStatus; from: FitmentStatus[] }> = {
  reviewed: { to: "reviewed", from: ["unverified", "disputed"] },
  verified: { to: "verified", from: ["unverified", "reviewed", "disputed"] },
  rejected: { to: "rejected", from: ["unverified", "reviewed", "verified", "disputed"] },
  reopened: { to: "unverified", from: ["rejected", "verified", "reviewed"] },
};

/**
 * Change verification status. Rules:
 * - only the owning business can review its mappings (shared catalog → platform);
 * - verification requires at least one evidence record;
 * - a note is required for every review decision.
 */
export async function reviewFitment(tx: Tx, ctx: ServiceContext, fitmentId: string, action: ReviewAction, note: string) {
  assertCan(ctx, "fitment.review");
  const t = REVIEW_TRANSITIONS[action];
  if (!t) throw new ValidationError(msg("Unknown review action."));
  if (!note || note.trim().length < 3) throw new ValidationError(msg("Add a review note explaining the decision."), { note: [msg("Required.")] });
  const [f] = await tx.select().from(partFitments).where(eq(partFitments.id, fitmentId)).for("update");
  if (!f) throw new NotFoundError(msg("Compatibility record not found."));
  if (f.tenantId !== ctx.tenantId) throw new ForbiddenError(msg("Shared catalog mappings are reviewed by the platform team. Report an issue instead."));
  if (!t.from.includes(f.status)) throw new ConflictError(msg("Cannot mark a {from} mapping as {to}.")).with({ from: f.status, to: t.to });
  if (t.to === "verified") {
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(fitmentEvidence).where(eq(fitmentEvidence.fitmentId, fitmentId));
    if (n === 0) throw new ConflictError(msg("Add at least one piece of evidence before verifying."));
    const [{ open }] = await tx.select({ open: sql<number>`count(*)::int` }).from(fitmentDisputes).where(and(eq(fitmentDisputes.fitmentId, fitmentId), eq(fitmentDisputes.status, "open")));
    if (open > 0) throw new ConflictError(msg("Resolve the open dispute before verifying."));
  }
  await tx.update(partFitments).set({ status: t.to, reviewedBy: ctx.userId, reviewedAt: new Date() }).where(eq(partFitments.id, fitmentId));
  await history(tx, ctx, fitmentId, action, f.status, t.to, note.trim());
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: `fitment.${action}`, entityType: "part_fitment", entityId: fitmentId, summary: `${f.status} → ${t.to}: ${note.trim()}` });
}

export const disputeSchema = z.object({
  reason: z.enum(["does_not_fit", "wrong_years", "wrong_part_number", "needs_modification", "other"]),
  details: z.string().trim().min(5, msg("Describe what went wrong.")).max(1000),
});

/** Anyone who can submit fitments can report a problem. Own mappings become `disputed` immediately. */
export async function disputeFitment(tx: Tx, ctx: ServiceContext, fitmentId: string, input: unknown) {
  assertCan(ctx, "fitment.submit");
  const d = parse(disputeSchema, input);
  const [f] = await tx.select().from(partFitments).where(eq(partFitments.id, fitmentId)).for("update");
  if (!f) throw new NotFoundError(msg("Compatibility record not found."));
  const [dispute] = await tx.insert(fitmentDisputes).values({ tenantId: ctx.tenantId, fitmentId, reason: d.reason, details: d.details, raisedBy: ctx.userId }).returning();
  if (f.tenantId === ctx.tenantId && f.status !== "rejected") {
    await tx.update(partFitments).set({ status: "disputed" }).where(eq(partFitments.id, fitmentId));
    await history(tx, ctx, fitmentId, "disputed", f.status, "disputed", `${d.reason}: ${d.details}`);
  }
  await notifyMembers(tx, ctx.tenantId, "fitment.review", {
    kind: "fitment_disputed",
    title: msg("Compatibility reported as incorrect"),
    body: d.details.slice(0, 160),
    link: `/parts/fitment/${fitmentId}`,
    severity: "warning",
  });
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "fitment.disputed", entityType: "part_fitment", entityId: fitmentId, summary: d.reason });
  return dispute;
}

/** upheld → mapping rejected; dismissed → mapping returns to `reviewed`. */
export async function resolveDispute(tx: Tx, ctx: ServiceContext, disputeId: string, outcome: "upheld" | "dismissed", note: string) {
  assertCan(ctx, "fitment.review");
  if (!note || note.trim().length < 3) throw new ValidationError(msg("Add a resolution note."), { note: [msg("Required.")] });
  const [dispute] = await tx.select().from(fitmentDisputes).where(and(eq(fitmentDisputes.tenantId, ctx.tenantId), eq(fitmentDisputes.id, disputeId))).for("update");
  if (!dispute) throw new NotFoundError(msg("Dispute not found."));
  if (dispute.status !== "open") throw new ConflictError(msg("This dispute is already resolved."));
  const f = await loadFitment(tx, dispute.fitmentId);
  await tx.update(fitmentDisputes).set({ status: outcome, resolvedBy: ctx.userId, resolvedAt: new Date(), resolutionNote: note.trim() }).where(eq(fitmentDisputes.id, disputeId));
  if (f.tenantId === ctx.tenantId) {
    const [{ open }] = await tx
      .select({ open: sql<number>`count(*)::int` })
      .from(fitmentDisputes)
      .where(and(eq(fitmentDisputes.fitmentId, f.id), eq(fitmentDisputes.status, "open")));
    const to: FitmentStatus = outcome === "upheld" ? "rejected" : open > 0 ? "disputed" : "reviewed";
    await tx.update(partFitments).set({ status: to, reviewedBy: ctx.userId, reviewedAt: new Date() }).where(eq(partFitments.id, f.id));
    await history(tx, ctx, f.id, "dispute_resolved", f.status, to, `${outcome}: ${note.trim()}`);
  }
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "fitment.dispute_resolved", entityType: "fitment_dispute", entityId: disputeId, summary: outcome });
}

export async function getFitmentDetail(tx: Executor, ctx: ServiceContext, id: string) {
  const [row] = await tx
    .select({ fitment: partFitments, partName: parts.name, partSafety: parts.isSafetyCritical, brandName: partBrands.name, identifierNumber: partIdentifiers.number, identifierKind: partIdentifiers.kind, createdByName: users.fullName })
    .from(partFitments)
    .innerJoin(parts, eq(parts.id, partFitments.partId))
    .leftJoin(partBrands, eq(partBrands.id, partFitments.brandId))
    .leftJoin(partIdentifiers, eq(partIdentifiers.id, partFitments.identifierId))
    .leftJoin(users, eq(users.id, partFitments.createdBy))
    .where(eq(partFitments.id, id));
  if (!row) throw new NotFoundError(msg("Compatibility record not found."));
  const vehicle = (await getVariantPaths(tx, [row.fitment.variantId])).get(row.fitment.variantId)!;
  const evidence = await tx
    .select({ id: fitmentEvidence.id, kind: fitmentEvidence.kind, description: fitmentEvidence.description, reference: fitmentEvidence.reference, createdAt: fitmentEvidence.createdAt, userName: users.fullName, tenantId: fitmentEvidence.tenantId })
    .from(fitmentEvidence)
    .leftJoin(users, eq(users.id, fitmentEvidence.submittedBy))
    .where(eq(fitmentEvidence.fitmentId, id))
    .orderBy(desc(fitmentEvidence.createdAt));
  const reviews = await tx
    .select({ id: fitmentReviews.id, action: fitmentReviews.action, fromStatus: fitmentReviews.fromStatus, toStatus: fitmentReviews.toStatus, note: fitmentReviews.note, createdAt: fitmentReviews.createdAt, userName: users.fullName })
    .from(fitmentReviews)
    .leftJoin(users, eq(users.id, fitmentReviews.actorId))
    .where(eq(fitmentReviews.fitmentId, id))
    .orderBy(desc(fitmentReviews.createdAt));
  const disputes = await tx
    .select({ id: fitmentDisputes.id, reason: fitmentDisputes.reason, details: fitmentDisputes.details, status: fitmentDisputes.status, resolutionNote: fitmentDisputes.resolutionNote, createdAt: fitmentDisputes.createdAt, resolvedAt: fitmentDisputes.resolvedAt, userName: users.fullName })
    .from(fitmentDisputes)
    .leftJoin(users, eq(users.id, fitmentDisputes.raisedBy))
    .where(eq(fitmentDisputes.fitmentId, id))
    .orderBy(desc(fitmentDisputes.createdAt));
  return { ...row, vehicle, evidence, reviews, disputes, isOwn: row.fitment.tenantId === ctx.tenantId };
}

export async function fitmentQueue(tx: Executor, ctx: ServiceContext, status?: string) {
  const statuses = status && ["unverified", "reviewed", "verified", "disputed", "rejected"].includes(status) ? [status] : ["unverified", "reviewed", "disputed"];
  const rows = rowsOf<{
    id: string;
    status: string;
    fitment_type: string;
    part_id: string;
    part_name: string;
    variant_id: string;
    year_from: number | null;
    year_to: number | null;
    source: string;
    evidence: number;
    open_disputes: number;
    created_at: string;
    tenant_id: string | null;
  }>(
    await tx.execute(sql`
      select f.id, f.status, f.fitment_type, f.part_id, p.name as part_name, f.variant_id, f.year_from, f.year_to, f.source, f.created_at, f.tenant_id,
        (select count(*)::int from fitment_evidence e where e.fitment_id = f.id) as evidence,
        (select count(*)::int from fitment_disputes d where d.fitment_id = f.id and d.status = 'open') as open_disputes
      from part_fitments f join parts p on p.id = f.part_id
      where (f.tenant_id = ${ctx.tenantId} and f.status::text = any(string_to_array(${statuses.join(",")}, ',')))
         or (f.tenant_id is null and exists (select 1 from fitment_disputes d where d.fitment_id = f.id and d.status = 'open' and d.tenant_id = ${ctx.tenantId}))
      order by case f.status when 'disputed' then 0 when 'unverified' then 1 else 2 end, f.created_at desc
      limit 200`),
  );
  const paths = await getVariantPaths(tx, rows.map((r) => r.variant_id));
  return rows.map((r) => ({ ...r, vehicle: paths.get(r.variant_id)?.label ?? "Unknown vehicle" }));
}

export async function fitmentsForPart(tx: Executor, partId: string) {
  const rows = await tx
    .select({
      id: partFitments.id,
      variantId: partFitments.variantId,
      status: partFitments.status,
      fitmentType: partFitments.fitmentType,
      yearFrom: partFitments.yearFrom,
      yearTo: partFitments.yearTo,
      engineCode: partFitments.engineCode,
      conditions: partFitments.conditions,
      source: partFitments.source,
      tenantId: partFitments.tenantId,
      identifierNumber: partIdentifiers.number,
      brandName: partBrands.name,
      evidence: sql<number>`(select count(*)::int from fitment_evidence e where e.fitment_id = ${partFitments.id})`,
      openDisputes: sql<number>`(select count(*)::int from fitment_disputes d where d.fitment_id = ${partFitments.id} and d.status = 'open')`,
    })
    .from(partFitments)
    .leftJoin(partIdentifiers, eq(partIdentifiers.id, partFitments.identifierId))
    .leftJoin(partBrands, eq(partBrands.id, partFitments.brandId))
    .where(eq(partFitments.partId, partId));
  const paths = await getVariantPaths(tx, rows.map((r) => r.variantId));
  return rows.map((r) => ({ ...r, vehicle: paths.get(r.variantId)! })).sort((a, b) => a.vehicle.label.localeCompare(b.vehicle.label));
}

export async function variantIdsWithFitments(tx: Executor, partIds: string[]) {
  if (!partIds.length) return [];
  return tx.select({ partId: partFitments.partId, variantId: partFitments.variantId }).from(partFitments).where(inArray(partFitments.partId, partIds));
}
