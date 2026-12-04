import type { Metadata } from "next";
import Link from "next/link";
import { Wallet } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { EmptyState, Money, PageHeader } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDate, localDateString } from "@/lib/dates";
import { can, requireTenant } from "@/server/context";
import { EXPENSE_CATEGORIES, listExpenses } from "@/server/modules/expenses/service";
import { listPaymentMethods } from "@/server/modules/tenants/service";
import { recordExpenseAction } from "./actions";

export const metadata: Metadata = { title: "Expenses" };

export default async function ExpensesPage() {
  const ctx = await requireTenant("expenses.manage");
  const tz = ctx.settings.timezone;
  const data = await pageData(ctx, async (tx) => ({ rows: await listExpenses(tx, ctx), methods: await listPaymentMethods(tx, ctx) }));
  return (
    <div>
      <PageHeader
        title="Expenses"
        description="Shop running costs — rent, salaries, bills. Recorded here so reports can show what the business really earns."
        actions={can(ctx, "reports.financial") ? <Link href="/reports?report=expenses" className="text-sm text-accent hover:underline">Expenses report →</Link> : null}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {data.rows.length === 0 ? <EmptyState icon={Wallet} title="No expenses recorded" description="Record your first expense using the form." /> : (
            <Table>
              <THead><tr><Th>Date</Th><Th>Category</Th><Th>Paid with</Th><Th>Notes</Th><Th className="text-right">Amount</Th></tr></THead>
              <TBody>
                {data.rows.map((e) => (
                  <Tr key={e.id}><Td className="whitespace-nowrap text-sm">{formatDate(e.spentOn, tz)}</Td><Td>{e.category}</Td><Td className="text-muted">{e.methodName ?? "—"}</Td><Td className="max-w-xs truncate text-muted">{e.notes ?? ""}</Td><Td className="text-right"><Money value={e.amount} /></Td></Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Record expense" />
          <CardBody>
            <ActionForm action={recordExpenseAction} resetOnSuccess className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Amount" name="amount"><Input id="amount" name="amount" inputMode="decimal" required /></Field>
                <Field label="Date" name="spentOn"><Input id="spentOn" name="spentOn" type="date" required defaultValue={localDateString(new Date(), tz)} /></Field>
              </div>
              <Field label="Category" name="category"><Select id="category" name="category">{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
              <Field label="Paid with" name="methodId"><Select id="methodId" name="methodId"><option value="">—</option>{data.methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
              <Field label="Notes" name="notes"><Input id="notes" name="notes" /></Field>
              <SubmitButton pendingLabel="Saving…">Record expense</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
