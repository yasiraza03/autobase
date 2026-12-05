import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Plus, Search, ShieldAlert, Wrench } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { EmptyState, Money, Notice, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { FITMENT_TYPE_LABELS, FitmentStatusBadge, QtyBadge, TierBadge } from "@/components/domain/labels";
import { PartsTabs } from "@/components/domain/parts-tabs";
import { can, requireTenant } from "@/server/context";
import { intelligenceSearch, type FitmentResult } from "@/server/modules/catalog/search";
import { listPartCategories, listParts } from "@/server/modules/catalog/service";
import { getT } from "@/i18n/server";
import type { T } from "@/i18n/translate";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Parts intelligence") };
}

const EXAMPLES = ["cd 70 clutch plate", "corolla 2015 brake pad", "mehran air filter", "04465-02220", "ybr 125 chain sprocket"];

function years(t: T, f: { yearFrom: number | null; yearTo: number | null }) {
  if (!f.yearFrom && !f.yearTo) return t("All years");
  return `${f.yearFrom ?? "…"}–${f.yearTo ?? t("now")}`;
}

export default async function PartsPage({ searchParams }: PageProps<"/parts">) {
  const ctx = await requireTenant("catalog.view");
  const t = await getT();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const view = sp.view === "catalog" ? "catalog" : "search";
  const categoryId = typeof sp.category === "string" ? sp.category : "";
  const data = await pageData(ctx, async (tx) => {
    if (view === "catalog") return { catalog: await listParts(tx, { q, categoryId: categoryId || undefined }), categories: await listPartCategories(tx), result: null };
    return { catalog: null, categories: [], result: q ? await intelligenceSearch(tx, ctx, q) : null };
  });
  const r = data.result;
  const byPart = new Map<string, FitmentResult[]>();
  for (const f of r?.compatibility ?? []) byPart.set(f.partId, [...(byPart.get(f.partId) ?? []), f]);
  return (
    <div>
      <PageHeader manage="parts"
        title={t("Parts intelligence")}
        description={t("Search by vehicle and part name, OEM or aftermarket number, or local name (English, Urdu, Roman Urdu).")}
        actions={
          <>
            {can(ctx, "catalog.manage") ? <ButtonLink href="/parts/new"><Plus className="h-4 w-4" /> {t("New part")}</ButtonLink> : null}
            {can(ctx, "fitment.submit") ? <ButtonLink href="/parts/fitment/new" variant="primary"><Plus className="h-4 w-4" /> {t("Add fitment")}</ButtonLink> : null}
          </>
        }
      />
      <PartsTabs active={view} />

      {view === "catalog" && data.catalog ? (
        <Card>
          <form className="flex flex-wrap gap-2 border-b border-border p-3">
            <input type="hidden" name="view" value="catalog" />
            <Input name="q" defaultValue={q} placeholder={t("Part name or alias")} className="max-w-xs" />
            <Select name="category" defaultValue={categoryId} className="w-auto">
              <option value="">{t("All categories")}</option>
              {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <button className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface-2">{t("Filter")}</button>
          </form>
          {data.catalog.length === 0 ? <EmptyState icon={Wrench} title={t("No parts found")} description={t("Canonical parts group the products you sell, their numbers and the vehicles they fit.")} /> : (
            <Table resource="parts">
              <THead><Tr><Th>{t("Part")}</Th><Th>{t("Category")}</Th><Th className="text-end">{t("Numbers")}</Th><Th className="text-end">{t("Vehicle fitments")}</Th><Th className="text-end">{t("Your products")}</Th></Tr></THead>
              <TBody>
                {data.catalog.map((p) => (
                  <Tr key={p.id}>
                    <Td>
                      <Link href={`/parts/${p.id}`} className="font-medium hover:text-accent">{p.name}</Link>
                      {p.is_safety_critical ? <Badge tone="warning" className="ms-2">{t("Safety-critical")}</Badge> : null}
                      {p.tenant_id ? <Badge className="ms-2">{t("Your catalog")}</Badge> : null}
                      {p.aliases ? <div className="max-w-md truncate text-xs text-subtle">{p.aliases}</div> : null}
                    </Td>
                    <Td className="text-muted">{p.category ?? "—"}</Td>
                    <Td className="text-end tabular">{p.identifiers}</Td>
                    <Td className="text-end tabular">{p.fitments}</Td>
                    <Td className="text-end tabular">{p.products}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      ) : null}

      {view === "search" ? (
        <>
          <form className="mb-4 flex gap-2" role="search">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <Input name="q" defaultValue={q} autoFocus placeholder={t("e.g. honda cd 70 clutch plate, corolla 2016 brake pad, 04465-02220")} className="h-11 ps-9 text-base" />
            </div>
            <button className="rounded-md bg-accent px-4 text-sm font-medium text-accent-fg hover:bg-accent-hover">{t("Search")}</button>
          </form>
          {!r ? (
            <Card>
              <EmptyState icon={Wrench} title={t("Find the right part for a vehicle")} description={<>{t("Try:")} {EXAMPLES.map((e, i) => <span key={e}>{i ? ", " : ""}<Link className="text-accent hover:underline" href={`/parts?q=${encodeURIComponent(e)}`}>{e}</Link></span>)}</>} />
            </Card>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                <span>{t("Understood as:")}</span>
                {r.interpretation.vehicle ? <Badge tone="info">{r.interpretation.vehicle.manufacturer} {r.interpretation.vehicle.model}</Badge> : <Badge>{t("No vehicle detected")}</Badge>}
                {r.interpretation.year ? <Badge tone="info">{r.interpretation.year}</Badge> : null}
                {r.interpretation.partPhrase ? <Badge tone="info">“{r.interpretation.partPhrase}”</Badge> : null}
                {r.vehicles.length > 1 ? <span className="text-xs">{t("Also matched: {vehicles}", { vehicles: r.vehicles.slice(1).map((v) => `${v.manufacturer} ${v.model}`).join(", ") })}</span> : null}
              </div>

              {r.identifiers.length ? (
                <Card>
                  <CardHeader title={t("Part number matches")} />
                  <Table>
                    <THead><Tr><Th>{t("Number")}</Th><Th>{t("Type")}</Th><Th>{t("Brand")}</Th><Th>{t("Part")}</Th></Tr></THead>
                    <TBody>
                      {r.identifiers.map((i) => (
                        <Tr key={i.identifier_id} recordId={i.identifier_id} href={`/manage/part-identifiers?id=${i.identifier_id}`}>
                          <Td className="font-mono text-sm">{i.number}{i.exact ? <Badge tone="success" className="ms-2">{t("Exact")}</Badge> : null}</Td>
                          <Td className="uppercase text-xs text-muted">{i.kind}</Td>
                          <Td className="text-muted">{i.brand ?? "—"}</Td>
                          <Td><Link href={`/parts/${i.part_id}`} className="font-medium hover:text-accent">{i.part_name}</Link></Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </Card>
              ) : null}

              {r.interpretation.vehicle ? (
                byPart.size ? (
                  <Card>
                    <CardHeader
                      title={t("Compatible with {vehicle}", { vehicle: `${r.interpretation.vehicle.manufacturer} ${r.interpretation.vehicle.model}${r.interpretation.year ? ` (${r.interpretation.year})` : ""}` })}
                      description={t("Only recorded fitments are shown — nothing is guessed. Check the status before selling.")}
                    />
                    <div className="divide-y divide-border">
                      {[...byPart.values()].map((fs) => {
                        const head = fs[0];
                        const products = head.products;
                        return (
                          <section key={head.partId} className="px-5 py-4">
                            <div className="mb-2 flex flex-wrap items-center gap-2">
                              <Link href={`/parts/${head.partId}`} className="font-semibold hover:text-accent">{head.partName}</Link>
                              {head.category ? <span className="text-xs text-subtle">{head.category}</span> : null}
                              {head.isSafetyCritical ? <Badge tone="warning"><ShieldAlert className="h-3 w-3" /> {t("Safety-critical")}</Badge> : null}
                            </div>
                            <ul className="mb-3 space-y-1 text-sm">
                              {fs.map((f) => (
                                <li key={f.fitmentId} className="flex flex-wrap items-center gap-2">
                                  <FitmentStatusBadge status={f.status} />
                                  <Link href={`/parts/fitment/${f.fitmentId}`} className="hover:text-accent">{f.vehicle}</Link>
                                  <span className="text-xs text-muted">{years(t, f)} · {FITMENT_TYPE_LABELS[f.fitmentType] ? t(FITMENT_TYPE_LABELS[f.fitmentType]) : f.fitmentType}{f.engineCode ? ` · ${f.engineCode}` : ""}{f.identifierNumber ? ` · ${f.identifierNumber}` : ""} · {t("{n} evidence", { n: f.evidence })}</span>
                                  {f.conditions ? <span className="text-xs text-warning">{t("Condition: {conditions}", { conditions: f.conditions })}</span> : null}
                                </li>
                              ))}
                            </ul>
                            {products.length ? (
                              <div className="overflow-x-auto rounded-md border border-border">
                                <table className="w-full text-sm">
                                  <tbody>
                                    {products.map((p) => (
                                      <Tr key={p.id} className="border-b border-border last:border-0">
                                        <td className="px-3 py-2"><Link href={`/products/${p.id}`} className="font-medium hover:text-accent">{p.name}</Link><div className="text-xs text-subtle">{p.sku}{p.brand ? ` · ${p.brand}` : ""} · {p.grade}</div></td>
                                        <td className="px-3 py-2"><TierBadge tier={p.tier} /></td>
                                        <td className="px-3 py-2 text-end"><QtyBadge qty={p.onHand} /></td>
                                        <td className="px-3 py-2 text-end"><Money value={p.retailPrice} />{p.costPrice ? <div className="text-xs text-subtle">{t("cost")} <Money value={p.costPrice} muted /></div> : null}</td>
                                      </Tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ) : <p className="text-xs text-subtle">{t("You don't stock a product linked to this part yet.")}</p>}
                          </section>
                        );
                      })}
                    </div>
                  </Card>
                ) : (
                  <Notice tone="warning" title={t("No recorded compatibility")}>
                    {r.interpretation.partPhrase
                      ? t("There's no fitment on record for this vehicle and “{part}”.", { part: r.interpretation.partPhrase })
                      : t("There's no fitment on record for this vehicle.")}{" "}
                    {t("We don't guess compatibility. Check the old part's number first.")}{" "}
                    {can(ctx, "fitment.submit")
                      ? <Link href={`/parts/fitment/new?model=${r.interpretation.vehicle.modelId}`} className="font-medium underline">{t("Record the fitment so it's found next time.")}</Link>
                      : t("Ask a manager to record it so it's found next time.")}
                  </Notice>
                )
              ) : null}

              {r.parts.length ? (
                <Card>
                  <CardHeader title={t("Parts")} description={r.interpretation.vehicle ? undefined : t("Add a vehicle to the search (e.g. “cd 70”) to see compatibility.")} />
                  <ul className="divide-y divide-border">
                    {r.parts.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                        <span><Link href={`/parts/${p.id}`} className="font-medium hover:text-accent">{p.name}</Link>{p.matched !== p.name ? <span className="ms-2 text-xs text-subtle">{t("matched “{text}”", { text: p.matched })}</span> : null}</span>
                        <span className="flex items-center gap-2 text-xs text-muted">{p.is_safety_critical ? <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-label={t("Safety-critical")} /> : null}{p.category}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : null}

              {r.products.length ? (
                <Card>
                  <CardHeader title={t("Your products")} />
                  <Table>
                    <THead><Tr><Th>{t("Product")}</Th><Th>{t("OEM / barcode")}</Th><Th className="text-end">{t("Stock")}</Th><Th className="text-end">{t("Price")}</Th></Tr></THead>
                    <TBody>
                      {r.products.map((p) => (
                        <Tr key={p.id}>
                          <Td><Link href={`/products/${p.id}`} className="font-medium hover:text-accent">{p.name}</Link><div className="text-xs text-subtle">{p.sku}{p.brand ? ` · ${p.brand}` : ""}</div></Td>
                          <Td className="font-mono text-xs text-muted">{p.oem_number ?? p.barcode ?? "—"}</Td>
                          <Td className="text-end"><QtyBadge qty={Number(p.on_hand)} /></Td>
                          <Td className="text-end"><Money value={p.retail_price} /></Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </Card>
              ) : null}

              {!r.identifiers.length && !r.parts.length && !r.products.length && !r.interpretation.vehicle ? (
                <Card><EmptyState icon={Search} title={t("Nothing matched")} description={t("Try a shorter phrase, a different spelling, or the number printed on the old part.")} /></Card>
              ) : null}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
