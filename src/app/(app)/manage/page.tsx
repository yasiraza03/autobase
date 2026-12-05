import Link from "next/link";
import { ArrowRight, Boxes, Settings2, Store, Wrench } from "lucide-react";
import { PageHeader } from "@/components/ui/misc";
import { MANAGE_RESOURCES } from "@/lib/manage-resources";
import { can, requireTenant } from "@/server/context";
import { getT } from "@/i18n/server";

export async function generateMetadata() { return { title: (await getT())("Manage shop") }; }

export default async function ManagePage() {
  const ctx = await requireTenant();
  const t = await getT();
  const groups = [{ key: "shop", label: t("Everyday records"), icon: Store }, { key: "stock", label: t("Stock & buying"), icon: Boxes }, { key: "catalog", label: t("Parts & vehicles"), icon: Wrench }, { key: "settings", label: t("Shop & staff"), icon: Settings2 }];
  return <div className="space-y-7">
    <PageHeader title={t("Manage shop")} description={t("Find a record, make changes or add something new. Your role decides which controls are available.")} />
    {groups.map((group) => {
      const resources = MANAGE_RESOURCES.filter((r) => r.group === group.key && can(ctx, r.read));
      return resources.length ? <section key={group.key}>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><group.icon className="h-5 w-5 text-muted" />{group.label}</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{resources.map((resource) => <Link key={resource.key} href={`/manage/${resource.key}`} className="flex min-h-24 items-start gap-3 rounded-lg border border-border bg-surface p-4 hover:border-accent">
          <div className="min-w-0 flex-1"><p className="text-base font-semibold">{t(resource.label)}</p><p className="mt-1 text-sm text-muted">{t(resource.description)}</p></div><ArrowRight className="mt-1 h-5 w-5 shrink-0 text-muted rtl:-scale-x-100" />
        </Link>)}</div>
      </section> : null;
    })}
  </div>;
}
