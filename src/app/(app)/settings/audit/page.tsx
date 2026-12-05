import type { Metadata } from "next";
import Link from "next/link";
import { ScrollText } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDateTime } from "@/lib/dates";
import { getT } from "@/i18n/server";
import { requireTenant } from "@/server/context";
import { listAuditLog } from "@/server/modules/account/service";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Audit log") };
}

export default async function AuditPage({ searchParams }: PageProps<"/settings/audit">) {
  const ctx = await requireTenant("audit.view");
  const t = await getT();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const page = Number(sp.page) || 1;
  const data = await pageData(ctx, (tx) => listAuditLog(tx, ctx, { q, page }));
  const href = (p: number) => `/settings/audit?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;
  return (
    <Card>
      <CardHeader title={t("Audit log")} description={t("Who did what, and when. Entries are append-only and can't be edited or deleted.")} />
      <form className="border-b border-border p-3"><Input name="q" defaultValue={q} placeholder={t("Search action, summary or person")} className="max-w-sm" /></form>
      {data.rows.length === 0 ? <EmptyState icon={ScrollText} title={t("No entries")} /> : (
        <Table resource="audit">
          <THead><Tr><Th>{t("When")}</Th><Th>{t("Who")}</Th><Th>{t("Action")}</Th><Th>{t("Details")}</Th><Th>IP</Th></Tr></THead>
          <TBody>
            {data.rows.map((r) => (
              <Tr key={r.id} recordId={r.id} href={`/manage/audit?id=${r.id}`}>
                <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(r.createdAt, ctx.settings.timezone)}</Td>
                <Td className="text-sm">{r.actorName ?? <span className="text-subtle">{t("System")}</span>}</Td>
                <Td><code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{r.action}</code></Td>
                <Td className="max-w-md text-sm text-muted"><span className="line-clamp-2">{r.summary ?? (r.entityType ? `${r.entityType}` : "")}</span></Td>
                <Td className="font-mono text-xs text-subtle">{r.ip ?? ""}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      {data.page > 1 || data.hasMore ? (
        <div className="flex justify-between border-t border-border p-3 text-sm">
          {data.page > 1 ? <Link href={href(data.page - 1)} className="text-muted hover:text-fg"><span className="inline-block rtl:-scale-x-100">←</span> {t("Newer")}</Link> : <span />}
          {data.hasMore ? <Link href={href(data.page + 1)} className="text-muted hover:text-fg">{t("Older")} <span className="inline-block rtl:-scale-x-100">→</span></Link> : null}
        </div>
      ) : null}
    </Card>
  );
}
