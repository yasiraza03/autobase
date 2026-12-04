import type { Metadata } from "next";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { DescList, Notice, PageHeader } from "@/components/ui/misc";
import { EVIDENCE_LABELS, FITMENT_TYPE_LABELS, FitmentStatusBadge } from "@/components/domain/labels";
import { formatDateTime } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { getFitmentDetail, REVIEW_TRANSITIONS, type ReviewAction } from "@/server/modules/catalog/fitment";
import { addEvidenceAction, disputeFitmentAction, resolveDisputeAction, reviewFitmentAction } from "../../actions";

export const metadata: Metadata = { title: "Compatibility record" };

const DISPUTE_REASONS: Record<string, string> = { does_not_fit: "Does not fit", wrong_years: "Wrong years", wrong_part_number: "Wrong part number", needs_modification: "Needs modification", other: "Other" };
const ACTION_LABEL: Record<string, string> = { created: "Created", evidence_added: "Evidence added", reviewed: "Marked reviewed", verified: "Verified", rejected: "Rejected", reopened: "Reopened", disputed: "Problem reported", dispute_resolved: "Dispute resolved" };
const DECISION_LABEL: Record<ReviewAction, string> = { reviewed: "Mark reviewed", verified: "Verify", rejected: "Reject", reopened: "Reopen" };

export default async function FitmentPage({ params, searchParams }: PageProps<"/parts/fitment/[id]">) {
  const ctx = await requireTenant("catalog.view");
  const { id } = await params;
  const sp = await searchParams;
  const tz = ctx.settings.timezone;
  const d = await pageData(ctx, (tx) => getFitmentDetail(tx, ctx, id));
  const f = d.fitment;
  const decisions = (Object.keys(REVIEW_TRANSITIONS) as ReviewAction[]).filter((a) => REVIEW_TRANSITIONS[a].from.includes(f.status));
  const canReview = d.isOwn && can(ctx, "fitment.review");
  return (
    <div>
      <PageHeader
        crumbs={[{ href: "/parts/fitment", label: "Fitment review" }, { label: d.partName }]}
        title={<span className="flex flex-wrap items-center gap-2"><Link href={`/parts/${f.partId}`} className="hover:text-accent">{d.partName}</Link><span className="text-muted">→</span>{d.vehicle.label}</span>}
        description={<span className="flex flex-wrap items-center gap-2"><FitmentStatusBadge status={f.status} />{FITMENT_TYPE_LABELS[f.fitmentType]}{d.isOwn ? null : <Badge tone="info">Shared catalog</Badge>}{d.partSafety ? <Badge tone="warning"><ShieldAlert className="h-3 w-3" /> Safety-critical</Badge> : null}</span>}
      />
      {sp.created ? <div className="mb-4"><Notice tone="success">Recorded as <strong>unverified</strong>. Add evidence so a reviewer can verify it.</Notice></div> : null}
      {f.source === "demo_seed" ? <div className="mb-4"><Notice tone="warning">Demo data — illustrative only, not a real compatibility claim.</Notice></div> : null}
      {!d.isOwn ? <div className="mb-4"><Notice>Shared catalog records are reviewed by the platform team. If it&apos;s wrong, report a problem below.</Notice></div> : null}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Details" />
            <CardBody>
              <DescList items={[
                { label: "Vehicle", value: d.vehicle.label },
                { label: "Years", value: f.yearFrom || f.yearTo ? `${f.yearFrom ?? "…"}–${f.yearTo ?? "now"}` : "All years of this variant" },
                { label: "Engine", value: f.engineCode ?? d.vehicle.engineCode ?? "—" },
                { label: "Part number", value: d.identifierNumber ? <span className="font-mono">{d.identifierNumber} <span className="text-xs text-muted">({d.identifierKind})</span></span> : "—" },
                { label: "Brand", value: d.brandName ?? "Any brand of this part" },
                { label: "Conditions", value: f.conditions ?? "—" },
                { label: "Notes", value: f.notes ?? "—" },
                { label: "Recorded by", value: `${d.createdByName ?? "Shared catalog"} · ${formatDateTime(f.createdAt, tz)}` },
              ]} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={`Evidence (${d.evidence.length})`} description="Verification needs at least one piece of evidence." />
            {d.evidence.length === 0 ? <p className="px-5 py-4 text-sm text-subtle">No evidence yet.</p> : (
              <ul className="divide-y divide-border">
                {d.evidence.map((e) => (
                  <li key={e.id} className="px-5 py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2"><Badge tone="info">{EVIDENCE_LABELS[e.kind] ?? e.kind}</Badge><span className="text-xs text-subtle">{e.userName ?? "—"} · {formatDateTime(e.createdAt, tz)}</span></div>
                    <p className="mt-1">{e.description}</p>
                    {e.reference ? <p className="text-xs text-muted">Ref: {e.reference}</p> : null}
                  </li>
                ))}
              </ul>
            )}
            {can(ctx, "fitment.submit") ? (
              <CardBody className="border-t border-border">
                <ActionForm action={addEvidenceAction} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="fitmentId" value={f.id} />
                  <Field label="Kind" name="kind"><Select id="kind" name="kind">{Object.entries(EVIDENCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                  <Field label="Reference" name="reference"><Input id="reference" name="reference" placeholder="Catalog page, invoice no., link" /></Field>
                  <Field label="What was checked" name="description" className="sm:col-span-2"><Textarea id="description" name="description" rows={2} required placeholder="e.g. Fitted on customer's 2019 CD 70, clutch engaged normally" /></Field>
                  <div className="sm:col-span-2"><SubmitButton size="sm" variant="secondary">Add evidence</SubmitButton></div>
                </ActionForm>
              </CardBody>
            ) : null}
          </Card>
          <Card>
            <CardHeader title="History" />
            <ol className="divide-y divide-border">
              {d.reviews.map((r) => (
                <li key={r.id} className="px-5 py-2.5 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{ACTION_LABEL[r.action] ?? r.action}</span>
                    {r.fromStatus && r.toStatus && r.fromStatus !== r.toStatus ? <span className="text-xs text-muted">{r.fromStatus} → {r.toStatus}</span> : null}
                    <span className="text-xs text-subtle">{r.userName ?? "—"} · {formatDateTime(r.createdAt, tz)}</span>
                  </div>
                  {r.note ? <p className="text-muted">{r.note}</p> : null}
                </li>
              ))}
              {d.reviews.length === 0 ? <li className="px-5 py-4 text-sm text-subtle">No history recorded for this business.</li> : null}
            </ol>
          </Card>
        </div>
        <div className="space-y-6">
          {canReview && decisions.length ? (
            <Card>
              <CardHeader title="Review" description="Every decision needs a note and is kept in the history." />
              <CardBody>
                <ActionForm action={reviewFitmentAction} className="grid gap-3">
                  <input type="hidden" name="fitmentId" value={f.id} />
                  <Field label="Note" name="note"><Textarea id="note" name="note" rows={2} required placeholder="Why this decision?" /></Field>
                  {decisions.includes("verified") && d.evidence.length === 0 ? <p className="text-xs text-warning">Add evidence before verifying.</p> : null}
                  <div className="flex flex-wrap gap-2">
                    {decisions.map((a) => <SubmitButton key={a} name="decision" value={a} size="sm" variant={a === "verified" ? "primary" : a === "rejected" ? "danger" : "secondary"}>{DECISION_LABEL[a]}</SubmitButton>)}
                  </div>
                </ActionForm>
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Disputes" />
            <CardBody className="space-y-4">
              {d.disputes.length === 0 ? <p className="text-sm text-subtle">No problems reported.</p> : d.disputes.map((x) => (
                <div key={x.id} className="rounded-md border border-border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2"><span className="font-medium">{DISPUTE_REASONS[x.reason] ?? x.reason}</span><Badge tone={x.status === "open" ? "danger" : x.status === "upheld" ? "warning" : "neutral"}>{x.status}</Badge></div>
                  <p className="mt-1 text-muted">{x.details}</p>
                  <p className="mt-1 text-xs text-subtle">{x.userName ?? "—"} · {formatDateTime(x.createdAt, tz)}</p>
                  {x.resolutionNote ? <p className="mt-1 text-xs">Resolution: {x.resolutionNote}</p> : null}
                  {x.status === "open" && can(ctx, "fitment.review") ? (
                    <ActionForm action={resolveDisputeAction} className="mt-2 grid gap-2">
                      <input type="hidden" name="disputeId" value={x.id} />
                      <Input name="note" required placeholder="Resolution note" aria-label="Resolution note" />
                      <div className="flex gap-2">
                        <SubmitButton name="outcome" value="upheld" size="sm" variant="danger">Uphold (reject mapping)</SubmitButton>
                        <SubmitButton name="outcome" value="dismissed" size="sm" variant="secondary">Dismiss</SubmitButton>
                      </div>
                    </ActionForm>
                  ) : null}
                </div>
              ))}
              {can(ctx, "fitment.submit") && f.status !== "rejected" ? (
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-danger">Report a problem</summary>
                  <ActionForm action={disputeFitmentAction} resetOnSuccess className="mt-2 grid gap-2">
                    <input type="hidden" name="fitmentId" value={f.id} />
                    <Field label="Reason" name="reason"><Select id="reason" name="reason">{Object.entries(DISPUTE_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                    <Field label="What happened" name="details"><Textarea id="details" name="details" rows={2} required /></Field>
                    <SubmitButton size="sm" variant="danger">Report problem</SubmitButton>
                  </ActionForm>
                </details>
              ) : null}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
