"use server";

import type { ActionState } from "@/server/action";
import { tenantAction, tenantVoid } from "@/server/tenant-action";
import { commitImport, IMPORT_ENTITIES, previewImport, type ImportEntity } from "@/server/modules/imports/service";
import { ValidationError } from "@/lib/errors";
import { msg } from "@/i18n/msg";

export async function previewImportAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction(undefined, async (tx, ctx) => {
    const entity = String(form.get("entity")) as ImportEntity;
    if (!IMPORT_ENTITIES.includes(entity)) throw new ValidationError(msg("Choose what you are importing."));
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new ValidationError(msg("Choose a CSV file."), { file: [msg("Choose a CSV file.")] });
    if (file.size > 2 * 1024 * 1024) throw new ValidationError(msg("File is larger than 2 MB. Split it into smaller files."));
    const text = await file.text();
    const policy = form.get("duplicatePolicy") === "update" ? "update" : "skip";
    const job = await previewImport(tx, ctx, entity, text, file.name, policy);
    return { redirect: `/imports/${job.id}` };
  });
}

export async function commitImportAction(form: FormData): Promise<void> {
  const id = String(form.get("id"));
  await tenantVoid(undefined, async (tx, ctx) => {
    await commitImport(tx, ctx, id);
    return { redirect: `/imports/${id}` };
  });
}
