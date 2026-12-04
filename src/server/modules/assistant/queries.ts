import "server-only";
import type { Executor } from "@/db/client";
import type { ServiceContext } from "@/server/authz";
import { receivablesAgeing } from "../finance/ledger";

export { deadStock, replenishment, salesKpis } from "../reports/service";

export async function receivablesAgeingSafe(tx: Executor, ctx: ServiceContext) {
  return receivablesAgeing(tx, ctx.tenantId);
}
