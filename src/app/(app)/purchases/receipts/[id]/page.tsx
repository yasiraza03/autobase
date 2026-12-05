import { redirect } from "next/navigation";
import { requireTenant } from "@/server/context";
import { pageData } from "@/server/page-data";
import { getRecord } from "@/server/modules/manage/service";

export default async function ReceiptPage({ params }: PageProps<"/purchases/receipts/[id]">) {
  const ctx = await requireTenant("purchases.view");
  const { id } = await params;
  await pageData(ctx, (tx) => getRecord(tx, ctx, "restock", id, false));
  redirect(`/manage/restock?id=${id}`);
}
