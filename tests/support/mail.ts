import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { mailOutbox } from "@/db/schema";

/** The 6-digit code in the latest outbox email to `to` whose subject matches. */
export async function codeFromMail(db: Db, to: string, subject: RegExp): Promise<string> {
  const rows = await db.select().from(mailOutbox).where(eq(mailOutbox.toAddress, to)).orderBy(desc(mailOutbox.createdAt));
  for (const r of rows) {
    if (!subject.test(r.subject)) continue;
    const m = r.body.match(/\b(\d{6})\b/);
    if (m) return m[1];
  }
  throw new Error(`No code email matching ${subject} for ${to}`);
}
