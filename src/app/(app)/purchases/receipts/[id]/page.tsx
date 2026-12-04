import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { pageData } from "@/server/page-data";
import { goodsReceipts } from "@/db/schema";
import { requireTenant } from "@/server/context";

/** Goods receipts are shown on their purchase order. */
export default async function ReceiptRedirect({ params }: PageProps<"/purchases/receipts/[id]">) {
  const ctx = await requireTenant("purchases.view");
  const { id } = await params;
  const [r] = await pageData(ctx, (tx) => tx.select({ po: goodsReceipts.purchaseOrderId }).from(goodsReceipts).where(and(eq(goodsReceipts.tenantId, ctx.tenantId), eq(goodsReceipts.id, id))));
  if (!r) notFound();
  redirect(`/purchases/${r.po}`);
}
