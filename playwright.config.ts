import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// Each run gets its own database and short-lived login, including the web server.
const runDir = process.env.AUTOBASE_E2E_DIR ??= mkdtempSync(join(tmpdir(), "autobase-e2e-"));
const baseURL = "http://127.0.0.1:3107";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL,
    browserName: "chromium",
    viewport: { width: 360, height: 800 },
    isMobile: true,
    hasTouch: true,
    storageState: join(runDir, "state.json"),
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node --conditions=react-server --import tsx tests/e2e/seed.ts && node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3107",
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      AUTOBASE_E2E_DIR: runDir,
      PGLITE_DIR: join(runDir, "db"),
      DATABASE_URL: "",
      APP_URL: baseURL,
      SMTP_HOST: "",
      RESEND_API_KEY: "",
      SUPPORT_PHONE: "",
      SUPPORT_WHATSAPP: "",
    },
  },
});
