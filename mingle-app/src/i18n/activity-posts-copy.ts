import { resolvePrimaryUiLocaleTag, type PrimaryUiLocale } from "@/i18n/mingle-locales";

/** My page menu: posts I liked / commented on (src/server/posts/activity-posts.ts). */
export type ActivityPostsCopy = { likedTitle: string; likedEmpty: string; commentedTitle: string; commentedEmpty: string };

const COPY: Record<PrimaryUiLocale, ActivityPostsCopy> = {
  ko: { likedTitle: "좋아요한 글", likedEmpty: "좋아요한 글이 없어요.", commentedTitle: "댓글 단 글", commentedEmpty: "댓글 단 글이 없어요." },
  en: { likedTitle: "Liked posts", likedEmpty: "No liked posts yet.", commentedTitle: "Posts you commented on", commentedEmpty: "You haven't commented on any posts yet." },
  ja: { likedTitle: "いいねした投稿", likedEmpty: "いいねした投稿はありません。", commentedTitle: "コメントした投稿", commentedEmpty: "コメントした投稿はありません。" },
  "zh-CN": { likedTitle: "赞过的帖子", likedEmpty: "还没有赞过的帖子。", commentedTitle: "评论过的帖子", commentedEmpty: "还没有评论过的帖子。" },
  "zh-TW": { likedTitle: "按讚的貼文", likedEmpty: "還沒有按讚的貼文。", commentedTitle: "留言過的貼文", commentedEmpty: "還沒有留言過的貼文。" },
  fr: { likedTitle: "Posts aimés", likedEmpty: "Aucun post aimé pour l'instant.", commentedTitle: "Posts commentés", commentedEmpty: "Aucun post commenté pour l'instant." },
  de: { likedTitle: "Gelikte Beiträge", likedEmpty: "Noch keine gelikten Beiträge.", commentedTitle: "Kommentierte Beiträge", commentedEmpty: "Noch keine kommentierten Beiträge." },
  es: { likedTitle: "Publicaciones que te gustan", likedEmpty: "Aún no te gusta ninguna publicación.", commentedTitle: "Publicaciones comentadas", commentedEmpty: "Aún no has comentado ninguna publicación." },
  pt: { likedTitle: "Publicações curtidas", likedEmpty: "Nenhuma publicação curtida ainda.", commentedTitle: "Publicações comentadas", commentedEmpty: "Nenhuma publicação comentada ainda." },
  it: { likedTitle: "Post che ti piacciono", likedEmpty: "Nessun post con il tuo mi piace.", commentedTitle: "Post commentati", commentedEmpty: "Non hai ancora commentato nessun post." },
  ru: { likedTitle: "Понравившиеся посты", likedEmpty: "Пока нет понравившихся постов.", commentedTitle: "Посты с вашими комментариями", commentedEmpty: "Вы ещё не комментировали посты." },
  ar: { likedTitle: "المنشورات التي أعجبتك", likedEmpty: "لا توجد منشورات أعجبتك بعد.", commentedTitle: "منشورات علّقت عليها", commentedEmpty: "لم تعلّق على أي منشور بعد." },
  hi: { likedTitle: "पसंद की गई पोस्ट", likedEmpty: "अभी तक कोई पसंद की गई पोस्ट नहीं।", commentedTitle: "जिन पोस्ट पर कमेंट किया", commentedEmpty: "आपने अभी तक किसी पोस्ट पर कमेंट नहीं किया।" },
  th: { likedTitle: "โพสต์ที่ถูกใจ", likedEmpty: "ยังไม่มีโพสต์ที่ถูกใจ", commentedTitle: "โพสต์ที่แสดงความคิดเห็น", commentedEmpty: "ยังไม่ได้แสดงความคิดเห็นในโพสต์ใด" },
  vi: { likedTitle: "Bài viết đã thích", likedEmpty: "Chưa có bài viết đã thích.", commentedTitle: "Bài viết đã bình luận", commentedEmpty: "Bạn chưa bình luận bài viết nào." },
};

export const ACTIVITY_POSTS_COPY_LOCALES = Object.keys(COPY);

export function resolveActivityPostsCopy(rawLocale: string): ActivityPostsCopy {
  const locale = resolvePrimaryUiLocaleTag(rawLocale) ?? "en";
  return COPY[locale] ?? COPY.en;
}
