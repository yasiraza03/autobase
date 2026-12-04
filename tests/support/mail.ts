import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { mailOutbox } from "@/db/schema";

/** Extract the token from the latest outbox email to `to` containing `/path?token=`. */
export async function linkTokenFromMail(db: Db, to: string, path: string): Promise<string> {
  const rows = await db.select().from(mailOutbox).where(eq(mailOutbox.toAddress, to)).orderBy(desc(mailOutbox.createdAt));
  for (const r of rows) {
    const m = r.body.match(new RegExp(`/${path}\\?token=([A-Za-z0-9_-]+)`));
    if (m) return m[1];
  }
  throw new Error(`No ${path} email for ${to}`);
}
