# Kingdom PUBG Security Specification (Payload-First TDD)

## 1. Data Invariants
1. **Duplicate-Free Video Identity**: Every `/videos/{videoId}` document must use the exact 11-character YouTube ID (`^[a-zA-Z0-9_\-]{11}$`) as its document ID, and `data.youtubeId == videoId`. Overwriting an existing clip via `create` is impossible in Firestore.
2. **Ownership & Auth Integrity**: `submittedByUid` on `/videos/{videoId}`, `userId` on `/videos/{videoId}/likes/{userId}` and `/users/{userId}/bookmarks/{videoId}`, and `authorUid` on `/videos/{videoId}/comments/{commentId}` must strictly match `request.auth.uid` on creation and remain immutable on update.
3. **Atomic Counter Synchronization**: `likesCount` and `savesCount` on `/videos/{videoId}` can only change by `+1` or `-1` when paired atomically in the same batch with creating or deleting the caller's `/likes/{uid}` or `/bookmarks/{videoId}` document (`existsAfter` / `exists` verification).
4. **No Shadow Fields or Unbounded Strings**: Every collection enforces exact `keys().hasAll(...)` and `keys().hasOnly(...)` allowlists, type validation, and strict `.size()` bounds.
5. **Verified Identity & Server Timestamps**: All writes require `request.auth != null` and `request.auth.token.email_verified == true`. All `createdAt` and `updatedAt` timestamps must equal `request.time`.
6. **Zero PII Exposure**: User profile documents contain no email, phone, or address fields, and `/users/{userId}` and `/users/{userId}/bookmarks/{videoId}` are strictly owner-readable.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Video Create**: `{ ..., "isOfficialPartner": true }` -> Rejected by `keys().hasOnly(...)`.
2. **YouTube ID Mismatch / Path Poisoning**: Doc ID `"bad_id_123456789"` (`>11` chars) or `youtubeId != videoId` -> Rejected by `isValidYoutubeId(videoId)` and `data.youtubeId == videoId`.
3. **Thumbnail Domain Hijack**: `thumbnailUrl: "https://evil.example.com/payload.jpg"` -> Rejected by `matches('^https://i\\.ytimg\\.com/.*')`.
4. **Identity Spoofing on Video Submit**: `submittedByUid: "victim_uid"` while authenticated as `"attacker_uid"` -> Rejected by `incoming().submittedByUid == request.auth.uid`.
5. **Timestamp Forgery**: `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> Rejected by `incoming().createdAt == request.time`.
6. **Non-Atomic Like Inflation**: Updating `videos/{id}.likesCount` by `+100` without a batched `/likes/{uid}` write -> Rejected by `incoming().likesCount == existing().likesCount + 1` and `existsAfter(...)`.
7. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting `create` on `/videos` or `/comments` -> Rejected by `isEmailVerified()`.
8. **Cross-User Bookmark Theft (Read/Write)**: User A attempting `list` or `create` on `/users/userB/bookmarks/{videoId}` -> Rejected by `isOwner(userId)` and `resource.data.userId == request.auth.uid`.
9. **Comment Author Impersonation**: Creating comment under `/videos/{id}/comments/{cid}` with `authorUid: "someone_else"` -> Rejected by `incoming().authorUid == request.auth.uid`.
10. **Oversized Description DoS**: Creating video with `description` of 2,000 characters -> Rejected by `data.description.size() <= 500`.
11. **Privilege Escalation on Featured/Status**: Non-admin contributor updating `featured: true` or `status: 'hidden'` on someone else's or own video -> Rejected by `affectedKeys().hasOnly(...)`.
12. **Hidden Video Enumeration**: Unauthenticated or non-admin user trying to `get` or `list` a video where `status == 'hidden'` -> Rejected by `existing().status == 'published' || isAdmin()`.
