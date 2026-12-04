import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody } from "@/components/ui/card";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { PageHeader } from "@/components/ui/misc";
import { requireTenant } from "@/server/context";
import { listPartCategories } from "@/server/modules/catalog/service";
import { createPartAction } from "../actions";

export const metadata: Metadata = { title: "New part" };

export default async function NewPartPage() {
  const ctx = await requireTenant("catalog.manage");
  const categories = await pageData(ctx, (tx) => listPartCategories(tx));
  return (
    <div className="max-w-3xl">
      <PageHeader crumbs={[{ href: "/parts?view=catalog", label: "Parts catalog" }, { label: "New part" }]} title="New canonical part" description="One canonical part groups every brand's product for the same job (e.g. “Clutch friction plate”). Search the catalog first to avoid duplicates." />
      <Card>
        <CardBody>
          <ActionForm action={createPartAction} className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" name="name" required className="sm:col-span-2"><Input id="name" name="name" required autoFocus placeholder="e.g. Brake pad set (front)" /></Field>
            <Field label="Category" name="categoryId"><Select id="categoryId" name="categoryId"><option value="">—</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <div className="flex items-end pb-2"><Checkbox name="isSafetyCritical" label="Safety-critical (brakes, steering, suspension…)" /></div>
            <Field label="English aliases" name="aliasesEn" hint="Comma-separated." className="sm:col-span-2"><Input id="aliasesEn" name="aliasesEn" placeholder="brake shoe, pad set" /></Field>
            <Field label="Roman Urdu aliases" name="aliasesRomanUr"><Input id="aliasesRomanUr" name="aliasesRomanUr" placeholder="break pad, brake ki patti" /></Field>
            <Field label="Urdu aliases" name="aliasesUr"><Input id="aliasesUr" name="aliasesUr" dir="rtl" placeholder="بریک پیڈ" /></Field>
            <Field label="Description" name="description" className="sm:col-span-2"><Textarea id="description" name="description" rows={3} /></Field>
            <div className="sm:col-span-2"><SubmitButton pendingLabel="Creating…">Create part</SubmitButton></div>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
