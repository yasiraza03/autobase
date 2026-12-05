import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { mailOutbox } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { msg } from "@/i18n/msg";
import { log } from "./log";

/**
 * Outbound email. Every message is first written to `mail_outbox`, then sent
 * by the configured transport:
 *
 * - MAIL_TRANSPORT=log (default in development): nothing leaves the machine;
 *   read messages at /dev/mailbox.
 * - MAIL_TRANSPORT=smtp: any SMTP server. Free options that deliver to any
 *   inbox: Gmail with an app password (smtp.gmail.com:465) or Brevo
 *   (smtp-relay.brevo.com:587). Needs SMTP_HOST, SMTP_PORT, SMTP_USER,
 *   SMTP_PASS and MAIL_FROM.
 * - MAIL_TRANSPORT=resend: the Resend HTTP API (RESEND_API_KEY, MAIL_FROM).
 */
export type MailMessage = { to: string; subject: string; body: string; html?: string };

export function appUrl(path = "/"): string {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  return new URL(path, base).toString();
}

export function mailTransport(): "log" | "smtp" | "resend" {
  const t = process.env.MAIL_TRANSPORT ?? "log";
  if (t === "log" || t === "smtp" || t === "resend") return t;
  throw new Error(`Unknown MAIL_TRANSPORT: ${t}`);
}

type SmtpTransport = { sendMail: (m: Record<string, unknown>) => Promise<unknown> };
const g = globalThis as { __autobaseSmtp?: Promise<SmtpTransport> };

function smtp(): Promise<SmtpTransport> {
  g.__autobaseSmtp ??= (async () => {
    const { createTransport } = await import("nodemailer");
    const port = Number(process.env.SMTP_PORT ?? 465);
    const missing = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "MAIL_FROM"].filter((k) => !process.env[k]);
    if (missing.length) throw new Error(`SMTP is not configured: missing ${missing.join(", ")}`);
    return createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 15_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    }) as SmtpTransport;
  })();
  return g.__autobaseSmtp;
}

/**
 * Send (or log) a message. Delivery failures are recorded on the outbox row and
 * logged, and the error is thrown so the caller can tell the user to retry.
 */
export async function sendMail(message: MailMessage): Promise<void> {
  const db = await getDb();
  const [row] = await db
    .insert(mailOutbox)
    .values({ toAddress: message.to, subject: message.subject, body: message.body })
    .returning({ id: mailOutbox.id });

  const transport = mailTransport();
  if (transport === "log") {
    if (process.env.NODE_ENV !== "test") console.info(`[mail] → ${message.to}: ${message.subject} (see /dev/mailbox)`);
    return;
  }
  try {
    if (transport === "smtp") {
      await (await smtp()).sendMail({ from: process.env.MAIL_FROM, to: message.to, subject: message.subject, text: message.body, html: message.html });
    } else {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.MAIL_FROM, to: message.to, subject: message.subject, text: message.body, html: message.html }),
      });
      if (!res.ok) throw new Error(`Mail provider responded ${res.status}`);
    }
    await db.update(mailOutbox).set({ sentAt: new Date() }).where(eq(mailOutbox.id, row.id));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown error";
    await db.update(mailOutbox).set({ error: msg.slice(0, 500) }).where(eq(mailOutbox.id, row.id));
    log("error", "mail_delivery_failed", { id: row.id, error: msg });
    throw new MailDeliveryError();
  }
}

export class MailDeliveryError extends AppError {
  constructor() {
    super("INTERNAL", msg("We couldn't send the email just now. Please try again in a minute."), 503);
  }
}

/**
 * The dev mailbox shows every outgoing email (including codes), so it is only
 * available with the log transport outside production, or when explicitly
 * enabled for local end-to-end runs against a production build.
 */
export function devMailboxEnabled(): boolean {
  if (mailTransport() !== "log") return false;
  return process.env.NODE_ENV !== "production" || process.env.ENABLE_DEV_MAILBOX === "true";
}
