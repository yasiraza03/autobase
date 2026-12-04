import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { PartyForm } from "@/components/parties/party-form";
import { requireTenant } from "@/server/context";
import { getSupplier } from "@/server/modules/parties/service";
import { saveSupplierAction } from "../../../customers/actions";

export const metadata: Metadata = { title: "Edit supplier" };

export default async function EditSupplierPage({ params }: PageProps<"/suppliers/[id]/edit">) {
  const ctx = await requireTenant("suppliers.manage");
  const { id } = await params;
  const s = await pageData(ctx, (tx) => getSupplier(tx, ctx, id));
  return (
    <div className="max-w-3xl">
      <PageHeader crumbs={[{ href: "/suppliers", label: "Suppliers" }, { href: `/suppliers/${s.id}`, label: s.name }, { label: "Edit" }]} title="Edit supplier" />
      <Card><CardBody><PartyForm kind="supplier" action={saveSupplierAction} values={s} /></CardBody></Card>
    </div>
  );
}
