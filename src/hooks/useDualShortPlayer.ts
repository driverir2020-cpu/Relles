import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { loadYouTubeIframeAPI, type YTPlayer } from '../lib/youtubeApi';

interface UseDualShortPlayerOptions {
  slot0HostRef: RefObject<HTMLDivElement | null>;
  slot1HostRef: RefObject<HTMLDivElement | null>;
  videoId: string | null;
  nextVideoId: string | null;
  isScrolling: boolean;
  isMuted: boolean;
  autoAdvance: boolean;
  playbackRate: number;
  onEnded: () => void;
}

export function useDualShortPlayer({
  slot0HostRef,
  slot1HostRef,
  videoId,
  nextVideoId,
  isScrolling,
  isMuted,
  autoAdvance,
  playbackRate,
  onEnded,
}: UseDualShortPlayerOptions) {
  const playersRef = useRef<[YTPlayer | null, YTPlayer | null]>([null, null]);
  const slotReadyRef = useRef<[boolean, boolean]>([false, false]);
  const slotLoadedIdsRef = useRef<[string | null, string | null]>([null, null]);
  const activeSlotRef = useRef<0 | 1>(0);

  const videoIdRef = useRef<string | null>(videoId);
  const nextVideoIdRef = useRef<string | null>(nextVideoId);
  const isScrollingRef = useRef(isScrolling);
  const isMutedRef = useRef(isMuted);
  const autoAdvanceRef = useRef(autoAdvance);
  const playbackRateRef = useRef(playbackRate);
  const userPausedRef = useRef(false);
  const onEndedRef = useRef(onEnded);

  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
  const [slotsBooted, setSlotsBooted] = useState<[boolean, boolean]>([false, false]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoVisible, setVideoVisible] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [hasError, setHasError] = useState(false);
  const [availableRates, setAvailableRates] = useState<number[]>([1, 1.25, 1.5, 1.75, 2]);

  videoIdRef.current = videoId;
  nextVideoIdRef.current = nextVideoId;
  isScrollingRef.current = isScrolling;
  isMutedRef.current = isMuted;
  autoAdvanceRef.current = autoAdvance;
  playbackRateRef.current = playbackRate;
  onEndedRef.current = onEnded;

  // Helper: pre-cue next clip silently on the standby slot (never plays in background)
  const preCueStandby = useCallback((candidateNextId: string | null) => {
    const active = activeSlotRef.current;
    const standby: 0 | 1 = active === 0 ? 1 : 0;
    const standbyPlayer = playersRef.current[standby];
    if (
      !candidateNextId ||
      candidateNextId === videoIdRef.current ||
      !slotReadyRef.current[standby] ||
      !standbyPlayer
    ) {
      return;
    }
    if (slotLoadedIdsRef.current[standby] === candidateNextId) return;

    slotLoadedIdsRef.current[standby] = candidateNextId;
    try {
      standbyPlayer.mute();
      standbyPlayer.cueVideoById({ videoId: candidateNextId, startSeconds: 0 });
    } catch {
      // ignore pre-cue error
    }
  }, []);

  // Boot dual stationary YT.Players once on mount for ping-pong zero-lag transitions
  useEffect(() => {
    const host0 = slot0HostRef.current;
    const host1 = slot1HostRef.current;
    const initialId = videoIdRef.current;
    if (!host0 || !host1 || !initialId) return;

    let cancelled = false;
    const hosts: [HTMLDivElement, HTMLDivElement] = [host0, host1];

    const createSlotPlayer = (
      YT: Awaited<ReturnType<typeof loadYouTubeIframeAPI>>,
      slot: 0 | 1,
      bootVideoId: string,
      autoplay: 0 | 1
    ) => {
      const host = hosts[slot];
      const el = document.createElement('div');
      el.className = 'w-full h-full';
      host.innerHTML = '';
      host.appendChild(el);
      slotLoadedIdsRef.current[slot] = bootVideoId;

      const player = new YT.Player(el, {
        videoId: bootVideoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay,
          controls: 0,
          disablekb: 1,
          enablejsapi: 1,
          fs: 0,
          iv_load_policy: 3,
          loop: 0,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (event) => {
            if (cancelled) return;
            playersRef.current[slot] = event.target;
            slotReadyRef.current[slot] = true;
            setSlotsBooted((prev) =>
              slot === 0 ? [true, prev[1]] : [prev[0], true]
            );

            if (slot !== activeSlotRef.current) {
              // Strictly mute & keep standby paused
              try {
                event.target.mute();
                event.target.pauseVideo();
                const upcoming = nextVideoIdRef.current;
                if (upcoming && upcoming !== slotLoadedIdsRef.current[slot]) {
                  slotLoadedIdsRef.current[slot] = upcoming;
                  event.target.cueVideoById({ videoId: upcoming, startSeconds: 0 });
                }
              } catch {
                // ignore
              }
              return;
            }

            if (isMutedRef.current) {
              event.target.mute();
            } else {
              event.target.unMute();
            }

            try {
              const rates = event.target.getAvailablePlaybackRates?.();
              if (Array.isArray(rates) && rates.length > 0) {
                setAvailableRates(rates);
              }
            } catch {
              // keep default rates
            }

            const targetId = videoIdRef.current;
            if (targetId && targetId !== slotLoadedIdsRef.current[slot]) {
              slotLoadedIdsRef.current[slot] = targetId;
              event.target.loadVideoById({ videoId: targetId, startSeconds: 0 });
            } else if (!isScrollingRef.current && !userPausedRef.current) {
              event.target.playVideo();
            }
          },
          onStateChange: (event) => {
            if (cancelled) return;
            const state = event.data;

            // Strict guard: standby slot must NEVER play in background
            if (slot !== activeSlotRef.current) {
              if (state === YT.PlayerState.PLAYING || state === YT.PlayerState.BUFFERING) {
                try {
                  event.target.mute();
                  event.target.pauseVideo();
                } catch {
                  // ignore
                }
              }
              return;
            }

            if (state === YT.PlayerState.PLAYING) {
              setIsPlaying(true);
              setHasError(false);
              userPausedRef.current = false;
              setUserPaused(false);
              try {
                const rates = event.target.getAvailablePlaybackRates?.();
                if (Array.isArray(rates) && rates.length > 0) {
                  setAvailableRates(rates);
                }
                if (playbackRateRef.current !== 1) {
                  event.target.setPlaybackRate(playbackRateRef.current);
                }
              } catch {
                // ignore
              }
              window.setTimeout(() => {
                if (!cancelled && slot === activeSlotRef.current && !isScrollingRef.current) {
                  setVideoVisible(true);
                  preCueStandby(nextVideoIdRef.current);
                }
              }, 75);
            } else if (state === YT.PlayerState.PAUSED) {
              setIsPlaying(false);
            } else if (state === YT.PlayerState.ENDED) {
              setIsPlaying(false);
              if (autoAdvanceRef.current) {
                onEndedRef.current();
              } else {
                event.target.seekTo(0, true);
                event.target.playVideo();
              }
            }
          },
          onError: (event) => {
            if (cancelled) return;
            // If standby pre-cue fails, discard standby cache silently without disturbing current playback
            if (slot !== activeSlotRef.current) {
              slotLoadedIdsRef.current[slot] = null;
              return;
            }
            console.warn('Player error:', event.data, videoIdRef.current);
            setHasError(true);
            setVideoVisible(false);
            window.setTimeout(() => {
              if (!cancelled && slot === activeSlotRef.current) {
                onEndedRef.current();
              }
            }, 450);
          },
        },
      });

      playersRef.current[slot] = player;
    };

    loadYouTubeIframeAPI()
      .then((YT) => {
        if (cancelled) return;
        // Boot primary active slot immediately
        createSlotPlayer(YT, 0, initialId, 1);

        // Stagger standby slot boot by 120ms so primary slot gets full network bandwidth first
        window.setTimeout(() => {
          if (cancelled) return;
          const standbyBootId = nextVideoIdRef.current || initialId;
          createSlotPlayer(YT, 1, standbyBootId, 0);
        }, 120);
      })
      .catch(() => {
        if (!cancelled) setHasError(true);
      });

    return () => {
      cancelled = true;
      slotReadyRef.current = [false, false];
      slotLoadedIdsRef.current = [null, null];
      setSlotsBooted([false, false]);
      setIsPlaying(false);
      setVideoVisible(false);

      for (const s of [0, 1] as const) {
        const p = playersRef.current[s];
        if (p) {
          try {
            p.destroy();
          } catch {
            // ignore
          }
          playersRef.current[s] = null;
        }
        hosts[s].innerHTML = '';
      }
    };
  }, [slot0HostRef, slot1HostRef, preCueStandby]);

  // Ping-pong switch between pre-cued standby slot and active slot
  useEffect(() => {
    const currSlot = activeSlotRef.current;
    const otherSlot: 0 | 1 = currSlot === 0 ? 1 : 0;
    const currPlayer = playersRef.current[currSlot];
    const otherPlayer = playersRef.current[otherSlot];

    if (!videoId) return;

    if (isScrolling) {
      setVideoVisible(false);
      for (const s of [0, 1] as const) {
        const p = playersRef.current[s];
        if (p && slotReadyRef.current[s]) {
          try {
            p.pauseVideo();
          } catch {
            // ignore
          }
        }
      }
      return;
    }

    // Already loaded on active slot -> resume if not user-paused
    if (slotLoadedIdsRef.current[currSlot] === videoId) {
      if (currPlayer && slotReadyRef.current[currSlot] && !userPausedRef.current) {
        try {
          if (isMutedRef.current) currPlayer.mute();
          else currPlayer.unMute();
          currPlayer.playVideo();
        } catch {
          // ignore
        }
      }
      return;
    }

    // Pause old active slot immediately before swap/load
    if (currPlayer && slotReadyRef.current[currSlot]) {
      try {
        currPlayer.mute();
        currPlayer.pauseVideo();
      } catch {
        // ignore
      }
    }

    userPausedRef.current = false;
    setUserPaused(false);
    setVideoVisible(false);
    setHasError(false);
    setProgress(0);

    // FAST PATH: Pre-cued hit on standby slot! Swap slots and trigger instant playVideo()
    if (
      otherPlayer &&
      slotReadyRef.current[otherSlot] &&
      slotLoadedIdsRef.current[otherSlot] === videoId
    ) {
      activeSlotRef.current = otherSlot;
      setActiveSlot(otherSlot);
      try {
        if (isMutedRef.current) otherPlayer.mute();
        else otherPlayer.unMute();
        otherPlayer.setPlaybackRate(playbackRateRef.current);
        otherPlayer.playVideo();
      } catch {
        // fallback if play fails
      }
      return;
    }

    // FALLBACK PATH: Load directly into whichever slot is ready
    const targetSlot: 0 | 1 = slotReadyRef.current[currSlot]
      ? currSlot
      : slotReadyRef.current[otherSlot]
        ? otherSlot
        : currSlot;
    const targetPlayer = playersRef.current[targetSlot];

    if (targetSlot !== currSlot) {
      activeSlotRef.current = targetSlot;
      setActiveSlot(targetSlot);
    }

    if (targetPlayer && slotReadyRef.current[targetSlot]) {
      slotLoadedIdsRef.current[targetSlot] = videoId;
      try {
        if (isMutedRef.current) targetPlayer.mute();
        else targetPlayer.unMute();
        targetPlayer.loadVideoById({ videoId, startSeconds: 0 });
      } catch {
        // ignore
      }
    }
  }, [videoId, isScrolling, slotsBooted]);

  // Keep standby slot pre-cued whenever nextVideoId changes
  useEffect(() => {
    if (!isScrolling && isPlaying) {
      preCueStandby(nextVideoId);
    }
  }, [nextVideoId, isScrolling, isPlaying, preCueStandby]);

  // Instant mute sync for active slot (standby stays muted)
  useEffect(() => {
    const active = activeSlotRef.current;
    const standby: 0 | 1 = active === 0 ? 1 : 0;
    const pActive = playersRef.current[active];
    const pStandby = playersRef.current[standby];
    try {
      if (pStandby && slotReadyRef.current[standby]) pStandby.mute();
      if (pActive && slotReadyRef.current[active]) {
        if (isMuted) pActive.mute();
        else pActive.unMute();
      }
    } catch {
      // ignore
    }
  }, [isMuted, activeSlot, slotsBooted]);

  // Instant playback rate sync (1x or Hold + Drag-Right 1.25x-2x)
  useEffect(() => {
    const active = activeSlotRef.current;
    const p = playersRef.current[active];
    if (!p || !slotReadyRef.current[active]) return;
    try {
      p.setPlaybackRate(playbackRate);
    } catch {
      // ignore
    }
  }, [playbackRate, activeSlot]);

  // Auto-pause when tab hidden
  useEffect(() => {
    const onVis = () => {
      const active = activeSlotRef.current;
      const p = playersRef.current[active];
      if (!p || !slotReadyRef.current[active]) return;
      try {
        if (document.visibilityState === 'hidden') {
          p.pauseVideo();
        } else if (
          document.visibilityState === 'visible' &&
          !userPausedRef.current &&
          !isScrollingRef.current
        ) {
          p.playVideo();
        }
      } catch {
        // ignore
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Progress bar sampler for active slot
  useEffect(() => {
    if (!isPlaying || isScrolling) return;
    const timer = window.setInterval(() => {
      const active = activeSlotRef.current;
      const p = playersRef.current[active];
      if (!p || !slotReadyRef.current[active]) return;
      try {
        const cur = p.getCurrentTime();
        const dur = p.getDuration();
        if (dur > 0) {
          setProgress(Math.min(100, (cur / dur) * 100));
        }
      } catch {
        // ignore
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [isPlaying, isScrolling, activeSlot]);

  const togglePlayPause = useCallback((): 'play' | 'pause' | null => {
    const active = activeSlotRef.current;
    const p = playersRef.current[active];
    if (!p || !slotReadyRef.current[active]) return null;
    try {
      if (isPlaying) {
        p.pauseVideo();
        userPausedRef.current = true;
        setUserPaused(true);
        return 'pause';
      }
      userPausedRef.current = false;
      setUserPaused(false);
      p.playVideo();
      return 'play';
    } catch {
      return null;
    }
  }, [isPlaying]);

  return {
    activeSlot,
    isPlaying,
    videoVisible,
    userPaused,
    progress,
    hasError,
    availableRates,
    togglePlayPause,
  };
}
