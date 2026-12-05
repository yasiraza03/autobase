import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createDb, setDbForTesting } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { withTenant } from "@/db/tenant";
import { createSession } from "@/server/auth/sessions";
import { createCustomer, createSupplier } from "@/server/modules/parties/service";
import { createManufacturer } from "@/server/modules/catalog/service";
import { createTestTenant, makeProduct } from "../support/db";

async function seed() {
  const runDir = process.env.AUTOBASE_E2E_DIR;
  if (!runDir) throw new Error("Run this fixture through pnpm test:e2e.");
  const { db, close } = await createDb({ url: "", pgliteDir: join(runDir, "db") });
  try {
    setDbForTesting(db);
    await runMigrations(db, "");
    const shop = await createTestTenant(db, "Ahmed Spare Parts");
    await makeProduct(shop.owner, { name: "Brake pads", retailPrice: "1500", minStock: 5 }, { warehouseId: shop.warehouseId, qty: 100, unitCost: "900" });
    await makeProduct(shop.owner, { name: "Engine oil", retailPrice: "800" }, { warehouseId: shop.warehouseId, qty: 20, unitCost: "500" });
    await withTenant(shop.owner, (tx) => createCustomer(tx, shop.owner, { name: "Ahmed Autos", phone: "03001234567", openingBalance: "2000" }));
    const supplier = await withTenant(shop.owner, (tx) => createSupplier(tx, shop.owner, { name: "Karachi Parts" }));
    const maker = await withTenant(shop.owner, (tx) => createManufacturer(tx, shop.owner, { name: "Test Motors" }));
    const viewer = await shop.as("viewer");
    const admin = await shop.as("admin");
    const other = await createTestTenant(db, "Other test shop");
    const foreign = await withTenant(other.owner, (tx) => createCustomer(tx, other.owner, { name: "Other shop private customer" }));
    for (const [filename, user] of [["viewer-state.json", viewer], ["admin-state.json", admin]] as const) {
      const login = await createSession(user.userId, { persistent: false, activeTenantId: shop.tenantId });
      await writeFile(join(runDir, filename), JSON.stringify({ cookies: [
        { name: "ab_session", value: login.token, domain: "127.0.0.1", path: "/", expires: Math.floor(login.expiresAt.getTime() / 1000), httpOnly: true, secure: false, sameSite: "Lax" },
        { name: "ab_locale", value: "en", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" },
      ], origins: [] }));
    }
    await writeFile(join(runDir, "fixture.json"), JSON.stringify({ tenantId: shop.tenantId, foreignTenantId: other.tenantId, foreignCustomerId: foreign.id, supplierId: supplier.id, manufacturerId: maker.id, warehouseId: shop.warehouseId, cashMethodId: shop.cashMethodId }));
    const session = await createSession(shop.owner.userId, { persistent: false, activeTenantId: shop.tenantId });
    await writeFile(join(runDir, "state.json"), JSON.stringify({
      cookies: [
        { name: "ab_session", value: session.token, domain: "127.0.0.1", path: "/", expires: Math.floor(session.expiresAt.getTime() / 1000), httpOnly: true, secure: false, sameSite: "Lax" },
        { name: "ab_locale", value: "en", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" },
      ],
      origins: [],
    }));
  } finally {
    setDbForTesting(undefined);
    await close();
  }
}

seed().catch((error) => { console.error(error); process.exitCode = 1; });
