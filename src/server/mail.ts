import "server-only";
import { AppError } from "@/lib/errors";
import { msg } from "@/i18n/msg";
import { deliver, describeMailConfig, mailConfig, type MailMessage } from "./mail-transport";
import { log } from "./log";

export type { MailMessage } from "./mail-transport";

/**
 * Outbound email (sign-up and reset codes, invitations, account notices).
 * Delivered through the SMTP server or Resend account set in the environment;
 * see mail-transport.ts and .env.example. Message bodies are never stored:
 * they can contain sign-in codes.
 */

export function appUrl(path = "/"): string {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  return new URL(path, base).toString();
}

/** Test runs collect messages here instead of sending them (only when NODE_ENV is "test"). */
const testInbox = () => (process.env.NODE_ENV === "test" ? (globalThis as { __autobaseTestInbox?: MailMessage[] }).__autobaseTestInbox : undefined);

/** Send a message. Throws a user-safe error if email isn't set up or delivery fails, so the caller can say so. */
export async function sendMail(message: MailMessage): Promise<void> {
  const inbox = testInbox();
  if (inbox) {
    inbox.push(message);
    return;
  }
  const config = mailConfig();
  if (config.kind === "none") {
    log("error", "mail_not_configured", { problem: config.problem, to: redact(message.to) });
    throw new MailNotConfiguredError();
  }
  try {
    await deliver(message, config);
    log("info", "mail_sent", { to: redact(message.to), via: config.kind });
  } catch (err) {
    log("error", "mail_delivery_failed", { to: redact(message.to), via: describeMailConfig(config), error: err instanceof Error ? err.message : String(err) });
    throw new MailDeliveryError();
  }
}

/** "asad@example.com" → "a***@example.com", so logs don't collect addresses. */
function redact(email: string): string {
  const [user, domain] = email.split("@");
  return `${user.slice(0, 1)}***@${domain ?? ""}`;
}

export class MailDeliveryError extends AppError {
  constructor() {
    super("INTERNAL", msg("We couldn't send the email just now. Please try again in a minute."), 503);
  }
}

export class MailNotConfiguredError extends AppError {
  constructor() {
    super("INTERNAL", msg("Email sending isn't set up on this server yet, so we couldn't send the email. Please contact the person who runs this Autobase."), 503);
  }
}
