import crypto from 'node:crypto';
import type { GameSlug, RoomPlayerState, RoomSnapshot } from '../../shared/types.ts';
import type { SnowballAbilityGroup } from '../../shared/snowball.ts';
import { getGameBySlug } from '../../shared/games/registry.ts';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DISCONNECT_GRACE_MS = 45_000;

interface InternalRoom extends RoomSnapshot {
  graceTimers: Map<string, ReturnType<typeof setTimeout>>;
}

export class RoomManager {
  private roomsById = new Map<string, InternalRoom>();
  private roomIdByCode = new Map<string, string>();
  private playerRoomMap = new Map<string, string>();

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 25; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
      }
      if (!this.roomIdByCode.has(code)) return code;
    }
    throw new Error('Unable to allocate unique room code.');
  }

  private toSnapshot(room: InternalRoom): RoomSnapshot {
    const { graceTimers: _ignored, ...snapshot } = room;
    return {
      ...snapshot,
      players: room.players.map((p) => ({ ...p })),
    };
  }

  public getRoomSnapshot(roomId: string): RoomSnapshot | null {
    const room = this.roomsById.get(roomId);
    return room ? this.toSnapshot(room) : null;
  }

  public getRoomForPlayer(uid: string): RoomSnapshot | null {
    const roomId = this.playerRoomMap.get(uid);
    return roomId ? this.getRoomSnapshot(roomId) : null;
  }

  public getRoomPlayerUids(roomId: string): string[] {
    const room = this.roomsById.get(roomId);
    return room ? room.players.map((p) => p.uid) : [];
  }

  public createRoom(params: {
    hostUid: string;
    displayName: string;
    avatarKey: string;
    characterId?: string;
    abilityGroup?: SnowballAbilityGroup;
    gameSlug: GameSlug;
    mode: string;
    maxPlayers: number;
    teamSize?: number;
  }): RoomSnapshot {
    const game = getGameBySlug(params.gameSlug);
    if (!game) throw new Error('Unknown game selected.');
    const modeDef = game.modes.find((m) => m.id === params.mode);
    if (!modeDef) throw new Error('Invalid game mode selected.');

    // Leave any previous room first
    this.leaveRoom(params.hostUid);

    const clampedMax = Math.max(modeDef.minPlayers, Math.min(modeDef.maxPlayers, params.maxPlayers));
    const roomId = crypto.randomUUID();
    const roomCode = this.generateUniqueCode();
    const now = Date.now();

    const hostPlayer: RoomPlayerState = {
      uid: params.hostUid,
      displayName: params.displayName.slice(0, 40) || 'Player',
      avatarKey: params.avatarKey.slice(0, 64) || 'snowflake',
      characterId: params.characterId || 'lia',
      abilityGroup: params.abilityGroup || 'all',
      teamSide: modeDef.isTeamMode ? 'a' : 'none',
      isReady: false,
      connected: true,
      disconnectedAt: null,
      joinedAt: now,
    };

    const room: InternalRoom = {
      roomId,
      roomCode,
      gameSlug: params.gameSlug,
      mode: modeDef.id,
      visibility: 'private',
      hostId: params.hostUid,
      teamChallengeId: null,
      teamSize: Math.max(1, Math.min(5, params.teamSize ?? 2)),
      maxPlayers: clampedMax,
      status: 'waiting',
      countdownEndsAt: null,
      players: [hostPlayer],
      createdAt: now,
      graceTimers: new Map(),
    };

    this.roomsById.set(roomId, room);
    this.roomIdByCode.set(roomCode, roomId);
    this.playerRoomMap.set(params.hostUid, roomId);
    return this.toSnapshot(room);
  }

  public joinRoomByCode(params: {
    roomCode: string;
    uid: string;
    displayName: string;
    avatarKey: string;
    characterId?: string;
    abilityGroup?: SnowballAbilityGroup;
  }): RoomSnapshot {
    const normalized = params.roomCode.trim().toUpperCase();
    const roomId = this.roomIdByCode.get(normalized);
    if (!roomId) throw new Error('Room code not found.');
    const room = this.roomsById.get(roomId);
    if (!room) throw new Error('Room is no longer active.');

    const existing = room.players.find((p) => p.uid === params.uid);
    if (existing) {
      // Idempotent reconnect: preserve existing characterId & abilityGroup unless missing
      existing.connected = true;
      existing.disconnectedAt = null;
      if (!existing.characterId && params.characterId) {
        existing.characterId = params.characterId;
      }
      if (!existing.abilityGroup && params.abilityGroup) {
        existing.abilityGroup = params.abilityGroup;
      }
      const timer = room.graceTimers.get(params.uid);
      if (timer) {
        clearTimeout(timer);
        room.graceTimers.delete(params.uid);
      }
      this.playerRoomMap.set(params.uid, roomId);
      return this.toSnapshot(room);
    }

    if (room.status !== 'waiting') {
      throw new Error('This match has already started.');
    }
    if (room.players.length >= room.maxPlayers) {
      throw new Error('Room is full.');
    }

    this.leaveRoom(params.uid);

    const game = getGameBySlug(room.gameSlug);
    const modeDef = game?.modes.find((m) => m.id === room.mode);
    let teamSide: 'none' | 'a' | 'b' = 'none';
    if (modeDef?.isTeamMode) {
      const aCount = room.players.filter((p) => p.teamSide === 'a').length;
      const bCount = room.players.filter((p) => p.teamSide === 'b').length;
      teamSide = aCount <= bCount ? 'a' : 'b';
    }

    room.players.push({
      uid: params.uid,
      displayName: params.displayName.slice(0, 40) || 'Player',
      avatarKey: params.avatarKey.slice(0, 64) || 'snowflake',
      characterId: params.characterId || 'lia',
      abilityGroup: params.abilityGroup || 'all',
      teamSide,
      isReady: false,
      connected: true,
      disconnectedAt: null,
      joinedAt: Date.now(),
    });
    this.playerRoomMap.set(params.uid, roomId);
    return this.toSnapshot(room);
  }

  public setReady(uid: string, isReady: boolean): RoomSnapshot | null {
    const roomId = this.playerRoomMap.get(uid);
    if (!roomId) return null;
    const room = this.roomsById.get(roomId);
    if (!room || (room.status !== 'waiting' && room.status !== 'finished')) return null;
    const player = room.players.find((p) => p.uid === uid);
    if (!player) return null;
    player.isReady = isReady;
    return this.toSnapshot(room);
  }

  public setTeamSide(uid: string, teamSide: 'none' | 'a' | 'b'): RoomSnapshot | null {
    const roomId = this.playerRoomMap.get(uid);
    if (!roomId) return null;
    const room = this.roomsById.get(roomId);
    if (!room || (room.status !== 'waiting' && room.status !== 'finished')) return null;
    const player = room.players.find((p) => p.uid === uid);
    if (!player) return null;
    player.teamSide = teamSide;
    player.isReady = false;
    return this.toSnapshot(room);
  }

  public setCharacter(uid: string, characterId: string): RoomSnapshot | null {
    const roomId = this.playerRoomMap.get(uid);
    if (!roomId) return null;
    const room = this.roomsById.get(roomId);
    if (!room || (room.status !== 'waiting' && room.status !== 'finished')) return null;
    const player = room.players.find((p) => p.uid === uid);
    if (!player) return null;
    if (player.characterId !== characterId) {
      player.characterId = characterId;
      player.isReady = false;
    }
    return this.toSnapshot(room);
  }

  public setAbilityGroup(uid: string, abilityGroup: SnowballAbilityGroup): RoomSnapshot | null {
    const roomId = this.playerRoomMap.get(uid);
    if (!roomId) return null;
    const room = this.roomsById.get(roomId);
    if (!room || (room.status !== 'waiting' && room.status !== 'finished')) return null;
    const player = room.players.find((p) => p.uid === uid);
    if (!player) return null;
    // Only update this player's starting ability group; never overwrite others or force-unready
    player.abilityGroup = abilityGroup;
    return this.toSnapshot(room);
  }

  public setRoomStatus(roomId: string, status: RoomSnapshot['status']): RoomSnapshot | null {
    const room = this.roomsById.get(roomId);
    if (!room) return null;
    room.status = status;
    return this.toSnapshot(room);
  }

  public resetPlayersReady(roomId: string): RoomSnapshot | null {
    const room = this.roomsById.get(roomId);
    if (!room) return null;
    for (const p of room.players) {
      p.isReady = false;
    }
    return this.toSnapshot(room);
  }

  public markDisconnected(uid: string, onExpired: (roomId: string, snapshot: RoomSnapshot | null) => void): void {
    const roomId = this.playerRoomMap.get(uid);
    if (!roomId) return;
    const room = this.roomsById.get(roomId);
    if (!room) return;
    const player = room.players.find((p) => p.uid === uid);
    if (!player) return;

    player.connected = false;
    player.disconnectedAt = Date.now();

    const prevTimer = room.graceTimers.get(uid);
    if (prevTimer) clearTimeout(prevTimer);

    const timer = setTimeout(() => {
      room.graceTimers.delete(uid);
      const updated = this.leaveRoom(uid);
      onExpired(roomId, updated);
    }, DISCONNECT_GRACE_MS);

    room.graceTimers.set(uid, timer);
  }

  public leaveRoom(uid: string): RoomSnapshot | null {
    const roomId = this.playerRoomMap.get(uid);
    if (!roomId) return null;
    this.playerRoomMap.delete(uid);

    const room = this.roomsById.get(roomId);
    if (!room) return null;

    const timer = room.graceTimers.get(uid);
    if (timer) {
      clearTimeout(timer);
      room.graceTimers.delete(uid);
    }

    room.players = room.players.filter((p) => p.uid !== uid);
    if (room.players.length === 0) {
      this.roomsById.delete(roomId);
      this.roomIdByCode.delete(room.roomCode);
      return null;
    }

    if (room.hostId === uid) {
      const nextHost = room.players.find((p) => p.connected) ?? room.players[0];
      room.hostId = nextHost.uid;
    }
    return this.toSnapshot(room);
  }

  public getStats() {
    return {
      activeRooms: this.roomsById.size,
      activePlayers: this.playerRoomMap.size,
    };
  }
}
