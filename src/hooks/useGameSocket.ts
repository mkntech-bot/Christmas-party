import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext.tsx';
import type { ClientWsEvent, GameSlug, RoomSnapshot, ServerWsEvent } from '../../shared/types.ts';
import type { SnowballMatchSnapshot } from '../../shared/snowball.ts';
import type { PartyCupMatchSnapshot, RibbonColor } from '../../shared/partyCup.ts';

export function useGameSocket(characterId?: string, shieldOwned = false) {
  const { user, profile } = useAuth();
  const wsRef = useRef<WebSocket | null>(null);
  const characterIdRef = useRef(characterId || 'lia');
  characterIdRef.current = characterId || 'lia';
  const shieldOwnedRef = useRef(Boolean(shieldOwned));
  shieldOwnedRef.current = Boolean(shieldOwned);

  const [connected, setConnected] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const roomRef = useRef<RoomSnapshot | null>(null);
  roomRef.current = room;
  const [snowballState, setSnowballState] = useState<SnowballMatchSnapshot | null>(null);
  const [partyCupState, setPartyCupState] = useState<PartyCupMatchSnapshot | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [onlineCount, setOnlineCount] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);

  const sendEvent = useCallback((event: ClientWsEvent) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setAuthenticated(false);
      setRoom(null);
      setSnowballState(null);
      setPartyCupState(null);
      return;
    }

    let closedByCleanup = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = async () => {
      if (closedByCleanup) return;
      const configuredWsUrl = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = configuredWsUrl || `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = async () => {
        setConnected(true);
        setLastError(null);
        try {
          const idToken = await user.getIdToken();
          sendEvent({
            type: 'auth:verify',
            idToken,
            displayName: profile?.displayName || user.displayName || 'Player',
            avatarKey: profile?.avatarKey || 'pine-crest',
            characterId: characterIdRef.current,
            shieldOwned: shieldOwnedRef.current,
          });
        } catch {
          setLastError('Unable to verify sign-in token for live room server.');
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data) as ServerWsEvent;
          if (msg.type === 'auth:ok') {
            setAuthenticated(true);
            setClockOffsetMs(msg.serverTs - Date.now());
          } else if (msg.type === 'auth:error') {
            setAuthenticated(false);
            setLastError(msg.message);
          } else if (msg.type === 'room:state') {
            setRoom(msg.room);
            setLastError(null);
          } else if (msg.type === 'room:closed') {
            setRoom(null);
            setSnowballState(null);
            setPartyCupState(null);
            setLastError(msg.reason);
          } else if (msg.type === 'game:snowball_state') {
            setSnowballState(msg.state as SnowballMatchSnapshot);
          } else if (msg.type === 'game:party_cup_state') {
            const snap = msg.state as PartyCupMatchSnapshot;
            setClockOffsetMs(snap.serverTs - Date.now());
            setPartyCupState(snap);
          } else if (msg.type === 'presence:online_count') {
            setOnlineCount(msg.count);
          } else if (msg.type === 'error') {
            setLastError(msg.message);
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        setConnected(false);
        setAuthenticated(false);
        if (!closedByCleanup) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
    };

    void connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [user, profile?.displayName, profile?.avatarKey, sendEvent]);

  const setCharacter = useCallback(
    (nextCharacterId: string) => {
      if (!nextCharacterId) return;
      characterIdRef.current = nextCharacterId;
      if (roomRef.current?.status === 'in_game') return;
      sendEvent({
        type: 'room:set_character',
        characterId: nextCharacterId,
        shieldOwned: shieldOwnedRef.current,
      });
    },
    [sendEvent]
  );

  const createRoom = useCallback(
    (gameSlug: GameSlug, mode: string, maxPlayers: number, teamSize = 2) => {
      setSnowballState(null);
      setPartyCupState(null);
      sendEvent({
        type: 'room:create',
        gameSlug,
        mode,
        maxPlayers,
        teamSize,
        characterId: characterIdRef.current,
        shieldOwned: shieldOwnedRef.current,
      });
    },
    [sendEvent]
  );

  const joinRoom = useCallback(
    (roomCode: string) => {
      setSnowballState(null);
      setPartyCupState(null);
      sendEvent({
        type: 'room:join',
        roomCode: roomCode.trim().toUpperCase(),
        characterId: characterIdRef.current,
        shieldOwned: shieldOwnedRef.current,
      });
    },
    [sendEvent]
  );

  const leaveRoom = useCallback(() => {
    sendEvent({ type: 'room:leave' });
    setRoom(null);
    setSnowballState(null);
    setPartyCupState(null);
  }, [sendEvent]);

  const setReady = useCallback(
    (isReady: boolean) => {
      sendEvent({ type: 'room:set_ready', isReady, shieldOwned: shieldOwnedRef.current });
    },
    [sendEvent]
  );

  const setTeamSide = useCallback(
    (teamSide: 'none' | 'a' | 'b') => {
      sendEvent({ type: 'room:set_team', teamSide });
    },
    [sendEvent]
  );

  const startMatch = useCallback(() => {
    sendEvent({ type: 'room:start', shieldOwned: shieldOwnedRef.current });
  }, [sendEvent]);

  const sendSnowballInput = useCallback(
    (input: { moveX: number; moveY: number; aimAngle: number; throwBall?: boolean; reload?: boolean }) => {
      sendEvent({ type: 'game:snowball_input', ...input });
    },
    [sendEvent]
  );

  const sendSnowballAbility = useCallback(
    (abilityId: string, targetX?: number, targetY?: number) => {
      sendEvent({
        type: 'game:snowball_ability',
        abilityId,
        ...(typeof targetX === 'number' && Number.isFinite(targetX) ? { targetX } : {}),
        ...(typeof targetY === 'number' && Number.isFinite(targetY) ? { targetY } : {}),
      });
    },
    [sendEvent]
  );

  const sendSnowballShield = useCallback(() => {
    sendEvent({ type: 'game:snowball_shield' });
  }, [sendEvent]);

  const sendPartyCupReact = useCallback(() => {
    sendEvent({ type: 'game:party_cup_react' });
  }, [sendEvent]);

  const sendPartyCupReactRetry = useCallback(() => {
    sendEvent({ type: 'game:party_cup_react_retry' });
  }, [sendEvent]);

  const sendPartyCupDash = useCallback(
    (side: 'L' | 'R') => {
      sendEvent({ type: 'game:party_cup_dash', side });
    },
    [sendEvent]
  );

  const sendPartyCupSequence = useCallback(
    (color: RibbonColor) => {
      sendEvent({ type: 'game:party_cup_sequence', color });
    },
    [sendEvent]
  );

  const clearError = useCallback(() => setLastError(null), []);
  const clearSnowballState = useCallback(() => setSnowballState(null), []);
  const clearPartyCupState = useCallback(() => setPartyCupState(null), []);

  return {
    connected,
    authenticated,
    room,
    snowballState,
    partyCupState,
    clockOffsetMs,
    onlineCount,
    lastError,
    clearError,
    createRoom,
    joinRoom,
    leaveRoom,
    setReady,
    setTeamSide,
    setCharacter,
    startMatch,
    sendSnowballInput,
    sendSnowballAbility,
    sendSnowballShield,
    sendPartyCupReact,
    sendPartyCupReactRetry,
    sendPartyCupDash,
    sendPartyCupSequence,
    clearSnowballState,
    clearPartyCupState,
  };
}
