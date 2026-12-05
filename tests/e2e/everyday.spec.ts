import { expect, test, type Page } from "@playwright/test";
import { UR } from "../../src/i18n/ur";

async function noHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

async function addItem(page: Page) {
  await page.getByRole("textbox", { name: "Search or scan item", exact: true }).fill("Brake pads");
  await page.getByRole("option").filter({ hasText: "Brake pads" }).click();
  await expect(page.getByRole("textbox", { name: "Amount", exact: true })).toHaveValue("1500.00");
}

test("phone navigation and help contain focus and return it on Escape", async ({ page }, info) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: /Today/ })).toBeVisible();
  await noHorizontalScroll(page);
  await page.screenshot({ path: info.outputPath("phone-home.png"), fullPage: true });
  const more = page.getByRole("button", { name: "More", exact: true });
  await more.click();
  const menu = page.getByRole("dialog", { name: "Menu", exact: true });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).not.toBeVisible();
  await expect(more).toBeFocused();

  const help = page.getByRole("button", { name: "Help", exact: true });
  await help.click();
  const dialog = page.getByRole("dialog", { name: "Help", exact: true });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    const focus = await dialog.evaluate((el) => ({
      inside: el.contains(document.activeElement),
      active: document.activeElement?.tagName,
    }));
    expect(focus, `Tab ${i + 1}: ${JSON.stringify(focus)}`).toMatchObject({ inside: true });
  }
  await dialog.getByRole("button", { name: "Close", exact: true }).focus();
  await page.keyboard.press("Shift+Tab");
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(help).toBeFocused();
});

test("a cash sale defaults to full payment and invalid amounts cannot be saved", async ({ page }, info) => {
  await page.goto("/pos");
  await addItem(page);
  await page.getByRole("button", { name: "Increase quantity", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Amount", exact: true })).toHaveValue("3000.00");
  await page.getByRole("button", { name: "Decrease quantity", exact: true }).click();
  await page.getByRole("textbox", { name: "Amount", exact: true }).fill("oops");
  await expect(page.getByRole("button", { name: /Complete sale/ })).toBeDisabled();
  await expect(page.getByRole("alert").filter({ hasText: "Use numbers like 1500" })).toBeVisible();
  await page.getByRole("button", { name: "Full amount", exact: true }).click();
  await noHorizontalScroll(page);
  await page.screenshot({ path: info.outputPath("phone-pos.png"), fullPage: true });
  const response = page.waitForResponse((r) => r.url().endsWith("/api/v1/sales") && r.request().method() === "POST");
  await page.getByRole("button", { name: /Complete sale/ }).click();
  expect((await response).ok()).toBe(true);
  await expect(page.getByText(/Sale done · Bill/)).toBeVisible();
});

test("a named customer can put the full bill on udhaar", async ({ page }) => {
  await page.goto("/pos");
  await addItem(page);
  await page.getByRole("textbox", { name: "Customer", exact: true }).fill("Ahmed");
  await page.getByRole("button", { name: /Ahmed Autos/ }).click();
  await page.getByRole("button", { name: "All on udhaar", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Amount", exact: true })).toHaveValue("0");
  await expect(page.getByText("Goes to udhaar", { exact: true })).toBeVisible();
  const response = page.waitForResponse((r) => r.url().endsWith("/api/v1/sales") && r.request().method() === "POST");
  await page.getByRole("button", { name: /Complete sale/ }).click();
  const saved = await response;
  expect(saved.ok()).toBe(true);
  expect(saved.request().postDataJSON().payments).toEqual([]);
  await expect(page.getByText(/Sale done · Bill/)).toBeVisible();
});

test("change uses only the cash portion of a split payment", async ({ page }) => {
  await page.goto("/pos");
  await addItem(page);
  await page.getByRole("textbox", { name: "Amount", exact: true }).fill("500");
  await page.getByRole("button", { name: "Add another payment", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Amount", exact: true }).nth(1)).toHaveValue("1000.00");
  await page.getByRole("textbox", { name: "Cash received", exact: true }).fill("1000");
  await expect(page.getByText("Change to give Rs 500.00", { exact: true })).toBeVisible();
  await noHorizontalScroll(page);
});

test("a device storage failure preserves the bill and allows a retry", async ({ page }) => {
  await page.goto("/pos");
  await addItem(page);
  await page.evaluate(() => {
    Object.defineProperty(indexedDB, "open", { configurable: true, value: () => { throw new Error("Storage unavailable in this test"); } });
  });
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Your bill is still here" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: /^Quantity of/ })).toHaveValue("1");
  await expect(page.getByRole("button", { name: /Complete sale/ })).toBeEnabled();
  await page.evaluate(() => { delete (indexedDB as unknown as Record<string, unknown>).open; });
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByText(/Sale done · Bill/)).toBeVisible();
});

test("a failed question keeps the words for retrying", async ({ page }) => {
  await page.goto("/assistant");
  await page.route("**/assistant", async (route) => {
    if (route.request().method() === "POST") await route.fulfill({ status: 503, contentType: "text/plain", body: "Unavailable" });
    else await route.continue();
  });
  const question = page.getByRole("textbox", { name: "Ask a question", exact: true });
  await question.fill("Who owes me money?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Your words are still here" })).toBeVisible();
  await expect(question).toHaveValue("Who owes me money?");
});

async function mockSpeech(page: Page) {
  await page.addInitScript(() => {
    class Recognition {
      lang = "";
      interimResults = false;
      maxAlternatives = 1;
      aborted = false;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start() { Object.assign(window, { __voice: this }); }
      stop() { this.onend?.(); }
      abort() { this.aborted = true; this.onerror?.({ error: "aborted" }); this.onend?.(); }
    }
    Object.assign(window, { SpeechRecognition: Recognition });
  });
}

test("a spoken question opens an answer from the shop records", async ({ page }) => {
  await mockSpeech(page);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await page.evaluate(() => {
    const voice = (window as unknown as { __voice: { onresult: (event: unknown) => void; onend: () => void } }).__voice;
    voice.onresult({ results: [Object.assign([{ transcript: "Who owes me money?" }], { isFinal: true })] });
    voice.onend();
  });
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(page.getByText("Who owes me money?", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ahmed Autos", exact: true })).toBeVisible();
});

test("voice is allowed, errors preserve text, and leaving stops the microphone", async ({ page }) => {
  await mockSpeech(page);
  const response = await page.goto("/dashboard");
  expect(response?.headers()["permissions-policy"]).toContain("microphone=(self)");
  const question = page.getByRole("textbox", { name: "Ask a question", exact: true });
  await question.fill("Ahmed ka udhaar");
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  expect(await page.evaluate(() => (window as unknown as { __voice: { lang: string } }).__voice.lang)).toBe("en-PK");
  await page.evaluate(() => {
    const voice = (window as unknown as { __voice: { onerror: (e: { error: string }) => void; onend: () => void } }).__voice;
    voice.onerror({ error: "not-allowed" }); voice.onend();
  });
  await expect(page.getByRole("alert").filter({ hasText: "Allow the microphone" })).toBeVisible();
  await expect(question).toHaveValue("Ahmed ka udhaar");
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await page.getByRole("link", { name: "Customers", exact: true }).click();
  await expect(page).toHaveURL(/\/customers$/);
  expect(await page.evaluate(() => (window as unknown as { __voice: { aborted: boolean } }).__voice.aborted)).toBe(true);
});

test("Urdu selling and help fit a narrow phone", async ({ page, context }, info) => {
  await context.addCookies([{ name: "ab_locale", value: "ur", url: "http://127.0.0.1:3107" }]);
  await page.goto("/pos");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByRole("textbox", { name: UR["Search or scan item"], exact: true }).fill("Brake pads");
  await page.getByRole("option").filter({ hasText: "Brake pads" }).click();
  await noHorizontalScroll(page);
  await page.screenshot({ path: info.outputPath("phone-pos-urdu.png"), fullPage: true });
  await page.getByRole("button", { name: UR.Help, exact: true }).click();
  await expect(page.getByRole("dialog", { name: UR.Help, exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
});

test.describe("desktop", () => {
  test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false });

  test("the counter retains the table and keyboard shortcuts", async ({ page }, info) => {
    await page.goto("/pos");
    await addItem(page);
    await expect(page.getByRole("table")).toBeVisible();
    await noHorizontalScroll(page);
    await page.keyboard.press("F8");
    await expect(page.getByRole("textbox", { name: "Amount", exact: true })).toBeFocused();
    await page.screenshot({ path: info.outputPath("desktop-pos.png"), fullPage: true });
  });
});
