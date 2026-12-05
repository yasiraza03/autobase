"use server";

import { getT } from "@/i18n/server";
import type { ActionState } from "@/server/action";
import { tenantAction, tenantVoid } from "@/server/tenant-action";
import { ask, decideAction, getOrCreateSession } from "@/server/modules/assistant/service";

export async function askAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("assistant.use", async (tx, ctx) => {
    await ask(tx, ctx, String(form.get("question") ?? ""), await getT());
    return {};
  });
}

export async function newConversationAction() {
  await tenantVoid("assistant.use", async (tx, ctx) => {
    await getOrCreateSession(tx, ctx, true);
    return {};
  });
}

export async function decideAssistantAction(form: FormData) {
  await tenantVoid("assistant.use", async (tx, ctx) => {
    const r = await decideAction(tx, ctx, String(form.get("actionId")), form.get("decision") === "confirm" ? "confirm" : "reject", await getT());
    return r.created.length === 1 ? { redirect: `/purchases/${r.created[0].id}` } : r.created.length ? { redirect: "/purchases?status=draft" } : {};
  });
}

export async function askSuggestionAction(form: FormData) {
  await tenantVoid("assistant.use", async (tx, ctx) => {
    await ask(tx, ctx, String(form.get("question") ?? ""), await getT());
    return {};
  });
}
