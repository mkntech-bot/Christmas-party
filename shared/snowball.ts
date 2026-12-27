import type { GameSlug } from '../shared/types.ts';

export interface SnowballPlayerEffects {
  shieldActive: boolean;
  wardActive: boolean;
  wingsActive: boolean;
  dashing: boolean;
  blazing: boolean;
  healing: boolean;
  frozen: boolean;
  stunned: boolean;
  cursed: boolean;
  slowed: boolean;
  homingTargetUid: string | null;
}

export interface SnowballPlayerState {
  uid: string;
  displayName: string;
  characterId?: string;
  teamSide: 'none' | 'a' | 'b';
  connected?: boolean;
  shieldOwned?: boolean;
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
  abilityCooldownsMs?: number[];
  shieldCooldownMs?: number;
  effects?: SnowballPlayerEffects;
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
  kind?: 'normal' | 'freeze' | 'inferno' | 'blast';
}

export interface SnowballZoneState {
  id: number;
  x: number;
  y: number;
  r: number;
  kind: 'blizzard' | 'snowstorm' | 'blazing-storm' | 'trap' | 'quake' | 'blast';
  ownerUid: string;
  life: number;
  maxLife: number;
}

export interface SnowballLightningBoltState {
  id: number;
  x: number;
  y: number;
  segments: { x: number; y: number }[];
  life: number;
  maxLife: number;
}

export interface SnowballCloneState {
  id: number;
  ownerUid: string;
  characterId: string;
  x: number;
  y: number;
  life: number;
}

export interface SnowballEventPopup {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  sfx?: 'throw' | 'hit' | 'ko' | 'portal' | 'lightning' | 'dash' | 'blast' | 'bell' | 'flip' | 'win';
  flash?: boolean;
  shake?: number;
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
  matchId?: string;
  arenaWidth: number;
  arenaHeight: number;
  gameSlug: GameSlug;
  mode: string;
  durationMs?: number;
  remainingMs: number;
  phase: 'active' | 'finished';
  players: SnowballPlayerState[];
  projectiles: SnowballProjectile[];
  zones?: SnowballZoneState[];
  lightningBolts?: SnowballLightningBoltState[];
  clones?: SnowballCloneState[];
  events?: SnowballEventPopup[];
  obstacles: SnowFortObstacle[];
  drifts: SnowdriftPile[];
  winnerLabel: string | null;
  winnerKind?: 'player' | 'team' | 'draw' | null;
  winnerUid?: string | null;
  winnerTeam?: 'a' | 'b' | null;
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
