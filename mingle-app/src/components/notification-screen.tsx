"use client";

import NotificationPanel from "@/components/notification-panel";
import type { AppDictionary, AppLocale } from "@/i18n";
import { notifiedPostHref } from "@/lib/feed-routes";
import { openProfileOverCurrentScreen } from "@/lib/native-profile-link-overlay";
import { useNativeBannerSuppression } from "@/lib/use-native-banner-suppression";
import { buildNativeAwareTabPath } from "@/lib/tab-navigation";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

type NotificationScreenProps = {
  dictionary: AppDictionary;
  locale: AppLocale;
};

export default function NotificationScreen({ dictionary, locale }: NotificationScreenProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status: sessionStatus } = useSession();

  const conversationsHref = buildNativeAwareTabPath(`/${locale}/conversations`, searchParams, {
    skipConversationRestore: true,
    tabRoot: true,
  });

  const handleClose = useCallback(() => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.replace(conversationsHref);
  }, [conversationsHref, router]);

  const handleOpenProfile = useCallback((userId: string) => {
    openProfileOverCurrentScreen(userId, () => {
      router.push(buildNativeAwareTabPath(`/${locale}/users/${encodeURIComponent(userId)}`, searchParams));
    });
  }, [locale, router, searchParams]);

  const handleOpenPost = useCallback((postId: string, commentId: string | null) => {
    router.push(notifiedPostHref(locale, postId, commentId));
  }, [locale, router]);

  useNativeBannerSuppression();

  return (
    <NotificationPanel
      open
      transitionMode="instant"
      enabled={sessionStatus === "authenticated"}
      locale={locale}
      dictionary={dictionary}
      onClose={handleClose}
      onOpenProfile={handleOpenProfile}
      onOpenPost={handleOpenPost}
    />
  );
}
