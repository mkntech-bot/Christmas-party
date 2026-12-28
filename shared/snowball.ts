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
  shieldCount?: number;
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
  reloadRemainingMs?: number;
  reloadDurationMs?: number;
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
  sfx?: 'throw' | 'hit' | 'ko' | 'portal' | 'lightning' | 'dash' | 'blast' | 'bell' | 'flip' | 'win' | 'reload' | 'shield_break' | 'blade';
  flash?: boolean;
  shake?: number;
  shieldConsumed?: { uid: string; remaining: number };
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

/**
 * Compact 20Hz live simulation tick packet: omits static obstacles/drifts/arena metadata
 * (sent once on init/reconnect/finish via full SnowballMatchSnapshot) and omits empty arrays.
 */
export interface SnowballTickSnapshot {
  matchId?: string;
  remainingMs: number;
  phase: 'active' | 'finished';
  players: SnowballPlayerState[];
  projectiles: SnowballProjectile[];
  zones?: SnowballZoneState[];
  lightningBolts?: SnowballLightningBoltState[];
  clones?: SnowballCloneState[];
  events?: SnowballEventPopup[];
}

export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 560;

/** Authoritative auto-reload duration when snowball ammo hits 0 or manual reload starts. */
export const SNOWBALL_RELOAD_DURATION_MS = 1600;

/** Authoritative orbiting blade radius & damage tuning for Lia's Frost Wings (must match visual ring!). */
export const BLADE_WINGS_RADIUS = 72;
export const BLADE_WINGS_TICK_MS = 450;
export const BLADE_WINGS_DAMAGE = 14;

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

export type SnowballAbilityGroup = 'all' | 'bolt' | 'heal' | 'blast' | 'shield';

export interface SnowballAbilityGroupDef {
  id: SnowballAbilityGroup;
  label: string;
  color: string;
  description: string;
}

export const SNOWBALL_ABILITY_GROUPS: SnowballAbilityGroupDef[] = [
  { id: 'all', label: 'ALL', color: '#facc15', description: 'All abilities & recent pick' },
  { id: 'bolt', label: 'BOLT', color: '#facc15', description: 'Lightning & strike skills' },
  { id: 'heal', label: 'HEAL', color: '#4ade80', description: 'Healing & defense skills' },
  { id: 'blast', label: 'BLAST', color: '#fb7185', description: 'Explosive & burst skills' },
  { id: 'shield', label: 'SHIELD', color: '#38bdf8', description: 'Frost Shield barrier' },
];

export const VALID_SNOWBALL_ABILITY_GROUPS = new Set<SnowballAbilityGroup>(
  SNOWBALL_ABILITY_GROUPS.map((g) => g.id)
);

export const SNOWBALL_ABILITY_GROUP_STORAGE_KEY = 'cp_snowball_ability_group';

export function sanitizeAbilityGroup(raw?: string | null): SnowballAbilityGroup {
  if (raw && VALID_SNOWBALL_ABILITY_GROUPS.has(raw as SnowballAbilityGroup)) {
    return raw as SnowballAbilityGroup;
  }
  return 'all';
}

const GROUP_PRIORITY_IDS: Record<'bolt' | 'heal' | 'blast', readonly string[]> = {
  bolt: [
    'lightning-strike',
    'double-strike',
    'frost-freeze',
    'target-dash',
    'bee-dash',
    'fire-dash',
    'speed-crush',
  ],
  heal: ['healing-snow', 'ice-crown', 'frost-shield', 'ice-shield', 'frost-wings'],
  blast: [
    'shooting-blast',
    'inferno-snowball',
    'blazing-storm',
    'crystal-burst',
    'snowquake',
    'portal-blast',
    'blizzard',
    'snowstorm',
    'triple-snowball',
    'ice-barrage',
    'dark-portal',
  ],
};

/**
 * Resolves the canonical hero ability index for a quick ability group slot (`bolt`, `heal`, `blast`).
 * Returns `-1` for `'all'`, `'shield'`, or when the hero has no playable ability in that group.
 */
export function resolveAbilityIndexForGroup(
  abilities: readonly { id: string; configurable?: boolean }[],
  group: SnowballAbilityGroup
): number {
  if (group === 'all' || group === 'shield') return -1;
  const priority = GROUP_PRIORITY_IDS[group];
  for (const preferredId of priority) {
    const idx = abilities.findIndex((ab) => ab.id === preferredId && !ab.configurable);
    if (idx >= 0) return idx;
  }
  return -1;
}

// ── Elevated Angled 2.5D Isometric Camera Projection (exact analytical inverse) ──

export interface SnowballCameraState {
  x: number;
  y: number;
  zoom: number;
}

/** Floor vertical foreshortening (~57° elevated angled camera, unmistakably not straight top-down). */
export const CAMERA_COS_PITCH = 0.54;
export const CAMERA_SIN_PITCH = Math.sqrt(1 - CAMERA_COS_PITCH * CAMERA_COS_PITCH);
/** Pinhole distance controlling trapezoid receding depth (smaller = stronger perspective). */
export const CAMERA_PERSP_DIST = 1140;
/** Vertical screen anchor ratio so sky horizon, castle edge, and thick floating cliff read clearly. */
export const CAMERA_SCREEN_Y_BIAS = 0.53;

export function projectWorldToScreen(
  wx: number,
  wy: number,
  wz: number,
  cam: SnowballCameraState,
  viewW: number,
  viewH: number
): { sx: number; sy: number; persp: number } {
  const dx = wx - cam.x;
  const dy = wy - cam.y;
  const camZ = Math.max(260, CAMERA_PERSP_DIST - dy * CAMERA_SIN_PITCH - wz * CAMERA_COS_PITCH);
  const persp = CAMERA_PERSP_DIST / camZ;
  const sx = viewW * 0.5 + dx * persp * cam.zoom;
  const sy =
    viewH * CAMERA_SCREEN_Y_BIAS +
    (dy * CAMERA_COS_PITCH - wz * CAMERA_SIN_PITCH) * persp * cam.zoom;
  return { sx, sy, persp };
}

export function unprojectScreenToWorld(
  sx: number,
  sy: number,
  cam: SnowballCameraState,
  viewW: number,
  viewH: number
): { wx: number; wy: number } {
  const zoom = Math.max(0.1, cam.zoom);
  const u = (sy - viewH * CAMERA_SCREEN_Y_BIAS) / (zoom * CAMERA_COS_PITCH);
  const denom = CAMERA_PERSP_DIST + u * CAMERA_SIN_PITCH;
  const safeDenom = Math.abs(denom) < 1e-4 ? (denom < 0 ? -1e-4 : 1e-4) : denom;
  const dy = (u * CAMERA_PERSP_DIST) / safeDenom;
  const camZ = Math.max(260, CAMERA_PERSP_DIST - dy * CAMERA_SIN_PITCH);
  const persp = CAMERA_PERSP_DIST / camZ;
  const dx = (sx - viewW * 0.5) / (zoom * persp);
  return { wx: cam.x + dx, wy: cam.y + dy };
}

// ── Rotating ALL Ability Slot (bijection / swap with zero duplicates or lost skills) ──

export type SnowballCategorySlotId = 'bolt' | 'heal' | 'blast';

export const SNOWBALL_CATEGORY_SLOT_IDS: readonly SnowballCategorySlotId[] = [
  'bolt',
  'heal',
  'blast',
];

export interface AbilityDockState {
  /** Currently equipped ability occupying Slot 0 (replacing ALL). null means Slot 0 shows ALL. */
  allSlotAbilityId: string | null;
  /** Abilities currently sitting in the BOLT, HEAL, and BLAST category slots. */
  categorySlots: Record<SnowballCategorySlotId, string | null>;
}

export function createInitialAbilityDock(
  abilities: readonly { id: string; configurable?: boolean }[]
): AbilityDockState {
  const used = new Set<string>();
  const categorySlots: Record<SnowballCategorySlotId, string | null> = {
    bolt: null,
    heal: null,
    blast: null,
  };
  for (const slotId of SNOWBALL_CATEGORY_SLOT_IDS) {
    const idx = resolveAbilityIndexForGroup(abilities, slotId);
    const candidate = idx >= 0 ? abilities[idx] : null;
    if (candidate && !candidate.configurable && !used.has(candidate.id)) {
      categorySlots[slotId] = candidate.id;
      used.add(candidate.id);
    }
  }
  return { allSlotAbilityId: null, categorySlots };
}

/**
 * Rotates a chosen playable ability into Slot 0 (the ALL slot).
 * - If the chosen ability currently occupies BOLT/HEAL/BLAST, it swaps cleanly with the
 *   previous Slot 0 occupant (e.g. RUSH | BOLT | HEAL -> HEAL | BOLT | RUSH).
 * - If Slot 0 was previously empty (ALL) and the chosen ability occupied a category slot,
 *   an unslotted playable ability fills the vacated slot when available (or null if none exist),
 *   guaranteeing zero duplicates and zero lost abilities.
 * - If the chosen ability was unslotted, the previous Slot 0 occupant automatically returns
 *   to the available ALL selection pool while category buttons stay unchanged.
 */
export function rotateAbilityIntoAllSlot(
  dock: AbilityDockState,
  abilities: readonly { id: string; configurable?: boolean }[],
  chosenAbilityId: string
): AbilityDockState {
  const valid = abilities.find((ab) => ab.id === chosenAbilityId && !ab.configurable);
  if (!valid) return dock;
  if (dock.allSlotAbilityId === chosenAbilityId) return dock;

  const prevAll = dock.allSlotAbilityId;
  const nextCategorySlots: Record<SnowballCategorySlotId, string | null> = {
    ...dock.categorySlots,
  };

  const occupiedSlot = SNOWBALL_CATEGORY_SLOT_IDS.find(
    (slotId) => nextCategorySlots[slotId] === chosenAbilityId
  );

  if (occupiedSlot) {
    if (prevAll) {
      nextCategorySlots[occupiedSlot] = prevAll;
    } else {
      const slottedNow = new Set<string>([chosenAbilityId]);
      for (const s of SNOWBALL_CATEGORY_SLOT_IDS) {
        const id = nextCategorySlots[s];
        if (id && s !== occupiedSlot) slottedNow.add(id);
      }
      const filler = abilities.find((ab) => !ab.configurable && !slottedNow.has(ab.id));
      nextCategorySlots[occupiedSlot] = filler ? filler.id : null;
    }
  }

  return {
    allSlotAbilityId: chosenAbilityId,
    categorySlots: nextCategorySlots,
  };
}

/** Returns all playable hero abilities currently available inside the ALL selection pool. */
export function getAvailableAllPool<T extends { id: string; configurable?: boolean }>(
  dock: AbilityDockState,
  abilities: readonly T[]
): T[] {
  return abilities.filter((ab) => !ab.configurable && ab.id !== dock.allSlotAbilityId);
}

// ── Distance-Based Target Locking with Hysteresis (offline & multiplayer) ──

export const TARGET_LOCK_ACQUIRE_RANGE = 400;
/** Extra margin beyond acquire range so rivals near the edge never flicker lock on/off. */
export const TARGET_LOCK_RELEASE_RANGE = 490;
export const TARGET_LOCK_ACQUIRE_CONE_RAD = 0.62;
export const TARGET_LOCK_SWITCH_CONE_RAD = 0.44;
export const TARGET_LOCK_MANUAL_BREAK_RAD = 0.92;
export const TARGET_LOCK_SWITCH_ADVANTAGE_RAD = 0.24;
export const TARGET_LOCK_SWITCH_COOLDOWN_MS = 220;

export interface TargetLockState {
  lockedUid: string | null;
  lastSwitchMs: number;
}

export function absAngleDiff(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

export interface TargetLockCandidate {
  uid: string;
  x: number;
  y: number;
  alive: boolean;
  connected?: boolean | undefined;
  teamSide: 'none' | 'a' | 'b';
}

export function updateTargetLock(params: {
  state: TargetLockState;
  me: TargetLockCandidate | undefined;
  players: readonly TargetLockCandidate[];
  modeId: string;
  isOnline: boolean;
  nowMs: number;
  isShooting: boolean;
  manualAimActive: boolean;
  manualAimAngle: number;
}): { state: TargetLockState; aimAngle: number } {
  const {
    state,
    me,
    players,
    modeId,
    isOnline,
    nowMs,
    isShooting,
    manualAimActive,
    manualAimAngle,
  } = params;

  if (!me || !me.alive) {
    return {
      state: state.lockedUid ? { lockedUid: null, lastSwitchMs: nowMs } : state,
      aimAngle: manualAimAngle,
    };
  }

  const isValidEnemy = (other: TargetLockCandidate): boolean => {
    if (!other.alive || other.uid === me.uid) return false;
    if (isOnline && other.connected === false) return false;
    if (modeId === 'team-battle' && me.teamSide !== 'none' && other.teamSide === me.teamSide) {
      return false;
    }
    return true;
  };

  let nextLockedUid = state.lockedUid;
  let lastSwitchMs = state.lastSwitchMs;

  let currentTarget: TargetLockCandidate | undefined = nextLockedUid
    ? players.find((p) => p.uid === nextLockedUid && isValidEnemy(p))
    : undefined;

  // Release if target died, disconnected, or moved past the hysteresis release distance
  if (currentTarget) {
    const dist = Math.hypot(currentTarget.x - me.x, currentTarget.y - me.y);
    if (dist > TARGET_LOCK_RELEASE_RANGE) {
      currentTarget = undefined;
      nextLockedUid = null;
      lastSwitchMs = nowMs;
    }
  } else if (nextLockedUid !== null) {
    nextLockedUid = null;
    lastSwitchMs = nowMs;
  }

  // Deliberate manual aim: allow intentional target switching or breaking away
  if (manualAimActive) {
    let switchBest: TargetLockCandidate | undefined;
    let switchBestAngle = Infinity;
    let switchBestDist = Infinity;

    for (const p of players) {
      if (!isValidEnemy(p) || p.uid === nextLockedUid) continue;
      const dist = Math.hypot(p.x - me.x, p.y - me.y);
      if (dist > TARGET_LOCK_ACQUIRE_RANGE) continue;
      const diff = absAngleDiff(manualAimAngle, Math.atan2(p.y - me.y, p.x - me.x));
      if (diff <= TARGET_LOCK_SWITCH_CONE_RAD) {
        if (
          diff < switchBestAngle - 0.04 ||
          (Math.abs(diff - switchBestAngle) <= 0.04 && dist < switchBestDist)
        ) {
          switchBest = p;
          switchBestAngle = diff;
          switchBestDist = dist;
        }
      }
    }

    if (currentTarget) {
      const currAngle = Math.atan2(currentTarget.y - me.y, currentTarget.x - me.x);
      const currDiff = absAngleDiff(manualAimAngle, currAngle);
      const canSwitchCooldown = nowMs - lastSwitchMs >= TARGET_LOCK_SWITCH_COOLDOWN_MS;
      if (
        switchBest &&
        canSwitchCooldown &&
        switchBestAngle + TARGET_LOCK_SWITCH_ADVANTAGE_RAD < currDiff
      ) {
        currentTarget = switchBest;
        nextLockedUid = switchBest.uid;
        lastSwitchMs = nowMs;
      } else if (currDiff > TARGET_LOCK_MANUAL_BREAK_RAD) {
        currentTarget = undefined;
        nextLockedUid = null;
        lastSwitchMs = nowMs;
      }
    }
  }

  // Establish target lock when shooting at a nearby rival in front of the player's aim
  if (!currentTarget && isShooting) {
    let best: TargetLockCandidate | undefined;
    let bestAngle = Infinity;
    let bestDist = Infinity;
    for (const p of players) {
      if (!isValidEnemy(p)) continue;
      const dist = Math.hypot(p.x - me.x, p.y - me.y);
      if (dist > TARGET_LOCK_ACQUIRE_RANGE) continue;
      const diff = absAngleDiff(manualAimAngle, Math.atan2(p.y - me.y, p.x - me.x));
      if (diff <= TARGET_LOCK_ACQUIRE_CONE_RAD) {
        if (diff < bestAngle - 0.05 || (Math.abs(diff - bestAngle) <= 0.05 && dist < bestDist)) {
          best = p;
          bestAngle = diff;
          bestDist = dist;
        }
      }
    }
    if (best) {
      currentTarget = best;
      nextLockedUid = best.uid;
      lastSwitchMs = nowMs;
    }
  }

  const nextState =
    nextLockedUid === state.lockedUid && lastSwitchMs === state.lastSwitchMs
      ? state
      : { lockedUid: nextLockedUid, lastSwitchMs };

  if (currentTarget) {
    return {
      state: nextState,
      aimAngle: Math.atan2(currentTarget.y - me.y, currentTarget.x - me.x),
    };
  }

  return { state: nextState, aimAngle: manualAimAngle };
}

// ── 8-Way Movement-Driven Character Facing (independent of aim & target lock) ──

export type FacingDirection8 = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

/**
 * Maps a world-space movement angle in radians (`0` = right/east, `PI/2` = down/south/toward camera,
 * `-PI/2` = up/north/away from camera, `PI` = left/west) to one of 8 compass facing directions.
 */
export function angleToFacing8(angle: number): FacingDirection8 {
  const norm = Math.atan2(Math.sin(angle), Math.cos(angle));
  // Divide circle into 8 equal 45-degree sectors centered on each compass direction.
  const sector = Math.round(norm / (Math.PI / 4));
  switch (sector) {
    case 0:
      return 'e';
    case 1:
      return 'se';
    case 2:
      return 's';
    case 3:
      return 'sw';
    case -1:
      return 'ne';
    case -2:
      return 'n';
    case -3:
      return 'nw';
    default:
      return 'w';
  }
}

/** Smooth shortest-arc angular interpolation for character visual orientation. */
export function smoothFacingAngle(current: number, target: number, blend: number): number {
  const t = Math.max(0, Math.min(1, blend));
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return Math.atan2(Math.sin(current + diff * t), Math.cos(current + diff * t));
}

/**
 * Resolves the character's target visual facing from movement input/velocity.
 * Returns `current` unchanged when stationary so aim or target-lock never overwrites visual facing.
 */
export function resolveMovementFacing(
  current: number,
  moveX: number,
  moveY: number,
  deadzone = 0.12
): number {
  if (Math.hypot(moveX, moveY) <= deadzone) return current;
  return Math.atan2(moveY, moveX);
}

/**
 * Resolves the world-space angle used for the local player's floor direction chevron.
 * - When a target is locked or explicit manual aim is active, shows `aimAngle` (independent of movement).
 * - Otherwise, strictly follows `facingAngle` (movement direction) so stale aim angles never point backward.
 */
export function resolveIndicatorAngle(params: {
  isMe: boolean;
  hasLockedTarget: boolean;
  explicitAimActive: boolean;
  aimAngle: number;
  facingAngle: number;
}): number {
  if (!params.isMe) return params.facingAngle;
  if (params.hasLockedTarget || params.explicitAimActive) {
    return params.aimAngle;
  }
  return params.facingAngle;
}



