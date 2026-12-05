import type { Metadata } from "next";
import Link from "next/link";
import { WifiOff } from "lucide-react";

export const metadata: Metadata = { title: "Offline · آف لائن" };
export const dynamic = "force-static";

/**
 * Served by the service worker when a page isn't cached and there's no connection.
 * It is cached once for everyone, so it shows English and Urdu together.
 */
export default function OfflinePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-6 text-center">
      <WifiOff className="h-10 w-10 text-subtle" />
      <div lang="en" dir="ltr">
        <h1 className="text-xl font-semibold tracking-tight">You&apos;re offline</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">This page needs a connection. The point of sale keeps working offline: sales are saved on this device and sent when you&apos;re back online.</p>
      </div>
      <div lang="ur" dir="rtl" className="font-[family-name:var(--font-naskh)]">
        <h2 className="text-xl font-semibold">آپ آف لائن ہیں</h2>
        <p className="mt-2 max-w-sm text-sm leading-loose text-muted">اس صفحے کے لیے انٹرنیٹ چاہیے۔ کاؤنٹر آف لائن بھی چلتا رہتا ہے: فروخت اس ڈیوائس پر محفوظ رہتی ہے اور آن لائن ہوتے ہی بھیج دی جاتی ہے۔</p>
      </div>
      <div className="flex gap-2">
        <Link href="/pos" className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-fg">Open POS · کاؤنٹر کھولیں</Link>
        <Link href="/pos/sync" className="rounded-lg border border-border px-4 py-2 text-sm font-medium">Queued sales · قطار میں فروخت</Link>
      </div>
    </main>
  );
}
