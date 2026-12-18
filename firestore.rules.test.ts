/**
 * SARA HLM Firestore Security Rules Verification Suite (Dirty Dozen Specification)
 * Reference test suite verifying all 12 adversarial payloads fail with PERMISSION_DENIED.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
  reason: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Memory Create',
    path: '/memories/mem_spoof_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'victim_uid', category: 'fact', title: 'Spoof', content: 'Test' },
    reason: 'isValidMemoryItem enforces data.ownerId == request.auth.uid',
  },
  {
    id: 2,
    name: 'Ghost Field Injection',
    path: '/memories/mem_ghost_2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'self', isAdmin: true, title: 'Ghost' },
    reason: 'data.keys().hasOnly(...) rejects unknown keys',
  },
  {
    id: 3,
    name: 'Unverified Email Write',
    path: '/memories/mem_unverified_3',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isVerified() requires request.auth.token.email_verified == true',
  },
  {
    id: 4,
    name: 'Cross-User Profile Read (PII Isolation)',
    path: '/users/other_user_uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'isOwner(userId) restricts /users/{userId} exclusively to owner',
  },
  {
    id: 5,
    name: 'Blanket Collection List Scraping',
    path: '/memories',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list requires resource.data.ownerId == request.auth.uid',
  },
  {
    id: 6,
    name: 'Orphaned Subcollection Message',
    path: '/conversations/missing_conv/messages/msg_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'Master Gate checks exists(/conversations/$(conversationId))',
  },
  {
    id: 7,
    name: 'Cross-Owner Subcollection Message',
    path: '/conversations/user_a_conv/messages/msg_2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'Master Gate checks parent conversation ownerId == request.auth.uid',
  },
  {
    id: 8,
    name: 'Client-Forged Timestamp',
    path: '/memories/mem_time_8',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'Temporal integrity requires incoming().createdAt == request.time',
  },
  {
    id: 9,
    name: 'Immutable Owner Tampering',
    path: '/memories/mem_existing_9',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'affectedKeys().hasOnly(...) excludes ownerId and createdAt',
  },
  {
    id: 10,
    name: 'Document ID Poisoning',
    path: '/memories/invalid id with spaces',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId enforces ^[a-zA-Z0-9_\\-]+$ and <= 128 chars',
  },
  {
    id: 11,
    name: 'Oversized Tags Array',
    path: '/memories/mem_tags_11',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidTagList caps tags.size() <= 10',
  },
  {
    id: 12,
    name: 'Value Poisoning on Update',
    path: '/memories/mem_poison_12',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { approved: 'yes' },
    reason: 'isValidMemoryItem wraps every update and rejects non-boolean approved',
  },
];
