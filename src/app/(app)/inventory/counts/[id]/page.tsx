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
import { saveCountAction } from "../../actions";

export const metadata: Metadata = { title: "Stock count" };

export default async function CountPage({ params }: PageProps<"/inventory/counts/[id]">) {
  const ctx = await requireTenant("inventory.view");
  const { id } = await params;
  const c = await pageData(ctx, (tx) => getStockCount(tx, ctx, id)).catch((e) => {
    if (isAppError(e) && e.status === 404) notFound();
    throw e;
  });
  const editable = c.status === "open" && can(ctx, "inventory.count");
  const counted = c.items.filter((i) => i.countedQty !== null).length;
  const diffs = c.items.filter((i) => i.countedQty !== null && i.countedQty !== i.expectedQty).length;
  return (
    <div>
      <PageHeader title={`Stock count ${c.number}`} crumbs={[{ href: "/inventory/counts", label: "Stock counts" }, { label: c.number }]} description={<span className="flex items-center gap-2"><Badge tone={c.status === "open" ? "warning" : "success"}>{c.status}</Badge> {counted} of {c.items.length} counted · {diffs} differences</span>} />
      {editable ? <div className="mb-4"><Notice tone="info">Leave a row blank to skip it. Corrections are calculated against the balance at the moment you post, so sales made during the count are respected.</Notice></div> : null}
      <ActionForm action={saveCountAction}>
        <input type="hidden" name="id" value={c.id} />
        <Card>
          <Table>
            <THead><tr><Th>Product</Th><Th className="text-right">Expected (snapshot)</Th><Th className="w-40">Counted</Th><Th className="text-right">Difference</Th></tr></THead>
            <TBody>
              {c.items.map((i) => {
                const d = i.countedQty === null ? null : i.countedQty - i.expectedQty;
                return (
                  <Tr key={i.id}>
                    <Td><span className="font-medium">{i.name}</span><div className="font-mono text-xs text-subtle">{i.sku}</div></Td>
                    <Td className="tabular text-right">{i.expectedQty}</Td>
                    <Td>{editable ? <input name={`counted.${i.id}`} type="number" min={0} defaultValue={i.countedQty ?? ""} className="h-8 w-28 rounded-md border border-border bg-surface px-2 text-sm tabular" aria-label={`Counted ${i.sku}`} /> : <span className="tabular">{i.countedQty ?? "—"}</span>}</Td>
                    <Td className={d === null || d === 0 ? "tabular text-right text-subtle" : d < 0 ? "tabular text-right text-danger" : "tabular text-right text-success"}>{d === null ? "—" : d > 0 ? `+${d}` : d}</Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        </Card>
        {editable ? (
          <div className="mt-4 flex gap-2">
            <SubmitButton variant="secondary">Save progress</SubmitButton>
            <SubmitButton name="post" value="1" pendingLabel="Posting…">Save and post count</SubmitButton>
          </div>
        ) : null}
      </ActionForm>
    </div>
  );
}
