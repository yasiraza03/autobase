"use client";

import { useEffect } from "react";
import { useT } from "@/i18n/client";

export function PrintButton({ auto = false }: { auto?: boolean }) {
  const t = useT();
  useEffect(() => {
    if (auto) setTimeout(() => window.print(), 300);
  }, [auto]);
  return <button onClick={() => window.print()} className="no-print rounded-lg bg-black px-4 py-2 text-sm font-medium text-white">{t("Print bill")}</button>;
}
