import type { User } from 'firebase/auth';
import { Bookmark, Compass, Flame, Plus, PlaySquare, UserCheck } from 'lucide-react';
import type { AppView } from '../types/video';

const EMBLEM_SRC = '/src/assets/images/kingdom_pubg_emblem_1796502412775.jpg';

interface TopNavProps {
  activeView: AppView;
  user: User | null;
  onNavigate: (view: AppView) => void;
  onOpenSubmit: () => void;
  onAuthAction: () => void;
}

export function TopNav({
  activeView,
  user,
  onNavigate,
  onOpenSubmit,
  onAuthAction,
}: TopNavProps) {
  const firstName = user?.displayName?.split(' ')[0] || 'Account';

  return (
    <>
      {/* Desktop 3-Zone Top Bar Contract */}
      <header className="hidden md:flex sticky top-0 z-40 h-16 items-center justify-between gap-8 px-6 lg:px-10 bg-[#07080A]/90 backdrop-blur-xl border-b border-white/[0.08]">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('feed')}
          className="flex items-center gap-3 whitespace-nowrap shrink-0 text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93C] rounded-lg"
        >
          <img
            src={EMBLEM_SRC}
            alt="Kingdom PUBG emblem"
            className="w-8 h-8 rounded-lg object-cover border border-white/10"
          />
          <span className="font-display text-lg font-bold tracking-tight text-white group-hover:text-[#E5A93C] transition-colors">
            Kingdom PUBG
          </span>
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="flex items-center gap-7 text-sm font-medium">
          {(
            [
              { id: 'feed', label: 'For You' },
              { id: 'discover', label: 'Discover' },
              { id: 'trending', label: 'Trending' },
              { id: 'saved', label: 'Saved' },
            ] as const
          ).map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  isActive ? 'text-white' : 'text-[#98A0B0] hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-[#E5A93C]" />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onAuthAction}
            className="py-1 whitespace-nowrap shrink-0 text-[#98A0B0] hover:text-white transition-colors duration-150"
          >
            {user ? firstName : 'Sign In'}
          </button>
        </nav>

        {/* Zone 3: Single primary CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenSubmit}
            className="px-4 py-2 text-xs font-semibold tracking-wide rounded-lg bg-[#E5A93C] text-[#07080A] hover:bg-[#F5B731] active:scale-[0.98] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Submit Short
          </button>
        </div>
      </header>

      {/* Mobile Compact Header (<= 52px) */}
      <header className="md:hidden sticky top-0 z-40 h-[52px] flex items-center justify-between px-4 bg-[#07080A]/90 backdrop-blur-xl border-b border-white/[0.08]">
        <button
          type="button"
          onClick={() => onNavigate('feed')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
        >
          <img
            src={EMBLEM_SRC}
            alt="Kingdom PUBG emblem"
            className="w-7 h-7 rounded-md object-cover border border-white/10"
          />
          <span className="font-display text-base font-bold tracking-tight text-white">
            Kingdom PUBG
          </span>
        </button>

        <button
          type="button"
          onClick={onAuthAction}
          aria-label={user ? `Signed in as ${user.displayName}` : 'Sign in with Google'}
          className="min-h-[44px] px-3 flex items-center gap-1.5 text-xs font-medium text-[#E5A93C] whitespace-nowrap shrink-0"
        >
          <UserCheck className="w-4 h-4" />
          <span>{user ? firstName : 'Sign In'}</span>
        </button>
      </header>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (56px, total sticky <= 108px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#07080A]/95 backdrop-blur-xl border-t border-white/[0.08] grid grid-cols-4 items-center"
      >
        <button
          type="button"
          onClick={() => onNavigate('feed')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeView === 'feed' ? 'text-[#E5A93C]' : 'text-[#98A0B0]'
          }`}
        >
          <PlaySquare className="w-5 h-5" />
          <span className="text-[10px] font-medium">Feed</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('discover')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeView === 'discover' || activeView === 'trending'
              ? 'text-[#E5A93C]'
              : 'text-[#98A0B0]'
          }`}
        >
          <Compass className="w-5 h-5" />
          <span className="text-[10px] font-medium">Discover</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('saved')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeView === 'saved' ? 'text-[#E5A93C]' : 'text-[#98A0B0]'
          }`}
        >
          <Bookmark className="w-5 h-5" />
          <span className="text-[10px] font-medium">Saved</span>
        </button>

        <button
          type="button"
          onClick={onOpenSubmit}
          className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[#F4F5F7]"
        >
          <Plus className="w-5 h-5 text-[#E5A93C]" />
          <span className="text-[10px] font-medium">Submit</span>
        </button>
      </nav>
    </>
  );
}

// Keep Flame available if needed later without unused import lint errors
export { Flame };
