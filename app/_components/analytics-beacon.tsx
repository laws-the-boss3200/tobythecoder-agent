"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { ANALYTICS_PATHS } from "@/lib/site";

const TRACKED = new Set<string>(ANALYTICS_PATHS);

/**
 * Sends one first-party page-view ping per public page load. No cookie, id or
 * fingerprint is included; failures are ignored so analytics never breaks a page.
 */
export function AnalyticsBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
    if (!TRACKED.has(path)) return;
    const controller = new AbortController();
    void fetch("/api/analytics", {
      body: JSON.stringify({ path }),
      headers: { "content-type": "application/json" },
      keepalive: true,
      method: "POST",
      signal: controller.signal,
    }).catch(() => undefined);
    return () => controller.abort();
  }, [pathname]);

  return null;
}
