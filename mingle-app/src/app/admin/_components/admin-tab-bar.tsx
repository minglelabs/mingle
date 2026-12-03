"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, ChartLine, Clock3, Ellipsis, Flag, ImagePlus, Inbox, ListChecks, MessageCircleHeart, Rows3, UsersRound, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ADMIN_TABS,
  formatAdminTabBadge,
  normalizeAdminTabBadge,
  resolveActiveAdminTab,
  type AdminTabBadges,
  type AdminTabDefinition,
  type AdminTabKey,
} from "./admin-tabs";

const TAB_ICONS: Record<AdminTabKey, LucideIcon> = {
  inbox: Inbox,
  activity: Bell,
  review: ListChecks,
  feed: Rows3,
  operators: UsersRound,
  waitlist: Clock3,
  references: ImagePlus,
  reports: Flag,
  feedback: MessageCircleHeart,
  dashboard: ChartLine,
  more: Ellipsis,
};

async function fetchUnreadTotal(url: string, signal: AbortSignal): Promise<number | null | "unauthorized"> {
  const response = await fetch(url, { cache: "no-store", signal });
  if (response.status === 401) return "unauthorized";
  if (!response.ok) return null;
  const summary: { unreadTotal?: unknown } = await response.json();
  return normalizeAdminTabBadge(summary.unreadTotal);
}

/**
 * Admin navigation: 인박스 · 알림 · 검토 · 피드 · 계정 · 더보기, each with an optional
 * count badge. A bottom tab bar on a phone; a left rail from `lg` up.
 */
export function AdminTabBar({ badges }: { badges?: AdminTabBadges }) {
  const pathname = usePathname() ?? "/admin";
  const active = resolveActiveAdminTab(pathname);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [activityUnreadTotal, setActivityUnreadTotal] = useState(0);

  useEffect(() => {
    let disposed = false;
    let inFlight = false;
    const controller = new AbortController();
    async function refreshUnread() {
      if (disposed || inFlight || document.visibilityState === "hidden") return;
      inFlight = true;
      try {
        const [inbox, activity] = await Promise.all([
          fetchUnreadTotal("/admin/inbox/api/summary", controller.signal),
          fetchUnreadTotal("/admin/activity/api/summary", controller.signal),
        ]);
        if (disposed) return;
        // Null keeps the last count during a temporary failure.
        if (inbox !== null) setUnreadTotal(inbox === "unauthorized" ? 0 : inbox);
        if (activity !== null) setActivityUnreadTotal(activity === "unauthorized" ? 0 : activity);
      } catch {
        // Keep the last count during a temporary network failure.
      } finally {
        inFlight = false;
      }
    }
    void refreshUnread();
    const onRefresh = () => { void refreshUnread(); };
    const timer = window.setInterval(onRefresh, 20_000);
    window.addEventListener("focus", onRefresh);
    window.addEventListener("mingle:admin-inbox-updated", onRefresh);
    document.addEventListener("visibilitychange", onRefresh);
    return () => {
      disposed = true;
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", onRefresh);
      window.removeEventListener("mingle:admin-inbox-updated", onRefresh);
      document.removeEventListener("visibilitychange", onRefresh);
    };
  }, [pathname]);

  return (
    <nav
      aria-label="관리자 메뉴"
      className="shrink-0 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur lg:order-first lg:w-52 lg:overflow-y-auto lg:border-r lg:border-t-0 lg:bg-white lg:pr-0"
    >
      {/* Eleven tabs: on a phone the row scrolls sideways (the current one is scrolled into view). */}
      <ul className="mx-auto flex w-full max-w-2xl overflow-x-auto overscroll-x-contain [scrollbar-width:none] lg:mx-0 lg:max-w-none lg:flex-col lg:gap-1 lg:overflow-visible lg:p-3 [&::-webkit-scrollbar]:hidden">
        {/* First tab, always in reach: back to the HashChat app (staff, 2026-12-03). */}
        <li className="min-w-[4.25rem] flex-1 lg:min-w-0 lg:flex-none">
          <a
            href="/"
            data-qa="admin-tab-hashchat"
            className={cn(
              "flex min-h-14 flex-col items-center justify-center gap-0.5 whitespace-nowrap px-0.5 text-[11px] font-semibold tracking-tight text-slate-500 transition hover:text-slate-800 sm:text-xs",
              "lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-lg lg:px-3 lg:text-sm lg:hover:bg-slate-50",
              "focus-visible:bg-slate-50 focus-visible:outline-none",
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/hashchat-tab-icon.png" alt="" width={24} height={24} className="h-6 w-6 rounded-[7px]" aria-hidden="true" />
            <span>해시챗</span>
          </a>
        </li>
        {ADMIN_TABS.map((tab) => (
          <li key={tab.key} className="min-w-[4.25rem] flex-1 lg:min-w-0 lg:flex-none">
            <AdminTabLink tab={tab} active={tab.key === active} badge={badges?.[tab.key] ?? (tab.key === "inbox" ? unreadTotal : tab.key === "activity" ? activityUnreadTotal : undefined)} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

function AdminTabLink({ tab, active, badge }: { tab: AdminTabDefinition; active: boolean; badge?: number }) {
  const Icon = TAB_ICONS[tab.key];
  const count = normalizeAdminTabBadge(badge);
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);
  return (
    <Link
      ref={ref}
      aria-current={active ? "page" : undefined}
      aria-label={count > 0 ? `${tab.label}, 새 항목 ${count}개` : undefined}
      className={cn(
        "flex min-h-14 flex-col items-center justify-center gap-0.5 whitespace-nowrap px-0.5 text-[11px] font-semibold tracking-tight transition sm:text-xs",
        "lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-lg lg:px-3 lg:text-sm",
        "focus-visible:bg-slate-50 focus-visible:outline-none",
        active ? "text-sky-700 lg:bg-sky-50" : "text-slate-500 hover:text-slate-800 lg:hover:bg-slate-50",
      )}
      href={tab.href}
    >
      <span className="relative">
        <Icon className="h-6 w-6" strokeWidth={active ? 2.4 : 1.9} aria-hidden="true" />
        {count > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -right-2.5 -top-1.5 min-w-[1.125rem] rounded-full bg-rose-500 px-1 text-center text-[11px] font-bold leading-[1.125rem] text-white ring-2 ring-white"
          >
            {formatAdminTabBadge(count)}
          </span>
        ) : null}
      </span>
      <span>{tab.label}</span>
    </Link>
  );
}
