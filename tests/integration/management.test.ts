import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { withTenant } from "@/db/tenant";
import * as tables from "@/db/schema";
import type { ServiceContext } from "@/server/authz";
import { createManaged, getRecord, listManaged, operateManaged, removeManaged, safeData, updateManaged } from "@/server/modules/manage/service";
import { customerBalance, supplierBalance } from "@/server/modules/finance/ledger";
import { batchManaged } from "@/server/modules/manage/batch";
import { createSale } from "@/server/modules/sales/service";
import type { RecordDetailsData } from "@/lib/record-details";
import { createTestTenant, makeProduct, setupTestDb, type TestTenant } from "../support/db";

let db: Db;
let close: () => Promise<void>;
let shop: TestTenant;
let other: TestTenant;
beforeAll(async () => {
  ({ db, close } = await setupTestDb());
  shop = await createTestTenant(db, "Management shop");
  other = await createTestTenant(db, "Other management shop");
});
afterAll(() => close());
const create = (key: string, data: unknown, ctx = shop.owner) => withTenant(ctx, (tx) => createManaged(tx, ctx, key, data));
const read = (key: string, id: string, ctx = shop.owner) => withTenant(ctx, (tx) => getRecord(tx, ctx, key, id));
const update = (key: string, id: string, data: unknown, ctx = shop.owner) => withTenant(ctx, (tx) => updateManaged(tx, ctx, key, id, data));
const remove = (key: string, id: string, ctx = shop.owner) => withTenant(ctx, (tx) => removeManaged(tx, ctx, key, id, "Correcting a mistaken entry"));

describe("shop management", () => {
  it("opens complete sale details with named people, items, payments, locations and history", async () => {
    const product = await makeProduct(shop.owner, { name: "Detailed sale item", retailPrice: "12000" }, { warehouseId: shop.warehouseId, qty: 5, unitCost: "4000" });
    const customer = await create("customers", { name: "Detailed sale customer", phone: "03001112222" });
    const { sale } = await withTenant(shop.owner, (tx) => createSale(tx, shop.owner, { idempotencyKey: crypto.randomUUID(), customerId: customer.id, warehouseId: shop.warehouseId, items: [{ productId: product.id, qty: 1 }], payments: [{ methodId: shop.cashMethodId, amount: "12000" }] }));
    const record = await read("sales", sale.id);
    const details = record.details as RecordDetailsData;
    expect(details.fields.find((f) => f.key === "customerId")).toMatchObject({ value: "Detailed sale customer", href: `/manage/customers?id=${customer.id}` });
    expect(details.fields.find((f) => f.key === "warehouseId")?.value).toBeTruthy();
    expect(details.fields.find((f) => f.key === "createdBy")?.value).toBeTruthy();
    expect(details.sections.find((s) => s.title === "Items sold")?.rows[0].cells).toEqual(expect.arrayContaining([expect.objectContaining({ key: "productId", value: "" + product.sku + " · Detailed sale item" }), expect.objectContaining({ key: "unitCost", value: "4000.0000", kind: "money" })]));
    expect(details.sections.find((s) => s.title === "Payments")?.rows[0].cells.find((c) => c.key === "amount")?.value).toBe("12000.00");
    expect(details.sections.some((s) => s.title === "Stock history")).toBe(true);
    expect(details.sections.some((s) => s.title === "Change history")).toBe(true);
    const customerRecord = await read("customers", customer.id);
    expect((customerRecord.details as RecordDetailsData).sections.find((s) => s.title === "Bills")?.rows.some((r) => r.id === sale.id)).toBe(true);
    const viewer = await shop.as("viewer");
    const publicRecord = safeData(viewer, await read("sales", sale.id, viewer)) as typeof record;
    expect((publicRecord.details as RecordDetailsData).sections.flatMap((s) => s.rows.flatMap((r) => r.cells)).some((c) => c.key === "unitCost")).toBe(false);
    expect((publicRecord.details as RecordDetailsData).sections.some((s) => s.title === "Change history")).toBe(false);
  });

  it("applies a batch once per record and rolls all changes back on failure", async () => {
    const first = await create("customers", { name: "Batch customer A" });
    const second = await create("customers", { name: "Batch customer B" });
    const batch = (body: unknown, ctx = shop.owner) => withTenant(ctx, (tx) => batchManaged(tx, ctx, "customers", body));
    expect(await batch({ operation: "archive", ids: [first.id, second.id, first.id] })).toMatchObject({ count: 2 });
    expect(await read("customers", second.id)).toMatchObject({ isActive: false });
    await batch({ operation: "restore", ids: [first.id, second.id] });
    await expect(batch({ operation: "archive", ids: [first.id, "ffffffff-ffff-4fff-8fff-ffffffffffff"] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await read("customers", first.id)).toMatchObject({ isActive: true });
    const foreign = await create("customers", { name: "Other shop batch customer" }, other.owner);
    await expect(batch({ operation: "archive", ids: [first.id, foreign.id] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await read("customers", first.id)).toMatchObject({ isActive: true });
    const viewer = await shop.as("viewer");
    await expect(batch({ operation: "archive", ids: [first.id] }, viewer)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(batch({ operation: "export", ids: [first.id] }, viewer)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("batch price changes preserve price history and reject invalid actions", async () => {
    const a = await makeProduct(shop.owner, { retailPrice: "100" });
    const b = await makeProduct(shop.owner, { retailPrice: "200" });
    await withTenant(shop.owner, (tx) => batchManaged(tx, shop.owner, "products", { operation: "price", ids: [a.id, b.id], values: { field: "retailPrice", mode: "percent", value: "10" } }));
    expect(await read("products", a.id)).toMatchObject({ retailPrice: "110.00" });
    expect(await read("products", b.id)).toMatchObject({ retailPrice: "220.00" });
    await expect(withTenant(shop.owner, (tx) => batchManaged(tx, shop.owner, "products", { operation: "delete", ids: [a.id] }))).rejects.toMatchObject({ code: "CONFLICT" });
    const history = (await read("products", a.id)).details as RecordDetailsData;
    expect(history.sections.find((s) => s.title === "Price history")?.rows).not.toHaveLength(0);
  });

  it("keeps movement and account history immutable through every management entry point", async () => {
    const product = await makeProduct(shop.owner, {}, { warehouseId: shop.warehouseId, qty: 2, unitCost: "50" });
    const movements = await withTenant(shop.owner, (tx) => listManaged(tx, shop.owner, "stock-movements", { productId: product.id }));
    const id = movements.rows[0].id;
    expect((await read("stock-movements", id)).controls).toMatchObject({ edit: false, remove: false });
    await expect(update("stock-movements", id, { qty: 100 })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(remove("stock-movements", id)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(create("stock-movements", { qty: 100 })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(withTenant(shop.owner, (tx) => batchManaged(tx, shop.owner, "stock-movements", { operation: "delete", ids: [id] }))).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("creates, edits, archives and restores products without losing their stock", async () => {
    const product = await create("products", { name: "Manage brake pad", retailPrice: "500", costPrice: "200" });
    await update("products", product.id, { retailPrice: "550", minStock: 4 });
    expect(await read("products", product.id)).toMatchObject({ retailPrice: "550.00", minStock: 4 });
    await remove("products", product.id);
    expect(await read("products", product.id)).toMatchObject({ isActive: false });
    await withTenant(shop.owner, (tx) => operateManaged(tx, shop.owner, "products", product.id, "restore"));
    expect(await read("products", product.id)).toMatchObject({ isActive: true });
  });

  it.each(["customers", "suppliers"])("supports contact CRUD and restoration for %s", async (key) => {
    const record = await create(key, { name: `${key} contact`, phone: "03001234567" });
    await update(key, record.id, { name: `${key} updated`, city: "Lahore" });
    expect(await read(key, record.id)).toMatchObject({ name: `${key} updated`, city: "Lahore" });
    await remove(key, record.id);
    expect(await read(key, record.id)).toMatchObject({ isActive: false });
    await update(key, record.id, { isActive: true });
    expect(await read(key, record.id)).toMatchObject({ isActive: true });
  });

  it("supports expense edits and deletion, including real calendar-date validation", async () => {
    const expense = await create("expenses", { category: "Rent", amount: "1200", spentOn: "2026-12-05" });
    await update("expenses", expense.id, { amount: "1,500", notes: "Corrected rent" });
    expect(await read("expenses", expense.id)).toMatchObject({ amount: "1500.00", notes: "Corrected rent" });
    await expect(update("expenses", expense.id, { spentOn: "2026-02-30" })).rejects.toMatchObject({ code: "VALIDATION" });
    await remove("expenses", expense.id);
    await expect(read("expenses", expense.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("manages parts, identifiers, brands and aliases and protects live references", async () => {
    const brand = await create("brands", { name: "Managed brand" });
    const part = await create("parts", { name: "Managed part" });
    const alias = await create("part-aliases", { partId: part.id, alias: "Local part name", lang: "roman_ur" });
    await update("part-aliases", alias.id, { alias: "Updated local name" });
    expect(await read("part-aliases", alias.id)).toMatchObject({ alias: "Updated local name" });
    const identifier = await create("part-identifiers", { partId: part.id, number: "MN-100", kind: "oem", brandId: brand.id });
    await update("part-identifiers", identifier.id, { number: "MN-101" });
    expect(await read("part-identifiers", identifier.id)).toMatchObject({ normalizedNumber: "MN101" });
    await expect(remove("brands", brand.id)).rejects.toMatchObject({ code: "CONFLICT" });
    await update("parts", part.id, { name: "Managed part revised", isSafetyCritical: true });
    await remove("part-aliases", alias.id);
    await remove("part-identifiers", identifier.id);
    await remove("brands", brand.id);
    await remove("parts", part.id);
    expect(await read("parts", part.id)).toMatchObject({ isActive: false });
  });

  it("rejects category cycles and supports clean category removal", async () => {
    const a = await create("categories", { name: "Managed root" });
    const b = await create("categories", { name: "Managed child", parentId: a.id });
    await expect(update("categories", a.id, { parentId: b.id })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(remove("categories", a.id)).rejects.toMatchObject({ code: "CONFLICT" });
    await remove("categories", b.id);
    await remove("categories", a.id);
  });

  it("manages vehicle models, generations, variants and customer vehicles", async () => {
    const maker = await create("manufacturers", { name: "Managed maker" });
    const model = await create("vehicles", { name: "MX100", manufacturerId: maker.id, categoryCode: "motorcycle" });
    await update("vehicles", model.id, { name: "MX125" });
    const generation = await create("vehicle-generations", { modelId: model.id, name: "2020 onwards", yearFrom: 2020 });
    const variant = await create("vehicle-variants", { generationId: generation.id, name: "125cc", engineCc: 125 });
    await update("vehicle-variants", variant.id, { engineCode: "MX-125" });
    const customer = await create("customers", { name: "Vehicle customer" });
    const vehicle = await create("customer-vehicles", { customerId: customer.id, variantId: variant.id, description: "MX 125 bike", registrationNo: "LEA-100" });
    await update("customer-vehicles", vehicle.id, { registrationNo: "LEA-101" });
    expect(await read("customer-vehicles", vehicle.id)).toMatchObject({ registrationNo: "LEA-101" });
    await expect(remove("vehicle-variants", variant.id)).rejects.toMatchObject({ code: "CONFLICT" });
    await remove("customer-vehicles", vehicle.id);
    await remove("vehicle-variants", variant.id);
    await remove("vehicle-generations", generation.id);
    await remove("vehicles", model.id);
    await remove("manufacturers", maker.id);
  });

  it("creates and edits orders, then restocks with matching stock and supplier balances", async () => {
    const supplier = await create("suppliers", { name: "Managed stock supplier" });
    const product = await makeProduct(shop.owner, { retailPrice: "100" });
    const input = { supplierId: supplier.id, warehouseId: shop.warehouseId, items: [{ productId: product.id, qty: 4, unitCost: "60" }], status: "draft" };
    const order = await create("purchases", input);
    await update("purchases", order.id, { items: [{ productId: product.id, qty: 5, unitCost: "60" }] });
    expect(await read("purchases", order.id)).toMatchObject({ orderedTotal: "300.00" });
    await remove("purchases", order.id);
    expect(await read("purchases", order.id)).toMatchObject({ status: "cancelled" });
    const receipt = await create("restock", { ...input, freight: "20", discount: "0" });
    expect(await withTenant(shop.owner, (tx) => supplierBalance(tx, shop.tenantId, supplier.id))).toBe("260.00");
    expect(await read("inventory", `${shop.warehouseId}:${product.id}`)).toMatchObject({ qtyOnHand: 4 });
    await expect(update("restock", receipt.id, { items: [{ productId: product.id, qty: 1, unitCost: "1" }] })).rejects.toMatchObject({ code: "CONFLICT" });
    await update("restock", receipt.id, { supplierInvoiceNo: "SUP-001" });
    await remove("restock", receipt.id);
    expect(await withTenant(shop.owner, (tx) => supplierBalance(tx, shop.tenantId, supplier.id))).toBe("0.00");
    expect(await read("inventory", `${shop.warehouseId}:${product.id}`)).toMatchObject({ qtyOnHand: 0 });
    await expect(remove("restock", receipt.id)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("corrects stock quantities without allowing ledger edits or repeated reversals", async () => {
    const product = await makeProduct(shop.owner);
    const balance = await create("inventory", { warehouseId: shop.warehouseId, productId: product.id, qtyOnHand: 5, unitCost: "100", notes: "Counted on opening" });
    await update("inventory", balance.id, { qtyOnHand: 7, notes: "Shelf count corrected" });
    expect(await read("inventory", balance.id)).toMatchObject({ qtyOnHand: 7 });
    const adjustment = await create("stock-adjustments", { warehouseId: shop.warehouseId, productId: product.id, qty: 2, type: "adjustment", direction: "out", unitCost: "100", notes: "Two damaged pieces" });
    expect(await read("inventory", balance.id)).toMatchObject({ qtyOnHand: 5 });
    await remove("stock-adjustments", adjustment.id);
    expect(await read("inventory", balance.id)).toMatchObject({ qtyOnHand: 7 });
    await expect(remove("stock-adjustments", adjustment.id)).rejects.toMatchObject({ code: "CONFLICT" });
    await remove("inventory", balance.id);
    expect(await read("inventory", balance.id)).toMatchObject({ qtyOnHand: 0 });
  });

  it.each(["customer", "supplier"] as const)("corrects and cancels %s payments with balancing ledger entries", async (kind) => {
    const party = await create(`${kind}s`, { name: `${kind} payment account`, openingBalance: "1000" });
    const key = `${kind}-payments`;
    const payment = await create(key, { [`${kind}Id`]: party.id, methodId: shop.cashMethodId, amount: "200" });
    await update(key, payment.id, { amount: "300" });
    const balance = () => withTenant(shop.owner, (tx) => kind === "customer" ? customerBalance(tx, shop.tenantId, party.id) : supplierBalance(tx, shop.tenantId, party.id));
    expect(await balance()).toBe("700.00");
    await remove(key, payment.id);
    expect(await balance()).toBe("1000.00");
    const ledger = await withTenant(shop.owner, (tx) => listManaged(tx, shop.owner, `${kind}-ledger`, { referenceId: payment.id }));
    expect(ledger.rows.some((row) => String(row.memo).includes("Correcting a mistaken entry"))).toBe(true);
    await expect(read(key, payment.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("prevents cross-shop reads, writes and forged references", async () => {
    const foreign = await create("customers", { name: "Foreign customer" }, other.owner);
    await expect(read("customers", foreign.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(update("customers", foreign.id, { name: "Stolen" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(remove("customers", foreign.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(create("customer-vehicles", { customerId: foreign.id, description: "Foreign bike" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const record = await create("customers", { name: "Protected tenant", tenantId: other.tenantId });
    expect(record.tenantId).toBe(shop.tenantId);
  });

  it("gives admins shop control, blocks viewers from writes and hides costs", async () => {
    const admin = await shop.as("admin");
    const viewer = await shop.as("viewer");
    const product = await create("products", { name: "Admin controlled item", retailPrice: "500", costPrice: "200" }, admin);
    await update("products", product.id, { retailPrice: "550" }, admin);
    await expect(create("products", { name: "No access", retailPrice: "100" }, viewer)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const dto = safeData(viewer, await read("products", product.id, viewer)) as Record<string, unknown>;
    expect(dto.costPrice).toBeUndefined();
    expect(dto.retailPrice).toBe("550.00");
    await remove("products", product.id, admin);
  });

  it("keeps shared catalog records read-only for shop owners", async () => {
    const [global] = await db.select().from(tables.partCategories).where(eq(tables.partCategories.name, "Engine"));
    await expect(update("categories", global.id, { name: "Changed global" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(remove("categories", global.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("enforces branch restrictions for lists and individual stock rows", async () => {
    const product = await makeProduct(shop.owner, {}, { warehouseId: shop.warehouseId, qty: 1, unitCost: "10" });
    const restricted: ServiceContext = { ...shop.owner, allowedBranchIds: [] };
    const result = await withTenant(restricted, (tx) => listManaged(tx, restricted, "inventory"));
    expect(result.rows).toEqual([]);
    await expect(read("inventory", `${shop.warehouseId}:${product.id}`, restricted)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(update("inventory", `${shop.warehouseId}:${product.id}`, { qtyOnHand: 99, notes: "Not allowed" }, restricted)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects invalid page sizes and preserves deterministic pagination", async () => {
    await expect(withTenant(shop.owner, (tx) => listManaged(tx, shop.owner, "customers", { pageSize: 1000 }))).rejects.toMatchObject({ code: "VALIDATION" });
    const a = await withTenant(shop.owner, (tx) => listManaged(tx, shop.owner, "customers", { pageSize: 2, page: 1 }));
    const b = await withTenant(shop.owner, (tx) => listManaged(tx, shop.owner, "customers", { pageSize: 2, page: 2 }));
    expect(a.hasMore).toBe(true);
    expect(a.rows.some((r) => b.rows.some((s) => s.id === r.id))).toBe(false);
  });
});
