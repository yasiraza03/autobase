import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { MANAGE_RESOURCES } from "../../src/lib/manage-resources";
import { UR } from "../../src/i18n/ur";

const origin = "http://127.0.0.1:3107";
const headers = { Origin: origin };
const fixture = () => JSON.parse(readFileSync(join(process.env.AUTOBASE_E2E_DIR!, "fixture.json"), "utf8")) as Record<string, string>;
async function create(request: APIRequestContext, resource: string, data: Record<string, unknown>) {
  const response = await request.post(`/api/v1/${resource}`, { headers, data });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).data as Record<string, unknown> & { id: string };
}

test("every management collection and screen is reachable for an owner", async ({ page, request }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const resource of MANAGE_RESOURCES) {
    const response = await request.get(`/api/v1/${resource.key}`);
    expect(response.status(), `${resource.key}: ${await response.text()}`).toBe(200);
    expect((await response.json()).data.rows).toBeInstanceOf(Array);
    await page.goto(`/manage/${resource.key}`);
    await expect(page.getByRole("heading", { name: resource.label, exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), resource.key).toBeLessThanOrEqual(1);
  }
  expect(errors).toEqual([]);
});

test("REST endpoints create, patch, archive, restore and delete records", async ({ request }) => {
  const product = await create(request, "products", { name: "API managed item", retailPrice: "900", costPrice: "400" });
  const patch = await request.patch(`/api/v1/products/${product.id}`, { headers, data: { retailPrice: "950" } });
  expect(patch.status(), await patch.text()).toBe(200);
  expect((await patch.json()).data.retailPrice).toBe("950.00");
  const archived = await request.delete(`/api/v1/products/${product.id}`, { headers });
  expect(archived.status(), await archived.text()).toBe(200);
  expect((await archived.json()).data.isActive).toBe(false);
  const restored = await request.post(`/api/v1/products/${product.id}/restore`, { headers, data: {} });
  expect(restored.status(), await restored.text()).toBe(200);
  expect((await restored.json()).data.isActive).toBe(true);

  const customer = await create(request, "customers", { name: "API customer", phone: "03001234567" });
  const updated = await request.put(`/api/v1/customers/${customer.id}`, { headers, data: { city: "Lahore" } });
  expect(updated.status(), await updated.text()).toBe(200);
  expect((await updated.json()).data.city).toBe("Lahore");
  const expense = await create(request, "expenses", { category: "Transport", amount: "500", spentOn: "2026-12-05" });
  expect((await request.delete(`/api/v1/expenses/${expense.id}`, { headers })).status()).toBe(200);
  expect((await request.get(`/api/v1/expenses/${expense.id}`)).status()).toBe(404);
});

test("REST security enforces role, shop, CSRF and JSON boundaries", async ({ request, playwright }) => {
  const data = fixture();
  const viewer = await playwright.request.newContext({ baseURL: origin, storageState: join(process.env.AUTOBASE_E2E_DIR!, "viewer-state.json") });
  const admin = await playwright.request.newContext({ baseURL: origin, storageState: join(process.env.AUTOBASE_E2E_DIR!, "admin-state.json") });
  try {
    expect((await viewer.post("/api/v1/products", { headers, data: { name: "Not allowed", retailPrice: "100" } })).status()).toBe(403);
    const listed = await viewer.get("/api/v1/products");
    expect(listed.status()).toBe(200);
    expect((await listed.json()).data.rows.every((row: Record<string, unknown>) => !("costPrice" in row))).toBe(true);
    const product = await create(admin, "products", { name: "Admin API item", retailPrice: "200", costPrice: "100" });
    expect((await admin.delete(`/api/v1/products/${product.id}`, { headers })).status()).toBe(200);
    expect((await request.get(`/api/v1/customers/${data.foreignCustomerId}`)).status()).toBe(404);
    expect((await request.patch(`/api/v1/customers/${data.foreignCustomerId}`, { headers, data: { name: "Stolen" } })).status()).toBe(404);
    expect((await request.post("/api/v1/customers", { headers, data: { name: "Forged tenant", tenantId: data.foreignTenantId } })).status()).toBe(422);
    expect((await request.post("/api/v1/customers", { data: { name: "No CSRF origin" } })).status()).toBe(403);
    expect((await request.post("/api/v1/customers", { headers: { ...headers, "Content-Type": "application/json" }, data: "{broken" })).status()).toBe(422);
    expect((await request.get("/api/v1/customers?pageSize=100000" )).status()).toBe(422);
  } finally { await viewer.dispose(); await admin.dispose(); }
});

test("an owner can create, edit and delete an expense in the phone UI", async ({ page }, info) => {
  await page.goto("/manage/expenses?new=1");
  await page.getByRole("textbox", { name: "Amount (Rs)", exact: true }).fill("1200");
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page.getByRole("note").filter({ hasText: "Changes saved" })).toBeVisible();
  await page.getByText("Edit record", { exact: true }).click();
  await page.getByRole("textbox", { name: "Amount (Rs)", exact: true }).fill("1250");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Amount (Rs)", exact: true })).toHaveValue("1250.00");
  await page.screenshot({ path: info.outputPath("phone-expense-management.png"), fullPage: true });
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Delete", exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/removed=1/);
});

test("a customer can be archived and restored from the management UI", async ({ page, request }) => {
  const customer = await create(request, "customers", { name: "UI archive customer" });
  await page.goto(`/manage/customers?id=${customer.id}`);
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await page.getByRole("dialog", { name: "Archive", exact: true }).getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page).toHaveURL(/removed=1/);
  await page.goto(`/manage/customers?id=${customer.id}`);
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page).toHaveURL(/saved=1/);
  await page.getByText("Edit record", { exact: true }).click();
  await page.getByText("More details (optional)", { exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Active", exact: true })).toBeChecked();
  await page.getByRole("textbox", { name: "Mobile number", exact: true }).fill("03001235555");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page).toHaveURL(/edit=1/);
  expect((await (await request.get(`/api/v1/customers/${customer.id}`)).json()).data).toMatchObject({ isActive: true, phone: "03001235555" });
});

test("restocking through the phone UI updates inventory and supports undo", async ({ page, request }) => {
  await page.goto("/manage/restock?new=1");
  await page.getByRole("combobox", { name: "Supplier", exact: true }).fill("Karachi");
  await page.getByRole("option", { name: "Karachi Parts", exact: true }).click();
  await page.getByRole("combobox", { name: "Store / godown", exact: true }).click();
  await page.getByRole("option", { name: /Main store/ }).click();
  await page.getByRole("textbox", { name: "Search products", exact: true }).fill("Engine oil");
  await page.getByRole("button").filter({ hasText: "Engine oil" }).click();
  await page.getByRole("button", { name: "Save record", exact: true }).click();
  await expect(page).toHaveURL(/\/manage\/restock\?id=/);
  const id = new URL(page.url()).searchParams.get("id")!;
  const response = await request.get(`/api/v1/restock/${id}`);
  expect(response.status(), await response.text()).toBe(200);
  expect((await response.json()).data.items).toHaveLength(1);
  await page.getByRole("button", { name: "Undo entry", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Undo entry", exact: true });
  await dialog.getByLabel("Reason", { exact: true }).fill("Duplicate delivery entry");
  await dialog.getByRole("button", { name: "Undo entry", exact: true }).click();
  await expect(page).toHaveURL(/removed=1/);
  expect((await (await request.get(`/api/v1/restock/${id}`)).json()).data.reversed).toBe(true);
});

test("Urdu management fits a phone and offers translated controls", async ({ page, context }, info) => {
  await context.addCookies([{ name: "ab_locale", value: "ur", url: origin }]);
  await page.goto("/manage");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: UR["Manage shop"], exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath("phone-management-urdu.png"), fullPage: true });
  await page.goto("/manage/expenses?new=1");
  await expect(page.getByRole("button", { name: UR["Save record"], exact: true })).toBeVisible();
});

test("four-decimal costs render and a sale opens from any plain table cell", async ({ page, request }, info) => {
  const data = fixture();
  const product = await create(request, "products", { name: "Precise-cost brake disc", retailPrice: "12000", costPrice: "4000" });
  await create(request, "inventory", { productId: product.id, warehouseId: data.warehouseId, qtyOnHand: 5, unitCost: "4000", notes: "Initial precise cost stock" });
  const customer = await create(request, "customers", { name: "Full detail sale customer", phone: "03001112233" });
  const response = await request.post("/api/v1/sales", { headers, data: { idempotencyKey: crypto.randomUUID(), warehouseId: data.warehouseId, customerId: customer.id, items: [{ productId: product.id, qty: 1 }], payments: [{ methodId: data.cashMethodId, amount: "12000" }] } });
  expect(response.status(), await response.text()).toBe(201);
  const sale = (await response.json()).data.sale;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/sales?q=${sale.number}&range=90d`);
  const row = page.getByRole("row").filter({ hasText: sale.number });
  await row.getByRole("cell").filter({ hasText: "Full detail sale customer" }).click();
  await expect(page).toHaveURL(`/sales/${sale.id}`);
  await expect(page.getByRole("heading", { name: `Bill ${sale.number}`, exact: true })).toBeVisible();
  await expect(page.getByText("Rs 4,000.00", { exact: true }).first()).toBeVisible();
  await page.goto(`/manage/sales?id=${sale.id}`);
  const details = page.getByLabel("Complete record details", { exact: true });
  await expect(details.getByRole("heading", { name: "Items sold (1)", exact: true })).toBeVisible();
  await expect(details.getByRole("heading", { name: "Payments (1)", exact: true })).toBeVisible();
  await expect(details.getByRole("link", { name: "Full detail sale customer", exact: true }).first()).toBeVisible();
  await expect(details.getByRole("heading", { name: /Stock history/ })).toBeVisible();
  await page.screenshot({ path: info.outputPath("complete-sale-details.png"), fullPage: true });
  expect(errors).toEqual([]);
});

test("phone selections open full details and archive or restore several customers", async ({ page, request }, info) => {
  const a = await create(request, "customers", { name: "Batch UI customer A", phone: "03001231231" });
  const b = await create(request, "customers", { name: "Batch UI customer B", phone: "03001231232" });
  await page.goto("/manage/customers?q=Batch%20UI%20customer");
  await page.getByRole("checkbox", { name: "Select Batch UI customer A", exact: true }).check();
  await page.getByRole("checkbox", { name: "Select Batch UI customer B", exact: true }).check();
  await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit selected", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit selected", exact: true });
  await editor.getByRole("combobox", { name: "Field to change", exact: true }).selectOption("city");
  await editor.getByRole("textbox", { name: "New value", exact: true }).fill("Lahore");
  await editor.getByRole("button", { name: "Confirm changes", exact: true }).click();
  await expect(editor).not.toBeVisible();
  expect((await (await request.get(`/api/v1/customers/${a.id}`)).json()).data.city).toBe("Lahore");
  await page.getByRole("checkbox", { name: "Select Batch UI customer A", exact: true }).check();
  await page.getByRole("checkbox", { name: "Select Batch UI customer B", exact: true }).check();
  await page.getByRole("link", { name: "View selected", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Selected records", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Batch UI customer A", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Batch UI customer B", exact: true })).toBeVisible();
  await page.goto("/manage/customers?q=Batch%20UI%20customer");
  await page.getByRole("checkbox", { name: "Select all on this page", exact: true }).check();
  await page.getByRole("button", { name: "Archive selected", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm changes", exact: true }).click();
  await expect(page.getByText("Updated 2 selected records.", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("No records found", { exact: true })).toBeVisible();
  for (const customer of [a, b]) expect((await (await request.get(`/api/v1/customers/${customer.id}`)).json()).data.isActive).toBe(false);
  await page.goto("/manage/customers?q=Batch%20UI%20customer&archived=archived");
  await page.getByRole("checkbox", { name: "Select all on this page", exact: true }).check();
  await page.screenshot({ path: info.outputPath("phone-batch-selection.png"), fullPage: true });
  await page.getByRole("button", { name: "Restore selected", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm changes", exact: true }).click();
  await expect(page.getByText("No records found", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test("batch HTTP endpoints roll back failures and safely download a selection", async ({ request }) => {
  const customer = await create(request, "customers", { name: "=Batch formula customer" });
  const failed = await request.post("/api/v1/customers/batch", { headers, data: { operation: "archive", ids: [customer.id, "ffffffff-ffff-4fff-8fff-ffffffffffff"] } });
  expect(failed.status(), await failed.text()).toBe(404);
  expect((await (await request.get(`/api/v1/customers/${customer.id}`)).json()).data.isActive).toBe(true);
  const csv = await request.post("/api/v1/customers/batch", { headers, data: { operation: "export", ids: [customer.id] } });
  expect(csv.status(), await csv.text()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain("'=Batch formula customer");
});

test("aggregate rows open readable details with the keyboard", async ({ page, request }) => {
  await create(request, "expenses", { category: "Shop supplies", amount: "123", spentOn: "2026-12-05", notes: "Report row inspection" });
  await page.goto("/reports?report=expenses&range=custom&from=2026-12-05&to=2026-12-05");
  const row = page.getByRole("row").filter({ hasText: "Shop supplies" });
  await row.focus();
  await row.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Row details", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Rs 123.00", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(row).toBeFocused();
});
