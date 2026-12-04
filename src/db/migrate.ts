import path from "node:path";
import { createDb, isPostgresUrl, type Db } from "./client";

export const MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");

export async function runMigrations(db: Db, url = process.env.DATABASE_URL) {
  if (isPostgresUrl(url)) {
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    // Driver-specific DB types share the PgDatabase API; the migrator only needs that.
    await migrate(db as Parameters<typeof migrate>[0], { migrationsFolder: MIGRATIONS_FOLDER });
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db as Parameters<typeof migrate>[0], { migrationsFolder: MIGRATIONS_FOLDER });
  }
}

// CLI entry: `pnpm db:migrate`
if (process.argv[1] && /migrate\.(ts|js)$/.test(process.argv[1])) {
  (async () => {
    const { db, close } = await createDb();
    await runMigrations(db);
    console.log("✓ Migrations applied");
    await close();
  })().catch((err) => {
    console.error("Migration failed:", err);
    process.exit(1);
  });
}
