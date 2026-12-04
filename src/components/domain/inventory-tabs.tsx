import { LinkTabs } from "@/components/ui/misc";

export function InventoryTabs({ active }: { active: "stock" | "movements" | "transfers" | "counts" }) {
  return (
    <LinkTabs
      active={active}
      tabs={[
        { key: "stock", label: "Stock levels", href: "/inventory" },
        { key: "movements", label: "Movement ledger", href: "/inventory/movements" },
        { key: "transfers", label: "Transfers", href: "/inventory/transfers" },
        { key: "counts", label: "Stock counts", href: "/inventory/counts" },
      ]}
    />
  );
}
