"use client";

import { useEffect } from "react";

/**
 * A shared profile link (or its QR) opened in a browser shows the profile
 * itself, like Instagram (owner, 2026-12-03), not only the install page. The
 * install page stays in the server render: link previews and browsers
 * without JavaScript still get it, and `?install=1` keeps it on screen (the
 * profile's "open in the app" link).
 */
export default function ProfileLinkWebRedirect({ href }: { href: string }) {
  useEffect(() => {
    window.location.replace(href);
  }, [href]);
  return null;
}
