import "server-only";
import { msg } from "@/i18n/msg";
import { sql } from "drizzle-orm";
import { rowsOf, type Executor } from "@/db/client";
import { normalizePartNumber, normalizeText } from "@/lib/text";
import type { ServiceContext } from "@/server/authz";
import { can } from "@/server/authz";
import { getVariantPaths } from "./service";

/* ------------------------------------------------------------------ */
/* Query interpretation (deterministic, no LLM)                        */
/* ------------------------------------------------------------------ */

export type VehicleMatch = { modelId: string; manufacturer: string; model: string; category: string; score: number };

type ModelIndexRow = { model_id: string; manufacturer: string; model: string; category: string; aliases: string | null };

/** Load the visible vehicle model index (catalog is small; cached per request by callers). */
export async function loadModelIndex(tx: Executor): Promise<ModelIndexRow[]> {
  return rowsOf<ModelIndexRow>(
    await tx.execute(sql`
      select vm.id as model_id, m.name as manufacturer, vm.name as model, c.code as category,
        (select string_agg(alias, '|') from vehicle_aliases a where a.model_id = vm.id) as aliases
      from vehicle_models vm join vehicle_manufacturers m on m.id = vm.manufacturer_id join vehicle_categories c on c.id = vm.category_id`),
  );
}

const compact = (s: string) => normalizeText(s).replace(/\s+/g, "");

/**
 * Find vehicle models mentioned in free text. Matches model names and aliases
 * as whole tokens or compacted ("cg 125" == "cg125"); a matching manufacturer
 * name boosts the score.
 */
export function matchVehicles(text: string, index: ModelIndexRow[]): VehicleMatch[] {
  const norm = normalizeText(text);
  const tokens = norm.split(" ");
  const compactText = compact(text);
  const out: VehicleMatch[] = [];
  for (const row of index) {
    const names = [row.model, ...(row.aliases ? row.aliases.split("|") : [])];
    let score = 0;
    for (const n of names) {
      const nn = normalizeText(n);
      const cn = compact(n);
      if (!nn) continue;
      const tokenHit = nn.includes(" ") ? ` ${norm} `.includes(` ${nn} `) : tokens.includes(nn);
      const compactHit = cn.length >= 4 && compactText.includes(cn);
      if (tokenHit || compactHit) score = Math.max(score, 0.6 + Math.min(cn.length, 10) / 50);
    }
    if (score === 0) continue;
    if (tokens.includes(normalizeText(row.manufacturer))) score += 0.3;
    out.push({ modelId: row.model_id, manufacturer: row.manufacturer, model: row.model, category: row.category, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function extractYear(text: string): number | null {
  const m = text.match(/\b(19[5-9]\d|20\d\d)\b/);
  return m ? Number(m[1]) : null;
}

/** Remove vehicle words and year from text to leave the part phrase. */
export function stripVehicleAndYear(text: string, vehicle: VehicleMatch | undefined, index: ModelIndexRow[]): string {
  let t = ` ${normalizeText(text)} `;
  t = t.replace(/\b(19[5-9]\d|20\d\d)\b/g, " ");
  if (vehicle) {
    const row = index.find((r) => r.model_id === vehicle.modelId);
    const names = [vehicle.manufacturer, vehicle.model, ...(row?.aliases ? row.aliases.split("|") : [])];
    for (const n of names) t = t.replace(new RegExp(`\\b${escapeRe(normalizeText(n))}\\b`, "g"), " ");
    // compacted model names like "cg125" vs "cg 125"
    const cm = compact(vehicle.model);
    t = t.replace(new RegExp(`\\b${escapeRe(cm.replace(/(\d+)$/, " $1"))}\\b`, "g"), " ");
  }
  return t
    .replace(/\b(for|of|ka|ki|ke|the|a|an|fit|fits|fitting|which|what|show|me|compatible|parts?|my|in|on)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

export type PartHit = { id: string; name: string; category: string | null; matched: string; score: number; is_safety_critical: boolean };

/** Fuzzy canonical-part search across names and English/Urdu/Roman Urdu aliases (pg_trgm). */
export async function searchParts(tx: Executor, q: string, limit = 10): Promise<PartHit[]> {
  const term = normalizeText(q);
  if (term.length < 2) return [];
  return rowsOf<PartHit>(
    await tx.execute(sql`
      with candidates as (
        select p.id, p.name as matched, similarity(lower(p.name), ${term}) as s, word_similarity(${term}, lower(p.name)) as ws
        from parts p where p.merged_into_id is null and p.is_active
          and (lower(p.name) % ${term} or lower(p.name) like ${"%" + term + "%"} or ${term} <% lower(p.name))
        union all
        select a.part_id, a.alias, similarity(lower(a.alias), ${term}), word_similarity(${term}, lower(a.alias))
        from part_aliases a
        where lower(a.alias) % ${term} or lower(a.alias) like ${"%" + term + "%"} or ${term} <% lower(a.alias)
      ), best as (
        select distinct on (id) id, matched, greatest(s, ws) as score from candidates order by id, greatest(s, ws) desc
      )
      select p.id, p.name, c.name as category, b.matched, b.score::float as score, p.is_safety_critical
      from best b join parts p on p.id = b.id left join part_categories c on c.id = p.category_id
      where p.merged_into_id is null
      order by b.score desc, p.name
      limit ${limit}`),
  );
}

export type IdentifierHit = { identifier_id: string; part_id: string; part_name: string; number: string; kind: string; brand: string | null; exact: boolean };

export async function searchIdentifiers(tx: Executor, q: string, limit = 10): Promise<IdentifierHit[]> {
  const norm = normalizePartNumber(q);
  if (norm.length < 3 || !/\d/.test(norm)) return [];
  return rowsOf<IdentifierHit>(
    await tx.execute(sql`
      select i.id as identifier_id, i.part_id, p.name as part_name, i.number, i.kind, b.name as brand, (i.normalized_number = ${norm}) as exact
      from part_identifiers i join parts p on p.id = i.part_id left join part_brands b on b.id = i.brand_id
      where i.normalized_number = ${norm} or i.normalized_number like ${norm + "%"} or i.normalized_number % ${norm}
      order by (i.normalized_number = ${norm}) desc, similarity(i.normalized_number, ${norm}) desc
      limit ${limit}`),
  );
}

export type ProductHit = { id: string; sku: string; name: string; barcode: string | null; oem_number: string | null; brand: string | null; retail_price: string; on_hand: number; part_id: string | null };

export async function searchProducts(tx: Executor, ctx: ServiceContext, q: string, limit = 10): Promise<ProductHit[]> {
  const term = q.trim();
  if (term.length < 2) return [];
  const norm = normalizePartNumber(term);
  return rowsOf<ProductHit>(
    await tx.execute(sql`
      select p.id, p.sku, p.name, p.barcode, p.oem_number, b.name as brand, p.retail_price, p.part_id,
        (select coalesce(sum(qty_on_hand),0)::int from inventory_balances ib where ib.product_id = p.id) as on_hand
      from products p left join part_brands b on b.id = p.brand_id
      where p.tenant_id = ${ctx.tenantId} and p.is_active and (
        lower(p.sku) = lower(${term}) or p.barcode = ${term}
        or (${norm.length >= 3} and (p.normalized_oem = ${norm} or p.normalized_aftermarket = ${norm} or p.normalized_oem like ${norm + "%"}))
        or lower(p.name) like ${"%" + term.toLowerCase() + "%"} or lower(p.sku) like ${"%" + term.toLowerCase() + "%"}
        or lower(p.name) % lower(${term})
      )
      order by (lower(p.sku) = lower(${term}) or p.barcode = ${term}) desc, similarity(lower(p.name), lower(${term})) desc
      limit ${limit}`),
  );
}

export type VehicleHit = { model_id: string; manufacturer: string; model: string; category: string };

export async function searchVehicles(tx: Executor, q: string, limit = 8): Promise<VehicleHit[]> {
  const index = await loadModelIndex(tx);
  const matches = matchVehicles(q, index);
  if (matches.length) return matches.slice(0, limit).map((m) => ({ model_id: m.modelId, manufacturer: m.manufacturer, model: m.model, category: m.category }));
  const term = normalizeText(q);
  if (term.length < 2) return [];
  return rowsOf<VehicleHit>(
    await tx.execute(sql`
      select vm.id as model_id, m.name as manufacturer, vm.name as model, c.code as category
      from vehicle_models vm join vehicle_manufacturers m on m.id = vm.manufacturer_id join vehicle_categories c on c.id = vm.category_id
      where lower(m.name || ' ' || vm.name) % ${term} or lower(vm.name) % ${term} or lower(m.name || ' ' || vm.name) like ${"%" + term + "%"}
        or exists (select 1 from vehicle_aliases a where a.model_id = vm.id and lower(a.alias) % ${term})
      order by similarity(lower(m.name || ' ' || vm.name), ${term}) desc
      limit ${limit}`),
  );
}

/* ------------------------------------------------------------------ */
/* Compatibility lookup                                                */
/* ------------------------------------------------------------------ */

export type MatchTier = "same_part_number" | "verified_fit" | "conditional" | "unverified" | "disputed";

export const MATCH_TIER_LABEL: Record<MatchTier, string> = {
  same_part_number: msg("Same part number"),
  verified_fit: msg("Verified fit"),
  conditional: msg("Conditional fit"),
  unverified: msg("Unverified — check before selling"),
  disputed: msg("Disputed"),
};

export type FitmentResult = {
  fitmentId: string;
  partId: string;
  partName: string;
  category: string | null;
  isSafetyCritical: boolean;
  status: string;
  fitmentType: string;
  yearFrom: number | null;
  yearTo: number | null;
  engineCode: string | null;
  conditions: string | null;
  identifierNumber: string | null;
  identifierNormalized: string | null;
  brand: string | null;
  evidence: number;
  isShared: boolean;
  vehicle: string;
  variantId: string;
  products: Array<{
    id: string;
    sku: string;
    name: string;
    brand: string | null;
    grade: string;
    retailPrice: string;
    wholesalePrice: string | null;
    costPrice: string | null;
    onHand: number;
    lastPurchaseCost: string | null;
    lastSupplier: string | null;
    tier: MatchTier;
  }>;
};

export function tierFor(f: { status: string; fitmentType: string; identifierNormalized: string | null }, p: { normalizedOem: string | null; normalizedAftermarket: string | null }): MatchTier {
  if (f.status === "disputed") return "disputed";
  if (f.identifierNormalized && (p.normalizedOem === f.identifierNormalized || p.normalizedAftermarket === f.identifierNormalized)) return "same_part_number";
  if (f.status === "verified" && f.fitmentType === "direct") return "verified_fit";
  if (f.fitmentType === "conditional" || f.fitmentType === "requires_modification") return "conditional";
  return "unverified";
}

/**
 * Compatible parts and in-stock products for a vehicle model (optionally a
 * specific variant and year). Rejected mappings are excluded unless asked for.
 */
export async function compatibilityForVehicle(
  tx: Executor,
  ctx: ServiceContext,
  opts: { modelId?: string; variantId?: string; year?: number | null; partIds?: string[]; includeRejected?: boolean; categoryId?: string },
): Promise<FitmentResult[]> {
  if (!opts.modelId && !opts.variantId) return [];
  const year = opts.year ?? null;
  const partFilter = opts.partIds && opts.partIds.length ? sql`and f.part_id::text = any(string_to_array(${opts.partIds.join(",")}, ','))` : sql``;
  const rows = rowsOf<{
    fitment_id: string;
    part_id: string;
    part_name: string;
    category: string | null;
    is_safety_critical: boolean;
    status: string;
    fitment_type: string;
    year_from: number | null;
    year_to: number | null;
    engine_code: string | null;
    conditions: string | null;
    identifier_number: string | null;
    identifier_normalized: string | null;
    brand: string | null;
    evidence: number;
    tenant_id: string | null;
    variant_id: string;
  }>(
    await tx.execute(sql`
      select f.id as fitment_id, f.part_id, p.name as part_name, c.name as category, p.is_safety_critical, f.status, f.fitment_type,
        f.year_from, f.year_to, f.engine_code, f.conditions, i.number as identifier_number, i.normalized_number as identifier_normalized,
        b.name as brand, f.tenant_id, f.variant_id,
        (select count(*)::int from fitment_evidence e where e.fitment_id = f.id) as evidence
      from part_fitments f
      join parts p on p.id = f.part_id
      left join part_categories c on c.id = p.category_id
      left join part_identifiers i on i.id = f.identifier_id
      left join part_brands b on b.id = f.brand_id
      join vehicle_variants v on v.id = f.variant_id
      join vehicle_generations g on g.id = v.generation_id
      where ${opts.variantId ? sql`f.variant_id = ${opts.variantId}` : sql`g.model_id = ${opts.modelId!}`}
        ${opts.includeRejected ? sql`` : sql`and f.status <> 'rejected'`}
        ${opts.categoryId ? sql`and p.category_id = ${opts.categoryId}` : sql``}
        ${partFilter}
        ${
          year !== null
            ? sql`and (f.year_from is null or f.year_from <= ${year}) and (f.year_to is null or f.year_to >= ${year})
                  and (g.year_from is null or g.year_from <= ${year}) and (g.year_to is null or g.year_to >= ${year})
                  and (v.year_from is null or v.year_from <= ${year}) and (v.year_to is null or v.year_to >= ${year})`
            : sql``
        }
      order by c.name nulls last, p.name,
        case f.status when 'verified' then 0 when 'reviewed' then 1 when 'unverified' then 2 when 'disputed' then 3 else 4 end
      limit 300`),
  );
  if (rows.length === 0) return [];
  const partIds = [...new Set(rows.map((r) => r.part_id))];
  const prods = rowsOf<{
    id: string;
    sku: string;
    name: string;
    brand: string | null;
    grade: string;
    retail_price: string;
    wholesale_price: string | null;
    cost_price: string;
    on_hand: number;
    part_id: string;
    normalized_oem: string | null;
    normalized_aftermarket: string | null;
    last_cost: string | null;
    last_supplier: string | null;
  }>(
    await tx.execute(sql`
      select p.id, p.sku, p.name, b.name as brand, p.grade, p.retail_price, p.wholesale_price, p.cost_price, p.part_id, p.normalized_oem, p.normalized_aftermarket,
        (select coalesce(sum(qty_on_hand),0)::int from inventory_balances ib where ib.product_id = p.id) as on_hand,
        lp.unit_cost as last_cost, lp.supplier as last_supplier
      from products p
      left join part_brands b on b.id = p.brand_id
      left join lateral (
        select gri.unit_cost, s.name as supplier from goods_receipt_items gri
        join goods_receipts gr on gr.id = gri.goods_receipt_id join suppliers s on s.id = gr.supplier_id
        where gri.product_id = p.id order by gr.received_at desc limit 1
      ) lp on true
      where p.tenant_id = ${ctx.tenantId} and p.is_active and p.part_id::text = any(string_to_array(${partIds.join(",")}, ','))
      order by on_hand desc, p.retail_price`),
  );
  const paths = await getVariantPaths(tx, rows.map((r) => r.variant_id));
  const showCost = can(ctx, "products.view_cost");
  return rows.map((r) => ({
    fitmentId: r.fitment_id,
    partId: r.part_id,
    partName: r.part_name,
    category: r.category,
    isSafetyCritical: r.is_safety_critical,
    status: r.status,
    fitmentType: r.fitment_type,
    yearFrom: r.year_from,
    yearTo: r.year_to,
    engineCode: r.engine_code,
    conditions: r.conditions,
    identifierNumber: r.identifier_number,
    identifierNormalized: r.identifier_normalized,
    brand: r.brand,
    evidence: r.evidence,
    isShared: r.tenant_id === null,
    variantId: r.variant_id,
    vehicle: paths.get(r.variant_id)?.label ?? "",
    products: prods
      .filter((p) => p.part_id === r.part_id)
      .map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        brand: p.brand,
        grade: p.grade,
        retailPrice: p.retail_price,
        wholesalePrice: p.wholesale_price,
        costPrice: showCost ? p.cost_price : null,
        onHand: Number(p.on_hand),
        lastPurchaseCost: showCost ? p.last_cost : null,
        lastSupplier: p.last_supplier,
        tier: tierFor(
          { status: r.status, fitmentType: r.fitment_type, identifierNormalized: r.identifier_normalized },
          { normalizedOem: p.normalized_oem, normalizedAftermarket: p.normalized_aftermarket },
        ),
      })),
  }));
}

/** One-box search used by the Parts Intelligence page and global search. */
export async function intelligenceSearch(tx: Executor, ctx: ServiceContext, q: string) {
  const index = await loadModelIndex(tx);
  const vehicles = matchVehicles(q, index);
  const year = extractYear(q);
  const vehicle = vehicles[0];
  const partPhrase = stripVehicleAndYear(q, vehicle, index);
  const identifiers = await searchIdentifiers(tx, q);
  const productsHits = await searchProducts(tx, ctx, q);
  const partHits = partPhrase.length >= 2 ? await searchParts(tx, partPhrase) : ([] as PartHit[]);
  let compatibility: FitmentResult[] = [];
  if (vehicle) {
    const partIds = partHits.filter((p) => p.score >= 0.3).map((p) => p.id);
    if (partPhrase.length < 2 || partIds.length) {
      compatibility = await compatibilityForVehicle(tx, ctx, { modelId: vehicle.modelId, year, partIds: partPhrase.length >= 2 ? partIds : undefined });
    }
  }
  return { interpretation: { vehicle, year, partPhrase }, vehicles: vehicles.slice(0, 5), identifiers, products: productsHits, parts: partHits, compatibility };
}
