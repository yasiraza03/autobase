import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { getT } from "@/i18n/server";
import { requireTenant } from "@/server/context";
import { listAllWarehouses, listBranches } from "@/server/modules/tenants/service";
import { createBranchAction, createWarehouseAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Branches & warehouses") };
}

export default async function LocationsPage() {
  const ctx = await requireTenant("settings.manage");
  const t = await getT();
  const { branches, warehouses } = await pageData(ctx, async (tx) => ({ branches: await listBranches(tx, ctx), warehouses: await listAllWarehouses(tx, ctx) }));
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title={t("Branches")} description={t("A branch is a shop location. Each has one or more warehouses (shop floor, back store, godown) where stock is kept.")} />
        <ul className="divide-y divide-border">
          {branches.map((b) => (
            <li key={b.id} className="px-5 py-3">
              <div className="font-medium">{b.name}</div>
              {b.address ? <div className="text-xs text-subtle">{b.address}</div> : null}
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {warehouses.filter((w) => w.branchId === b.id).map((w) => <Badge key={w.id} tone={w.isActive ? "neutral" : "warning"}>{w.name}{w.code ? ` · ${w.code}` : ""}</Badge>)}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader title={t("Add a warehouse")} />
          <CardBody>
            <ActionForm action={createWarehouseAction} resetOnSuccess className="grid gap-3">
              <Field label={t("Branch")} name="branchId"><Select id="branchId" name="branchId">{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
              <Field label={t("Name")} name="name"><Input id="name" name="name" required placeholder={t("e.g. Godown")} /></Field>
              <Field label={t("Short code")} name="code"><Input id="code" name="code" maxLength={12} placeholder={"GDN"} /></Field>
              <SubmitButton size="sm">{t("Add warehouse")}</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("Add a branch")} />
          <CardBody>
            <ActionForm action={createBranchAction} resetOnSuccess className="grid gap-3">
              <Field label={t("Branch name")} name="branchName"><Input id="branchName" name="branchName" required placeholder={t("e.g. Plaza Market branch")} /></Field>
              <Field label={t("First warehouse")} name="warehouseName"><Input id="warehouseName" name="warehouseName" required defaultValue={t("Shop floor")} /></Field>
              <Field label={t("Address")} name="address"><Input id="address" name="address" /></Field>
              <SubmitButton size="sm">{t("Add branch")}</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
