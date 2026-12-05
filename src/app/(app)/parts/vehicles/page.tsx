import type { Metadata } from "next";
import Link from "next/link";
import { Car } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { PartsTabs } from "@/components/domain/parts-tabs";
import { can, requireTenant } from "@/server/context";
import { listManufacturers, listVehicleCategories, vehicleTree } from "@/server/modules/catalog/service";
import { createManufacturerAction, createModelAction } from "../actions";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Vehicles") };
}

export default async function VehiclesPage({ searchParams }: PageProps<"/parts/vehicles">) {
  const ctx = await requireTenant("catalog.view");
  const t = await getT();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const cat = typeof sp.category === "string" ? sp.category : "";
  const data = await pageData(ctx, async (tx) => ({ tree: await vehicleTree(tx), categories: await listVehicleCategories(tx), manufacturers: can(ctx, "catalog.manage") ? await listManufacturers(tx) : [] }));
  const rows = data.tree.filter((r) => (!cat || r.category === cat) && (!q || `${r.manufacturer} ${r.model} ${r.aliases ?? ""}`.toLowerCase().includes(q)));
  const grouped = new Map<string, Map<string, typeof rows>>();
  for (const r of rows) {
    const byMf = grouped.get(r.category) ?? new Map();
    byMf.set(r.manufacturer, [...(byMf.get(r.manufacturer) ?? []), r]);
    grouped.set(r.category, byMf);
  }
  return (
    <div>
      <PageHeader manage="vehicles" title={t("Parts intelligence")} description={t("Makes, models, generations and variants — the vehicles fitments are recorded against.")} />
      <PartsTabs active="vehicles" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <form className="flex flex-wrap gap-2 border-b border-border p-3">
              <Input name="q" defaultValue={q} placeholder={t("Make, model or local name")} className="max-w-xs" />
              <Select name="category" defaultValue={cat} className="w-auto"><option value="">{t("All types")}</option>{data.categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}</Select>
              <button className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface-2">{t("Filter")}</button>
            </form>
            {rows.length === 0 ? <EmptyState icon={Car} title={t("No vehicles found")} description={t("The shared catalog covers common Pakistani cars and motorcycles. Add missing models to your own catalog.")} /> : (
              <div className="divide-y divide-border">
                {[...grouped.entries()].map(([category, mfs]) => (
                  <section key={category} className="px-5 py-4">
                    <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-subtle">{category}</h2>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {[...mfs.entries()].map(([mf, models]) => (
                        <div key={mf}>
                          <div className="mb-1 text-sm font-semibold">{mf}</div>
                          <ul className="space-y-0.5 text-sm">
                            {models.map((m) => (
                              <li key={m.model_id} className="flex items-center justify-between gap-2">
                                <Link href={`/parts/vehicles/${m.model_id}`} className="truncate hover:text-accent" title={m.aliases ?? undefined}>{m.model}{m.model_tenant ? <Badge className="ms-1.5">{t("Yours")}</Badge> : null}</Link>
                                <span className="shrink-0 text-xs text-subtle tabular">{m.fitments === 1 ? t("1 fitment") : t("{n} fitments", { n: m.fitments })}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </Card>
        </div>
        {can(ctx, "catalog.manage") ? (
          <div className="space-y-6">
            <Card>
              <CardHeader title={t("Add a model")} description={t("Missing from the catalog? Add it to your business's catalog. It starts with one “All years” generation.")} />
              <CardBody>
                <ActionForm action={createModelAction} className="grid gap-3">
                  <Field label={t("Manufacturer")} name="manufacturerId"><Select id="manufacturerId" name="manufacturerId" required>{data.manufacturers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
                  <Field label={t("Type")} name="categoryCode"><Select id="categoryCode" name="categoryCode">{data.categories.map((c) => <option key={c.id} value={c.code}>{c.name}</option>)}</Select></Field>
                  <Field label={t("Model name")} name="name"><Input id="name" name="name" required placeholder={t("e.g. {example}", { example: "CG 125 Self Start" })} /></Field>
                  <SubmitButton size="sm">{t("Add model")}</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title={t("Add a manufacturer")} />
              <CardBody>
                <ActionForm action={createManufacturerAction} resetOnSuccess className="grid gap-3">
                  <Field label={t("Name")} name="name"><Input id="name" name="name" required placeholder={t("e.g. {example}", { example: "Road Prince" })} /></Field>
                  <Field label={t("Country")} name="country"><Input id="country" name="country" placeholder={t("Pakistan")} /></Field>
                  <SubmitButton size="sm" variant="secondary">{t("Add manufacturer")}</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          </div>
        ) : null}
      </div>
    </div>
  );
}
