import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { mailOutbox } from "@/db/schema";
import { devMailboxEnabled } from "@/server/mail";
import { formatDateTime } from "@/lib/dates";

export const metadata: Metadata = { title: "Dev mailbox", robots: { index: false } };

/** Local-only view of outgoing email (MAIL_TRANSPORT=log). Disabled in production. */
export default async function DevMailbox() {
  if (!devMailboxEnabled()) notFound();
  const db = await getDb();
  const mails = await db.select().from(mailOutbox).orderBy(desc(mailOutbox.createdAt)).limit(50);
  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="text-xl font-semibold">Dev mailbox</h1>
      <p className="mt-1 text-sm text-muted">Emails are not delivered in local development. The 50 most recent are shown here. This page is disabled in production.</p>
      <div className="mt-6 space-y-4">
        {mails.length === 0 ? <p className="text-sm text-subtle">No emails yet.</p> : null}
        {mails.map((m) => (
          <article key={m.id} className="rounded-xl border border-border bg-surface p-4 shadow-card">
            <div className="flex flex-wrap justify-between gap-2 text-xs text-subtle">
              <span>To: {m.toAddress}</span>
              <span>{formatDateTime(m.createdAt)}</span>
            </div>
            <h2 className="mt-1 font-medium">{m.subject}</h2>
            <pre className="mt-3 whitespace-pre-wrap break-words font-sans text-sm text-muted">
              {m.body.split(/(https?:\/\/\S+)/g).map((part, i) =>
                /^https?:\/\//.test(part) ? <a key={i} href={part} className="text-accent underline">{part}</a> : part,
              )}
            </pre>
          </article>
        ))}
      </div>
    </main>
  );
}
