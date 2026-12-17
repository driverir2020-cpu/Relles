import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx >= 0 ? Number(process.argv[portArgIdx + 1]) : NaN;
const PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT || 3000);

type StoredCategory =
  | 'Persian'
  | 'Esports'
  | 'Clutches'
  | 'Sniper'
  | 'Updates'
  | 'Comedy'
  | 'Squads';

interface HarvestedShort {
  id: string;
  youtubeId: string;
  title: string;
  creatorName: string;
  creatorHandle: string;
  creatorAvatarUrl?: string;
  category: StoredCategory;
  mapTag: string;
  description: string;
  thumbnailUrl: string;
  status: 'published';
  featured: boolean;
  trendingScore: number;
  likesCount: number;
  savesCount: number;
  commentsCount: number;
  viewsCount: number;
  submittedByUid: string;
  createdAtMs: number;
  source: 'curated';
}

const QUERY_STREAMS: Record<StoredCategory, string[]> = {
  Persian: [
    'پابجی موبایل فارسی شورتس',
    'پابجی فارسی گیم پلی',
    'پابجی موبایل کلاچ فارسی',
    'پابجی موبایل اسنایپ فارسی',
    'پابجی موبایل خنده دار فارسی',
    'پابجی ایران شورتس',
    'پابجی موبایل تی دی ام فارسی',
    'پابجی فارسی ام فور یخی',
  ],
  Clutches: [
    'PUBG Mobile 1v4 clutch shorts',
    'PUBG Mobile squad wipe highlights shorts',
    'Feitz PUBG Mobile shorts',
    'Levinho PUBG Mobile shorts',
    'PUBG Mobile solo vs squad clutch shorts',
    'PUBG Mobile last zone clutch shorts',
  ],
  Sniper: [
    'PUBG Mobile AWM sniper headshot shorts',
    'PUBG Mobile M24 quickscope shorts',
    'PUBG Mobile AMR sniper shorts',
    'PUBG Mobile Kar98k montage shorts',
    'PUBG Mobile sniper highlights shorts',
  ],
  Esports: [
    'PUBG Mobile Esports PMGC shorts',
    'PUBG Mobile tournament clutch shorts',
    'Jonathan Gaming BGMI PUBG shorts',
    'Sevou PUBG Mobile shorts',
    'PUBG Mobile PMWC pro highlights shorts',
  ],
  Squads: [
    'PUBG Mobile Pochinki hotdrop shorts',
    'PUBG Mobile duo squad wipe shorts',
    'Tacaz PUBG Mobile shorts',
    'PUBG Mobile Livik rush shorts',
    'PUBG Mobile bridge camp wipe shorts',
  ],
  Comedy: [
    'PUBG Mobile funny moments shorts',
    'PUBG Mobile Victor funny shorts',
    'PUBG Mobile trolling random teammates shorts',
    'PUBG Mobile fails funny shorts',
  ],
  Updates: [
    'PUBG Mobile new update gameplay shorts',
    'PUBG Mobile X suit showcase shorts',
    'PUBG Mobile World of Wonder shorts',
    'PUBG Mobile glacier M416 upgrade shorts',
  ],
};

const ALL_CATEGORIES: StoredCategory[] = [
  'Persian',
  'Clutches',
  'Sniper',
  'Esports',
  'Squads',
  'Comedy',
  'Updates',
];

const MAPS_BY_CATEGORY: Record<StoredCategory, string[]> = {
  Persian: ['Erangel', 'Livik', 'Miramar', 'Sanhok'],
  Clutches: ['Erangel', 'Livik', 'Sanhok', 'Miramar'],
  Sniper: ['Miramar', 'Erangel', 'Vikendi'],
  Esports: ['PMGC Arena', 'Erangel', 'Miramar'],
  Squads: ['Erangel', 'Sanhok', 'Livik'],
  Comedy: ['Erangel', 'Livik', 'Sanhok'],
  Updates: ['World of Wonder', 'Erangel', 'Lobby Showcase'],
};

const PERSIAN_MODIFIERS = [
  '',
  'جديد',
  'حرفه ای',
  'گیم پلی',
  'ام فور',
  'هدشات',
  'تی دی ام',
  'فان',
  'ایران',
  'کلاچ',
  'ارنگل',
  'لیویک',
  'کاستوم',
  'سیزن جدید',
  '۴انگشتی',
  'تورنمومنت',
];

const GLOBAL_MODIFIERS = [
  '',
  '2025',
  '2026',
  '120fps',
  'ipad',
  'handcam',
  'montage',
  'highlights',
  'solo vs squad',
  'erangel',
  'livik',
  'miramar',
  'm416',
  'awm',
  'gyroscope',
  'pro player',
  'clutch',
  'headshot',
];

// In-memory caches to guarantee <5ms repeat responses & zero redundant avatar scrapes
const batchCache = new Map<string, { items: HarvestedShort[]; expiresAt: number }>();
const channelAvatarCache = new Map<string, string>();
const inFlightRequests = new Map<string, Promise<HarvestedShort[]>>();
const inFlightAvatars = new Map<string, Promise<string | undefined>>();
const avatarQueue: Array<{ url: string; resolve: (val: string | undefined) => void }> = [];
let activeAvatarWorkers = 0;
const seenIdsByCategory = new Map<string, Set<string>>();
const videoClientContextCache = new Map<string, { apiKey: string; clientVersion: string }>();
const commentsCache = new Map<
  string,
  {
    totalCountText: string | null;
    items: RealCommentItem[];
    nextToken: string | null;
    expiresAt: number;
  }
>();

interface RealCommentItem {
  id: string;
  authorName: string;
  authorAvatarUrl?: string;
  text: string;
  publishedTime: string;
  likesText: string;
  isPinned?: boolean;
  replyCount?: number;
  replyToken?: string;
}

function parseViewCount(accessibilityText: string): number {
  const m = accessibilityText.match(/([\d.,]+)\s*([KMB])?\s*views?/i);
  if (!m) return Math.floor(45000 + Math.random() * 420000);
  const num = Number.parseFloat(m[1].replace(/,/g, ''));
  if (Number.isNaN(num)) return 85000;
  const suffix = (m[2] || '').toUpperCase();
  if (suffix === 'M') return Math.round(num * 1_000_000);
  if (suffix === 'K') return Math.round(num * 1_000);
  if (suffix === 'B') return Math.round(num * 1_000_000_000);
  return Math.max(100, Math.round(num));
}

function cleanTitleFromAccessibility(text: string): string {
  const idx = text.search(/,\s*[\d.,]+\s*[KMB]?\s*views?/i);
  const raw = idx > 0 ? text.slice(0, idx) : text.replace(/\s*–\s*play Short$/i, '');
  return raw.trim().slice(0, 140) || 'PUBG Mobile Short';
}

async function fetchAvatarHtml(authorUrl: string): Promise<string | undefined> {
  try {
    const html = await fetch(authorUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(4000),
    }).then((r) => (r.ok ? r.text() : ''));
    if (!html) return undefined;

    const match = html.match(/https:\/\/yt3\.googleusercontent\.com\/(?:ytc\/)?[a-zA-Z0-9_-]+/);
    if (match) {
      const avatar = `${match[0]}=s176-c-k-c0x00ffffff-no-rj`;
      channelAvatarCache.set(authorUrl, avatar);
      return avatar;
    }
  } catch {
    // ignore timeout or channel scrape miss
  }
  return undefined;
}

function drainAvatarQueue() {
  while (activeAvatarWorkers < 3 && avatarQueue.length > 0) {
    const next = avatarQueue.shift();
    if (!next) break;
    activeAvatarWorkers += 1;
    void fetchAvatarHtml(next.url)
      .then((res) => next.resolve(res))
      .catch(() => next.resolve(undefined))
      .finally(() => {
        activeAvatarWorkers -= 1;
        drainAvatarQueue();
      });
  }
}

function resolveChannelAvatar(authorUrl: string, priority = false): Promise<string | undefined> {
  if (!authorUrl) return Promise.resolve(undefined);
  const cached = channelAvatarCache.get(authorUrl);
  if (cached) return Promise.resolve(cached);

  const existing = inFlightAvatars.get(authorUrl);
  if (existing) return existing;

  // Priority requests (/api/shorts/meta for active clip) run immediately without waiting in background queue
  if (priority) {
    const directJob = fetchAvatarHtml(authorUrl).finally(() => {
      inFlightAvatars.delete(authorUrl);
    });
    inFlightAvatars.set(authorUrl, directJob);
    return directJob;
  }

  if (avatarQueue.length >= 40) {
    return Promise.resolve(undefined);
  }

  const job = new Promise<string | undefined>((resolve) => {
    avatarQueue.push({ url: authorUrl, resolve });
    drainAvatarQueue();
  }).finally(() => {
    inFlightAvatars.delete(authorUrl);
  });

  inFlightAvatars.set(authorUrl, job);
  return job;
}

interface RawLockup {
  videoId: string;
  title: string;
  viewsCount: number;
}

function extractShortsFromHtml(html: string): RawLockup[] {
  const out: RawLockup[] = [];
  const seen = new Set<string>();
  const regex =
    /"shortsLockupViewModel":\{"entityId":"shorts-shelf-item-([a-zA-Z0-9_-]{11})","accessibilityText":"((?:[^"\\]|\\.)*)"/g;

  let m: RegExpExecArray | null = regex.exec(html);
  while (m !== null) {
    const videoId = m[1];
    if (!seen.has(videoId)) {
      seen.add(videoId);
      let decodedText = m[2];
      try {
        decodedText = JSON.parse(`"${m[2]}"`) as string;
      } catch {
        // keep raw
      }
      out.push({
        videoId,
        title: cleanTitleFromAccessibility(decodedText),
        viewsCount: parseViewCount(decodedText),
      });
    }
    m = regex.exec(html);
  }

  // Fallback videoId scan if shelf format differs
  if (out.length < 15) {
    const fallbackRegex = /"reelWatchEndpoint":\{"videoId":"([a-zA-Z0-9_-]{11})"/g;
    let fm: RegExpExecArray | null = fallbackRegex.exec(html);
    while (fm !== null) {
      const videoId = fm[1];
      if (!seen.has(videoId)) {
        seen.add(videoId);
        out.push({
          videoId,
          title: 'PUBG Mobile Highlight Short',
          viewsCount: Math.floor(60000 + Math.random() * 500000),
        });
      }
      fm = fallbackRegex.exec(html);
    }
  }

  return out;
}

function buildRotatedQuery(cat: StoredCategory, index: number): string {
  const streams = QUERY_STREAMS[cat];
  const baseQuery = streams[index % streams.length];
  const cycle = Math.floor(index / streams.length);
  if (cycle === 0) return baseQuery;

  const modifiers = cat === 'Persian' ? PERSIAN_MODIFIERS : GLOBAL_MODIFIERS;
  const mod = modifiers[cycle % modifiers.length];
  return mod ? `${baseQuery} ${mod}` : baseQuery;
}

async function fetchQueryStream(
  queryStr: string,
  category: StoredCategory,
  pageSeed: number,
  seenSet?: Set<string>
): Promise<HarvestedShort[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(queryStr)}&sp=EgIYAQ%3D%3D`;
  const html = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': category === 'Persian' ? 'fa,en;q=0.9' : 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(4000),
  }).then((r) => r.text());

  const extracted = extractShortsFromHtml(html);
  const filteredRaw = seenSet
    ? extracted.filter((r) => !seenSet.has(r.videoId))
    : extracted;
  const rawItems = (filteredRaw.length >= 8 ? filteredRaw : extracted).slice(0, 28);

  const now = Date.now();
  const mapList = MAPS_BY_CATEGORY[category];

  // Fetch exact creator name & avatar in parallel with strict 1.8s budget
  const enriched = await Promise.all(
    rawItems.map(async (raw, idx): Promise<HarvestedShort | null> => {
      try {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${raw.videoId}&format=json`,
          { signal: AbortSignal.timeout(1800) }
        );
        if (!oembedRes.ok) return null;
        const oembed = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
          author_url?: string;
        };

        const creatorName = (oembed.author_name || 'PUBG Creator').slice(0, 80);
        const authorUrl = oembed.author_url || '';
        const handleMatch = authorUrl.match(/youtube\.com\/(@[^/?#]+)/);
        const creatorHandle = handleMatch
          ? handleMatch[1].slice(0, 60)
          : `@${creatorName.replace(/\s+/g, '').slice(0, 40)}`;

        // Use cached avatar in 0ms; warm cold channel avatars asynchronously without blocking response
        const avatarUrl = channelAvatarCache.get(authorUrl);
        if (!avatarUrl && authorUrl) {
          void resolveChannelAvatar(authorUrl);
        }

        const views = raw.viewsCount;
        const likes = Math.max(120, Math.round(views * 0.048));
        const saves = Math.max(25, Math.round(views * 0.009));
        const comments = Math.max(12, Math.round(views * 0.0007));

        return {
          id: raw.videoId,
          youtubeId: raw.videoId,
          title: (oembed.title || raw.title).slice(0, 140),
          creatorName,
          creatorHandle,
          creatorAvatarUrl: avatarUrl,
          category,
          mapTag: mapList[(idx + pageSeed) % mapList.length],
          description: '',
          thumbnailUrl: `https://i.ytimg.com/vi/${raw.videoId}/hq720.jpg`,
          status: 'published',
          featured: false,
          trendingScore: Math.max(50, 900 - pageSeed * 32 - idx),
          likesCount: likes,
          savesCount: saves,
          commentsCount: comments,
          viewsCount: views,
          submittedByUid: 'kingdom_harvester',
          createdAtMs: now - (pageSeed * 30 + idx) * 60_000,
          source: 'curated',
        };
      } catch {
        return null;
      }
    })
  );

  return enriched.filter((item): item is HarvestedShort => item !== null);
}

function setBoundedCache<K, V>(map: Map<K, V>, key: K, val: V, maxSize: number) {
  if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, val);
}

async function harvestBatch(
  categoryParam: string,
  page: number,
  allowPrewarm = false
): Promise<HarvestedShort[]> {
  const cacheKey = `${categoryParam}:${page}`;
  const cached = batchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const existingPromise = inFlightRequests.get(cacheKey);
  if (existingPromise) return existingPromise;

  const job = (async () => {
    try {
      let seenSet = seenIdsByCategory.get(categoryParam);
      if (!seenSet) {
        seenSet = new Set<string>();
        seenIdsByCategory.set(categoryParam, seenSet);
      }

      let tasks: Array<{ query: string; cat: StoredCategory }> = [];

      if (categoryParam === 'All') {
        // Blend Persian + 2 Global streams per page, rotating modifiers for thousands of unique clips
        const catA = ALL_CATEGORIES[(page * 2) % ALL_CATEGORIES.length];
        const catB = ALL_CATEGORIES[(page * 2 + 1) % ALL_CATEGORIES.length];
        const catC = 'Persian' as const;
        const streamStep = Math.floor((page * 2) / ALL_CATEGORIES.length);
        tasks = [
          { query: buildRotatedQuery(catC, page), cat: catC },
          { query: buildRotatedQuery(catA, streamStep + page), cat: catA },
          ...(catB !== catC ? [{ query: buildRotatedQuery(catB, streamStep + page + 1), cat: catB }] : []),
        ];
      } else {
        const cat = ALL_CATEGORIES.includes(categoryParam as StoredCategory)
          ? (categoryParam as StoredCategory)
          : 'Clutches';
        const q1 = buildRotatedQuery(cat, page * 2);
        const q2 = buildRotatedQuery(cat, page * 2 + 1);
        tasks = [{ query: q1, cat }];
        if (q2 !== q1) tasks.push({ query: q2, cat });
      }

      const batches = await Promise.all(
        tasks.map((t) => fetchQueryStream(t.query, t.cat, page, seenSet))
      );

      const dedup = new Map<string, HarvestedShort>();
      for (const batch of batches) {
        for (const item of batch) {
          if (!dedup.has(item.youtubeId)) {
            dedup.set(item.youtubeId, item);
            seenSet.add(item.youtubeId);
          }
        }
      }

      // Cap memory growth of seenIdsByCategory
      if (seenSet.size > 6000) {
        seenSet.clear();
      }

      const items = Array.from(dedup.values());
      setBoundedCache(
        batchCache,
        cacheKey,
        {
          items,
          expiresAt: Date.now() + 1000 * 60 * 20,
        },
        60
      );

      // Pre-warm strictly ONE next page only when triggered by an active client request (no recursive cascade!)
      if (allowPrewarm && page + 1 < 120) {
        const nextPage = page + 1;
        const nextKey = `${categoryParam}:${nextPage}`;
        if (!batchCache.has(nextKey) && !inFlightRequests.has(nextKey)) {
          setTimeout(() => {
            void harvestBatch(categoryParam, nextPage, false);
          }, 400);
        }
      }

      return items;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, job);
  return job;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Continuous YouTube Shorts Harvester API (scales to thousands of unique PUBG clips)
  app.get('/api/shorts/discover', async (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category : 'All';
    const pageRaw = Number(req.query.page || 0);
    const page = Number.isFinite(pageRaw) && pageRaw >= 0 ? Math.min(200, Math.floor(pageRaw)) : 0;

    try {
      const items = await harvestBatch(category, page, true);
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.json({
        items,
        page,
        nextPage: page + 1,
        hasMore: true,
      });
    } catch {
      res.status(200).json({ items: [], page, nextPage: page + 1, hasMore: false });
    }
  });

  // Exact clip + channel avatar lookup for manual submissions
  app.get('/api/shorts/meta', async (req, res) => {
    const videoId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid video ID' });
      return;
    }
    try {
      const r = await fetch(
        `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
        { signal: AbortSignal.timeout(3000) }
      );
      if (!r.ok) {
        res.status(404).json({ error: 'Clip not found' });
        return;
      }
      const oembed = (await r.json()) as {
        title?: string;
        author_name?: string;
        author_url?: string;
      };
      const authorUrl = oembed.author_url || '';
      const handleMatch = authorUrl.match(/youtube\.com\/(@[^/?#]+)/);
      const avatarUrl = await resolveChannelAvatar(authorUrl, true);

      res.json({
        title: (oembed.title || 'PUBG Mobile Short').slice(0, 140),
        authorName: (oembed.author_name || 'PUBG Creator').slice(0, 80),
        creatorHandle: handleMatch ? handleMatch[1] : undefined,
        creatorAvatarUrl: avatarUrl,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hq720.jpg`,
      });
    } catch {
      res.status(500).json({ error: 'Metadata lookup failed' });
    }
  });

  // Real paginated comments & nested replies endpoint
  app.get('/api/shorts/comments', async (req, res) => {
    const videoId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    const tokenParam = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid video ID' });
      return;
    }

    // Fast path from 5-min cache for initial page
    if (!tokenParam) {
      const cached = commentsCache.get(videoId);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader('Cache-Control', 'public, max-age=120');
        res.json({
          totalCountText: cached.totalCountText,
          items: cached.items,
          nextToken: cached.nextToken,
        });
        return;
      }
    }

    try {
      let ctx = videoClientContextCache.get(videoId);
      let initialPanelToken: string | null = null;
      let totalCountText: string | null = null;

      if (!tokenParam || !ctx) {
        const html = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          signal: AbortSignal.timeout(4500),
        }).then((r) => (r.ok ? r.text() : ''));

        const keyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
        const verMatch = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
        if (keyMatch?.[1]) {
          ctx = {
            apiKey: keyMatch[1],
            clientVersion: verMatch?.[1] || '2.20261216.00.00',
          };
          videoClientContextCache.set(videoId, ctx);
        }

        if (!tokenParam && html) {
          const rawDataMatch = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
          if (rawDataMatch?.[1]) {
            try {
              const initialData = JSON.parse(rawDataMatch[1]) as {
                engagementPanels?: Array<{
                  engagementPanelSectionListRenderer?: {
                    panelIdentifier?: string;
                    header?: {
                      engagementPanelTitleHeaderRenderer?: {
                        contextualInfo?: { runs?: Array<{ text?: string }> };
                      };
                    };
                  };
                }>;
              };
              const cPanel = (initialData.engagementPanels || []).find(
                (p) =>
                  p.engagementPanelSectionListRenderer?.panelIdentifier ===
                  'engagement-panel-comments-section'
              );
              if (cPanel) {
                totalCountText =
                  cPanel.engagementPanelSectionListRenderer?.header
                    ?.engagementPanelTitleHeaderRenderer?.contextualInfo?.runs?.[0]?.text || null;
                const tokMatch = JSON.stringify(cPanel).match(
                  /"continuationCommand":\{"token":"([^"]+)"/
                );
                initialPanelToken = tokMatch?.[1] || null;
              }
            } catch {
              // ignore JSON parse failure
            }
          }
        }
      }

      const activeToken = tokenParam || initialPanelToken;
      if (!ctx || !activeToken) {
        res.json({ totalCountText, items: [], nextToken: null });
        return;
      }

      const nextRes = await fetch(
        `https://www.youtube.com/youtubei/v1/next?key=${encodeURIComponent(ctx.apiKey)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          },
          body: JSON.stringify({
            context: {
              client: {
                clientName: 'WEB',
                clientVersion: ctx.clientVersion,
              },
            },
            continuation: activeToken,
          }),
          signal: AbortSignal.timeout(4500),
        }
      );

      if (!nextRes.ok) {
        res.json({ totalCountText, items: [], nextToken: null });
        return;
      }

      interface CommentEntity {
        properties?: {
          commentId?: string;
          content?: { content?: string };
          publishedTime?: string;
        };
        author?: {
          displayName?: string;
          avatarThumbnailUrl?: string;
        };
        toolbar?: {
          likeCountNotliked?: string;
          likeCountLiked?: string;
        };
      }

      const payloadJson = (await nextRes.json()) as {
        frameworkUpdates?: {
          entityBatchUpdate?: {
            mutations?: Array<{
              payload?: {
                commentEntityPayload?: CommentEntity;
              };
            }>;
          };
        };
        onResponseReceivedEndpoints?: Array<{
          reloadContinuationItemsCommand?: { continuationItems?: Array<Record<string, unknown>> };
          appendContinuationItemsAction?: { continuationItems?: Array<Record<string, unknown>> };
        }>;
      };

      const entityMap = new Map<string, CommentEntity>();
      for (const mut of payloadJson.frameworkUpdates?.entityBatchUpdate?.mutations || []) {
        const ce = mut?.payload?.commentEntityPayload;
        const cid = ce?.properties?.commentId;
        if (cid && ce) {
          entityMap.set(cid, ce);
        }
      }

      const items: RealCommentItem[] = [];
      let nextToken: string | null = null;
      const seenCommentIds = new Set<string>();

      for (const ep of payloadJson.onResponseReceivedEndpoints || []) {
        const contItems =
          ep.reloadContinuationItemsCommand?.continuationItems ||
          ep.appendContinuationItemsAction?.continuationItems ||
          [];

        for (const entry of contItems) {
          const thread = entry.commentThreadRenderer as
            | {
                commentViewModel?: {
                  commentViewModel?: {
                    commentId?: string;
                    pinnedText?: unknown;
                  };
                };
                replies?: {
                  commentRepliesRenderer?: {
                    viewReplies?: {
                      buttonRenderer?: { text?: { runs?: Array<{ text?: string }> } };
                    };
                    contents?: Array<{
                      continuationItemRenderer?: {
                        continuationEndpoint?: { continuationCommand?: { token?: string } };
                      };
                    }>;
                  };
                };
              }
            | undefined;

          if (thread) {
            const vm = thread.commentViewModel?.commentViewModel;
            const cid = vm?.commentId;
            const entity = cid ? entityMap.get(cid) : undefined;
            if (cid && entity && !seenCommentIds.has(cid)) {
              seenCommentIds.add(cid);
              const replyLabel =
                thread.replies?.commentRepliesRenderer?.viewReplies?.buttonRenderer?.text
                  ?.runs?.[0]?.text || '';
              const replyMatch = replyLabel.match(/(\d+)/);
              const replyCount = replyMatch ? Number(replyMatch[1]) : 0;
              const replyToken =
                thread.replies?.commentRepliesRenderer?.contents?.[0]?.continuationItemRenderer
                  ?.continuationEndpoint?.continuationCommand?.token;

              items.push({
                id: cid,
                authorName: (entity.author?.displayName || 'Viewer').slice(0, 80),
                authorAvatarUrl: entity.author?.avatarThumbnailUrl,
                text: (entity.properties?.content?.content || '').trim(),
                publishedTime: entity.properties?.publishedTime || '',
                likesText: (
                  entity.toolbar?.likeCountNotliked ||
                  entity.toolbar?.likeCountLiked ||
                  ''
                ).trim(),
                isPinned: Boolean(vm?.pinnedText),
                replyCount: replyCount > 0 ? replyCount : undefined,
                replyToken,
              });
            }
            continue;
          }

          // Nested replies appear as direct commentViewModel entries
          const flatVm = entry.commentViewModel as { commentId?: string } | undefined;
          if (flatVm?.commentId) {
            const cid = flatVm.commentId;
            const entity = entityMap.get(cid);
            if (entity && !seenCommentIds.has(cid)) {
              seenCommentIds.add(cid);
              items.push({
                id: cid,
                authorName: (entity.author?.displayName || 'Viewer').slice(0, 80),
                authorAvatarUrl: entity.author?.avatarThumbnailUrl,
                text: (entity.properties?.content?.content || '').trim(),
                publishedTime: entity.properties?.publishedTime || '',
                likesText: (
                  entity.toolbar?.likeCountNotliked ||
                  entity.toolbar?.likeCountLiked ||
                  ''
                ).trim(),
              });
            }
            continue;
          }

          // Top-level pagination continuation token
          const cont = entry.continuationItemRenderer as
            | { continuationEndpoint?: { continuationCommand?: { token?: string } } }
            | undefined;
          const tok = cont?.continuationEndpoint?.continuationCommand?.token;
          if (tok) {
            nextToken = tok;
          }
        }
      }

      if (!tokenParam) {
        setBoundedCache(
          commentsCache,
          videoId,
          {
            totalCountText,
            items,
            nextToken,
            expiresAt: Date.now() + 1000 * 60 * 5,
          },
          80
        );
      }

      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json({ totalCountText, items, nextToken });
    } catch {
      res.json({ totalCountText: null, items: [], nextToken: null });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kingdom PUBG server running on http://0.0.0.0:${PORT}`);
    // Pre-warm ONLY page 0 of All + Persian (no cascade)
    setTimeout(() => {
      void harvestBatch('All', 0, false);
      void harvestBatch('Persian', 0, false);
    }, 300);
  });
}

void startServer();
