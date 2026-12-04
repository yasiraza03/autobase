import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { FileSpreadsheet } from "lucide-react";
import { pageData } from "@/server/page-data";
import { importJobs } from "@/db/schema";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Field, Input } from "@/components/ui/field";
import { LinkTabs, PageHeader } from "@/components/ui/misc";
import { formatDateTime } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import type { Permission } from "@/server/permissions";
import { IMPORT_ENTITIES, type ImportEntity } from "@/server/modules/imports/service";
import { previewImportAction } from "./actions";

export const metadata: Metadata = { title: "Import data" };

const META: Record<ImportEntity, { label: string; permission: Permission; help: string; required: string }> = {
  products: { label: "Products", permission: "products.import", help: "Matched to existing products by SKU, barcode, or brand + OEM number.", required: "sku, name, retail_price" },
  customers: { label: "Customers", permission: "customers.manage", help: "An opening balance is posted to the customer ledger.", required: "name" },
  suppliers: { label: "Suppliers", permission: "suppliers.manage", help: "An opening balance is posted to the supplier ledger.", required: "name" },
  opening_stock: { label: "Opening stock", permission: "inventory.adjust", help: "Products are found by SKU, warehouses by name. Each row becomes an opening-stock ledger entry.", required: "sku, warehouse, qty, unit_cost" },
};

export default async function ImportsPage({ searchParams }: PageProps<"/imports">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const allowed = IMPORT_ENTITIES.filter((e) => can(ctx, META[e].permission));
  const entity = (allowed.find((e) => e === sp.entity) ?? allowed[0]) as ImportEntity | undefined;
  const jobs = await pageData(ctx, (tx) => tx.select({ id: importJobs.id, entity: importJobs.entity, filename: importJobs.filename, status: importJobs.status, totalRows: importJobs.totalRows, createdAt: importJobs.createdAt }).from(importJobs).where(eq(importJobs.tenantId, ctx.tenantId)).orderBy(desc(importJobs.createdAt)).limit(15));
  if (!entity) return <PageHeader title="Import data" description="You don't have permission to import any data." />;
  const m = META[entity];
  return (
    <div>
      <PageHeader title="Import data" description="Bring your existing records in from a spreadsheet. You'll see a preview with every problem before anything is saved." />
      <LinkTabs active={entity} tabs={allowed.map((e) => ({ key: e, label: META[e].label, href: `/imports?entity=${e}` }))} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHeader title={`Import ${m.label.toLowerCase()}`} description={m.help} />
          <CardBody>
            <ol className="mb-5 list-decimal space-y-1 pl-5 text-sm text-muted">
              <li>Download the <a className="text-accent hover:underline" href={`/api/v1/imports/template/${entity}`}>CSV template</a> or use your own file. Excel: <i>File → Save as → CSV UTF-8</i>.</li>
              <li>Required columns: <span className="font-mono text-fg">{m.required}</span>. Common alternative headings are recognised.</li>
              <li>Upload, review the preview, then confirm.</li>
            </ol>
            <ActionForm action={previewImportAction} className="space-y-4">
              <input type="hidden" name="entity" value={entity} />
              <Field label="CSV file (max 2 MB, 5,000 rows)" name="file"><Input id="file" name="file" type="file" accept=".csv,text/csv" className="py-1.5" required /></Field>
              {entity === "products" ? (
                <fieldset className="space-y-1.5 text-sm">
                  <legend className="mb-1 text-[13px] font-medium">When a product already exists</legend>
                  <label className="flex items-center gap-2"><input type="radio" name="duplicatePolicy" value="skip" defaultChecked className="accent-[var(--accent)]" /> Skip it (safe)</label>
                  <label className="flex items-center gap-2"><input type="radio" name="duplicatePolicy" value="update" className="accent-[var(--accent)]" /> Update it with the file&apos;s values (price changes need price permission and are logged)</label>
                </fieldset>
              ) : null}
              <SubmitButton pendingLabel="Reading file…">Preview import</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Recent imports" />
          {jobs.length === 0 ? <CardBody className="text-sm text-subtle">No imports yet.</CardBody> : (
            <ul className="divide-y divide-border">
              {jobs.map((j) => (
                <li key={j.id}>
                  <Link href={`/imports/${j.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2">
                    <FileSpreadsheet className="h-4 w-4 text-subtle" />
                    <span className="min-w-0 flex-1"><span className="block truncate">{j.filename ?? "Upload"}</span><span className="text-xs text-subtle">{META[j.entity as ImportEntity]?.label ?? j.entity} · {j.totalRows} rows · {formatDateTime(j.createdAt, ctx.settings.timezone)}</span></span>
                    <Badge tone={j.status === "completed" ? "success" : "warning"}>{j.status === "previewed" ? "Awaiting confirmation" : j.status}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
