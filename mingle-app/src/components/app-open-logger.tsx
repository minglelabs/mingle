"use client";

import { useSession } from "next-auth/react";
import { useEffect } from "react";
import { reportAppOpen } from "@/lib/app-open-log";

/** Reports the first open of each UTC day for the signed-in account (src/lib/app-open-log.ts). */
export default function AppOpenLogger() {
  const { data: session, status } = useSession();
  const userId = typeof session?.user?.id === "string" ? session.user.id.trim() : "";

  useEffect(() => {
    if (status !== "authenticated" || !userId) return;
    reportAppOpen(userId);
    const handleVisible = () => {
      if (document.visibilityState === "visible") reportAppOpen(userId);
    };
    document.addEventListener("visibilitychange", handleVisible);
    return () => document.removeEventListener("visibilitychange", handleVisible);
  }, [status, userId]);

  return null;
}
