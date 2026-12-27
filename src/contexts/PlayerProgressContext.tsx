import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isOwnerAccountUser,
  OWNER_STARTING_COINS,
  OperationType,
} from '../lib/firebase.ts';
import { useAuth } from './AuthContext.tsx';
import {
  FREE_SNOWBALL_CHARACTER_IDS,
  SNOWBALL_CHARACTER_BY_ID,
  SNOWBALL_SHOP_ITEMS,
  VALID_SNOWBALL_CHARACTER_IDS,
} from '../../shared/snowballCharacters.ts';
import { RUNNER_TOOL_BY_ID, VALID_RUNNER_TOOL_IDS, type RunnerToolId } from '../../shared/runnerTools.ts';

const GUEST_STORAGE_KEY = 'cp_player_shop_v1';
const WELCOME_COINS = 500;
const MAX_SINGLE_REWARD = 500;
const DEFAULT_MAX_COINS = 1_000_000;
const OWNER_MAX_COINS = 200_000_000;

export interface PlayerProgressState {
  coins: number;
  ownedCharacters: string[];
  selectedCharacterId: string;
  snowballShieldOwned: boolean;
  ownedRunnerTools: RunnerToolId[];
  selectedRunnerToolId: RunnerToolId;
}

const DEFAULT_STATE: PlayerProgressState = {
  coins: WELCOME_COINS,
  ownedCharacters: [...FREE_SNOWBALL_CHARACTER_IDS],
  selectedCharacterId: FREE_SNOWBALL_CHARACTER_IDS[0],
  snowballShieldOwned: false,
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

  return {
    coins,
    ownedCharacters,
    selectedCharacterId,
    snowballShieldOwned: Boolean(raw?.snowballShieldOwned),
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

export interface PurchaseResult {
  ok: boolean;
  reason?: string;
}

interface PlayerProgressContextValue extends PlayerProgressState {
  loading: boolean;
  buyCharacter: (characterId: string) => PurchaseResult;
  selectCharacter: (characterId: string) => boolean;
  buyShield: () => PurchaseResult;
  buyRunnerTool: (toolId: RunnerToolId) => PurchaseResult;
  selectRunnerTool: (toolId: RunnerToolId) => boolean;
  awardCoins: (amount: number) => void;
}

const PlayerProgressContext = createContext<PlayerProgressContextValue | null>(null);

export function PlayerProgressProvider({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();
  const [state, setState] = useState<PlayerProgressState>(() => readGuestStorage());
  const [loading, setLoading] = useState(true);
  const stateRef = useRef(state);
  stateRef.current = state;

  const persistRemote = useCallback(async (uid: string, next: PlayerProgressState) => {
    const path = `gameShop/${uid}`;
    try {
      await setDoc(doc(db, 'gameShop', uid), {
        uid,
        coins: next.coins,
        ownedCharacters: next.ownedCharacters,
        selectedCharacterId: next.selectedCharacterId,
        snowballShieldOwned: next.snowballShieldOwned,
        ownedRunnerTools: next.ownedRunnerTools,
        selectedRunnerToolId: next.selectedRunnerToolId,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.error('Failed to persist game shop state', error);
      try {
        handleFirestoreError(error, OperationType.WRITE, path);
      } catch {
        // Keep local optimistic state intact without crashing active gameplay
      }
    }
  }, []);

  const isOwnerAccount = isOwnerAccountUser(user);
  const maxCoins = isOwnerAccount ? OWNER_MAX_COINS : DEFAULT_MAX_COINS;

  const commitState = useCallback(
    (updater: (prev: PlayerProgressState) => PlayerProgressState) => {
      const next = sanitizeState(updater(stateRef.current), maxCoins);
      stateRef.current = next;
      setState(next);
      writeGuestStorage(next);
      if (user) {
        void persistRemote(user.uid, next);
      }
    },
    [user, persistRemote, maxCoins]
  );

  // Sync from Firestore when signed in; fallback to localStorage for guests
  useEffect(() => {
    if (!authReady) return;
    let active = true;

    if (!user) {
      const guest = readGuestStorage();
      stateRef.current = guest;
      setState(guest);
      setLoading(false);
      return;
    }

    setLoading(true);
    const uid = user.uid;
    const shopRef = doc(db, 'gameShop', uid);

    getDoc(shopRef)
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          let loaded = sanitizeState(snap.data() as Partial<PlayerProgressState>, maxCoins);
          if (isOwnerAccount && loaded.coins < 1_000_000) {
            loaded = sanitizeState({ ...loaded, coins: OWNER_STARTING_COINS }, maxCoins);
            void persistRemote(uid, loaded);
          }
          stateRef.current = loaded;
          setState(loaded);
          writeGuestStorage(loaded);
        } else {
          // Initialize new Firestore gameShop doc cleanly within security rules (owner starts with 110M)
          const initial = sanitizeState(
            {
              ...DEFAULT_STATE,
              coins: isOwnerAccount ? OWNER_STARTING_COINS : WELCOME_COINS,
            },
            maxCoins
          );
          stateRef.current = initial;
          setState(initial);
          writeGuestStorage(initial);
          void persistRemote(uid, initial);
        }
      })
      .catch((error) => {
        console.error('Failed to load game shop state:', error);
        if (active) {
          const guest = readGuestStorage();
          stateRef.current = guest;
          setState(guest);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, authReady, persistRemote, isOwnerAccount, maxCoins]);

  const buyCharacter = useCallback(
    (characterId: string): PurchaseResult => {
      const charDef = SNOWBALL_CHARACTER_BY_ID[characterId];
      if (!charDef) return { ok: false, reason: 'Character not found.' };
      const curr = stateRef.current;
      if (curr.ownedCharacters.includes(characterId) || charDef.price === 0) {
        return { ok: false, reason: 'Already owned.' };
      }
      if (curr.coins < charDef.price) {
        return { ok: false, reason: `Need ${charDef.price - curr.coins} more coins.` };
      }
      commitState((prev) => ({
        ...prev,
        coins: prev.coins - charDef.price,
        ownedCharacters: [...prev.ownedCharacters, characterId],
        selectedCharacterId: characterId,
      }));
      return { ok: true };
    },
    [commitState]
  );

  const selectCharacter = useCallback(
    (characterId: string): boolean => {
      const curr = stateRef.current;
      if (!curr.ownedCharacters.includes(characterId)) return false;
      if (curr.selectedCharacterId === characterId) return true;
      commitState((prev) => ({ ...prev, selectedCharacterId: characterId }));
      return true;
    },
    [commitState]
  );

  const buyShield = useCallback((): PurchaseResult => {
    const shieldItem = SNOWBALL_SHOP_ITEMS[0];
    const curr = stateRef.current;
    if (curr.snowballShieldOwned) return { ok: false, reason: 'Already owned.' };
    if (curr.coins < shieldItem.price) {
      return { ok: false, reason: `Need ${shieldItem.price - curr.coins} more coins.` };
    }
    commitState((prev) => ({
      ...prev,
      coins: prev.coins - shieldItem.price,
      snowballShieldOwned: true,
    }));
    return { ok: true };
  }, [commitState]);

  const buyRunnerTool = useCallback(
    (toolId: RunnerToolId): PurchaseResult => {
      const toolDef = RUNNER_TOOL_BY_ID[toolId];
      if (!toolDef) return { ok: false, reason: 'Tool not found.' };
      const curr = stateRef.current;
      if (curr.ownedRunnerTools.includes(toolId) || toolDef.price === 0) {
        return { ok: false, reason: 'Already owned.' };
      }
      if (curr.coins < toolDef.price) {
        return { ok: false, reason: `Need ${toolDef.price - curr.coins} more coins.` };
      }
      commitState((prev) => ({
        ...prev,
        coins: prev.coins - toolDef.price,
        ownedRunnerTools: [...prev.ownedRunnerTools, toolId],
        selectedRunnerToolId: toolId,
      }));
      return { ok: true };
    },
    [commitState]
  );

  const selectRunnerTool = useCallback(
    (toolId: RunnerToolId): boolean => {
      const curr = stateRef.current;
      if (!curr.ownedRunnerTools.includes(toolId)) return false;
      if (curr.selectedRunnerToolId === toolId) return true;
      commitState((prev) => ({ ...prev, selectedRunnerToolId: toolId }));
      return true;
    },
    [commitState]
  );

  const awardCoins = useCallback(
    (amount: number) => {
      const clamped = Math.max(0, Math.min(MAX_SINGLE_REWARD, Math.floor(amount)));
      if (clamped <= 0) return;
      commitState((prev) => ({ ...prev, coins: prev.coins + clamped }));
    },
    [commitState]
  );

  const value = useMemo<PlayerProgressContextValue>(
    () => ({
      ...state,
      loading,
      buyCharacter,
      selectCharacter,
      buyShield,
      buyRunnerTool,
      selectRunnerTool,
      awardCoins,
    }),
    [state, loading, buyCharacter, selectCharacter, buyShield, buyRunnerTool, selectRunnerTool, awardCoins]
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
