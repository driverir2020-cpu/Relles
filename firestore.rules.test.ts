/**
 * Security Rules Verification Suite (Payload-First TDD)
 * Documents the 12 adversarial payloads verified against firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
  reason: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on Video Create',
    collectionPath: '/videos/CgdQx6eoEac',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      youtubeId: 'CgdQx6eoEac',
      title: 'Test Short',
      isOfficialPartner: true,
    },
    reason: 'Extra shadow field rejected by keys().hasOnly() in isValidVideoClip()',
  },
  {
    id: 2,
    name: 'YouTube ID Mismatch / Path Poisoning',
    collectionPath: '/videos/invalid_long_document_id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { youtubeId: 'CgdQx6eoEac' },
    reason: 'Rejected by isValidYoutubeId(videoId) requiring 11-char YouTube ID',
  },
  {
    id: 3,
    name: 'Thumbnail Domain Hijack',
    collectionPath: '/videos/CgdQx6eoEac',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { thumbnailUrl: 'https://evil.example/x.jpg' },
    reason: 'Rejected by strict https://i.ytimg.com/ regex in isValidVideoClip()',
  },
  {
    id: 4,
    name: 'Identity Spoofing on Video Submit',
    collectionPath: '/videos/CgdQx6eoEac',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { submittedByUid: 'victim_uid' },
    reason: 'Rejected by incoming().submittedByUid == request.auth.uid',
  },
  {
    id: 5,
    name: 'Timestamp Forgery',
    collectionPath: '/videos/CgdQx6eoEac',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    reason: 'Rejected by incoming().createdAt == request.time',
  },
  {
    id: 6,
    name: 'Non-Atomic Like Inflation',
    collectionPath: '/videos/CgdQx6eoEac',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { likesCount: 9999 },
    reason: 'Rejected by likesCount == existing().likesCount + 1 and existsAfter() batch gate',
  },
  {
    id: 7,
    name: 'Unverified Email Write',
    collectionPath: '/videos/CgdQx6eoEac/comments/c1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'Rejected by request.auth.token.email_verified == true',
  },
  {
    id: 8,
    name: 'Cross-User Bookmark Theft',
    collectionPath: '/users/victimUid/bookmarks',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'Rejected by isOwner(userId) && existing().userId == request.auth.uid',
  },
  {
    id: 9,
    name: 'Comment Author Impersonation',
    collectionPath: '/videos/CgdQx6eoEac/comments/c2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { authorUid: 'victimUid' },
    reason: 'Rejected by incoming().authorUid == request.auth.uid',
  },
  {
    id: 10,
    name: 'Oversized Description DoS',
    collectionPath: '/videos/CgdQx6eoEac',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { description: 'A'.repeat(2000) },
    reason: 'Rejected by data.description.size() <= 500',
  },
  {
    id: 11,
    name: 'Privilege Escalation on Featured/Status',
    collectionPath: '/videos/CgdQx6eoEac',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { featured: true },
    reason: 'Rejected by affectedKeys().hasOnly() for non-admin updates',
  },
  {
    id: 12,
    name: 'Hidden Video Enumeration',
    collectionPath: '/videos',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'Rejected by existing().status == "published" || isAdmin()',
  },
];
