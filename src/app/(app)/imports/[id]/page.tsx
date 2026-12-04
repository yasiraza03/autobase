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
import { getImportJob, type ImportRow } from "@/server/modules/imports/service";
import { commitImportAction } from "../actions";

export const metadata: Metadata = { title: "Import preview" };

export default async function ImportJobPage({ params }: PageProps<"/imports/[id]">) {
  const ctx = await requireTenant();
  const { id } = await params;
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
      <PageHeader title={done ? "Import results" : "Review import"} description={`${job.filename ?? "Upload"} · ${job.entity.replace("_", " ")}`} crumbs={[{ href: `/imports?entity=${job.entity}`, label: "Import" }, { label: job.filename ?? "Upload" }]} />
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        {done && meta.summary ? (
          <>
            <Stat label="Created" value={meta.summary.created} tone="success" />
            <Stat label="Updated" value={meta.summary.updated} />
            <Stat label="Skipped (already existed)" value={meta.summary.skipped} />
            <Stat label="Failed" value={meta.summary.failed} tone={meta.summary.failed ? "danger" : undefined} />
          </>
        ) : (
          <>
            <Stat label="Rows in file" value={job.totalRows} />
            <Stat label="Ready" value={job.validRows} tone="success" />
            <Stat label="Already exist" value={job.duplicateRows} sub={job.duplicatePolicy === "update" ? "Will be updated" : "Will be skipped"} />
            <Stat label="With problems" value={job.errorRows} tone={job.errorRows ? "danger" : undefined} sub="Will not be imported" />
          </>
        )}
      </div>
      {meta.unmapped?.length ? <div className="mb-5"><Notice tone="info">These columns were not recognised and will be ignored: <span className="font-mono">{meta.unmapped.join(", ")}</span></Notice></div> : null}
      {!done ? (
        <form action={commitImportAction} className="mb-5 flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={job.id} />
          <button type="submit" disabled={job.validRows + (job.duplicatePolicy === "update" ? job.duplicateRows : 0) === 0} className={buttonClass("primary")}>Import {job.validRows + (job.duplicatePolicy === "update" ? job.duplicateRows : 0)} rows</button>
          <span className="text-sm text-muted">Rows with problems are listed below and won&apos;t be imported. Fix them in your file and upload again.</span>
        </form>
      ) : null}
      <Card>
        <CardHeader title="Rows" description="Each row shows exactly what will happen, or what happened." />
        <Table>
          <THead><tr><Th>Row</Th>{cols.map((c) => <Th key={c}>{c}</Th>)}<Th>Status</Th></tr></THead>
          <TBody>
            {rows.slice(0, 1000).map((r) => (
              <Tr key={r.row}>
                <Td className="tabular text-subtle">{r.row}</Td>
                {cols.map((c) => <Td key={c} className="max-w-48 truncate">{String(r.data[c] ?? "")}</Td>)}
                <Td className="min-w-56">
                  {r.result ? (
                    <Badge tone={r.result === "failed" ? "danger" : r.result === "skipped" ? "neutral" : "success"}>{r.result}</Badge>
                  ) : (
                    <Badge tone={r.status === "error" ? "danger" : r.status === "duplicate" ? "warning" : "success"}>{r.status === "valid" ? "ready" : r.status}</Badge>
                  )}
                  {r.resultMessage || r.errors.length || r.duplicateOf ? <div className="mt-1 text-xs text-muted">{r.resultMessage ?? (r.errors.length ? r.errors.join("; ") : `Matches ${r.duplicateOf?.label}`)}</div> : null}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
        {rows.length > 1000 ? <p className="border-t border-border px-4 py-3 text-xs text-subtle">Showing the first 1,000 of {rows.length} rows.</p> : null}
      </Card>
    </div>
  );
}
