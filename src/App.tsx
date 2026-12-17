import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { LogOut, X } from 'lucide-react';
import { DiscoverHub } from './components/DiscoverHub';
import { SavedVault } from './components/SavedVault';
import { ShortsFeedStage } from './components/ShortsFeedStage';
import { SubmitShortModal } from './components/SubmitShortModal';
import { TopNav } from './components/TopNav';
import { CURATED_SHORTS } from './data/curatedShorts';
import { auth, googleProvider } from './firebase';
import { fetchHarvestedShortsBatch, fetchPublicClipComments } from './lib/youtubeApi';
import {
  checkUserLikedVideo,
  ensureUserProfile,
  fetchFirestoreVideosPage,
  fetchUserBookmarks,
  fetchVideoComments,
  postVideoComment,
  toggleBookmarkInFirestore,
  toggleLikeInFirestore,
} from './services/shortsService';
import type {
  AppView,
  ClipCategory,
  PublicComment,
  SavedBookmark,
  SortOrder,
  VideoClip,
  VideoComment,
} from './types/video';

const PAGE_SIZE = 12;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [activeView, setActiveView] = useState<AppView>('feed');
  const [category, setCategory] = useState<ClipCategory>('All');
  const [sortOrder, setSortOrder] = useState<SortOrder>('trending');

  const [firestoreClips, setFirestoreClips] = useState<VideoClip[]>([]);
  const [harvestedClips, setHarvestedClips] = useState<VideoClip[]>([]);
  const [lastCursor, setLastCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const harvestPagesRef = useRef<Record<string, number>>({});
  const harvestHasMoreRef = useRef<Record<string, boolean>>({});
  const harvestInFlightRef = useRef<Set<string>>(new Set());
  const [harvestHasMore, setHarvestHasMore] = useState<Record<string, boolean>>({});

  const [activeIndex, setActiveIndex] = useState(0);
  const [likedIds, setLikedIds] = useState<Set<string>>(() => new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());
  const [cloudBookmarks, setCloudBookmarks] = useState<SavedBookmark[]>([]);

  const [comments, setComments] = useState<VideoComment[]>([]);
  const [publicComments, setPublicComments] = useState<PublicComment[]>([]);
  const [publicCommentsCount, setPublicCommentsCount] = useState<string | null>(null);
  const [publicCommentsNextToken, setPublicCommentsNextToken] = useState<string | null>(null);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);

  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void ensureUserProfile(
          nextUser.uid,
          nextUser.displayName || nextUser.email?.split('@')[0] || 'Player'
        );
      }
    });
    return unsub;
  }, []);

  const harvestCategoryBatch = useCallback(async (targetCat: ClipCategory) => {
    if (harvestInFlightRef.current.has(targetCat)) return;
    if (harvestHasMoreRef.current[targetCat] === false) return;

    const nextPage = harvestPagesRef.current[targetCat] ?? 0;
    harvestInFlightRef.current.add(targetCat);
    try {
      const res = await fetchHarvestedShortsBatch<VideoClip>(targetCat, nextPage);
      if (res.items.length > 0) {
        setHarvestedClips((prev) => {
          const map = new Map(prev.map((c) => [c.youtubeId, c]));
          for (const item of res.items) {
            if (!map.has(item.youtubeId)) {
              map.set(item.youtubeId, item);
            }
          }
          return Array.from(map.values());
        });
      }
      harvestPagesRef.current[targetCat] = res.nextPage;
      harvestHasMoreRef.current[targetCat] = res.hasMore && res.nextPage < 120;
      setHarvestHasMore((prev) => ({
        ...prev,
        [targetCat]: harvestHasMoreRef.current[targetCat],
      }));
    } finally {
      harvestInFlightRef.current.delete(targetCat);
    }
  }, []);

  // Load initial Firestore page + warm initial All & Persian harvested batches
  const loadInitialPage = useCallback(async () => {
    const res = await fetchFirestoreVideosPage({
      category,
      sortOrder,
      cursor: null,
      pageSize: PAGE_SIZE,
    });
    setFirestoreClips(res.clips);
    setLastCursor(res.lastDoc);
    setHasMore(res.hasMore);
  }, [category, sortOrder]);

  useEffect(() => {
    void loadInitialPage();
  }, [loadInitialPage]);

  useEffect(() => {
    // Boot initial global & Persian harvest streams silently in background
    void harvestCategoryBatch('All');
    void harvestCategoryBatch('Persian');
  }, [harvestCategoryBatch]);

  useEffect(() => {
    if ((harvestPagesRef.current[category] ?? 0) === 0) {
      void harvestCategoryBatch(category);
    }
  }, [category, harvestCategoryBatch]);

  // Unified Load More: advances Firestore cursor AND harvests the next live YouTube Shorts batch
  const handleLoadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const tasks: Promise<unknown>[] = [];

      if (hasMore && lastCursor) {
        tasks.push(
          fetchFirestoreVideosPage({
            category,
            sortOrder,
            cursor: lastCursor,
            pageSize: PAGE_SIZE,
          }).then((res) => {
            setFirestoreClips((prev) => {
              const byId = new Map(prev.map((c) => [c.youtubeId, c]));
              for (const item of res.clips) {
                byId.set(item.youtubeId, item);
              }
              return Array.from(byId.values());
            });
            setLastCursor(res.lastDoc);
            setHasMore(res.hasMore);
          })
        );
      }

      if (harvestHasMoreRef.current[category] !== false) {
        tasks.push(harvestCategoryBatch(category));
      }

      await Promise.all(tasks);
    } finally {
      setLoadingMore(false);
    }
  }, [category, sortOrder, hasMore, lastCursor, loadingMore, harvestCategoryBatch]);

  // Load user's cloud bookmarks when authenticated
  useEffect(() => {
    if (!authReady || !user) {
      setCloudBookmarks([]);
      return;
    }
    let cancelled = false;
    fetchUserBookmarks(user.uid)
      .then((items) => {
        if (cancelled) return;
        setCloudBookmarks(items);
        setSavedIds((prev) => {
          const next = new Set(prev);
          items.forEach((b) => next.add(b.videoId));
          return next;
        });
      })
      .catch(() => {
        // handled inside service
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Merge curated + live harvested + Firestore catalog cleanly with O(1) duplicate prevention
  const visibleClips = useMemo(() => {
    const mergedMap = new Map<string, VideoClip>();
    for (const curated of CURATED_SHORTS) {
      mergedMap.set(curated.youtubeId, curated);
    }
    for (const harvested of harvestedClips) {
      if (!mergedMap.has(harvested.youtubeId)) {
        mergedMap.set(harvested.youtubeId, harvested);
      }
    }
    for (const stored of firestoreClips) {
      const existing = mergedMap.get(stored.youtubeId);
      mergedMap.set(
        stored.youtubeId,
        existing
          ? {
              ...stored,
              creatorAvatarUrl: stored.creatorAvatarUrl || existing.creatorAvatarUrl,
              likesCount: Math.max(stored.likesCount, existing.likesCount),
              viewsCount: Math.max(stored.viewsCount, existing.viewsCount),
              featured: stored.featured || existing.featured,
            }
          : stored
      );
    }

    let list = Array.from(mergedMap.values()).filter((c) => c.status === 'published');
    if (category !== 'All') {
      list = list.filter((c) => c.category === category);
    }

    list.sort((a, b) => {
      if (sortOrder === 'latest') return b.createdAtMs - a.createdAtMs;
      if (sortOrder === 'mostLiked') return b.likesCount - a.likesCount;
      return b.trendingScore - a.trendingScore;
    });

    return list;
  }, [firestoreClips, harvestedClips, category, sortOrder]);

  // Support ?clip= deep-link from Kingdom PUBG Share URLs
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const clipParam = params.get('clip');
    if (clipParam && visibleClips.length > 0) {
      const targetIdx = visibleClips.findIndex((c) => c.youtubeId === clipParam);
      if (targetIdx >= 0) {
        setActiveIndex(targetIdx);
        setActiveView('feed');
      }
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [visibleClips.length]);

  // Keep activeIndex in bounds when filter changes
  useEffect(() => {
    if (activeIndex >= visibleClips.length && visibleClips.length > 0) {
      setActiveIndex(0);
    }
  }, [visibleClips.length, activeIndex]);

  const activeClip = visibleClips[activeIndex] || null;

  // Debounced per-clip real + community comments and like status check
  useEffect(() => {
    if (!activeClip) {
      setComments([]);
      setPublicComments([]);
      setPublicCommentsCount(null);
      setPublicCommentsNextToken(null);
      return;
    }
    let cancelled = false;
    setCommentsLoading(true);
    setPublicComments([]);
    setPublicCommentsCount(null);
    setPublicCommentsNextToken(null);

    const timer = window.setTimeout(() => {
      Promise.all([
        fetchVideoComments(activeClip.youtubeId),
        fetchPublicClipComments<PublicComment>(activeClip.youtubeId),
      ])
        .then(([communityList, publicPage]) => {
          if (cancelled) return;
          setComments(communityList);
          setPublicComments(publicPage.items);
          setPublicCommentsCount(publicPage.totalCountText);
          setPublicCommentsNextToken(publicPage.nextToken);
        })
        .finally(() => {
          if (!cancelled) setCommentsLoading(false);
        });

      if (user) {
        checkUserLikedVideo(activeClip.youtubeId, user.uid)
          .then((liked) => {
            if (cancelled || !liked) return;
            setLikedIds((prev) => new Set(prev).add(activeClip.youtubeId));
          })
          .catch(() => {
            // ignore
          });
      }
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeClip?.youtubeId, user]);

  const handleLoadMoreComments = useCallback(async () => {
    if (!activeClip || !publicCommentsNextToken || loadingMoreComments) return;
    setLoadingMoreComments(true);
    const targetId = activeClip.youtubeId;
    try {
      const nextPage = await fetchPublicClipComments<PublicComment>(
        targetId,
        publicCommentsNextToken
      );
      setPublicComments((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const merged = [...prev];
        for (const item of nextPage.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
      setPublicCommentsNextToken(nextPage.nextToken);
    } finally {
      setLoadingMoreComments(false);
    }
  }, [activeClip, publicCommentsNextToken, loadingMoreComments]);

  const handleFetchCommentReplies = useCallback(
    async (replyToken: string): Promise<PublicComment[]> => {
      if (!activeClip) return [];
      const res = await fetchPublicClipComments<PublicComment>(activeClip.youtubeId, replyToken);
      return res.items;
    },
    [activeClip]
  );

  const handleSignIn = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in to Kingdom PUBG.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        showToast('Sign-in did not complete. Please allow popups and try again.');
      }
    }
  }, [showToast]);

  const handleAuthAction = useCallback(() => {
    if (user) {
      setAccountSheetOpen(true);
    } else {
      void handleSignIn();
    }
  }, [user, handleSignIn]);

  const handleSignOut = async () => {
    await signOut(auth);
    setAccountSheetOpen(false);
    setLikedIds(new Set());
    setSavedIds(new Set());
    showToast('Signed out.');
  };

  const updateClipMetricsLocally = useCallback(
    (youtubeId: string, updater: (clip: VideoClip) => VideoClip) => {
      setFirestoreClips((prev) => {
        const exists = prev.some((c) => c.youtubeId === youtubeId);
        if (exists) {
          return prev.map((c) => (c.youtubeId === youtubeId ? updater(c) : c));
        }
        const curated =
          CURATED_SHORTS.find((c) => c.youtubeId === youtubeId) ||
          harvestedClips.find((c) => c.youtubeId === youtubeId);
        return curated ? [updater(curated), ...prev] : prev;
      });
    },
    [harvestedClips]
  );

  const handleToggleLike = useCallback(
    async (clip: VideoClip) => {
      const currentlyLiked = likedIds.has(clip.youtubeId);
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (currentlyLiked) next.delete(clip.youtubeId);
        else next.add(clip.youtubeId);
        return next;
      });

      updateClipMetricsLocally(clip.youtubeId, (c) => ({
        ...c,
        likesCount: Math.max(0, c.likesCount + (currentlyLiked ? -1 : 1)),
      }));

      if (user) {
        try {
          await toggleLikeInFirestore(clip, user.uid, currentlyLiked);
        } catch {
          // revert on failure
          setLikedIds((prev) => {
            const next = new Set(prev);
            if (currentlyLiked) next.add(clip.youtubeId);
            else next.delete(clip.youtubeId);
            return next;
          });
        }
      }
    },
    [likedIds, updateClipMetricsLocally, user]
  );

  const handleToggleSave = useCallback(
    async (clip: VideoClip) => {
      const currentlySaved = savedIds.has(clip.youtubeId);
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (currentlySaved) next.delete(clip.youtubeId);
        else next.add(clip.youtubeId);
        return next;
      });

      updateClipMetricsLocally(clip.youtubeId, (c) => ({
        ...c,
        savesCount: Math.max(0, c.savesCount + (currentlySaved ? -1 : 1)),
      }));

      if (user) {
        try {
          await toggleBookmarkInFirestore(clip, user.uid, currentlySaved);
          const refreshed = await fetchUserBookmarks(user.uid);
          setCloudBookmarks(refreshed);
        } catch {
          setSavedIds((prev) => {
            const next = new Set(prev);
            if (currentlySaved) next.add(clip.youtubeId);
            else next.delete(clip.youtubeId);
            return next;
          });
        }
      } else {
        showToast(currentlySaved ? 'Removed from vault' : 'Saved locally — sign in to sync');
      }
    },
    [savedIds, updateClipMetricsLocally, user, showToast]
  );

  const handlePostComment = useCallback(
    async (body: string) => {
      if (!activeClip || !user) return;
      const authorName =
        user.displayName || user.email?.split('@')[0] || 'Kingdom Player';
      const created = await postVideoComment(activeClip, user.uid, authorName, body);
      setComments((prev) => [created, ...prev]);
      updateClipMetricsLocally(activeClip.youtubeId, (c) => ({
        ...c,
        commentsCount: c.commentsCount + 1,
      }));
    },
    [activeClip, user, updateClipMetricsLocally]
  );

  const handleSelectClipToPlay = useCallback(
    (clip: VideoClip) => {
      const idx = visibleClips.findIndex((c) => c.youtubeId === clip.youtubeId);
      if (idx >= 0) {
        setActiveIndex(idx);
      } else {
        setCategory('All');
        setActiveIndex(0);
      }
      setActiveView('feed');
    },
    [visibleClips]
  );

  const savedClips = useMemo(() => {
    const byId = new Map<string, VideoClip>();
    for (const c of visibleClips) byId.set(c.youtubeId, c);
    for (const c of CURATED_SHORTS) {
      if (!byId.has(c.youtubeId)) byId.set(c.youtubeId, c);
    }

    const result: VideoClip[] = [];
    const seen = new Set<string>();

    for (const id of savedIds) {
      const match = byId.get(id);
      if (match && !seen.has(id)) {
        result.push(match);
        seen.add(id);
      }
    }

    for (const bm of cloudBookmarks) {
      if (!seen.has(bm.videoId) && savedIds.has(bm.videoId)) {
        result.push({
          id: bm.videoId,
          youtubeId: bm.videoId,
          title: bm.title,
          creatorName: bm.creatorName,
          creatorHandle: `@${bm.creatorName.replace(/\s+/g, '')}`,
          category: bm.category,
          mapTag: 'Erangel',
          description: '',
          thumbnailUrl: bm.thumbnailUrl,
          status: 'published',
          featured: false,
          trendingScore: 500,
          likesCount: 0,
          savesCount: 1,
          commentsCount: 0,
          viewsCount: 0,
          submittedByUid: user?.uid || '',
          createdAtMs: bm.createdAtMs,
          source: 'firestore',
        });
        seen.add(bm.videoId);
      }
    }

    return result;
  }, [savedIds, cloudBookmarks, visibleClips, user]);

  const isAdmin = Boolean(
    user?.emailVerified && user?.email === 'driver.ir2020@gmail.com'
  );

  return (
    <div className="min-h-screen bg-[#07080A] text-[#F4F5F7] flex flex-col">
      <TopNav
        activeView={activeView}
        user={user}
        onNavigate={(view) => setActiveView(view)}
        onOpenSubmit={() => setSubmitModalOpen(true)}
        onAuthAction={handleAuthAction}
      />

      {activeView === 'feed' && (
        <ShortsFeedStage
          clips={visibleClips}
          activeIndex={activeIndex}
          category={category}
          sortOrder={sortOrder}
          likedIds={likedIds}
          savedIds={savedIds}
          user={user}
          comments={comments}
          publicComments={publicComments}
          publicCommentsCount={publicCommentsCount}
          publicCommentsNextToken={publicCommentsNextToken}
          commentsLoading={commentsLoading}
          loadingMoreComments={loadingMoreComments}
          hasMore={hasMore || (harvestHasMore[category] ?? true)}
          loadingMore={loadingMore}
          onSelectIndex={setActiveIndex}
          onCategoryChange={(cat) => {
            setCategory(cat);
            setActiveIndex(0);
          }}
          onSortChange={(sort) => {
            setSortOrder(sort);
            setActiveIndex(0);
          }}
          onToggleLike={(clip) => void handleToggleLike(clip)}
          onToggleSave={(clip) => void handleToggleSave(clip)}
          onPostComment={handlePostComment}
          onLoadMoreComments={() => void handleLoadMoreComments()}
          onFetchCommentReplies={handleFetchCommentReplies}
          onLoadMore={() => void handleLoadMore()}
          onOpenDiscover={() => setActiveView('discover')}
          onSignIn={() => void handleSignIn()}
        />
      )}

      {(activeView === 'discover' || activeView === 'trending') && (
        <DiscoverHub
          clips={visibleClips}
          mode={activeView}
          category={category}
          sortOrder={sortOrder}
          hasMore={hasMore || (harvestHasMore[category] ?? true)}
          loadingMore={loadingMore}
          onCategoryChange={setCategory}
          onSortChange={setSortOrder}
          onSelectClip={handleSelectClipToPlay}
          onLoadMore={() => void handleLoadMore()}
        />
      )}

      {activeView === 'saved' && (
        <SavedVault
          savedClips={savedClips}
          user={user}
          onSelectClip={handleSelectClipToPlay}
          onUnsaveClip={(clip) => void handleToggleSave(clip)}
          onSignIn={() => void handleSignIn()}
          onBrowseFeed={() => setActiveView('feed')}
        />
      )}

      <SubmitShortModal
        isOpen={submitModalOpen}
        user={user}
        isAdmin={isAdmin}
        firestoreCount={firestoreClips.length}
        onClose={() => setSubmitModalOpen(false)}
        onSignIn={() => void handleSignIn()}
        onClipCreated={(created) => {
          setFirestoreClips((prev) => [created, ...prev]);
          setCategory('All');
          setSortOrder('latest');
          setActiveIndex(0);
          setActiveView('feed');
          showToast('Short published to Kingdom PUBG.');
        }}
        onJumpToClip={handleSelectClipToPlay}
        onCatalogSynced={() => void loadInitialPage()}
      />

      {/* Account Drawer Modal */}
      {accountSheetOpen && user && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setAccountSheetOpen(false)}
        >
          <div
            className="max-w-sm w-full bg-[#0E1015] border border-white/10 rounded-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Account</h2>
              <button
                type="button"
                onClick={() => setAccountSheetOpen(false)}
                aria-label="Close account modal"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#98A0B0] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">
                {user.displayName || 'Kingdom Member'}
              </p>
              <p className="text-xs text-[#98A0B0]">{user.email}</p>
            </div>

            <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#14171F] border border-white/10 text-xs font-semibold text-white hover:border-red-400/50 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccountSheetOpen(false);
                  setActiveView('saved');
                }}
                className="text-xs font-semibold text-[#E5A93C] hover:underline"
              >
                View Saved Vault
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Transient Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#14171F] border border-[#E5A93C]/40 text-xs font-medium text-white shadow-xl"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
