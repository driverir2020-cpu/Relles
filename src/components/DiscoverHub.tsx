import { useMemo, useState } from 'react';
import { Flame, Play, Search } from 'lucide-react';
import { formatCompactCount } from '../lib/youtubeApi';
import type { ClipCategory, SortOrder, VideoClip } from '../types/video';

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
const FALLBACK_POSTER = '/src/assets/images/poster_clutch_fallback_1796502412902.jpg';

interface DiscoverHubProps {
  clips: VideoClip[];
  mode: 'discover' | 'trending';
  category: ClipCategory;
  sortOrder: SortOrder;
  hasMore: boolean;
  loadingMore: boolean;
  onCategoryChange: (cat: ClipCategory) => void;
  onSortChange: (sort: SortOrder) => void;
  onSelectClip: (clip: VideoClip) => void;
  onLoadMore: () => void;
}

export function DiscoverHub({
  clips,
  mode,
  category,
  sortOrder,
  hasMore,
  loadingMore,
  onCategoryChange,
  onSortChange,
  onSelectClip,
  onLoadMore,
}: DiscoverHubProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const featuredClip = useMemo(
    () => clips.find((c) => c.featured) || clips[0] || null,
    [clips]
  );

  const filteredClips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = mode === 'trending'
      ? [...clips].sort((a, b) => b.trendingScore - a.trendingScore)
      : clips;

    if (!q) return base;
    return base.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.creatorName.toLowerCase().includes(q) ||
        c.mapTag.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }, [clips, mode, searchQuery]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-14 space-y-10">
      {/* Split-Screen Editorial Hero Showcase */}
      {featuredClip && (
        <section className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0E1015] items-stretch">
          <div className="lg:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 text-xs text-[#98A0B0]">
                <span className="text-[#E5A93C] font-semibold">
                  {mode === 'trending' ? 'Trending Global Reel' : 'Featured Highlight'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{featuredClip.category}</span>
                <span aria-hidden="true">·</span>
                <span>{featuredClip.mapTag}</span>
              </div>

              <h1
                className="mt-3 font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-white leading-tight"
                style={{ textWrap: 'balance' }}
              >
                {featuredClip.title}
              </h1>

              <p className="mt-3 text-sm text-[#98A0B0] leading-relaxed max-w-xl">
                {featuredClip.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/[0.08]">
              <div className="flex items-center gap-4 text-xs text-[#D1D5DB]">
                <span className="font-semibold text-white">{featuredClip.creatorName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  {formatCompactCount(featuredClip.viewsCount)} views
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  {formatCompactCount(featuredClip.likesCount)} likes
                </span>
              </div>

              <button
                type="button"
                onClick={() => onSelectClip(featuredClip)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#07080A] text-xs font-semibold hover:bg-[#F5B731] active:scale-[0.98] transition-all cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-[#07080A]" />
                <span>Watch Featured Short</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 relative min-h-[240px] lg:min-h-[340px]">
            <img
              src={FEATURED_BACKDROP}
              alt={featuredClip.title}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0E1015] via-[#0E1015]/25 to-transparent lg:block hidden" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0E1015]/80 via-transparent to-transparent lg:hidden" />
          </div>
        </section>
      )}

      {/* Search & Category Controls */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {mode === 'trending' && <Flame className="w-5 h-5 text-[#E5A93C]" />}
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              {mode === 'trending' ? 'Trending PUBG Mobile Shorts' : 'Discover Vertical Clips'}
            </h2>
            <span aria-hidden="true" className="text-[#6B7280]">·</span>
            <span className="font-mono-num text-xs font-medium text-[#98A0B0]">
              {filteredClips.length} Clips
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, creator, map..."
                className="w-full h-10 pl-10 pr-4 text-sm bg-[#0E1015] border border-white/10 rounded-lg text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5A93C]"
              />
            </div>

            <select
              aria-label="Sort Shorts"
              value={sortOrder}
              onChange={(e) => onSortChange(e.target.value as SortOrder)}
              className="h-10 px-3 text-xs font-medium bg-[#0E1015] border border-white/10 rounded-lg text-white focus:outline-none focus:border-[#E5A93C]"
            >
              <option value="trending">Sort: Trending</option>
              <option value="latest">Sort: Latest</option>
              <option value="mostLiked">Sort: Most Liked</option>
            </select>
          </div>
        </div>

        {/* Interactive Category Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto snap-feed-container pb-1">
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onCategoryChange(cat)}
                className={`px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#E5A93C] text-[#07080A] font-semibold'
                    : 'bg-[#0E1015] border border-white/[0.08] text-[#98A0B0] hover:text-white hover:border-white/20'
                }`}
              >
                {cat === 'All'
                  ? 'All Shorts'
                  : cat === 'Persian'
                    ? 'Persian · فارسی'
                    : cat}
              </button>
            );
          })}
        </div>
      </section>

      {/* Portrait 9:16 Grid */}
      {filteredClips.length === 0 ? (
        <div className="py-16 text-center rounded-2xl bg-[#0E1015] border border-white/[0.08]">
          <p className="font-display text-lg font-semibold text-white">No matching Shorts found</p>
          <p className="mt-1 text-sm text-[#98A0B0]">
            Try clearing your search query or selecting another category.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
          {filteredClips.map((clip, index) => (
            <button
              key={clip.youtubeId}
              type="button"
              onClick={() => onSelectClip(clip)}
              className="group text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93C] rounded-2xl cursor-pointer"
            >
              <div className="relative aspect-[9/16] rounded-2xl overflow-hidden bg-[#0E1015] border border-white/[0.08]">
                <img
                  src={clip.thumbnailUrl}
                  alt={clip.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_POSTER;
                  }}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                />

                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />

                {mode === 'trending' && index < 3 && (
                  <span className="absolute top-3 left-3 font-mono-num text-xs font-bold text-[#F5B731] bg-black/75 backdrop-blur-md px-2 py-0.5 rounded">
                    #{index + 1}
                  </span>
                )}

                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  <span className="w-12 h-12 rounded-full bg-[#E5A93C] text-[#07080A] flex items-center justify-center shadow-lg">
                    <Play className="w-5 h-5 fill-[#07080A] ml-0.5" />
                  </span>
                </div>

                <div className="absolute inset-x-0 bottom-0 p-3.5">
                  <p className="text-[11px] font-medium text-[#E5A93C]">
                    {clip.category} · {clip.mapTag}
                  </p>
                  <h3 className="mt-1 font-display text-sm font-bold text-white leading-snug line-clamp-2">
                    {clip.title}
                  </h3>
                  <p className="mt-1.5 text-[11px] text-[#D1D5DB]/80 truncate">
                    {clip.creatorName} ·{' '}
                    <span className="font-mono-num">{formatCompactCount(clip.viewsCount)}</span>
                  </p>
                </div>
              </div>
            </button>
          ))}
        </section>
      )}

      {hasMore && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="px-6 py-3 rounded-xl bg-[#0E1015] border border-white/15 text-xs font-semibold text-white hover:border-[#E5A93C] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {loadingMore ? 'Loading Next Batch...' : 'Load More Shorts'}
          </button>
        </div>
      )}
    </main>
  );
}
