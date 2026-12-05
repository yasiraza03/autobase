import "server-only";
import { z } from "zod";
import type { Tx } from "@/db/client";
import { assertCan, type ServiceContext } from "@/server/authz";
import { ConflictError } from "@/lib/errors";
import { msg } from "@/i18n/msg";
import { parse, rawRecord, resourceFor, safeData } from "./common";
import { getRecord, operateManaged, removeManaged, updateManaged } from "./service";
import { bulkChangePrices } from "../products/service";

const batchSchema = z.object({
  ids: z.array(z.string().min(1).max(80)).min(1).max(100).transform((ids) => [...new Set(ids)].sort()),
  operation: z.enum(["export", "archive", "restore", "delete", "cancel", "reverse", "reject", "disable", "place", "receive", "post", "enable", "update", "price"]),
  reason: z.string().max(500).optional(),
  values: z.record(z.string(), z.unknown()).optional(),
});

/** The caller owns a single transaction: any invalid row rolls back the whole selection. */
export async function batchManaged(tx: Tx, ctx: ServiceContext, key: string, input: unknown) {
  const resource = resourceFor(key);
  const body = parse(batchSchema, input);
  assertCan(ctx, resource.read);
  if (body.operation === "export") {
    assertCan(ctx, "data.export");
    const records = [];
    for (const id of body.ids) records.push(safeData(ctx, await getRecord(tx, ctx, key, id, false)));
    return { records, count: records.length };
  }
  if (resource.readOnly) throw new ConflictError(msg("This history is kept permanently. Open the original record to make a correction."));
  if (body.operation === "price") {
    if (key !== "products") throw new ConflictError(msg("Price changes are available for items only."));
    // Stable row locks keep simultaneous price changes from overwriting one another.
    for (const id of body.ids) await rawRecord(tx, ctx, resource, id, true);
    return bulkChangePrices(tx, ctx, { ...body.values, productIds: body.ids });
  }
  for (const id of body.ids) {
    if (["archive", "delete", "cancel", "reverse", "reject", "disable"].includes(body.operation)) {
      if (body.operation !== (resource.removal ?? "delete")) throw new ConflictError(msg("Choose an action available for these records."));
      await removeManaged(tx, ctx, key, id, body.reason);
    } else if (body.operation === "update") {
      await updateManaged(tx, ctx, key, id, body.values ?? {});
    } else await operateManaged(tx, ctx, key, id, body.operation, body.values ?? {});
  }
  return { count: body.ids.length, operation: body.operation };
}
