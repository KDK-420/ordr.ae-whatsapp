"use client";

import { useEffect } from "react";

/**
 * For pages with one light look (a shop's sign-in pages and staff apps). The dashboard's pre-paint
 * script may have switched the page to the dashboard's dark theme, which turns white text and white
 * fields dark; this takes it off while the page is shown. Pages loaded from the server also run
 * LIGHT_ONLY_SCRIPT (lib/boot.ts) so there is no dark flash before this runs.
 */
export function useLightOnly() {
  useEffect(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains("dark");
    root.classList.remove("dark");
    return () => {
      if (wasDark) root.classList.add("dark");
    };
  }, []);
}
