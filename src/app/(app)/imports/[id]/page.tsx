import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageData } from "@/server/page-data";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Notice, PageHeader, Stat } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { isAppError } from "@/lib/errors";
import { requireTenant } from "@/server/context";
import { getImportJob, type ImportRow, type RowIssue } from "@/server/modules/imports/service";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";
import { commitImportAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Import preview") };
}

const ENTITY: Record<string, string> = { products: msg("Products"), customers: msg("Customers"), suppliers: msg("Suppliers"), opening_stock: msg("Opening stock") };
const ROW_RESULT: Record<string, string> = { created: msg("created"), updated: msg("updated"), skipped: msg("skipped"), failed: msg("failed") };
const ROW_STATUS: Record<string, string> = { valid: msg("ready"), error: msg("error"), duplicate: msg("duplicate") };

export default async function ImportJobPage({ params }: PageProps<"/imports/[id]">) {
  const ctx = await requireTenant();
  const { id } = await params;
  const t = await getT();
  const issues = (list: RowIssue[]) => list.map((i) => (i.field ? `${i.field}: ` : "") + t(i.m, i.p)).join("; ");
  const job = await pageData(ctx, (tx) => getImportJob(tx, ctx, id)).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const rows = job.rows as ImportRow[];
  const meta = (job.result ?? {}) as { mapped?: Record<string, string>; unmapped?: string[]; summary?: { created: number; updated: number; skipped: number; failed: number } };
  const done = job.status === "completed";
  const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(r.data)))).filter((c) => !c.endsWith("Id")).slice(0, 6);
  return (
    <div>
      <PageHeader title={done ? t("Import results") : t("Review import")} description={`${job.filename ?? t("Upload")} · ${ENTITY[job.entity] ? t(ENTITY[job.entity]) : job.entity.replace("_", " ")}`} crumbs={[{ href: `/imports?entity=${job.entity}`, label: t("Import") }, { label: job.filename ?? t("Upload") }]} />
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        {done && meta.summary ? (
          <>
            <Stat label={t("Created")} value={meta.summary.created} tone="success" />
            <Stat label={t("Updated")} value={meta.summary.updated} />
            <Stat label={t("Skipped (already existed)")} value={meta.summary.skipped} />
            <Stat label={t("Failed")} value={meta.summary.failed} tone={meta.summary.failed ? "danger" : undefined} />
          </>
        ) : (
          <>
            <Stat label={t("Rows in file")} value={job.totalRows} />
            <Stat label={t("Ready")} value={job.validRows} tone="success" />
            <Stat label={t("Already exist")} value={job.duplicateRows} sub={job.duplicatePolicy === "update" ? t("Will be updated") : t("Will be skipped")} />
            <Stat label={t("With problems")} value={job.errorRows} tone={job.errorRows ? "danger" : undefined} sub={t("Will not be imported")} />
          </>
        )}
      </div>
      {meta.unmapped?.length ? <div className="mb-5"><Notice tone="info">{t("These columns were not recognised and will be ignored:")} <span className="font-mono" dir="ltr">{meta.unmapped.join(", ")}</span></Notice></div> : null}
      {!done ? (
        <form action={commitImportAction} className="mb-5 flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={job.id} />
          <button type="submit" disabled={job.validRows + (job.duplicatePolicy === "update" ? job.duplicateRows : 0) === 0} className={buttonClass("primary")}>{t("Import {n} rows", { n: job.validRows + (job.duplicatePolicy === "update" ? job.duplicateRows : 0) })}</button>
          <span className="text-sm text-muted">{t("Rows with problems are listed below and won't be imported. Fix them in your file and upload again.")}</span>
        </form>
      ) : null}
      <Card>
        <CardHeader title={t("Rows")} description={t("Each row shows exactly what will happen, or what happened.")} />
        <Table>
          <THead><tr><Th>{t("Row")}</Th>{cols.map((c) => <Th key={c}>{c}</Th>)}<Th>{t("Status")}</Th></tr></THead>
          <TBody>
            {rows.slice(0, 1000).map((r) => (
              <Tr key={r.row}>
                <Td className="tabular text-subtle">{r.row}</Td>
                {cols.map((c) => <Td key={c} className="max-w-48 truncate">{String(r.data[c] ?? "")}</Td>)}
                <Td className="min-w-56">
                  {r.result ? (
                    <Badge tone={r.result === "failed" ? "danger" : r.result === "skipped" ? "neutral" : "success"}>{ROW_RESULT[r.result] ? t(ROW_RESULT[r.result]) : r.result}</Badge>
                  ) : (
                    <Badge tone={r.status === "error" ? "danger" : r.status === "duplicate" ? "warning" : "success"}>{ROW_STATUS[r.status] ? t(ROW_STATUS[r.status]) : r.status}</Badge>
                  )}
                  {r.resultMessage || r.errors.length || r.duplicateOf ? <div className="mt-1 text-xs text-muted">{r.resultMessage ? (r.resultIssues ? issues(r.resultIssues) : r.resultMessage) : r.errors.length ? (r.issues ? issues(r.issues) : r.errors.join("; ")) : t("Matches {label}", { label: r.duplicateOf?.label ?? "" })}</div> : null}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
        {rows.length > 1000 ? <p className="border-t border-border px-4 py-3 text-xs text-subtle">{t("Showing the first 1,000 of {n} rows.", { n: rows.length })}</p> : null}
      </Card>
    </div>
  );
}
