import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageData } from "@/server/page-data";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Notice, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { isAppError } from "@/lib/errors";
import { can, requireTenant } from "@/server/context";
import { getStockCount } from "@/server/modules/inventory/service";
import { COUNT_STATUS } from "@/components/domain/inventory-tabs";
import { getT } from "@/i18n/server";
import { saveCountAction } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Stock count") };
}

export default async function CountPage({ params }: PageProps<"/inventory/counts/[id]">) {
  const ctx = await requireTenant("inventory.view");
  const { id } = await params;
  const t = await getT();
  const c = await pageData(ctx, (tx) => getStockCount(tx, ctx, id)).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const editable = c.status === "open" && can(ctx, "inventory.count");
  const counted = c.items.filter((i) => i.countedQty !== null).length;
  const diffs = c.items.filter((i) => i.countedQty !== null && i.countedQty !== i.expectedQty).length;
  return (
    <div>
      <PageHeader title={t("Stock count {number}", { number: c.number })} crumbs={[{ href: "/inventory/counts", label: t("Stock counts") }, { label: c.number }]} description={<span className="flex items-center gap-2"><Badge tone={c.status === "open" ? "warning" : "success"}>{COUNT_STATUS[c.status] ? t(COUNT_STATUS[c.status]) : c.status}</Badge> {t("{counted} of {total} counted · {diffs} differences", { counted, total: c.items.length, diffs })}</span>} />
      {editable ? <div className="mb-4"><Notice tone="info">{t("Leave a row blank to skip it. Corrections are calculated against the balance at the moment you post, so sales made during the count are respected.")}</Notice></div> : null}
      <ActionForm action={saveCountAction}>
        <input type="hidden" name="id" value={c.id} />
        <Card>
          <Table>
            <THead><tr><Th>{t("Product")}</Th><Th className="text-end">{t("Expected (snapshot)")}</Th><Th className="w-40">{t("Counted")}</Th><Th className="text-end">{t("Difference")}</Th></tr></THead>
            <TBody>
              {c.items.map((i) => {
                const d = i.countedQty === null ? null : i.countedQty - i.expectedQty;
                return (
                  <Tr key={i.id}>
                    <Td><span className="font-medium">{i.name}</span><div className="font-mono text-xs text-subtle">{i.sku}</div></Td>
                    <Td className="tabular text-end">{i.expectedQty}</Td>
                    <Td>{editable ? <input name={`counted.${i.id}`} type="number" min={0} defaultValue={i.countedQty ?? ""} className="h-8 w-28 rounded-md border border-border bg-surface px-2 text-sm tabular" aria-label={t("Counted {sku}", { sku: i.sku })} /> : <span className="tabular">{i.countedQty ?? "—"}</span>}</Td>
                    <Td className={d === null || d === 0 ? "tabular text-end text-subtle" : d < 0 ? "tabular text-end text-danger" : "tabular text-end text-success"}>{d === null ? "—" : d > 0 ? `+${d}` : d}</Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        </Card>
        {editable ? (
          <div className="mt-4 flex gap-2">
            <SubmitButton variant="secondary">{t("Save progress")}</SubmitButton>
            <SubmitButton name="post" value="1" pendingLabel={t("Posting…")}>{t("Save and post count")}</SubmitButton>
          </div>
        ) : null}
      </ActionForm>
    </div>
  );
}
