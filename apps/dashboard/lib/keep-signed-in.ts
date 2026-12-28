"use client";

import { useEffect } from "react";
import { refreshSession } from "./api";

/**
 * A sign-in lasts AUTH_TOKEN_TTL_SECONDS (seven days by default) from the moment it is issued,
 * and nothing was renewing it. On a phone that is a weekly nuisance; on a shop's till, which is
 * signed in once and then used by whoever is on shift, it is a till that stops selling one
 * morning and nobody on the floor knows the password.
 *
 * So a page that is open renews the session: once when it loads, every few hours while it stays
 * open, and when it comes back to the front after being away. A till in daily use therefore never
 * reaches its expiry, while a device nobody touches for a week still falls out on its own.
 */

/** Hours between renewals. Well under the seven-day life, and far too rare to be a cost. */
const EVERY_MS = 6 * 60 * 60 * 1000;

/** The floor between two renewals, so switching tabs all morning does not mean a call each time. */
const AT_MOST_EVERY_MS = 30 * 60 * 1000;

/**
 * Shared by every caller rather than kept per mount. Two layouts can hold the hook at once, and
 * React mounts an effect twice in development, so a floor local to one mount lets through exactly
 * the burst it exists to prevent.
 */
let lastRenewal = 0;

export function useKeepSignedIn(enabled = true): void {
  useEffect(() => {
    // Off for a support session: it ends when it ends, and the API refuses to extend it.
    if (!enabled) return;
    let stopped = false;

    const renew = () => {
      const now = Date.now();
      if (stopped || now - lastRenewal < AT_MOST_EVERY_MS) return;
      lastRenewal = now;
      // A failure here is not worth showing anyone: the session is still good until it expires,
      // and the next attempt is minutes away. A real 401 sends the page to the sign-in form
      // through the shared `call` helper.
      void refreshSession().catch(() => undefined);
    };

    renew();
    const timer = setInterval(renew, EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") renew();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);
}
