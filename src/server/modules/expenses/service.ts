import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Executor, Tx } from "@/db/client";
import { expenses, paymentMethods } from "@/db/schema";
import { ValidationError, zodFieldErrors } from "@/lib/errors";
import { msg } from "@/i18n/msg";
import { audit } from "@/server/audit";
import { assertCan, type ServiceContext } from "@/server/authz";

export const EXPENSE_CATEGORIES = [msg("Rent"), msg("Salaries"), msg("Utilities"), msg("Transport"), msg("Shop supplies"), msg("Repairs"), msg("Marketing"), msg("Fees & taxes"), msg("Other")] as const;

export const expenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z
    .string()
    .trim()
    .transform((v) => v.replace(/,/g, ""))
    .refine((v) => /^\d{1,12}(\.\d{1,2})?$/.test(v) && Number(v) > 0, msg("Please enter an amount more than 0.")),
  methodId: z.union([z.literal("").transform(() => null), z.string().uuid()]).optional().nullable(),
  spentOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg("Please pick a date.")),
  notes: z.string().trim().max(300).optional(),
});

export async function recordExpense(tx: Tx, ctx: ServiceContext, input: unknown) {
  assertCan(ctx, "expenses.manage");
  const r = expenseSchema.safeParse(input);
  if (!r.success) throw new ValidationError(undefined, zodFieldErrors(r.error.issues));
  const d = r.data;
  if (d.methodId) {
    const [m] = await tx.select({ id: paymentMethods.id }).from(paymentMethods).where(and(eq(paymentMethods.tenantId, ctx.tenantId), eq(paymentMethods.id, d.methodId)));
    if (!m) throw new ValidationError(undefined, { methodId: [msg("That way to pay isn't available. Please pick another.")] });
  }
  const [e] = await tx.insert(expenses).values({ tenantId: ctx.tenantId, category: d.category, amount: d.amount, methodId: d.methodId ?? null, spentOn: d.spentOn, notes: d.notes, createdBy: ctx.userId }).returning();
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: "expense.recorded", entityType: "expense", entityId: e.id, summary: `${d.category} ${d.amount}` });
  return e;
}

export async function listExpenses(tx: Executor, ctx: ServiceContext) {
  return tx
    .select({ id: expenses.id, category: expenses.category, amount: expenses.amount, spentOn: expenses.spentOn, notes: expenses.notes, methodName: paymentMethods.name })
    .from(expenses)
    .leftJoin(paymentMethods, eq(paymentMethods.id, expenses.methodId))
    .where(eq(expenses.tenantId, ctx.tenantId))
    .orderBy(desc(expenses.spentOn), desc(expenses.createdAt))
    .limit(200);
}
