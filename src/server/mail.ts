import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { mailOutbox } from "@/db/schema";

/**
 * Outbound email.
 *
 * Every message is first written to `mail_outbox`. With MAIL_TRANSPORT=log
 * (default in development) nothing leaves the machine and messages can be read
 * at /dev/mailbox. With MAIL_TRANSPORT=resend, messages are sent through the
 * Resend HTTP API (RESEND_API_KEY, MAIL_FROM). Any provider can be added here.
 */
export type MailMessage = { to: string; subject: string; body: string };

export function appUrl(path = "/"): string {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  return new URL(path, base).toString();
}

export async function sendMail(message: MailMessage): Promise<void> {
  const db = await getDb();
  const [row] = await db
    .insert(mailOutbox)
    .values({ toAddress: message.to, subject: message.subject, body: message.body })
    .returning({ id: mailOutbox.id });

  const transport = process.env.MAIL_TRANSPORT ?? "log";
  if (transport === "log") {
    if (process.env.NODE_ENV !== "test") console.info(`[mail] → ${message.to}: ${message.subject} (see /dev/mailbox)`);
    return;
  }
  if (transport === "resend") {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.MAIL_FROM, to: message.to, subject: message.subject, text: message.body }),
      });
      if (!res.ok) throw new Error(`Mail provider responded ${res.status}`);
      await db.update(mailOutbox).set({ sentAt: new Date() }).where(eq(mailOutbox.id, row.id));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "unknown error";
      await db.update(mailOutbox).set({ error: msg }).where(eq(mailOutbox.id, row.id));
      console.error("[mail] delivery failed", { id: row.id, error: msg });
    }
    return;
  }
  throw new Error(`Unknown MAIL_TRANSPORT: ${transport}`);
}

/**
 * The dev mailbox shows every outgoing email (including reset links), so it is
 * only available with the log transport outside production, or when explicitly
 * enabled for local end-to-end runs against a production build.
 */
export function devMailboxEnabled(): boolean {
  if ((process.env.MAIL_TRANSPORT ?? "log") !== "log") return false;
  return process.env.NODE_ENV !== "production" || process.env.ENABLE_DEV_MAILBOX === "true";
}
