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
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Compatibility record") };
}

const DISPUTE_REASONS: Record<string, string> = { does_not_fit: msg("Does not fit"), wrong_years: msg("Wrong years"), wrong_part_number: msg("Wrong part number"), needs_modification: msg("Needs modification"), other: msg("Other") };
const ACTION_LABEL: Record<string, string> = { created: msg("Created"), evidence_added: msg("Evidence added"), reviewed: msg("Marked reviewed"), verified: msg("Verified"), rejected: msg("Rejected"), reopened: msg("Reopened"), disputed: msg("Problem reported"), dispute_resolved: msg("Dispute resolved") };
const DECISION_LABEL: Record<ReviewAction, string> = { reviewed: msg("Mark reviewed"), verified: msg("Verify"), rejected: msg("Reject"), reopened: msg("Reopen") };
const STATUS_TEXT: Record<string, string> = { unverified: msg("unverified"), reviewed: msg("reviewed"), verified: msg("verified"), disputed: msg("disputed"), rejected: msg("rejected") };
const DISPUTE_STATUS: Record<string, string> = { open: msg("open"), upheld: msg("upheld"), dismissed: msg("dismissed") };

export default async function FitmentPage({ params, searchParams }: PageProps<"/parts/fitment/[id]">) {
  const ctx = await requireTenant("catalog.view");
  const t = await getT();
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
        crumbs={[{ href: "/parts/fitment", label: t("Fitment review") }, { label: d.partName }]}
        title={<span className="flex flex-wrap items-center gap-2"><Link href={`/parts/${f.partId}`} className="hover:text-accent">{d.partName}</Link><span className="text-muted rtl:-scale-x-100">→</span>{d.vehicle.label}</span>}
        description={<span className="flex flex-wrap items-center gap-2"><FitmentStatusBadge status={f.status} />{FITMENT_TYPE_LABELS[f.fitmentType] ? t(FITMENT_TYPE_LABELS[f.fitmentType]) : f.fitmentType}{d.isOwn ? null : <Badge tone="info">{t("Shared catalog")}</Badge>}{d.partSafety ? <Badge tone="warning"><ShieldAlert className="h-3 w-3" /> {t("Safety-critical")}</Badge> : null}</span>}
      />
      {sp.created ? <div className="mb-4"><Notice tone="success"><strong>{t("Recorded as unverified.")}</strong> {t("Add evidence so a reviewer can verify it.")}</Notice></div> : null}
      {f.source === "demo_seed" ? <div className="mb-4"><Notice tone="warning">{t("Demo data — illustrative only, not a real compatibility claim.")}</Notice></div> : null}
      {!d.isOwn ? <div className="mb-4"><Notice>{t("Shared catalog records are reviewed by the platform team. If it's wrong, report a problem below.")}</Notice></div> : null}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title={t("Details")} />
            <CardBody>
              <DescList items={[
                { label: t("Vehicle"), value: d.vehicle.label },
                { label: t("Years"), value: f.yearFrom || f.yearTo ? `${f.yearFrom ?? "…"}–${f.yearTo ?? t("now")}` : t("All years of this variant") },
                { label: t("Engine"), value: f.engineCode ?? d.vehicle.engineCode ?? "—" },
                { label: t("Part number"), value: d.identifierNumber ? <span className="font-mono">{d.identifierNumber} <span className="text-xs text-muted">({d.identifierKind})</span></span> : "—" },
                { label: t("Brand"), value: d.brandName ?? t("Any brand of this part") },
                { label: t("Conditions"), value: f.conditions ?? "—" },
                { label: t("Notes"), value: f.notes ?? "—" },
                { label: t("Recorded by"), value: `${d.createdByName ?? t("Shared catalog")} · ${formatDateTime(f.createdAt, tz)}` },
              ]} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("Evidence ({n})", { n: d.evidence.length })} description={t("Verification needs at least one piece of evidence.")} />
            {d.evidence.length === 0 ? <p className="px-5 py-4 text-sm text-subtle">{t("No evidence yet.")}</p> : (
              <ul className="divide-y divide-border">
                {d.evidence.map((e) => (
                  <li key={e.id} className="px-5 py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2"><Badge tone="info">{EVIDENCE_LABELS[e.kind] ? t(EVIDENCE_LABELS[e.kind]) : e.kind}</Badge><span className="text-xs text-subtle">{e.userName ?? "—"} · {formatDateTime(e.createdAt, tz)}</span></div>
                    <p className="mt-1">{e.description}</p>
                    {e.reference ? <p className="text-xs text-muted">{t("Ref: {ref}", { ref: e.reference })}</p> : null}
                  </li>
                ))}
              </ul>
            )}
            {can(ctx, "fitment.submit") ? (
              <CardBody className="border-t border-border">
                <ActionForm action={addEvidenceAction} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="fitmentId" value={f.id} />
                  <Field label={t("Kind")} name="kind"><Select id="kind" name="kind">{Object.entries(EVIDENCE_LABELS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select></Field>
                  <Field label={t("Reference")} name="reference"><Input id="reference" name="reference" placeholder={t("Catalog page, invoice no., link")} /></Field>
                  <Field label={t("What was checked")} name="description" className="sm:col-span-2"><Textarea id="description" name="description" rows={2} required placeholder={t("e.g. Fitted on customer's 2019 CD 70, clutch engaged normally")} /></Field>
                  <div className="sm:col-span-2"><SubmitButton size="sm" variant="secondary">{t("Add evidence")}</SubmitButton></div>
                </ActionForm>
              </CardBody>
            ) : null}
          </Card>
          <Card>
            <CardHeader title={t("History")} />
            <ol className="divide-y divide-border">
              {d.reviews.map((r) => (
                <li key={r.id} className="px-5 py-2.5 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{ACTION_LABEL[r.action] ? t(ACTION_LABEL[r.action]) : r.action}</span>
                    {r.fromStatus && r.toStatus && r.fromStatus !== r.toStatus ? <span className="text-xs text-muted">{STATUS_TEXT[r.fromStatus] ? t(STATUS_TEXT[r.fromStatus]) : r.fromStatus} <span className="inline-block rtl:-scale-x-100">→</span> {STATUS_TEXT[r.toStatus] ? t(STATUS_TEXT[r.toStatus]) : r.toStatus}</span> : null}
                    <span className="text-xs text-subtle">{r.userName ?? "—"} · {formatDateTime(r.createdAt, tz)}</span>
                  </div>
                  {r.note ? <p className="text-muted">{r.note}</p> : null}
                </li>
              ))}
              {d.reviews.length === 0 ? <li className="px-5 py-4 text-sm text-subtle">{t("No history recorded for this business.")}</li> : null}
            </ol>
          </Card>
        </div>
        <div className="space-y-6">
          {canReview && decisions.length ? (
            <Card>
              <CardHeader title={t("Review")} description={t("Every decision needs a note and is kept in the history.")} />
              <CardBody>
                <ActionForm action={reviewFitmentAction} className="grid gap-3">
                  <input type="hidden" name="fitmentId" value={f.id} />
                  <Field label={t("Note")} name="note"><Textarea id="note" name="note" rows={2} required placeholder={t("Why this decision?")} /></Field>
                  {decisions.includes("verified") && d.evidence.length === 0 ? <p className="text-xs text-warning">{t("Add evidence before verifying.")}</p> : null}
                  <div className="flex flex-wrap gap-2">
                    {decisions.map((a) => <SubmitButton key={a} name="decision" value={a} size="sm" variant={a === "verified" ? "primary" : a === "rejected" ? "danger" : "secondary"}>{t(DECISION_LABEL[a])}</SubmitButton>)}
                  </div>
                </ActionForm>
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title={t("Disputes")} />
            <CardBody className="space-y-4">
              {d.disputes.length === 0 ? <p className="text-sm text-subtle">{t("No problems reported.")}</p> : d.disputes.map((x) => (
                <div key={x.id} className="rounded-md border border-border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2"><span className="font-medium">{DISPUTE_REASONS[x.reason] ? t(DISPUTE_REASONS[x.reason]) : x.reason}</span><Badge tone={x.status === "open" ? "danger" : x.status === "upheld" ? "warning" : "neutral"}>{DISPUTE_STATUS[x.status] ? t(DISPUTE_STATUS[x.status]) : x.status}</Badge></div>
                  <p className="mt-1 text-muted">{x.details}</p>
                  <p className="mt-1 text-xs text-subtle">{x.userName ?? "—"} · {formatDateTime(x.createdAt, tz)}</p>
                  {x.resolutionNote ? <p className="mt-1 text-xs">{t("Resolution: {note}", { note: x.resolutionNote })}</p> : null}
                  {x.status === "open" && can(ctx, "fitment.review") ? (
                    <ActionForm action={resolveDisputeAction} className="mt-2 grid gap-2">
                      <input type="hidden" name="disputeId" value={x.id} />
                      <Input name="note" required placeholder={t("Resolution note")} aria-label={t("Resolution note")} />
                      <div className="flex gap-2">
                        <SubmitButton name="outcome" value="upheld" size="sm" variant="danger">{t("Uphold (reject mapping)")}</SubmitButton>
                        <SubmitButton name="outcome" value="dismissed" size="sm" variant="secondary">{t("Dismiss")}</SubmitButton>
                      </div>
                    </ActionForm>
                  ) : null}
                </div>
              ))}
              {can(ctx, "fitment.submit") && f.status !== "rejected" ? (
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-danger">{t("Report a problem")}</summary>
                  <ActionForm action={disputeFitmentAction} resetOnSuccess className="mt-2 grid gap-2">
                    <input type="hidden" name="fitmentId" value={f.id} />
                    <Field label={t("Reason")} name="reason"><Select id="reason" name="reason">{Object.entries(DISPUTE_REASONS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select></Field>
                    <Field label={t("What happened")} name="details"><Textarea id="details" name="details" rows={2} required /></Field>
                    <SubmitButton size="sm" variant="danger">{t("Report problem")}</SubmitButton>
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
