import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff } from "lucide-react";

export const metadata: Metadata = { title: "Offline" };
export const dynamic = "force-static";

/** Served by the service worker when a page isn't cached and there's no connection. */
export default function OfflinePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <WifiOff className="h-10 w-10 text-subtle" />
      <div>
        <h1 className="text-xl font-semibold tracking-tight">You&apos;re offline</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">This page needs a connection. The point of sale keeps working offline: sales are saved on this device and sent when you&apos;re back online.</p>
      </div>
      <div className="flex gap-2">
        <Link href="/pos" className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-fg">Open POS</Link>
        <Link href="/pos/sync" className="rounded-lg border border-border px-4 py-2 text-sm font-medium">Queued sales</Link>
      </div>
    </main>
  );
}
