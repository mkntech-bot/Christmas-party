import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  initializeFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  serverTimestamp,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// CRITICAL: Explicit firestoreDatabaseId required for Enterprise databases.
// Auto-detect long-polling so normal WebChannel streams connect immediately while
// still falling back cleanly inside restrictive proxies or mobile networks.
export const db = initializeFirestore(
  app,
  {
    experimentalAutoDetectLongPolling: true,
    experimentalLongPollingOptions: { timeoutSeconds: 15 },
    ignoreUndefinedProperties: true,
  },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_INFO = {
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
  consoleUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/overview`,
  authConsoleUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`,
  rtdbConsoleUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/database`,
  messagingConsoleUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/settings/cloudmessaging`,
  functionsConsoleUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/functions`,
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isTransientFirestoreError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
  if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'resource-exhausted') {
    return true;
  }
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  return message.includes('the client is offline') || message.includes('backend didn\'t respond');
}

export async function withFirestoreRetry<T>(
  operation: () => Promise<T>,
  maxRetries = 2
): Promise<T> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt <= maxRetries) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt >= maxRetries || !isTransientFirestoreError(error)) {
        throw error;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
  throw lastError;
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore backend temporarily unreachable; operating in offline mode until reconnected.');
    }
  }
}
void testConnection();

export const OWNER_EMAIL = 'ainooj70@gmail.com';
export const OWNER_STARTING_COINS = 110_000_000;

export function isOwnerAccountUser(
  user: { email?: string | null; emailVerified?: boolean } | null | undefined
): boolean {
  return Boolean(user?.emailVerified && user.email?.toLowerCase() === OWNER_EMAIL);
}

export interface PlayerProfileDoc {
  uid: string;
  username: string;
  displayName: string;
  bio?: string;
  avatarKey: string;
  equippedOutfitId?: string;
  equippedAccessoryId?: string;
  primaryTeamId?: string;
  coins: number;
  xp: number;
  level: number;
}

function sanitizeUsername(seed: string): string {
  const cleaned = seed
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  const base = cleaned.length >= 3 ? cleaned : 'player';
  const suffix = Math.floor(100 + Math.random() * 899);
  return `${base.slice(0, 20)}_${suffix}`;
}

// Deduplicates concurrent ensureUserProfile calls triggered simultaneously by
// signInWithPopup/signInWithEmail and the onAuthStateChanged listener.
const inFlightProfileLoads = new Map<string, Promise<PlayerProfileDoc>>();

export async function ensureUserProfile(user: User, preferredName?: string): Promise<PlayerProfileDoc> {
  const existingPromise = inFlightProfileLoads.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<PlayerProfileDoc> => {
    const profileRef = doc(db, 'profiles', user.uid);
    const userRef = doc(db, 'users', user.uid);
    const profilePath = `profiles/${user.uid}`;
    const userPath = `users/${user.uid}`;

    // 1. Read public profile
    let profileSnap;
    try {
      profileSnap = await withFirestoreRetry(() => getDoc(profileRef));
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, profilePath);
    }

    // 2. Read private user record (owner-only PII) so we never overwrite an existing doc
    let userSnap;
    try {
      userSnap = await withFirestoreRetry(() => getDoc(userRef));
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }

    // 3. Ensure private PII record exists (created only if absent)
    if (!userSnap.exists()) {
      try {
        await withFirestoreRetry(() =>
          setDoc(userRef, {
            uid: user.uid,
            email: (user.email || '').slice(0, 254),
            notificationPrefs: {
              teamChallenges: true,
              friendRequests: true,
              roomInvites: true,
            },
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, userPath);
      }
    }

    const isOwnerAccount = isOwnerAccountUser(user);

    // 4. Return existing profile (one-time owner coin grant if still below 1M)
    if (profileSnap.exists()) {
      const existingProfile = profileSnap.data() as PlayerProfileDoc;
      if (isOwnerAccount && existingProfile.coins < 1_000_000) {
        try {
          await updateDoc(profileRef, {
            coins: OWNER_STARTING_COINS,
            updatedAt: serverTimestamp(),
          });
          return { ...existingProfile, coins: OWNER_STARTING_COINS };
        } catch (error) {
          console.error('Failed to apply owner starting coins to profile:', error);
        }
      }
      return existingProfile;
    }

    // 5. Create public profile without PII (coins/xp/level initialized to server-locked defaults)
    const displayName = (preferredName || user.displayName || user.email?.split('@')[0] || 'Holiday Player')
      .trim()
      .slice(0, 40);
    const username = sanitizeUsername(displayName);

    const profilePayload: PlayerProfileDoc = {
      uid: user.uid,
      username,
      displayName: displayName.length >= 2 ? displayName : 'Player',
      bio: '',
      avatarKey: 'pine-crest',
      coins: isOwnerAccount ? OWNER_STARTING_COINS : 0,
      xp: 0,
      level: 1,
    };

    try {
      await withFirestoreRetry(() =>
        setDoc(profileRef, {
          ...profilePayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, profilePath);
    }

    return profilePayload;
  })();

  inFlightProfileLoads.set(user.uid, task);
  try {
    return await task;
  } finally {
    inFlightProfileLoads.delete(user.uid);
  }
}

export async function updatePlayerProfile(
  uid: string,
  updates: { displayName?: string; bio?: string; avatarKey?: string }
): Promise<void> {
  const path = `profiles/${uid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof updates.displayName === 'string') {
    payload.displayName = updates.displayName.trim().slice(0, 40);
  }
  if (typeof updates.bio === 'string') {
    payload.bio = updates.bio.trim().slice(0, 240);
  }
  if (typeof updates.avatarKey === 'string') {
    payload.avatarKey = updates.avatarKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'pine-crest';
  }
  try {
    await updateDoc(doc(db, 'profiles', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchTeamsDirectory(maxItems = 24) {
  const path = 'teams';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxItems));
    const snap = await withFirestoreRetry(() => getDocs(q));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchLeaderboard(boardKey: string, maxItems = 25) {
  const path = `leaderboards/${boardKey}/entries`;
  try {
    const q = query(
      collection(db, 'leaderboards', boardKey, 'entries'),
      orderBy('points', 'desc'),
      limit(maxItems)
    );
    const snap = await withFirestoreRetry(() => getDocs(q));
    return snap.docs.map((d, idx) => ({
      rank: idx + 1,
      ...(d.data() as {
        entityId: string;
        displayName: string;
        scope: 'player' | 'team';
        points: number;
        wins: number;
        gamesPlayed: number;
      }),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  await ensureUserProfile(result.user);
  return result.user;
}

export async function signInWithEmail(email: string, password: string) {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  await ensureUserProfile(result.user);
  return result.user;
}

export async function registerWithEmail(displayName: string, email: string, password: string) {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const trimmedName = displayName.trim().slice(0, 40);
  if (trimmedName) {
    await updateProfile(result.user, { displayName: trimmedName });
  }
  await sendEmailVerification(result.user);
  await ensureUserProfile(result.user, trimmedName);
  return result.user;
}

export async function resetPassword(email: string) {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail() {
  if (auth.currentUser && !auth.currentUser.emailVerified) {
    await sendEmailVerification(auth.currentUser);
  }
}

export async function signOut() {
  await firebaseSignOut(auth);
}
