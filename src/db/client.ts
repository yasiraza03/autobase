/**
 * Database client.
 *
 * - DATABASE_URL=postgres://...  → node `postgres` driver (production, any hosted Postgres).
 * - otherwise                    → embedded PGlite (real Postgres compiled to WASM),
 *                                  stored in PGLITE_DIR (default ./.data/pglite),
 *                                  or in memory when PGLITE_DIR=memory://.
 *
 * Both drivers expose the same Drizzle PgDatabase API.
 */
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Schema = typeof schema;
export type Db = PgDatabase<PgQueryResultHKT, Schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Executor = Db | Tx;

type Holder = { db?: Db; close?: () => Promise<void>; init?: Promise<Db> };
const globalHolder = globalThis as unknown as { __autobaseDb?: Holder };
const holder: Holder = (globalHolder.__autobaseDb ??= {});

export function isPostgresUrl(url: string | undefined): url is string {
  return !!url && /^postgres(ql)?:\/\//.test(url);
}

export async function createDb(options: { url?: string; pgliteDir?: string } = {}): Promise<{ db: Db; close: () => Promise<void> }> {
  const url = options.url ?? process.env.DATABASE_URL;
  if (isPostgresUrl(url)) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const client = postgres(url, {
      max: Number(process.env.DATABASE_POOL_MAX ?? 10),
      prepare: process.env.DATABASE_PREPARE !== "false",
    });
    const db: Db = drizzle(client, { schema });
    return { db, close: () => client.end() };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm");
  const { drizzle } = await import("drizzle-orm/pglite");
  const dir = options.pgliteDir ?? process.env.PGLITE_DIR ?? "./.data/pglite";
  if (dir !== "memory://") {
    const { mkdirSync } = await import("node:fs");
    const { dirname, resolve } = await import("node:path");
    mkdirSync(dirname(resolve(dir)), { recursive: true });
  }
  const client = dir === "memory://" ? new PGlite({ extensions: { pg_trgm } }) : new PGlite(dir, { extensions: { pg_trgm } });
  await client.waitReady;
  const db: Db = drizzle(client, { schema });
  return { db, close: () => client.close() };
}

/** Lazily-initialized process-wide database (survives dev hot reloads). */
export async function getDb(): Promise<Db> {
  if (holder.db) return holder.db;
  holder.init ??= createDb().then(({ db, close }) => {
    holder.db = db;
    holder.close = close;
    closeOnExit();
    return db;
  });
  return holder.init;
}

/**
 * The embedded database writes to disk from this process; stopping without
 * closing it can leave the data directory unreadable. Close it on Ctrl+C /
 * SIGTERM before exiting.
 */
function closeOnExit() {
  const g = globalThis as { __autobaseCloseHook?: boolean };
  if (g.__autobaseCloseHook || isPostgresUrl(process.env.DATABASE_URL)) return;
  g.__autobaseCloseHook = true;
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      const done = () => process.exit(signal === "SIGINT" ? 130 : 143);
      (holder.close?.() ?? Promise.resolve()).then(done, done);
      setTimeout(done, 3000).unref();
    });
  }
}

/** Test hook: install a specific database instance as the process-wide db. */
export function setDbForTesting(db: Db | undefined) {
  holder.db = db;
  holder.init = db ? Promise.resolve(db) : undefined;
}

/** Normalize raw `execute()` results across drivers. */
export function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  const r = result as { rows?: T[] };
  return r.rows ?? [];
}
