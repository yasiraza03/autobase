import "server-only";
import { msg } from "@/i18n/msg";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { rowsOf, type Executor, type Tx } from "@/db/client";
import {
  partAliases,
  partBrands,
  partCategories,
  partEquivalences,
  partFitments,
  partIdentifiers,
  parts,
  products,
  vehicleAliases,
  vehicleCategories,
  vehicleGenerations,
  vehicleManufacturers,
  vehicleModels,
  vehicleVariants,
} from "@/db/schema";
import { ConflictError, NotFoundError, ValidationError, zodFieldErrors } from "@/lib/errors";
import { normalizePartNumber } from "@/lib/text";
import { audit } from "@/server/audit";
import { assertCan, type ServiceContext } from "@/server/authz";

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new ValidationError(undefined, zodFieldErrors(r.error.issues));
  return r.data;
}

const year = z.union([z.literal("").transform(() => null), z.coerce.number().int().min(1950).max(2100)]).optional().nullable();
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

/* ------------------------------------------------------------------ */
/* Vehicle hierarchy                                                   */
/* ------------------------------------------------------------------ */

export async function listVehicleCategories(tx: Executor) {
  return tx.select().from(vehicleCategories).orderBy(asc(vehicleCategories.name));
}

export async function listManufacturers(tx: Executor, categoryCode?: string) {
  if (!categoryCode) return tx.select({ id: vehicleManufacturers.id, name: vehicleManufacturers.name, tenantId: vehicleManufacturers.tenantId }).from(vehicleManufacturers).orderBy(asc(vehicleManufacturers.name));
  return rowsOf<{ id: string; name: string; tenantId: string | null }>(
    await tx.execute(sql`
      select distinct m.id, m.name, m.tenant_id as "tenantId" from vehicle_manufacturers m
      join vehicle_models vm on vm.manufacturer_id = m.id
      join vehicle_categories c on c.id = vm.category_id
      where c.code = ${categoryCode}
      order by m.name`),
  );
}

export async function listModels(tx: Executor, manufacturerId: string, categoryCode?: string) {
  return tx
    .select({ id: vehicleModels.id, name: vehicleModels.name, tenantId: vehicleModels.tenantId, category: vehicleCategories.code })
    .from(vehicleModels)
    .innerJoin(vehicleCategories, eq(vehicleCategories.id, vehicleModels.categoryId))
    .where(and(eq(vehicleModels.manufacturerId, manufacturerId), categoryCode ? eq(vehicleCategories.code, categoryCode) : undefined))
    .orderBy(asc(vehicleModels.name));
}

export async function listGenerations(tx: Executor, modelId: string) {
  return tx.select().from(vehicleGenerations).where(eq(vehicleGenerations.modelId, modelId)).orderBy(asc(vehicleGenerations.yearFrom), asc(vehicleGenerations.name));
}

export async function listVariants(tx: Executor, generationId: string) {
  return tx.select().from(vehicleVariants).where(eq(vehicleVariants.generationId, generationId)).orderBy(asc(vehicleVariants.name));
}

export type VariantPath = {
  variantId: string;
  variantName: string;
  engineCode: string | null;
  engineCc: number | null;
  variantYearFrom: number | null;
  variantYearTo: number | null;
  generationId: string;
  generationName: string;
  genYearFrom: number | null;
  genYearTo: number | null;
  modelId: string;
  modelName: string;
  manufacturerId: string;
  manufacturerName: string;
  categoryCode: string;
  categoryName: string;
  label: string;
};

export async function getVariantPaths(tx: Executor, variantIds: string[]): Promise<Map<string, VariantPath>> {
  if (variantIds.length === 0) return new Map();
  const rows = await tx
    .select({
      variantId: vehicleVariants.id,
      variantName: vehicleVariants.name,
      engineCode: vehicleVariants.engineCode,
      engineCc: vehicleVariants.engineCc,
      variantYearFrom: vehicleVariants.yearFrom,
      variantYearTo: vehicleVariants.yearTo,
      generationId: vehicleGenerations.id,
      generationName: vehicleGenerations.name,
      genYearFrom: vehicleGenerations.yearFrom,
      genYearTo: vehicleGenerations.yearTo,
      modelId: vehicleModels.id,
      modelName: vehicleModels.name,
      manufacturerId: vehicleManufacturers.id,
      manufacturerName: vehicleManufacturers.name,
      categoryCode: vehicleCategories.code,
      categoryName: vehicleCategories.name,
    })
    .from(vehicleVariants)
    .innerJoin(vehicleGenerations, eq(vehicleGenerations.id, vehicleVariants.generationId))
    .innerJoin(vehicleModels, eq(vehicleModels.id, vehicleGenerations.modelId))
    .innerJoin(vehicleManufacturers, eq(vehicleManufacturers.id, vehicleModels.manufacturerId))
    .innerJoin(vehicleCategories, eq(vehicleCategories.id, vehicleModels.categoryId))
    .where(inArray(vehicleVariants.id, [...new Set(variantIds)]));
  return new Map(
    rows.map((r) => [
      r.variantId,
      { ...r, label: `${r.manufacturerName} ${r.modelName} · ${r.generationName}${r.variantName && r.variantName !== "Standard" ? ` · ${r.variantName}` : ""}` },
    ]),
  );
}

export async function getVariantPath(tx: Executor, variantId: string) {
  const p = (await getVariantPaths(tx, [variantId])).get(variantId);
  if (!p) throw new NotFoundError(msg("Vehicle variant not found."));
  return p;
}

export const manufacturerSchema = z.object({ name: z.string().trim().min(2).max(80), country: optText(60) });
export const modelSchema = z.object({ manufacturerId: z.string().uuid(), categoryCode: z.string().min(2).max(30), name: z.string().trim().min(1).max(80) });
export const generationSchema = z
  .object({ modelId: z.string().uuid(), name: z.string().trim().min(1).max(80), yearFrom: year, yearTo: year, notes: optText(500) })
  .refine((d) => !d.yearFrom || !d.yearTo || d.yearFrom <= d.yearTo, { path: ["yearTo"], message: msg("End year must be after start year.") });
export const variantSchema = z
  .object({
    generationId: z.string().uuid(),
    name: z.string().trim().min(1).max(80),
    engineCode: optText(40),
    engineCc: z.union([z.literal("").transform(() => null), z.coerce.number().int().min(25).max(10000)]).optional().nullable(),
    fuel: optText(20),
    transmission: optText(20),
    yearFrom: year,
    yearTo: year,
    notes: optText(500),
  })
  .refine((d) => !d.yearFrom || !d.yearTo || d.yearFrom <= d.yearTo, { path: ["yearTo"], message: msg("End year must be after start year.") });

/** Tenant-private catalog additions. Global catalog changes go through the platform import. */
export async function createManufacturer(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "catalog.manage");
  const d = parse(manufacturerSchema, input);
  const [dupe] = await tx.select({ id: vehicleManufacturers.id }).from(vehicleManufacturers).where(sql`lower(${vehicleManufacturers.name}) = ${d.name.toLowerCase()}`);
  if (dupe) throw new ConflictError(msg("{name} already exists in the catalog.")).with({ name: d.name });
  const [m] = await tx.insert(vehicleManufacturers).values({ tenantId: ctx.tenantId, name: d.name, country: d.country }).returning();
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "catalog.manufacturer_created", entityType: "vehicle_manufacturer", entityId: m.id, summary: d.name });
  return m;
}

export async function createModel(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "catalog.manage");
  const d = parse(modelSchema, input);
  const [cat] = await tx.select().from(vehicleCategories).where(eq(vehicleCategories.code, d.categoryCode));
  if (!cat) throw new ValidationError(undefined, { categoryCode: [msg("Unknown vehicle category.")] });
  const [mf] = await tx.select({ id: vehicleManufacturers.id }).from(vehicleManufacturers).where(eq(vehicleManufacturers.id, d.manufacturerId));
  if (!mf) throw new NotFoundError(msg("Manufacturer not found."));
  const [dupe] = await tx
    .select({ id: vehicleModels.id })
    .from(vehicleModels)
    .where(and(eq(vehicleModels.manufacturerId, d.manufacturerId), sql`lower(${vehicleModels.name}) = ${d.name.toLowerCase()}`));
  if (dupe) throw new ConflictError(msg("{name} already exists for this manufacturer.")).with({ name: d.name });
  const [m] = await tx.insert(vehicleModels).values({ tenantId: ctx.tenantId, manufacturerId: d.manufacturerId, categoryId: cat.id, name: d.name }).returning();
  // Every model starts with a default generation and variant so fitments can be recorded immediately.
  const [g] = await tx.insert(vehicleGenerations).values({ tenantId: ctx.tenantId, modelId: m.id, name: "All years" }).returning();
  await tx.insert(vehicleVariants).values({ tenantId: ctx.tenantId, generationId: g.id, name: "Standard" });
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "catalog.model_created", entityType: "vehicle_model", entityId: m.id, summary: d.name });
  return m;
}

export async function createGeneration(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "catalog.manage");
  const d = parse(generationSchema, input);
  const [m] = await tx.select({ id: vehicleModels.id }).from(vehicleModels).where(eq(vehicleModels.id, d.modelId));
  if (!m) throw new NotFoundError(msg("Model not found."));
  const [g] = await tx.insert(vehicleGenerations).values({ tenantId: ctx.tenantId, ...d, yearFrom: d.yearFrom ?? null, yearTo: d.yearTo ?? null }).returning();
  await tx.insert(vehicleVariants).values({ tenantId: ctx.tenantId, generationId: g.id, name: "Standard", yearFrom: d.yearFrom ?? null, yearTo: d.yearTo ?? null });
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "catalog.generation_created", entityType: "vehicle_generation", entityId: g.id, summary: d.name });
  return g;
}

export async function createVariant(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "catalog.manage");
  const d = parse(variantSchema, input);
  const [g] = await tx.select({ id: vehicleGenerations.id }).from(vehicleGenerations).where(eq(vehicleGenerations.id, d.generationId));
  if (!g) throw new NotFoundError(msg("Generation not found."));
  const [v] = await tx
    .insert(vehicleVariants)
    .values({ tenantId: ctx.tenantId, ...d, engineCc: d.engineCc ?? null, yearFrom: d.yearFrom ?? null, yearTo: d.yearTo ?? null })
    .returning();
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "catalog.variant_created", entityType: "vehicle_variant", entityId: v.id, summary: d.name });
  return v;
}

export async function addVehicleAlias(tx: Tx, ctx: ServiceContext, modelId: string, alias: string, lang: "en" | "ur" | "roman_ur") {
  assertCan(ctx, "catalog.manage");
  const a = alias.trim();
  if (a.length < 2 || a.length > 80) throw new ValidationError(undefined, { alias: [msg("Alias must be 2–80 characters.")] });
  const [m] = await tx.select({ id: vehicleModels.id }).from(vehicleModels).where(eq(vehicleModels.id, modelId));
  if (!m) throw new NotFoundError(msg("Model not found."));
  await tx.insert(vehicleAliases).values({ tenantId: ctx.tenantId, modelId, alias: a, lang });
}

export async function vehicleTree(tx: Executor) {
  return rowsOf<{
    category: string;
    manufacturer_id: string;
    manufacturer: string;
    model_id: string;
    model: string;
    model_tenant: string | null;
    generations: number;
    variants: number;
    fitments: number;
    aliases: string | null;
  }>(
    await tx.execute(sql`
      select c.name as category, m.id as manufacturer_id, m.name as manufacturer, vm.id as model_id, vm.name as model, vm.tenant_id as model_tenant,
        (select count(*)::int from vehicle_generations g where g.model_id = vm.id) as generations,
        (select count(*)::int from vehicle_variants v join vehicle_generations g on g.id = v.generation_id where g.model_id = vm.id) as variants,
        (select count(*)::int from part_fitments f join vehicle_variants v on v.id = f.variant_id join vehicle_generations g on g.id = v.generation_id where g.model_id = vm.id and f.status <> 'rejected') as fitments,
        (select string_agg(alias, ', ') from vehicle_aliases a where a.model_id = vm.id) as aliases
      from vehicle_models vm
      join vehicle_manufacturers m on m.id = vm.manufacturer_id
      join vehicle_categories c on c.id = vm.category_id
      order by c.name, m.name, vm.name`),
  );
}

export async function getModelDetail(tx: Executor, modelId: string) {
  const [model] = await tx
    .select({ id: vehicleModels.id, name: vehicleModels.name, tenantId: vehicleModels.tenantId, manufacturerName: vehicleManufacturers.name, manufacturerId: vehicleManufacturers.id, categoryName: vehicleCategories.name, categoryCode: vehicleCategories.code })
    .from(vehicleModels)
    .innerJoin(vehicleManufacturers, eq(vehicleManufacturers.id, vehicleModels.manufacturerId))
    .innerJoin(vehicleCategories, eq(vehicleCategories.id, vehicleModels.categoryId))
    .where(eq(vehicleModels.id, modelId));
  if (!model) throw new NotFoundError(msg("Model not found."));
  const generations = await listGenerations(tx, modelId);
  const variants = generations.length
    ? await tx.select().from(vehicleVariants).where(inArray(vehicleVariants.generationId, generations.map((g) => g.id))).orderBy(asc(vehicleVariants.name))
    : [];
  const aliases = await tx.select().from(vehicleAliases).where(eq(vehicleAliases.modelId, modelId));
  return { model, generations: generations.map((g) => ({ ...g, variants: variants.filter((v) => v.generationId === g.id) })), aliases };
}

/* ------------------------------------------------------------------ */
/* Canonical parts                                                     */
/* ------------------------------------------------------------------ */

const aliasList = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? "")
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 80),
  );

export const partSchema = z.object({
  name: z.string().trim().min(2, msg("Enter the canonical part name.")).max(120),
  categoryId: z
    .union([z.literal("").transform(() => null), z.string().uuid()])
    .optional()
    .nullable(),
  description: optText(2000),
  isSafetyCritical: z.boolean().default(false),
  aliasesEn: aliasList,
  aliasesUr: aliasList,
  aliasesRomanUr: aliasList,
});

export async function createPart(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "catalog.manage");
  const d = parse(partSchema, input);
  const [dupe] = await tx.select({ id: parts.id, tenantId: parts.tenantId }).from(parts).where(and(sql`lower(${parts.name}) = ${d.name.toLowerCase()}`, isNull(parts.mergedIntoId)));
  if (dupe) throw new ConflictError(msg("A part named “{name}” already exists. Open it instead of creating a duplicate.")).with({ name: d.name });
  if (d.categoryId) {
    const [c] = await tx.select({ id: partCategories.id }).from(partCategories).where(eq(partCategories.id, d.categoryId));
    if (!c) throw new ValidationError(undefined, { categoryId: [msg("Category not found.")] });
  }
  const [p] = await tx
    .insert(parts)
    .values({ tenantId: ctx.tenantId, name: d.name, categoryId: d.categoryId ?? null, description: d.description, isSafetyCritical: d.isSafetyCritical, createdBy: ctx.userId })
    .returning();
  const aliases = [
    ...d.aliasesEn.map((alias) => ({ alias, lang: "en" as const })),
    ...d.aliasesUr.map((alias) => ({ alias, lang: "ur" as const })),
    ...d.aliasesRomanUr.map((alias) => ({ alias, lang: "roman_ur" as const })),
  ];
  if (aliases.length) await tx.insert(partAliases).values(aliases.map((a) => ({ tenantId: ctx.tenantId, partId: p.id, ...a })));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "catalog.part_created", entityType: "part", entityId: p.id, summary: d.name });
  return p;
}

export async function addPartAlias(tx: Tx, ctx: ServiceContext, partId: string, alias: string, lang: "en" | "ur" | "roman_ur") {
  assertCan(ctx, "catalog.manage");
  const a = alias.trim();
  if (a.length < 2 || a.length > 80) throw new ValidationError(undefined, { alias: [msg("Alias must be 2–80 characters.")] });
  const [p] = await tx.select({ id: parts.id }).from(parts).where(eq(parts.id, partId));
  if (!p) throw new NotFoundError(msg("Part not found."));
  await tx.insert(partAliases).values({ tenantId: ctx.tenantId, partId, alias: a, lang });
}

export const identifierSchema = z.object({
  partId: z.string().uuid(),
  kind: z.enum(["oem", "aftermarket", "supersession"]),
  number: z.string().trim().min(2, msg("Enter the part number.")).max(64),
  brandId: z
    .union([z.literal("").transform(() => null), z.string().uuid()])
    .optional()
    .nullable(),
  brandName: optText(80),
  notes: optText(300),
});

export async function addIdentifier(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "catalog.manage");
  const d = parse(identifierSchema, input);
  const [p] = await tx.select({ id: parts.id }).from(parts).where(eq(parts.id, d.partId));
  if (!p) throw new NotFoundError(msg("Part not found."));
  let brandId = d.brandId ?? null;
  if (!brandId && d.brandName) {
    const [b] = await tx.select({ id: partBrands.id }).from(partBrands).where(sql`lower(${partBrands.name}) = ${d.brandName.toLowerCase()}`).limit(1);
    brandId = b ? b.id : (await tx.insert(partBrands).values({ tenantId: ctx.tenantId, name: d.brandName, isOem: d.kind === "oem" }).returning({ id: partBrands.id }))[0].id;
  }
  const normalized = normalizePartNumber(d.number);
  const [existing] = await tx
    .select({ id: partIdentifiers.id, partId: partIdentifiers.partId })
    .from(partIdentifiers)
    .where(and(eq(partIdentifiers.normalizedNumber, normalized), brandId ? eq(partIdentifiers.brandId, brandId) : isNull(partIdentifiers.brandId)));
  if (existing) throw new ConflictError(existing.partId === d.partId ? msg("This number is already recorded for this part.") : msg("This number is already linked to a different part. Review before linking it again."));
  const [idf] = await tx
    .insert(partIdentifiers)
    .values({ tenantId: ctx.tenantId, partId: d.partId, brandId, kind: d.kind, number: d.number, normalizedNumber: normalized, notes: d.notes })
    .returning();
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "catalog.identifier_added", entityType: "part", entityId: d.partId, summary: `${d.kind} ${d.number}` });
  return idf;
}

export async function addEquivalence(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "fitment.review");
  const d = parse(
    z.object({
      identifierAId: z.string().uuid(),
      identifierBId: z.string().uuid(),
      kind: z.enum(["same_part_number", "verified_equivalent", "conditional", "unverified_alternative"]),
      notes: optText(500),
    }),
    input,
  );
  if (d.identifierAId === d.identifierBId) throw new ValidationError(msg("Choose two different part numbers."));
  const ids = await tx.select({ id: partIdentifiers.id }).from(partIdentifiers).where(inArray(partIdentifiers.id, [d.identifierAId, d.identifierBId]));
  if (ids.length !== 2) throw new NotFoundError(msg("Part number not found."));
  if (d.kind === "verified_equivalent" && !d.notes) throw new ValidationError(msg("Describe the evidence for a verified equivalence."), { notes: [msg("Required for verified equivalences.")] });
  await tx.insert(partEquivalences).values({ tenantId: ctx.tenantId, ...d, createdBy: ctx.userId });
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "catalog.equivalence_added", entityType: "part_equivalence", summary: d.kind });
}

/**
 * Merge a duplicate tenant-private part into another part: products, fitments,
 * aliases and identifiers move to the target; the source is kept (inactive)
 * with merged_into_id so references and history remain traceable.
 */
export async function mergeParts(tx: Tx, ctx: ServiceContext, sourceId: string, targetId: string) {
  assertCan(ctx, "catalog.manage");
  if (sourceId === targetId) throw new ValidationError(msg("Choose a different part to merge into."));
  const [source] = await tx.select().from(parts).where(eq(parts.id, sourceId));
  const [target] = await tx.select().from(parts).where(eq(parts.id, targetId));
  if (!source || !target) throw new NotFoundError(msg("Part not found."));
  if (source.tenantId !== ctx.tenantId) throw new ConflictError(msg("Only your business's own catalog parts can be merged. Report duplicates in the shared catalog instead."));
  if (target.mergedIntoId) throw new ConflictError(msg("The target part was itself merged; choose the surviving part."));
  await tx.update(products).set({ partId: targetId }).where(and(eq(products.tenantId, ctx.tenantId), eq(products.partId, sourceId)));
  await tx.update(partFitments).set({ partId: targetId }).where(and(eq(partFitments.tenantId, ctx.tenantId), eq(partFitments.partId, sourceId)));
  await tx.update(partAliases).set({ partId: targetId }).where(and(eq(partAliases.tenantId, ctx.tenantId), eq(partAliases.partId, sourceId)));
  await tx.update(partIdentifiers).set({ partId: targetId }).where(and(eq(partIdentifiers.tenantId, ctx.tenantId), eq(partIdentifiers.partId, sourceId)));
  await tx.insert(partAliases).values({ tenantId: ctx.tenantId, partId: targetId, alias: source.name, lang: "en" });
  await tx.update(parts).set({ mergedIntoId: targetId, isActive: false }).where(eq(parts.id, sourceId));
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "catalog.parts_merged", entityType: "part", entityId: targetId, summary: `${source.name} → ${target.name}`, data: { sourceId, targetId } });
}

export async function listPartCategories(tx: Executor) {
  return tx.select({ id: partCategories.id, name: partCategories.name, parentId: partCategories.parentId }).from(partCategories).orderBy(asc(partCategories.name));
}

export async function listParts(tx: Executor, opts: { categoryId?: string; q?: string; limit?: number }) {
  const q = opts.q?.trim();
  return rowsOf<{ id: string; name: string; category: string | null; is_safety_critical: boolean; tenant_id: string | null; aliases: string | null; identifiers: number; fitments: number; products: number }>(
    await tx.execute(sql`
      select p.id, p.name, c.name as category, p.is_safety_critical, p.tenant_id,
        (select string_agg(alias, ', ') from part_aliases a where a.part_id = p.id) as aliases,
        (select count(*)::int from part_identifiers i where i.part_id = p.id) as identifiers,
        (select count(*)::int from part_fitments f where f.part_id = p.id and f.status <> 'rejected') as fitments,
        (select count(*)::int from products pr where pr.part_id = p.id) as products
      from parts p left join part_categories c on c.id = p.category_id
      where p.merged_into_id is null and p.is_active
        ${opts.categoryId ? sql`and p.category_id = ${opts.categoryId}` : sql``}
        ${q ? sql`and (p.name ilike ${"%" + q + "%"} or exists (select 1 from part_aliases a where a.part_id = p.id and a.alias ilike ${"%" + q + "%"}))` : sql``}
      order by c.name nulls last, p.name
      limit ${opts.limit ?? 300}`),
  );
}

/** A canonical part with its names, numbers, cross-references and this business's products. */
export async function getPartDetail(tx: Executor, ctx: ServiceContext, partId: string) {
  const [part] = await tx
    .select({ id: parts.id, name: parts.name, description: parts.description, isSafetyCritical: parts.isSafetyCritical, tenantId: parts.tenantId, mergedIntoId: parts.mergedIntoId, categoryName: partCategories.name })
    .from(parts)
    .leftJoin(partCategories, eq(partCategories.id, parts.categoryId))
    .where(eq(parts.id, partId));
  if (!part) throw new NotFoundError(msg("Part not found."));
  const aliases = await tx.select({ id: partAliases.id, alias: partAliases.alias, lang: partAliases.lang }).from(partAliases).where(eq(partAliases.partId, partId)).orderBy(asc(partAliases.alias));
  const identifiers = await tx
    .select({ id: partIdentifiers.id, kind: partIdentifiers.kind, number: partIdentifiers.number, brandName: partBrands.name, notes: partIdentifiers.notes, tenantId: partIdentifiers.tenantId })
    .from(partIdentifiers)
    .leftJoin(partBrands, eq(partBrands.id, partIdentifiers.brandId))
    .where(eq(partIdentifiers.partId, partId))
    .orderBy(asc(partIdentifiers.kind), asc(partIdentifiers.number));
  const equivalences = identifiers.length
    ? rowsOf<{ id: string; kind: string; notes: string | null; a_number: string; b_number: string; b_part_id: string; b_part_name: string; a_part_id: string; a_part_name: string }>(
        await tx.execute(sql`
          select e.id, e.kind, e.notes, ia.number as a_number, ib.number as b_number,
            pa.id as a_part_id, pa.name as a_part_name, pb.id as b_part_id, pb.name as b_part_name
          from part_equivalences e
          join part_identifiers ia on ia.id = e.identifier_a_id join parts pa on pa.id = ia.part_id
          join part_identifiers ib on ib.id = e.identifier_b_id join parts pb on pb.id = ib.part_id
          where ia.part_id = ${partId} or ib.part_id = ${partId}`),
      )
    : [];
  const productRows = rowsOf<{ id: string; sku: string; name: string; brand: string | null; retail_price: string; on_hand: number }>(
    await tx.execute(sql`
      select p.id, p.sku, p.name, b.name as brand, p.retail_price,
        (select coalesce(sum(qty_on_hand),0)::int from inventory_balances ib where ib.product_id = p.id) as on_hand
      from products p left join part_brands b on b.id = p.brand_id
      where p.tenant_id = ${ctx.tenantId} and p.part_id = ${partId} and p.is_active
      order by p.name`),
  );
  return { part, aliases, identifiers, equivalences, products: productRows, isOwn: part.tenantId === ctx.tenantId };
}

/** Every vehicle variant as a flat, labelled option list (for pickers). */
export async function listVariantOptions(tx: Executor, modelId?: string) {
  const rows = rowsOf<{ id: string; model_id: string; label: string; category: string }>(
    await tx.execute(sql`
      select v.id, vm.id as model_id, c.name as category,
        m.name || ' ' || vm.name || ' · ' || g.name || case when v.name <> 'Standard' then ' · ' || v.name else '' end
          || case when coalesce(v.year_from, g.year_from) is not null then ' (' || coalesce(v.year_from, g.year_from)::text || '–' || coalesce(coalesce(v.year_to, g.year_to)::text, 'now') || ')' else '' end as label
      from vehicle_variants v
      join vehicle_generations g on g.id = v.generation_id
      join vehicle_models vm on vm.id = g.model_id
      join vehicle_manufacturers m on m.id = vm.manufacturer_id
      join vehicle_categories c on c.id = vm.category_id
      ${modelId ? sql`where vm.id = ${modelId}` : sql``}
      order by c.name, m.name, vm.name, g.year_from nulls first, v.name
      limit 5000`),
  );
  return rows;
}
