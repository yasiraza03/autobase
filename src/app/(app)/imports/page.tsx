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
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";
import { previewImportAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Import data") };
}

const META: Record<ImportEntity, { label: string; title: string; permission: Permission; help: string; required: string }> = {
  products: { label: msg("Products"), title: msg("Import products"), permission: "products.import", help: msg("Matched to existing products by SKU, barcode, or brand + OEM number."), required: "sku, name, retail_price" },
  customers: { label: msg("Customers"), title: msg("Import customers"), permission: "customers.manage", help: msg("An opening balance is posted to the customer ledger."), required: "name" },
  suppliers: { label: msg("Suppliers"), title: msg("Import suppliers"), permission: "suppliers.manage", help: msg("An opening balance is posted to the supplier ledger."), required: "name" },
  opening_stock: { label: msg("Opening stock"), title: msg("Import opening stock"), permission: "inventory.adjust", help: msg("Products are found by SKU, warehouses by name. Each row becomes an opening-stock ledger entry."), required: "sku, warehouse, qty, unit_cost" },
};

// Excel's own menu path; Excel shows it in English.
const EXCEL_MENU = "File → Save as → CSV UTF-8";

const JOB_STATUS: Record<string, string> = { previewed: msg("Awaiting confirmation"), processing: msg("Processing"), completed: msg("Completed"), failed: msg("Failed") };

export default async function ImportsPage({ searchParams }: PageProps<"/imports">) {
  const ctx = await requireTenant();
  const sp = await searchParams;
  const t = await getT();
  const allowed = IMPORT_ENTITIES.filter((e) => can(ctx, META[e].permission));
  const entity = (allowed.find((e) => e === sp.entity) ?? allowed[0]) as ImportEntity | undefined;
  const jobs = await pageData(ctx, (tx) => tx.select({ id: importJobs.id, entity: importJobs.entity, filename: importJobs.filename, status: importJobs.status, totalRows: importJobs.totalRows, createdAt: importJobs.createdAt }).from(importJobs).where(eq(importJobs.tenantId, ctx.tenantId)).orderBy(desc(importJobs.createdAt)).limit(15));
  if (!entity) return <PageHeader title={t("Import data")} description={t("You don't have permission to import any data.")} />;
  const m = META[entity];
  // Whole sentences are translated; the link / code part is put back where {x} sits.
  const [dl1, dl2] = t("Download the {link} or use your own file.").split("{link}");
  const [xl1, xl2] = t("In Excel: {steps}.").split("{steps}");
  const [rc1, rc2] = t("Required columns: {columns}. Common alternative headings are recognised.").split("{columns}");
  return (
    <div>
      <PageHeader title={t("Import data")} description={t("Bring your existing records in from a spreadsheet. You'll see a preview with every problem before anything is saved.")} />
      <LinkTabs active={entity} tabs={allowed.map((e) => ({ key: e, label: t(META[e].label), href: `/imports?entity=${e}` }))} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardHeader title={t(m.title)} description={t(m.help)} />
          <CardBody>
            <ol className="mb-5 list-decimal space-y-1 ps-5 text-sm text-muted">
              <li>{dl1}<a className="text-accent hover:underline" href={`/api/v1/imports/template/${entity}`}>{t("CSV template")}</a>{dl2} {xl1}<i dir="ltr">{EXCEL_MENU}</i>{xl2}</li>
              <li>{rc1}<span className="font-mono text-fg" dir="ltr">{m.required}</span>{rc2}</li>
              <li>{t("Upload, review the preview, then confirm.")}</li>
            </ol>
            <ActionForm action={previewImportAction} className="space-y-4">
              <input type="hidden" name="entity" value={entity} />
              <Field label={t("CSV file (max 2 MB, 5,000 rows)")} name="file"><Input id="file" name="file" type="file" accept=".csv,text/csv" className="py-1.5" required /></Field>
              {entity === "products" ? (
                <fieldset className="space-y-1.5 text-sm">
                  <legend className="mb-1 text-[13px] font-medium">{t("When a product already exists")}</legend>
                  <label className="flex items-center gap-2"><input type="radio" name="duplicatePolicy" value="skip" defaultChecked className="accent-[var(--accent)]" /> {t("Skip it (safe)")}</label>
                  <label className="flex items-center gap-2"><input type="radio" name="duplicatePolicy" value="update" className="accent-[var(--accent)]" /> {t("Update it with the file's values (price changes need price permission and are logged)")}</label>
                </fieldset>
              ) : null}
              <SubmitButton pendingLabel={t("Reading file…")}>{t("Preview import")}</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("Recent imports")} />
          {jobs.length === 0 ? <CardBody className="text-sm text-subtle">{t("No imports yet.")}</CardBody> : (
            <ul className="divide-y divide-border">
              {jobs.map((j) => (
                <li key={j.id}>
                  <Link href={`/imports/${j.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2">
                    <FileSpreadsheet className="h-4 w-4 text-subtle" />
                    <span className="min-w-0 flex-1"><span className="block truncate">{j.filename ?? t("Upload")}</span><span className="text-xs text-subtle">{META[j.entity as ImportEntity] ? t(META[j.entity as ImportEntity].label) : j.entity} · {t("{n} rows", { n: j.totalRows })} · {formatDateTime(j.createdAt, ctx.settings.timezone)}</span></span>
                    <Badge tone={j.status === "completed" ? "success" : "warning"}>{JOB_STATUS[j.status] ? t(JOB_STATUS[j.status]) : j.status}</Badge>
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
