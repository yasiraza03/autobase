import { redirect } from "next/navigation";
import { can, requireTenant } from "@/server/context";
import { SETTINGS_ITEMS } from "./items";

export default async function SettingsIndex() {
  const ctx = await requireTenant();
  redirect(SETTINGS_ITEMS.find((i) => !i.permission || can(ctx, i.permission))!.href);
}
