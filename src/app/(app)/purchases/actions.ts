"use server";

import type { ActionState } from "@/server/action";
import { getT } from "@/i18n/server";
import { lines, str, tenantAction, tenantVoid } from "@/server/tenant-action";
import { cancelOrder, createPurchaseOrder, createPurchaseReturn, placeOrder, receiveGoods } from "@/server/modules/purchasing/service";

export async function createPOAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("purchases.manage", async (tx, ctx) => {
    const po = await createPurchaseOrder(tx, ctx, {
      supplierId: form.get("supplierId"),
      warehouseId: form.get("warehouseId"),
      expectedAt: str(form, "expectedAt") ?? "",
      notes: str(form, "notes"),
      status: form.get("status") === "draft" ? "draft" : "ordered",
      items: lines(form),
    });
    return { redirect: `/purchases/${po.id}` };
  });
}

export async function placeOrderAction(form: FormData): Promise<void> {
  await tenantVoid("purchases.manage", async (tx, ctx) => {
    await placeOrder(tx, ctx, String(form.get("id")));
  });
}

export async function cancelOrderAction(form: FormData): Promise<void> {
  await tenantVoid("purchases.manage", async (tx, ctx) => {
    await cancelOrder(tx, ctx, String(form.get("id")));
  });
}

export async function receiveAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("purchaseOrderId"));
  return tenantAction("purchases.receive", async (tx, ctx) => {
    const r = await receiveGoods(tx, ctx, {
      purchaseOrderId: id,
      supplierInvoiceNo: str(form, "supplierInvoiceNo"),
      freight: str(form, "freight") ?? "0",
      discount: str(form, "discount") ?? "0",
      notes: str(form, "notes"),
      items: lines(form).map((l) => ({ purchaseOrderItemId: l.purchaseOrderItemId, qty: l.qty || 0, ...(l.unitCost ? { unitCost: l.unitCost } : {}) })),
    });
    const t = await getT();
    return { message: t("Received {number}: payable {amount}. Stock and average cost updated.", { number: r.number, amount: r.payableTotal }) };
  });
}

export async function createPurchaseReturnAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("purchases.manage", async (tx, ctx) => {
    await createPurchaseReturn(tx, ctx, { supplierId: form.get("supplierId"), warehouseId: form.get("warehouseId"), reason: form.get("reason"), items: lines(form) });
    return { redirect: "/purchases?tab=returns&created=1" };
  });
}
