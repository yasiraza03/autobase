"use client";

import Link from "next/link";
import { useEffect } from "react";
import { LogoMark } from "@/components/brand/logo";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = typeof error === "object" && error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <LogoMark className="h-10 w-10" />
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Something went wrong</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">Nothing you entered was lost on our side — if you were saving something, check whether it went through before trying again.</p>
        {digest ? <p className="mt-2 font-mono text-xs text-subtle">Reference: {digest}</p> : null}
      </div>
      <div className="flex gap-2">
        <button onClick={() => retry()} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-fg">Try again</button>
        <Link href="/dashboard" className="rounded-lg border border-border px-4 py-2 text-sm font-medium">Overview</Link>
      </div>
    </main>
  );
}
