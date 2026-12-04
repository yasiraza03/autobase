import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/misc";
import { SyncQueue } from "@/components/pos/sync-queue";
import { requireTenant } from "@/server/context";

export const metadata: Metadata = { title: "Sync queue" };

export default async function SyncPage() {
  const ctx = await requireTenant("sales.create");
  return (
    <main className="mx-auto max-w-4xl px-4 py-6">
      <PageHeader title="Offline sales on this device" description="POS sales are saved here first and sent to the server. Duplicates are impossible: the server recognises each sale by its reference. Rejected sales stay here until someone reviews them." />
      <SyncQueue tenantId={ctx.tenantId} />
    </main>
  );
}
