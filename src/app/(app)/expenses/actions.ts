"use server";

import type { ActionState } from "@/server/action";
import { str, tenantAction } from "@/server/tenant-action";
import { recordExpense } from "@/server/modules/expenses/service";

export async function recordExpenseAction(_: ActionState, form: FormData): Promise<ActionState> {
  return tenantAction("expenses.manage", async (tx, ctx) => {
    await recordExpense(tx, ctx, { category: form.get("category"), amount: form.get("amount"), methodId: str(form, "methodId") ?? "", spentOn: form.get("spentOn"), notes: str(form, "notes") });
    return { message: "Expense recorded." };
  });
}
