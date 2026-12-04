import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { PartyForm } from "@/components/parties/party-form";
import { requireTenant } from "@/server/context";
import { getCustomer } from "@/server/modules/parties/service";
import { saveCustomerAction } from "../../actions";

export const metadata: Metadata = { title: "Edit customer" };

export default async function EditCustomerPage({ params }: PageProps<"/customers/[id]/edit">) {
  const ctx = await requireTenant("customers.manage");
  const { id } = await params;
  const c = await pageData(ctx, (tx) => getCustomer(tx, ctx, id));
  return (
    <div className="max-w-3xl">
      <PageHeader crumbs={[{ href: "/customers", label: "Customers" }, { href: `/customers/${c.id}`, label: c.name }, { label: "Edit" }]} title="Edit customer" description="Opening balance can't be changed here — record a payment or adjustment instead." />
      <Card><CardBody><PartyForm kind="customer" action={saveCustomerAction} values={c} /></CardBody></Card>
    </div>
  );
}
