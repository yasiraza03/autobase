import { defineConfig } from "drizzle-kit";

// Migrations are generated from the schema; no database connection is needed to
// generate. They are applied with `pnpm db:migrate` (src/db/migrate.ts).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
});
