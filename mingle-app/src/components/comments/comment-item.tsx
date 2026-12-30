"use client";

import { useState } from "react";
import { Heart, RotateCcw } from "lucide-react";
import { useReaderNames } from "@/lib/reader-names";
import { cn } from "@/lib/utils";
import { commentsCopy, formatCommentsCopy } from "@/i18n/comments-copy";
import { MAX_COMMENT_LENGTH } from "./comment-state";
import type { CommentNode } from "./comment-types";
import type { WriteOutcome } from "./use-comment-sheet";
import CommentBody from "./comment-body";
import CommentMenu from "./comment-menu";
import AccountBadge from "@/components/posts/account-badge";
import { resolveAccountBadge } from "@/lib/account-badge";
import { formatPostTime } from "@/components/feed/feed-card-format";
import type { CommentImage } from "./comment-types";

/** Longest edge of a comment photo in the list (px). */
const PHOTO_BOX_PX = 220;

/**
 * A comment photo in a fixed-size box derived from its aspect ratio, so it
 * never depends on the parent's width (a flex row can otherwise let a large
 * photo push the row off-screen).
 */
function CommentPhoto({ image }: { image: CommentImage }) {
  const ratio = image.width && image.height ? image.width / image.height : 1;
  const width = ratio >= 1 ? PHOTO_BOX_PX : Math.round(PHOTO_BOX_PX * ratio);
  const height = ratio >= 1 ? Math.round(PHOTO_BOX_PX / ratio) : PHOTO_BOX_PX;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={image.url}
      alt=""
      loading="lazy"
      className="mt-1.5 block max-w-full rounded-xl border border-gray-100 bg-gray-100 object-cover"
      style={{ width, height }}
    />
  );
}

export type CommentItemHandlers = {
  onToggleLike: (id: string) => void;
  onStartReply: (comment: CommentNode) => void;
  /** Resolves "restricted" when the account is restricted: the edit stays open with the draft. */
  onEdit: (id: string, text: string) => Promise<WriteOutcome> | void;
  onDelete: (id: string) => void;
  onReport: (comment: CommentNode) => void;
  onToggleTranslation: (id: string) => void;
  /** A language from the ⋯ menu's flags (null = back to the original). */
  onPickTranslation: (id: string, language: string | null) => void;
  onRetryFailed: (id: string) => void;
  onDiscardFailed: (id: string) => void;
  onOpenAuthor: (authorId: string) => void;
};

type Props = {
  comment: CommentNode;
  isReply: boolean;
  locale: string;
  viewerId: string | null;
  postAuthorId: string;
  viewerLanguage: string | null;
  handlers: CommentItemHandlers;
};

export default function CommentItem({
  comment,
  isReply,
  locale,
  viewerId,
  postAuthorId,
  viewerLanguage,
  handlers,
}: Props) {
  const copy = commentsCopy(locale);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.sourceText ?? "");
  const readerNameOf = useReaderNames(locale);

  const canTranslate =
    !comment.isDeleted &&
    ((!!viewerLanguage && comment.translationState !== "same_language") ||
      // A language picked from the ⋯ menu always needs its way back.
      Boolean(comment.pickedLanguage));

  // Failed optimistic row: keep the text, offer retry / discard.
  if (comment.failed) {
    return (
      <div
        data-comment-id={comment.id}
        className="flex items-start gap-2 rounded-md bg-destructive/5 px-2 py-1.5"
      >
        <div className="min-w-0 flex-1">
          {comment.sourceText ? (
            <p className="whitespace-pre-wrap break-words text-[15px] text-muted-foreground">
              {comment.sourceText}
            </p>
          ) : null}
          {comment.image ? <CommentPhoto image={comment.image} /> : null}
          <p className="mt-0.5 text-[12px] text-destructive">{copy.sendFailed}</p>
        </div>
        <button
          type="button"
          onClick={() => handlers.onRetryFailed(comment.id)}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-[13px] font-medium text-primary"
          aria-label={copy.retry}
        >
          <RotateCcw className="size-3.5" aria-hidden />
          {copy.retry}
        </button>
        <button
          type="button"
          onClick={() => handlers.onDiscardFailed(comment.id)}
          className="rounded-md px-2 py-1 text-[13px] text-muted-foreground"
        >
          {copy.cancel}
        </button>
      </div>
    );
  }

  const nameOf = (person: { id: string; name: string | null; handle: string }) => (person.id === viewerId ? person.name : readerNameOf(person.id, person.name)) || person.handle;
  const name = nameOf(comment.author);
  // A deleted comment hides who wrote it; a pending one is the viewer's own row.
  const canOpenAuthor = !comment.isDeleted && !comment.pending && Boolean(comment.author.id);
  const openAuthor = () => {
    if (canOpenAuthor) handlers.onOpenAuthor(comment.author.id);
  };

  return (
    <div
      data-comment-id={comment.id}
      className={cn("flex gap-3 px-2 py-2", comment.pending && "opacity-60")}
    >
      {/* Avatar */}
      <button
        type="button"
        onClick={openAuthor}
        disabled={!canOpenAuthor}
        aria-label={name}
        tabIndex={canOpenAuthor ? 0 : -1}
        className="mt-0.5 shrink-0 self-start rounded-full disabled:cursor-default"
      >
        {comment.author.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={comment.author.image}
            alt=""
            className={cn("rounded-full object-cover", isReply ? "size-7" : "size-9")}
          />
        ) : (
          <div
            className={cn(
              "flex items-center justify-center rounded-full bg-gray-100 text-[13px] font-semibold text-muted-foreground",
              isReply ? "size-7" : "size-9",
            )}
            aria-hidden
          >
            {name.slice(0, 1).toUpperCase()}
          </div>
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <button
              type="button"
              onClick={openAuthor}
              disabled={!canOpenAuthor}
              className="text-start text-[13.5px] font-bold text-foreground disabled:cursor-default"
            >
              {name}
            </button>
            <AccountBadge
              kind={resolveAccountBadge(comment.author)}
              locale={locale}
              tone="dark"
              className="ms-1 align-[1px]"
            />
            {comment.edited && !comment.isDeleted && (
              <span className="ms-1 text-[12px] text-muted-foreground">{copy.edited}</span>
            )}
          </div>
          {!comment.pending && (
            <CommentMenu
              comment={comment}
              locale={locale}
              viewerId={viewerId}
              postAuthorId={postAuthorId}
              onEdit={() => {
                setDraft(comment.sourceText ?? "");
                setEditing(true);
              }}
              onDelete={() => handlers.onDelete(comment.id)}
              onReport={() => handlers.onReport(comment)}
              onPickLanguage={(language) => handlers.onPickTranslation(comment.id, language)}
            />
          )}
        </div>

        {/* Deleted placeholder */}
        {comment.isDeleted ? (
          <p className="mt-0.5 text-[14px] italic text-muted-foreground">{copy.deletedPlaceholder}</p>
        ) : editing ? (
          <div className="mt-1">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={2}
              maxLength={MAX_COMMENT_LENGTH + 100}
              className="w-full resize-none rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[15px] focus:outline-none focus:border-gray-300"
              aria-label={copy.edit}
            />
            <div className="mt-1 flex items-center gap-2">
              <button
                type="button"
                disabled={draft.trim().length === 0 || draft.length > MAX_COMMENT_LENGTH}
                onClick={() => {
                  const text = draft;
                  setEditing(false);
                  void Promise.resolve(handlers.onEdit(comment.id, text)).then((outcome) => {
                    // A restricted account keeps what it typed: reopen the edit.
                    if (outcome === "restricted") {
                      setDraft(text);
                      setEditing(true);
                    }
                  });
                }}
                className="rounded-md bg-primary px-2.5 py-1 text-[13px] font-medium text-primary-foreground disabled:opacity-40"
              >
                {copy.save}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-md bg-gray-100 px-2.5 py-1 text-[13px] font-medium"
              >
                {copy.cancel}
              </button>
              <span
                className={cn(
                  "ms-auto text-[11px]",
                  draft.length > MAX_COMMENT_LENGTH ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {formatCommentsCopy(copy.charCount, { n: draft.length, max: MAX_COMMENT_LENGTH })}
              </span>
            </div>
          </div>
        ) : (
          <>
            {comment.sourceText?.trim() ? (
              <CommentBody
                comment={comment}
                locale={locale}
                canTranslate={canTranslate}
                onToggleTranslation={() => handlers.onToggleTranslation(comment.id)}
                prefix={
                  comment.replyToUser ? (
                    <span className="me-1 font-medium text-primary">
                      {formatCommentsCopy(copy.replyToUser, {
                        name: nameOf(comment.replyToUser),
                      })}
                      <AccountBadge
                        kind={resolveAccountBadge(comment.replyToUser)}
                        locale={locale}
                        tone="dark"
                        className="ms-1 align-[1px]"
                      />
                    </span>
                  ) : null
                }
              />
            ) : null}
            {comment.image ? <CommentPhoto image={comment.image} /> : null}
          </>
        )}

        {/* Actions row */}
        {!comment.pending && !editing && (
          <div className="mt-1 flex items-center gap-4">
            {/* When it was written (owner 2026-12-08): "3분 전", then a short date after a week. */}
            <time dateTime={comment.createdAt} className="text-[12px] text-muted-foreground" data-testid="comment-time">
              {formatPostTime(comment.createdAt, locale)}
            </time>
            <button
              type="button"
              onClick={() => handlers.onToggleLike(comment.id)}
              aria-pressed={comment.liked}
              aria-label={formatCommentsCopy(comment.liked ? copy.unlikeWithCount : copy.likeWithCount, {
                n: comment.likeCount,
              })}
              className={cn(
                "flex items-center gap-1 text-[13px]",
                comment.liked ? "text-red-500" : "text-muted-foreground",
              )}
            >
              <Heart className={cn("size-4", comment.liked && "fill-current")} aria-hidden />
              {comment.likeCount > 0 && (
                <span>{formatCommentsCopy(copy.likeCount, { n: comment.likeCount })}</span>
              )}
            </button>

            {!comment.isDeleted && (
              <button
                type="button"
                onClick={() => handlers.onStartReply(comment)}
                className="text-[13px] font-medium text-muted-foreground"
              >
                {copy.reply}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
