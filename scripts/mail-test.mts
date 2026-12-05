/**
 * Send one real test email with the settings in .env.local.
 *   pnpm mail:test you@example.com
 */
import { deliver, describeMailConfig, mailConfig, smtpTransport } from "../src/server/mail-transport";

const to = process.argv[2];
if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
  console.error("Usage: pnpm mail:test you@example.com");
  process.exit(1);
}

const config = mailConfig();
console.log(`Email settings: ${describeMailConfig(config)}`);
if (config.kind === "none") {
  console.error("\nFill in the SMTP section of .env.local (see .env.example), then run this again.");
  process.exit(1);
}

try {
  if (config.kind === "smtp") {
    process.stdout.write("Signing in to the SMTP server… ");
    await (await smtpTransport(config)).verify();
    console.log("OK");
  }
  process.stdout.write(`Sending a test email to ${to}… `);
  await deliver(
    {
      to,
      subject: "Autobase test email",
      body: "This is a test from your Autobase server. If you can read it, sign-up codes, password resets and invitations will reach people too.",
    },
    config,
  );
  console.log("sent.\nCheck the inbox (and the spam folder) for “Autobase test email”.");
  process.exit(0);
} catch (err) {
  console.log("failed.");
  const message = err instanceof Error ? err.message : String(err);
  console.error(`\n${message}\n`);
  if (/535|Username and Password not accepted|BadCredentials|auth/i.test(message)) {
    console.error("The SMTP login was refused. With Gmail, SMTP_PASS must be a 16-letter App password, not your normal password.");
  } else if (/sender|from address|not verified|553|550/i.test(message)) {
    console.error("The sender address was refused. MAIL_FROM must be your Gmail address, or a sender you verified in Brevo.");
  } else if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|timeout/i.test(message)) {
    console.error("Couldn't reach the SMTP server. Check SMTP_HOST and SMTP_PORT, and that your network allows outgoing SMTP.");
  }
  process.exit(1);
}
