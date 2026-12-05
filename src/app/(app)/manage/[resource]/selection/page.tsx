import { notFound } from "next/navigation";
import { requireTenant } from "@/server/context";
import { pageData } from "@/server/page-data";
import { manageResource } from "@/lib/manage-resources";
import type { RecordDetailsData } from "@/lib/record-details";
import { getRecord } from "@/server/modules/manage/service";
import { getT } from "@/i18n/server";
import { PageHeader } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { RecordDetails } from "@/components/manage/record-details";

export default async function SelectionPage({ params, searchParams }: { params: Promise<{ resource: string }>; searchParams: Promise<{ ids?: string }> }) {
  const resource = manageResource((await params).resource);
  if (!resource) notFound();
  const ctx = await requireTenant(resource.read);
  const t = await getT();
  const ids = [...new Set(((await searchParams).ids ?? "").split(",").filter(Boolean))];
  if (!ids.length || ids.length > 100) notFound();
  const records = await pageData(ctx, async (tx) => {
    const result = [];
    for (const id of ids) result.push(await getRecord(tx, ctx, resource.key, id));
    return result;
  });
  return <div className="min-w-0 space-y-5"><PageHeader title={t("Selected records")} description={t("{n} selected", { n: ids.length })} crumbs={[{ href: "/manage", label: t("Manage shop") }, { href: `/manage/${resource.key}`, label: t(resource.label) }, { label: t("Selected records") }]} actions={<ButtonLink href={`/manage/${resource.key}`}>{t("Back to list")}</ButtonLink>} />{records.map((row, index) => <Card key={row.id}><CardBody className="space-y-5"><div className="flex flex-wrap justify-between gap-3"><h2 className="text-lg font-semibold">{String(row[resource.display] ?? t("Record {n}", { n: index + 1 }))}</h2><ButtonLink href={`/manage/${resource.key}?${new URLSearchParams({ id: row.id })}`}>{t("Open full record")}</ButtonLink></div><RecordDetails data={row.details as RecordDetailsData} timezone={ctx.settings.timezone} /></CardBody></Card>)}</div>;
}
