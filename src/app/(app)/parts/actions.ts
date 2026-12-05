"use server";

import type { ActionState } from "@/server/action";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";
import { bool, str, tenantAction } from "@/server/tenant-action";
import { addIdentifier, addPartAlias, addVehicleAlias, createGeneration, createManufacturer, createModel, createPart, createVariant, addEquivalence } from "@/server/modules/catalog/service";
import { addEvidence, createFitment, disputeFitment, resolveDispute, reviewFitment, type ReviewAction } from "@/server/modules/catalog/fitment";

type Lang = "en" | "ur" | "roman_ur";
const lang = (form: FormData): Lang => (["en", "ur", "roman_ur"].includes(String(form.get("lang"))) ? (String(form.get("lang")) as Lang) : "en");

export async function createPartAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("catalog.manage", async (tx, ctx) => {
    const p = await createPart(tx, ctx, {
      name: form.get("name"),
      categoryId: str(form, "categoryId") ?? "",
      description: str(form, "description") ?? null,
      isSafetyCritical: bool(form, "isSafetyCritical"),
      aliasesEn: str(form, "aliasesEn"),
      aliasesUr: str(form, "aliasesUr"),
      aliasesRomanUr: str(form, "aliasesRomanUr"),
    });
    return { redirect: `/parts/${p.id}?created=1` };
  });
}

export async function addPartAliasAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("catalog.manage", async (tx, ctx) => {
    await addPartAlias(tx, ctx, String(form.get("partId")), String(form.get("alias") ?? ""), lang(form));
    return { message: msg("Alias added.") };
  });
}

export async function addIdentifierAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("catalog.manage", async (tx, ctx) => {
    await addIdentifier(tx, ctx, { partId: form.get("partId"), kind: form.get("kind"), number: form.get("number"), brandName: str(form, "brandName") ?? null, notes: str(form, "notes") ?? null });
    return { message: msg("Part number added.") };
  });
}

export async function addEquivalenceAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("fitment.review", async (tx, ctx) => {
    await addEquivalence(tx, ctx, { identifierAId: form.get("identifierAId"), identifierBId: form.get("identifierBId"), kind: form.get("kind"), notes: str(form, "notes") ?? null });
    return { message: msg("Cross-reference recorded.") };
  });
}

export async function createManufacturerAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("catalog.manage", async (tx, ctx) => {
    const m = await createManufacturer(tx, ctx, { name: form.get("name"), country: str(form, "country") ?? null });
    const t = await getT();
    return { message: t("{name} added. Now add its models.", { name: m.name }) };
  });
}

export async function createModelAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("catalog.manage", async (tx, ctx) => {
    const m = await createModel(tx, ctx, { manufacturerId: form.get("manufacturerId"), categoryCode: form.get("categoryCode"), name: form.get("name") });
    return { redirect: `/parts/vehicles/${m.id}?created=1` };
  });
}

export async function createGenerationAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("catalog.manage", async (tx, ctx) => {
    await createGeneration(tx, ctx, { modelId: form.get("modelId"), name: form.get("name"), yearFrom: str(form, "yearFrom") ?? "", yearTo: str(form, "yearTo") ?? "", notes: str(form, "notes") ?? null });
    return { message: msg("Generation added.") };
  });
}

export async function createVariantAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("catalog.manage", async (tx, ctx) => {
    await createVariant(tx, ctx, {
      generationId: form.get("generationId"),
      name: form.get("name"),
      engineCode: str(form, "engineCode") ?? null,
      engineCc: str(form, "engineCc") ?? "",
      fuel: str(form, "fuel") ?? null,
      transmission: str(form, "transmission") ?? null,
      yearFrom: str(form, "yearFrom") ?? "",
      yearTo: str(form, "yearTo") ?? "",
    });
    return { message: msg("Variant added.") };
  });
}

export async function addVehicleAliasAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("catalog.manage", async (tx, ctx) => {
    await addVehicleAlias(tx, ctx, String(form.get("modelId")), String(form.get("alias") ?? ""), lang(form));
    return { message: msg("Alias added.") };
  });
}

export async function createFitmentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("fitment.submit", async (tx, ctx) => {
    const kind = str(form, "evidenceKind");
    const f = await createFitment(tx, ctx, {
      partId: form.get("partId"),
      variantId: form.get("variantId"),
      yearFrom: str(form, "yearFrom") ?? "",
      yearTo: str(form, "yearTo") ?? "",
      engineCode: str(form, "engineCode") ?? null,
      identifierId: str(form, "identifierId") ?? "",
      fitmentType: form.get("fitmentType"),
      conditions: str(form, "conditions") ?? null,
      notes: str(form, "notes") ?? null,
      evidence: kind ? { kind, description: form.get("evidenceDescription"), reference: str(form, "evidenceReference") ?? null } : undefined,
    });
    return { redirect: `/parts/fitment/${f.id}?created=1` };
  });
}

export async function addEvidenceAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("fitment.submit", async (tx, ctx) => {
    await addEvidence(tx, ctx, String(form.get("fitmentId")), { kind: form.get("kind"), description: form.get("description"), reference: str(form, "reference") ?? null });
    return { message: msg("Evidence added.") };
  });
}

export async function reviewFitmentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("fitment.review", async (tx, ctx) => {
    const action = String(form.get("decision")) as ReviewAction;
    await reviewFitment(tx, ctx, String(form.get("fitmentId")), action, String(form.get("note") ?? ""));
    return { message: msg("Status updated.") };
  });
}

export async function disputeFitmentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("fitment.submit", async (tx, ctx) => {
    await disputeFitment(tx, ctx, String(form.get("fitmentId")), { reason: form.get("reason"), details: form.get("details") });
    return { message: msg("Problem reported. Reviewers have been notified.") };
  });
}

export async function resolveDisputeAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("fitment.review", async (tx, ctx) => {
    const outcome = form.get("outcome") === "upheld" ? "upheld" : "dismissed";
    await resolveDispute(tx, ctx, String(form.get("disputeId")), outcome, String(form.get("note") ?? ""));
    return { message: outcome === "upheld" ? msg("Dispute upheld — the mapping is now rejected.") : msg("Dispute dismissed.") };
  });
}
