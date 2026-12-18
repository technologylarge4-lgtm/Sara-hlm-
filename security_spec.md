# SARA HLM Firestore Security Specification

## 1. Data Invariants
1. Every document in `users`, `conversations`, `memories`, `knowledgeSources`, `blenderProjects`, `researchReports`, and `automationLogs` is strictly private to its verified owner (`request.auth.uid == ownerId` and `request.auth.token.email_verified == true`).
2. Messages under `/conversations/{conversationId}/messages/{messageId}` must satisfy the Master Gate: the parent `/conversations/{conversationId}` document must exist and have `ownerId == request.auth.uid`.
3. `ownerId`, `createdAt`, and `conversationId` are immutable after document creation.
4. `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
5. No unknown/ghost fields may be written on create (`hasOnly`) or update (`affectedKeys().hasOnly(...)`).
6. Every string field and array field has strict size limits, and document IDs match `^[a-zA-Z0-9_\\-]+$` (max 128 chars).

## 2. The Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Memory Create**: `{ "ownerId": "victim_uid", "category": "fact", "title": "Spoof", ... }`
2. **Ghost/Shadow Field Injection**: `{ "ownerId": "self", "isAdmin": true, "title": "Hack", ... }`
3. **Unverified Email Write**: Authenticated token with `email_verified: false` attempting `memories` create.
4. **Cross-User Profile Read (PII Isolation)**: User B reading `/users/userA`.
5. **Blanket Collection Scraping (`list`)**: Unfiltered `getDocs(collection(db, 'memories'))` reading another user's docs.
6. **Orphaned Subcollection Message**: Creating `/conversations/nonexistent/messages/m1`.
7. **Cross-Owner Subcollection Message**: Creating a message inside User A's conversation as User B.
8. **Client-Forged Timestamp**: Setting `createdAt` to a past client date instead of `request.time`.
9. **Immutable Owner Tampering**: Updating `ownerId` on an existing `memories/{id}` document.
10. **ID Poisoning**: Creating `/memories/<200-char-invalid-id-with-spaces>`.
11. **Oversized Array / Denial of Wallet**: Creating a memory with `tags` containing 15 elements (`> 10`).
12. **Value Poisoning on Update**: Updating `approved` to a string `"yes"` instead of a boolean, or `content` to a 50KB string (`> 4000`).
