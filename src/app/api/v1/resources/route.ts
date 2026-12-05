import { requireTenantForAction } from "@/server/context";
import { handle, ok } from "@/server/http";
import { availableResources } from "@/server/modules/manage/service";

export const GET = handle(async () => ok(availableResources(await requireTenantForAction())));
