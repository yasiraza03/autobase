import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody } from "@/components/ui/card";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { PageHeader } from "@/components/ui/misc";
import { requireTenant } from "@/server/context";
import { listPartCategories } from "@/server/modules/catalog/service";
import { createPartAction } from "../actions";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("New part") };
}

export default async function NewPartPage() {
  const ctx = await requireTenant("catalog.manage");
  const t = await getT();
  const categories = await pageData(ctx, (tx) => listPartCategories(tx));
  return (
    <div className="max-w-3xl">
      <PageHeader crumbs={[{ href: "/parts?view=catalog", label: t("Parts catalog") }, { label: t("New part") }]} title={t("New canonical part")} description={t("One canonical part groups every brand's product for the same job (e.g. “Clutch friction plate”). Search the catalog first to avoid duplicates.")} />
      <Card>
        <CardBody>
          <ActionForm action={createPartAction} className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Name")} name="name" required className="sm:col-span-2"><Input id="name" name="name" required autoFocus placeholder={t("e.g. Brake pad set (front)")} /></Field>
            <Field label={t("Category")} name="categoryId"><Select id="categoryId" name="categoryId"><option value="">—</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <div className="flex items-end pb-2"><Checkbox name="isSafetyCritical" label={t("Safety-critical (brakes, steering, suspension…)")} /></div>
            <Field label={t("English aliases")} name="aliasesEn" hint={t("Comma-separated.")} className="sm:col-span-2"><Input id="aliasesEn" name="aliasesEn" placeholder={t("brake shoe, pad set")} /></Field>
            <Field label={t("Roman Urdu aliases")} name="aliasesRomanUr"><Input id="aliasesRomanUr" name="aliasesRomanUr" placeholder={t("break pad, brake ki patti")} /></Field>
            <Field label={t("Urdu aliases")} name="aliasesUr"><Input id="aliasesUr" name="aliasesUr" dir="rtl" placeholder="بریک پیڈ" /></Field>
            <Field label={t("Description")} name="description" className="sm:col-span-2"><Textarea id="description" name="description" rows={3} /></Field>
            <div className="sm:col-span-2"><SubmitButton pendingLabel={t("Creating…")}>{t("Create part")}</SubmitButton></div>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
