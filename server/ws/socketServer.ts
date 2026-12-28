import type http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import { verifyIdToken } from '../auth.ts';
import { RoomManager } from './roomManager.ts';
import { SnowballArenaEngine } from '../games/snowballEngine.ts';
import { PartyCupEngine } from '../games/partyCupEngine.ts';
import { getGameBySlug } from '../../shared/games/registry.ts';
import { VALID_SNOWBALL_CHARACTER_IDS } from '../../shared/snowballCharacters.ts';
import { sanitizeAbilityGroup, type SnowballAbilityGroup } from '../../shared/snowball.ts';
import type { ServerWsEvent } from '../../shared/types.ts';

interface ClientSession {
  socket: WebSocket;
  uid: string | null;
  displayName: string;
  avatarKey: string;
  characterId: string;
  abilityGroup: SnowballAbilityGroup;
  shieldOwned: boolean;
  shieldCount: number;
  emailVerified: boolean;
  isAlive: boolean;
  rateTokens: number;
  lastRefill: number;
}

const sanitizeCharacterId = (id?: string) =>
  id && VALID_SNOWBALL_CHARACTER_IDS.has(id) ? id : 'lia';

const sanitizeShieldCount = (count?: number, owned?: boolean) => {
  if (typeof count === 'number' && Number.isFinite(count)) {
    return Math.max(0, Math.min(999, Math.floor(count)));
  }
  return owned ? 1 : 0;
};

const abilityGroupSchema = z.enum(['all', 'bolt', 'heal', 'blast', 'shield']);

const clientEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('auth:verify'),
    idToken: z.string().min(10).max(4096),
    displayName: z.string().min(1).max(40),
    avatarKey: z.string().max(64).optional(),
    characterId: z.string().max(48).optional(),
    abilityGroup: abilityGroupSchema.optional(),
    shieldOwned: z.boolean().optional(),
    shieldCount: z.number().int().min(0).max(999).optional(),
  }),
  z.object({
    type: z.literal('room:create'),
    gameSlug: z.enum([
      'snowball-fight-arena',
      'hidden-present-hunt',
      'christmas-mini-games',
      'christmas-puzzle-challenge',
      'african-christmas-runner',
    ]),
    mode: z.string().min(1).max(48),
    maxPlayers: z.number().int().min(1).max(10),
    teamSize: z.number().int().min(1).max(5).optional(),
    characterId: z.string().max(48).optional(),
    abilityGroup: abilityGroupSchema.optional(),
    shieldOwned: z.boolean().optional(),
    shieldCount: z.number().int().min(0).max(999).optional(),
  }),
  z.object({
    type: z.literal('room:join'),
    roomCode: z.string().min(6).max(6),
    characterId: z.string().max(48).optional(),
    abilityGroup: abilityGroupSchema.optional(),
    shieldOwned: z.boolean().optional(),
    shieldCount: z.number().int().min(0).max(999).optional(),
  }),
  z.object({ type: z.literal('room:leave') }),
  z.object({
    type: z.literal('room:set_ready'),
    isReady: z.boolean(),
    shieldOwned: z.boolean().optional(),
    shieldCount: z.number().int().min(0).max(999).optional(),
  }),
  z.object({ type: z.literal('room:set_team'), teamSide: z.enum(['none', 'a', 'b']) }),
  z.object({
    type: z.literal('room:set_character'),
    characterId: z.string().min(1).max(48),
    shieldOwned: z.boolean().optional(),
    shieldCount: z.number().int().min(0).max(999).optional(),
  }),
  z.object({
    type: z.literal('room:set_ability_group'),
    abilityGroup: abilityGroupSchema,
  }),
  z.object({
    type: z.literal('room:start'),
    shieldOwned: z.boolean().optional(),
    shieldCount: z.number().int().min(0).max(999).optional(),
  }),
  z.object({
    type: z.literal('game:snowball_input'),
    moveX: z.number().finite().min(-1).max(1),
    moveY: z.number().finite().min(-1).max(1),
    aimAngle: z.number().finite(),
    throwBall: z.boolean().optional(),
    reload: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('game:snowball_ability'),
    abilityId: z.string().min(1).max(64),
    targetX: z.number().finite().optional(),
    targetY: z.number().finite().optional(),
  }),
  z.object({ type: z.literal('game:snowball_shield') }),
  z.object({ type: z.literal('game:party_cup_react') }),
  z.object({ type: z.literal('game:party_cup_react_retry') }),
  z.object({ type: z.literal('game:party_cup_dash'), side: z.enum(['L', 'R']) }),
  z.object({ type: z.literal('game:party_cup_sequence'), color: z.enum(['RED', 'GREEN', 'GOLD']) }),
  z.object({ type: z.literal('ping'), clientTs: z.number() }),
]);

export function attachAuthoritativeSocketServer(server: http.Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    const pathname = req.url ? req.url.split('?')[0] : '';
    if (pathname !== '/ws') return;
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });
  const roomManager = new RoomManager();
  const socketsByUid = new Map<string, ClientSession>();
  const snowballEngines = new Map<string, SnowballArenaEngine>();
  const partyCupEngines = new Map<string, PartyCupEngine>();

  const send = (ws: WebSocket, event: ServerWsEvent) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
    }
  };

  const broadcastRoom = (roomId: string) => {
    const snapshot = roomManager.getRoomSnapshot(roomId);
    if (!snapshot) return;
    for (const uid of roomManager.getRoomPlayerUids(roomId)) {
      const target = socketsByUid.get(uid);
      if (target) send(target.socket, { type: 'room:state', room: snapshot });
    }
  };

  const broadcastOnlineCount = () => {
    const event: ServerWsEvent = { type: 'presence:online_count', count: socketsByUid.size };
    for (const session of socketsByUid.values()) {
      send(session.socket, event);
    }
  };

  const consumeRateToken = (session: ClientSession): boolean => {
    const now = Date.now();
    const elapsed = (now - session.lastRefill) / 1000;
    session.rateTokens = Math.min(60, session.rateTokens + elapsed * 30);
    session.lastRefill = now;
    if (session.rateTokens < 1) return false;
    session.rateTokens -= 1;
    return true;
  };

  // Heartbeat sweep to detect dropped mobile/desktop connections
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((ws) => {
      const session = (ws as WebSocket & { __session?: ClientSession }).__session;
      if (!session) return;
      if (!session.isAlive) {
        ws.terminate();
        return;
      }
      session.isAlive = false;
      ws.ping();
    });
  }, 30_000);

  wss.on('close', () => clearInterval(heartbeatInterval));

  wss.on('connection', (socket) => {
    const session: ClientSession = {
      socket,
      uid: null,
      displayName: 'Player',
      avatarKey: 'snowflake',
      characterId: 'lia',
      abilityGroup: 'all',
      shieldOwned: false,
      shieldCount: 0,
      emailVerified: false,
      isAlive: true,
      rateTokens: 60,
      lastRefill: Date.now(),
    };
    (socket as WebSocket & { __session?: ClientSession }).__session = session;

    socket.on('pong', () => {
      session.isAlive = true;
    });

    socket.on('message', async (raw) => {
      if (!consumeRateToken(session)) {
        send(socket, { type: 'error', code: 'RATE_LIMITED', message: 'Too many requests.' });
        return;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw.toString());
      } catch {
        send(socket, { type: 'error', code: 'BAD_JSON', message: 'Malformed message.' });
        return;
      }

      const parsed = clientEventSchema.safeParse(parsedJson);
      if (!parsed.success) {
        send(socket, { type: 'error', code: 'INVALID_EVENT', message: 'Invalid message payload.' });
        return;
      }

      const msg = parsed.data;
      if (msg.type === 'ping') {
        send(socket, { type: 'pong', clientTs: msg.clientTs, serverTs: Date.now() });
        return;
      }

      if (msg.type === 'auth:verify') {
        try {
          const caller = await verifyIdToken(msg.idToken);
          session.uid = caller.uid;
          session.emailVerified = caller.emailVerified;
          session.displayName = msg.displayName;
          session.avatarKey = msg.avatarKey || 'snowflake';
          session.characterId = sanitizeCharacterId(msg.characterId);
          session.abilityGroup = sanitizeAbilityGroup(msg.abilityGroup);
          session.shieldCount = sanitizeShieldCount(msg.shieldCount, msg.shieldOwned);
          session.shieldOwned = session.shieldCount > 0;
          socketsByUid.set(caller.uid, session);

          send(socket, {
            type: 'auth:ok',
            uid: caller.uid,
            emailVerified: caller.emailVerified,
            serverTs: Date.now(),
          });
          broadcastOnlineCount();

          // Re-sync existing room & live match if player is reconnecting inside grace window
          const existingRoom = roomManager.getRoomForPlayer(caller.uid);
          if (existingRoom) {
            const rejoined = roomManager.joinRoomByCode({
              roomCode: existingRoom.roomCode,
              uid: caller.uid,
              displayName: session.displayName,
              avatarKey: session.avatarKey,
              characterId: session.characterId,
              abilityGroup: session.abilityGroup,
            });
            // Keep session characterId & abilityGroup aligned with authoritative room state on reconnect
            const myRoomPlayer = rejoined.players.find((p) => p.uid === caller.uid);
            if (myRoomPlayer?.characterId) {
              session.characterId = sanitizeCharacterId(myRoomPlayer.characterId);
            }
            if (myRoomPlayer?.abilityGroup) {
              session.abilityGroup = sanitizeAbilityGroup(myRoomPlayer.abilityGroup);
            }
            broadcastRoom(rejoined.roomId);
            const activeSnowball = snowballEngines.get(rejoined.roomId);
            if (activeSnowball) {
              activeSnowball.setPlayerConnection(caller.uid, true);
              send(socket, { type: 'game:snowball_state', state: activeSnowball.getSnapshot() });
            }
            const activeCup = partyCupEngines.get(rejoined.roomId);
            if (activeCup) {
              activeCup.setPlayerConnection(caller.uid, true);
              send(socket, { type: 'game:party_cup_state', state: activeCup.getSnapshot() });
            }
          }
        } catch {
          send(socket, { type: 'auth:error', message: 'Authentication token verification failed.' });
        }
        return;
      }

      if (!session.uid) {
        send(socket, { type: 'error', code: 'UNAUTHENTICATED', message: 'Sign in required.' });
        return;
      }

      try {
        if (msg.type === 'room:create') {
          const prevRoom = roomManager.getRoomForPlayer(session.uid);
          const charId = sanitizeCharacterId(msg.characterId ?? session.characterId);
          const group = sanitizeAbilityGroup(msg.abilityGroup ?? session.abilityGroup);
          session.characterId = charId;
          session.abilityGroup = group;
          if (typeof msg.shieldCount === 'number' || typeof msg.shieldOwned === 'boolean') {
            session.shieldCount = sanitizeShieldCount(msg.shieldCount, msg.shieldOwned);
            session.shieldOwned = session.shieldCount > 0;
          }
          const room = roomManager.createRoom({
            hostUid: session.uid,
            displayName: session.displayName,
            avatarKey: session.avatarKey,
            characterId: charId,
            abilityGroup: group,
            gameSlug: msg.gameSlug,
            mode: msg.mode,
            maxPlayers: msg.maxPlayers,
            teamSize: msg.teamSize,
          });
          if (prevRoom && prevRoom.roomId !== room.roomId) {
            snowballEngines.get(prevRoom.roomId)?.removePlayer(session.uid);
            partyCupEngines.get(prevRoom.roomId)?.removePlayer(session.uid);
            const prevSnap = roomManager.getRoomSnapshot(prevRoom.roomId);
            if (!prevSnap) {
              snowballEngines.get(prevRoom.roomId)?.stop();
              snowballEngines.delete(prevRoom.roomId);
              partyCupEngines.get(prevRoom.roomId)?.stop();
              partyCupEngines.delete(prevRoom.roomId);
            } else {
              broadcastRoom(prevRoom.roomId);
            }
          }
          send(socket, { type: 'room:state', room });
        } else if (msg.type === 'room:join') {
          const prevRoom = roomManager.getRoomForPlayer(session.uid);
          const charId = sanitizeCharacterId(msg.characterId ?? session.characterId);
          const group = sanitizeAbilityGroup(msg.abilityGroup ?? session.abilityGroup);
          session.characterId = charId;
          session.abilityGroup = group;
          if (typeof msg.shieldCount === 'number' || typeof msg.shieldOwned === 'boolean') {
            session.shieldCount = sanitizeShieldCount(msg.shieldCount, msg.shieldOwned);
            session.shieldOwned = session.shieldCount > 0;
          }
          const room = roomManager.joinRoomByCode({
            roomCode: msg.roomCode,
            uid: session.uid,
            displayName: session.displayName,
            avatarKey: session.avatarKey,
            characterId: charId,
            abilityGroup: group,
          });
          const myRoomPlayer = room.players.find((p) => p.uid === session.uid);
          if (myRoomPlayer?.characterId) {
            session.characterId = sanitizeCharacterId(myRoomPlayer.characterId);
          }
          if (myRoomPlayer?.abilityGroup) {
            session.abilityGroup = sanitizeAbilityGroup(myRoomPlayer.abilityGroup);
          }
          if (prevRoom && prevRoom.roomId !== room.roomId) {
            snowballEngines.get(prevRoom.roomId)?.removePlayer(session.uid);
            partyCupEngines.get(prevRoom.roomId)?.removePlayer(session.uid);
            const prevSnap = roomManager.getRoomSnapshot(prevRoom.roomId);
            if (!prevSnap) {
              snowballEngines.get(prevRoom.roomId)?.stop();
              snowballEngines.delete(prevRoom.roomId);
              partyCupEngines.get(prevRoom.roomId)?.stop();
              partyCupEngines.delete(prevRoom.roomId);
            } else {
              broadcastRoom(prevRoom.roomId);
            }
          }
          broadcastRoom(room.roomId);
          const activeSnowball = snowballEngines.get(room.roomId);
          if (activeSnowball) {
            activeSnowball.setPlayerConnection(session.uid, true);
            send(socket, { type: 'game:snowball_state', state: activeSnowball.getSnapshot() });
          }
          const activeCup = partyCupEngines.get(room.roomId);
          if (activeCup) {
            activeCup.setPlayerConnection(session.uid, true);
            send(socket, { type: 'game:party_cup_state', state: activeCup.getSnapshot() });
          }
        } else if (msg.type === 'room:leave') {
          const previous = roomManager.getRoomForPlayer(session.uid);
          const updated = roomManager.leaveRoom(session.uid);
          if (previous) {
            snowballEngines.get(previous.roomId)?.removePlayer(session.uid);
            partyCupEngines.get(previous.roomId)?.removePlayer(session.uid);
            if (updated) {
              broadcastRoom(updated.roomId);
            } else {
              snowballEngines.get(previous.roomId)?.stop();
              snowballEngines.delete(previous.roomId);
              partyCupEngines.get(previous.roomId)?.stop();
              partyCupEngines.delete(previous.roomId);
            }
          }
        } else if (msg.type === 'room:set_ready') {
          if (typeof msg.shieldCount === 'number' || typeof msg.shieldOwned === 'boolean') {
            session.shieldCount = sanitizeShieldCount(msg.shieldCount, msg.shieldOwned);
            session.shieldOwned = session.shieldCount > 0;
          }
          const updated = roomManager.setReady(session.uid, msg.isReady);
          if (updated) broadcastRoom(updated.roomId);
        } else if (msg.type === 'room:set_team') {
          const updated = roomManager.setTeamSide(session.uid, msg.teamSide);
          if (updated) broadcastRoom(updated.roomId);
        } else if (msg.type === 'room:set_character') {
          if (typeof msg.shieldCount === 'number' || typeof msg.shieldOwned === 'boolean') {
            session.shieldCount = sanitizeShieldCount(msg.shieldCount, msg.shieldOwned);
            session.shieldOwned = session.shieldCount > 0;
          }
          const charId = sanitizeCharacterId(msg.characterId);
          session.characterId = charId;
          const updated = roomManager.setCharacter(session.uid, charId);
          if (updated) {
            broadcastRoom(updated.roomId);
            partyCupEngines.get(updated.roomId)?.updatePlayerCharacter(session.uid, charId);
          }
        } else if (msg.type === 'room:set_ability_group') {
          const group = sanitizeAbilityGroup(msg.abilityGroup);
          session.abilityGroup = group;
          const updated = roomManager.setAbilityGroup(session.uid, group);
          if (updated) broadcastRoom(updated.roomId);
        } else if (msg.type === 'room:start') {
          if (typeof msg.shieldCount === 'number' || typeof msg.shieldOwned === 'boolean') {
            session.shieldCount = sanitizeShieldCount(msg.shieldCount, msg.shieldOwned);
            session.shieldOwned = session.shieldCount > 0;
          }
          const room = roomManager.getRoomForPlayer(session.uid);
          if (!room) {
            send(socket, { type: 'error', code: 'NO_ROOM', message: 'Join or create a room first.' });
            return;
          }
          if (room.hostId !== session.uid) {
            send(socket, { type: 'error', code: 'NOT_HOST', message: 'Only the host can start the match.' });
            return;
          }
          const gameDef = getGameBySlug(room.gameSlug);
          const modeDef = gameDef?.modes.find((m) => m.id === room.mode);
          const requiredPlayers = Math.max(2, modeDef?.minPlayers ?? 2);
          const connectedCount = room.players.filter((p) => p.connected).length;
          if (connectedCount < requiredPlayers) {
            send(socket, {
              type: 'error',
              code: 'NOT_ENOUGH_PLAYERS',
              message: `Need at least ${requiredPlayers} connected players to start (currently ${connectedCount}/${room.maxPlayers}).`,
            });
            return;
          }
          if (room.gameSlug === 'snowball-fight-arena') {
            if (room.status === 'in_game') {
              send(socket, {
                type: 'error',
                code: 'MATCH_IN_PROGRESS',
                message: 'A match is already running in this room.',
              });
              return;
            }
            const connectedPlayers = room.players.filter((p) => p.connected);
            const missingChar = connectedPlayers.find(
              (p) => !p.characterId || !VALID_SNOWBALL_CHARACTER_IDS.has(p.characterId)
            );
            if (missingChar) {
              send(socket, {
                type: 'error',
                code: 'CHARACTER_REQUIRED',
                message: `${missingChar.displayName} must select a character first.`,
              });
              return;
            }
            if (room.status !== 'waiting' && room.status !== 'finished') {
              send(socket, {
                type: 'error',
                code: 'ROOM_NOT_READY',
                message: 'This room is not ready to start another match.',
              });
              return;
            }
            // A host may start the first match once every other connected player is ready.
            // After a match, the same rule applies to rematches: all connected non-host
            // players must explicitly opt in before a new engine can be created.
            const unready = connectedPlayers.filter((p) => p.uid !== room.hostId && !p.isReady);
            if (unready.length > 0) {
              send(socket, {
                type: 'error',
                code: 'PLAYERS_NOT_READY',
                message: `Waiting for ${unready.map((p) => p.displayName).join(', ')} to ready up.`,
              });
              return;
            }
            snowballEngines.get(room.roomId)?.stop();
            snowballEngines.delete(room.roomId);
            roomManager.setRoomStatus(room.roomId, 'in_game');
            const freshRoom = roomManager.getRoomSnapshot(room.roomId) ?? room;
            broadcastRoom(room.roomId);
            const shieldMap = new Map<string, number>();
            for (const p of freshRoom.players) {
              shieldMap.set(p.uid, socketsByUid.get(p.uid)?.shieldCount ?? 0);
            }
            const broadcastState = (state: unknown) => {
              for (const uid of roomManager.getRoomPlayerUids(room.roomId)) {
                const target = socketsByUid.get(uid);
                if (target) send(target.socket, { type: 'game:snowball_state', state });
              }
            };
            const broadcastTick = (tick: unknown) => {
              for (const uid of roomManager.getRoomPlayerUids(room.roomId)) {
                const target = socketsByUid.get(uid);
                if (target) send(target.socket, { type: 'game:snowball_tick', tick });
              }
            };
            const engine = new SnowballArenaEngine(
              freshRoom,
              broadcastState,
              (finalState) => {
                broadcastState(finalState);
                snowballEngines.delete(room.roomId);
                roomManager.resetPlayersReady(room.roomId);
                roomManager.setRoomStatus(room.roomId, 'finished');
                broadcastRoom(room.roomId);
              },
              shieldMap,
              broadcastTick
            );
            snowballEngines.set(room.roomId, engine);
            broadcastState(engine.getSnapshot());
          } else if (room.gameSlug === 'christmas-mini-games') {
            partyCupEngines.get(room.roomId)?.stop();
            roomManager.setRoomStatus(room.roomId, 'in_game');
            broadcastRoom(room.roomId);
            const broadcastCup = (state: unknown) => {
              for (const uid of roomManager.getRoomPlayerUids(room.roomId)) {
                const target = socketsByUid.get(uid);
                if (target) send(target.socket, { type: 'game:party_cup_state', state });
              }
            };
            const cup = new PartyCupEngine(room, broadcastCup, (finalState) => {
              broadcastCup(finalState);
              partyCupEngines.delete(room.roomId);
              roomManager.setRoomStatus(room.roomId, 'waiting');
              broadcastRoom(room.roomId);
            });
            partyCupEngines.set(room.roomId, cup);
          } else {
            send(socket, {
              type: 'error',
              code: 'USE_SOLO_OR_SUPPORTED',
              message: 'Live multiplayer sync is active for Snowball Fight Arena and Christmas Party Cup.',
            });
          }
        } else if (msg.type === 'game:snowball_input') {
          const room = roomManager.getRoomForPlayer(session.uid);
          if (!room) return;
          const engine = snowballEngines.get(room.roomId);
          engine?.applyInput(session.uid, msg);
        } else if (msg.type === 'game:snowball_ability') {
          const room = roomManager.getRoomForPlayer(session.uid);
          if (!room) return;
          const engine = snowballEngines.get(room.roomId);
          engine?.applyAbility(session.uid, msg.abilityId, msg.targetX, msg.targetY);
        } else if (msg.type === 'game:snowball_shield') {
          const room = roomManager.getRoomForPlayer(session.uid);
          if (!room) return;
          const engine = snowballEngines.get(room.roomId);
          engine?.applyShield(session.uid);
        } else if (msg.type === 'game:party_cup_react') {
          const room = roomManager.getRoomForPlayer(session.uid);
          if (!room) return;
          partyCupEngines.get(room.roomId)?.handleReactionTap(session.uid);
        } else if (msg.type === 'game:party_cup_react_retry') {
          const room = roomManager.getRoomForPlayer(session.uid);
          if (!room) return;
          partyCupEngines.get(room.roomId)?.handleReactionRetry(session.uid);
        } else if (msg.type === 'game:party_cup_dash') {
          const room = roomManager.getRoomForPlayer(session.uid);
          if (!room) return;
          partyCupEngines.get(room.roomId)?.handleDashStep(session.uid, msg.side);
        } else if (msg.type === 'game:party_cup_sequence') {
          const room = roomManager.getRoomForPlayer(session.uid);
          if (!room) return;
          partyCupEngines.get(room.roomId)?.handleSequenceTap(session.uid, msg.color);
        }
      } catch (err) {
        send(socket, {
          type: 'error',
          code: 'ROOM_ERROR',
          message: err instanceof Error ? err.message : 'Unable to process room action.',
        });
      }
    });

    socket.on('close', () => {
      if (!session.uid) return;
      const uid = session.uid;
      if (socketsByUid.get(uid)?.socket !== socket) {
        return;
      }
      socketsByUid.delete(uid);
      broadcastOnlineCount();
      const activeRoom = roomManager.getRoomForPlayer(uid);
      if (activeRoom) {
        snowballEngines.get(activeRoom.roomId)?.setPlayerConnection(uid, false);
        partyCupEngines.get(activeRoom.roomId)?.setPlayerConnection(uid, false);
      }
      roomManager.markDisconnected(uid, (roomId, updatedSnapshot) => {
        if (updatedSnapshot) {
          broadcastRoom(roomId);
          snowballEngines.get(roomId)?.removePlayer(uid);
          partyCupEngines.get(roomId)?.removePlayer(uid);
        } else {
          snowballEngines.get(roomId)?.stop();
          snowballEngines.delete(roomId);
          partyCupEngines.get(roomId)?.stop();
          partyCupEngines.delete(roomId);
        }
      });
    });
  });

  return { roomManager, getOnlineCount: () => socketsByUid.size };
}
