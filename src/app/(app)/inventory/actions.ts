"use server";

import type { ActionState } from "@/server/action";
import { lines, str, tenantAction, tenantVoid } from "@/server/tenant-action";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";
import { adjustStock, cancelTransfer, createStockCount, createTransfer, postStockCount, receiveTransfer, recordCountedQuantities } from "@/server/modules/inventory/service";

export async function adjustStockAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("inventory.adjust", async (tx, ctx) => {
    const r = await adjustStock(tx, ctx, {
      warehouseId: form.get("warehouseId"),
      productId: form.get("productId"),
      type: form.get("type"),
      direction: str(form, "direction") ?? "in",
      qty: form.get("qty"),
      unitCost: str(form, "unitCost") ?? "",
      notes: str(form, "notes"),
    });
    return { message: (await getT())("Recorded. New balance in this warehouse: {n}.", { n: r.balanceAfter }) };
  });
}

export async function createTransferAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("inventory.transfer", async (tx, ctx) => {
    const t = await createTransfer(tx, ctx, { fromWarehouseId: form.get("fromWarehouseId"), toWarehouseId: form.get("toWarehouseId"), notes: str(form, "notes"), items: lines(form) });
    return { redirect: `/inventory/transfers/${t.id}` };
  });
}

export async function receiveTransferAction(form: FormData): Promise<void> {
  await tenantVoid("inventory.transfer", async (tx, ctx) => {
    await receiveTransfer(tx, ctx, String(form.get("id")));
  });
}

export async function cancelTransferAction(form: FormData): Promise<void> {
  await tenantVoid("inventory.transfer", async (tx, ctx) => {
    await cancelTransfer(tx, ctx, String(form.get("id")));
  });
}

export async function createCountAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("inventory.count", async (tx, ctx) => {
    const c = await createStockCount(tx, ctx, String(form.get("warehouseId")), str(form, "notes"));
    return { redirect: `/inventory/counts/${c.id}` };
  });
}

export async function saveCountAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("inventory.count", async (tx, ctx) => {
    const id = String(form.get("id"));
    const counted: Record<string, number | null> = {};
    for (const [k, v] of form.entries()) {
      if (!k.startsWith("counted.") || typeof v !== "string") continue;
      counted[k.slice(8)] = v.trim() === "" ? null : Number(v);
    }
    await recordCountedQuantities(tx, ctx, id, counted);
    if (form.get("post") === "1") {
      const r = await postStockCount(tx, ctx, id);
      const t = await getT();
      return { message: r.corrections === 1 ? t("Count posted. 1 correction written to the stock ledger.") : t("Count posted. {n} corrections written to the stock ledger.", { n: r.corrections }) };
    }
    return { message: msg("Counts saved. Post the count when you're done to apply corrections.") };
  });
}
