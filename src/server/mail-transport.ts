/**
 * Email delivery, configured from the environment. Kept free of app imports so
 * `pnpm mail:test` can use exactly the same code as the server.
 *
 * Picks the first one that is configured:
 * - SMTP (SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM). Free options that reach any inbox:
 *   Gmail with an app password (smtp.gmail.com, port 465) or Brevo (smtp-relay.brevo.com, port 587).
 * - Resend (RESEND_API_KEY, MAIL_FROM).
 */
export type MailMessage = { to: string; subject: string; body: string; html?: string };

type Env = Record<string, string | undefined>;

export type MailConfig =
  | { kind: "smtp"; host: string; port: number; secure: boolean; user: string; pass: string; from: string }
  | { kind: "resend"; apiKey: string; from: string }
  | { kind: "none"; problem: string };

export function mailConfig(env: Env = process.env): MailConfig {
  if (env.SMTP_HOST) {
    const port = Number(env.SMTP_PORT || 465);
    // Gmail only sends as the signed-in account, so the sender can default to it.
    const from = env.MAIL_FROM || (/gmail\.com$/i.test(env.SMTP_HOST) && env.SMTP_USER ? `Autobase <${env.SMTP_USER}>` : "");
    const missing = [!env.SMTP_USER && "SMTP_USER", !env.SMTP_PASS && "SMTP_PASS", !from && "MAIL_FROM"].filter(Boolean);
    if (missing.length) return { kind: "none", problem: `SMTP_HOST is set but ${missing.join(", ")} ${missing.length > 1 ? "are" : "is"} missing` };
    if (!Number.isInteger(port) || port <= 0) return { kind: "none", problem: `SMTP_PORT "${env.SMTP_PORT}" is not a port number` };
    return {
      kind: "smtp",
      host: env.SMTP_HOST,
      port,
      secure: env.SMTP_SECURE ? env.SMTP_SECURE === "true" : port === 465,
      user: env.SMTP_USER!,
      // Google shows app passwords in groups of four ("abcd efgh ijkl mnop").
      pass: env.SMTP_PASS!.replace(/\s+/g, ""),
      from,
    };
  }
  if (env.RESEND_API_KEY) {
    if (!env.MAIL_FROM) return { kind: "none", problem: "RESEND_API_KEY is set but MAIL_FROM is missing" };
    return { kind: "resend", apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM };
  }
  return { kind: "none", problem: "no email service is configured (set SMTP_HOST, SMTP_USER, SMTP_PASS and MAIL_FROM, or RESEND_API_KEY)" };
}

/** One line for logs, without secrets. */
export function describeMailConfig(c: MailConfig): string {
  if (c.kind === "smtp") return `SMTP ${c.host}:${c.port}${c.secure ? " (TLS)" : " (STARTTLS)"} as ${c.user}, from ${c.from}`;
  if (c.kind === "resend") return `Resend, from ${c.from}`;
  return `not configured: ${c.problem}`;
}

const isLocalHost = (host: string) => host === "localhost" || host === "127.0.0.1" || host === "::1";

type SmtpTransport = { sendMail: (m: Record<string, unknown>) => Promise<unknown>; verify: () => Promise<unknown> };
const g = globalThis as { __autobaseSmtp?: { key: string; transport: Promise<SmtpTransport> } };

/** Reuses one pooled connection per configuration. */
export function smtpTransport(c: Extract<MailConfig, { kind: "smtp" }>): Promise<SmtpTransport> {
  const key = `${c.host}:${c.port}:${c.user}:${c.secure}`;
  if (g.__autobaseSmtp?.key !== key) {
    g.__autobaseSmtp = {
      key,
      transport: import("nodemailer").then(
        ({ createTransport }) =>
          createTransport({
            host: c.host,
            port: c.port,
            secure: c.secure,
            // Never send a password over an unencrypted connection, except to a relay on this machine.
            requireTLS: !c.secure && !isLocalHost(c.host),
            auth: { user: c.user, pass: c.pass },
            pool: true,
            maxConnections: 2,
            connectionTimeout: 15_000,
            greetingTimeout: 10_000,
            socketTimeout: 20_000,
          }) as unknown as SmtpTransport,
      ),
    };
  }
  return g.__autobaseSmtp.transport;
}

export async function deliver(message: MailMessage, c: MailConfig): Promise<void> {
  if (c.kind === "none") throw new Error(`Email is not configured: ${c.problem}`);
  if (c.kind === "smtp") {
    await (await smtpTransport(c)).sendMail({ from: c.from, to: message.to, subject: message.subject, text: message.body, html: message.html });
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${c.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: c.from, to: message.to, subject: message.subject, text: message.body, html: message.html }),
  });
  if (!res.ok) throw new Error(`Resend responded ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
