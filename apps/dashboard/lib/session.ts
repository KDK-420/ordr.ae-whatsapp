"use client";

import { useEffect, useState } from "react";
import { me, type Me } from "./api";

let cached: Promise<Me> | null = null;
/** Who is signed in, asked once per page load and shared by every component that needs it. */
export function session(): Promise<Me> {
  cached ??= me().catch((err) => {
    cached = null;
    throw err;
  });
  return cached;
}

/** True for the business's owners and for platform admins: the people who may see takings, refunds and expenses. */
export function useIsOwner(): boolean {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    let live = true;
    session()
      .then((s) => live && setOwner(s.user.role === "owner" || s.user.platformAdmin))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return owner;
}
