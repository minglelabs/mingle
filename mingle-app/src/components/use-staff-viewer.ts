"use client";

import { useEffect, useState } from "react";

/**
 * Whether the signed-in reader is HashChat staff (the app account is on the
 * staff list, or this web view holds an admin session): the same answer as
 * `isStaffViewer` on the server. Asked once per page load and shared, so a
 * list of comments does not ask once per row. False until the answer is in.
 */
let pending: Promise<boolean> | null = null;
let known: boolean | null = null;

function loadStaffViewer(): Promise<boolean> {
  if (!pending) {
    pending = fetch("/admin/api/app-viewer", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { admin?: boolean; staff?: boolean } | null) => {
        known = Boolean(body?.admin || body?.staff);
        return known;
      })
      .catch(() => {
        // Asked again on the next mount.
        pending = null;
        return false;
      });
  }
  return pending;
}

export function useStaffViewer(enabled: boolean): boolean {
  const [staff, setStaff] = useState(known === true);
  useEffect(() => {
    if (!enabled || known !== null) return;
    let cancelled = false;
    void loadStaffViewer().then((value) => { if (!cancelled && value) setStaff(true); });
    return () => { cancelled = true; };
  }, [enabled]);
  return enabled && (staff || known === true);
}
