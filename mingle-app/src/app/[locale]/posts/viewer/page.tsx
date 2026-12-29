import { getServerSession } from "next-auth";
import { getDictionary, isSupportedLocale, type AppLocale } from "@/i18n";
import BottomTabBar from "@/components/bottom-tab-bar";
import { getAuthOptions, isAppleOAuthConfigured, isGoogleOAuthConfigured } from "@/lib/auth-options";
import FeedViewerClient from "@/components/feed/feed-viewer-client";
import PostingFeedRouteGuard from "@/components/feed/posting-feed-route-guard";
import { isMyPostsSection, type FeedSource } from "@/lib/feed-routes";
import { notFound } from "next/navigation";

type ViewerPageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function takeFirst(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}

/** The posts a viewer address stands for (`postViewerHref` builds it), or null when it names none. */
function readSource(query: Record<string, string | string[] | undefined>): Exclude<FeedSource, { kind: "home" }> | null {
  const kind = takeFirst(query.kind);
  switch (kind) {
    case "author": {
      const authorId = takeFirst(query.authorId);
      return authorId ? { kind, authorId } : null;
    }
    case "search": {
      const q = takeFirst(query.q);
      return q ? { kind, query: q } : null;
    }
    case "mine": {
      const section = takeFirst(query.section);
      // An app that was closed here opens the address again without the section: then only the post.
      return isMyPostsSection(section) ? { kind, section } : { kind: "post" };
    }
    case "explore":
    case "post":
      return { kind };
    default:
      return null;
  }
}

/** The tab the viewer was opened from stays highlighted; other people's posts belong to the feed. */
async function resolveActiveRoute(source: FeedSource) {
  switch (source.kind) {
    case "search":
    case "explore":
      return "connect";
    case "mine":
      return "mypage";
    case "author": {
      const session = await getServerSession(getAuthOptions());
      return session?.user?.id === source.authorId ? "mypage" : "feed";
    }
    default:
      return "feed";
  }
}

/**
 * Full-screen vertical viewer over one list: an author's posts, a search's
 * results, Explore's post grid, one of the viewer's own lists, or only the post
 * a notification is about. Same card + gestures as the feed; it starts on
 * `postId` and back navigation returns to where the viewer came from.
 */
export default async function PostsViewerPage({ params, searchParams }: ViewerPageProps) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();

  const query = await searchParams;
  const postId = takeFirst(query.postId);
  const source = readSource(query);
  if (!postId || !source) notFound();

  const activeRoute = await resolveActiveRoute(source);
  const dictionary = getDictionary(locale as AppLocale);

  return (
    <PostingFeedRouteGuard locale={locale}>
      <FeedViewerClient
        menuLabel={dictionary.profile.menuLabel}
        dictionary={dictionary}
        appleOAuthEnabled={isAppleOAuthConfigured()}
        googleOAuthEnabled={isGoogleOAuthConfigured()}
        locale={locale}
        source={source}
        startPostId={postId}
        tabBar={
          <BottomTabBar
            activeRoute={activeRoute}
            dictionary={dictionary}
            locale={locale}
            variant="glass"
          />
        }
      />
    </PostingFeedRouteGuard>
  );
}
