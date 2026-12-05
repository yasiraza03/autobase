import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, Plus } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { FITMENT_TYPE_LABELS, FitmentStatusBadge } from "@/components/domain/labels";
import { PartsTabs } from "@/components/domain/parts-tabs";
import { formatDate } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { fitmentQueue } from "@/server/modules/catalog/fitment";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Fitment review") };
}

const FILTERS: [string, string][] = [["", msg("Needs attention")], ["disputed", msg("Disputed")], ["unverified", msg("Unverified")], ["reviewed", msg("Reviewed")], ["verified", msg("Verified")], ["rejected", msg("Rejected")]];
const SOURCE: Record<string, string> = { manual: msg("Manual"), import: msg("Import"), demo_seed: msg("Demo data"), platform: msg("Shared catalog") };

export default async function FitmentQueuePage({ searchParams }: PageProps<"/parts/fitment">) {
  const ctx = await requireTenant("catalog.view");
  const t = await getT();
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const rows = await pageData(ctx, (tx) => fitmentQueue(tx, ctx, status || undefined));
  return (
    <div>
      <PageHeader
        title={t("Parts intelligence")}
        description={t("Every compatibility record starts unverified. Add evidence, then a reviewer verifies or rejects it.")}
        actions={can(ctx, "fitment.submit") ? <ButtonLink href="/parts/fitment/new" variant="primary"><Plus className="h-4 w-4" /> {t("Add fitment")}</ButtonLink> : null}
      />
      <PartsTabs active="fitment" />
      <Card>
        <div className="flex flex-wrap gap-1 border-b border-border p-3">
          {FILTERS.map(([v, l]) => <Link key={v} href={v ? `/parts/fitment?status=${v}` : "/parts/fitment"} className={status === v ? "rounded-md bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent" : "rounded-md px-2.5 py-1 text-xs font-medium text-muted hover:text-fg"}>{t(l)}</Link>)}
        </div>
        {rows.length === 0 ? <EmptyState icon={ClipboardCheck} title={t("Nothing here")} description={status ? t("No compatibility records with this status.") : t("No unverified or disputed records. Nice.")} /> : (
          <Table resource="fitments">
            <THead><Tr><Th>{t("Part")}</Th><Th>{t("Vehicle")}</Th><Th>{t("Years")}</Th><Th>{t("Status")}</Th><Th className="text-end">{t("Evidence")}</Th><Th>{t("Source")}</Th><Th>{t("Added")}</Th></Tr></THead>
            <TBody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td><Link href={`/parts/fitment/${r.id}`} className="font-medium hover:text-accent">{r.part_name}</Link><div className="text-xs text-subtle">{FITMENT_TYPE_LABELS[r.fitment_type] ? t(FITMENT_TYPE_LABELS[r.fitment_type]) : r.fitment_type}</div></Td>
                  <Td className="text-sm">{r.vehicle}</Td>
                  <Td className="text-xs text-muted">{r.year_from || r.year_to ? `${r.year_from ?? "…"}–${r.year_to ?? t("now")}` : t("All")}</Td>
                  <Td><FitmentStatusBadge status={r.status} />{r.open_disputes > 0 ? <Badge tone="danger" className="ms-1">{t("{n} open", { n: r.open_disputes })}</Badge> : null}{r.tenant_id === null ? <Badge tone="info" className="ms-1">{t("Shared")}</Badge> : null}</Td>
                  <Td className="text-end tabular">{r.evidence === 0 ? <span className="text-warning">0</span> : r.evidence}</Td>
                  <Td className="text-xs text-muted">{SOURCE[r.source] ? t(SOURCE[r.source]) : r.source}</Td>
                  <Td className="text-xs text-muted">{formatDate(r.created_at, ctx.settings.timezone)}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
