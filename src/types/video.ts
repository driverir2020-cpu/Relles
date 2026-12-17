export type ClipCategory =
  | 'All'
  | 'Persian'
  | 'Esports'
  | 'Clutches'
  | 'Sniper'
  | 'Updates'
  | 'Comedy'
  | 'Squads';

export type StoredCategory = Exclude<ClipCategory, 'All'>;

export type SortOrder = 'trending' | 'latest' | 'mostLiked';

export type AppView = 'feed' | 'discover' | 'trending' | 'saved';

export interface VideoClip {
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
  status: 'published' | 'hidden';
  featured: boolean;
  trendingScore: number;
  likesCount: number;
  savesCount: number;
  commentsCount: number;
  viewsCount: number;
  submittedByUid: string;
  createdAtMs: number;
  source: 'firestore' | 'curated';
}

export interface VideoComment {
  id: string;
  videoId: string;
  authorUid: string;
  authorName: string;
  body: string;
  status: 'visible' | 'removed';
  createdAtMs: number;
}

export interface SavedBookmark {
  videoId: string;
  title: string;
  creatorName: string;
  category: StoredCategory;
  thumbnailUrl: string;
  createdAtMs: number;
}

export interface PublicComment {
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

