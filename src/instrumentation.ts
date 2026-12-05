/**
 * Runs once when the server starts. Checks the email setup so a missing or wrong
 * SMTP password shows up in the terminal right away, not when someone signs up.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV === "test") return;
  const { describeMailConfig, mailConfig, smtpTransport } = await import("./server/mail-transport");
  const config = mailConfig();
  if (config.kind === "none") {
    console.warn(
      [
        "",
        "  ✉  Email is not set up: sign-up codes, password resets and invitations can't be sent.",
        `     ${config.problem}.`,
        "     Copy .env.example to .env.local, fill in the SMTP section (Gmail or Brevo, both free),",
        "     restart the server, then run: pnpm mail:test you@example.com",
        "",
      ].join("\n"),
    );
    return;
  }
  console.info(`  ✉  Email: ${describeMailConfig(config)}`);
  if (config.kind === "smtp") {
    // Check the login in the background; startup doesn't wait for it.
    smtpTransport(config)
      .then((t) => t.verify())
      .then(() => console.info("  ✉  Email: SMTP login OK"))
      .catch((err: unknown) => console.error(`  ✉  Email: SMTP login FAILED: ${err instanceof Error ? err.message : String(err)}`));
  }
}
