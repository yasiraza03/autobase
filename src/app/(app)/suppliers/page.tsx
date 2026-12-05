import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Download, Plus, ShieldCheck } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { EmptyState, Money, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { PartyForm } from "@/components/parties/party-form";
import { SUPPLIER_TYPES } from "@/components/domain/labels";
import { formatDate } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { listSuppliers } from "@/server/modules/parties/service";
import { getT } from "@/i18n/server";
import { saveSupplierAction } from "../customers/actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Suppliers") };
}

export default async function SuppliersPage({ searchParams }: PageProps<"/suppliers">) {
  const ctx = await requireTenant("suppliers.view");
  const t = await getT();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const page = Number(sp.page) || 1;
  const data = await pageData(ctx, (tx) => listSuppliers(tx, ctx, { q, page }));
  const canManage = can(ctx, "suppliers.manage");
  const href = (p: number) => `/suppliers?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;
  return (
    <div>
      <PageHeader manage="suppliers"
        title={t("Suppliers")}
        description={t("Distributors, importers and local-market sellers you buy from — with what you owe each.")}
        actions={
          <>
            {can(ctx, "data.export") ? <ButtonLink href="/api/v1/exports/suppliers"><Download className="h-4 w-4" /> {t("Export")}</ButtonLink> : null}
            {canManage ? <ButtonLink href="/suppliers?new=1" variant="primary"><Plus className="h-4 w-4" /> {t("Add supplier")}</ButtonLink> : null}
          </>
        }
      />
      {sp.new && canManage ? (
        <Card className="mb-6">
          <CardHeader title={t("New supplier")} />
          <CardBody><PartyForm kind="supplier" action={saveSupplierAction} /></CardBody>
        </Card>
      ) : null}
      <Card>
        <form className="flex gap-2 border-b border-border p-3">
          <Input name="q" defaultValue={q} placeholder={t("Name, phone or city")} className="max-w-xs" />
          <button className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface-2">{t("Search")}</button>
        </form>
        {data.rows.length === 0 ? (
          <EmptyState icon={Building2} title={t("No suppliers yet")} description={t("Add the suppliers you buy from to create purchase orders and track payables.")} />
        ) : (
          <Table resource="suppliers">
            <THead><Tr><Th>{t("Supplier")}</Th><Th>{t("Type")}</Th><Th>{t("City")}</Th><Th className="text-end">{t("You owe")}</Th><Th>{t("Last delivery")}</Th></Tr></THead>
            <TBody>
              {data.rows.map((s) => (
                <Tr key={s.id}>
                  <Td>
                    <Link href={`/suppliers/${s.id}`} className="inline-flex items-center gap-1.5 font-medium hover:text-accent">{s.name}{s.verification_status === "verified" ? <ShieldCheck className="h-3.5 w-3.5 text-success" aria-label={t("Verified supplier")} /> : null}</Link>
                    {s.phone ? <div className="text-xs text-subtle">{s.phone}</div> : null}
                  </Td>
                  <Td><Badge>{SUPPLIER_TYPES[s.supplier_type] ? t(SUPPLIER_TYPES[s.supplier_type]) : s.supplier_type}</Badge></Td>
                  <Td className="text-muted">{s.city ?? "—"}</Td>
                  <Td className="text-end"><Money value={s.balance} className={Number(s.balance) > 0 ? "font-medium" : "text-muted"} /></Td>
                  <Td className="text-xs text-muted">{s.last_receipt_at ? formatDate(s.last_receipt_at, ctx.settings.timezone) : "—"}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
        {data.page > 1 || data.hasMore ? (
          <div className="flex justify-between border-t border-border p-3 text-sm">
            {data.page > 1 ? <Link href={href(data.page - 1)} className="text-muted hover:text-fg"><span className="inline-block rtl:-scale-x-100">←</span> {t("Previous")}</Link> : <span />}
            {data.hasMore ? <Link href={href(data.page + 1)} className="text-muted hover:text-fg">{t("Next")} <span className="inline-block rtl:-scale-x-100">→</span></Link> : null}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
