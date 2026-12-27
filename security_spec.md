# Christmas Party — Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **PII Isolation:** `users/{uid}` (email, notification prefs) and `users/{uid}/fcmTokens/{tokenId}` are strictly readable and writable only by `uid` (plus verified admin if needed). Public `profiles/{uid}` never contains email addresses or tokens.
2. **Economy & Competitive Integrity:** Clients can **never** directly write `coins`, `xp`, `level`, `primaryTeamId`, `matches`, `playerStats`, `teamStats`, `leaderboards`, `inventory`, `playerAchievements`, `teamAchievements`, `coinLedger`, or `serverOnly`. Only trusted server logic (Cloud Functions / Admin SDK on Blaze) modifies those paths.
3. **Single-Team Membership Rule:** Each player belongs to at most ONE team at a time (`profiles/{uid}.primaryTeamId` checked on team creation/joining; teams are persistent with `owner`, `captain`, and `member` roles).
4. **No Self-Challenges:** A `teamChallenge` document must strictly satisfy `challengerTeamId != challengedTeamId`.
5. **No Self-Friend Requests:** A `friendRequest` document must strictly satisfy `senderId != receiverId`.
6. **Verified Identity & Strict Timestamps:** Standard client writes require `request.auth != null && request.auth.token.email_verified == true`. All `createdAt` / `updatedAt` timestamps written by clients must equal `request.time`.
7. **Terminal State Locking:** Resolved `friendRequests`, `teamInvitations`, and `teamChallenges` cannot revert or mutate once finalized (`accepted`, `rejected`, `cancelled`, `completed`, `expired`, `forfeited`).
8. **Room Privacy & Anti-Poisoning:** Document IDs must match `^[a-zA-Z0-9_\-]+$` and stay `<= 128` chars. All string fields enforce explicit `.size()` bounds. No unbounded array fields exist anywhere.

## 2. The "Dirty Dozen" Attack Payloads

| # | Attack Vector | Target Path | Malicious Payload / Action | Expected Result |
|---|---|---|---|---|
| 1 | Coin/XP Spoofing | `/profiles/alice` (update) | `{ coins: 999999, xp: 50000, level: 99 }` | `PERMISSION_DENIED` |
| 2 | Shadow Field Injection | `/profiles/alice` (update) | `{ displayName: "Alice", isAdmin: true }` | `PERMISSION_DENIED` |
| 3 | Cross-User PII Read | `/users/bob` (get as Alice) | `get(/users/bob)` | `PERMISSION_DENIED` |
| 4 | Unverified Email Write | `/teams/team1` (create) | Auth token has `email_verified: false` | `PERMISSION_DENIED` |
| 5 | Team Self-Challenge | `/teamChallenges/ch1` (create) | `{ challengerTeamId: "t1", challengedTeamId: "t1", ... }` | `PERMISSION_DENIED` |
| 6 | Self-Friend Request | `/friendRequests/fr1` (create) | `{ senderId: "alice", receiverId: "alice", status: "pending" }` | `PERMISSION_DENIED` |
| 7 | Forged Match Result | `/matches/m1` (create) | `{ verified: true, winningUserId: "alice", status: "completed" }` | `PERMISSION_DENIED` |
| 8 | Leaderboard Poisoning | `/leaderboards/player_overall_all/entries/alice` | `{ points: 999999, wins: 500 }` | `PERMISSION_DENIED` |
| 9 | Fake Notification Spam | `/notifications/bob/items/n1` (create as Alice) | `{ type: "reward", title: "Free Coins", read: false }` | `PERMISSION_DENIED` |
| 10 | Forged Timestamp | `/friendRequests/fr2` (create) | `{ ..., createdAt: "2020-01-01T00:00:00Z" }` | `PERMISSION_DENIED` |
| 11 | ID Poisoning | `/teams/<1500-char-id>` (create) | Oversized / invalid document ID | `PERMISSION_DENIED` |
| 12 | Terminal State Reopen | `/teamChallenges/ch_done` (update) | Changing `status` from `"completed"` to `"pending"` | `PERMISSION_DENIED` |

## 3. Master Gate & Relationship Mapping

- `teams/{teamId}/members/{uid}` derives authority from `/teams/{teamId}` and enforces `uid` validity and role immutability for non-owners.
- `rooms/{roomId}/players/{uid}` derives visibility/join permissions from `/rooms/{roomId}`.
- `teamChallenges/{challengeId}` authorizes create/cancel via `get(/teams/{challengerTeamId}/members/{uid})` and accept/reject via `get(/teams/{challengedTeamId}/members/{uid})`.
- `serverOnly/**` is unconditionally denied (`allow read, write: if false`).
