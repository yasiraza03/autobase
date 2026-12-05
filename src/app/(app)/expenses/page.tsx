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
import { getT } from "@/i18n/server";
import { recordExpenseAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Expenses") };
}

export default async function ExpensesPage() {
  const ctx = await requireTenant("expenses.manage");
  const t = await getT();
  const tz = ctx.settings.timezone;
  const data = await pageData(ctx, async (tx) => ({ rows: await listExpenses(tx, ctx), methods: await listPaymentMethods(tx, ctx) }));
  return (
    <div>
      <PageHeader manage="expenses"
        title={t("Expenses")}
        description={t("Rent, salaries, bills and other shop costs. Write them here to see your real profit.")}
        actions={can(ctx, "reports.financial") ? <Link href="/reports?report=expenses" className="text-sm text-accent hover:underline">{t("Expenses report")} <span className="inline-block rtl:-scale-x-100">→</span></Link> : null}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          {data.rows.length === 0 ? <EmptyState icon={Wallet} title={t("No expenses yet")} description={t("Add your first one with the form.")} /> : (
            <Table resource="expenses">
              <THead><Tr><Th>{t("Date")}</Th><Th>{t("What for")}</Th><Th>{t("Paid with")}</Th><Th>{t("Notes")}</Th><Th className="text-end">{t("Amount")}</Th></Tr></THead>
              <TBody>
                {data.rows.map((e) => (
                  <Tr key={e.id} recordId={e.id} href={`/manage/expenses?id=${e.id}`}><Td className="whitespace-nowrap text-sm">{formatDate(e.spentOn, tz)}</Td><Td>{t(e.category)}</Td><Td className="text-muted">{e.methodName ?? "—"}</Td><Td className="max-w-xs truncate text-muted">{e.notes ?? ""}</Td><Td className="text-end"><Money value={e.amount} /></Td></Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title={t("Add expense")} />
          <CardBody>
            <ActionForm action={recordExpenseAction} resetOnSuccess className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("Amount")} name="amount"><Input id="amount" name="amount" inputMode="decimal" required /></Field>
                <Field label={t("Date")} name="spentOn"><Input id="spentOn" name="spentOn" type="date" required defaultValue={localDateString(new Date(), tz)} /></Field>
              </div>
              <Field label={t("What for")} name="category"><Select id="category" name="category">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</Select></Field>
              <Field label={t("Paid with")} name="methodId"><Select id="methodId" name="methodId"><option value="">—</option>{data.methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
              <Field label={t("Notes")} name="notes"><Input id="notes" name="notes" /></Field>
              <SubmitButton pendingLabel={t("Saving…")}>{t("Save expense")}</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
