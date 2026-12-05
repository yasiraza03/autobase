import Link from "next/link";
import { getT } from "@/i18n/server";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { DETAIL_VALUES, type DetailCell, type RecordDetailsData } from "@/lib/record-details";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { T } from "@/i18n/translate";
import { MANAGE_RESOURCES } from "@/lib/manage-resources";

const choices = new Map(MANAGE_RESOURCES.flatMap((r) => r.fields.flatMap((f) => f.choices?.map((c) => [c.value, c.label] as const) ?? [])));

function value(cell: DetailCell | undefined, t: T, timezone: string) {
  if (!cell || cell.value === null || cell.value === "") return "—";
  const raw = cell.value;
  const result = cell.kind === "money" ? <bdi dir="ltr" className="tabular whitespace-nowrap">{formatMoney(String(raw))}</bdi>
    : cell.kind === "datetime" ? formatDateTime(String(raw), timezone)
    : cell.kind === "date" ? formatDate(String(raw), timezone)
    : typeof raw === "boolean" ? raw ? t("Yes") : t("No") : t(DETAIL_VALUES[String(raw)] ?? choices.get(String(raw)) ?? String(raw));
  return cell.href ? <Link href={cell.href} className="text-accent hover:underline">{result}</Link> : result;
}

export async function RecordDetails({ data, timezone }: { data: RecordDetailsData; timezone: string }) {
  const t = await getT();
  return <div className="min-w-0 space-y-6" aria-label={t("Complete record details")}>
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">{data.fields.map((field) => <div key={field.key} className="min-w-0"><dt className="text-sm text-muted">{t(field.label)}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm font-medium">{value(field, t, timezone)}</dd></div>)}</dl>
    {data.sections.map((section) => <section key={section.key} className="min-w-0 rounded-sm border border-border">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3"><h3 className="font-semibold">{t(section.title)} <span className="font-normal text-muted">({section.rows.length})</span></h3>{section.moreHref ? <Link href={section.moreHref} className="text-sm text-accent">{t("View all")}</Link> : null}</div>
      <Table><THead><Tr>{section.columns.map((column) => <Th key={column.key} className="text-start">{t(column.label)}</Th>)}</Tr></THead><TBody>{section.rows.map((row) => <Tr key={row.id} href={row.href}>{section.columns.map((column) => <Td key={column.key} className="max-w-xs whitespace-pre-wrap break-words">{value(row.cells.find((cell) => cell.key === column.key), t, timezone)}</Td>)}</Tr>)}</TBody></Table>
    </section>)}
  </div>;
}
