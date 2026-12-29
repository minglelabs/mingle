import { isSupportedLocale } from "@/i18n";
import { notFound } from "next/navigation";
import { isMyPostsSection } from "@/lib/feed-routes";
import MyPostsScreen from "@/components/compose/my-posts-screen";
import PostingFeedRouteGuard from "@/components/feed/posting-feed-route-guard";

type MyPostsPageProps = {
  params: Promise<{ locale: string; section: string }>;
};

/** The menu opens these lists over My page; this page is for an address kept by an app that was closed on one. */
export default async function MyPostsPage({ params }: MyPostsPageProps) {
  const { locale, section } = await params;
  if (!isSupportedLocale(locale)) notFound();
  if (!isMyPostsSection(section)) notFound();

  return (
    <PostingFeedRouteGuard locale={locale} placeholderClassName="bg-white">
      <MyPostsScreen locale={locale} section={section} slideInOnMount={false} />
    </PostingFeedRouteGuard>
  );
}
