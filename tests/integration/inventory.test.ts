import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { withTenant } from "@/db/tenant";
import { inventoryBalances, stockMovements } from "@/db/schema";
import { adjustStock, applyMovement, createStockCount, createTransfer, getStockCount, postStockCount, receiveTransfer, recordCountedQuantities } from "@/server/modules/inventory/service";
import { createWarehouse, listBranches } from "@/server/modules/tenants/service";
import { createTestTenant, errorOf, makeProduct, setupTestDb, type TestTenant } from "../support/db";

let db: Db;
let close: () => Promise<void>;
let t: TestTenant;

beforeAll(async () => {
  ({ db, close } = await setupTestDb());
  t = await createTestTenant(db);
});
afterAll(() => close());

const balance = async (productId: string, warehouseId = t.warehouseId) =>
  (await db.select().from(inventoryBalances).where(and(eq(inventoryBalances.productId, productId), eq(inventoryBalances.warehouseId, warehouseId))))[0];

describe("stock ledger", () => {
  it("reconciles the documented example: +100 +50 −10 +2 −3 = 139", async () => {
    const p = await makeProduct(t.owner);
    const ctx = t.owner;
    await withTenant(ctx, async (tx) => {
      await applyMovement(tx, ctx, { warehouseId: t.warehouseId, productId: p.id, qty: 100, type: "opening_stock", unitCost: "100" });
      await applyMovement(tx, ctx, { warehouseId: t.warehouseId, productId: p.id, qty: 50, type: "purchase_receipt", unitCost: "130" });
      await applyMovement(tx, ctx, { warehouseId: t.warehouseId, productId: p.id, qty: -10, type: "sale" });
      await applyMovement(tx, ctx, { warehouseId: t.warehouseId, productId: p.id, qty: 2, type: "customer_return", unitCost: "110" });
      await applyMovement(tx, ctx, { warehouseId: t.warehouseId, productId: p.id, qty: -3, type: "damage" });
    });
    const b = await balance(p.id);
    expect(b.qtyOnHand).toBe(139);
    const [{ sum }] = await db
      .select({ sum: sql<number>`sum(qty)::int` })
      .from(stockMovements)
      .where(eq(stockMovements.productId, p.id));
    expect(sum).toBe(139);
    // Weighted average: (100×100 + 50×130)/150 = 110; return at 110 keeps 110.
    expect(b.avgCost).toBe("110.0000");
  });

  it("values outbound movements at the average cost before the movement", async () => {
    const p = await makeProduct(t.owner, {}, { warehouseId: t.warehouseId, qty: 10, unitCost: "50" });
    const m = await withTenant(t.owner, (tx) => applyMovement(tx, t.owner, { warehouseId: t.warehouseId, productId: p.id, qty: -4, type: "sale" }));
    expect(m.unitCost).toBe("50.0000");
    expect(m.balanceAfter).toBe(6);
  });

  it("blocks negative stock unless the policy allows it", async () => {
    const p = await makeProduct(t.owner, {}, { warehouseId: t.warehouseId, qty: 2, unitCost: "10" });
    await expect(withTenant(t.owner, (tx) => applyMovement(tx, t.owner, { warehouseId: t.warehouseId, productId: p.id, qty: -3, type: "sale" }))).rejects.toThrow(/Not enough stock/);
    expect((await balance(p.id)).qtyOnHand).toBe(2);
  });

  it("never allows ledger rows to be edited or deleted", async () => {
    const [m] = await db.select().from(stockMovements).limit(1);
    expect(await errorOf(db.execute(sql`update stock_movements set qty = 999 where id = ${m.id}`))).toMatch(/append-only/);
    expect(await errorOf(db.execute(sql`delete from stock_movements where id = ${m.id}`))).toMatch(/append-only/);
  });

  it("requires a reason for adjustments and enforces permissions", async () => {
    const p = await makeProduct(t.owner, {}, { warehouseId: t.warehouseId, qty: 5, unitCost: "10" });
    await expect(withTenant(t.owner, (tx) => adjustStock(tx, t.owner, { warehouseId: t.warehouseId, productId: p.id, type: "adjustment", direction: "out", qty: 1 }))).rejects.toThrow();
    const cashier = await t.as("cashier");
    await expect(
      withTenant(cashier, (tx) => adjustStock(tx, cashier, { warehouseId: t.warehouseId, productId: p.id, type: "damage", qty: 1, notes: "broken" })),
    ).rejects.toThrow(/permission/);
    await withTenant(t.owner, (tx) => adjustStock(tx, t.owner, { warehouseId: t.warehouseId, productId: p.id, type: "damage", qty: 1, notes: "Cracked casing" }));
    expect((await balance(p.id)).qtyOnHand).toBe(4);
  });
});

describe("transfers and counts", () => {
  it("moves stock between warehouses with cost preserved (Journey F)", async () => {
    const [branch] = await withTenant(t.owner, (tx) => listBranches(tx, t.owner));
    const wh2 = await withTenant(t.owner, (tx) => createWarehouse(tx, t.owner, { branchId: branch.id, name: "Back store" }));
    const p = await makeProduct(t.owner, {}, { warehouseId: t.warehouseId, qty: 20, unitCost: "75" });
    const tr = await withTenant(t.owner, (tx) => createTransfer(tx, t.owner, { fromWarehouseId: t.warehouseId, toWarehouseId: wh2.id, items: [{ productId: p.id, qty: 8 }] }));
    expect((await balance(p.id)).qtyOnHand).toBe(12);
    expect(await balance(p.id, wh2.id)).toBeUndefined();
    await withTenant(t.owner, (tx) => receiveTransfer(tx, t.owner, tr.id));
    const dest = await balance(p.id, wh2.id);
    expect(dest.qtyOnHand).toBe(8);
    expect(dest.avgCost).toBe("75.0000");
    await expect(withTenant(t.owner, (tx) => receiveTransfer(tx, t.owner, tr.id))).rejects.toThrow(/already received/);
  });

  it("posts count corrections as ledger movements", async () => {
    const p = await makeProduct(t.owner, {}, { warehouseId: t.warehouseId, qty: 10, unitCost: "5" });
    const count = await withTenant(t.owner, (tx) => createStockCount(tx, t.owner, t.warehouseId));
    const detail = await withTenant(t.owner, (tx) => getStockCount(tx, t.owner, count.id));
    const item = detail.items.find((i) => i.productId === p.id)!;
    expect(item.expectedQty).toBe(10);
    await withTenant(t.owner, (tx) => recordCountedQuantities(tx, t.owner, count.id, { [item.id]: 7 }));
    const r = await withTenant(t.owner, (tx) => postStockCount(tx, t.owner, count.id));
    expect(r.corrections).toBe(1);
    expect((await balance(p.id)).qtyOnHand).toBe(7);
  });
});
