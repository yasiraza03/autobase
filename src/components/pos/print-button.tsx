"use client";

import { useEffect } from "react";

export function PrintButton({ auto = false }: { auto?: boolean }) {
  useEffect(() => {
    if (auto) setTimeout(() => window.print(), 300);
  }, [auto]);
  return <button onClick={() => window.print()} className="no-print rounded-lg bg-black px-4 py-2 text-sm font-medium text-white">Print</button>;
}
