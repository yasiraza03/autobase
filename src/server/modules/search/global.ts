import "server-only";
import { sql } from "drizzle-orm";
import { rowsOf, type Executor } from "@/db/client";
import { can, type ServiceContext } from "@/server/authz";
import { msg } from "@/i18n/msg";
import type { T } from "@/i18n/translate-core";
import { searchIdentifiers, searchParts, searchProducts, searchVehicles } from "../catalog/search";

export type GlobalResult = { group: string; label: string; meta?: string; href: string };

/** Categorized global search. Each group is only queried if the user can see it. */
export async function globalSearch(tx: Executor, ctx: ServiceContext, q: string, t: T = (x) => x): Promise<GlobalResult[]> {
  const term = q.trim();
  if (term.length < 2) return [];
  const out: GlobalResult[] = [];
  const tasks: (() => Promise<void>)[] = [];
  if (can(ctx, "products.view")) {
    tasks.push(
      () =>
        searchProducts(tx, ctx, term, 6).then((rows) => {
        for (const p of rows) out.push({ group: msg("Products"), label: `${p.sku} — ${p.name}`, meta: t("{n} on hand", { n: p.on_hand }), href: `/products/${p.id}` });
      }),
    );
  }
  if (can(ctx, "catalog.view")) {
    tasks.push(
      () =>
        searchIdentifiers(tx, term, 5).then((rows) => {
        for (const i of rows) out.push({ group: msg("Part numbers"), label: i.number, meta: `${i.kind.toUpperCase()} · ${i.part_name}${i.brand ? ` · ${i.brand}` : ""}`, href: `/parts/${i.part_id}` });
      }),
      () =>
        searchParts(tx, term, 5).then((rows) => {
        for (const p of rows) out.push({ group: msg("Parts"), label: p.name, meta: p.category ?? undefined, href: `/parts/${p.id}` });
      }),
      () =>
        searchVehicles(tx, term, 5).then((rows) => {
        for (const v of rows) out.push({ group: msg("Vehicles"), label: `${v.manufacturer} ${v.model}`, meta: v.category, href: `/parts?model=${v.model_id}` });
      }),
    );
  }
  if (can(ctx, "customers.view")) {
    tasks.push(
      () =>
        tx
        .execute(sql`select id, name, phone from customers where tenant_id = ${ctx.tenantId} and (name ilike ${"%" + term + "%"} or phone ilike ${"%" + term + "%"}) order by name limit 5`)
        .then((r) => {
          for (const c of rowsOf<{ id: string; name: string; phone: string | null }>(r)) out.push({ group: msg("Customers"), label: c.name, meta: c.phone ?? undefined, href: `/customers/${c.id}` });
        }),
    );
  }
  if (can(ctx, "suppliers.view")) {
    tasks.push(
      () =>
        tx
        .execute(sql`select id, name, city from suppliers where tenant_id = ${ctx.tenantId} and (name ilike ${"%" + term + "%"} or phone ilike ${"%" + term + "%"}) order by name limit 5`)
        .then((r) => {
          for (const s of rowsOf<{ id: string; name: string; city: string | null }>(r)) out.push({ group: msg("Suppliers"), label: s.name, meta: s.city ?? undefined, href: `/suppliers/${s.id}` });
        }),
    );
  }
  if (can(ctx, "sales.view")) {
    tasks.push(
      () =>
        tx
        .execute(sql`select id, number, total from sales where tenant_id = ${ctx.tenantId} and number ilike ${"%" + term + "%"} order by created_at desc limit 5`)
        .then((r) => {
          for (const s of rowsOf<{ id: string; number: string; total: string }>(r)) out.push({ group: msg("Sales"), label: s.number, meta: s.total, href: `/sales/${s.id}` });
        }),
    );
  }
  // Run sequentially: queries share one transaction connection.
  for (const t of tasks) await t();
  const order = ["Products", "Part numbers", "Parts", "Vehicles", "Customers", "Suppliers", "Sales"];
  return out.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}
