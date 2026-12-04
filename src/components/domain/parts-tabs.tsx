import { LinkTabs } from "@/components/ui/misc";

export function PartsTabs({ active }: { active: "search" | "catalog" | "vehicles" | "fitment" }) {
  return (
    <LinkTabs
      active={active}
      tabs={[
        { key: "search", label: "Find a part", href: "/parts" },
        { key: "catalog", label: "Parts catalog", href: "/parts?view=catalog" },
        { key: "vehicles", label: "Vehicles", href: "/parts/vehicles" },
        { key: "fitment", label: "Fitment review", href: "/parts/fitment" },
      ]}
    />
  );
}
