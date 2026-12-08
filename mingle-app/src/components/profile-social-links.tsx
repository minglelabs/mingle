"use client";

import { useState, type ReactNode } from "react";
import { NATIVE_SHELL_CAPABILITIES_STATE_KEY } from "@/lib/native-device-audio";
import { SOCIAL_PLATFORM_LABELS, SOCIAL_PLATFORMS, socialProfileUrl, type SocialLinks, type SocialPlatform } from "@/lib/social-links";

const ICONS: Record<SocialPlatform, ReactNode> = {
  instagram: (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  ),
  tiktok: (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px]" fill="currentColor">
      <path d="M16.6 3c.3 2.2 1.6 3.7 3.9 3.9v3.1c-1.4.1-2.7-.3-3.9-1.1v6.3c0 3.4-2.5 5.8-5.7 5.8a5.6 5.6 0 0 1-5.6-5.7c0-3.4 2.9-6 6.4-5.6v3.2c-1.6-.4-3.1.7-3.1 2.4 0 1.4 1.1 2.5 2.4 2.5 1.5 0 2.5-1 2.5-2.8V3h3.1Z" />
    </svg>
  ),
  x: (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[16px] w-[16px]" fill="currentColor">
      <path d="M17.8 3h3.1l-6.8 7.8L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8L17.8 3Zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5Z" />
    </svg>
  ),
  threads: (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M16.5 11.2c-.4-2.3-2-3.5-4.3-3.5-2.6 0-4.2 1.9-4.2 4.3 0 2.6 1.7 4.4 4.3 4.4 2.2 0 3.6-1.2 3.6-2.9 0-1.6-1.3-2.6-3.3-2.6-1.6 0-2.7.8-2.7 2 0 1 .8 1.6 2 1.6 2.4 0 3.2-2.4 2.9-5" />
      <path d="M19.5 7.5C18.2 4.8 15.6 3 12.2 3 6.9 3 4 6.8 4 12s2.9 9 8.2 9c3.4 0 5.7-1.4 7-4" />
    </svg>
  ),
};

type ShellWindow = Window & { ReactNativeWebView?: unknown; [NATIVE_SHELL_CAPABILITIES_STATE_KEY]?: unknown };

/**
 * How a tap on an icon opens the account: a plain link in a browser and in
 * shells that open SNS links outside the WebView (Instagram always did); an
 * Android intent link in older Android shells; copying the handle in older
 * iOS shells, which would otherwise open the site inside the app.
 */
export function socialLinkOpenMode(platform: SocialPlatform, env: { inShell: boolean; shellOpensSocial: boolean; android: boolean }): "link" | "intent" | "copy" {
  if (!env.inShell || env.shellOpensSocial || platform === "instagram") return "link";
  return env.android ? "intent" : "copy";
}

export function androidIntentUrl(url: string): string {
  const parsed = new URL(url);
  return `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=https;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}

function readShellEnv() {
  if (typeof window === "undefined") return { inShell: false, shellOpensSocial: false, android: false };
  const shellWindow = window as ShellWindow;
  const capabilities = shellWindow[NATIVE_SHELL_CAPABILITIES_STATE_KEY];
  return {
    inShell: Boolean(shellWindow.ReactNativeWebView),
    shellOpensSocial: Boolean(capabilities && typeof capabilities === "object" && (capabilities as { externalSocialLinks?: unknown }).externalSocialLinks === true),
    android: /android/i.test(window.navigator.userAgent),
  };
}

/** A profile's own SNS accounts as a row of icons (src/lib/social-links.ts). */
export function ProfileSocialLinks({ links, copiedLabel, className = "" }: { links: SocialLinks; copiedLabel: string; className?: string }) {
  const [copied, setCopied] = useState<SocialPlatform | null>(null);
  const platforms = SOCIAL_PLATFORMS.filter((platform) => links[platform]);
  if (!platforms.length) return null;
  return (
    <div className={`flex items-center gap-2 ${className}`} data-qa="profile-social-links">
      {platforms.map((platform) => {
        const handle = links[platform]!;
        const url = socialProfileUrl(platform, handle);
        const label = `${SOCIAL_PLATFORM_LABELS[platform]} @${handle}`;
        const iconClass = "flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-800 active:bg-slate-200";
        return (
          <a
            key={platform}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={label}
            title={label}
            className={iconClass}
            data-qa={`profile-social-${platform}`}
            onClick={(event) => {
              const mode = socialLinkOpenMode(platform, readShellEnv());
              if (mode === "link") return;
              event.preventDefault();
              if (mode === "intent") {
                window.location.href = androidIntentUrl(url);
                return;
              }
              void navigator.clipboard?.writeText(`@${handle}`).catch(() => {});
              setCopied(platform);
              window.setTimeout(() => setCopied((current) => (current === platform ? null : current)), 1600);
            }}
          >
            {ICONS[platform]}
          </a>
        );
      })}
      {copied ? <span className="text-xs text-slate-500" role="status">{copiedLabel}</span> : null}
    </div>
  );
}
