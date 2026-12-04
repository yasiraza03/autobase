import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { withTenant } from "@/db/tenant";
import { inventoryBalances, products } from "@/db/schema";
import { commitImport, previewImport } from "@/server/modules/imports/service";
import { createTestTenant, makeProduct, setupTestDb, type TestTenant } from "../support/db";

let db: Db;
let close: () => Promise<void>;
let t: TestTenant;

beforeAll(async () => {
  ({ db, close } = await setupTestDb());
  t = await createTestTenant(db);
});
afterAll(() => close());

describe("CSV import", () => {
  it("previews, reports bad rows and creates valid ones", async () => {
    const csv = "SKU,Name,Retail Price,Cost Price\nCP-70,Clutch plate CD70,1450,900\n,Missing sku,100,50\nBP-125,Brake shoe CG125,abc,10\n";
    const job = await withTenant(t.owner, (tx) => previewImport(tx, t.owner, "products", csv, "items.csv", "skip"));
    expect(job.totalRows).toBe(3);
    expect(job.validRows).toBe(1);
    expect(job.errorRows).toBe(2);
    const r = await withTenant(t.owner, (tx) => commitImport(tx, t.owner, job.id));
    expect(r).toEqual({ created: 1, updated: 0, skipped: 0, failed: 2 });
    const [p] = await db.select().from(products).where(eq(products.sku, "CP-70"));
    expect(p.retailPrice).toBe("1450.00");
  });

  it("updating duplicates keeps columns that are missing from the file", async () => {
    const existing = await makeProduct(t.owner, { sku: "KEEP-1", name: "Old name", retailPrice: "500", costPrice: "320" });
    const job = await withTenant(t.owner, (tx) => previewImport(tx, t.owner, "products", "sku,name,retail_price\nKEEP-1,New name,550\n", "u.csv", "update"));
    expect(job.duplicateRows).toBe(1);
    expect(await withTenant(t.owner, (tx) => commitImport(tx, t.owner, job.id))).toMatchObject({ updated: 1, failed: 0 });
    const [p] = await db.select().from(products).where(eq(products.id, existing.id));
    expect(p.name).toBe("New name");
    expect(p.retailPrice).toBe("550.00");
    expect(p.costPrice).toBe("320.00");
  });

  it("imports opening stock by SKU into a named warehouse", async () => {
    const p = await makeProduct(t.owner, { sku: "OS-1" });
    const job = await withTenant(t.owner, (tx) => previewImport(tx, t.owner, "opening_stock", "sku,warehouse,qty,unit_cost\nOS-1,Main store,12,40\nNOPE,Main store,1,1\n", "s.csv", "skip"));
    expect(job.validRows).toBe(1);
    await withTenant(t.owner, (tx) => commitImport(tx, t.owner, job.id));
    const [b] = await db.select().from(inventoryBalances).where(eq(inventoryBalances.productId, p.id));
    expect(b.qtyOnHand).toBe(12);
    expect(b.avgCost).toBe("40.0000");
  });
});
