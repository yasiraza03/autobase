import type { Metadata } from "next";
import { pageData } from "@/server/page-data";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { PartyForm } from "@/components/parties/party-form";
import { requireTenant } from "@/server/context";
import { getCustomer } from "@/server/modules/parties/service";
import { getT } from "@/i18n/server";
import { saveCustomerAction } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Edit customer") };
}

export default async function EditCustomerPage({ params }: PageProps<"/customers/[id]/edit">) {
  const ctx = await requireTenant("customers.manage");
  const t = await getT();
  const { id } = await params;
  const c = await pageData(ctx, (tx) => getCustomer(tx, ctx, id));
  return (
    <div className="max-w-3xl">
      <PageHeader crumbs={[{ href: "/customers", label: t("Customers") }, { href: `/customers/${c.id}`, label: c.name }, { label: t("Edit") }]} title={t("Edit customer")} description={t("Opening balance can't be changed here — record a payment or adjustment instead.")} />
      <Card><CardBody><PartyForm kind="customer" action={saveCustomerAction} values={c} /></CardBody></Card>
    </div>
  );
}
