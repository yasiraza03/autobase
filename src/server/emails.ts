import "server-only";
import type { Locale } from "@/i18n/config";
import { translator } from "@/i18n/translate";
import { appUrl, type MailMessage } from "./mail";

/**
 * Transactional emails, rendered in the recipient's language as plain text and
 * a simple table-based HTML version (which survives Gmail and Outlook).
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(locale: Locale, opts: { preheader: string; title: string; paragraphs: string[]; code?: string; button?: { href: string; label: string }; footer: string }) {
  const rtl = locale === "ur";
  const font = rtl ? "'Noto Naskh Arabic','Segoe UI',Tahoma,Arial,sans-serif" : "-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  const align = rtl ? "right" : "left";
  const p = opts.paragraphs.map((x) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4a4f55">${esc(x)}</p>`).join("");
  const code = opts.code
    ? `<div dir="ltr" style="margin:22px 0;padding:18px 0;text-align:center;background:#f2f0eb;border:1px solid #dad6cc;border-radius:6px;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:10px;color:#121416">${esc(opts.code)}</div>`
    : "";
  const button = opts.button
    ? `<p style="margin:22px 0"><a href="${esc(opts.button.href)}" style="display:inline-block;background:#bf3d08;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:3px">${esc(opts.button.label)}</a></p>`
    : "";
  return `<!doctype html><html lang="${locale}" dir="${rtl ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(opts.title)}</title></head>
<body style="margin:0;padding:0;background:#f2f0eb">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f0eb"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fbfaf7;border:1px solid #dad6cc;border-radius:6px">
<tr><td style="padding:22px 28px;border-bottom:1px solid #dad6cc;font-family:${font};text-align:${align}">
<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#ff5a1f;vertical-align:middle"></span>
<span style="font-weight:700;font-size:16px;color:#121416;vertical-align:middle;margin:0 6px">Autobase</span></td></tr>
<tr><td dir="${rtl ? "rtl" : "ltr"}" style="padding:28px;font-family:${font};text-align:${align}">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#121416">${esc(opts.title)}</h1>${p}${code}${button}
<p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:#767b81">${esc(opts.footer)}</p>
</td></tr></table>
<p style="margin:16px 0 0;font-family:${font};font-size:12px;color:#767b81">Autobase</p>
</td></tr></table></body></html>`;
}

export type CodePurpose = "verify_email" | "reset_password";

export function codeEmail(locale: Locale, to: string, name: string, code: string, purpose: CodePurpose, minutes: number): MailMessage {
  const t = translator(locale);
  const verify = purpose === "verify_email";
  const subject = verify ? t("{code} is your Autobase verification code", { code }) : t("{code} is your Autobase password reset code", { code });
  const title = verify ? t("Confirm your email") : t("Reset your password");
  const hello = t("Hi {name},", { name });
  const intro = verify ? t("Enter this code in Autobase to confirm your email address:") : t("Enter this code in Autobase to choose a new password:");
  const valid = t("The code works for {minutes} minutes and can be used once.", { minutes });
  const footer = verify
    ? t("If you didn't create an Autobase account, you can ignore this email.")
    : t("If you didn't ask to reset your password, you can ignore this email. Your password stays the same.");
  return {
    to,
    subject,
    body: `${hello}\n\n${intro}\n\n    ${code}\n\n${valid}\n\n${footer}`,
    html: layout(locale, { preheader: subject, title, paragraphs: [hello, intro], code, footer: `${valid} ${footer}` }),
  };
}

export function existingAccountEmail(locale: Locale, to: string): MailMessage {
  const t = translator(locale);
  const subject = t("Someone tried to create an Autobase account with your email");
  const title = t("You already have an account");
  const p1 = t("Someone (maybe you) tried to sign up with this email address, but an account already exists.");
  const p2 = t("Sign in, or reset your password if you've forgotten it.");
  const footer = t("If this wasn't you, you can ignore this email. Nothing has changed.");
  return {
    to,
    subject,
    body: `${p1}\n\n${p2}\n\n${t("Sign in")}: ${appUrl("/login")}\n${t("Forgot password")}: ${appUrl("/forgot-password")}\n\n${footer}`,
    html: layout(locale, { preheader: subject, title, paragraphs: [p1, p2], button: { href: appUrl("/login"), label: t("Sign in") }, footer }),
  };
}

export function inviteEmail(locale: Locale, to: string, business: string, role: string, inviter: string, link: string, days: number): MailMessage {
  const t = translator(locale);
  const subject = t("You're invited to join {business} on Autobase", { business });
  const title = t("Join {business}", { business });
  const p1 = t("{inviter} invited you to {business} as {role}.", { inviter, business, role });
  const p2 = t("Open the link to create your login (or sign in) and join. It works for {days} days.", { days });
  const footer = t("If you weren't expecting this, you can ignore this email.");
  return {
    to,
    subject,
    body: `${p1}\n\n${p2}\n${link}\n\n${footer}`,
    html: layout(locale, { preheader: subject, title, paragraphs: [p1, p2], button: { href: link, label: t("Accept invitation") }, footer }),
  };
}
