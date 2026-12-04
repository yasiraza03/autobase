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

export const metadata: Metadata = { title: "Fitment review" };

const FILTERS: [string, string][] = [["", "Needs attention"], ["disputed", "Disputed"], ["unverified", "Unverified"], ["reviewed", "Reviewed"], ["verified", "Verified"], ["rejected", "Rejected"]];
const SOURCE: Record<string, string> = { manual: "Manual", import: "Import", demo_seed: "Demo data", platform: "Shared catalog" };

export default async function FitmentQueuePage({ searchParams }: PageProps<"/parts/fitment">) {
  const ctx = await requireTenant("catalog.view");
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const rows = await pageData(ctx, (tx) => fitmentQueue(tx, ctx, status || undefined));
  return (
    <div>
      <PageHeader
        title="Parts intelligence"
        description="Every compatibility record starts unverified. Add evidence, then a reviewer verifies or rejects it."
        actions={can(ctx, "fitment.submit") ? <ButtonLink href="/parts/fitment/new" variant="primary"><Plus className="h-4 w-4" /> Add fitment</ButtonLink> : null}
      />
      <PartsTabs active="fitment" />
      <Card>
        <div className="flex flex-wrap gap-1 border-b border-border p-3">
          {FILTERS.map(([v, l]) => <Link key={v} href={v ? `/parts/fitment?status=${v}` : "/parts/fitment"} className={status === v ? "rounded-md bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent" : "rounded-md px-2.5 py-1 text-xs font-medium text-muted hover:text-fg"}>{l}</Link>)}
        </div>
        {rows.length === 0 ? <EmptyState icon={ClipboardCheck} title="Nothing here" description={status ? "No compatibility records with this status." : "No unverified or disputed records. Nice."} /> : (
          <Table>
            <THead><tr><Th>Part</Th><Th>Vehicle</Th><Th>Years</Th><Th>Status</Th><Th className="text-right">Evidence</Th><Th>Source</Th><Th>Added</Th></tr></THead>
            <TBody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td><Link href={`/parts/fitment/${r.id}`} className="font-medium hover:text-accent">{r.part_name}</Link><div className="text-xs text-subtle">{FITMENT_TYPE_LABELS[r.fitment_type] ?? r.fitment_type}</div></Td>
                  <Td className="text-sm">{r.vehicle}</Td>
                  <Td className="text-xs text-muted">{r.year_from || r.year_to ? `${r.year_from ?? "…"}–${r.year_to ?? "now"}` : "All"}</Td>
                  <Td><FitmentStatusBadge status={r.status} />{r.open_disputes > 0 ? <Badge tone="danger" className="ml-1">{r.open_disputes} open</Badge> : null}{r.tenant_id === null ? <Badge tone="info" className="ml-1">Shared</Badge> : null}</Td>
                  <Td className="text-right tabular">{r.evidence === 0 ? <span className="text-warning">0</span> : r.evidence}</Td>
                  <Td className="text-xs text-muted">{SOURCE[r.source] ?? r.source}</Td>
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
