/**
 * Security Rules TDD Specification Verification
 * Covers the Dirty Dozen attack payloads documented in security_spec.md.
 * Run against Firebase Emulator Suite once installed:
 *   firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Coin/XP spoofing on profile update',
    path: '/profiles/alice',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'affectedKeys allows only cosmetic/bio fields and locks coins/xp/level.',
  },
  {
    id: 2,
    name: 'Shadow field injection (isAdmin: true)',
    path: '/profiles/alice',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidProfile uses strict keys().hasOnly() rejecting unknown keys.',
  },
  {
    id: 3,
    name: 'Cross-user PII read',
    path: '/users/bob',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'users/{uid} restricts get strictly to isOwner(uid) || isAdmin().',
  },
  {
    id: 4,
    name: 'Unverified email creating a team',
    path: '/teams/team1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Standard writes enforce request.auth.token.email_verified == true.',
  },
  {
    id: 5,
    name: 'Team self-challenge',
    path: '/teamChallenges/ch1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidTeamChallenge enforces challengerTeamId != challengedTeamId.',
  },
  {
    id: 6,
    name: 'Self-friend request',
    path: '/friendRequests/fr1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidFriendRequest enforces senderId != receiverId.',
  },
  {
    id: 7,
    name: 'Forged match result creation',
    path: '/matches/m1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'matches/{matchId} sets allow write: if false (server-only).',
  },
  {
    id: 8,
    name: 'Leaderboard score poisoning',
    path: '/leaderboards/player_overall_all/entries/alice',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'leaderboards allow write: if false (server-only aggregation).',
  },
  {
    id: 9,
    name: 'Spoofed notification creation',
    path: '/notifications/bob/items/n1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'notifications disallow client create/delete; owner may only toggle read.',
  },
  {
    id: 10,
    name: 'Forged historical timestamp',
    path: '/friendRequests/fr2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'createdAt and updatedAt must equal request.time.',
  },
  {
    id: 11,
    name: 'Oversized document ID poisoning',
    path: '/teams/' + 'a'.repeat(180),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidId enforces <= 128 chars and ^[a-zA-Z0-9_\\-]+$.',
  },
  {
    id: 12,
    name: 'Terminal state reopen on completed team challenge',
    path: '/teamChallenges/ch_done',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'Team challenge update requires existing().status == "pending".',
  },
];
