"use server";

import type { ActionState } from "@/server/action";
import { can } from "@/server/authz";
import { lines, tenantAction } from "@/server/tenant-action";
import { msg } from "@/i18n/msg";
import { createManaged, operateManaged, removeManaged, resourceFor, updateManaged } from "@/server/modules/manage/service";
import { managementError } from "@/server/manage-api";

export async function saveManagedAction(_: ActionState, form: FormData): Promise<ActionState> {
  const key = String(form.get("resource") ?? "");
  const resource = resourceFor(key);
  return tenantAction(resource.write, async (tx, ctx) => {
    try {
      const id = String(form.get("recordId") ?? "");
      const input: Record<string, unknown> = {};
      for (const field of resource.fields) {
        if ((id && field.createOnly) || (!id && field.editOnly) || (field.permission && !can(ctx, field.permission))) continue;
        input[field.key] = field.type === "checkbox" ? form.get(field.key) === "on" : field.type === "items" ? lines(form) : String(form.get(field.key) ?? "");
      }
      if (key === "counts" && id) {
        input.counted = Object.fromEntries([...form].filter(([name]) => name.startsWith("counted.")).map(([name, value]) => [name.slice(8), String(value).trim() ? Number(value) : null]));
      }
      const record = id ? await updateManaged(tx, ctx, key, id, input) : await createManaged(tx, ctx, key, input);
      return { redirect: `/manage/${key}?id=${encodeURIComponent(record.id)}&saved=1${id ? "&edit=1" : ""}` };
    } catch (error) { throw managementError(error); }
  });
}

export async function removeManagedAction(_: ActionState, form: FormData): Promise<ActionState> {
  const key = String(form.get("resource") ?? "");
  const resource = resourceFor(key);
  return tenantAction(resource.remove ?? resource.write, async (tx, ctx) => {
    try {
      await removeManaged(tx, ctx, key, String(form.get("recordId") ?? ""), String(form.get("reason") ?? ""));
      return { redirect: `/manage/${key}?removed=1&archived=all` };
    } catch (error) { throw managementError(error); }
  });
}

export async function operateManagedAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction(undefined, async (tx, ctx) => {
    try {
      const key = String(form.get("resource") ?? "");
      const id = String(form.get("recordId") ?? "");
      const operation = String(form.get("operation") ?? "");
      await operateManaged(tx, ctx, key, id, operation, { note: String(form.get("note") ?? "") });
      return { message: msg("Changes saved."), redirect: `/manage/${key}?id=${encodeURIComponent(id)}&saved=1` };
    } catch (error) { throw managementError(error); }
  });
}
