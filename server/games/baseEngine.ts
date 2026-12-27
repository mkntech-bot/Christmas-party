import type { GameSlug, RoomSnapshot } from '../../shared/types.ts';

/**
 * Abstract contract every authoritative game engine implements in Phase 3.
 * Keeps game loops completely decoupled from rooms, lobbies, auth, and economy.
 */
export interface ServerGameEngine {
  readonly gameSlug: GameSlug;
  readonly tickRateHz: number;
  start(room: RoomSnapshot): void;
  handlePlayerAction(uid: string, action: unknown): void;
  handleDisconnect(uid: string): void;
  handleReconnect(uid: string): unknown;
  stop(): void;
}
