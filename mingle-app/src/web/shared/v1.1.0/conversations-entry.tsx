import { cookies, headers } from "next/headers";
import { getServerSession } from "next-auth";
import ConversationList from "@/components/conversation-list";
import { listRecentConversationChannelsForUser } from "@/lib/app-conversations";
import { pageDataInTime } from "@/server/page-data-in-time";
import { getUserProfile } from "@/server/user-profile";
import { getDictionary } from "@/i18n";
import type { AppLocale } from "@/i18n/config";
import {
  getAuthOptions,
  isAppleOAuthConfigured,
  isGoogleOAuthConfigured,
} from "@/lib/auth-options";
import {
  findUserIdForIdentity,
  normalizeSessionUserIdentity,
  sanitizeRequestIdentityValue,
  type SessionUserIdentity,
} from "@/lib/request-user-identity";

type V110ConversationsEntryProps = {
  locale: string;
  searchParams: Record<string, string | string[] | undefined>;
};

function readSearchParamValue(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
): string {
  const rawValue = searchParams[key];
  if (typeof rawValue === "string") return rawValue;
  if (Array.isArray(rawValue)) return rawValue[0] ?? "";
  return "";
}

function parseNativeInsetPx(rawValue: string): number {
  const numericValue = Number.parseInt(rawValue, 10);
  return Number.isFinite(numericValue) && numericValue > 0 ? numericValue : 0;
}

/** The member's rooms and languages; no rooms for someone who is signed out. */
async function readInitialList(identity: SessionUserIdentity) {
  const userId = await findUserIdForIdentity(identity);
  if (!userId) return { conversations: [], profile: null };
  // The rooms with the latest messages; the list asks for the rest itself.
  const [{ conversations }, profile] = await Promise.all([
    listRecentConversationChannelsForUser(userId),
    getUserProfile(userId),
  ]);
  return { conversations, profile };
}

export default async function V110ConversationsEntry({
  locale,
  searchParams,
}: V110ConversationsEntryProps) {
  const requestHeaders = await headers();
  const cookieStore = await cookies();
  const initialNativeUi = readSearchParamValue(searchParams, "nativeUi") === "1";
  const initialConversationId = readSearchParamValue(searchParams, "conversation");
  const isExplicitNativeTabRoot = initialNativeUi
    && readSearchParamValue(searchParams, "nativeTabRoot") === "1"
    && !initialConversationId;
  // Native tab navigation must be able to commit the list route before the
  // Railway database round-trip finishes. The client list performs one
  // identity-aware refresh after mount, so doing the same user lookup and
  // channel query here would only make the tab switch wait twice.
  const session = isExplicitNativeTabRoot ? null : await getServerSession(getAuthOptions());
  const identity = {
    ...normalizeSessionUserIdentity(session),
    externalUserId: sanitizeRequestIdentityValue(
      requestHeaders.get("x-mingle-user-id")
      || cookieStore.get("mingle_uid")?.value,
    ),
    sessionKey: sanitizeRequestIdentityValue(
      requestHeaders.get("x-mingle-session-key")
      || cookieStore.get("mingle_sid")?.value,
    ),
  };
  // Null (the tab bar's page, or a list that did not come in time): the list
  // shows what the phone has kept and asks the API for the rest.
  const initial = isExplicitNativeTabRoot
    ? null
    : await pageDataInTime("conversations", readInitialList(identity));

  return (
    <ConversationList
      locale={locale as AppLocale}
      dictionary={getDictionary(locale as AppLocale)}
      initialConversations={initial?.conversations ?? []}
      initialConversationsRequireRefresh={initial === null}
      initialConversationIdToOpen={initialConversationId || null}
      initialPrimaryLanguage={initial?.profile?.nationality ?? null}
      initialPrimaryLanguages={initial?.profile?.primaryLanguages ?? []}
      initialDefaultConversationLanguages={initial?.profile?.defaultConversationLanguages ?? []}
      initialNativeUi={initialNativeUi}
      initialNativeBannerPosition={readSearchParamValue(searchParams, "nativeBannerPosition")}
      initialNativeTopInsetPx={parseNativeInsetPx(readSearchParamValue(searchParams, "nativeTopInsetPx"))}
      initialNativeBottomInsetPx={parseNativeInsetPx(readSearchParamValue(searchParams, "nativeBottomInsetPx"))}
      initialNativeListTopInsetPx={parseNativeInsetPx(readSearchParamValue(searchParams, "nativeListTopInsetPx"))}
      initialNativeConversationBannerPosition={readSearchParamValue(searchParams, "nativeConversationBannerPosition")}
      initialNativeConversationBottomInsetPx={parseNativeInsetPx(readSearchParamValue(searchParams, "nativeConversationBottomInsetPx"))}
      initialTrackingExternalUserId={identity.externalUserId}
      initialTrackingSessionKey={identity.sessionKey}
      appleOAuthEnabled={isAppleOAuthConfigured()}
      googleOAuthEnabled={isGoogleOAuthConfigured()}
    />
  );
}
