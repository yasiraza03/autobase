"use server";

import type { ActionState } from "@/server/action";
import { lines, str, tenantAction } from "@/server/tenant-action";
import { createReturn, voidSale } from "@/server/modules/sales/service";
import { ValidationError } from "@/lib/errors";
import { msg } from "@/i18n/msg";

export async function voidSaleAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("id"));
  return tenantAction("sales.void", async (tx, ctx) => {
    const reason = str(form, "reason");
    if (!reason || reason.length < 3) throw new ValidationError(msg("Please write why you are cancelling this bill."), { reason: [msg("Please write why you are cancelling this bill.")] });
    if (form.get("confirm") !== "VOID") throw new ValidationError(msg("Please type VOID to confirm."), { confirm: [msg("Please type VOID to confirm.")] });
    await voidSale(tx, ctx, id, reason);
    return { redirect: `/sales/${id}?voided=1` };
  });
}

export async function createReturnAction(_: ActionState, form: FormData): Promise<ActionState> {
  const saleId = String(form.get("saleId"));
  return tenantAction("sales.return", async (tx, ctx) => {
    const r = await createReturn(tx, ctx, {
      saleId,
      reason: form.get("reason"),
      refundMode: form.get("refundMode"),
      refundMethodId: str(form, "refundMethodId") ?? null,
      items: lines(form).map((l) => ({ saleItemId: l.saleItemId, qty: l.qty || 0, restock: l.restock === "on" })),
    });
    return { redirect: `/sales/${saleId}?returned=${encodeURIComponent(r.number)}` };
  });
}
