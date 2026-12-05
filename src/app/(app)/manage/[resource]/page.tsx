import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronDown, Plus, Search } from "lucide-react";
import { pageData } from "@/server/page-data";
import { can, requireTenant } from "@/server/context";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";
import type { T } from "@/i18n/translate";
import { manageResource, type ManageField, type ManageResource } from "@/lib/manage-resources";
import { formatDate, formatDateTime, localDateString } from "@/lib/dates";
import { COST_FIELDS, DETAIL_LABELS, DETAIL_VALUES, MONEY_FIELDS, RECORD_RELATIONS, type RecordDetailsData } from "@/lib/record-details";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { RowSelection, TableSelection } from "@/components/manage/table-interactions";
import { RecordDetails } from "@/components/manage/record-details";
import { formatRupees } from "@/lib/money";
import { getRecord, listManaged, relationOptions, recordControls } from "@/server/modules/manage/service";
import type { RecordRow } from "@/server/modules/manage/common";
import { Card, CardBody } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { ButtonLink } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { EmptyState, Notice, PageHeader } from "@/components/ui/misc";
import { ReferencePicker } from "@/components/manage/reference-picker";
import { RemoveButton } from "@/components/manage/remove-button";
import { LineItems, type Line } from "@/components/products/line-items";
import { assignableRoles } from "@/server/permissions";
import { operateManagedAction, saveManagedAction } from "../actions";

type Props = { params: Promise<{ resource: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type Labels = Map<string, Map<string, string>>;
const COLUMNS: Record<string, string> = {
  number: msg("Number"), status: msg("Status"), createdAt: msg("Added"), spentOn: msg("Date"), paidAt: msg("Date"),
  orderedTotal: msg("Order total"), payableTotal: msg("Total"), total: msg("Total"), avgCost: msg("Average cost"),
  movementType: msg("Type"), isActive: msg("Active"), fullName: msg("Name"), email: msg("Email"),
  customerId: msg("Customer"), supplierId: msg("Supplier"), productId: msg("Item"), warehouseId: msg("Store / godown"), isDefault: msg("Default warehouse"),
};
const STATUS: Record<string, string> = {
  draft: msg("Draft"), ordered: msg("Ordered"), partially_received: msg("Partly received"), received: msg("Received"), cancelled: msg("Cancelled"),
  completed: msg("Completed"), voided: msg("Bill cancelled"), in_transit: msg("On the way"), open: msg("Open"), posted: msg("Posted"),
  active: msg("Active"), disabled: msg("Disabled"), unverified: msg("Unverified"), reviewed: msg("Reviewed"), verified: msg("Verified"), disputed: msg("Disputed"), rejected: msg("Rejected"),
  opening_stock: msg("Opening stock"), adjustment: msg("Correction"), damage: msg("Damage"), count_correction: msg("Stock correction"),
};

export async function generateMetadata({ params }: Props) {
  const resource = manageResource((await params).resource);
  const t = await getT();
  return { title: resource ? t(resource.label) : t("Manage shop") };
}

function heading(resource: ManageResource, key: string, t: T) { return t(resource.fields.find((f) => f.key === key)?.label ?? COLUMNS[key] ?? DETAIL_LABELS[key] ?? msg("Details")); }

function displayValue(resource: ManageResource, key: string, value: unknown, labels: Labels, t: T, tz: string): ReactNode {
  if (value === null || value === undefined || value === "") return "—";
  const field = resource.fields.find((f) => f.key === key);
  const relation = field?.relation ?? RECORD_RELATIONS[key];
  if (relation) return labels.get(relation)?.get(String(value)) ?? t("Unavailable record");
  if (typeof value === "boolean") return key === "isActive" ? (value ? t("Active") : t("Archived")) : value ? t("Yes") : t("No");
  if (field?.type === "money" || MONEY_FIELDS.has(key)) {
    return <bdi dir="ltr" className="tabular">{formatRupees(String(value))}</bdi>;
  }
  if (key.endsWith("At")) return formatDateTime(String(value), tz);
  if (field?.type === "date") return formatDate(String(value), tz);
  const choice = field?.choices?.find((option) => option.value === value);
  if (choice) return t(choice.label);
  if (STATUS[String(value)] || DETAIL_VALUES[String(value)]) return t(STATUS[String(value)] ?? DETAIL_VALUES[String(value)]);
  return String(value);
}

function rowName(resource: ManageResource, row: RecordRow, labels: Labels, t: T): string {
  const display = displayValue(resource, resource.display, row[resource.display], labels, t, "Asia/Karachi");
  return typeof display === "string" ? display : String(row[resource.display] ?? t(resource.label));
}

function removalText(resource: ManageResource, t: T) {
  if (resource.removal === "archive") return { label: t("Archive"), description: t("Hide this record from new work. Its bills, stock and account history stay saved. You can restore it later.") };
  if (resource.removal === "disable") return { label: t("Disable access"), description: t("This person will no longer be able to use this shop. Their past work stays saved.") };
  if (resource.key === "inventory") return { label: t("Clear stock"), description: t("Set the stock here to zero. A correction will be added to stock history.") };
  if (resource.removal === "reverse") return { label: t("Undo entry"), description: t("Undo this entry and correct the stock or account balance. The original history stays saved.") };
  if (resource.removal === "cancel") return { label: t("Cancel entry"), description: t("Cancel this entry. Related stock and account changes will be reversed when needed.") };
  if (resource.removal === "reject") return { label: t("Reject fitting"), description: t("This fitting will stop being recommended. Its review history stays saved.") };
  return { label: t("Delete"), description: t("Delete this record? Records that are still in use are protected. This cannot be undone.") };
}

export default async function ManageResourcePage({ params, searchParams }: Props) {
  const key = (await params).resource;
  const resource = manageResource(key);
  if (!resource) notFound();
  const ctx = await requireTenant(resource.read);
  const t = await getT();
  const sp = await searchParams;
  const s = (name: string) => typeof sp[name] === "string" ? sp[name] as string : undefined;
  const filters = Object.fromEntries([...Object.keys(RECORD_RELATIONS), "referenceId"].filter((field) => s(field)).map((field) => [field, s(field)!]));
  const options = { ...filters, q: (s("q") ?? "").slice(0, 100), page: Math.max(1, Math.min(100_000, Math.floor(Number(s("page")) || 1))), archived: ["active", "archived", "all"].includes(s("archived") ?? "") ? s("archived")! : "active" };
  const selectedId = s("id");
  const creating = s("new") === "1";
  const data = await pageData(ctx, async (tx) => {
    const list = await listManaged(tx, ctx, key, options);
    const selected = selectedId ? await getRecord(tx, ctx, key, selectedId) : null;
    const ids = new Map<string, Set<string>>();
    for (const row of [...list.rows, ...(selected ? [selected] : [])]) for (const field of [...resource.fields, ...resource.columns.map((key) => ({ key, relation: RECORD_RELATIONS[key] }))]) {
      if (field.relation && row[field.key]) {
        if (!ids.has(field.relation)) ids.set(field.relation, new Set());
        ids.get(field.relation)!.add(String(row[field.key]));
      }
    }
    const labels: Labels = new Map();
    for (const [relation, values] of ids) labels.set(relation, new Map((await relationOptions(tx, ctx, relation, [...values])).map((row) => [row.id, row.label])));
    return { ...list, selected, labels };
  });
  const editable = data.selected ? data.selected.controls.edit : creating && !resource.readOnly && can(ctx, resource.write);
  const controls = data.selected?.controls;
  const fields = resource.fields.filter((f) => !((creating && f.editOnly) || (!creating && f.createOnly) || (f.permission && !can(ctx, f.permission))));
  // Uncontrolled controls must remount when saved/restored data changes.
  const editorKey = JSON.stringify([key, selectedId ?? "new", fields.map((field) => data.selected?.[field.key]), data.selected?.items]);
  const columns = resource.columns.filter((column) => (can(ctx, "products.view_cost") || !COST_FIELDS.has(column)));
  const href = (patch: Record<string, string>) => `/manage/${key}?${new URLSearchParams({ ...filters, q: options.q, archived: options.archived, ...patch })}`;
  const fullHref = data.selected && key === "restock" ? `/purchases/${data.selected.purchaseOrderId}` : data.selected && resource.detailHref ? resource.detailHref.endsWith("/") ? `${resource.detailHref}${data.selected.id}` : resource.detailHref : undefined;
  const removal = removalText(resource, t);

  const renderField = (f: ManageField) => {
    let value = data.selected?.[f.key] ?? f.initial ?? "";
    if (f.type === "date" && value) value = localDateString(new Date(String(value)), ctx.settings.timezone);
    if (creating && f.type === "date" && f.required) value = localDateString(new Date(), ctx.settings.timezone);
    if (f.type === "checkbox") return <div key={f.key} className="min-h-11 sm:col-span-2"><Checkbox id={f.key} name={f.key} label={t(f.label)} defaultChecked={Boolean(value)} /></div>;
    if (f.type === "items") return <Field key={f.key} label={t(f.label)} name={f.key} required className="min-w-0 sm:col-span-2"><LineItems initial={(data.selected?.items ?? []) as Line[]} withCost={key !== "transfers"} showStock={key === "transfers"} /></Field>;
    if (f.relation) {
      const initial = value ? { id: String(value), label: data.labels.get(f.relation)?.get(String(value)) ?? String(value) } : undefined;
      return <Field key={f.key} label={t(f.label)} name={f.key} required={f.required}><ReferencePicker key={`${selectedId ?? "new"}:${f.key}`} name={f.key} resource={f.relation} label={t(f.label)} initial={initial} required={f.required} /></Field>;
    }
    const readOnly = !!data.selected && key === "products" && ["costPrice", "retailPrice", "wholesalePrice"].includes(f.key) && !can(ctx, "products.price");
    if (f.choices) {
      const choices = key === "team" && f.key === "role" ? f.choices.filter((choice) => assignableRoles(ctx.role).includes(choice.value as typeof ctx.role)) : f.choices;
      return <Field key={f.key} label={t(f.label)} name={f.key} required={f.required}><Select id={f.key} name={f.key} defaultValue={String(value || choices[0]?.value || "")} required={f.required} className="min-h-11">{choices.map((choice) => <option key={choice.value} value={choice.value}>{t(choice.label)}</option>)}</Select></Field>;
    }
    if (f.type === "textarea") return <Field key={f.key} label={t(f.label)} name={f.key} required={f.required} className="sm:col-span-2"><Textarea id={f.key} name={f.key} defaultValue={String(value)} rows={3} required={f.required} /></Field>;
    return <Field key={f.key} label={t(f.label)} name={f.key} required={f.required}><Input id={f.key} name={f.key} type={f.type === "date" || f.type === "email" || f.type === "tel" ? f.type : f.type === "number" ? "number" : "text"} step={f.key === "taxPercent" ? "any" : f.type === "number" ? 1 : undefined} min={f.type === "number" ? 0 : undefined} inputMode={f.type === "money" ? "decimal" : f.type === "number" ? "numeric" : undefined} defaultValue={String(value)} required={f.required} readOnly={readOnly} className="min-h-11" /></Field>;
  };

  const actionForm = (operation: string, label: string) => data.selected ? (<ActionForm key={operation} action={operateManagedAction} inlineMessage>
    <input type="hidden" name="resource" value={key} /><input type="hidden" name="recordId" value={data.selected.id} /><input type="hidden" name="operation" value={operation} /><SubmitButton variant="secondary" size="lg" pendingLabel={t("Saving…")}>{label}</SubmitButton>
  </ActionForm>) : null;

  return <div className="space-y-5">
    <PageHeader title={t(resource.label)} description={t(resource.description)} crumbs={[{ href: "/manage", label: t("Manage shop") }, { label: t(resource.label) }]} actions={can(ctx, resource.write) && (!resource.readOnly || resource.createHref) ? <ButtonLink size="lg" variant="primary" href={resource.createHref ?? href({ new: "1" })}><Plus className="h-5 w-5" />{key === "sales" ? t("Sell") : key === "team" ? t("Invite staff") : t("Add new")}</ButtonLink> : undefined} />
    {s("saved") ? <Notice tone="success">{t("Changes saved.")}</Notice> : null}
    {s("removed") ? <Notice tone="success">{t("Done. The record has been updated or removed.")}</Notice> : null}

    {data.selected || creating ? <Card id="record-editor" className="min-w-0">
      <CardBody className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">{creating ? t("Add new") : rowName(resource, data.selected!, data.labels, t)}</h2>{controls?.shared ? <p className="mt-1 text-sm text-muted">{t("Shared catalog · available to every shop. Your own records can be edited here.")}</p> : null}</div><ButtonLink href={href({})} size="lg">{t("Close")}</ButtonLink></div>
        {data.selected ? <RecordDetails data={data.selected.details as RecordDetailsData} timezone={ctx.settings.timezone} /> : null}
        {editable ? (<details open={creating || s("edit") === "1"} className="rounded-sm border border-border"><summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold">{creating ? t("Add new") : t("Edit record")}</summary><ActionForm key={editorKey} action={saveManagedAction} className="space-y-5 p-4">
          <input type="hidden" name="resource" value={key} />{data.selected ? <input type="hidden" name="recordId" value={data.selected.id} /> : null}
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">{fields.filter((f) => !f.advanced).map(renderField)}</div>
          {fields.some((f) => f.advanced) ? <details className="group rounded-lg border border-border"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-medium">{t("More details (optional)")}<ChevronDown className="h-5 w-5 transition-transform group-open:rotate-180" /></summary><div className="grid min-w-0 gap-4 border-t border-border p-4 sm:grid-cols-2">{fields.filter((f) => f.advanced).map(renderField)}</div></details> : null}
          {key === "counts" && data.selected ? <div className="space-y-3"><h3 className="text-base font-semibold">{t("Count the items on your shelf")}</h3>{(data.selected.items as Record<string, unknown>[]).map((item) => <label key={String(item.id)} className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border p-3"><span className="min-w-0 flex-1 text-sm font-medium">{String(item.name)}<span className="block text-xs text-muted">{t("Stock shows {n}", { n: Number(item.expectedQty) })}</span></span><Input name={`counted.${item.id}`} type="number" min={0} step={1} defaultValue={item.countedQty == null ? "" : String(item.countedQty)} aria-label={t("Counted quantity for {name}", { name: String(item.name) })} className="h-11 w-28" /></label>)}</div> : null}
          <div className="flex flex-wrap gap-3"><SubmitButton size="lg" pendingLabel={t("Saving…")}>{creating ? t("Save record") : t("Save changes")}</SubmitButton><ButtonLink href={href({})} size="lg">{t("Back to list")}</ButtonLink></div>
        </ActionForm></details>) : null}
        <div className="flex flex-wrap items-start gap-3 border-t border-border pt-4">
          {fullHref ? <ButtonLink href={fullHref} size="lg">{key === "restock" ? t("Open purchase order") : t("Open full record")}</ButtonLink> : null}
          {data.selected?.isActive === false && can(ctx, resource.write) && !controls?.shared ? actionForm("restore", t("Restore")) : null}
          {key === "purchases" && data.selected?.status === "draft" && can(ctx, "purchases.manage") ? actionForm("place", t("Place order")) : null}
          {key === "transfers" && data.selected?.status === "in_transit" && can(ctx, "inventory.transfer") ? actionForm("receive", t("Receive stock")) : null}
          {key === "counts" && data.selected?.status === "open" && can(ctx, "inventory.count") ? actionForm("post", t("Post count")) : null}
          {data.selected && controls?.remove ? <RemoveButton resource={key} id={data.selected.id} name={rowName(resource, data.selected, data.labels, t)} label={removal.label} description={removal.description} requireReason={resource.removal === "reverse" || resource.removal === "reject" || key === "sales"} /> : null}
        </div>
      </CardBody>
    </Card> : null}

    <Card className="min-w-0">
      <form action={`/manage/${key}`} className="flex flex-wrap items-end gap-3 border-b border-border p-4">
        <label className="min-w-0 flex-1 space-y-1"><span className="text-sm font-medium">{t("Find a record")}</span><span className="relative block"><Search className="pointer-events-none absolute start-3 top-3 h-5 w-5 text-muted" /><Input name="q" defaultValue={options.q} placeholder={t("Name, number or notes")} className="h-11 ps-10" /></span></label>
        {resource.removal === "archive" ? <label className="space-y-1"><span className="block text-sm font-medium">{t("Show")}</span><Select name="archived" defaultValue={options.archived} className="min-h-11 w-auto"><option value="active">{t("Active")}</option><option value="archived">{t("Archived")}</option><option value="all">{t("All records")}</option></Select></label> : null}
        <button type="submit" className="min-h-11 rounded-sm bg-ink px-4 text-sm font-medium text-ink-fg">{t("Search")}</button>
      </form>
      <TableSelection key={`${key}:${options.page}:${options.q}:${options.archived}`} resource={key} capabilities={{ write: can(ctx, resource.write), remove: can(ctx, resource.remove ?? resource.write), export: can(ctx, "data.export"), price: can(ctx, "products.price"), cost: can(ctx, "products.view_cost") }}>
      {!data.rows.length ? <EmptyState title={t("No records found")} description={t("Try another name or add a new record.")} /> : <>
        <ul className="divide-y divide-border md:hidden">{data.rows.map((row) => <li key={row.id} className="space-y-3 p-4">
          <div className="flex items-center gap-3"><RowSelection id={row.id} label={rowName(resource, row, data.labels, t)} /><Link href={href({ id: row.id })} className="block text-base font-semibold text-accent">{rowName(resource, row, data.labels, t)}</Link></div>
          <dl className="grid grid-cols-2 gap-3 text-sm">{columns.filter((column) => column !== resource.display).map((column) => <div key={column} className="min-w-0"><dt className="text-muted">{heading(resource, column, t)}</dt><dd className="mt-1 break-words">{displayValue(resource, column, row[column], data.labels, t, ctx.settings.timezone)}</dd></div>)}</dl>
          <div className="flex flex-wrap gap-2"><ButtonLink href={href({ id: row.id })} size="lg">{t("View details")}</ButtonLink>{recordControls(ctx, resource, row).edit ? <ButtonLink href={href({ id: row.id, edit: "1" })} size="lg">{t("Edit")}</ButtonLink> : null}</div>
        </li>)}</ul>
        <div className="hidden md:block"><Table><THead><Tr>{columns.map((column) => <Th key={column} className="text-start">{heading(resource, column, t)}</Th>)}<Th className="text-end">{t("Actions")}</Th></Tr></THead><TBody>{data.rows.map((row) => <Tr key={row.id} recordId={row.id} recordLabel={rowName(resource, row, data.labels, t)} href={href({ id: row.id })}>{columns.map((column, index) => <Td key={column} className="max-w-xs">{index === 0 ? <Link href={href({ id: row.id })} className="font-medium text-accent hover:underline">{displayValue(resource, column, row[column], data.labels, t, ctx.settings.timezone)}</Link> : displayValue(resource, column, row[column], data.labels, t, ctx.settings.timezone)}</Td>)}<Td className="text-end"><ButtonLink href={href(recordControls(ctx, resource, row).edit ? { id: row.id, edit: "1" } : { id: row.id })}>{recordControls(ctx, resource, row).edit ? t("Edit") : t("View details")}</ButtonLink></Td></Tr>)}</TBody></Table></div>
      </>}
      </TableSelection>
      <div className="flex items-center justify-between gap-3 border-t border-border p-4 text-sm"><span>{t("Page {n}", { n: data.page })}</span><div className="flex gap-2">{data.page > 1 ? <ButtonLink href={href({ page: String(data.page - 1) })} size="lg">{t("Previous")}</ButtonLink> : null}{data.hasMore ? <ButtonLink href={href({ page: String(data.page + 1) })} size="lg">{t("Next")}</ButtonLink> : null}</div></div>
    </Card>
  </div>;
}
