import { LinkTabs } from "@/components/ui/misc";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";

export const TRANSFER_STATUS: Record<string, string> = { in_transit: msg("In transit"), received: msg("Received"), cancelled: msg("Cancelled") };
export const COUNT_STATUS: Record<string, string> = { open: msg("Open"), posted: msg("Posted") };

export async function InventoryTabs({ active }: { active: "stock" | "movements" | "transfers" | "counts" }) {
  const t = await getT();
  return (
    <LinkTabs
      active={active}
      tabs={[
        { key: "stock", label: t("Stock levels"), href: "/inventory" },
        { key: "movements", label: t("Movement ledger"), href: "/inventory/movements" },
        { key: "transfers", label: t("Transfers"), href: "/inventory/transfers" },
        { key: "counts", label: t("Stock counts"), href: "/inventory/counts" },
      ]}
    />
  );
}
