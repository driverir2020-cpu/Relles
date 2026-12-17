import { useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { ChevronDown, ChevronUp, Loader2, MessageSquare, Pin, Send, ThumbsUp, X } from 'lucide-react';
import { formatCompactCount } from '../lib/youtubeApi';
import type { PublicComment, VideoClip, VideoComment } from '../types/video';

const DEFAULT_COMMENT_AVATAR = '/src/assets/images/creator_pro_avatar_1796502412799.jpg';

interface CommentsPanelProps {
  clip: VideoClip;
  comments: VideoComment[];
  publicComments: PublicComment[];
  publicCommentsCount: string | null;
  publicCommentsNextToken: string | null;
  loading: boolean;
  loadingMore: boolean;
  user: User | null;
  onPostComment: (body: string) => Promise<void>;
  onLoadMoreComments: () => void;
  onFetchReplies: (replyToken: string) => Promise<PublicComment[]>;
  onSignIn: () => void;
  onClose?: () => void;
  isSheet?: boolean;
}

export function CommentsPanel({
  clip,
  comments,
  publicComments,
  publicCommentsCount,
  publicCommentsNextToken,
  loading,
  loadingMore,
  user,
  onPostComment,
  onLoadMoreComments,
  onFetchReplies,
  onSignIn,
  onClose,
  isSheet = false,
}: CommentsPanelProps) {
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [expandedReplies, setExpandedReplies] = useState<Record<string, PublicComment[]>>({});
  const [loadingReplyId, setLoadingReplyId] = useState<string | null>(null);
  const [openReplies, setOpenReplies] = useState<Record<string, boolean>>({});
  const listRef = useRef<HTMLDivElement | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onPostComment(trimmed);
      setDraft('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleReplies = async (item: PublicComment) => {
    const isOpen = Boolean(openReplies[item.id]);
    if (isOpen) {
      setOpenReplies((prev) => ({ ...prev, [item.id]: false }));
      return;
    }

    if (expandedReplies[item.id]) {
      setOpenReplies((prev) => ({ ...prev, [item.id]: true }));
      return;
    }

    if (!item.replyToken) return;
    setLoadingReplyId(item.id);
    try {
      const list = await onFetchReplies(item.replyToken);
      setExpandedReplies((prev) => ({ ...prev, [item.id]: list }));
      setOpenReplies((prev) => ({ ...prev, [item.id]: true }));
    } finally {
      setLoadingReplyId(null);
    }
  };

  const handleCommentsScroll = () => {
    const el = listRef.current;
    if (!el || !publicCommentsNextToken || loadingMore) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 180) {
      onLoadMoreComments();
    }
  };

  const totalDisplay =
    publicCommentsCount ||
    (publicComments.length > 0
      ? String(publicComments.length + comments.length)
      : formatCompactCount(clip.commentsCount));

  const hasAnyComments = comments.length > 0 || publicComments.length > 0;

  return (
    <div className="flex flex-col h-full">
      {isSheet && (
        <div className="pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>
      )}

      <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-4 h-4 text-[#E5A93C] shrink-0" />
          <h3 className="font-display text-sm font-semibold text-white truncate">
            Comments
          </h3>
          <span className="font-mono-num text-xs text-[#98A0B0]">{totalDisplay}</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#98A0B0] hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div
        ref={listRef}
        onScroll={handleCommentsScroll}
        className="flex-1 overflow-y-auto kingdom-scroll px-4 py-3 space-y-4"
      >
        {loading && !hasAnyComments ? (
          <div className="space-y-4 py-2">
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="animate-pulse flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-full bg-white/10 shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 w-28 bg-white/10 rounded" />
                  <div className="h-3.5 w-full bg-white/5 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : !hasAnyComments ? (
          <div className="py-8 text-center">
            <p className="text-sm text-[#98A0B0]">No comments yet on this Short.</p>
            <p className="mt-1 text-xs text-[#6B7280]">
              Drop the first callout on {clip.creatorName}&apos;s play.
            </p>
          </div>
        ) : (
          <>
            {/* Community Comments Posted Inside Kingdom PUBG */}
            {comments.map((comment) => (
              <div
                key={comment.id}
                className="flex items-start gap-2.5 border-b border-white/[0.06] pb-3.5"
              >
                <img
                  src={DEFAULT_COMMENT_AVATAR}
                  alt={comment.authorName}
                  className="w-7 h-7 rounded-full object-cover border border-[#E5A93C]/50 shrink-0 mt-0.5"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#E5A93C] truncate">
                      {comment.authorName}
                    </span>
                    <span className="font-mono-num text-[11px] text-[#6B7280] shrink-0">
                      {new Date(comment.createdAtMs).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                  <p className="text-sm text-[#F4F5F7] leading-relaxed whitespace-pre-line break-words">
                    {comment.body}
                  </p>
                </div>
              </div>
            ))}

            {/* Real Public Video Comments + Expandable Nested Replies */}
            {publicComments.map((item) => {
              const repliesOpen = Boolean(openReplies[item.id]);
              const replies = expandedReplies[item.id] || [];
              const isLoadingReplies = loadingReplyId === item.id;

              return (
                <div
                  key={item.id}
                  className="flex items-start gap-2.5 border-b border-white/[0.05] pb-3.5 last:border-b-0"
                >
                  <img
                    src={item.authorAvatarUrl || DEFAULT_COMMENT_AVATAR}
                    alt={item.authorName}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.src = DEFAULT_COMMENT_AVATAR;
                    }}
                    className="w-7 h-7 rounded-full object-cover border border-white/10 bg-[#14171F] shrink-0 mt-0.5"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-white truncate">
                          {item.authorName}
                        </span>
                        {item.isPinned && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[#E5A93C] shrink-0">
                            <Pin className="w-2.5 h-2.5" />
                            Pinned
                          </span>
                        )}
                      </div>
                      {item.publishedTime && (
                        <span className="text-[11px] text-[#6B7280] shrink-0">
                          {item.publishedTime}
                        </span>
                      )}
                    </div>

                    <p
                      dir="auto"
                      className="text-sm text-[#D1D5DB] leading-relaxed whitespace-pre-line break-words"
                    >
                      {item.text}
                    </p>

                    <div className="pt-0.5 flex items-center gap-4 text-[11px] text-[#98A0B0]">
                      {item.likesText && (
                        <span className="inline-flex items-center gap-1 font-mono-num">
                          <ThumbsUp className="w-3 h-3" />
                          <span>{item.likesText}</span>
                        </span>
                      )}

                      {item.replyToken && item.replyCount && item.replyCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleToggleReplies(item)}
                          disabled={isLoadingReplies}
                          className="inline-flex items-center gap-1 font-semibold text-[#E5A93C] hover:underline cursor-pointer"
                        >
                          {isLoadingReplies ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : repliesOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {repliesOpen
                              ? 'Hide replies'
                              : `${item.replyCount} ${item.replyCount === 1 ? 'reply' : 'replies'}`}
                          </span>
                        </button>
                      )}
                    </div>

                    {repliesOpen && replies.length > 0 && (
                      <div className="mt-2.5 pl-3 border-l border-white/10 space-y-2.5">
                        {replies.map((rep) => (
                          <div key={rep.id} className="flex items-start gap-2">
                            <img
                              src={rep.authorAvatarUrl || DEFAULT_COMMENT_AVATAR}
                              alt={rep.authorName}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                e.currentTarget.src = DEFAULT_COMMENT_AVATAR;
                              }}
                              className="w-5 h-5 rounded-full object-cover border border-white/10 shrink-0 mt-0.5"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold text-[#E5E7EB] truncate">
                                  {rep.authorName}
                                </span>
                                <span className="text-[#6B7280] shrink-0">
                                  {rep.publishedTime}
                                </span>
                              </div>
                              <p
                                dir="auto"
                                className="text-xs text-[#D1D5DB] leading-relaxed whitespace-pre-line break-words"
                              >
                                {rep.text}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {publicCommentsNextToken && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={onLoadMoreComments}
                  disabled={loadingMore}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#14171F] border border-white/10 text-xs font-semibold text-[#E5A93C] hover:border-[#E5A93C]/50 disabled:opacity-50 cursor-pointer"
                >
                  {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{loadingMore ? 'Loading more comments...' : 'Load More Comments'}</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <div className="p-3 border-t border-white/[0.08] bg-[#0B0D11]">
        {user ? (
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={draft}
              maxLength={300}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Add a tactical comment..."
              className="flex-1 h-10 px-3.5 text-sm bg-[#14171F] border border-white/10 rounded-lg text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5A93C]"
            />
            <button
              type="submit"
              disabled={!draft.trim() || submitting}
              aria-label="Send comment"
              className="h-10 min-w-[44px] px-3 flex items-center justify-center rounded-lg bg-[#E5A93C] text-[#07080A] font-semibold hover:bg-[#F5B731] disabled:opacity-40 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="w-full h-10 rounded-lg bg-[#14171F] border border-white/10 text-xs font-semibold text-[#E5A93C] hover:bg-white/5 transition-colors"
          >
            Sign in with Google to join the conversation
          </button>
        )}
      </div>
    </div>
  );
}
