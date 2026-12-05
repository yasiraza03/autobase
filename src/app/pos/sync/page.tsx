import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { SyncQueue } from "@/components/pos/sync-queue";
import { requireTenant } from "@/server/context";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Sales not sent yet") };
}

export default async function SyncPage() {
  const ctx = await requireTenant("sales.create");
  const t = await getT();
  return (
    <main className="mx-auto max-w-4xl px-4 py-6">
      <PageHeader title={t("Sales saved on this device")} description={t("When the internet is off, sales are saved on this phone or computer. They are sent by themselves when the internet is back. Each sale is sent only once. A sale that could not be saved stays here until someone checks it.")} />
      <SyncQueue tenantId={ctx.tenantId} />
    </main>
  );
}
