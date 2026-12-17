export interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  loadVideoById: (
    videoId: string | { videoId: string; startSeconds?: number }
  ) => void;
  cueVideoById: (
    videoId: string | { videoId: string; startSeconds?: number }
  ) => void;
  setPlaybackRate: (suggestedRate: number) => void;
  getPlaybackRate: () => number;
  getAvailablePlaybackRates: () => number[];
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

export interface YTPlayerEvent {
  target: YTPlayer;
  data: number;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: YTPlayerEvent) => void;
        onStateChange?: (event: YTPlayerEvent) => void;
        onError?: (event: YTPlayerEvent) => void;
      };
    }
  ) => YTPlayer;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoadPromise: Promise<YTNamespace> | null = null;

export function loadYouTubeIframeAPI(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window is unavailable'));
  }
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) {
    return apiLoadPromise;
  }

  apiLoadPromise = new Promise<YTNamespace>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prevCallback) prevCallback();
      if (window.YT && window.YT.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('IFrame Player API unavailable'));
      }
    };

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        apiLoadPromise = null;
        reject(new Error('Failed to load player engine'));
      };
      document.head.appendChild(script);
    }

    // Fast 50ms check so preloaded head script resolves immediately
    const poll = window.setInterval(() => {
      if (window.YT && window.YT.Player) {
        window.clearInterval(poll);
        resolve(window.YT);
      }
    }, 50);

    window.setTimeout(() => {
      window.clearInterval(poll);
    }, 15000);
  });

  return apiLoadPromise;
}

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts an 11-character video ID from Shorts URLs, watch URLs, short links, or raw IDs.
 */
export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0];
      return seg && YOUTUBE_ID_REGEX.test(seg) ? seg : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return YOUTUBE_ID_REGEX.test(parts[1]) ? parts[1] : null;
      }
      const vParam = url.searchParams.get('v');
      if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
        return vParam;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export interface ClipOEmbedMeta {
  title: string;
  authorName: string;
  creatorHandle?: string;
  creatorAvatarUrl?: string;
  thumbnailUrl: string;
}

export async function fetchYouTubeOEmbed(videoId: string): Promise<ClipOEmbedMeta | null> {
  if (!YOUTUBE_ID_REGEX.test(videoId)) return null;

  // Prefer server-side metadata + channel avatar endpoint
  try {
    const serverRes = await fetch(`/api/shorts/meta?id=${encodeURIComponent(videoId)}`);
    if (serverRes.ok) {
      const data = (await serverRes.json()) as ClipOEmbedMeta;
      if (data && data.title) {
        return data;
      }
    }
  } catch {
    // fallback to direct oembed below
  }

  try {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/shorts/${videoId}`
    )}&format=json`;
    const res = await fetch(endpoint);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
    };
    return {
      title: (data.title || 'PUBG Mobile Short').slice(0, 140),
      authorName: (data.author_name || 'PUBG Mobile Creator').slice(0, 80),
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hq720.jpg`,
    };
  } catch {
    return null;
  }
}

export interface DiscoverResponse<T> {
  items: T[];
  page: number;
  nextPage: number;
  hasMore: boolean;
}

export async function fetchHarvestedShortsBatch<T>(
  category: string,
  page: number
): Promise<DiscoverResponse<T>> {
  try {
    const res = await fetch(
      `/api/shorts/discover?category=${encodeURIComponent(category)}&page=${page}`
    );
    if (!res.ok) {
      return { items: [], page, nextPage: page + 1, hasMore: false };
    }
    return (await res.json()) as DiscoverResponse<T>;
  } catch {
    return { items: [], page, nextPage: page + 1, hasMore: false };
  }
}

export interface CommentsPageResponse<T> {
  totalCountText: string | null;
  items: T[];
  nextToken: string | null;
}

export async function fetchPublicClipComments<T>(
  videoId: string,
  token?: string
): Promise<CommentsPageResponse<T>> {
  if (!YOUTUBE_ID_REGEX.test(videoId)) {
    return { totalCountText: null, items: [], nextToken: null };
  }
  try {
    const url = token
      ? `/api/shorts/comments?id=${encodeURIComponent(videoId)}&token=${encodeURIComponent(token)}`
      : `/api/shorts/comments?id=${encodeURIComponent(videoId)}`;
    const res = await fetch(url);
    if (!res.ok) {
      return { totalCountText: null, items: [], nextToken: null };
    }
    return (await res.json()) as CommentsPageResponse<T>;
  } catch {
    return { totalCountText: null, items: [], nextToken: null };
  }
}

export function formatCompactCount(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(count);
}
