import { numeric, timestamp, uuid } from "drizzle-orm/pg-core";

export const id = () => uuid("id").primaryKey().defaultRandom();
export const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
export const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
/** Money: NUMERIC(14,2), surfaced as string in JS. */
export const money = (name: string) => numeric(name, { precision: 14, scale: 2 });
/** Unit cost: NUMERIC(14,4) for weighted average cost precision. */
export const unitCost = (name: string) => numeric(name, { precision: 14, scale: 4 });
export const ts = (name: string) => timestamp(name, { withTimezone: true });
