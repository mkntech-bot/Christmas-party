import type { GameSlug } from '../shared/types.ts';

export interface SnowballPlayerState {
  uid: string;
  displayName: string;
  teamSide: 'none' | 'a' | 'b';
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  score: number;
  eliminations: number;
  alive: boolean;
  reloading: boolean;
  respawnTimer: number;
}

export interface SnowballProjectile {
  id: number;
  ownerUid: string;
  teamSide: 'none' | 'a' | 'b';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  ttl: number;
}

export interface SnowFortObstacle {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SnowdriftPile {
  x: number;
  y: number;
  r: number;
}

export interface SnowballMatchSnapshot {
  arenaWidth: number;
  arenaHeight: number;
  gameSlug: GameSlug;
  mode: string;
  remainingMs: number;
  phase: 'active' | 'finished';
  players: SnowballPlayerState[];
  projectiles: SnowballProjectile[];
  obstacles: SnowFortObstacle[];
  drifts: SnowdriftPile[];
  winnerLabel: string | null;
}

export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 560;

export const SNOW_OBSTACLES: SnowFortObstacle[] = [
  { x: 180, y: 120, w: 42, h: 110 },
  { x: 180, y: 330, w: 42, h: 110 },
  { x: 738, y: 120, w: 42, h: 110 },
  { x: 738, y: 330, w: 42, h: 110 },
  { x: 430, y: 240, w: 100, h: 80 },
];

export const SNOW_DRIFTS: SnowdriftPile[] = [
  { x: 100, y: 280, r: 34 },
  { x: 860, y: 280, r: 34 },
  { x: 480, y: 95, r: 32 },
  { x: 480, y: 465, r: 32 },
];
