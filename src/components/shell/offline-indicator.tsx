"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { CloudOff, RefreshCw } from "lucide-react";
import { pendingSaleCount, subscribeQueue } from "@/lib/client/offline-queue";

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Shows when the browser is offline or sales are waiting to sync. */
export function OfflineIndicator() {
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [pending, setPending] = useState(0);
  useEffect(() => {
    const refresh = () => {
      pendingSaleCount().then(setPending, () => setPending(0));
    };
    refresh();
    return subscribeQueue(refresh);
  }, []);
  if (online && pending === 0) return null;
  return (
    <Link href="/pos/sync" className="flex h-8 items-center gap-1.5 rounded-lg border border-warning/30 bg-warning-soft px-2.5 text-xs font-medium text-warning">
      {online ? <RefreshCw className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
      {online ? `${pending} sale${pending === 1 ? "" : "s"} to sync` : `Offline${pending ? ` · ${pending} queued` : ""}`}
    </Link>
  );
}
