import { IMPORT_ENTITIES, IMPORT_TEMPLATES, type ImportEntity } from "@/server/modules/imports/service";
import { requireTenantForAction } from "@/server/context";
import { errorResponse } from "@/server/http";
import { NotFoundError } from "@/lib/errors";

export async function GET(_req: Request, ctx: RouteContext<"/api/v1/imports/template/[entity]">) {
  try {
    await requireTenantForAction();
    const { entity } = await ctx.params;
    if (!IMPORT_ENTITIES.includes(entity as ImportEntity)) throw new NotFoundError();
    return new Response(IMPORT_TEMPLATES[entity as ImportEntity], {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="autobase-${entity}-template.csv"` },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
