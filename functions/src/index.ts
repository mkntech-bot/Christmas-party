/**
 * Christmas Party — Firebase Cloud Functions (2nd Gen) Scaffold
 *
 * NOTE: Not deployed automatically. Deploying Cloud Functions requires
 * upgrading the Firebase project to the Blaze (pay-as-you-go) plan after
 * reviewing expected costs and confirming approval.
 *
 * All sensitive economy, team challenge transitions, match result verification,
 * leaderboard rollups, and FCM push dispatch belong in these trusted callables.
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';

initializeApp();
const db = getFirestore();

const RoomCodeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += RoomCodeAlphabet[Math.floor(Math.random() * RoomCodeAlphabet.length)];
  }
  return code;
}

const createPrivateRoomSchema = z.object({
  gameSlug: z.string().min(2).max(48),
  mode: z.string().min(2).max(48),
  maxPlayers: z.number().int().min(1).max(10),
});

export const createPrivateRoom = onCall(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in to create a game room.');
  }
  const parsed = createPrivateRoomSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid room settings.');
  }

  const uid = request.auth.uid;
  const roomRef = db.collection('rooms').doc();
  const roomCode = generateRoomCode();

  await db.runTransaction(async (tx) => {
    const codeRef = db.collection('roomCodes').doc(roomCode);
    const existingCode = await tx.get(codeRef);
    if (existingCode.exists) {
      throw new HttpsError('aborted', 'Room code collision. Please retry.');
    }
    tx.set(codeRef, { roomId: roomRef.id, createdAt: FieldValue.serverTimestamp() });
    tx.set(roomRef, {
      roomCode,
      gameSlug: parsed.data.gameSlug,
      mode: parsed.data.mode,
      visibility: 'private',
      hostId: uid,
      maxPlayers: parsed.data.maxPlayers,
      playerCount: 1,
      status: 'waiting',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { roomId: roomRef.id, roomCode };
});

const respondChallengeSchema = z.object({
  challengeId: z.string().min(1).max(128),
  decision: z.enum(['accepted', 'rejected']),
});

export const respondTeamChallenge = onCall(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  const parsed = respondChallengeSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', 'Invalid challenge decision.');
  }

  const uid = request.auth.uid;
  const challengeRef = db.collection('teamChallenges').doc(parsed.data.challengeId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(challengeRef);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Challenge not found.');
    }
    const data = snap.data()!;
    if (data.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'Challenge is no longer pending.');
    }
    if (data.challengerTeamId === data.challengedTeamId) {
      throw new HttpsError('invalid-argument', 'Teams cannot challenge themselves.');
    }
    const memberSnap = await tx.get(
      db.collection('teams').doc(data.challengedTeamId).collection('members').doc(uid)
    );
    if (!memberSnap.exists || !['owner', 'captain'].includes(memberSnap.data()?.role)) {
      throw new HttpsError('permission-denied', 'Only team owners or captains can respond.');
    }

    tx.update(challengeRef, {
      status: parsed.data.decision,
      respondedByUid: uid,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { ok: true };
});

export async function dispatchPushNotification(uid: string, title: string, body: string, url: string) {
  const tokenSnaps = await db.collection('users').doc(uid).collection('fcmTokens').limit(5).get();
  const tokens = tokenSnaps.docs.map((d) => d.data().token).filter(Boolean) as string[];
  if (tokens.length === 0) return;

  await getMessaging().sendEachForMulticast({
    tokens,
    notification: { title, body },
    data: { url },
  });
}
