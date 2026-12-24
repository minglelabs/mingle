import MyPage from "@/components/my-page";
import { getDictionary, isSupportedLocale } from "@/i18n";
import { getAuthOptions } from "@/lib/auth-options";
import { isNativeTabRootSearch } from "@/lib/tab-navigation";
import { pageDataInTime } from "@/server/page-data-in-time";
import { getUserProfile } from "@/server/user-profile";
import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";

type MyPagePageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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

export default async function MyPagePage({ params, searchParams }: MyPagePageProps) {
  const { locale } = await params;
  const resolvedSearchParams = await searchParams;

  if (!isSupportedLocale(locale)) {
    notFound();
  }

  // The native tab bar prefetches this route and reuses the payload for later
  // tab switches, so it must not carry a profile snapshot that would go stale
  // (or wait on the database). MyPage renders from its own profile cache and
  // refreshes from the API after mount.
  const isNativeTabRoot = isNativeTabRootSearch(
    (key) => readSearchParamValue(resolvedSearchParams, key),
  );
  let initialProfile = null;
  if (!isNativeTabRoot) {
    const session = await getServerSession(getAuthOptions());
    const userId = typeof session?.user?.id === "string" ? session.user.id.trim() : "";
    // Without it the page keeps the session-backed name and the client refresh
    // asks for the profile again.
    if (userId) initialProfile = await pageDataInTime("mypage", getUserProfile(userId));
  }

  return (
    <MyPage
      dictionary={getDictionary(locale)}
      initialProfile={initialProfile}
      locale={locale}
    />
  );
}
