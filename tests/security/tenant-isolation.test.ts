import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { rowsOf, type Db } from "@/db/client";
import { withTenant } from "@/db/tenant";
import { customers, products, sales, users } from "@/db/schema";
import { createCustomer } from "@/server/modules/parties/service";
import { createSale } from "@/server/modules/sales/service";
import { getProduct, updateProduct, bulkChangePrices } from "@/server/modules/products/service";
import { adjustStock } from "@/server/modules/inventory/service";
import { inviteMember } from "@/server/modules/tenants/service";
import { roleHas, ROLES } from "@/server/permissions";
import { createTestTenant, errorOf, makeProduct, setupTestDb, type TestTenant } from "../support/db";

let db: Db;
let close: () => Promise<void>;
let a: TestTenant;
let b: TestTenant;

beforeAll(async () => {
  ({ db, close } = await setupTestDb());
  a = await createTestTenant(db, "Alpha Spares");
  b = await createTestTenant(db, "Bravo Motors");
});
afterAll(() => close());

describe("tenant isolation (Journey H)", () => {
  it("RLS hides other tenants' rows even without a WHERE clause", async () => {
    await makeProduct(a.owner, { name: "Alpha only" });
    await withTenant(a.owner, (tx) => createCustomer(tx, a.owner, { name: "Alpha customer" }));
    const seenByB = await withTenant(b.owner, (tx) => tx.select().from(products));
    expect(seenByB.find((p) => p.name === "Alpha only")).toBeUndefined();
    const custByB = await withTenant(b.owner, (tx) => tx.select().from(customers));
    expect(custByB).toHaveLength(0);
  });

  it("RLS rejects inserting rows for another tenant", async () => {
    const msg = await errorOf(withTenant(b.owner, (tx) => tx.insert(customers).values({ tenantId: a.tenantId, name: "Injected" })));
    expect(msg).toMatch(/row-level security/);
  });

  it("cannot update another tenant's rows (silently affects 0 rows)", async () => {
    const p = await makeProduct(a.owner, { name: "Alpha price" });
    await withTenant(b.owner, (tx) => tx.execute(sql`update products set retail_price = 1 where id = ${p.id}`));
    const [row] = await db.select().from(products).where(sql`id = ${p.id}`);
    expect(row.retailPrice).toBe("150.00");
  });

  it("services refuse foreign ids, so foreign keys cannot be abused across tenants", async () => {
    const pA = await makeProduct(a.owner, {}, { warehouseId: a.warehouseId, qty: 5, unitCost: "10" });
    expect(await errorOf(withTenant(b.owner, (tx) => getProduct(tx, b.owner, pA.id)))).toMatch(/not found/i);
    expect(
      await errorOf(
        withTenant(b.owner, (tx) =>
          createSale(tx, b.owner, { idempotencyKey: crypto.randomUUID(), warehouseId: b.warehouseId, items: [{ productId: pA.id, qty: 1 }], payments: [{ methodId: b.cashMethodId, amount: "150" }] }),
        ),
      ),
    ).toMatch(/not found/i);
    // B cannot use A's warehouse either.
    const pB = await makeProduct(b.owner);
    expect(await errorOf(withTenant(b.owner, (tx) => adjustStock(tx, b.owner, { warehouseId: a.warehouseId, productId: pB.id, type: "opening_stock", qty: 1, unitCost: "1" })))).toMatch(/not found/i);
    const salesOfA = await withTenant(b.owner, (tx) => tx.select().from(sales));
    expect(salesOfA).toHaveLength(0);
  });

  it("users of other tenants are invisible in tenant context; password hashes never readable", async () => {
    const visible = await withTenant(b.owner, (tx) => tx.select({ id: users.id, email: users.email }).from(users));
    expect(visible.map((u) => u.id)).toEqual([b.owner.userId]);
    expect(await errorOf(withTenant(b.owner, (tx) => tx.execute(sql`select password_hash from users`)))).toMatch(/permission denied/);
    expect(await errorOf(withTenant(b.owner, (tx) => tx.execute(sql`select * from user_sessions`)))).toMatch(/permission denied/);
  });

  it("every tenant-owned table has row-level security enabled", async () => {
    const rows = rowsOf<{ table_name: string; rls: boolean }>(
      await db.execute(sql`
        select c.table_name, cls.relrowsecurity as rls
        from information_schema.columns c
        join pg_class cls on cls.relname = c.table_name
        join pg_namespace n on n.oid = cls.relnamespace and n.nspname = 'public'
        where c.table_schema = 'public' and c.column_name in ('tenant_id', 'responder_tenant_id') and cls.relkind = 'r'`),
    );
    const missing = rows.filter((r) => !r.rls).map((r) => r.table_name);
    expect(missing).toEqual([]);
    expect(rows.length).toBeGreaterThan(40);
  });
});

describe("authorization", () => {
  it("cashiers can sell but cannot change prices or adjust stock", async () => {
    const cashier = await a.as("cashier");
    const p = await makeProduct(a.owner, { retailPrice: "100" }, { warehouseId: a.warehouseId, qty: 3, unitCost: "50" });
    expect(await errorOf(withTenant(cashier, (tx) => bulkChangePrices(tx, cashier, { productIds: [p.id], field: "retailPrice", mode: "percent", value: "10" })))).toMatch(/permission/);
    expect(await errorOf(withTenant(cashier, (tx) => adjustStock(tx, cashier, { warehouseId: a.warehouseId, productId: p.id, type: "damage", qty: 1, notes: "x broken" })))).toMatch(/permission/);
    const { sale } = await withTenant(cashier, (tx) =>
      createSale(tx, cashier, { idempotencyKey: crypto.randomUUID(), warehouseId: a.warehouseId, items: [{ productId: p.id, qty: 1 }], payments: [{ methodId: a.cashMethodId, amount: "100" }] }),
    );
    expect(sale.total).toBe("100.00");
  });

  it("inventory managers can edit products but not prices", async () => {
    const im = await a.as("inventory_manager");
    const p = await makeProduct(a.owner, { retailPrice: "100" });
    const base = { sku: p.sku, name: "Renamed", costPrice: "100", retailPrice: "100" };
    await withTenant(im, (tx) => updateProduct(tx, im, p.id, base));
    expect(await errorOf(withTenant(im, (tx) => updateProduct(tx, im, p.id, { ...base, retailPrice: "120" })))).toMatch(/permission to change prices/);
  });

  it("only owners can invite admins; managers cannot manage the team", async () => {
    const admin = await a.as("admin");
    const manager = await a.as("manager");
    const extra = { inviterName: "x", tenantName: "Alpha" };
    expect(await errorOf(withTenant(admin, (tx) => inviteMember(tx, { ...admin, ...extra }, { email: "new@example.test", role: "admin" })))).toMatch(/cannot assign/);
    expect(await errorOf(withTenant(manager, (tx) => inviteMember(tx, { ...manager, ...extra }, { email: "new2@example.test", role: "cashier" })))).toMatch(/permission/);
    const inv = await withTenant(admin, (tx) => inviteMember(tx, { ...admin, ...extra }, { email: "cashier@example.test", role: "cashier" }));
    expect(inv.token.length).toBeGreaterThan(30);
  });

  it("role matrix: sensitive permissions are restricted", () => {
    for (const role of ROLES) {
      if (role !== "owner" && role !== "admin") expect(roleHas(role, "team.manage")).toBe(false);
    }
    expect(roleHas("cashier", "products.view_cost")).toBe(false);
    expect(roleHas("accountant", "fitment.review")).toBe(false);
    expect(roleHas("viewer", "sales.create")).toBe(false);
  });
});
