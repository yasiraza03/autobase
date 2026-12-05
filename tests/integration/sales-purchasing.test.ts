import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { withTenant } from "@/db/tenant";
import { inventoryBalances, purchaseOrders, sales, stockMovements } from "@/db/schema";
import { customerBalance, supplierBalance } from "@/server/modules/finance/ledger";
import { createCustomer, createSupplier, recordCustomerPayment, recordSupplierPayment } from "@/server/modules/parties/service";
import { createPurchaseOrder, createPurchaseReturn, receiveGoods } from "@/server/modules/purchasing/service";
import { createReturn, createSale, createSaleIdempotent, voidSale } from "@/server/modules/sales/service";
import { runningLow, salesKpis } from "@/server/modules/reports/service";
import { createTestTenant, errorOf, makeProduct, setupTestDb, type TestTenant } from "../support/db";

let db: Db;
let close: () => Promise<void>;
let t: TestTenant;

beforeAll(async () => {
  ({ db, close } = await setupTestDb());
  t = await createTestTenant(db);
});
afterAll(() => close());

const onHand = async (productId: string) =>
  (await db.select().from(inventoryBalances).where(and(eq(inventoryBalances.productId, productId), eq(inventoryBalances.warehouseId, t.warehouseId))))[0]?.qtyOnHand ?? 0;
const key = () => crypto.randomUUID();

describe("sales (Journey C)", () => {
  it("creates a paid walk-in sale, deducts stock, records cost and payment", async () => {
    const p = await makeProduct(t.owner, { retailPrice: "1500" }, { warehouseId: t.warehouseId, qty: 10, unitCost: "1000" });
    const { sale } = await withTenant(t.owner, (tx) =>
      createSale(tx, t.owner, { idempotencyKey: key(), warehouseId: t.warehouseId, items: [{ productId: p.id, qty: 2 }], payments: [{ methodId: t.cashMethodId, amount: "3000" }] }),
    );
    expect(sale.total).toBe("3000.00");
    expect(sale.paidTotal).toBe("3000.00");
    expect(sale.costTotal).toBe("2000.00");
    expect(sale.number).toMatch(/^INV-\d{6}$/);
    expect(await onHand(p.id)).toBe(8);
    const moves = await db.select().from(stockMovements).where(eq(stockMovements.referenceId, sale.id));
    expect(moves).toHaveLength(1);
    expect(moves[0].qty).toBe(-2);
  });

  it("ignores client-supplied prices unless the user may discount", async () => {
    const p = await makeProduct(t.owner, { retailPrice: "500" }, { warehouseId: t.warehouseId, qty: 5, unitCost: "300" });
    const cashier = await t.as("cashier");
    await expect(
      withTenant(cashier, (tx) =>
        createSale(tx, cashier, { idempotencyKey: key(), warehouseId: t.warehouseId, items: [{ productId: p.id, qty: 1, unitPrice: "1" }], payments: [{ methodId: t.cashMethodId, amount: "1" }] }),
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await onHand(p.id)).toBe(5);
  });

  it("shows sold-out items but counts only the last 30 days of sales", async () => {
    const recent = await makeProduct(t.owner, { retailPrice: "100", minStock: 0 }, { warehouseId: t.warehouseId, qty: 2, unitCost: "50" });
    const older = await makeProduct(t.owner, { retailPrice: "100", minStock: 0 });
    const neverSold = await makeProduct(t.owner, { minStock: 0 });
    const sellOut = (id: string, qty: number) => withTenant(t.owner, (tx) => createSale(tx, t.owner, {
      idempotencyKey: key(), warehouseId: t.warehouseId, items: [{ productId: id, qty }], payments: [{ methodId: t.cashMethodId, amount: String(qty * 100) }],
    }));
    await sellOut(recent.id, 2);
    // Seed historical movement at its original time; stock history is immutable.
    await db.insert(stockMovements).values({ tenantId: t.tenantId, warehouseId: t.warehouseId, productId: older.id, movementType: "sale", qty: -3, unitCost: "50", balanceAfter: 0, createdBy: t.owner.userId, createdAt: new Date(Date.now() - 45 * 86_400_000) });

    const low = await withTenant(t.owner, (tx) => runningLow(tx, t.owner, 1000));
    expect(low.find((p) => p.product_id === recent.id)).toMatchObject({ on_hand: 0, sold_30d: 2 });
    expect(low.find((p) => p.product_id === older.id)).toMatchObject({ on_hand: 0, sold_30d: 0 });
    expect(low.some((p) => p.product_id === neverSold.id)).toBe(false);
  });

  it("rejects partial payment for walk-ins and enforces customer credit limits", async () => {
    const p = await makeProduct(t.owner, { retailPrice: "1000" }, { warehouseId: t.warehouseId, qty: 10, unitCost: "600" });
    expect(
      await errorOf(withTenant(t.owner, (tx) => createSale(tx, t.owner, { idempotencyKey: key(), warehouseId: t.warehouseId, items: [{ productId: p.id, qty: 1 }], payments: [{ methodId: t.cashMethodId, amount: "500" }] }))),
    ).toMatch(/walk-in/i);
    const c = await withTenant(t.owner, (tx) => createCustomer(tx, t.owner, { name: "Bilal Autos", customerType: "workshop", creditLimit: "1500" }));
    await withTenant(t.owner, (tx) => createSale(tx, t.owner, { idempotencyKey: key(), warehouseId: t.warehouseId, customerId: c.id, items: [{ productId: p.id, qty: 1 }], payments: [] }));
    expect(await withTenant(t.owner, (tx) => customerBalance(tx, t.tenantId, c.id))).toBe("1000.00");
    expect(
      await errorOf(withTenant(t.owner, (tx) => createSale(tx, t.owner, { idempotencyKey: key(), warehouseId: t.warehouseId, customerId: c.id, items: [{ productId: p.id, qty: 1 }], payments: [] }))),
    ).toMatch(/udhaar limit/);
    // Journey E: partial payment reduces the balance through the ledger.
    await withTenant(t.owner, (tx) => recordCustomerPayment(tx, t.owner, { partyId: c.id, methodId: t.cashMethodId, amount: "400" }));
    expect(await withTenant(t.owner, (tx) => customerBalance(tx, t.tenantId, c.id))).toBe("600.00");
  });

  it("is idempotent: retrying with the same key returns the original sale", async () => {
    const p = await makeProduct(t.owner, { retailPrice: "200" }, { warehouseId: t.warehouseId, qty: 5, unitCost: "100" });
    const input = { idempotencyKey: key(), warehouseId: t.warehouseId, items: [{ productId: p.id, qty: 1 }], payments: [{ methodId: t.cashMethodId, amount: "200" }] };
    const a = await createSaleIdempotent(t.owner, input, "offline");
    const b = await createSaleIdempotent(t.owner, input, "offline");
    expect(a.replayed).toBe(false);
    expect(b.replayed).toBe(true);
    expect(b.sale.id).toBe(a.sale.id);
    expect(await onHand(p.id)).toBe(4);
  });

  it("records offline oversell as a flagged conflict instead of losing the sale (Journey I)", async () => {
    const p = await makeProduct(t.owner, { retailPrice: "200" }, { warehouseId: t.warehouseId, qty: 1, unitCost: "100" });
    const online = await errorOf(createSaleIdempotent(t.owner, { idempotencyKey: key(), warehouseId: t.warehouseId, items: [{ productId: p.id, qty: 2 }], payments: [{ methodId: t.cashMethodId, amount: "400" }] }, "online"));
    expect(online).toMatch(/Not enough stock/);
    const { sale } = await createSaleIdempotent(t.owner, { idempotencyKey: key(), warehouseId: t.warehouseId, items: [{ productId: p.id, qty: 2 }], payments: [{ methodId: t.cashMethodId, amount: "400" }] }, "offline");
    expect(sale.stockConflict).toBe(true);
    expect(sale.origin).toBe("offline");
    expect(await onHand(p.id)).toBe(-1);
  });

  it("processes partial returns and voids with reversing entries", async () => {
    const p = await makeProduct(t.owner, { retailPrice: "1000" }, { warehouseId: t.warehouseId, qty: 10, unitCost: "700" });
    const c = await withTenant(t.owner, (tx) => createCustomer(tx, t.owner, { name: "Fleet Co", customerType: "fleet" }));
    const { sale } = await withTenant(t.owner, (tx) =>
      createSale(tx, t.owner, { idempotencyKey: key(), warehouseId: t.warehouseId, customerId: c.id, items: [{ productId: p.id, qty: 3 }], payments: [{ methodId: t.cashMethodId, amount: "1000" }] }),
    );
    expect(await withTenant(t.owner, (tx) => customerBalance(tx, t.tenantId, c.id))).toBe("2000.00");
    const items = await db.query.saleItems.findMany({ where: (si, { eq }) => eq(si.saleId, sale.id) });
    const ret = await withTenant(t.owner, (tx) => createReturn(tx, t.owner, { saleId: sale.id, reason: "Wrong size", refundMode: "credit", items: [{ saleItemId: items[0].id, qty: 1, restock: true }] }));
    expect(ret.total).toBe("1000.00");
    expect(await onHand(p.id)).toBe(8);
    expect(await withTenant(t.owner, (tx) => customerBalance(tx, t.tenantId, c.id))).toBe("1000.00");
    expect(await errorOf(withTenant(t.owner, (tx) => voidSale(tx, t.owner, sale.id, "mistake")))).toMatch(/already returned/);

    const { sale: s2 } = await withTenant(t.owner, (tx) =>
      createSale(tx, t.owner, { idempotencyKey: key(), warehouseId: t.warehouseId, customerId: c.id, items: [{ productId: p.id, qty: 2 }], payments: [{ methodId: t.cashMethodId, amount: "2000" }] }),
    );
    await withTenant(t.owner, (tx) => voidSale(tx, t.owner, s2.id, "Entered twice"));
    expect(await onHand(p.id)).toBe(8);
    expect(await withTenant(t.owner, (tx) => customerBalance(tx, t.tenantId, c.id))).toBe("1000.00");
    const [voided] = await db.select().from(sales).where(eq(sales.id, s2.id));
    expect(voided.status).toBe("voided");
  });

  it("computes gross profit from recorded cost basis", async () => {
    const t2 = await createTestTenant(db, "Profit Check");
    const p = await makeProduct(t2.owner, { retailPrice: "250" }, { warehouseId: t2.warehouseId, qty: 10, unitCost: "150" });
    await withTenant(t2.owner, (tx) => createSale(tx, t2.owner, { idempotencyKey: key(), warehouseId: t2.warehouseId, items: [{ productId: p.id, qty: 4 }], payments: [{ methodId: t2.cashMethodId, amount: "1000" }] }));
    const k = await withTenant(t2.owner, (tx) => salesKpis(tx, t2.owner, { start: new Date(Date.now() - 86_400_000), end: new Date(Date.now() + 60_000), tz: "Asia/Karachi" }));
    expect(k.gross_sales).toBe("1000.00");
    expect(k.cogs).toBe("600.00");
    expect(k.gross_profit).toBe("400.00");
    expect(k.money_in).toBe("1000.00");
  });
});

describe("purchasing (Journey D)", () => {
  it("receives partially, allocates freight into landed cost and posts payables", async () => {
    const s = await withTenant(t.owner, (tx) => createSupplier(tx, t.owner, { name: "Lahore Parts House" }));
    const a = await makeProduct(t.owner, { costPrice: "0" });
    const b = await makeProduct(t.owner, { costPrice: "0" });
    const po = await withTenant(t.owner, (tx) =>
      createPurchaseOrder(tx, t.owner, { supplierId: s.id, warehouseId: t.warehouseId, items: [{ productId: a.id, qty: 10, unitCost: "100" }, { productId: b.id, qty: 10, unitCost: "300" }] }),
    );
    expect(po.orderedTotal).toBe("4000.00");
    const detail = await db.query.purchaseOrderItems.findMany({ where: (i, { eq }) => eq(i.purchaseOrderId, po.id) });
    const lineA = detail.find((d) => d.productId === a.id)!;
    const lineB = detail.find((d) => d.productId === b.id)!;

    const r1 = await withTenant(t.owner, (tx) => receiveGoods(tx, t.owner, { purchaseOrderId: po.id, freight: "200", items: [{ purchaseOrderItemId: lineA.id, qty: 5 }, { purchaseOrderItemId: lineB.id, qty: 5 }] }));
    expect(r1.status).toBe("partially_received");
    expect(r1.payableTotal).toBe("2200.00");
    // Freight 200 split by value 500:1500 → 50 and 150 → landed 110 and 330.
    const [balA] = await db.select().from(inventoryBalances).where(eq(inventoryBalances.productId, a.id));
    const [balB] = await db.select().from(inventoryBalances).where(eq(inventoryBalances.productId, b.id));
    expect(balA.avgCost).toBe("110.0000");
    expect(balB.avgCost).toBe("330.0000");
    let [poRow] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, po.id));
    expect(poRow.status).toBe("partially_received");

    expect(await errorOf(withTenant(t.owner, (tx) => receiveGoods(tx, t.owner, { purchaseOrderId: po.id, items: [{ purchaseOrderItemId: lineA.id, qty: 6 }] })))).toMatch(/Only 5 more/);
    await withTenant(t.owner, (tx) => receiveGoods(tx, t.owner, { purchaseOrderId: po.id, items: [{ purchaseOrderItemId: lineA.id, qty: 5 }, { purchaseOrderItemId: lineB.id, qty: 5 }] }));
    [poRow] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, po.id));
    expect(poRow.status).toBe("received");

    expect(await withTenant(t.owner, (tx) => supplierBalance(tx, t.tenantId, s.id))).toBe("4200.00");
    await withTenant(t.owner, (tx) => recordSupplierPayment(tx, t.owner, { partyId: s.id, methodId: t.bankMethodId, amount: "1200" }));
    await withTenant(t.owner, (tx) => createPurchaseReturn(tx, t.owner, { supplierId: s.id, warehouseId: t.warehouseId, reason: "Damaged in transit", items: [{ productId: a.id, qty: 1, unitCost: "100" }] }));
    expect(await withTenant(t.owner, (tx) => supplierBalance(tx, t.tenantId, s.id))).toBe("2900.00");
  });
});
