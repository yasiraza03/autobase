import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Notice, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { FITMENT_TYPE_LABELS, FitmentStatusBadge } from "@/components/domain/labels";
import { can, requireTenant } from "@/server/context";
import { getModelDetail } from "@/server/modules/catalog/service";
import { compatibilityForVehicle } from "@/server/modules/catalog/search";
import { addVehicleAliasAction, createGenerationAction, createVariantAction } from "../../actions";
import { getT } from "@/i18n/server";
import type { T } from "@/i18n/translate";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Vehicle") };
}

const span = (t: T, a: number | null, b: number | null) => (a || b ? `${a ?? "…"}–${b ?? t("now")}` : t("All years"));

export default async function VehicleModelPage({ params, searchParams }: PageProps<"/parts/vehicles/[id]">) {
  const ctx = await requireTenant("catalog.view");
  const t = await getT();
  const { id } = await params;
  const sp = await searchParams;
  const year = Number(sp.year) || null;
  const data = await pageData(ctx, async (tx) => ({ detail: await getModelDetail(tx, id), compat: await compatibilityForVehicle(tx, ctx, { modelId: id, year }) }));
  const { model, generations, aliases } = data.detail;
  const manage = can(ctx, "catalog.manage");
  return (
    <div>
      <PageHeader manage={`vehicles?id=${(await params).id}`}
        crumbs={[{ href: "/parts/vehicles", label: t("Vehicles") }, { label: `${model.manufacturerName} ${model.name}` }]}
        title={<span className="flex items-center gap-2">{model.manufacturerName} {model.name} <Badge>{model.categoryName}</Badge>{model.tenantId ? <Badge>{t("Your catalog")}</Badge> : null}</span>}
        description={aliases.length ? t("Also known as: {names}", { names: aliases.map((a) => a.alias).join(", ") }) : undefined}
        actions={can(ctx, "fitment.submit") ? <ButtonLink href={`/parts/fitment/new?model=${model.id}`} variant="primary"><Plus className="h-4 w-4" /> {t("Add fitment")}</ButtonLink> : null}
      />
      {sp.created ? <div className="mb-4"><Notice tone="success">{t("Model added. Add generations or variants if parts differ between years or engines.")}</Notice></div> : null}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader
              title={t("Recorded compatible parts")}
              description={t("Everything on record for this model. Rejected mappings are hidden.")}
              actions={
                <form className="flex items-center gap-2">
                  <Input name="year" type="number" min={1950} max={2100} defaultValue={year ?? ""} placeholder={t("Year")} className="w-24" aria-label={t("Filter by year")} />
                  <button className="rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-surface-2">{t("Filter")}</button>
                </form>
              }
            />
            {data.compat.length === 0 ? <p className="px-5 py-6 text-sm text-subtle">{year ? t("No fitments recorded for {year}. Compatibility is never guessed — record what you've confirmed.", { year }) : t("No fitments recorded. Compatibility is never guessed — record what you've confirmed.")}</p> : (
              <Table resource="fitments">
                <THead><Tr><Th>{t("Part")}</Th><Th>{t("Variant")}</Th><Th>{t("Years")}</Th><Th>{t("Status")}</Th><Th className="text-end">{t("Your stock")}</Th></Tr></THead>
                <TBody>
                  {data.compat.map((f) => (
                    <Tr key={f.fitmentId} recordId={f.fitmentId} href={`/manage/fitments?id=${f.fitmentId}`}>
                      <Td><Link href={`/parts/${f.partId}`} className="font-medium hover:text-accent">{f.partName}</Link><div className="text-xs text-subtle">{f.category ?? ""}{f.identifierNumber ? ` · ${f.identifierNumber}` : ""}</div></Td>
                      <Td className="text-xs"><Link href={`/parts/fitment/${f.fitmentId}`} className="hover:text-accent">{f.vehicle.split(" · ").slice(1).join(" · ")}</Link><div className="text-subtle">{FITMENT_TYPE_LABELS[f.fitmentType] ? t(FITMENT_TYPE_LABELS[f.fitmentType]) : f.fitmentType}</div></Td>
                      <Td className="text-xs text-muted">{span(t, f.yearFrom, f.yearTo)}</Td>
                      <Td><FitmentStatusBadge status={f.status} /></Td>
                      <Td className="text-end tabular">{f.products.reduce((s, p) => s + p.onHand, 0)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title={t("Generations & variants")} />
            <CardBody className="space-y-4">
              {generations.map((g) => (
                <div key={g.id}>
                  <div className="text-sm font-semibold">{g.name} <span className="font-normal text-muted">· {span(t, g.yearFrom, g.yearTo)}</span></div>
                  <ul className="mt-1 space-y-0.5 text-sm text-muted">
                    {g.variants.map((v) => <li key={v.id}>• {v.name}{v.engineCode ? ` · ${v.engineCode}` : ""}{v.engineCc ? ` · ${v.engineCc}cc` : ""}{v.yearFrom || v.yearTo ? ` · ${span(t, v.yearFrom, v.yearTo)}` : ""}</li>)}
                  </ul>
                  {manage ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs text-accent">{t("Add variant")}</summary>
                      <ActionForm action={createVariantAction} resetOnSuccess className="mt-2 grid grid-cols-2 gap-2">
                        <input type="hidden" name="generationId" value={g.id} />
                        <Field label={t("Name")} name="name" className="col-span-2" htmlFor={`vn-${g.id}`}><Input id={`vn-${g.id}`} name="name" required placeholder={t("e.g. {example}", { example: "1.3 GLi" })} /></Field>
                        <Field label={t("Engine code")} name="engineCode" htmlFor={`ec-${g.id}`}><Input id={`ec-${g.id}`} name="engineCode" placeholder={"2NZ-FE"} /></Field>
                        <Field label={t("cc")} name="engineCc" htmlFor={`cc-${g.id}`}><Input id={`cc-${g.id}`} name="engineCc" type="number" /></Field>
                        <Field label={t("From")} name="yearFrom" htmlFor={`vf-${g.id}`}><Input id={`vf-${g.id}`} name="yearFrom" type="number" /></Field>
                        <Field label={t("To")} name="yearTo" htmlFor={`vt-${g.id}`}><Input id={`vt-${g.id}`} name="yearTo" type="number" /></Field>
                        <div className="col-span-2"><SubmitButton size="sm" variant="secondary">{t("Add variant")}</SubmitButton></div>
                      </ActionForm>
                    </details>
                  ) : null}
                </div>
              ))}
              {manage ? (
                <ActionForm action={createGenerationAction} resetOnSuccess className="grid grid-cols-2 gap-2 border-t border-border pt-3">
                  <input type="hidden" name="modelId" value={model.id} />
                  <Field label={t("New generation")} name="name" className="col-span-2" htmlFor="gen-name"><Input id="gen-name" name="name" required placeholder={t("e.g. 11th gen (E170)")} /></Field>
                  <Field label={t("From")} name="yearFrom" htmlFor="gen-from"><Input id="gen-from" name="yearFrom" type="number" /></Field>
                  <Field label={t("To")} name="yearTo" htmlFor="gen-to"><Input id="gen-to" name="yearTo" type="number" /></Field>
                  <div className="col-span-2"><SubmitButton size="sm" variant="secondary">{t("Add generation")}</SubmitButton></div>
                </ActionForm>
              ) : null}
            </CardBody>
          </Card>
          {manage ? (
            <Card>
              <CardHeader title={t("Local names")} description={t("How customers say it — used by search.")} />
              <CardBody>
                <ActionForm action={addVehicleAliasAction} resetOnSuccess className="flex gap-2">
                  <input type="hidden" name="modelId" value={model.id} />
                  <Input name="alias" required placeholder={t("e.g. {example}", { example: "seventy, CD70" })} aria-label={t("Alias")} />
                  <Select name="lang" className="w-auto" aria-label={t("Language")}><option value="en">EN</option><option value="roman_ur">{t("Roman Urdu")}</option><option value="ur">اردو</option></Select>
                  <SubmitButton size="sm" variant="secondary">{t("Add")}</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
