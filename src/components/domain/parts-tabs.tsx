import { LinkTabs } from "@/components/ui/misc";
import { getT } from "@/i18n/server";

export async function PartsTabs({ active }: { active: "search" | "catalog" | "vehicles" | "fitment" }) {
  const t = await getT();
  return (
    <LinkTabs
      active={active}
      tabs={[
        { key: "search", label: t("Find a part"), href: "/parts" },
        { key: "catalog", label: t("Parts catalog"), href: "/parts?view=catalog" },
        { key: "vehicles", label: t("Vehicles"), href: "/parts/vehicles" },
        { key: "fitment", label: t("Fitment review"), href: "/parts/fitment" },
      ]}
    />
  );
}
