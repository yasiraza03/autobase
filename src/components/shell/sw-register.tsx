"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Registers the service worker (production only) and clears cached pages on the sign-in screen. */
export function ServiceWorkerRegister() {
  const pathname = usePathname();
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  useEffect(() => {
    if (pathname === "/login" && "serviceWorker" in navigator) navigator.serviceWorker.controller?.postMessage("clear");
  }, [pathname]);
  return null;
}
