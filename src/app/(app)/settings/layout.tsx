import { PageHeader } from "@/components/ui/misc";
import { SettingsNav } from "@/components/shell/settings-nav";
import { getT } from "@/i18n/server";
import { can, requireTenant } from "@/server/context";
import { SETTINGS_ITEMS } from "./items";

export default async function SettingsLayout({ children }: LayoutProps<"/settings">) {
  const ctx = await requireTenant();
  const t = await getT();
  const items = SETTINGS_ITEMS.filter((i) => !i.permission || can(ctx, i.permission));
  return (
    <div>
      <PageHeader title={t("Settings")} />
      <div className="grid gap-6 lg:grid-cols-[13rem_1fr]">
        <SettingsNav items={items.map(({ href, label, group }) => ({ href, label: t(label), group: t(group) }))} />
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
