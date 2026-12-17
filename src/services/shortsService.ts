import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { CURATED_SHORTS } from '../data/curatedShorts';
import type {
  ClipCategory,
  SavedBookmark,
  SortOrder,
  StoredCategory,
  VideoClip,
  VideoComment,
} from '../types/video';

const VALID_CATEGORIES: StoredCategory[] = [
  'Persian',
  'Esports',
  'Clutches',
  'Sniper',
  'Updates',
  'Comedy',
  'Squads',
];

function sanitizeCategory(cat: unknown): StoredCategory {
  return VALID_CATEGORIES.includes(cat as StoredCategory)
    ? (cat as StoredCategory)
    : 'Clutches';
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function docToVideoClip(snap: QueryDocumentSnapshot<DocumentData>): VideoClip {
  const d = snap.data();
  const ytId = typeof d.youtubeId === 'string' ? d.youtubeId : snap.id;
  return {
    id: snap.id,
    youtubeId: ytId,
    title: String(d.title || 'PUBG Mobile Short').slice(0, 140),
    creatorName: String(d.creatorName || 'Creator').slice(0, 80),
    creatorHandle: String(d.creatorHandle || '@PUBGMOBILE').slice(0, 60),
    category: sanitizeCategory(d.category),
    mapTag: String(d.mapTag || 'Erangel').slice(0, 40),
    description: String(d.description || '').slice(0, 500),
    thumbnailUrl: String(
      d.thumbnailUrl || `https://i.ytimg.com/vi/${ytId}/hq2.jpg`
    ).slice(0, 300),
    status: d.status === 'hidden' ? 'hidden' : 'published',
    featured: Boolean(d.featured),
    trendingScore: Number(d.trendingScore || 0),
    likesCount: Number(d.likesCount || 0),
    savesCount: Number(d.savesCount || 0),
    commentsCount: Number(d.commentsCount || 0),
    viewsCount: Number(d.viewsCount || 0),
    submittedByUid: String(d.submittedByUid || ''),
    createdAtMs: toMillis(d.createdAt),
    source: 'firestore',
  };
}

export interface PaginatedVideosResult {
  clips: VideoClip[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

export async function fetchFirestoreVideosPage(options: {
  category: ClipCategory;
  sortOrder: SortOrder;
  cursor: QueryDocumentSnapshot<DocumentData> | null;
  pageSize?: number;
}): Promise<PaginatedVideosResult> {
  const { category, sortOrder, cursor, pageSize = 12 } = options;
  const sortField =
    sortOrder === 'latest'
      ? 'createdAt'
      : sortOrder === 'mostLiked'
        ? 'likesCount'
        : 'trendingScore';

  const videosCol = collection(db, 'videos');

  const runQuery = async (withCategoryFilter: boolean) => {
    const constraints = [
      where('status', '==', 'published'),
      ...(withCategoryFilter && category !== 'All'
        ? [where('category', '==', category)]
        : []),
      orderBy(sortField, 'desc'),
      orderBy(documentId()),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(pageSize),
    ];
    return getDocs(query(videosCol, ...constraints));
  };

  try {
    let snap;
    try {
      snap = await runQuery(category !== 'All');
    } catch (err) {
      // Fallback if composite index for (status, category, sortField) is not provisioned yet
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('index') || msg.includes('failed-precondition')) {
        snap = await runQuery(false);
      } else {
        throw err;
      }
    }

    let clips = snap.docs.map(docToVideoClip);
    if (category !== 'All') {
      clips = clips.filter((c) => c.category === category);
    }

    return {
      clips,
      lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (error) {
    // Allow graceful fallback if Firestore is temporarily unreachable during offline preview
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.LIST, 'videos');
    }
    return { clips: [], lastDoc: null, hasMore: false };
  }
}

export async function checkDuplicateClip(youtubeId: string): Promise<VideoClip | null> {
  const path = `videos/${youtubeId}`;
  try {
    const ref = doc(db, 'videos', youtubeId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return docToVideoClip(snap as QueryDocumentSnapshot<DocumentData>);
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  const curatedMatch = CURATED_SHORTS.find((c) => c.youtubeId === youtubeId);
  return curatedMatch || null;
}

export interface SubmitClipInput {
  youtubeId: string;
  title: string;
  creatorName: string;
  creatorHandle: string;
  category: StoredCategory;
  mapTag: string;
  description: string;
  uid: string;
  isAdmin: boolean;
}

export async function submitShortClip(input: SubmitClipInput): Promise<VideoClip> {
  const path = `videos/${input.youtubeId}`;
  const docRef = doc(db, 'videos', input.youtubeId);

  // Enforce duplicate prevention before write
  const existing = await getDoc(docRef);
  if (existing.exists()) {
    throw new Error('DUPLICATE_CLIP');
  }

  const cleanHandle = input.creatorHandle.trim().startsWith('@')
    ? input.creatorHandle.trim()
    : `@${input.creatorHandle.trim()}`;

  const payload = {
    youtubeId: input.youtubeId,
    title: input.title.trim().slice(0, 140),
    creatorName: input.creatorName.trim().slice(0, 80),
    creatorHandle: cleanHandle.slice(0, 60),
    category: sanitizeCategory(input.category),
    mapTag: (input.mapTag.trim() || 'Erangel').slice(0, 40),
    description: input.description.trim().slice(0, 500),
    thumbnailUrl: `https://i.ytimg.com/vi/${input.youtubeId}/hq720.jpg`.slice(0, 300),
    status: 'published' as const,
    featured: false,
    trendingScore: 700,
    likesCount: 0,
    savesCount: 0,
    commentsCount: 0,
    viewsCount: 1,
    submittedByUid: input.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: input.youtubeId,
    youtubeId: input.youtubeId,
    title: payload.title,
    creatorName: payload.creatorName,
    creatorHandle: payload.creatorHandle,
    category: payload.category,
    mapTag: payload.mapTag,
    description: payload.description,
    thumbnailUrl: payload.thumbnailUrl,
    status: 'published',
    featured: false,
    trendingScore: payload.trendingScore,
    likesCount: 0,
    savesCount: 0,
    commentsCount: 0,
    viewsCount: 1,
    submittedByUid: input.uid,
    createdAtMs: Date.now(),
    source: 'firestore',
  };
}

/**
 * Ensures a curated clip exists in Firestore before attaching relational likes/bookmarks/comments.
 */
async function ensureVideoDocumentInFirestore(clip: VideoClip, uid: string): Promise<void> {
  const videoRef = doc(db, 'videos', clip.youtubeId);
  const snap = await getDoc(videoRef);
  if (snap.exists()) return;

  try {
    await setDoc(videoRef, {
      youtubeId: clip.youtubeId,
      title: clip.title.slice(0, 140),
      creatorName: clip.creatorName.slice(0, 80),
      creatorHandle: clip.creatorHandle.slice(0, 60),
      category: clip.category,
      mapTag: clip.mapTag.slice(0, 40),
      description: clip.description.slice(0, 500),
      thumbnailUrl: clip.thumbnailUrl.slice(0, 300),
      status: 'published',
      featured: false,
      trendingScore: clip.trendingScore,
      likesCount: 0,
      savesCount: 0,
      commentsCount: 0,
      viewsCount: clip.viewsCount,
      submittedByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `videos/${clip.youtubeId}`);
  }
}

export async function toggleLikeInFirestore(
  clip: VideoClip,
  uid: string,
  currentlyLiked: boolean
): Promise<boolean> {
  await ensureVideoDocumentInFirestore(clip, uid);

  const videoRef = doc(db, 'videos', clip.youtubeId);
  const likeRef = doc(db, 'videos', clip.youtubeId, 'likes', uid);

  const latestSnap = await getDoc(videoRef);
  const latestData = latestSnap.data();
  const currentLikes = Number(latestData?.likesCount || 0);
  const currentScore = Number(latestData?.trendingScore || clip.trendingScore);

  const likeSnap = await getDoc(likeRef);
  const alreadyLikedInDb = likeSnap.exists();

  const batch = writeBatch(db);

  if (currentlyLiked && alreadyLikedInDb && currentLikes > 0) {
    batch.delete(likeRef);
    batch.update(videoRef, {
      likesCount: currentLikes - 1,
      trendingScore: Math.max(0, currentScore - 2),
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      return false;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `videos/${clip.youtubeId}/likes/${uid}`);
    }
  } else if (!alreadyLikedInDb) {
    batch.set(likeRef, {
      userId: uid,
      videoId: clip.youtubeId,
      createdAt: serverTimestamp(),
    });
    batch.update(videoRef, {
      likesCount: currentLikes + 1,
      trendingScore: currentScore + 2,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `videos/${clip.youtubeId}/likes/${uid}`);
    }
  }

  return alreadyLikedInDb;
}

export async function toggleBookmarkInFirestore(
  clip: VideoClip,
  uid: string,
  currentlySaved: boolean
): Promise<boolean> {
  await ensureVideoDocumentInFirestore(clip, uid);

  const videoRef = doc(db, 'videos', clip.youtubeId);
  const bookmarkRef = doc(db, 'users', uid, 'bookmarks', clip.youtubeId);

  const latestSnap = await getDoc(videoRef);
  const latestData = latestSnap.data();
  const currentSaves = Number(latestData?.savesCount || 0);
  const currentScore = Number(latestData?.trendingScore || clip.trendingScore);

  const bmSnap = await getDoc(bookmarkRef);
  const alreadySavedInDb = bmSnap.exists();

  const batch = writeBatch(db);

  if (currentlySaved && alreadySavedInDb && currentSaves > 0) {
    batch.delete(bookmarkRef);
    batch.update(videoRef, {
      savesCount: currentSaves - 1,
      trendingScore: Math.max(0, currentScore - 3),
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      return false;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/bookmarks/${clip.youtubeId}`);
    }
  } else if (!alreadySavedInDb) {
    batch.set(bookmarkRef, {
      userId: uid,
      videoId: clip.youtubeId,
      title: clip.title.slice(0, 140),
      creatorName: clip.creatorName.slice(0, 80),
      category: clip.category,
      thumbnailUrl: clip.thumbnailUrl.slice(0, 300),
      createdAt: serverTimestamp(),
    });
    batch.update(videoRef, {
      savesCount: currentSaves + 1,
      trendingScore: currentScore + 3,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/bookmarks/${clip.youtubeId}`);
    }
  }

  return alreadySavedInDb;
}

export async function fetchUserBookmarks(uid: string): Promise<SavedBookmark[]> {
  const path = `users/${uid}/bookmarks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'bookmarks'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        videoId: String(d.videoId || docSnap.id),
        title: String(d.title || 'Saved Short'),
        creatorName: String(d.creatorName || 'Creator'),
        category: sanitizeCategory(d.category),
        thumbnailUrl: String(d.thumbnailUrl || ''),
        createdAtMs: toMillis(d.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function checkUserLikedVideo(videoId: string, uid: string): Promise<boolean> {
  const path = `videos/${videoId}/likes/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'videos', videoId, 'likes', uid));
    return snap.exists();
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.GET, path);
    }
    return false;
  }
}

export async function fetchVideoComments(videoId: string): Promise<VideoComment[]> {
  const path = `videos/${videoId}/comments`;
  try {
    const q = query(
      collection(db, 'videos', videoId, 'comments'),
      where('status', '==', 'visible'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        videoId: String(d.videoId || videoId),
        authorUid: String(d.authorUid || ''),
        authorName: String(d.authorName || 'Player'),
        body: String(d.body || ''),
        status: 'visible',
        createdAtMs: toMillis(d.createdAt),
      };
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
    return [];
  }
}

export async function postVideoComment(
  clip: VideoClip,
  uid: string,
  authorName: string,
  body: string
): Promise<VideoComment> {
  await ensureVideoDocumentInFirestore(clip, uid);

  const commentId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const videoRef = doc(db, 'videos', clip.youtubeId);
  const commentRef = doc(db, 'videos', clip.youtubeId, 'comments', commentId);

  const latestSnap = await getDoc(videoRef);
  const latestData = latestSnap.data();
  const currentComments = Number(latestData?.commentsCount || 0);
  const currentScore = Number(latestData?.trendingScore || clip.trendingScore);

  const batch = writeBatch(db);
  batch.set(commentRef, {
    videoId: clip.youtubeId,
    authorUid: uid,
    authorName: authorName.trim().slice(0, 60) || 'Squad Member',
    body: body.trim().slice(0, 300),
    status: 'visible',
    createdAt: serverTimestamp(),
  });
  batch.update(videoRef, {
    commentsCount: currentComments + 1,
    trendingScore: currentScore + 1,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `videos/${clip.youtubeId}/comments/${commentId}`);
  }

  return {
    id: commentId,
    videoId: clip.youtubeId,
    authorUid: uid,
    authorName: authorName.trim().slice(0, 60) || 'Squad Member',
    body: body.trim().slice(0, 300),
    status: 'visible',
    createdAtMs: Date.now(),
  };
}

export async function ensureUserProfile(uid: string, displayName: string): Promise<void> {
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: (displayName || 'Kingdom Player').slice(0, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function syncStarterClipsToFirestore(uid: string): Promise<number> {
  let synced = 0;
  // Seed up to 10 curated official Shorts on explicit curator/user request
  const subset = CURATED_SHORTS.slice(0, 10);
  for (const clip of subset) {
    const ref = doc(db, 'videos', clip.youtubeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      try {
        await setDoc(ref, {
          youtubeId: clip.youtubeId,
          title: clip.title.slice(0, 140),
          creatorName: clip.creatorName.slice(0, 80),
          creatorHandle: clip.creatorHandle.slice(0, 60),
          category: clip.category,
          mapTag: clip.mapTag.slice(0, 40),
          description: clip.description.slice(0, 500),
          thumbnailUrl: clip.thumbnailUrl.slice(0, 300),
          status: 'published',
          featured: false,
          trendingScore: clip.trendingScore,
          likesCount: 0,
          savesCount: 0,
          commentsCount: 0,
          viewsCount: clip.viewsCount,
          submittedByUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        synced += 1;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `videos/${clip.youtubeId}`);
      }
    }
  }
  return synced;
}
