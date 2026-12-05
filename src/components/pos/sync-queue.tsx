"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CloudOff, Loader2, RefreshCw, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n/msg";
import { listQueuedSales, removeQueuedSale, retryQueuedSale, subscribeQueue, syncQueue, type QueuedSale } from "@/lib/client/offline-queue";

/**
 * Fixed English messages the offline queue stores on the device (src/lib/client/offline-queue.ts).
 * They stay English in storage and are translated when shown.
 */
msg("No internet.");
msg("Autobase can't be reached right now.");
msg("This sale could not be saved.");

/** Device-local view of POS sales waiting to sync, synced recently, or needing review. */
export function SyncQueue({ tenantId }: { tenantId: string }) {
  const t = useT();
  const [rows, setRows] = useState<QueuedSale[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const load = useCallback(() => listQueuedSales().then((r) => setRows(r.filter((x) => x.tenantId === tenantId)), () => setRows([])), [tenantId]);
  useEffect(() => {
    load();
    return subscribeQueue(load);
  }, [load]);
  const syncNow = async () => {
    setBusy(true);
    const r = await syncQueue(tenantId);
    setBusy(false);
    setMessage(t("{synced} sent, {failed} need checking, {remaining} still waiting.", { synced: r.synced, failed: r.failed, remaining: r.remaining }));
  };
  if (!rows) return <p className="p-6 text-sm text-subtle">{t("Loading…")}</p>;
  const pending = rows.filter((r) => r.status === "pending" || r.status === "syncing");
  const failed = rows.filter((r) => r.status === "failed");
  const synced = rows.filter((r) => r.status === "synced");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={syncNow} disabled={busy || pending.length === 0} className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} {t("Send now")}</button>
        {message ? <span className="text-sm text-muted">{message}</span> : null}
      </div>
      <Section title={t("Not saved: please check")} empty={t("Nothing to check.")} rows={failed} render={(r) => (
        <>
          <XCircle className="h-5 w-5 shrink-0 text-danger" />
          <Info r={r} />
          <div className="flex gap-2">
            <button onClick={() => retryQueuedSale(r.idempotencyKey)} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-surface-2">{t("Try again")}</button>
            <button onClick={() => { if (confirm(t("Remove this sale from this device? It was NOT saved in your shop's records. Enter it again first, or settle it with the customer."))) removeQueuedSale(r.idempotencyKey); }} className="rounded-lg px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger-soft">{t("Remove")}</button>
          </div>
        </>
      )} />
      <Section title={t("Waiting to be sent")} empty={t("Nothing waiting. All sales from this device have been sent.")} rows={pending} render={(r) => (
        <>
          <CloudOff className="h-5 w-5 shrink-0 text-warning" />
          <Info r={r} />
          <Badge tone="warning">{r.status === "syncing" ? t("Sending…") : t("Try {n}", { n: r.attempts })}</Badge>
        </>
      )} />
      <Section title={t("Sent from this device")} empty={t("No sales sent yet.")} rows={synced.slice(0, 30)} render={(r) => (
        <>
          <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
          <Info r={r} />
          <div className="flex items-center gap-2">
            {r.stockConflict ? <Badge tone="warning">{t("Sold more than stock")}</Badge> : null}
            {r.saleId ? <Link href={`/sales/${r.saleId}`} dir="ltr" className="text-xs font-medium text-accent hover:underline">{r.saleNumber}</Link> : null}
            <button onClick={() => removeQueuedSale(r.idempotencyKey)} className="text-xs text-subtle hover:text-fg">{t("Remove")}</button>
          </div>
        </>
      )} />
    </div>
  );
}

function Section({ title, empty, rows, render }: { title: string; empty: string; rows: QueuedSale[]; render: (r: QueuedSale) => React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface shadow-card">
      <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">{title} <span className="text-subtle">({rows.length})</span></h2>
      {rows.length === 0 ? <p className="px-5 py-4 text-sm text-subtle">{empty}</p> : (
        <ul className="divide-y divide-border">{rows.map((r) => <li key={r.idempotencyKey} className="flex flex-wrap items-center gap-3 px-5 py-3">{render(r)}</li>)}</ul>
      )}
    </section>
  );
}

function Info({ r }: { r: QueuedSale }) {
  const t = useT();
  return (
    <div className="min-w-0 flex-1 text-sm">
      <p className="font-medium"><span dir="ltr">{formatMoney(r.summary.total)}</span> · {r.summary.items === 1 ? t("1 item") : t("{n} items", { n: r.summary.items })}{r.summary.customer ? ` · ${r.summary.customer}` : ""}</p>
      <p className="text-xs text-subtle"><span dir="ltr">{new Date(r.createdAt).toLocaleString()}</span> · {t("ref {ref}", { ref: r.idempotencyKey.slice(0, 8) })}{r.offline ? ` · ${t("sold offline")}` : ""}{r.lastError ? ` · ${t(r.lastError)}` : ""}</p>
    </div>
  );
}
