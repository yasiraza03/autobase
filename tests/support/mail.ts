import type { MailMessage } from "@/server/mail-transport";

/** Everything sendMail() was asked to send during this test file. */
export function sentMail(to?: string): MailMessage[] {
  const all = (globalThis as { __autobaseTestInbox?: MailMessage[] }).__autobaseTestInbox ?? [];
  return to ? all.filter((m) => m.to === to) : all;
}

/** The 6-digit code in the latest email to `to` whose subject matches. */
export function codeFromMail(to: string, subject: RegExp): string {
  for (const m of [...sentMail(to)].reverse()) {
    if (!subject.test(m.subject)) continue;
    const code = m.body.match(/\b(\d{6})\b/);
    if (code) return code[1];
  }
  throw new Error(`No code email matching ${subject} for ${to}`);
}
