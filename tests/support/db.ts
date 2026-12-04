import { eq } from "drizzle-orm";
import { createDb, setDbForTesting, type Db } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { withTenant } from "@/db/tenant";
import { tenantUsers, tenants, users, warehouses, paymentMethods, vehicleCategories } from "@/db/schema";
import type { ServiceContext } from "@/server/authz";
import type { Role } from "@/server/permissions";
import { createBusiness } from "@/server/modules/tenants/service";
import { createProduct } from "@/server/modules/products/service";
import { applyMovement } from "@/server/modules/inventory/service";

/** Fresh, migrated in-memory Postgres (PGlite) installed as the app database. */
export async function setupTestDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const { db, close } = await createDb({ pgliteDir: "memory://", url: "" });
  await runMigrations(db, "");
  await db.insert(vehicleCategories).values([
    { code: "motorcycle", name: "Motorcycle" },
    { code: "car", name: "Car" },
  ]);
  setDbForTesting(db);
  return {
    db,
    close: async () => {
      setDbForTesting(undefined);
      await close();
    },
  };
}

let counter = 0;

export async function createUser(db: Db, name = "Test User") {
  counter++;
  const [u] = await db
    .insert(users)
    .values({ email: `user${counter}-${Date.now()}@example.test`, fullName: name, passwordHash: "not-used", emailVerifiedAt: new Date() })
    .returning();
  return u;
}

export type TestTenant = {
  tenantId: string;
  owner: ServiceContext;
  warehouseId: string;
  cashMethodId: string;
  bankMethodId: string;
  as: (role: Role) => Promise<ServiceContext>;
};

export async function createTestTenant(db: Db, name = "Test Motors", overrides: Partial<typeof tenants.$inferInsert> = {}): Promise<TestTenant> {
  const owner = await createUser(db, `${name} Owner`);
  const tenant = await createBusiness(owner.id, { name, businessType: "mixed" });
  await db
    .update(tenants)
    .set({ onboardingCompletedAt: new Date(), ...overrides })
    .where(eq(tenants.id, tenant.id));
  const [t] = await db.select().from(tenants).where(eq(tenants.id, tenant.id));
  const [wh] = await db.select().from(warehouses).where(eq(warehouses.tenantId, tenant.id));
  const methods = await db.select().from(paymentMethods).where(eq(paymentMethods.tenantId, tenant.id));
  const ctxFor = (userId: string, role: Role): ServiceContext => ({
    tenantId: tenant.id,
    userId,
    role,
    allowedBranchIds: null,
    tenant: t,
  });
  return {
    tenantId: tenant.id,
    owner: ctxFor(owner.id, "owner"),
    warehouseId: wh.id,
    cashMethodId: methods.find((m) => m.kind === "cash")!.id,
    bankMethodId: methods.find((m) => m.kind === "bank")!.id,
    as: async (role: Role) => {
      const u = await createUser(db, `${name} ${role}`);
      await db.insert(tenantUsers).values({ tenantId: tenant.id, userId: u.id, role });
      return ctxFor(u.id, role);
    },
  };
}

export async function makeProduct(
  ctx: ServiceContext,
  overrides: Record<string, unknown> = {},
  stock?: { warehouseId: string; qty: number; unitCost: string },
) {
  counter++;
  const p = await withTenant(ctx, (tx) =>
    createProduct(tx, ctx, { sku: `SKU-${counter}`, name: `Test part ${counter}`, costPrice: "100", retailPrice: "150", ...overrides }),
  );
  if (stock) {
    await withTenant(ctx, (tx) =>
      applyMovement(tx, ctx, { warehouseId: stock.warehouseId, productId: p.id, qty: stock.qty, type: "opening_stock", unitCost: stock.unitCost }),
    );
  }
  return p;
}

/** Resolve the underlying database/domain error message (Drizzle wraps driver errors in `cause`). */
export async function errorOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const err = e as { message?: string; cause?: { message?: string } };
    return `${err.message ?? ""} ${err.cause?.message ?? ""}`;
  }
  throw new Error("Expected the operation to fail, but it succeeded.");
}
