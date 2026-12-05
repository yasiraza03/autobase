import type { MailMessage } from "@/server/mail-transport";

// Tests never send real email: sendMail() collects messages here when NODE_ENV is "test".
(globalThis as { __autobaseTestInbox?: MailMessage[] }).__autobaseTestInbox ??= [];
