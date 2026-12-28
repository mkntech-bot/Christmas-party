import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import {
  db,
  isOwnerAccountUser,
  OWNER_STARTING_COINS,
  withFirestoreRetry,
} from '../lib/firebase.ts';
import { useAuth } from './AuthContext.tsx';
import {
  FREE_SNOWBALL_CHARACTER_IDS,
  SNOWBALL_CHARACTER_BY_ID,
  SNOWBALL_SHIELD_BUNDLE_BY_ID,
  VALID_SNOWBALL_CHARACTER_IDS,
} from '../../shared/snowballCharacters.ts';
import { RUNNER_TOOL_BY_ID, VALID_RUNNER_TOOL_IDS, type RunnerToolId } from '../../shared/runnerTools.ts';

const GUEST_STORAGE_KEY = 'cp_player_shop_v1';
const WELCOME_COINS = 500;
const MAX_SINGLE_REWARD = 500;
const DEFAULT_MAX_COINS = 1_000_000;
const OWNER_MAX_COINS = 200_000_000;
const MAX_SHIELD_COUNT = 999;

export interface PlayerProgressState {
  coins: number;
  ownedCharacters: string[];
  selectedCharacterId: string;
  /** Backwards-compatible mirror: true whenever snowballShieldCount > 0 */
  snowballShieldOwned: boolean;
  /** Consumable Frost Shield inventory (0..999) */
  snowballShieldCount: number;
  ownedRunnerTools: RunnerToolId[];
  selectedRunnerToolId: RunnerToolId;
}

const DEFAULT_STATE: PlayerProgressState = {
  coins: WELCOME_COINS,
  ownedCharacters: [...FREE_SNOWBALL_CHARACTER_IDS],
  selectedCharacterId: FREE_SNOWBALL_CHARACTER_IDS[0],
  snowballShieldOwned: false,
  snowballShieldCount: 0,
  ownedRunnerTools: ['bare-hands'],
  selectedRunnerToolId: 'bare-hands',
};

function sanitizeState(
  raw: Partial<PlayerProgressState> | null | undefined,
  maxCoins = DEFAULT_MAX_COINS
): PlayerProgressState {
  const ownedCharSet = new Set<string>(FREE_SNOWBALL_CHARACTER_IDS);
  if (Array.isArray(raw?.ownedCharacters)) {
    for (const id of raw.ownedCharacters) {
      if (typeof id === 'string' && VALID_SNOWBALL_CHARACTER_IDS.has(id)) {
        ownedCharSet.add(id);
      }
    }
  }
  const ownedCharacters = Array.from(ownedCharSet).slice(0, 20);
  const selectedCharacterId =
    typeof raw?.selectedCharacterId === 'string' && ownedCharSet.has(raw.selectedCharacterId)
      ? raw.selectedCharacterId
      : FREE_SNOWBALL_CHARACTER_IDS[0];

  const ownedToolSet = new Set<RunnerToolId>(['bare-hands']);
  if (Array.isArray(raw?.ownedRunnerTools)) {
    for (const id of raw.ownedRunnerTools) {
      if (typeof id === 'string' && VALID_RUNNER_TOOL_IDS.has(id)) {
        ownedToolSet.add(id as RunnerToolId);
      }
    }
  }
  const ownedRunnerTools = Array.from(ownedToolSet).slice(0, 20);
  const selectedRunnerToolId =
    typeof raw?.selectedRunnerToolId === 'string' && ownedToolSet.has(raw.selectedRunnerToolId as RunnerToolId)
      ? (raw.selectedRunnerToolId as RunnerToolId)
      : 'bare-hands';

  const coins =
    typeof raw?.coins === 'number' && Number.isFinite(raw.coins) && raw.coins >= 0
      ? Math.min(maxCoins, Math.floor(raw.coins))
      : WELCOME_COINS;

  // Migrate legacy permanent shield ownership safely without losing player data
  let snowballShieldCount: number;
  if (typeof raw?.snowballShieldCount === 'number' && Number.isFinite(raw.snowballShieldCount)) {
    snowballShieldCount = Math.max(0, Math.min(MAX_SHIELD_COUNT, Math.floor(raw.snowballShieldCount)));
  } else if (raw?.snowballShieldOwned === true) {
    snowballShieldCount = 1;
  } else {
    snowballShieldCount = 0;
  }

  return {
    coins,
    ownedCharacters,
    selectedCharacterId,
    snowballShieldOwned: snowballShieldCount > 0,
    snowballShieldCount,
    ownedRunnerTools,
    selectedRunnerToolId,
  };
}

function readGuestStorage(): PlayerProgressState {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    return sanitizeState(JSON.parse(raw) as Partial<PlayerProgressState>);
  } catch {
    return DEFAULT_STATE;
  }
}

function writeGuestStorage(state: PlayerProgressState) {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues in restricted iframes
  }
}

function formatDbError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: string }).code ?? '');
    if (code === 'permission-denied') return 'Permission denied while saving to cloud. Check your sign-in status.';
    if (code === 'unavailable' || code === 'deadline-exceeded') return 'Network unavailable. Please try again.';
    if (code === 'aborted' || code === 'failed-precondition') return 'Account state changed in another tab. Please retry.';
    if (code === 'unauthenticated') return 'Please sign in again to save changes.';
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export interface PurchaseResult {
  ok: boolean;
  reason?: string;
}

interface PlayerProgressContextValue extends PlayerProgressState {
  loading: boolean;
  lastSyncError: string | null;
  clearSyncError: () => void;
  buyCharacter: (characterId: string) => PurchaseResult;
  selectCharacter: (characterId: string) => boolean;
  buyShieldBundle: (bundleId: 'shield-1' | 'shield-3' | 'shield-6') => PurchaseResult;
  /** Backwards-compatible helper: buys the 1-shield bundle (150 coins). */
  buyShield: () => PurchaseResult;
  /** Deducts 1 consumable Frost Shield after activation (or syncs exact server remaining count). */
  consumeShield: (serverRemaining?: number) => boolean;
  buyRunnerTool: (toolId: RunnerToolId) => PurchaseResult;
  selectRunnerTool: (toolId: RunnerToolId) => boolean;
  awardCoins: (amount: number) => void;
}

const PlayerProgressContext = createContext<PlayerProgressContextValue | null>(null);

export function PlayerProgressProvider({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();
  const [state, setState] = useState<PlayerProgressState>(() => readGuestStorage());
  const [loading, setLoading] = useState(true);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  // Track in-flight purchase/transaction keys to prevent duplicate clicks/race conditions
  const pendingOpsRef = useRef<Set<string>>(new Set());

  const isOwnerAccount = isOwnerAccountUser(user);
  const maxCoins = isOwnerAccount ? OWNER_MAX_COINS : DEFAULT_MAX_COINS;

  const clearSyncError = useCallback(() => setLastSyncError(null), []);

  const toFirestorePayload = useCallback(
    (uid: string, next: PlayerProgressState) => ({
      uid,
      coins: next.coins,
      ownedCharacters: next.ownedCharacters,
      selectedCharacterId: next.selectedCharacterId,
      snowballShieldOwned: next.snowballShieldCount > 0,
      snowballShieldCount: next.snowballShieldCount,
      ownedRunnerTools: next.ownedRunnerTools,
      selectedRunnerToolId: next.selectedRunnerToolId,
      updatedAt: serverTimestamp(),
    }),
    []
  );

  /**
   * Executes an atomic Firestore transaction against gameShop/{uid}.
   * Never silently swallows errors: surfaces failures via lastSyncError and rolls back
   * local optimistic state when a purchase/deduction is rejected by the database.
   */
  const runShopTransaction = useCallback(
    async (
      uid: string,
      opKey: string,
      transform: (current: PlayerProgressState) => { next: PlayerProgressState; error?: string },
      rollbackSnapshot?: PlayerProgressState
    ): Promise<boolean> => {
      const shopRef = doc(db, 'gameShop', uid);
      try {
        const committed = await withFirestoreRetry(() =>
          runTransaction(db, async (tx) => {
            const snap = await tx.get(shopRef);
            const base = snap.exists()
              ? sanitizeState(snap.data() as Partial<PlayerProgressState>, maxCoins)
              : sanitizeState(
                  {
                    ...DEFAULT_STATE,
                    coins: isOwnerAccount ? OWNER_STARTING_COINS : WELCOME_COINS,
                  },
                  maxCoins
                );
            const { next, error } = transform(base);
            if (error) {
              throw new Error(error);
            }
            const sanitized = sanitizeState(next, maxCoins);
            tx.set(shopRef, toFirestorePayload(uid, sanitized));
            return sanitized;
          })
        );
        stateRef.current = committed;
        setState(committed);
        writeGuestStorage(committed);
        setLastSyncError(null);
        return true;
      } catch (err) {
        const message = formatDbError(err, 'Unable to save progress to cloud database.');
        console.error(`[gameShop:${opKey}] transaction failed:`, err);
        setLastSyncError(message);
        if (rollbackSnapshot) {
          stateRef.current = rollbackSnapshot;
          setState(rollbackSnapshot);
          writeGuestStorage(rollbackSnapshot);
        }
        return false;
      } finally {
        pendingOpsRef.current.delete(opKey);
      }
    },
    [isOwnerAccount, maxCoins, toFirestorePayload]
  );

  // Sync from Firestore when signed in; migrate missing fields safely via transaction
  useEffect(() => {
    if (!authReady) return;
    let active = true;

    if (!user) {
      const guest = readGuestStorage();
      stateRef.current = guest;
      setState(guest);
      setLastSyncError(null);
      setLoading(false);
      return;
    }

    const uid = user.uid;
    const shopRef = doc(db, 'gameShop', uid);

    const syncFromCloud = () => {
      setLoading(true);
      setLastSyncError(null);
      withFirestoreRetry(() =>
        runTransaction(db, async (tx) => {
          const snap = await tx.get(shopRef);
          if (snap.exists()) {
            const raw = snap.data() as Partial<PlayerProgressState>;
            let loaded = sanitizeState(raw, maxCoins);
            let needsWrite = typeof raw.snowballShieldCount !== 'number';
            if (isOwnerAccount && loaded.coins < 1_000_000) {
              loaded = sanitizeState({ ...loaded, coins: OWNER_STARTING_COINS }, maxCoins);
              needsWrite = true;
            }
            if (needsWrite) {
              tx.set(shopRef, toFirestorePayload(uid, loaded));
            }
            return loaded;
          }
          const initial = sanitizeState(
            {
              ...DEFAULT_STATE,
              coins: isOwnerAccount ? OWNER_STARTING_COINS : WELCOME_COINS,
            },
            maxCoins
          );
          tx.set(shopRef, toFirestorePayload(uid, initial));
          return initial;
        })
      )
        .then((loaded) => {
          if (!active) return;
          stateRef.current = loaded;
          setState(loaded);
          writeGuestStorage(loaded);
          setLastSyncError(null);
        })
        .catch((error) => {
          if (!active) return;
          const message = formatDbError(error, 'Failed to load your cloud inventory.');
          console.error('Failed to sync game shop state:', error);
          setLastSyncError(message);
          const guest = readGuestStorage();
          stateRef.current = guest;
          setState(guest);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    syncFromCloud();
    const handleOnline = () => {
      if (active) syncFromCloud();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
    };
  }, [user, authReady, isOwnerAccount, maxCoins, toFirestorePayload]);

  const applyLocalOptimistic = useCallback(
    (updater: (prev: PlayerProgressState) => PlayerProgressState): { prev: PlayerProgressState; next: PlayerProgressState } => {
      const prev = stateRef.current;
      const next = sanitizeState(updater(prev), maxCoins);
      stateRef.current = next;
      setState(next);
      writeGuestStorage(next);
      return { prev, next };
    },
    [maxCoins]
  );

  const buyCharacter = useCallback(
    (characterId: string): PurchaseResult => {
      const charDef = SNOWBALL_CHARACTER_BY_ID[characterId];
      if (!charDef) return { ok: false, reason: 'Character not found.' };
      const opKey = `buy-char:${characterId}`;
      if (pendingOpsRef.current.has(opKey)) {
        return { ok: false, reason: 'Purchase already in progress.' };
      }
      const curr = stateRef.current;
      if (curr.ownedCharacters.includes(characterId) || charDef.price === 0) {
        return { ok: false, reason: 'Already owned.' };
      }
      if (curr.coins < charDef.price) {
        return { ok: false, reason: `Need ${charDef.price - curr.coins} more coins.` };
      }

      const { prev } = applyLocalOptimistic((p) => ({
        ...p,
        coins: p.coins - charDef.price,
        ownedCharacters: [...p.ownedCharacters, characterId],
        selectedCharacterId: characterId,
      }));

      if (user) {
        pendingOpsRef.current.add(opKey);
        void runShopTransaction(
          user.uid,
          opKey,
          (remote) => {
            if (remote.ownedCharacters.includes(characterId)) {
              return { next: { ...remote, selectedCharacterId: characterId } };
            }
            if (remote.coins < charDef.price) {
              return {
                next: remote,
                error: `Need ${charDef.price - remote.coins} more coins.`,
              };
            }
            return {
              next: {
                ...remote,
                coins: remote.coins - charDef.price,
                ownedCharacters: [...remote.ownedCharacters, characterId],
                selectedCharacterId: characterId,
              },
            };
          },
          prev
        );
      }
      return { ok: true };
    },
    [applyLocalOptimistic, runShopTransaction, user]
  );

  const selectCharacter = useCallback(
    (characterId: string): boolean => {
      const curr = stateRef.current;
      if (!curr.ownedCharacters.includes(characterId)) return false;
      if (curr.selectedCharacterId === characterId) return true;
      const { prev } = applyLocalOptimistic((p) => ({ ...p, selectedCharacterId: characterId }));
      if (user) {
        const opKey = `select-char:${Date.now()}`;
        pendingOpsRef.current.add(opKey);
        void runShopTransaction(
          user.uid,
          opKey,
          (remote) => {
            if (!remote.ownedCharacters.includes(characterId)) {
              return { next: remote, error: 'Unlock this character first.' };
            }
            return { next: { ...remote, selectedCharacterId: characterId } };
          },
          prev
        );
      }
      return true;
    },
    [applyLocalOptimistic, runShopTransaction, user]
  );

  const buyShieldBundle = useCallback(
    (bundleId: 'shield-1' | 'shield-3' | 'shield-6'): PurchaseResult => {
      const bundle = SNOWBALL_SHIELD_BUNDLE_BY_ID[bundleId];
      if (!bundle) return { ok: false, reason: 'Invalid shield bundle.' };
      const opKey = 'buy-shield';
      if (pendingOpsRef.current.has(opKey)) {
        return { ok: false, reason: 'Shield purchase already in progress.' };
      }
      const curr = stateRef.current;
      if (curr.snowballShieldCount + bundle.count > MAX_SHIELD_COUNT) {
        return { ok: false, reason: `Maximum shield inventory is ${MAX_SHIELD_COUNT}.` };
      }
      if (curr.coins < bundle.price) {
        return { ok: false, reason: `Need ${bundle.price - curr.coins} more coins.` };
      }

      const { prev } = applyLocalOptimistic((p) => {
        const nextCount = Math.min(MAX_SHIELD_COUNT, p.snowballShieldCount + bundle.count);
        return {
          ...p,
          coins: p.coins - bundle.price,
          snowballShieldCount: nextCount,
          snowballShieldOwned: nextCount > 0,
        };
      });

      if (user) {
        pendingOpsRef.current.add(opKey);
        void runShopTransaction(
          user.uid,
          opKey,
          (remote) => {
            if (remote.coins < bundle.price) {
              return { next: remote, error: `Need ${bundle.price - remote.coins} more coins.` };
            }
            if (remote.snowballShieldCount + bundle.count > MAX_SHIELD_COUNT) {
              return { next: remote, error: `Maximum shield inventory is ${MAX_SHIELD_COUNT}.` };
            }
            const nextCount = remote.snowballShieldCount + bundle.count;
            return {
              next: {
                ...remote,
                coins: remote.coins - bundle.price,
                snowballShieldCount: nextCount,
                snowballShieldOwned: nextCount > 0,
              },
            };
          },
          prev
        );
      }
      return { ok: true };
    },
    [applyLocalOptimistic, runShopTransaction, user]
  );

  const buyShield = useCallback((): PurchaseResult => buyShieldBundle('shield-1'), [buyShieldBundle]);

  const consumeShield = useCallback(
    (serverRemaining?: number): boolean => {
      const curr = stateRef.current;
      const targetLocal =
        typeof serverRemaining === 'number' && Number.isFinite(serverRemaining)
          ? Math.max(0, Math.min(curr.snowballShieldCount, Math.floor(serverRemaining)))
          : curr.snowballShieldCount - 1;
      if (curr.snowballShieldCount <= 0 && targetLocal <= 0) return false;
      const nextCount = Math.max(0, Math.min(MAX_SHIELD_COUNT, targetLocal));
      const { prev } = applyLocalOptimistic((p) => ({
        ...p,
        snowballShieldCount: nextCount,
        snowballShieldOwned: nextCount > 0,
      }));
      if (user) {
        const opKey = `consume-shield:${Date.now()}`;
        pendingOpsRef.current.add(opKey);
        void runShopTransaction(
          user.uid,
          opKey,
          (remote) => {
            const count =
              typeof serverRemaining === 'number' && Number.isFinite(serverRemaining)
                ? Math.max(0, Math.min(remote.snowballShieldCount, Math.floor(serverRemaining)))
                : Math.max(0, remote.snowballShieldCount - 1);
            return {
              next: {
                ...remote,
                snowballShieldCount: count,
                snowballShieldOwned: count > 0,
              },
            };
          },
          prev
        );
      }
      return true;
    },
    [applyLocalOptimistic, runShopTransaction, user]
  );

  const buyRunnerTool = useCallback(
    (toolId: RunnerToolId): PurchaseResult => {
      const toolDef = RUNNER_TOOL_BY_ID[toolId];
      if (!toolDef) return { ok: false, reason: 'Tool not found.' };
      const opKey = `buy-tool:${toolId}`;
      if (pendingOpsRef.current.has(opKey)) {
        return { ok: false, reason: 'Purchase already in progress.' };
      }
      const curr = stateRef.current;
      if (curr.ownedRunnerTools.includes(toolId) || toolDef.price === 0) {
        return { ok: false, reason: 'Already owned.' };
      }
      if (curr.coins < toolDef.price) {
        return { ok: false, reason: `Need ${toolDef.price - curr.coins} more coins.` };
      }

      const { prev } = applyLocalOptimistic((p) => ({
        ...p,
        coins: p.coins - toolDef.price,
        ownedRunnerTools: [...p.ownedRunnerTools, toolId],
        selectedRunnerToolId: toolId,
      }));

      if (user) {
        pendingOpsRef.current.add(opKey);
        void runShopTransaction(
          user.uid,
          opKey,
          (remote) => {
            if (remote.ownedRunnerTools.includes(toolId)) {
              return { next: { ...remote, selectedRunnerToolId: toolId } };
            }
            if (remote.coins < toolDef.price) {
              return { next: remote, error: `Need ${toolDef.price - remote.coins} more coins.` };
            }
            return {
              next: {
                ...remote,
                coins: remote.coins - toolDef.price,
                ownedRunnerTools: [...remote.ownedRunnerTools, toolId],
                selectedRunnerToolId: toolId,
              },
            };
          },
          prev
        );
      }
      return { ok: true };
    },
    [applyLocalOptimistic, runShopTransaction, user]
  );

  const selectRunnerTool = useCallback(
    (toolId: RunnerToolId): boolean => {
      const curr = stateRef.current;
      if (!curr.ownedRunnerTools.includes(toolId)) return false;
      if (curr.selectedRunnerToolId === toolId) return true;
      const { prev } = applyLocalOptimistic((p) => ({ ...p, selectedRunnerToolId: toolId }));
      if (user) {
        const opKey = `select-tool:${Date.now()}`;
        pendingOpsRef.current.add(opKey);
        void runShopTransaction(
          user.uid,
          opKey,
          (remote) => {
            if (!remote.ownedRunnerTools.includes(toolId)) {
              return { next: remote, error: 'Unlock this tool first.' };
            }
            return { next: { ...remote, selectedRunnerToolId: toolId } };
          },
          prev
        );
      }
      return true;
    },
    [applyLocalOptimistic, runShopTransaction, user]
  );

  const awardCoins = useCallback(
    (amount: number) => {
      const clamped = Math.max(0, Math.min(MAX_SINGLE_REWARD, Math.floor(amount)));
      if (clamped <= 0) return;
      applyLocalOptimistic((p) => ({ ...p, coins: p.coins + clamped }));
      if (user) {
        const opKey = `award-coins:${Date.now()}`;
        pendingOpsRef.current.add(opKey);
        void runShopTransaction(user.uid, opKey, (remote) => ({
          next: { ...remote, coins: Math.min(maxCoins, remote.coins + clamped) },
        }));
      }
    },
    [applyLocalOptimistic, maxCoins, runShopTransaction, user]
  );

  const value = useMemo<PlayerProgressContextValue>(
    () => ({
      ...state,
      loading,
      lastSyncError,
      clearSyncError,
      buyCharacter,
      selectCharacter,
      buyShieldBundle,
      buyShield,
      consumeShield,
      buyRunnerTool,
      selectRunnerTool,
      awardCoins,
    }),
    [
      state,
      loading,
      lastSyncError,
      clearSyncError,
      buyCharacter,
      selectCharacter,
      buyShieldBundle,
      buyShield,
      consumeShield,
      buyRunnerTool,
      selectRunnerTool,
      awardCoins,
    ]
  );

  return <PlayerProgressContext.Provider value={value}>{children}</PlayerProgressContext.Provider>;
}

export function usePlayerProgress() {
  const ctx = useContext(PlayerProgressContext);
  if (!ctx) {
    throw new Error('usePlayerProgress must be used inside PlayerProgressProvider');
  }
  return ctx;
}
