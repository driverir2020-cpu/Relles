import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  FastForward,
  Heart,
  MessageSquare,
  Pause,
  Play,
  Share2,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useDualShortPlayer } from '../hooks/useDualShortPlayer';
import { fetchYouTubeOEmbed, formatCompactCount } from '../lib/youtubeApi';
import type {
  ClipCategory,
  PublicComment,
  SortOrder,
  VideoClip,
  VideoComment,
} from '../types/video';
import { CommentsPanel } from './CommentsPanel';

const CATEGORIES: ClipCategory[] = [
  'All',
  'Persian',
  'Esports',
  'Clutches',
  'Sniper',
  'Updates',
  'Comedy',
  'Squads',
];

const FEATURED_BACKDROP = '/src/assets/images/featured_erangel_backdrop_1796502412331.jpg';
const DEFAULT_CREATOR_AVATAR = '/src/assets/images/creator_pro_avatar_1796502412799.jpg';
const FALLBACK_POSTER = '/src/assets/images/poster_clutch_fallback_1796502412902.jpg';

interface ShortsFeedStageProps {
  clips: VideoClip[];
  activeIndex: number;
  category: ClipCategory;
  sortOrder: SortOrder;
  likedIds: Set<string>;
  savedIds: Set<string>;
  user: User | null;
  comments: VideoComment[];
  publicComments: PublicComment[];
  publicCommentsCount: string | null;
  publicCommentsNextToken: string | null;
  commentsLoading: boolean;
  loadingMoreComments: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onSelectIndex: (index: number) => void;
  onCategoryChange: (cat: ClipCategory) => void;
  onSortChange: (sort: SortOrder) => void;
  onToggleLike: (clip: VideoClip) => void;
  onToggleSave: (clip: VideoClip) => void;
  onPostComment: (body: string) => Promise<void>;
  onLoadMoreComments: () => void;
  onFetchCommentReplies: (replyToken: string) => Promise<PublicComment[]>;
  onLoadMore: () => void;
  onOpenDiscover: () => void;
  onSignIn: () => void;
}

export function ShortsFeedStage({
  clips,
  activeIndex,
  category,
  sortOrder,
  likedIds,
  savedIds,
  user,
  comments,
  publicComments,
  publicCommentsCount,
  publicCommentsNextToken,
  commentsLoading,
  loadingMoreComments,
  hasMore,
  loadingMore,
  onSelectIndex,
  onCategoryChange,
  onSortChange,
  onToggleLike,
  onToggleSave,
  onPostComment,
  onLoadMoreComments,
  onFetchCommentReplies,
  onLoadMore,
  onOpenDiscover,
  onSignIn,
}: ShortsFeedStageProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const slot0HostRef = useRef<HTMLDivElement | null>(null);
  const slot1HostRef = useRef<HTMLDivElement | null>(null);
  const scrollSettleTimerRef = useRef<number | null>(null);
  const internalIndexRef = useRef<number>(activeIndex);
  const wheelCooldownRef = useRef<number>(0);

  // Gesture refs (single-tap pause, double-tap like, hold + drag-right speed multiplier)
  const holdTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const speedActiveRef = useRef(false);
  const lastTapRef = useRef<number>(0);
  const tapTimerRef = useRef<number | null>(null);

  const [containerHeight, setContainerHeight] = useState(0);
  const [isScrolling, setIsScrolling] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isSpeedScrubbing, setIsSpeedScrubbing] = useState(false);
  const [dragProgressPct, setDragProgressPct] = useState(0);
  const [tapFeedback, setTapFeedback] = useState<'play' | 'pause' | 'like' | null>(null);

  const [mobileCommentsOpen, setMobileCommentsOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [rightTab, setRightTab] = useState<'comments' | 'queue'>('comments');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [resolvedAvatars, setResolvedAvatars] = useState<Record<string, string>>({});

  const activeClip = clips[activeIndex] || clips[0] || null;
  const nextClip = clips[activeIndex + 1] || null;

  // Measure viewport slide height for true DOM virtualization (keeps <=9 slides mounted even at 5,000+ clips)
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    const updateHeight = () => {
      if (el.clientHeight > 0) {
        setContainerHeight(el.clientHeight);
      }
    };
    updateHeight();

    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [clips.length]);

  // Scroll smoothly to target index when changed via buttons, wheel, Up Next, or keyboard
  const scrollToSlide = useCallback(
    (targetIdx: number) => {
      if (targetIdx < 0 || targetIdx >= clips.length) return;
      internalIndexRef.current = targetIdx;
      onSelectIndex(targetIdx);
      const root = scrollerRef.current;
      if (root && root.clientHeight > 0) {
        root.scrollTo({ top: targetIdx * root.clientHeight, behavior: 'smooth' });
      }
    },
    [clips.length, onSelectIndex]
  );

  // Dual-slot ping-pong player engine: active slot plays while standby silently pre-cues next clip
  const {
    activeSlot,
    isPlaying,
    videoVisible,
    userPaused,
    progress,
    hasError,
    availableRates,
    togglePlayPause,
  } = useDualShortPlayer({
    slot0HostRef,
    slot1HostRef,
    videoId: activeClip?.youtubeId || null,
    nextVideoId: nextClip?.youtubeId || null,
    isScrolling,
    isMuted,
    autoAdvance,
    playbackRate,
    onEnded: () => {
      if (activeIndex + 1 < clips.length) {
        scrollToSlide(activeIndex + 1);
      }
    },
  });

  // Sync scroll position ONLY when jumping externally (e.g., Discover -> Feed or deep-link)
  useEffect(() => {
    if (activeIndex === internalIndexRef.current) return;
    internalIndexRef.current = activeIndex;
    const root = scrollerRef.current;
    const h = containerHeight || root?.clientHeight || 0;
    if (root && h > 0) {
      root.scrollTo({ top: activeIndex * h, behavior: 'auto' });
    }
  }, [activeIndex, containerHeight]);

  // Smooth desktop mouse-wheel & trackpad 1-clip-per-swipe navigation
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 8) return;
      e.preventDefault();
      const now = Date.now();
      if (now - wheelCooldownRef.current < 340) return;
      wheelCooldownRef.current = now;

      const direction = e.deltaY > 0 ? 1 : -1;
      const nextIdx = Math.max(0, Math.min(clips.length - 1, activeIndex + direction));
      if (nextIdx !== activeIndex) {
        scrollToSlide(nextIdx);
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [activeIndex, clips.length, scrollToSlide]);

  // Track touch scroll state cleanly so touch scrolling stays 120fps native
  const handleScrollerScroll = useCallback(() => {
    if (!isScrolling) {
      setIsScrolling(true);
    }
    if (scrollSettleTimerRef.current) {
      window.clearTimeout(scrollSettleTimerRef.current);
    }

    const root = scrollerRef.current;
    if (root && root.clientHeight > 0) {
      const approxIdx = Math.round(root.scrollTop / root.clientHeight);
      if (approxIdx >= 0 && approxIdx < clips.length && approxIdx !== activeIndex) {
        internalIndexRef.current = approxIdx;
        onSelectIndex(approxIdx);
      }
    }

    scrollSettleTimerRef.current = window.setTimeout(() => {
      const el = scrollerRef.current;
      if (el && el.clientHeight > 0) {
        const settledIdx = Math.round(el.scrollTop / el.clientHeight);
        if (settledIdx >= 0 && settledIdx < clips.length && settledIdx !== activeIndex) {
          internalIndexRef.current = settledIdx;
          onSelectIndex(settledIdx);
        }
      }
      setIsScrolling(false);
    }, 90);
  }, [isScrolling, clips.length, activeIndex, onSelectIndex]);

  // Prefetch next 3 posters & silently hydrate exact channel avatars for active/next clip
  useEffect(() => {
    for (let offset = 1; offset <= 3; offset += 1) {
      const upcoming = clips[activeIndex + offset];
      if (upcoming) {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.src = upcoming.thumbnailUrl;
      }
    }

    const candidates = [activeClip, nextClip].filter((c): c is VideoClip => Boolean(c));
    for (const item of candidates) {
      if (!item.creatorAvatarUrl && !resolvedAvatars[item.youtubeId]) {
        void fetchYouTubeOEmbed(item.youtubeId).then((meta) => {
          if (meta?.creatorAvatarUrl) {
            setResolvedAvatars((prev) =>
              prev[item.youtubeId] ? prev : { ...prev, [item.youtubeId]: meta.creatorAvatarUrl! }
            );
          }
        });
      }
    }
  }, [activeIndex, clips, activeClip, nextClip, resolvedAvatars]);

  // Trigger continuous harvesting well ahead of reaching end of queue
  useEffect(() => {
    if (hasMore && !loadingMore && clips.length > 0 && activeIndex >= clips.length - 8) {
      onLoadMore();
    }
  }, [activeIndex, clips.length, hasMore, loadingMore, onLoadMore]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowDown' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        scrollToSlide(Math.min(clips.length - 1, activeIndex + 1));
      } else if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        scrollToSlide(Math.max(0, activeIndex - 1));
      } else if (e.key.toLowerCase() === 'm') {
        setIsMuted((prev) => !prev);
      } else if (e.key === ' ') {
        e.preventDefault();
        const res = togglePlayPause();
        if (res) {
          setTapFeedback(res);
          window.setTimeout(() => setTapFeedback(null), 500);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, clips.length, scrollToSlide, togglePlayPause]);

  const showTransientFeedback = (type: 'play' | 'pause' | 'like') => {
    setTapFeedback(type);
    window.setTimeout(() => {
      setTapFeedback((curr) => (curr === type ? null : curr));
    }, 520);
  };

  // Hold & drag-right variable speed gesture (works with finger & mouse)
  const computeSpeedFromDrag = useCallback(
    (dx: number) => {
      const maxRate = Math.max(...availableRates, 2);
      const steps = [1.25, 1.5, 1.75, Math.min(2, maxRate)].filter((r, i, arr) => arr.indexOf(r) === i);
      if (dx < 22) return steps[0] ?? 1.25;
      if (dx < 58) return steps[1] ?? 1.5;
      if (dx < 96) return steps[2] ?? 1.75;
      return steps[steps.length - 1] ?? 2;
    },
    [availableRates]
  );

  const handleGesturePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    speedActiveRef.current = false;

    const targetEl = e.currentTarget;
    const pointerId = e.pointerId;

    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      speedActiveRef.current = true;
      setIsSpeedScrubbing(true);
      setPlaybackRate(computeSpeedFromDrag(0));
      setDragProgressPct(15);
      try {
        targetEl.setPointerCapture(pointerId);
      } catch {
        // ignore if unsupported
      }
    }, 210);
  };

  const handleGesturePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start) return;

    const dy = Math.abs(e.clientY - start.y);
    const dxRaw = e.clientX - start.x;

    // If user is scrolling vertically before hold engages, cancel hold immediately so scroll stays 100% native
    if (!speedActiveRef.current && dy > 6) {
      if (holdTimerRef.current) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      pointerStartRef.current = null;
      return;
    }

    if (speedActiveRef.current) {
      const dx = Math.max(0, dxRaw);
      const nextRate = computeSpeedFromDrag(dx);
      setPlaybackRate(nextRate);
      setDragProgressPct(Math.min(100, Math.round(15 + (dx / 120) * 85)));
    }
  };

  const endSpeedGesture = (e: PointerEvent<HTMLDivElement>) => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    const start = pointerStartRef.current;
    pointerStartRef.current = null;

    if (speedActiveRef.current) {
      speedActiveRef.current = false;
      setIsSpeedScrubbing(false);
      setPlaybackRate(1);
      setDragProgressPct(0);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    // Standard single-tap (play/pause) or double-tap (like) when not dragging/scrolling
    if (!start) return;
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (dist > 10) return;

    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      if (activeClip && !likedIds.has(activeClip.youtubeId)) {
        onToggleLike(activeClip);
      }
      showTransientFeedback('like');
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
      tapTimerRef.current = window.setTimeout(() => {
        const res = togglePlayPause();
        if (res) showTransientFeedback(res);
        tapTimerRef.current = null;
      }, 240);
    }
  };

  const cancelSpeedGesture = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    pointerStartRef.current = null;
    if (speedActiveRef.current) {
      speedActiveRef.current = false;
      setIsSpeedScrubbing(false);
      setPlaybackRate(1);
      setDragProgressPct(0);
    }
  };

  const handleShare = async (clip: VideoClip) => {
    const shareUrl = `${window.location.origin}/?clip=${clip.youtubeId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: clip.title, url: shareUrl });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        setCopiedId(clip.youtubeId);
        window.setTimeout(() => setCopiedId(null), 2000);
      }
    } catch {
      // ignore user cancel
    }
  };

  if (clips.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-20 text-center">
        <h2 className="font-display text-2xl font-bold text-white">
          No Shorts in this category yet
        </h2>
        <p className="mt-2 text-sm text-[#98A0B0]">
          Switch back to All Shorts or submit the first clip for {category}.
        </p>
        <button
          type="button"
          onClick={() => onCategoryChange('All')}
          className="mt-6 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#E5A93C] text-[#07080A] hover:bg-[#F5B731] transition-colors"
        >
          View All Shorts
        </button>
      </div>
    );
  }

  const showLiveVideo = videoVisible && !isScrolling && !userPaused && !hasError;

  return (
    <div className="w-full max-w-[1440px] mx-auto md:px-6 lg:px-8 md:py-4 h-[calc(100dvh-108px)] md:h-[calc(100vh-64px)] flex items-stretch gap-6 overflow-hidden">
      {/* Desktop Left Discovery & Filter Rail */}
      <aside className="hidden lg:flex flex-col w-60 xl:w-64 shrink-0 py-2 justify-between overflow-y-auto kingdom-scroll">
        <div className="space-y-6">
          <div>
            <div className="flex items-center justify-between px-1 mb-3">
              <p className="text-xs font-semibold text-[#98A0B0]">Categories</p>
              <span className="font-mono-num text-[11px] text-[#6B7280]">
                {clips.length} clips
              </span>
            </div>
            <div className="space-y-1">
              {CATEGORIES.map((cat) => {
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onCategoryChange(cat)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 ${
                      selected
                        ? 'bg-[#14171F] text-white border border-[#E5A93C]/40'
                        : 'text-[#98A0B0] hover:text-white hover:bg-white/[0.04] border border-transparent'
                    }`}
                  >
                    <span>
                      {cat === 'All'
                        ? 'All Shorts'
                        : cat === 'Persian'
                          ? 'Persian · فارسی'
                          : cat}
                    </span>
                    {selected && <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C]" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-white/[0.08] pt-5 space-y-3">
            <p className="text-xs font-semibold text-[#98A0B0] px-1">Feed Order</p>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#0E1015] rounded-xl border border-white/[0.06]">
              {(
                [
                  { id: 'trending', label: 'Hot' },
                  { id: 'latest', label: 'New' },
                  { id: 'mostLiked', label: 'Top' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSortChange(s.id)}
                  className={`py-1.5 text-xs font-medium rounded-lg transition-colors ${
                    sortOrder === s.id
                      ? 'bg-[#E5A93C] text-[#07080A] font-semibold'
                      : 'text-[#98A0B0] hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAutoAdvance((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#0E1015] border border-white/[0.06] text-xs text-[#D1D5DB] hover:border-white/15 transition-colors"
            >
              <span>Auto-Advance</span>
              <span className={autoAdvance ? 'text-[#E5A93C] font-semibold' : 'text-[#6B7280]'}>
                {autoAdvance ? 'On' : 'Off'}
              </span>
            </button>
          </div>
        </div>

        {/* Spotlight Editorial Card */}
        <button
          type="button"
          onClick={onOpenDiscover}
          className="group relative mt-6 rounded-2xl overflow-hidden border border-white/10 text-left aspect-[16/10] shrink-0"
        >
          <img
            src={FEATURED_BACKDROP}
            alt="Highlights Spotlight"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-3.5">
            <p className="text-[11px] font-medium text-[#E5A93C]">Featured Collection</p>
            <p className="font-display text-sm font-bold text-white leading-tight mt-0.5">
              Explore Global Archive
            </p>
          </div>
        </button>
      </aside>

      {/* Center Vertical 9:16 Snap Stage */}
      <section className="relative flex-1 flex items-center justify-center min-w-0 h-full">
        {/* Mobile Floating Category Bar */}
        <div className="md:hidden absolute top-3 left-3 right-16 z-30 flex items-center gap-2 overflow-x-auto snap-feed-container">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            aria-label="Filter Shorts"
            className="min-h-[40px] px-3 flex items-center gap-1.5 rounded-full bg-black/70 border border-white/15 text-xs font-medium text-white shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#E5A93C]" />
            <span>{category === 'All' ? 'All' : category === 'Persian' ? 'فارسی' : category}</span>
          </button>
          <button
            type="button"
            onClick={() => onCategoryChange(category === 'Persian' ? 'All' : 'Persian')}
            className={`min-h-[40px] px-3.5 rounded-full border text-xs font-semibold shrink-0 transition-colors ${
              category === 'Persian'
                ? 'bg-[#E5A93C] border-[#E5A93C] text-[#07080A]'
                : 'bg-black/65 border-white/15 text-white'
            }`}
          >
            شورتس فارسی
          </button>
        </div>

        {mobileFiltersOpen && (
          <div className="md:hidden absolute top-14 left-3 right-3 z-30 p-3 rounded-2xl bg-[#0E1015]/95 border border-white/10 shadow-2xl space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    onCategoryChange(cat);
                    setMobileFiltersOpen(false);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                    category === cat
                      ? 'bg-[#E5A93C] text-[#07080A] font-semibold'
                      : 'bg-[#14171F] text-[#D1D5DB]'
                  }`}
                >
                  {cat === 'Persian' ? 'Persian · فارسی' : cat}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 pt-2 border-t border-white/10">
              {(['trending', 'latest', 'mostLiked'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    onSortChange(s);
                    setMobileFiltersOpen(false);
                  }}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-medium ${
                    sortOrder === s ? 'bg-white/15 text-white' : 'text-[#98A0B0]'
                  }`}
                >
                  {s === 'trending' ? 'Trending' : s === 'latest' ? 'Latest' : 'Most Liked'}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Viewport Box + Side Action Rail */}
        <div className="relative h-full w-full md:w-auto flex items-center justify-center gap-4">
          {/* 9:16 Frame Container */}
          <div className="relative h-full w-full md:w-auto md:aspect-[9/16] md:max-h-[840px] md:rounded-2xl overflow-hidden bg-[#07080A] md:border md:border-white/10 shadow-2xl">
            {/* DUAL PING-PONG VIDEO ENGINE SLOTS (Slot 0 & Slot 1 swap instantaneously with zero background playback) */}
            <div
              className={`pointer-events-none absolute inset-0 z-[5] overflow-hidden transition-opacity duration-100 ${
                showLiveVideo && activeSlot === 0 ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div
                ref={slot0HostRef}
                className="w-full h-full scale-[1.16] origin-center [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:border-0"
              />
            </div>
            <div
              className={`pointer-events-none absolute inset-0 z-[5] overflow-hidden transition-opacity duration-100 ${
                showLiveVideo && activeSlot === 1 ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div
                ref={slot1HostRef}
                className="w-full h-full scale-[1.16] origin-center [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:border-0"
              />
            </div>

            {/* 120FPS VIRTUALIZED POSTER SCROLL-SNAP TRACK + DIRECT GESTURES */}
            <div
              ref={scrollerRef}
              tabIndex={0}
              aria-label="Shorts vertical feed"
              onScroll={handleScrollerScroll}
              onPointerDown={handleGesturePointerDown}
              onPointerMove={handleGesturePointerMove}
              onPointerUp={endSpeedGesture}
              onPointerCancel={cancelSpeedGesture}
              onContextMenu={(e) => e.preventDefault()}
              className="snap-feed-container relative z-[12] h-full w-full overflow-y-scroll snap-y snap-mandatory overscroll-y-contain focus:outline-none select-none cursor-pointer"
              style={{
                WebkitOverflowScrolling: 'touch',
                touchAction: isSpeedScrubbing ? 'none' : 'pan-y',
                overflowAnchor: 'none',
              }}
            >
              {(() => {
                const bucket = Math.floor(activeIndex / 10) * 10;
                const startIdx = Math.max(0, bucket - 10);
                const endIdx = Math.min(clips.length - 1, bucket + 20);
                const hasMeasured = containerHeight > 0;
                const topSpacer = hasMeasured ? startIdx * containerHeight : 0;
                const bottomSpacer = hasMeasured
                  ? Math.max(0, clips.length - 1 - endIdx) * containerHeight
                  : 0;

                return (
                  <>
                    {topSpacer > 0 && (
                      <div
                        aria-hidden="true"
                        className="w-full shrink-0"
                        style={{ height: topSpacer }}
                      />
                    )}
                    {clips.slice(startIdx, endIdx + 1).map((clip, sliceOffset) => {
                      const idx = startIdx + sliceOffset;
                      const isCurrent = idx === activeIndex;
                      const posterVisible = !(isCurrent && showLiveVideo);
                      return (
                        <div
                          key={clip.youtubeId}
                          data-index={idx}
                          style={hasMeasured ? { height: containerHeight } : undefined}
                          className={`relative w-full ${
                            hasMeasured ? '' : 'h-full'
                          } snap-start snap-always shrink-0 overflow-hidden ${
                            posterVisible ? 'bg-[#07080A]' : 'bg-transparent'
                          }`}
                        >
                          <img
                            src={clip.thumbnailUrl}
                            alt={clip.title}
                            loading={isCurrent ? 'eager' : 'lazy'}
                            decoding="async"
                            referrerPolicy="no-referrer"
                            draggable={false}
                            onError={(e) => {
                              e.currentTarget.src = FALLBACK_POSTER;
                            }}
                            className={`w-full h-full object-cover transition-opacity duration-100 pointer-events-none ${
                              posterVisible ? 'opacity-100' : 'opacity-0'
                            }`}
                          />
                        </div>
                      );
                    })}
                    {bottomSpacer > 0 && (
                      <div
                        aria-hidden="true"
                        className="w-full shrink-0"
                        style={{ height: bottomSpacer }}
                      />
                    )}
                  </>
                );
              })()}
            </div>

            {/* Measured Bottom Scrim */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 z-15 bg-gradient-to-t from-black/95 via-black/55 to-transparent" />

            {/* Top Audio Toggle */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsMuted((m) => !m);
              }}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="absolute top-3.5 right-3.5 z-30 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-black/65 border border-white/15 text-white hover:bg-black/85 transition-colors"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#E5A93C]" />
              )}
            </button>

            {/* Hold & Drag-Right Speed Multiplier HUD */}
            {isSpeedScrubbing && (
              <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5">
                <div className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-black/85 border border-[#E5A93C]/60 shadow-xl">
                  <FastForward className="w-3.5 h-3.5 text-[#E5A93C]" />
                  <span className="font-mono-num text-xs font-bold text-white">
                    {playbackRate}x Speed
                  </span>
                </div>
                <div className="w-36 h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[#E5A93C] transition-[width] duration-75"
                    style={{ width: `${dragProgressPct}%` }}
                  />
                </div>
                <span className="text-[10px] font-medium text-[#D1D5DB] drop-shadow">
                  Drag right for faster playback
                </span>
              </div>
            )}

            {/* Paused Indicator */}
            {userPaused && !isScrolling && (
              <div className="pointer-events-none absolute inset-0 z-20 bg-black/25 flex items-center justify-center">
                <div className="w-16 h-16 rounded-full bg-black/70 border border-white/15 flex items-center justify-center">
                  <Play className="w-7 h-7 text-white fill-white ml-0.5" />
                </div>
              </div>
            )}

            {/* Transient Tap / Double-Tap Feedback */}
            {tapFeedback && !userPaused && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                <div
                  className={`flex items-center justify-center rounded-full ${
                    tapFeedback === 'like'
                      ? 'w-20 h-20 bg-[#E5A93C]/20 border border-[#E5A93C]/50 scale-110'
                      : 'w-16 h-16 bg-black/70 border border-white/15'
                  }`}
                >
                  {tapFeedback === 'like' && (
                    <Heart className="w-9 h-9 text-[#F5B731] fill-[#F5B731]" />
                  )}
                  {tapFeedback === 'play' && (
                    <Play className="w-7 h-7 text-white fill-white ml-0.5" />
                  )}
                  {tapFeedback === 'pause' && (
                    <Pause className="w-7 h-7 text-white fill-white" />
                  )}
                </div>
              </div>
            )}

            {/* Active Metadata Overlay (Exact Channel Avatar & Name) */}
            {activeClip && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 px-4 pr-16 md:pr-5">
                <div className="flex items-center gap-2.5 mb-2">
                  <img
                    src={
                      activeClip.creatorAvatarUrl ||
                      resolvedAvatars[activeClip.youtubeId] ||
                      DEFAULT_CREATOR_AVATAR
                    }
                    alt={activeClip.creatorName}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.src = DEFAULT_CREATOR_AVATAR;
                    }}
                    className="w-9 h-9 rounded-full object-cover border border-[#E5A93C]/70 bg-[#14171F]"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {activeClip.creatorName}
                    </p>
                    <p className="text-xs text-[#D1D5DB]/80 truncate">
                      {activeClip.creatorHandle}
                    </p>
                  </div>
                </div>

                <h2 className="font-display text-base font-bold text-white leading-snug line-clamp-2">
                  {activeClip.title}
                </h2>

                <div className="mt-1.5 flex items-center gap-2 text-xs text-[#D1D5DB]/90">
                  <span className="text-[#E5A93C] font-medium">
                    {activeClip.category === 'Persian' ? 'Persian · فارسی' : activeClip.category}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{activeClip.mapTag}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">
                    {formatCompactCount(activeClip.viewsCount)} views
                  </span>
                </div>
              </div>
            )}

            {/* Mobile Floating Right Interaction Rail (Single instance, zero scroll overhead) */}
            {activeClip && (
              <div className="md:hidden absolute right-2.5 bottom-5 z-30 flex flex-col items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => onToggleLike(activeClip)}
                  aria-label="Like Short"
                  className="flex flex-col items-center gap-1 min-w-[44px]"
                >
                  <span
                    className={`w-11 h-11 rounded-full flex items-center justify-center border transition-transform active:scale-90 ${
                      likedIds.has(activeClip.youtubeId)
                        ? 'bg-[#E5A93C]/25 border-[#E5A93C] text-[#F5B731]'
                        : 'bg-black/65 border-white/15 text-white'
                    }`}
                  >
                    <Heart
                      className={`w-5 h-5 ${
                        likedIds.has(activeClip.youtubeId) ? 'fill-[#F5B731]' : ''
                      }`}
                    />
                  </span>
                  <span className="font-mono-num text-[11px] font-medium text-white drop-shadow">
                    {formatCompactCount(activeClip.likesCount)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setMobileCommentsOpen(true)}
                  aria-label="Open comments"
                  className="flex flex-col items-center gap-1 min-w-[44px]"
                >
                  <span className="w-11 h-11 rounded-full flex items-center justify-center bg-black/65 border border-white/15 text-white active:scale-90 transition-transform">
                    <MessageSquare className="w-5 h-5" />
                  </span>
                  <span className="font-mono-num text-[11px] font-medium text-white drop-shadow">
                    {publicCommentsCount || formatCompactCount(activeClip.commentsCount)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleSave(activeClip)}
                  aria-label="Save Short"
                  className="flex flex-col items-center gap-1 min-w-[44px]"
                >
                  <span
                    className={`w-11 h-11 rounded-full flex items-center justify-center border transition-transform active:scale-90 ${
                      savedIds.has(activeClip.youtubeId)
                        ? 'bg-[#E5A93C]/25 border-[#E5A93C] text-[#F5B731]'
                        : 'bg-black/65 border-white/15 text-white'
                    }`}
                  >
                    <Bookmark
                      className={`w-5 h-5 ${
                        savedIds.has(activeClip.youtubeId) ? 'fill-[#F5B731]' : ''
                      }`}
                    />
                  </span>
                  <span className="font-mono-num text-[11px] font-medium text-white drop-shadow">
                    {formatCompactCount(activeClip.savesCount)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleShare(activeClip)}
                  aria-label="Share Short"
                  className="flex flex-col items-center gap-1 min-w-[44px]"
                >
                  <span className="w-11 h-11 rounded-full flex items-center justify-center bg-black/65 border border-white/15 text-white active:scale-90 transition-transform">
                    <Share2 className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] font-medium text-white drop-shadow">
                    {copiedId === activeClip.youtubeId ? 'Copied' : 'Share'}
                  </span>
                </button>
              </div>
            )}

            {/* Buffering / Playback Progress Bar */}
            {!showLiveVideo && !userPaused && !hasError ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-[3px] bg-white/10 overflow-hidden">
                <div className="h-full w-1/3 bg-[#E5A93C] animate-[loading-slide_0.9s_ease-in-out_infinite]" />
              </div>
            ) : (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-[3px] bg-white/15">
                <div
                  className="h-full bg-[#E5A93C] transition-[width] duration-150 ease-linear"
                  style={{ width: `${progress}%` }}
                />
              </div>
            )}
          </div>

          {/* Desktop Floating Action Column & Vertical Steppers */}
          {activeClip && (
            <div className="hidden md:flex flex-col items-center justify-between h-[min(840px,100%)] py-4 shrink-0">
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  disabled={activeIndex === 0}
                  onClick={() => scrollToSlide(activeIndex - 1)}
                  aria-label="Previous Short"
                  className="w-11 h-11 rounded-full bg-[#14171F] border border-white/10 flex items-center justify-center text-white hover:border-[#E5A93C] disabled:opacity-30 transition-colors cursor-pointer"
                >
                  <ChevronUp className="w-5 h-5" />
                </button>
                <span className="font-mono-num text-[11px] text-[#98A0B0]">
                  {String(activeIndex + 1).padStart(2, '0')}/
                  {String(clips.length).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  disabled={activeIndex >= clips.length - 1}
                  onClick={() => scrollToSlide(activeIndex + 1)}
                  aria-label="Next Short"
                  className="w-11 h-11 rounded-full bg-[#14171F] border border-white/10 flex items-center justify-center text-white hover:border-[#E5A93C] disabled:opacity-30 transition-colors cursor-pointer"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-col items-center gap-4">
                <button
                  type="button"
                  onClick={() => onToggleLike(activeClip)}
                  className="group flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span
                    className={`w-12 h-12 rounded-full flex items-center justify-center border transition-all duration-150 group-active:scale-90 ${
                      likedIds.has(activeClip.youtubeId)
                        ? 'bg-[#E5A93C]/15 border-[#E5A93C] text-[#F5B731]'
                        : 'bg-[#14171F] border-white/10 text-white hover:border-white/25'
                    }`}
                  >
                    <Heart
                      className={`w-5 h-5 ${
                        likedIds.has(activeClip.youtubeId) ? 'fill-[#F5B731]' : ''
                      }`}
                    />
                  </span>
                  <span className="font-mono-num text-xs text-[#D1D5DB]">
                    {formatCompactCount(activeClip.likesCount)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRightTab('comments');
                    setMobileCommentsOpen(true);
                  }}
                  className="group flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span className="w-12 h-12 rounded-full bg-[#14171F] border border-white/10 flex items-center justify-center text-white hover:border-white/25 transition-all duration-150 group-active:scale-90">
                    <MessageSquare className="w-5 h-5" />
                  </span>
                  <span className="font-mono-num text-xs text-[#D1D5DB]">
                    {publicCommentsCount || formatCompactCount(activeClip.commentsCount)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleSave(activeClip)}
                  className="group flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span
                    className={`w-12 h-12 rounded-full flex items-center justify-center border transition-all duration-150 group-active:scale-90 ${
                      savedIds.has(activeClip.youtubeId)
                        ? 'bg-[#E5A93C]/15 border-[#E5A93C] text-[#F5B731]'
                        : 'bg-[#14171F] border-white/10 text-white hover:border-white/25'
                    }`}
                  >
                    <Bookmark
                      className={`w-5 h-5 ${
                        savedIds.has(activeClip.youtubeId) ? 'fill-[#F5B731]' : ''
                      }`}
                    />
                  </span>
                  <span className="font-mono-num text-xs text-[#D1D5DB]">
                    {formatCompactCount(activeClip.savesCount)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleShare(activeClip)}
                  className="group flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span className="w-12 h-12 rounded-full bg-[#14171F] border border-white/10 flex items-center justify-center text-white hover:border-white/25 transition-all duration-150 group-active:scale-90">
                    <Share2 className="w-5 h-5" />
                  </span>
                  <span className="text-xs text-[#98A0B0]">
                    {copiedId === activeClip.youtubeId ? 'Copied' : 'Share'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Desktop Right Context, Comments & Queue Rail */}
      {activeClip && (
        <aside className="hidden xl:flex flex-col w-[360px] shrink-0 bg-[#0E1015] border border-white/[0.08] rounded-2xl overflow-hidden my-2">
          <div className="p-5 border-b border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-[#98A0B0]">
              <span className="text-[#E5A93C] font-semibold">
                {activeClip.category === 'Persian' ? 'Persian · فارسی' : activeClip.category}
              </span>
              <span aria-hidden="true">·</span>
              <span>{activeClip.mapTag}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                {formatCompactCount(activeClip.viewsCount)} views
              </span>
            </div>

            <h1 className="font-display text-lg font-bold text-white leading-snug">
              {activeClip.title}
            </h1>

            {activeClip.description && (
              <p className="text-xs text-[#98A0B0] leading-relaxed">
                {activeClip.description}
              </p>
            )}

            <div className="pt-1 flex items-center gap-3">
              <img
                src={
                  activeClip.creatorAvatarUrl ||
                  resolvedAvatars[activeClip.youtubeId] ||
                  DEFAULT_CREATOR_AVATAR
                }
                alt={activeClip.creatorName}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.src = DEFAULT_CREATOR_AVATAR;
                }}
                className="w-9 h-9 rounded-full object-cover border border-white/15 bg-[#14171F]"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {activeClip.creatorName}
                </p>
                <p className="text-xs text-[#98A0B0] truncate">{activeClip.creatorHandle}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 border-b border-white/[0.08] bg-[#0B0D11]">
            <button
              type="button"
              onClick={() => setRightTab('comments')}
              className={`py-2.5 text-xs font-semibold transition-colors ${
                rightTab === 'comments'
                  ? 'text-white border-b-2 border-[#E5A93C]'
                  : 'text-[#98A0B0] hover:text-white'
              }`}
            >
              Comments ({publicCommentsCount || activeClip.commentsCount})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('queue')}
              className={`py-2.5 text-xs font-semibold transition-colors ${
                rightTab === 'queue'
                  ? 'text-white border-b-2 border-[#E5A93C]'
                  : 'text-[#98A0B0] hover:text-white'
              }`}
            >
              Up Next ({clips.length})
            </button>
          </div>

          <div className="flex-1 min-h-0 flex flex-col">
            {rightTab === 'comments' ? (
              <CommentsPanel
                clip={activeClip}
                comments={comments}
                publicComments={publicComments}
                publicCommentsCount={publicCommentsCount}
                publicCommentsNextToken={publicCommentsNextToken}
                loading={commentsLoading}
                loadingMore={loadingMoreComments}
                user={user}
                onPostComment={onPostComment}
                onLoadMoreComments={onLoadMoreComments}
                onFetchReplies={onFetchCommentReplies}
                onSignIn={onSignIn}
              />
            ) : (
              <div className="flex-1 overflow-y-auto kingdom-scroll p-3 space-y-2">
                {(() => {
                  const qStart = Math.max(0, activeIndex - 5);
                  const qEnd = Math.min(clips.length, activeIndex + 55);
                  return clips.slice(qStart, qEnd).map((item, offset) => {
                    const idx = qStart + offset;
                    const isCurrent = idx === activeIndex;
                    return (
                      <button
                        key={item.youtubeId}
                        type="button"
                        onClick={() => scrollToSlide(idx)}
                        className={`w-full flex items-center gap-3 p-2 rounded-xl text-left transition-colors ${
                          isCurrent
                            ? 'bg-[#14171F] border border-[#E5A93C]/40'
                            : 'hover:bg-white/[0.04] border border-transparent'
                        }`}
                      >
                        <div className="relative w-12 aspect-[9/16] rounded-lg overflow-hidden bg-black shrink-0">
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              e.currentTarget.src = FALLBACK_POSTER;
                            }}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                            {item.title}
                          </p>
                          <p className="mt-1 text-[11px] text-[#98A0B0] truncate">
                            {item.creatorName} · {item.category}
                          </p>
                        </div>
                      </button>
                    );
                  });
                })()}
                {hasMore && (
                  <button
                    type="button"
                    onClick={onLoadMore}
                    disabled={loadingMore}
                    className="w-full py-2.5 text-xs font-semibold text-[#E5A93C] hover:underline"
                  >
                    {loadingMore ? 'Loading more Shorts...' : 'Load More Shorts'}
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Mobile Slide-Up Comments Sheet */}
      {mobileCommentsOpen && activeClip && (
        <div
          role="dialog"
          aria-modal="true"
          className="xl:hidden fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end"
          onClick={() => setMobileCommentsOpen(false)}
        >
          <div
            className="w-full h-[72dvh] bg-[#0E1015] border-t border-white/10 rounded-t-3xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <CommentsPanel
              clip={activeClip}
              comments={comments}
              publicComments={publicComments}
              publicCommentsCount={publicCommentsCount}
              publicCommentsNextToken={publicCommentsNextToken}
              loading={commentsLoading}
              loadingMore={loadingMoreComments}
              user={user}
              onPostComment={onPostComment}
              onLoadMoreComments={onLoadMoreComments}
              onFetchReplies={onFetchCommentReplies}
              onSignIn={onSignIn}
              onClose={() => setMobileCommentsOpen(false)}
              isSheet
            />
          </div>
        </div>
      )}
    </div>
  );
}
