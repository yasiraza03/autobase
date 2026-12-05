import "server-only";
import { and, asc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import type { Executor } from "@/db/client";
import * as db from "@/db/schema";
import type { ServiceContext } from "@/server/authz";
import { resourceFor, scopeFor, TABLES } from "./common";

export async function relationOptions(tx: Executor, ctx: ServiceContext, key: string, ids?: string[]): Promise<{ id: string; label: string }[]> {
  const resource = resourceFor(key);
  if (ids && !ids.length) return [];
  const c = getTableColumns(TABLES[key]);
  const scope = and(scopeFor(ctx, resource), ids ? inArray(c.id, ids) : undefined);
  // Options only include visible records; no privileged identity columns are read.
  if (key === "vehicle-variants") {
    return tx.select({ id: db.vehicleVariants.id, label: sql<string>`${db.vehicleManufacturers.name} || ' ' || ${db.vehicleModels.name} || ' · ' || ${db.vehicleGenerations.name} || ' · ' || ${db.vehicleVariants.name}` }).from(db.vehicleVariants).innerJoin(db.vehicleGenerations, eq(db.vehicleGenerations.id, db.vehicleVariants.generationId)).innerJoin(db.vehicleModels, eq(db.vehicleModels.id, db.vehicleGenerations.modelId)).innerJoin(db.vehicleManufacturers, eq(db.vehicleManufacturers.id, db.vehicleModels.manufacturerId)).where(scope).orderBy(asc(db.vehicleManufacturers.name), asc(db.vehicleModels.name), asc(db.vehicleVariants.name)).limit(2000);
  }
  if (key === "vehicle-generations") return tx.select({ id: db.vehicleGenerations.id, label: sql<string>`${db.vehicleModels.name} || ' · ' || ${db.vehicleGenerations.name}` }).from(db.vehicleGenerations).innerJoin(db.vehicleModels, eq(db.vehicleModels.id, db.vehicleGenerations.modelId)).where(scope).orderBy(asc(db.vehicleModels.name), asc(db.vehicleGenerations.name)).limit(2000);
  if (key === "vehicles") return tx.select({ id: db.vehicleModels.id, label: sql<string>`${db.vehicleManufacturers.name} || ' ' || ${db.vehicleModels.name}` }).from(db.vehicleModels).innerJoin(db.vehicleManufacturers, eq(db.vehicleManufacturers.id, db.vehicleModels.manufacturerId)).where(scope).orderBy(asc(db.vehicleManufacturers.name), asc(db.vehicleModels.name)).limit(2000);
  const label = key === "products" ? sql<string>`${c.sku} || ' · ' || ${c.name}` : c[resource.display];
  return tx.select({ id: c.id, label }).from(TABLES[key]).where(scope).orderBy(asc(c[resource.display])).limit(2000) as Promise<{ id: string; label: string }[]>;
}
