import type { User } from 'firebase/auth';
import { Bookmark, Play, Trash2 } from 'lucide-react';
import { formatCompactCount } from '../lib/youtubeApi';
import type { VideoClip } from '../types/video';

const FALLBACK_POSTER = '/src/assets/images/poster_clutch_fallback_1796502412902.jpg';

interface SavedVaultProps {
  savedClips: VideoClip[];
  user: User | null;
  onSelectClip: (clip: VideoClip) => void;
  onUnsaveClip: (clip: VideoClip) => void;
  onSignIn: () => void;
  onBrowseFeed: () => void;
}

export function SavedVault({
  savedClips,
  user,
  onSelectClip,
  onUnsaveClip,
  onSignIn,
  onBrowseFeed,
}: SavedVaultProps) {
  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-14 space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Saved Shorts Vault
          </h1>
          <p className="mt-1 text-sm text-[#98A0B0]">
            {user
              ? `Synced to your Kingdom PUBG account (${savedClips.length} saved)`
              : 'Bookmark clutches and esports plays to build your personal reel.'}
          </p>
        </div>

        {!user && (
          <button
            type="button"
            onClick={onSignIn}
            className="px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#07080A] text-xs font-semibold hover:bg-[#F5B731] transition-colors self-start sm:self-auto"
          >
            Sign In to Sync Cloud Vault
          </button>
        )}
      </header>

      {savedClips.length === 0 ? (
        <div className="py-20 px-6 text-center rounded-2xl bg-[#0E1015] border border-white/[0.08]">
          <Bookmark className="w-8 h-8 text-[#E5A93C] mx-auto" />
          <h2 className="mt-4 font-display text-xl font-bold text-white">
            Your vault is empty
          </h2>
          <p className="mt-2 text-sm text-[#98A0B0] max-w-md mx-auto">
            Tap the bookmark icon while watching any PUBG Mobile Short to save it here for instant replay.
          </p>
          <button
            type="button"
            onClick={onBrowseFeed}
            className="mt-6 px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#07080A] text-xs font-semibold hover:bg-[#F5B731] transition-colors"
          >
            Watch Shorts Feed
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
          {savedClips.map((clip) => (
            <div
              key={clip.youtubeId}
              className="group relative aspect-[9/16] rounded-2xl overflow-hidden bg-[#0E1015] border border-white/[0.08]"
            >
              <button
                type="button"
                onClick={() => onSelectClip(clip)}
                className="w-full h-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93C]"
              >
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
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />

                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="w-11 h-11 rounded-full bg-[#E5A93C] text-[#07080A] flex items-center justify-center shadow-lg">
                    <Play className="w-5 h-5 fill-[#07080A] ml-0.5" />
                  </span>
                </div>

                <div className="absolute inset-x-0 bottom-0 p-3.5">
                  <p className="text-[11px] font-medium text-[#E5A93C]">{clip.category}</p>
                  <h3 className="mt-1 font-display text-sm font-bold text-white leading-snug line-clamp-2">
                    {clip.title}
                  </h3>
                  <p className="mt-1 text-[11px] text-[#D1D5DB]/80 truncate">
                    {clip.creatorName} ·{' '}
                    <span className="font-mono-num">{formatCompactCount(clip.viewsCount)}</span>
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onUnsaveClip(clip)}
                aria-label={`Remove ${clip.title} from saved`}
                className="absolute top-2.5 right-2.5 z-10 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white hover:text-red-400 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
