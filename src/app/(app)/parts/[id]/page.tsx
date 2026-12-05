import type { Metadata } from "next";
import Link from "next/link";
import { Plus, ShieldAlert } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Money, Notice, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { FITMENT_TYPE_LABELS, FitmentStatusBadge, QtyBadge } from "@/components/domain/labels";
import { can, requireTenant } from "@/server/context";
import { getPartDetail } from "@/server/modules/catalog/service";
import { fitmentsForPart } from "@/server/modules/catalog/fitment";
import { addEquivalenceAction, addIdentifierAction, addPartAliasAction } from "../actions";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Part") };
}

const LANG: Record<string, string> = { en: msg("English"), ur: msg("Urdu"), roman_ur: msg("Roman Urdu") };
const EQUIV: Record<string, string> = { same_part_number: msg("Same part number"), verified_equivalent: msg("Verified equivalent"), conditional: msg("Conditional"), unverified_alternative: msg("Unverified alternative") };

export default async function PartPage({ params, searchParams }: PageProps<"/parts/[id]">) {
  const ctx = await requireTenant("catalog.view");
  const t = await getT();
  const { id } = await params;
  const sp = await searchParams;
  const data = await pageData(ctx, async (tx) => ({ detail: await getPartDetail(tx, ctx, id), fitments: await fitmentsForPart(tx, id) }));
  const { part, aliases, identifiers, equivalences, products } = data.detail;
  const manage = can(ctx, "catalog.manage");
  const visibleFitments = data.fitments.filter((f) => f.tenantId === null || f.tenantId === ctx.tenantId);
  return (
    <div>
      <PageHeader manage={`parts?id=${(await params).id}`}
        crumbs={[{ href: "/parts?view=catalog", label: t("Parts catalog") }, { label: part.name }]}
        title={<span className="flex flex-wrap items-center gap-2">{part.name}{part.isSafetyCritical ? <Badge tone="warning"><ShieldAlert className="h-3 w-3" /> {t("Safety-critical")}</Badge> : null}{data.detail.isOwn ? <Badge>{t("Your catalog")}</Badge> : <Badge tone="info">{t("Shared catalog")}</Badge>}</span>}
        description={part.categoryName ?? undefined}
        actions={can(ctx, "fitment.submit") ? <ButtonLink href={`/parts/fitment/new?partId=${part.id}`} variant="primary"><Plus className="h-4 w-4" /> {t("Add fitment")}</ButtonLink> : null}
      />
      {sp.created ? <div className="mb-4"><Notice tone="success">{t("Part created. Add its part numbers and the vehicles it fits.")}</Notice></div> : null}
      {part.mergedIntoId ? <div className="mb-4"><Notice tone="warning">{t("This part was merged into another part.")} <Link className="underline" href={`/parts/${part.mergedIntoId}`}>{t("Open it")}</Link></Notice></div> : null}
      {part.isSafetyCritical ? <div className="mb-4"><Notice tone="warning" title={t("Safety-critical part")}>{t("Brakes, steering and similar parts: confirm fitment against the old part or OEM number before selling.")}</Notice></div> : null}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title={t("Fits these vehicles")} description={t("Recorded fitments only. Status shows how far each has been checked.")} />
            {visibleFitments.length === 0 ? <p className="px-5 py-6 text-sm text-subtle">{t("No vehicle fitments recorded for this part.")}</p> : (
              <Table resource="fitments">
                <THead><Tr><Th>{t("Vehicle")}</Th><Th>{t("Years")}</Th><Th>{t("Type")}</Th><Th>{t("Status")}</Th><Th className="text-end">{t("Evidence")}</Th></Tr></THead>
                <TBody>
                  {visibleFitments.map((f) => (
                    <Tr key={f.id} recordId={f.id} href={`/manage/fitments?id=${f.id}`}>
                      <Td><Link href={`/parts/fitment/${f.id}`} className="hover:text-accent">{f.vehicle.label}</Link>{f.engineCode ? <div className="text-xs text-subtle">{t("Engine {code}", { code: f.engineCode })}</div> : null}{f.conditions ? <div className="text-xs text-warning">{f.conditions}</div> : null}</Td>
                      <Td className="text-xs text-muted">{f.yearFrom || f.yearTo ? `${f.yearFrom ?? "…"}–${f.yearTo ?? t("now")}` : t("All")}</Td>
                      <Td className="text-xs">{FITMENT_TYPE_LABELS[f.fitmentType] ? t(FITMENT_TYPE_LABELS[f.fitmentType]) : f.fitmentType}</Td>
                      <Td><FitmentStatusBadge status={f.status} />{Number(f.openDisputes) > 0 ? <Badge tone="danger" className="ms-1">{t("{n} open", { n: f.openDisputes })}</Badge> : null}</Td>
                      <Td className="text-end tabular">{f.evidence}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
          <Card>
            <CardHeader title={t("Your products for this part")} actions={can(ctx, "products.manage") ? <ButtonLink href={`/products/new?partId=${part.id}`} size="sm">{t("New product")}</ButtonLink> : null} />
            {products.length === 0 ? <p className="px-5 py-6 text-sm text-subtle">{t("No products linked yet. Link a product to this part to show it in vehicle searches.")}</p> : (
              <Table>
                <THead><Tr><Th>{t("Product")}</Th><Th>{t("Brand")}</Th><Th className="text-end">{t("Stock")}</Th><Th className="text-end">{t("Price")}</Th></Tr></THead>
                <TBody>
                  {products.map((p) => (
                    <Tr key={p.id}><Td><Link href={`/products/${p.id}`} className="font-medium hover:text-accent">{p.name}</Link><div className="text-xs text-subtle">{p.sku}</div></Td><Td className="text-muted">{p.brand ?? "—"}</Td><Td className="text-end"><QtyBadge qty={Number(p.on_hand)} /></Td><Td className="text-end"><Money value={p.retail_price} /></Td></Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
          <Card>
            <CardHeader title={t("Cross-references")} description={t("How this part's numbers relate to others. Only verified equivalents are treated as interchangeable.")} />
            {equivalences.length === 0 ? <p className="px-5 py-4 text-sm text-subtle">{t("None recorded.")}</p> : (
              <ul className="divide-y divide-border text-sm">
                {equivalences.map((e) => {
                  const otherIsB = e.a_part_id === part.id;
                  return (
                    <li key={e.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5">
                      <span className="font-mono">{otherIsB ? e.a_number : e.b_number}</span> ↔ <span className="font-mono">{otherIsB ? e.b_number : e.a_number}</span>
                      <Link href={`/parts/${otherIsB ? e.b_part_id : e.a_part_id}`} className="text-muted hover:text-accent">{otherIsB ? e.b_part_name : e.a_part_name}</Link>
                      <Badge tone={e.kind === "verified_equivalent" || e.kind === "same_part_number" ? "success" : e.kind === "conditional" ? "info" : "warning"}>{EQUIV[e.kind] ? t(EQUIV[e.kind]) : e.kind}</Badge>
                      {e.notes ? <span className="text-xs text-subtle">{e.notes}</span> : null}
                    </li>
                  );
                })}
              </ul>
            )}
            {can(ctx, "fitment.review") && identifiers.length ? (
              <CardBody className="border-t border-border">
                <ActionForm action={addEquivalenceAction} resetOnSuccess className="grid gap-2 sm:grid-cols-2">
                  <Field label={t("This part's number")} name="identifierAId"><Select id="identifierAId" name="identifierAId">{identifiers.map((i) => <option key={i.id} value={i.id}>{i.number}{i.brandName ? ` (${i.brandName})` : ""}</option>)}</Select></Field>
                  <Field label={t("Other number (ID)")} name="identifierBId" hint={t("Open the other part and copy the number's ID from its page.")}><Input id="identifierBId" name="identifierBId" placeholder={t("Identifier ID")} /></Field>
                  <Field label={t("Relationship")} name="kind"><Select id="kind" name="kind">{Object.entries(EQUIV).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select></Field>
                  <Field label={t("Evidence / notes")} name="notes"><Input id="notes" name="notes" placeholder={t("Required for verified equivalents")} /></Field>
                  <div className="sm:col-span-2"><SubmitButton size="sm" variant="secondary">{t("Add cross-reference")}</SubmitButton></div>
                </ActionForm>
              </CardBody>
            ) : null}
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title={t("Part numbers")} />
            <CardBody className="space-y-3">
              {identifiers.length === 0 ? <p className="text-sm text-subtle">{t("No numbers recorded.")}</p> : (
                <ul className="space-y-1.5 text-sm">
                  {identifiers.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-2">
                      <span><span className="font-mono">{i.number}</span>{i.brandName ? <span className="ms-1 text-xs text-muted">{i.brandName}</span> : null}</span>
                      <span className="flex items-center gap-1"><Badge tone={i.kind === "oem" ? "info" : "neutral"}>{i.kind.toUpperCase()}</Badge><span className="font-mono text-[10px] text-subtle" title={t("Identifier ID (for cross-references)")}>{i.id.slice(0, 8)}</span></span>
                    </li>
                  ))}
                </ul>
              )}
              {manage ? (
                <ActionForm action={addIdentifierAction} resetOnSuccess className="grid gap-2 border-t border-border pt-3">
                  <input type="hidden" name="partId" value={part.id} />
                  <div className="grid grid-cols-2 gap-2">
                    <Field label={t("Number")} name="number"><Input id="number" name="number" required className="font-mono" /></Field>
                    <Field label={t("Type")} name="kind"><Select id="kind" name="kind"><option value="oem">OEM</option><option value="aftermarket">{t("Aftermarket")}</option><option value="supersession">{t("Supersession")}</option></Select></Field>
                  </div>
                  <Field label={t("Brand")} name="brandName"><Input id="brandName" name="brandName" placeholder={t("e.g. {example}", { example: "Toyota, Denso, Atlas" })} /></Field>
                  <SubmitButton size="sm" variant="secondary">{t("Add number")}</SubmitButton>
                </ActionForm>
              ) : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("Also called")} description={t("Names customers and mechanics use. All are searchable.")} />
            <CardBody className="space-y-3">
              {aliases.length === 0 ? <p className="text-sm text-subtle">{t("No aliases yet.")}</p> : (
                <div className="flex flex-wrap gap-1.5">
                  {aliases.map((a) => <Badge key={a.id} title={LANG[a.lang] ? t(LANG[a.lang]) : undefined}><span dir={a.lang === "ur" ? "rtl" : undefined}>{a.alias}</span></Badge>)}
                </div>
              )}
              {manage ? (
                <ActionForm action={addPartAliasAction} resetOnSuccess className="flex gap-2 border-t border-border pt-3">
                  <input type="hidden" name="partId" value={part.id} />
                  <Input name="alias" placeholder={t("e.g. clutch plate set")} required aria-label={t("Alias")} />
                  <Select name="lang" className="w-auto" aria-label={t("Language")}><option value="en">EN</option><option value="roman_ur">{t("Roman Urdu")}</option><option value="ur">اردو</option></Select>
                  <SubmitButton size="sm" variant="secondary">{t("Add")}</SubmitButton>
                </ActionForm>
              ) : null}
            </CardBody>
          </Card>
          {part.description ? <Card><CardHeader title={t("Description")} /><CardBody className="whitespace-pre-line text-sm text-muted">{part.description}</CardBody></Card> : null}
        </div>
      </div>
    </div>
  );
}
