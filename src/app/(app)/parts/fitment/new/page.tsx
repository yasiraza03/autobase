import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { FilterSelect } from "@/components/ui/filter-select";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Notice, PageHeader } from "@/components/ui/misc";
import { EVIDENCE_LABELS, FITMENT_TYPE_LABELS } from "@/components/domain/labels";
import { requireTenant } from "@/server/context";
import { getPartDetail, listParts, listVariantOptions } from "@/server/modules/catalog/service";
import { createFitmentAction } from "../../actions";

export const metadata: Metadata = { title: "Add fitment" };

export default async function NewFitmentPage({ searchParams }: PageProps<"/parts/fitment/new">) {
  const ctx = await requireTenant("fitment.submit");
  const sp = await searchParams;
  const partId = typeof sp.partId === "string" ? sp.partId : "";
  const modelId = typeof sp.model === "string" ? sp.model : "";
  const data = await pageData(ctx, async (tx) => ({
    parts: await listParts(tx, { limit: 3000 }),
    variants: await listVariantOptions(tx, modelId || undefined),
    identifiers: partId ? (await getPartDetail(tx, ctx, partId)).identifiers : [],
  }));
  const variantOptions = data.variants.map((v) => ({ value: v.id, label: v.label, group: v.category }));
  return (
    <div className="max-w-3xl">
      <PageHeader crumbs={[{ href: "/parts/fitment", label: "Fitment review" }, { label: "Add fitment" }]} title="Record a fitment" description="Record that a part fits a vehicle. It starts as unverified and only becomes verified after evidence and review." />
      <div className="mb-4"><Notice tone="info">Only record what you&apos;ve confirmed — from the OEM number, the supplier&apos;s catalog or fitting it on a vehicle. Customers and staff rely on this when selling.</Notice></div>
      <ActionForm action={createFitmentAction} className="space-y-6">
        <Card>
          <CardHeader title="Part and vehicle" />
          <CardBody className="grid gap-4">
            <Field label="Part" name="partId" required htmlFor="partId">
              <FilterSelect id="partId" name="partId" required defaultValue={partId} placeholder="Filter parts…" options={data.parts.map((p) => ({ value: p.id, label: p.name, group: p.category ?? "Uncategorised" }))} />
            </Field>
            <Field label="Vehicle" name="variantId" required htmlFor="variantId" hint={modelId ? "Showing variants of the selected model only." : "Type a make, model or year to narrow the list."}>
              <FilterSelect id="variantId" name="variantId" required defaultValue={data.variants.length === 1 ? data.variants[0].id : undefined} placeholder="e.g. honda cd 70" options={variantOptions} />
            </Field>
            {data.identifiers.length ? (
              <Field label="Specific part number" name="identifierId" hint="Optional. Products with this exact number are shown as “Same part number”.">
                <Select id="identifierId" name="identifierId"><option value="">Any number of this part</option>{data.identifiers.map((i) => <option key={i.id} value={i.id}>{i.number} · {i.kind.toUpperCase()}{i.brandName ? ` · ${i.brandName}` : ""}</option>)}</Select>
              </Field>
            ) : null}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Fit" />
          <CardBody className="grid gap-4 sm:grid-cols-3">
            <Field label="Type" name="fitmentType" className="sm:col-span-3">
              <Select id="fitmentType" name="fitmentType" defaultValue="direct">{Object.entries(FITMENT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
            </Field>
            <Field label="From year" name="yearFrom"><Input id="yearFrom" name="yearFrom" type="number" min={1950} max={2100} /></Field>
            <Field label="To year" name="yearTo"><Input id="yearTo" name="yearTo" type="number" min={1950} max={2100} /></Field>
            <Field label="Engine code" name="engineCode"><Input id="engineCode" name="engineCode" /></Field>
            <Field label="Conditions" name="conditions" hint="Required for a conditional fit (e.g. “Only with drum brakes”)." className="sm:col-span-3"><Input id="conditions" name="conditions" /></Field>
            <Field label="Notes" name="notes" className="sm:col-span-3"><Textarea id="notes" name="notes" rows={2} /></Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Evidence (optional)" description="Adding evidence now lets a reviewer verify it straight away." />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Kind" name="evidenceKind"><Select id="evidenceKind" name="evidenceKind"><option value="">No evidence yet</option>{Object.entries(EVIDENCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Reference" name="evidenceReference"><Input id="evidenceReference" name="evidenceReference" /></Field>
            <Field label="What was checked" name="evidenceDescription" className="sm:col-span-2"><Textarea id="evidenceDescription" name="evidenceDescription" rows={2} /></Field>
          </CardBody>
        </Card>
        <SubmitButton pendingLabel="Saving…">Record fitment</SubmitButton>
      </ActionForm>
    </div>
  );
}
