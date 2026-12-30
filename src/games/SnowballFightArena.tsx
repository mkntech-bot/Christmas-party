import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  Crosshair,
  Flame,
  Grid2x2,
  Heart,
  Lock,
  LogOut,
  Orbit,
  RotateCcw,
  Shield,
  Smile,
  Snowflake,
  Sparkles,
  Star,
  Trophy,
  Users,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BLADE_WINGS_DAMAGE,
  BLADE_WINGS_RADIUS,
  BLADE_WINGS_TICK_MS,
  SNOW_DRIFTS,
  SNOW_OBSTACLES,
  SNOWBALL_RELOAD_DURATION_MS,
  createInitialAbilityDock,
  getAvailableAllPool,
  projectWorldToScreen,
  resolveIndicatorAngle,
  resolveMovementFacing,
  equipAbilityInCategorySlot,
  sanitizeAbilityGroup,
  smoothFacingAngle,
  unprojectScreenToWorld,
  updateTargetLock,
  type AbilityDockState,
  type SnowballAbilityGroup,
  type SnowballCategorySlotId,
  type SnowballCloneState,
  type SnowballLightningBoltState,
  type SnowballMatchSnapshot,
  type SnowballPlayerState,
  type SnowballProjectile,
  type SnowballZoneState,
  type TargetLockState,
} from '../../shared/snowball.ts';
import {
  findArenaPath,
  isSegmentBlocked,
  moveWithKnockback,
  pickBestEscapeAngle,
  resolveSafePosition,
  type NavPoint,
} from '../../shared/snowballNav.ts';
import {
  SNOWBALL_SHOP_ITEMS,
  getSnowballCharacter,
} from '../../shared/snowballCharacters.ts';
import { CharacterPreview } from '../components/CharacterPreview.tsx';
import { drawHeroCharacter } from './snowballCharacterDraw.ts';
import { drawHardSurfaceBot } from './hardSurface.ts';
import {
  createSnowball3DRendererAsync,
  type Snowball3DRendererHandle,
} from './snowball3dRenderer.ts';
import {
  createVfxManager,
  drawBladeWingsFloorRing,
  drawSpecialProjectile,
  drawUpgradedLightningBolt,
  drawUpgradedZone,
} from './snowballVfx.ts';
import { isSfxMuted, setSfxMuted, sfx } from './sfx.ts';
import { useGameInput, useIsTouchDevice } from '../hooks/useGameInput.ts';
import { useLandscapeLock } from '../hooks/useLandscapeLock.ts';
import { RotateToLandscapePrompt } from '../components/mobile/RotateToLandscapePrompt.tsx';
import { SnowballLoadingScreen } from '../components/mobile/SnowballLoadingScreen.tsx';
import { VirtualJoystick } from '../components/mobile/VirtualJoystick.tsx';
import { ActionButton } from '../components/mobile/ActionButton.tsx';
import { MobileGameShell } from '../components/mobile/MobileGameShell.tsx';

interface SnowballFightArenaProps {
  modeLabel?: string;
  modeId?: 'ffa' | 'team-battle' | 'last-standing';
  localPlayerName?: string;
  selectedCharacterId?: string;
  initialAbilityGroup?: SnowballAbilityGroup;
  shieldOwned?: boolean;
  shieldCount?: number;
  onShieldConsumed?: (remaining: number) => void;
  onMatchEnd?: (coinsEarned: number) => void;
  /** When provided, renders real authoritative server state & sends WS inputs */
  onlineState?: SnowballMatchSnapshot | null;
  subscribeSnowballState?: (cb: (snap: SnowballMatchSnapshot | null) => void) => () => void;
  onlineUid?: string | null;
  isHost?: boolean;
  onOnlineInput?: (input: {
    moveX: number;
    moveY: number;
    aimAngle: number;
    throwBall?: boolean;
    reload?: boolean;
  }) => void;
  onOnlineAbility?: (abilityId: string, targetX?: number, targetY?: number) => void;
  onOnlineShield?: () => void;
  onPlayAgain?: () => void;
  onBackToLobby?: () => void;
  onLeaveGame?: () => void;
  onExit: () => void;
}

interface SlashArc {
  x: number;
  y: number;
  angle: number;
  life: number;
  maxLife: number;
}

interface CloudProp {
  x: number;
  y: number;
  scale: number;
  speed: number;
}

interface FloatingEmote {
  uid: string;
  symbol: string;
  life: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface ArenaZone {
  x: number;
  y: number;
  r: number;
  kind: 'blizzard' | 'snowstorm' | 'blazing-storm' | 'trap' | 'quake' | 'blast';
  ownerUid: string;
  life: number;
  maxLife: number;
}

interface LightningBolt {
  x: number;
  y: number;
  segments: { x: number; y: number }[];
  life: number;
  maxLife: number;
}

interface DecoyClone {
  x: number;
  y: number;
  life: number;
}

interface SpecialBall extends SnowballProjectile {
  kind?: 'normal' | 'freeze' | 'inferno' | 'blast';
}

const EMOTES = ['😄', '❄️', '⭐', '🔥', '🎄'];

const CHARACTER_STYLES: Record<
  string,
  { fur: string; belly: string; hat: 'cat' | 'bunny' | 'santa' | 'antlers'; accent: string }
> = {
  you: { fur: '#4D5566', belly: '#FFFFFF', hat: 'cat', accent: '#39B2FF' },
  'bot-1': { fur: '#FF7EA5', belly: '#FFE6EE', hat: 'bunny', accent: '#FF4E86' },
  'bot-2': { fur: '#33A86E', belly: '#E6FFF1', hat: 'antlers', accent: '#FFC83B' },
  'bot-3': { fur: '#C86D3B', belly: '#FFF2E6', hat: 'santa', accent: '#E63946' },
};

function getCharStyle(p: SnowballPlayerState, isMe: boolean) {
  if (isMe) return CHARACTER_STYLES['you'];
  if (CHARACTER_STYLES[p.uid]) return CHARACTER_STYLES[p.uid];
  if (p.teamSide === 'a') return CHARACTER_STYLES['bot-3'];
  if (p.teamSide === 'b') return CHARACTER_STYLES['bot-2'];
  const hash = [...p.uid].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const options = [CHARACTER_STYLES['bot-1'], CHARACTER_STYLES['bot-2'], CHARACTER_STYLES['bot-3']];
  return options[hash % options.length];
}

function circleRectHit(
  cx: number,
  cy: number,
  r: number,
  rect: { x: number; y: number; w: number; h: number }
) {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= r * r;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

interface BotAiMemory {
  anchorX: number;
  anchorY: number;
  anchorTimer: number;
  unstuckTimer: number;
  unstuckAngle: number;
  escapeAttempt: number;
  lastFailedAngle: number | null;
  path: NavPoint[];
  pathTimer: number;
  pathGoalX: number;
  pathGoalY: number;
  strafeDir: number;
  strafeTimer: number;
  archetype: 'rusher' | 'skirmisher' | 'flanker';
  reloadMs: number;
}

/** Playful cartoon Snowball icon matching the bold yellow primary button */
function SnowballIcon() {
  return (
    <svg viewBox="0 0 64 64" className="w-12 h-12 drop-shadow-[0_2px_0_rgba(110,58,0,0.45)]">
      {/* Sparkling tail/fuse star */}
      <path
        d="M44 10 L47 16 L54 17 L48 21 L50 28 L44 24 L38 28 L40 21 L34 17 L41 16 Z"
        fill="#FFFFFF"
        stroke="#663400"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Plump snowball body */}
      <circle cx="30" cy="36" r="19" fill="#FFFDF8" stroke="#663400" strokeWidth="4" />
      <path
        d="M17 30 C19 22, 27 19, 34 21"
        fill="none"
        stroke="#BFE5FF"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      {/* Cute playful face */}
      <circle cx="24" cy="35" r="2.7" fill="#5A2F0C" />
      <circle cx="36" cy="35" r="2.7" fill="#5A2F0C" />
      <ellipse cx="30" cy="41.5" rx="3.5" ry="2.2" fill="#FF7B85" />
    </svg>
  );
}

/** Playful cartoon Candy-Cane Aim/Bat icon for the sky-blue secondary button */
function AimBatIcon() {
  return (
    <svg viewBox="0 0 48 48" className="w-9 h-9 drop-shadow-[0_2px_0_rgba(8,36,78,0.6)]">
      <path
        d="M10 38 L22 26"
        stroke="#FFFFFF"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M17 31 L36 12 C39 9, 43 13, 40 16 L21 35 Z"
        fill="#FFFFFF"
        stroke="#0A3066"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M27 18 L30 21" stroke="#39A7FF" strokeWidth="2.5" strokeLinecap="round" />
      <path
        d="M32 13 L33.5 16 L36.5 16.5 L34.2 18.5 L34.8 21.5 L32 20 L29.2 21.5 L29.8 18.5 L27.5 16.5 L30.5 16 Z"
        fill="#FFE169"
      />
    </svg>
  );
}

export function SnowballFightArena({
  modeLabel = 'Practice vs Bots',
  modeId = 'ffa',
  localPlayerName = 'You',
  selectedCharacterId = 'lia',
  initialAbilityGroup = 'all',
  shieldOwned = false,
  shieldCount,
  onShieldConsumed,
  onMatchEnd,
  onlineState,
  subscribeSnowballState,
  onlineUid,
  isHost = false,
  onOnlineInput,
  onOnlineAbility,
  onOnlineShield,
  onPlayAgain,
  onBackToLobby,
  onLeaveGame,
  onExit,
}: SnowballFightArenaProps) {
  const isOnline = Boolean(onOnlineInput && onlineUid);
  const isTouchDevice = useIsTouchDevice();
  const landscape = useLandscapeLock(true);
  const isShortLandscape = landscape.isShortLandscape;
  const myOnlinePlayer =
    isOnline && onlineState ? onlineState.players.find((p) => p.uid === onlineUid) : null;
  const resolvedCharacterId = myOnlinePlayer?.characterId ?? selectedCharacterId;
  const activeHero = useMemo(
    () => getSnowballCharacter(resolvedCharacterId),
    [resolvedCharacterId]
  );
  const shieldDef = SNOWBALL_SHOP_ITEMS[0];
  const initialShieldCount =
    typeof shieldCount === 'number' && Number.isFinite(shieldCount)
      ? Math.max(0, Math.floor(shieldCount))
      : shieldOwned
      ? 1
      : 0;
  const effectiveShieldCount = isOnline
    ? typeof myOnlinePlayer?.shieldCount === 'number'
      ? Math.max(0, myOnlinePlayer.shieldCount)
      : initialShieldCount
    : initialShieldCount;
  const effectiveShieldCountRef = useRef(effectiveShieldCount);
  effectiveShieldCountRef.current = effectiveShieldCount;
  const onShieldConsumedRef = useRef(onShieldConsumed);
  onShieldConsumedRef.current = onShieldConsumed;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const threeMountRef = useRef<HTMLDivElement | null>(null);
  const threeUnprojectRef = useRef<((sx: number, sy: number) => { x: number; y: number }) | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [muted, setMuted] = useState<boolean>(() => isSfxMuted());
  const [paused, setPaused] = useState(false);
  const [manualControlsOverride, setManualControlsOverride] = useState<boolean | null>(null);
  const showTouchControls = manualControlsOverride ?? isTouchDevice;
  const [loadState, setLoadState] = useState<{
    progress: number;
    stageLabel: string;
    ready: boolean;
    failed: boolean;
  }>({
    progress: 4,
    stageLabel: 'Preparing the battlefield...',
    ready: false,
    failed: false,
  });

  const [portalModeAbilityIdx, setPortalModeAbilityIdx] = useState<number | null>(null);
  const [skillsDrawerOpen, setSkillsDrawerOpen] = useState(false);
  const [abilitySlotTarget, setAbilitySlotTarget] = useState<SnowballCategorySlotId>('bolt');
  const [activeAbilityGroup, setActiveAbilityGroup] = useState<SnowballAbilityGroup>(() =>
    sanitizeAbilityGroup(initialAbilityGroup)
  );
  const [abilityDock, setAbilityDock] = useState<AbilityDockState>(() =>
    createInitialAbilityDock(activeHero.abilities)
  );
  const portalModeRef = useRef<number | null>(null);
  portalModeRef.current = portalModeAbilityIdx;

  useEffect(() => {
    setActiveAbilityGroup(sanitizeAbilityGroup(initialAbilityGroup));
  }, [initialAbilityGroup]);

  // Reset/sanitize rotating ability dock whenever hero identity changes so no stale ID lingers
  useEffect(() => {
    setAbilityDock(createInitialAbilityDock(activeHero.abilities));
    setSkillsDrawerOpen(false);
    setPortalModeAbilityIdx(null);
  }, [activeHero.id, activeHero.abilities]);
  const pendingAbilityQueueRef = useRef<number[]>([]);
  const pendingPortalTargetRef = useRef<{ idx: number; x: number; y: number } | null>(null);
  const pendingShieldRef = useRef(false);
  const rewardedMatchRef = useRef(false);
  const onMatchEndRef = useRef(onMatchEnd);
  onMatchEndRef.current = onMatchEnd;

  const seenEventIdsRef = useRef<Set<number>>(new Set());
  const lastMatchIdRef = useRef<string | undefined>(undefined);
  const onOnlineAbilityRef = useRef(onOnlineAbility);
  onOnlineAbilityRef.current = onOnlineAbility;

  const [hud, setHud] = useState<{
    hp: number;
    maxHp: number;
    ammo: number;
    maxAmmo: number;
    score: number;
    ko: number;
    aliveCount: number;
    totalCount: number;
    remainingSec: number;
    durationSec: number;
    winner: string | null;
    winnerKind: 'player' | 'team' | 'draw' | null;
    winnerUid: string | null;
    winnerTeam: 'a' | 'b' | null;
    coinsEarned: number;
    abilityProgress: number[];
    abilityReady: boolean[];
    shieldCooldownSec: number;
    shieldProgress: number;
    shieldActive: boolean;
    shieldCount: number;
    reloading: boolean;
    reloadProgress: number;
    scoreboard: {
      uid: string;
      name: string;
      characterId?: string | undefined;
      score: number;
      ko: number;
      team: string;
      alive: boolean;
      connected?: boolean | undefined;
    }[];
  }>({
    hp: activeHero.maxHp,
    maxHp: activeHero.maxHp,
    ammo: 15,
    maxAmmo: 15,
    score: 0,
    ko: 0,
    aliveCount: 4,
    totalCount: 4,
    remainingSec: 60,
    durationSec: 60,
    winner: null,
    winnerKind: null,
    winnerUid: null,
    winnerTeam: null,
    coinsEarned: 0,
    abilityProgress: activeHero.abilities.map((a) => (a.chargeBased ? 0 : 1)),
    abilityReady: activeHero.abilities.map((a) => !a.chargeBased && !a.configurable),
    shieldCooldownSec: 0,
    shieldProgress: 1,
    shieldActive: false,
    shieldCount: initialShieldCount,
    reloading: false,
    reloadProgress: 0,
    scoreboard: [],
  });
  const [runKey, setRunKey] = useState(0);

  const mouseScreenRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const cameraRef = useRef<{ x: number; y: number; zoom: number }>({
    x: ARENA_WIDTH / 2,
    y: ARENA_HEIGHT / 2,
    zoom: 1,
  });
  const canvasPointerIdRef = useRef<number | null>(null);
  const lastAimAngleRef = useRef<number>(0);
  const pointerMovedForAimRef = useRef<boolean>(false);
  const mouseButtonDownRef = useRef<boolean>(false);
  const lastMouseMoveMsRef = useRef<number>(0);
  const explicitAimActiveRef = useRef<boolean>(false);
  const targetLockRef = useRef<TargetLockState>({ lockedUid: null, lastSwitchMs: 0 });
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const emotesRef = useRef<FloatingEmote[]>([]);
  const emoteIdxRef = useRef(0);
  const snapAimRequestRef = useRef(false);

  const onlineStateRef = useRef<SnowballMatchSnapshot | null>(onlineState ?? null);
  const onlineRenderSnapshotsRef = useRef<{
    previous: SnowballMatchSnapshot | null;
    current: SnowballMatchSnapshot | null;
    receivedAt: number;
  }>({ previous: null, current: onlineState ?? null, receivedAt: performance.now() });

  const ingestOnlineSnapshot = useCallback((snap: SnowballMatchSnapshot | null) => {
    onlineStateRef.current = snap;
    if (!snap) return;
    const snapshots = onlineRenderSnapshotsRef.current;
    if (snapshots.current?.matchId !== snap.matchId) {
      onlineRenderSnapshotsRef.current = {
        previous: snap,
        current: snap,
        receivedAt: performance.now(),
      };
      return;
    }
    if (snapshots.current !== snap) {
      onlineRenderSnapshotsRef.current = {
        previous: snapshots.current,
        current: snap,
        receivedAt: performance.now(),
      };
    }
  }, []);

  useEffect(() => {
    if (!isOnline) return;
    if (onlineState) ingestOnlineSnapshot(onlineState);
  }, [isOnline, onlineState, ingestOnlineSnapshot]);

  useEffect(() => {
    if (!isOnline || !subscribeSnowballState) return;
    return subscribeSnowballState((snap) => {
      ingestOnlineSnapshot(snap);
    });
  }, [isOnline, subscribeSnowballState, ingestOnlineSnapshot]);

  const togglePause = useCallback(() => {
    setPaused((p) => !p);
  }, []);

  const gameInput = useGameInput({
    enabled: true,
    onPauseToggle: togglePause,
  });

  useEffect(() => {
    setSfxMuted(muted, false);
  }, [muted]);

  useEffect(() => {
    if (paused) gameInput.resetAllInputs();
  }, [paused, gameInput]);

  const handleRestart = useCallback(() => {
    gameInput.resetAllInputs();
    emotesRef.current = [];
    pendingAbilityQueueRef.current = [];
    pendingPortalTargetRef.current = null;
    pendingShieldRef.current = false;
    rewardedMatchRef.current = false;
    targetLockRef.current = { lockedUid: null, lastSwitchMs: 0 };
    pointerMovedForAimRef.current = false;
    mouseScreenRef.current.active = false;
    mouseButtonDownRef.current = false;
    explicitAimActiveRef.current = false;
    setPortalModeAbilityIdx(null);
    setSkillsDrawerOpen(false);
    setActiveAbilityGroup(sanitizeAbilityGroup(initialAbilityGroup));
    setPaused(false);
    setHud((h) => ({ ...h, winner: null, coinsEarned: 0 }));
    setRunKey((k) => k + 1);
  }, [gameInput, initialAbilityGroup]);

  const handleEquipAbility = useCallback(
    (abilityId: string, targetSlot: SnowballCategorySlotId) => {
      if (pausedRef.current) return;
      const ab = activeHero.abilities.find((a) => a.id === abilityId);
      if (!ab || ab.configurable) return;
      sfx.click();
      // Equipping only changes the three visible ability slots; it never casts the selected skill.
      setAbilityDock((prev) =>
        equipAbilityInCategorySlot(prev, activeHero.abilities, abilityId, targetSlot)
      );
      setSkillsDrawerOpen(false);
      setPortalModeAbilityIdx(null);
    },
    [activeHero.abilities]
  );

  const handleTriggerAbility = useCallback(
    (idx: number) => {
      if (pausedRef.current) return;
      const ab = activeHero.abilities[idx];
      if (!ab || ab.configurable) return;
      if (!hud.abilityReady[idx]) {
        sfx.back();
        return;
      }
      if (ab.targetType === 'portal') {
        sfx.click();
        setPortalModeAbilityIdx((prev) => (prev === idx ? null : idx));
        return;
      }
      if (isOnline) {
        onOnlineAbility?.(ab.id);
        return;
      }
      pendingAbilityQueueRef.current.push(idx);
    },
    [activeHero.abilities, hud.abilityReady, isOnline, onOnlineAbility]
  );

  const handleTriggerShield = useCallback(() => {
    if (pausedRef.current || hud.shieldCount <= 0) {
      if (hud.shieldCount <= 0) sfx.back();
      return;
    }
    if (isOnline) {
      if (hud.shieldCooldownSec > 0) {
        sfx.back();
        return;
      }
      onOnlineShield?.();
      return;
    }
    pendingShieldRef.current = true;
  }, [isOnline, hud.shieldCount, hud.shieldCooldownSec, onOnlineShield]);

  const triggerEmote = useCallback(() => {
    const uid = isOnline && onlineUid ? onlineUid : 'you';
    const symbol = EMOTES[emoteIdxRef.current % EMOTES.length];
    emoteIdxRef.current += 1;
    emotesRef.current = [...emotesRef.current.filter((e) => e.uid !== uid), { uid, symbol, life: 1.9 }];
    sfx.coin();
  }, [isOnline, onlineUid]);

  const handleMoveJoystick = useCallback(
    (x: number, y: number, active: boolean) => {
      // Strictly keep movement independent from aiming: never reset mouse/pointer/aim angle here!
      gameInput.setVirtualMove(x, y, active);
    },
    [gameInput]
  );

  const handleAimJoystick = useCallback(
    (x: number, y: number, active: boolean) => {
      gameInput.setVirtualAim(x, y, active);
      if (active && Math.hypot(x, y) > 0.05) {
        mouseScreenRef.current.active = false;
        lastAimAngleRef.current = Math.atan2(y, x);
      }
    },
    [gameInput]
  );

  const handleAimQuickTap = useCallback(() => {
    // No auto-targeting: keep player's manual aim direction intact
    snapAimRequestRef.current = false;
    sfx.click();
  }, []);

  const handleThrowStart = useCallback(() => {
    gameInput.setVirtualThrow(true);
  }, [gameInput]);

  const handleThrowEnd = useCallback(() => {
    gameInput.setVirtualThrow(false);
  }, [gameInput]);

  const handleReloadStart = useCallback(() => {
    gameInput.setVirtualReload(true);
    sfx.flip();
  }, [gameInput]);

  const handleReloadEnd = useCallback(() => {
    gameInput.setVirtualReload(false);
  }, [gameInput]);

  // Main full-bleed 2.5D floating-island simulation & render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const PLAYER_R = 19;
    const SPEED = 240;
    const BALL_SPEED = 720;
    const BLOCK_HEIGHT = 48;
    const ISLAND_DEPTH = 92;

    const vfx = createVfxManager();
    const slashes: SlashArc[] = [];
    const clouds: CloudProp[] = [
      { x: -160, y: 80, scale: 1.25, speed: 12 },
      { x: 140, y: 420, scale: 1.05, speed: 9 },
      { x: 460, y: -90, scale: 1.35, speed: 11 },
      { x: 960, y: 120, scale: 1.2, speed: 14 },
      { x: 1080, y: 470, scale: 1.15, speed: 8 },
      { x: -120, y: 510, scale: 1.4, speed: 10 },
      { x: 640, y: 620, scale: 1.3, speed: 9 },
    ];

    let viewW = Math.max(320, container.clientWidth);
    let viewH = Math.max(320, container.clientHeight);
    let dpr = Math.min(isOnline ? 1.25 : 1.5, window.devicePixelRatio || 1);

    const threeMount = threeMountRef.current;
    let three3d: Snowball3DRendererHandle | null = null;
    let cancelled = false;
    threeUnprojectRef.current = null;

    const syncSize = () => {
      viewW = Math.max(320, container.clientWidth);
      viewH = Math.max(320, container.clientHeight);
      dpr = Math.min(isOnline ? 1.25 : 1.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      three3d?.resize(viewW, viewH);
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);

    let nextBallId = 1;
    let throwCooldown = 0;
    const botTimers = new Map<string, number>();
    let lastTs = performance.now();
    let rafId = 0;
    let lastOnlineSend = 0;
    let lastHudUpdate = 0;
    let shake = 0;
    let animTime = 0;

    // Local practice state (only used when !isOnline)
    let remainingMs = 60_000;
    let phase: 'active' | 'finished' = 'active';
    let winnerLabel: string | null = null;
    let coinsEarnedForMatch = 0;

    // Ability, status, zone & shield state
    const popups: FloatingPopup[] = [];
    const zones: ArenaZone[] = [];
    const lightningBolts: LightningBolt[] = [];
    let screenFlash = 0;
    let decoyClone: DecoyClone | null = null;
    const abilityCdMs = activeHero.abilities.map((a) => (a.chargeBased ? a.cooldownMs : 0));
    let localShieldCount = effectiveShieldCountRef.current;
    let shieldCdMs = 0;
    let shieldActiveMs = 0;
    let prevShieldActiveMs = 0;
    let shieldHitsLeft = 0;
    let localReloadMs = 0;
    let bladeTickMs = 0;
    let wingsActiveMs = 0;
    let dashActiveMs = 0;
    let dashDir = { x: 1, y: 0 };
    let crushActiveMs = 0;
    let crushDir = { x: 1, y: 0 };
    let slideActiveMs = 0;
    let slideDir = { x: 1, y: 0 };
    let fireDashMs = 0;
    let fireDashDir = { x: 1, y: 0 };
    let homingDashMs = 0;
    let homingTargetUid: string | null = null;
    let damageWardMs = 0;
    let healingSnowMs = 0;
    let healingTickAccum = 0;
    let blazingAuraMs = 0;
    let barrageQueue: { timer: number; angle: number; speedMul: number }[] = [];
    const frozenUntil = new Map<string, number>();
    const stunnedUntil = new Map<string, number>();
    const cursedUntil = new Map<string, number>();
    const slowedUntil = new Map<string, number>();
    const throwAnimMap = new Map<string, number>();
    const castAnimMap = new Map<string, number>();
    const hitFlashMap = new Map<string, number>();
    const prevHpMap = new Map<string, number>();
    const botMemoryMap = new Map<string, BotAiMemory>();
    let localBarrierStyle: 'shield' | 'ward' | 'crown' = 'ward';
    const seenBoltIds = new Set<number>();
    const prevPlayerPosMap = new Map<string, { x: number; y: number }>();
    const prevOnlineEffectsMap = new Map<
      string,
      { shield: boolean; ward: boolean; frozen: boolean; wings: boolean }
    >();
    const prevFrozenSet = new Set<string>();
    let trailTimer = 0;
    let healSparkleTimer = 0;
    let wingFeatherTimer = 0;

    const localPlayers: SnowballPlayerState[] = [
      {
        uid: 'you',
        displayName: localPlayerName,
        teamSide: modeId === 'team-battle' ? 'a' : 'none',
        x: 110,
        y: ARENA_HEIGHT / 2,
        vx: 0,
        vy: 0,
        aimAngle: 0,
        hp: activeHero.maxHp,
        maxHp: activeHero.maxHp,
        ammo: 15,
        maxAmmo: 15,
        score: 0,
        eliminations: 0,
        alive: true,
        reloading: false,
        respawnTimer: 0,
      },
      {
        uid: 'bot-1',
        displayName: 'Frosty',
        teamSide: modeId === 'team-battle' ? 'b' : 'none',
        x: ARENA_WIDTH - 110,
        y: 165,
        vx: 0,
        vy: 0,
        aimAngle: Math.PI,
        hp: 100,
        maxHp: 100,
        ammo: 6,
        maxAmmo: 6,
        score: 0,
        eliminations: 0,
        alive: true,
        reloading: false,
        respawnTimer: 0,
      },
      {
        uid: 'bot-2',
        displayName: 'Pine Zara',
        teamSide: modeId === 'team-battle' ? 'a' : 'none',
        x: 310,
        y: 110,
        vx: 0,
        vy: 0,
        aimAngle: 0.4,
        hp: 100,
        maxHp: 100,
        ammo: 6,
        maxAmmo: 6,
        score: 0,
        eliminations: 0,
        alive: true,
        reloading: false,
        respawnTimer: 0,
      },
      {
        uid: 'bot-3',
        displayName: 'Cocoa Eli',
        teamSide: modeId === 'team-battle' ? 'b' : 'none',
        x: ARENA_WIDTH - 265,
        y: 410,
        vx: 0,
        vy: 0,
        aimAngle: -2.4,
        hp: 100,
        maxHp: 100,
        ammo: 6,
        maxAmmo: 6,
        score: 0,
        eliminations: 0,
        alive: true,
        reloading: false,
        respawnTimer: 0,
      },
    ];
    for (const p of localPlayers) {
      const safe = resolveSafePosition(p.x, p.y, PLAYER_R);
      p.x = safe.x;
      p.y = safe.y;
    }
    let localBalls: SpecialBall[] = [];
    const lastPosMap = new Map<string, { x: number; y: number }>();
    const facingAngleMap = new Map<string, number>();
    let frameDt = 0.016;

    const spawnPuffs = (
      x: number,
      y: number,
      kind: 'snow' | 'cocoa' | 'fire' | 'ice' | 'heal' | 'violet',
      count = 9
    ) => {
      vfx.spawnPuffs(x, y, kind, count);
    };

    const drawCloud = (cx: number, cy: number, s: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(s, s);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
      ctx.beginPath();
      ctx.arc(-28, 6, 22, 0, Math.PI * 2);
      ctx.arc(0, -10, 30, 0, Math.PI * 2);
      ctx.arc(32, 4, 24, 0, Math.PI * 2);
      ctx.arc(52, 14, 16, 0, Math.PI * 2);
      ctx.arc(-48, 16, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawBushCluster = (bx: number, by: number, count = 4) => {
      for (let i = 0; i < count; i++) {
        const ox = bx + i * 20;
        ctx.fillStyle = 'rgba(18, 64, 34, 0.22)';
        ctx.beginPath();
        ctx.ellipse(ox, by + 8, 14, 7, 0, 0, Math.PI * 2);
        ctx.fill();

        // Leaf fronds
        ctx.fillStyle = i % 2 === 0 ? '#32B34B' : '#289D40';
        ctx.strokeStyle = '#185A27';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ox, by + 5);
        ctx.quadraticCurveTo(ox - 12, by - 12, ox - 4, by - 18);
        ctx.quadraticCurveTo(ox, by - 8, ox, by - 21);
        ctx.quadraticCurveTo(ox + 3, by - 8, ox + 10, by - 16);
        ctx.quadraticCurveTo(ox + 14, by - 4, ox, by + 5);
        ctx.fill();
        ctx.stroke();

        // Highlight tuft
        ctx.fillStyle = '#7AF06E';
        ctx.beginPath();
        ctx.ellipse(ox - 2, by - 10, 3.5, 6, -0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawExtrudedBlock = (
      obs: { x: number; y: number; w: number; h: number },
      idx: number,
      cam: { x: number; y: number; zoom: number }
    ) => {
      const p = (wx: number, wy: number, wz = 0) =>
        projectWorldToScreen(wx, wy, wz, cam, viewW, viewH);

      const isGoldGift = idx % 2 === 0;
      const topFill = isGoldGift ? '#FFD045' : '#A65F33';
      const topRim = isGoldGift ? '#FFF0A0' : '#C8804D';
      const frontFill = isGoldGift ? '#E08200' : '#6A3617';
      const sideFill = isGoldGift ? '#B86400' : '#4E260E';
      const outline = isGoldGift ? '#7A4200' : '#321808';

      const x0 = obs.x;
      const x1 = obs.x + obs.w;
      const y0 = obs.y;
      const y1 = obs.y + obs.h;

      // Ground contact cast shadow (angled toward lower-right)
      const sh0 = p(x0 + 8, y0 + 10, 0);
      const sh1 = p(x1 + 14, y0 + 10, 0);
      const sh2 = p(x1 + 14, y1 + 16, 0);
      const sh3 = p(x0 + 8, y1 + 16, 0);
      ctx.fillStyle = 'rgba(14, 38, 72, 0.28)';
      ctx.beginPath();
      ctx.moveTo(sh0.sx, sh0.sy);
      ctx.lineTo(sh1.sx, sh1.sy);
      ctx.lineTo(sh2.sx, sh2.sy);
      ctx.lineTo(sh3.sx, sh3.sy);
      ctx.closePath();
      ctx.fill();

      // Base and elevated top corners in true 3D perspective
      const bFL = p(x0, y1, 0);
      const bFR = p(x1, y1, 0);
      const bBL = p(x0, y0, 0);
      const bBR = p(x1, y0, 0);

      const tFL = p(x0, y1, BLOCK_HEIGHT);
      const tFR = p(x1, y1, BLOCK_HEIGHT);
      const tBL = p(x0, y0, BLOCK_HEIGHT);
      const tBR = p(x1, y0, BLOCK_HEIGHT);

      ctx.strokeStyle = outline;
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1.8, 2.3 * cam.zoom);

      // Visible side face facing the camera (true perspective parallax!)
      const blockCenterX = (x0 + x1) * 0.5;
      if (blockCenterX < cam.x - 4) {
        // Camera is to the right -> draw RIGHT side wall
        ctx.fillStyle = sideFill;
        ctx.beginPath();
        ctx.moveTo(bBR.sx, bBR.sy);
        ctx.lineTo(bFR.sx, bFR.sy);
        ctx.lineTo(tFR.sx, tFR.sy);
        ctx.lineTo(tBR.sx, tBR.sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Subtle side wall vertical highlight stripe
        const ms0 = p(x1, y0 + obs.h * 0.4, 0);
        const ms1 = p(x1, y0 + obs.h * 0.6, 0);
        const ms2 = p(x1, y0 + obs.h * 0.6, BLOCK_HEIGHT);
        const ms3 = p(x1, y0 + obs.h * 0.4, BLOCK_HEIGHT);
        ctx.fillStyle = isGoldGift ? 'rgba(255, 232, 136, 0.35)' : 'rgba(255, 224, 194, 0.14)';
        ctx.beginPath();
        ctx.moveTo(ms0.sx, ms0.sy);
        ctx.lineTo(ms1.sx, ms1.sy);
        ctx.lineTo(ms2.sx, ms2.sy);
        ctx.lineTo(ms3.sx, ms3.sy);
        ctx.closePath();
        ctx.fill();
      } else if (blockCenterX > cam.x + 4) {
        // Camera is to the left -> draw LEFT side wall
        ctx.fillStyle = sideFill;
        ctx.beginPath();
        ctx.moveTo(bBL.sx, bBL.sy);
        ctx.lineTo(bFL.sx, bFL.sy);
        ctx.lineTo(tFL.sx, tFL.sy);
        ctx.lineTo(tBL.sx, tBL.sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const ms0 = p(x0, y0 + obs.h * 0.4, 0);
        const ms1 = p(x0, y0 + obs.h * 0.6, 0);
        const ms2 = p(x0, y0 + obs.h * 0.6, BLOCK_HEIGHT);
        const ms3 = p(x0, y0 + obs.h * 0.4, BLOCK_HEIGHT);
        ctx.fillStyle = isGoldGift ? 'rgba(255, 232, 136, 0.35)' : 'rgba(255, 224, 194, 0.14)';
        ctx.beginPath();
        ctx.moveTo(ms0.sx, ms0.sy);
        ctx.lineTo(ms1.sx, ms1.sy);
        ctx.lineTo(ms2.sx, ms2.sy);
        ctx.lineTo(ms3.sx, ms3.sy);
        ctx.closePath();
        ctx.fill();
      }

      // Tall Front Face
      ctx.fillStyle = frontFill;
      ctx.beginPath();
      ctx.moveTo(bFL.sx, bFL.sy);
      ctx.lineTo(bFR.sx, bFR.sy);
      ctx.lineTo(tFR.sx, tFR.sy);
      ctx.lineTo(tFL.sx, tFL.sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Front face festive trim (ribbon or frosting rivets)
      if (isGoldGift) {
        const rf0 = p(x0 + obs.w * 0.36, y1, 0);
        const rf1 = p(x0 + obs.w * 0.64, y1, 0);
        const rf2 = p(x0 + obs.w * 0.64, y1, BLOCK_HEIGHT);
        const rf3 = p(x0 + obs.w * 0.36, y1, BLOCK_HEIGHT);
        ctx.fillStyle = '#FFE270';
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        ctx.moveTo(rf0.sx, rf0.sy);
        ctx.lineTo(rf1.sx, rf1.sy);
        ctx.lineTo(rf2.sx, rf2.sy);
        ctx.lineTo(rf3.sx, rf3.sy);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        const rL = p(x0 + obs.w * 0.25, y1, BLOCK_HEIGHT * 0.45);
        const rR = p(x0 + obs.w * 0.75, y1, BLOCK_HEIGHT * 0.45);
        ctx.fillStyle = '#4A220A';
        ctx.beginPath();
        ctx.arc(rL.sx, rL.sy, Math.max(2, 3.2 * rL.persp * cam.zoom), 0, Math.PI * 2);
        ctx.arc(rR.sx, rR.sy, Math.max(2, 3.2 * rR.persp * cam.zoom), 0, Math.PI * 2);
        ctx.fill();
      }

      // Elevated 3D Top Face
      ctx.fillStyle = topFill;
      ctx.beginPath();
      ctx.moveTo(tBL.sx, tBL.sy);
      ctx.lineTo(tBR.sx, tBR.sy);
      ctx.lineTo(tFR.sx, tFR.sy);
      ctx.lineTo(tFL.sx, tFL.sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner bevel highlight rim on top face
      const iBL = p(x0 + 4, y0 + 4, BLOCK_HEIGHT);
      const iBR = p(x1 - 4, y0 + 4, BLOCK_HEIGHT);
      const iFR = p(x1 - 4, y1 - 4, BLOCK_HEIGHT);
      const iFL = p(x0 + 4, y1 - 4, BLOCK_HEIGHT);
      ctx.strokeStyle = topRim;
      ctx.lineWidth = Math.max(1.4, 2 * cam.zoom);
      ctx.beginPath();
      ctx.moveTo(iBL.sx, iBL.sy);
      ctx.lineTo(iBR.sx, iBR.sy);
      ctx.lineTo(iFR.sx, iFR.sy);
      ctx.lineTo(iFL.sx, iFL.sy);
      ctx.closePath();
      ctx.stroke();

      if (isGoldGift) {
        // Golden ribbon cross across the projected top face
        ctx.fillStyle = '#FFF3B0';
        ctx.globalAlpha = 0.65;
        const rv0 = p(x0 + obs.w * 0.36, y0 + 3, BLOCK_HEIGHT);
        const rv1 = p(x0 + obs.w * 0.64, y0 + 3, BLOCK_HEIGHT);
        const rv2 = p(x0 + obs.w * 0.64, y1 - 3, BLOCK_HEIGHT);
        const rv3 = p(x0 + obs.w * 0.36, y1 - 3, BLOCK_HEIGHT);
        ctx.beginPath();
        ctx.moveTo(rv0.sx, rv0.sy);
        ctx.lineTo(rv1.sx, rv1.sy);
        ctx.lineTo(rv2.sx, rv2.sy);
        ctx.lineTo(rv3.sx, rv3.sy);
        ctx.closePath();
        ctx.fill();

        const rh0 = p(x0 + 3, y0 + obs.h * 0.36, BLOCK_HEIGHT);
        const rh1 = p(x1 - 3, y0 + obs.h * 0.36, BLOCK_HEIGHT);
        const rh2 = p(x1 - 3, y0 + obs.h * 0.64, BLOCK_HEIGHT);
        const rh3 = p(x0 + 3, y0 + obs.h * 0.64, BLOCK_HEIGHT);
        ctx.beginPath();
        ctx.moveTo(rh0.sx, rh0.sy);
        ctx.lineTo(rh1.sx, rh1.sy);
        ctx.lineTo(rh2.sx, rh2.sy);
        ctx.lineTo(rh3.sx, rh3.sy);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        // Gingerbread 'X' stitch marks projected onto top face
        const cx0 = p(x0 + obs.w * 0.28, y0 + obs.h * 0.34, BLOCK_HEIGHT);
        const cx1 = p(x0 + obs.w * 0.72, y0 + obs.h * 0.66, BLOCK_HEIGHT);
        const cx2 = p(x0 + obs.w * 0.72, y0 + obs.h * 0.34, BLOCK_HEIGHT);
        const cx3 = p(x0 + obs.w * 0.28, y0 + obs.h * 0.66, BLOCK_HEIGHT);
        ctx.strokeStyle = '#4A220A';
        ctx.lineWidth = Math.max(2, 2.8 * cam.zoom);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx0.sx, cx0.sy);
        ctx.lineTo(cx1.sx, cx1.sy);
        ctx.moveTo(cx2.sx, cx2.sy);
        ctx.lineTo(cx3.sx, cx3.sy);
        ctx.stroke();
      }

      // Soft snow dusting lip along the back edge of the block
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = Math.max(2, 3.2 * cam.zoom);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tBL.sx, tBL.sy + 1);
      ctx.lineTo(tBR.sx, tBR.sy + 1);
      ctx.stroke();
    };

    const drawMiniAvatarHead = (
      x: number,
      y: number,
      size: number,
      style: ReturnType<typeof getCharStyle>
    ) => {
      ctx.save();
      ctx.fillStyle = '#FFF7EB';
      ctx.strokeStyle = '#142642';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, size, size, 6);
      ctx.fill();
      ctx.stroke();

      const cx = x + size / 2;
      const cy = y + size / 2 + 2;
      // Ears / hat
      ctx.fillStyle = style.fur;
      if (style.hat === 'bunny') {
        ctx.beginPath();
        ctx.ellipse(cx - 4, cy - 8, 2.6, 5.5, -0.2, 0, Math.PI * 2);
        ctx.ellipse(cx + 4, cy - 8, 2.6, 5.5, 0.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (style.hat === 'cat') {
        ctx.beginPath();
        ctx.moveTo(cx - 7, cy - 2);
        ctx.lineTo(cx - 5, cy - 9);
        ctx.lineTo(cx - 1, cy - 4);
        ctx.moveTo(cx + 7, cy - 2);
        ctx.lineTo(cx + 5, cy - 9);
        ctx.lineTo(cx + 1, cy - 4);
        ctx.fill();
      } else if (style.hat === 'santa') {
        ctx.fillStyle = '#E63946';
        ctx.beginPath();
        ctx.arc(cx, cy - 4, 6.5, Math.PI, 0);
        ctx.fill();
      }

      // Face
      ctx.fillStyle = style.fur;
      ctx.beginPath();
      ctx.arc(cx, cy, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = style.belly;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2.2, 5, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#142642';
      ctx.beginPath();
      ctx.arc(cx - 2.6, cy - 0.5, 1.3, 0, Math.PI * 2);
      ctx.arc(cx + 2.6, cy - 0.5, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawCharacterBody = (
      p: SnowballPlayerState,
      isMe: boolean,
      facingAngle: number,
      speedEst: number,
      forReflection = false
    ) => {
      const style = getCharStyle(p, isMe);
      const facingLeft = Math.cos(facingAngle) < 0;
      const drawHeroChar = Boolean(p.characterId || (isMe && !isOnline));
      const heroDef = drawHeroChar
        ? getSnowballCharacter(p.characterId || activeHero.id)
        : null;

      // Render every real player with their own distinct hard-surface hero design & synced effect flags!
      if (heroDef) {
        const throwAnim = throwAnimMap.get(p.uid) ?? 0;
        const castAnim = castAnimMap.get(p.uid) ?? 0;
        const hitFlash = forReflection ? 0 : (hitFlashMap.get(p.uid) ?? 0);
        const visualFlags = isOnline
          ? {
              shieldActive: Boolean(p.effects?.shieldActive || p.effects?.wardActive),
              barrierStyle: (p.effects?.shieldActive
                ? 'shield'
                : p.characterId === 'princess-frost' || p.characterId === 'aketi' || p.characterId === 'adepa-baby'
                  ? 'crown'
                  : 'ward') as 'shield' | 'ward' | 'crown',
              blazing: Boolean(p.effects?.blazing),
              wingsActive: Boolean(p.effects?.wingsActive),
              skipFloorBlades: true,
              healing: Boolean(p.effects?.healing),
              dashing: Boolean(p.effects?.dashing),
              frozen: Boolean(p.effects?.frozen),
              cursed: Boolean(p.effects?.cursed),
              slowed: Boolean(p.effects?.slowed),
              stunned: Boolean(p.effects?.stunned),
              throwAnim,
              castAnim,
              hitFlash,
              defeated: forReflection ? false : !p.alive,
              abilityActive: Boolean(
                p.effects?.blazing || p.effects?.wingsActive || p.effects?.healing || p.effects?.dashing
              ),
            }
          : isMe
            ? {
                shieldActive: shieldActiveMs > 0 || damageWardMs > 0,
                barrierStyle: (shieldActiveMs > 0 ? 'shield' : localBarrierStyle) as
                  | 'shield'
                  | 'ward'
                  | 'crown',
                blazing: blazingAuraMs > 0,
                wingsActive: wingsActiveMs > 0,
                skipFloorBlades: true,
                healing: healingSnowMs > 0,
                dashing:
                  dashActiveMs > 0 ||
                  crushActiveMs > 0 ||
                  fireDashMs > 0 ||
                  slideActiveMs > 0 ||
                  homingDashMs > 0,
                frozen: (frozenUntil.get(p.uid) ?? 0) > animTime,
                cursed: (cursedUntil.get(p.uid) ?? 0) > animTime,
                slowed: (slowedUntil.get(p.uid) ?? 0) > animTime,
                stunned: (stunnedUntil.get(p.uid) ?? 0) > animTime,
                throwAnim,
                castAnim,
                hitFlash,
                defeated: forReflection ? false : !p.alive,
                victory:
                  !forReflection &&
                  phase === 'finished' &&
                  winnerLabel !== null &&
                  winnerLabel.includes(p.displayName),
                abilityActive:
                  wingsActiveMs > 0 ||
                  blazingAuraMs > 0 ||
                  healingSnowMs > 0 ||
                  dashActiveMs > 0 ||
                  crushActiveMs > 0 ||
                  fireDashMs > 0 ||
                  slideActiveMs > 0 ||
                  homingDashMs > 0,
              }
            : {
                frozen: (frozenUntil.get(p.uid) ?? 0) > animTime,
                cursed: (cursedUntil.get(p.uid) ?? 0) > animTime,
                slowed: (slowedUntil.get(p.uid) ?? 0) > animTime,
                stunned: (stunnedUntil.get(p.uid) ?? 0) > animTime,
                throwAnim,
                castAnim,
                hitFlash,
                defeated: forReflection ? false : !p.alive,
              };
        drawHeroCharacter(
          ctx,
          heroDef,
          p.aimAngle,
          animTime,
          speedEst > 0.4 || (isMe && Math.hypot(p.vx, p.vy) > 6),
          p.ammo,
          visualFlags,
          facingAngle
        );
      } else {
        // Hard-surface armored practice bot matching the faceted hero aesthetic
        const stride = speedEst > 0.4 ? Math.sin(animTime * 15) * 5 : 0;
        const accentColor = isMe ? '#21A6FF' : p.teamSide === 'b' ? '#FFC83B' : '#FF4D57';
        drawHardSurfaceBot(ctx, style, accentColor, facingLeft, stride, p.aimAngle, p.ammo);

        if (!forReflection) {
          // Frozen cube / Curse mark overlays on bots & opponents
          if ((frozenUntil.get(p.uid) ?? 0) > animTime) {
            ctx.fillStyle = 'rgba(125, 211, 252, 0.58)';
            ctx.strokeStyle = '#e0f2fe';
            ctx.lineWidth = 2.8;
            ctx.beginPath();
            ctx.roundRect(-22, -40, 44, 54, 7);
            ctx.fill();
            ctx.stroke();
          }
          if ((cursedUntil.get(p.uid) ?? 0) > animTime) {
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.arc(0, -12, 27 + Math.sin(animTime * 10) * 2, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    };

    const drawCuteCharacter = (
      p: SnowballPlayerState,
      isMe: boolean,
      cam: { x: number; y: number; zoom: number }
    ) => {
      const style = getCharStyle(p, isMe);
      const prev = lastPosMap.get(p.uid);
      const speedEst = prev ? Math.hypot(p.x - prev.x, p.y - prev.y) : 0;
      const moveDX = prev ? p.x - prev.x : 0;
      const moveDY = prev ? p.y - prev.y : 0;
      lastPosMap.set(p.uid, { x: p.x, y: p.y });

      // Smooth 8-way visual facing strictly driven by movement (independent of aimAngle / target-lock!).
      const prevFacing = facingAngleMap.get(p.uid) ?? p.aimAngle;
      let facingAngle = prevFacing;
      if (!isMe) {
        const velMag = Math.hypot(p.vx, p.vy);
        const targetFacing =
          velMag > 6
            ? Math.atan2(p.vy, p.vx)
            : speedEst > 0.4
              ? Math.atan2(moveDY, moveDX)
              : prevFacing;
        facingAngle = smoothFacingAngle(prevFacing, targetFacing, Math.min(1, frameDt * 14));
        facingAngleMap.set(p.uid, facingAngle);
      }

      const bob = speedEst > 0.4 ? Math.abs(Math.sin(animTime * 15)) * 5 : Math.sin(animTime * 3.5 + p.x) * 1.4;

      const foot = three3d
        ? three3d.project(p.x, p.y, 0)
        : projectWorldToScreen(p.x, p.y, 0, cam, viewW, viewH);
      const charScale = foot.persp * cam.zoom * 1.08;

      // Ground contact shadow projected flat on angled floor (handled by WebGL shadows when 3D is active)
      if (!three3d) {
        ctx.save();
        ctx.fillStyle = 'rgba(14, 38, 72, 0.30)';
        ctx.beginPath();
        ctx.ellipse(
          foot.sx + 2 * charScale,
          foot.sy + 2 * charScale,
          PLAYER_R * 1.02 * charScale,
          PLAYER_R * 0.46 * charScale,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.restore();
      }

      const hasBladeWings = isOnline ? Boolean(p.effects?.wingsActive) : isMe && wingsActiveMs > 0;
      if (hasBladeWings && p.alive) {
        drawBladeWingsFloorRing(
          ctx,
          (wx, wy, wz = 0) =>
            three3d ? three3d.project(wx, wy, wz) : projectWorldToScreen(wx, wy, wz, cam, viewW, viewH),
          p.x,
          p.y,
          cam.zoom,
          animTime
        );
      }

      // Directional chevron indicator projected onto the angled world floor plane for local player:
      // follows movement facing when unlocked & unaimed, and tracks aim/lock direction when aiming or locked!
      if (isMe) {
        const indicatorAngle = resolveIndicatorAngle({
          isMe: true,
          hasLockedTarget: targetLockRef.current.lockedUid !== null,
          explicitAimActive: explicitAimActiveRef.current,
          aimAngle: p.aimAngle,
          facingAngle,
        });
        const cosI = Math.cos(indicatorAngle);
        const sinI = Math.sin(indicatorAngle);
        const projChevron = (wx: number, wy: number, wz: number) =>
          three3d ? three3d.project(wx, wy, wz) : projectWorldToScreen(wx, wy, wz, cam, viewW, viewH);
        const aTip = projChevron(p.x + cosI * 44, p.y + sinI * 44, 2);
        const perpX = -sinI * 8;
        const perpY = cosI * 8;
        const aL = projChevron(p.x + cosI * 29 + perpX, p.y + sinI * 29 + perpY, 2);
        const aR = projChevron(p.x + cosI * 29 - perpX, p.y + sinI * 29 - perpY, 2);
        const aMid = projChevron(p.x + cosI * 33, p.y + sinI * 33, 2);
        ctx.save();
        ctx.fillStyle = '#FFE46B';
        ctx.strokeStyle = '#733D00';
        ctx.lineWidth = Math.max(1.6, 2 * charScale);
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(aTip.sx, aTip.sy);
        ctx.lineTo(aL.sx, aL.sy);
        ctx.lineTo(aMid.sx, aMid.sy);
        ctx.lineTo(aR.sx, aR.sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Draw character UPRIGHT in 2D only when WebGL 3D renderer is unavailable
      if (!three3d) {
        ctx.save();
        ctx.translate(foot.sx, foot.sy - (11 + bob) * charScale);
        ctx.scale(charScale, charScale);
        if (isOnline && p.connected === false) {
          ctx.globalAlpha = 0.45;
        }

        drawCharacterBody(p, isMe, facingAngle, speedEst, false);

        ctx.restore();
      }

      // Floating Name + Mini Portrait + Thick Outlined HP Bar in crisp screen space above hero head
      const barW = 54;
      const headTop = foot.sy - (64 + bob) * charScale;
      const barX = foot.sx - barW / 2 + 10;
      const barY = headTop;
      const hpPct = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));

      // Nameplate
      ctx.font = '800 11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#0D213F';
      const label =
        isOnline && p.connected === false ? `${p.displayName} (sync)` : p.displayName;
      ctx.strokeText(label, barX, barY - 4);
      ctx.fillStyle = isMe ? '#8EFF69' : p.connected === false ? '#94a3b8' : '#FFE36E';
      ctx.fillText(label, barX, barY - 4);

      // HP Bar Track
      ctx.fillStyle = '#2D1A1A';
      ctx.strokeStyle = '#122238';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, 11, 4);
      ctx.fill();
      ctx.stroke();

      // HP Bar Fill
      ctx.fillStyle = isMe ? '#4CE36B' : '#FF5A5F';
      ctx.beginPath();
      ctx.roundRect(barX + 1.5, barY + 1.5, (barW - 3) * hpPct, 8, 3);
      ctx.fill();

      // HP Number
      ctx.font = '900 8.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#0D1F36';
      ctx.strokeText(String(Math.round(p.hp)), barX + barW / 2, barY + 8.5);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(String(Math.round(p.hp)), barX + barW / 2, barY + 8.5);

      // Square Mini Avatar Badge beside HP bar
      if (p.characterId || (isMe && !isOnline)) {
        const heroBadge = getSnowballCharacter(p.characterId || activeHero.id);
        ctx.save();
        ctx.fillStyle = heroBadge.visual.primaryColor;
        ctx.strokeStyle = heroBadge.visual.accentColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(barX - 24, barY - 11, 21, 21, 6);
        ctx.fill();
        ctx.stroke();
        ctx.font = '900 11px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(heroBadge.name.slice(0, 1).toUpperCase(), barX - 13.5, barY + 3.5);
        ctx.restore();
      } else {
        drawMiniAvatarHead(barX - 24, barY - 11, 21, style);
      }

      // Floating Emote Sticker if active
      const emote = emotesRef.current.find((e) => e.uid === p.uid);
      if (emote) {
        const rise = (1.9 - emote.life) * 14;
        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#102C54';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(foot.sx, barY - 28 - rise, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = '17px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(emote.symbol, foot.sx, barY - 21 - rise);
        ctx.restore();
      }
    };

    const computeAimAngle = (
      me: SnowballPlayerState | undefined,
      allPlayers: SnowballPlayerState[],
      input: ReturnType<typeof gameInput.getInput>,
      nowMs: number
    ) => {
      // Determine explicit manual aim input (independent of movement joystick).
      // Stale mouse/touch coordinates never override movement direction once released or idle.
      let manualAimActive = false;
      let manualAimAngle = lastAimAngleRef.current;
      const hasMoveInput = Math.hypot(input.moveX, input.moveY) > 0.12;
      const mouseAimFresh =
        mouseScreenRef.current.active &&
        (mouseButtonDownRef.current ||
          pointerMovedForAimRef.current ||
          nowMs - lastMouseMoveMsRef.current < 180);

      if (input.aimActive && Math.hypot(input.aimX, input.aimY) > 0.14) {
        manualAimActive = true;
        manualAimAngle = Math.atan2(input.aimY, input.aimX);
      } else if (me && mouseAimFresh) {
        const cam = cameraRef.current;
        const pt3 = three3d ? three3d.unproject(mouseScreenRef.current.x, mouseScreenRef.current.y) : null;
        const { wx, wy } = pt3
          ? { wx: pt3.x, wy: pt3.y }
          : unprojectScreenToWorld(
              mouseScreenRef.current.x,
              mouseScreenRef.current.y,
              cam,
              viewW,
              viewH
            );
        manualAimAngle = Math.atan2(wy - me.y, wx - me.x);
        if (pointerMovedForAimRef.current || mouseButtonDownRef.current) {
          manualAimActive = true;
          pointerMovedForAimRef.current = false;
        }
      } else if (me && mouseScreenRef.current.active && hasMoveInput) {
        // Clear forgotten stationary cursor/touch coordinate once the player starts moving without aiming
        mouseScreenRef.current.active = false;
      }

      explicitAimActiveRef.current = manualAimActive || mouseAimFresh;

      // When no target is locked and no explicit manual aim is active, align default aimAngle
      // with the movement joystick direction so stale spawn/old aim angles never point backward!
      if (!manualAimActive && !mouseAimFresh && !targetLockRef.current.lockedUid && hasMoveInput) {
        manualAimAngle = Math.atan2(input.moveY, input.moveX);
      }

      // Distance-based target lock with hysteresis: holds lock while retreating/strafing,
      // releases cleanly past TARGET_LOCK_RELEASE_RANGE, allows deliberate switch/break via manual aim.
      const lockResult = updateTargetLock({
        state: targetLockRef.current,
        me,
        players: allPlayers,
        modeId,
        isOnline,
        nowMs,
        isShooting: input.throwBall,
        manualAimActive,
        manualAimAngle,
      });
      targetLockRef.current = lockResult.state;
      lastAimAngleRef.current = lockResult.aimAngle;
      return lockResult.aimAngle;
    };

    const drawWorld = (
      players: SnowballPlayerState[],
      balls: SpecialBall[],
      meUid: string,
      activeZones: (ArenaZone | SnowballZoneState)[],
      activeBolts: (LightningBolt | SnowballLightningBoltState)[],
      activeClones: SnowballCloneState[],
      activeHomingTarget: string | null
    ) => {
      const me = players.find((p) => p.uid === meUid) ?? players[0];

      // Responsive elevated angled framing: crisp full-depth perspective on desktop and mobile landscape!
      const isCompact = viewW < 900 || viewH < 560;
      const targetZoom = isCompact
        ? Math.max(0.76, Math.min(1.16, Math.min(viewW / 630, viewH / 355)))
        : Math.max(0.80, Math.min(1.12, Math.min(viewW / 1080, viewH / 540)));

      const cam = cameraRef.current;
      cam.zoom += (targetZoom - cam.zoom) * 0.14;
      const rawDesiredX =
        isCompact && me
          ? ARENA_WIDTH * 0.5 + (me.x - ARENA_WIDTH * 0.5) * 0.72
          : ARENA_WIDTH * 0.5 + ((me?.x ?? ARENA_WIDTH * 0.5) - ARENA_WIDTH * 0.5) * 0.42;
      const rawDesiredY =
        isCompact && me
          ? ARENA_HEIGHT * 0.5 + (me.y - ARENA_HEIGHT * 0.5) * 0.65
          : ARENA_HEIGHT * 0.5 + ((me?.y ?? ARENA_HEIGHT * 0.5) - ARENA_HEIGHT * 0.5) * 0.28;
      cam.x += (rawDesiredX - cam.x) * 0.12;
      cam.y += (rawDesiredY - cam.y) * 0.12;

      const shakeX = shake > 0.2 ? (Math.random() - 0.5) * shake : 0;
      const shakeY = shake > 0.2 ? (Math.random() - 0.5) * shake : 0;
      const renderCam = { x: cam.x + shakeX * 0.4, y: cam.y + shakeY * 0.4, zoom: cam.zoom };
      if (three3d) {
        three3d.syncFrame({
          camX: renderCam.x,
          camY: renderCam.y,
          zoom: renderCam.zoom,
          viewW,
          viewH,
          animTime,
          players,
          clones: activeClones,
          balls,
          meUid,
          isOnline,
          facingAngles: facingAngleMap,
          throwAnims: throwAnimMap,
          castAnims: castAnimMap,
          hitFlashes: hitFlashMap,
          frozenUntil,
          cursedUntil,
          localEffects: {
            shieldActive: shieldActiveMs > 0 || damageWardMs > 0,
            blazing: blazingAuraMs > 0,
            wingsActive: wingsActiveMs > 0,
            healing: healingSnowMs > 0,
            dashing:
              dashActiveMs > 0 ||
              crushActiveMs > 0 ||
              fireDashMs > 0 ||
              slideActiveMs > 0 ||
              homingDashMs > 0,
          },
          botStyleFor: getCharStyle,
          activeHeroId: activeHero.id,
        });
      }
      const proj = (wx: number, wy: number, wz = 0) =>
        three3d
          ? three3d.project(wx, wy, wz)
          : projectWorldToScreen(wx, wy, wz, renderCam, viewW, viewH);

      const drawGroundRing = (
        cx: number,
        cy: number,
        radius: number,
        fill: string | null,
        stroke: string | null,
        lineWidth = 2.5,
        dash: number[] = []
      ) => {
        const segs = 28;
        ctx.beginPath();
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const pt = proj(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, 1);
          if (i === 0) ctx.moveTo(pt.sx, pt.sy);
          else ctx.lineTo(pt.sx, pt.sy);
        }
        ctx.closePath();
        if (fill) {
          ctx.fillStyle = fill;
          ctx.fill();
        }
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = Math.max(1.5, lineWidth * renderCam.zoom);
          if (dash.length) ctx.setLineDash(dash);
          ctx.stroke();
          if (dash.length) ctx.setLineDash([]);
        }
      };

      ctx.save();
      ctx.scale(dpr, dpr);

      if (three3d) {
        // Clear overlay canvas cleanly so the live Three.js PBR world shines behind VFX & HUD
        ctx.clearRect(0, 0, viewW, viewH);
      } else {
      // 1. Elevated Winter Sky & Atmospheric Horizon Gradient
      const horizonY = viewH * 0.34;
      const sky = ctx.createLinearGradient(0, 0, 0, viewH);
      sky.addColorStop(0, '#0F6FD6');
      sky.addColorStop(0.32, '#45B8FF');
      sky.addColorStop(0.56, '#9BE1FF');
      sky.addColorStop(1, '#3BA8E8');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, viewW, viewH);

      // Distant parallax snowy mountain peaks along horizon (reinforces elevated camera pitch!)
      const parallaxX = (renderCam.x - ARENA_WIDTH * 0.5) * -0.08;
      ctx.save();
      ctx.fillStyle = 'rgba(218, 240, 255, 0.52)';
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 80);
      const peaks = [-120, 40, 210, 390, 580, 770, 960, 1180, 1380];
      peaks.forEach((px, i) => {
        const sx = (px / 1280) * viewW + parallaxX;
        const py = horizonY - (i % 2 === 0 ? 48 : 26) - (i % 3) * 14;
        ctx.lineTo(sx, py);
        ctx.lineTo(sx + viewW * 0.08, horizonY + 38);
      });
      ctx.lineTo(viewW, horizonY + 100);
      ctx.lineTo(0, horizonY + 100);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Parallax drifting sky clouds behind and below the floating arena
      ctx.save();
      for (const c of clouds) {
        const cx = ((c.x + animTime * c.speed) % (ARENA_WIDTH + 520)) - 220;
        const sx = (cx - renderCam.x * 0.25) * 0.65 + viewW * 0.5 - 220;
        const sy = (c.y - renderCam.y * 0.18) * 0.42 + viewH * 0.28;
        drawCloud(sx, sy, c.scale * 0.9);
      }
      ctx.restore();

      // 2. Thick 3D Floating Island Cliff Underside (true perspective corners!)
      const iTL = proj(0, 0, 0);
      const iTR = proj(ARENA_WIDTH, 0, 0);
      const iBR = proj(ARENA_WIDTH, ARENA_HEIGHT, 0);
      const iBL = proj(0, ARENA_HEIGHT, 0);

      const cBL = proj(0, ARENA_HEIGHT, -ISLAND_DEPTH);
      const cBR = proj(ARENA_WIDTH, ARENA_HEIGHT, -ISLAND_DEPTH);
      const cTL = proj(0, 0, -ISLAND_DEPTH);
      const cTR = proj(ARENA_WIDTH, 0, -ISLAND_DEPTH);

      // Soft atmospheric shadow beneath the floating island
      const shL = proj(-18, ARENA_HEIGHT + 28, -ISLAND_DEPTH - 26);
      const shR = proj(ARENA_WIDTH + 18, ARENA_HEIGHT + 28, -ISLAND_DEPTH - 26);
      const shBL = proj(-18, ARENA_HEIGHT - 16, -ISLAND_DEPTH - 26);
      const shBR = proj(ARENA_WIDTH + 18, ARENA_HEIGHT - 16, -ISLAND_DEPTH - 26);
      ctx.fillStyle = 'rgba(8, 52, 108, 0.26)';
      ctx.beginPath();
      ctx.moveTo(shBL.sx, shBL.sy);
      ctx.lineTo(shBR.sx, shBR.sy);
      ctx.lineTo(shR.sx, shR.sy);
      ctx.lineTo(shL.sx, shL.sy);
      ctx.closePath();
      ctx.fill();

      // Visible left / right cliff side walls when camera shifts off center
      ctx.strokeStyle = '#4B2E12';
      ctx.lineWidth = Math.max(2, 3 * renderCam.zoom);
      ctx.lineJoin = 'round';
      if (renderCam.x > ARENA_WIDTH * 0.45) {
        ctx.fillStyle = '#8F602F';
        ctx.beginPath();
        ctx.moveTo(iTL.sx, iTL.sy);
        ctx.lineTo(iBL.sx, iBL.sy);
        ctx.lineTo(cBL.sx, cBL.sy);
        ctx.lineTo(cTL.sx, cTL.sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      if (renderCam.x < ARENA_WIDTH * 0.55) {
        ctx.fillStyle = '#7E5327';
        ctx.beginPath();
        ctx.moveTo(iTR.sx, iTR.sy);
        ctx.lineTo(iBR.sx, iBR.sy);
        ctx.lineTo(cBR.sx, cBR.sy);
        ctx.lineTo(cTR.sx, cTR.sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Main front cliff slab wall with warm wood/earth shading gradient
      const cliffGrad = ctx.createLinearGradient(0, iBL.sy, 0, cBL.sy);
      cliffGrad.addColorStop(0, '#C28A47');
      cliffGrad.addColorStop(0.45, '#9A6830');
      cliffGrad.addColorStop(1, '#5F3B17');
      ctx.fillStyle = cliffGrad;
      ctx.beginPath();
      ctx.moveTo(iBL.sx, iBL.sy);
      ctx.lineTo(iBR.sx, iBR.sy);
      ctx.lineTo(cBR.sx, cBR.sy);
      ctx.lineTo(cBL.sx, cBL.sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Subtle vertical cliff strata stripes for tactile 3D thickness
      ctx.strokeStyle = 'rgba(68, 40, 14, 0.28)';
      ctx.lineWidth = Math.max(1.2, 2 * renderCam.zoom);
      for (let gx = 80; gx < ARENA_WIDTH; gx += 80) {
        const sTop = proj(gx, ARENA_HEIGHT, 0);
        const sBot = proj(gx, ARENA_HEIGHT, -ISLAND_DEPTH);
        ctx.beginPath();
        ctx.moveTo(sTop.sx, sTop.sy);
        ctx.lineTo(sBot.sx, sBot.sy);
        ctx.stroke();
      }

      // Snowy overhanging front rim lip along the island edge
      const lipL = proj(0, ARENA_HEIGHT, -14);
      const lipR = proj(ARENA_WIDTH, ARENA_HEIGHT, -14);
      ctx.fillStyle = '#D9EEFF';
      ctx.beginPath();
      ctx.moveTo(iBL.sx, iBL.sy);
      ctx.lineTo(iBR.sx, iBR.sy);
      ctx.lineTo(lipR.sx, lipR.sy);
      ctx.lineTo(lipL.sx, lipL.sy);
      ctx.closePath();
      ctx.fill();

      // 3. True Perspective-Projected Floor Surface & Grid Tiles
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(iTL.sx, iTL.sy);
      ctx.lineTo(iTR.sx, iTR.sy);
      ctx.lineTo(iBR.sx, iBR.sy);
      ctx.lineTo(iBL.sx, iBL.sy);
      ctx.closePath();
      ctx.clip();

      const TILE = 60;
      for (let gy = 0; gy < ARENA_HEIGHT; gy += TILE) {
        const yEnd = Math.min(ARENA_HEIGHT, gy + TILE);
        for (let gx = 0; gx < ARENA_WIDTH; gx += TILE) {
          const xEnd = Math.min(ARENA_WIDTH, gx + TILE);
          const q0 = proj(gx, gy, 0);
          const q1 = proj(xEnd, gy, 0);
          const q2 = proj(xEnd, yEnd, 0);
          const q3 = proj(gx, yEnd, 0);
          const alt = (gx / TILE + gy / TILE) % 2 === 0;
          ctx.fillStyle = alt ? '#34475d' : '#2c3d51';
          ctx.beginPath();
          ctx.moveTo(q0.sx, q0.sy);
          ctx.lineTo(q1.sx, q1.sy);
          ctx.lineTo(q2.sx, q2.sy);
          ctx.lineTo(q3.sx, q3.sy);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(130, 168, 204, 0.16)';
          ctx.lineWidth = Math.max(0.7, 1.0 * q0.persp * renderCam.zoom);
          ctx.stroke();
        }
      }

      // Golden festive center line converging toward horizon vanishing point
      const cl0 = proj(ARENA_WIDTH * 0.5, 10, 0);
      const cl1 = proj(ARENA_WIDTH * 0.5, ARENA_HEIGHT - 10, 0);
      ctx.strokeStyle = 'rgba(255, 184, 36, 0.52)';
      ctx.lineWidth = Math.max(2, 4 * renderCam.zoom);
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.moveTo(cl0.sx, cl0.sy);
      ctx.lineTo(cl1.sx, cl1.sy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Subtle atmospheric depth sheen across far arena edge
      const floorDepthGrad = ctx.createLinearGradient(0, iTL.sy, 0, iBL.sy);
      floorDepthGrad.addColorStop(0, 'rgba(130, 196, 255, 0.22)');
      floorDepthGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0)');
      floorDepthGrad.addColorStop(1, 'rgba(255, 255, 255, 0.04)');
      ctx.fillStyle = floorDepthGrad;
      ctx.fillRect(0, iTL.sy - 20, viewW, iBL.sy - iTL.sy + 40);

      // 3b. Planar Reflection Helpers (zero offscreen canvases / zero shadowBlur for 60fps mobile)
      const renderBlockPlanarReflection = (
        obs: { x: number; y: number; w: number; h: number },
        idx: number,
        alpha: number,
        rippleX = 0
      ) => {
        const isGoldGift = idx % 2 === 0;
        const frontBase = isGoldGift ? '224, 130, 0' : '106, 54, 23';
        const sideBase = isGoldGift ? '184, 100, 0' : '78, 38, 14';
        const x0 = obs.x;
        const x1 = obs.x + obs.w;
        const y0 = obs.y;
        const y1 = obs.y + obs.h;
        const reflH = -BLOCK_HEIGHT * 0.56;

        const bFL = proj(x0, y1, 0);
        const bFR = proj(x1, y1, 0);
        const bBL = proj(x0, y0, 0);
        const bBR = proj(x1, y0, 0);
        const rFL = proj(x0, y1, reflH);
        const rFR = proj(x1, y1, reflH);
        const rBL = proj(x0, y0, reflH);
        const rBR = proj(x1, y0, reflH);

        const blockCenterX = (x0 + x1) * 0.5;
        if (blockCenterX < renderCam.x - 4) {
          const sGrad = ctx.createLinearGradient(0, bFR.sy, 0, rFR.sy);
          sGrad.addColorStop(0, `rgba(${sideBase}, ${alpha})`);
          sGrad.addColorStop(1, `rgba(${sideBase}, 0)`);
          ctx.fillStyle = sGrad;
          ctx.beginPath();
          ctx.moveTo(bBR.sx + rippleX * 0.4, bBR.sy);
          ctx.lineTo(bFR.sx + rippleX * 0.4, bFR.sy);
          ctx.lineTo(rFR.sx + rippleX, rFR.sy);
          ctx.lineTo(rBR.sx + rippleX, rBR.sy);
          ctx.closePath();
          ctx.fill();
        } else if (blockCenterX > renderCam.x + 4) {
          const sGrad = ctx.createLinearGradient(0, bFL.sy, 0, rFL.sy);
          sGrad.addColorStop(0, `rgba(${sideBase}, ${alpha})`);
          sGrad.addColorStop(1, `rgba(${sideBase}, 0)`);
          ctx.fillStyle = sGrad;
          ctx.beginPath();
          ctx.moveTo(bBL.sx + rippleX * 0.4, bBL.sy);
          ctx.lineTo(bFL.sx + rippleX * 0.4, bFL.sy);
          ctx.lineTo(rFL.sx + rippleX, rFL.sy);
          ctx.lineTo(rBL.sx + rippleX, rBL.sy);
          ctx.closePath();
          ctx.fill();
        }

        const fGrad = ctx.createLinearGradient(0, bFL.sy, 0, rFL.sy);
        fGrad.addColorStop(0, `rgba(${frontBase}, ${alpha})`);
        fGrad.addColorStop(0.75, `rgba(${frontBase}, ${alpha * 0.28})`);
        fGrad.addColorStop(1, `rgba(${frontBase}, 0)`);
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.moveTo(bFL.sx + rippleX * 0.35, bFL.sy);
        ctx.lineTo(bFR.sx + rippleX * 0.35, bFR.sy);
        ctx.lineTo(rFR.sx + rippleX, rFR.sy);
        ctx.lineTo(rFL.sx + rippleX, rFL.sy);
        ctx.closePath();
        ctx.fill();

        if (isGoldGift) {
          const rf0 = proj(x0 + obs.w * 0.36, y1, 0);
          const rf1 = proj(x0 + obs.w * 0.64, y1, 0);
          const rf2 = proj(x0 + obs.w * 0.64, y1, reflH);
          const rf3 = proj(x0 + obs.w * 0.36, y1, reflH);
          const ribGrad = ctx.createLinearGradient(0, rf0.sy, 0, rf2.sy);
          ribGrad.addColorStop(0, `rgba(255, 226, 112, ${alpha * 0.72})`);
          ribGrad.addColorStop(1, 'rgba(255, 226, 112, 0)');
          ctx.fillStyle = ribGrad;
          ctx.beginPath();
          ctx.moveTo(rf0.sx + rippleX * 0.35, rf0.sy);
          ctx.lineTo(rf1.sx + rippleX * 0.35, rf1.sy);
          ctx.lineTo(rf2.sx + rippleX, rf2.sy);
          ctx.lineTo(rf3.sx + rippleX, rf3.sy);
          ctx.closePath();
          ctx.fill();
        }
      };

      const renderProjectilePlanarReflection = (b: SpecialBall, alpha: number, rippleX = 0) => {
        const rp = proj(b.x, b.y, -10);
        const rad = Math.max(2.5, (b.radius || 7) * 0.92 * rp.persp * renderCam.zoom);
        const rgb =
          b.kind === 'freeze'
            ? '56, 189, 248'
            : b.kind === 'inferno'
              ? '251, 146, 60'
              : b.kind === 'blast'
                ? '250, 204, 21'
                : '224, 242, 254';
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = `rgb(${rgb})`;
        ctx.beginPath();
        ctx.ellipse(rp.sx + rippleX, rp.sy, rad, rad * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      const renderScenePlanarReflections = (baseAlpha: number, rippleAmp: number) => {
        SNOW_OBSTACLES.forEach((obs, idx) => {
          const rx = rippleAmp > 0 ? Math.sin(animTime * 3.2 + (obs.y + obs.h) * 0.06) * rippleAmp : 0;
          renderBlockPlanarReflection(obs, idx, baseAlpha * 0.92, rx);
        });

        for (const cloneRef of activeClones) {
          const cp = proj(cloneRef.x, cloneRef.y, 0);
          const cScale = cp.persp * renderCam.zoom * 1.08;
          const rx = rippleAmp > 0 ? Math.sin(animTime * 3.2 + cloneRef.y * 0.08) * rippleAmp : 0;
          ctx.save();
          ctx.globalAlpha = baseAlpha * 0.65;
          ctx.translate(cp.sx + rx, cp.sy + 11 * cScale * 0.58);
          ctx.scale(cScale, -cScale * 0.58);
          drawHeroCharacter(
            ctx,
            getSnowballCharacter(cloneRef.characterId || activeHero.id),
            0,
            animTime,
            false,
            0,
            { isClone: true }
          );
          ctx.restore();
        }

        players.forEach((pl) => {
          if (!pl.alive) return;
          const isMe = pl.uid === meUid;
          const velMag = Math.hypot(pl.vx, pl.vy);
          const facingAngle = facingAngleMap.get(pl.uid) ?? pl.aimAngle;
          const speedEst = velMag > 6 ? 1 : 0;
          const bob =
            speedEst > 0.4
              ? Math.abs(Math.sin(animTime * 15)) * 5
              : Math.sin(animTime * 3.5 + pl.x) * 1.4;
          const foot = proj(pl.x, pl.y, 0);
          const charScale = foot.persp * renderCam.zoom * 1.08;
          const rx = rippleAmp > 0 ? Math.sin(animTime * 3.2 + pl.y * 0.08) * rippleAmp : 0;

          ctx.save();
          ctx.globalAlpha = isOnline && pl.connected === false ? baseAlpha * 0.45 : baseAlpha;
          ctx.translate(foot.sx + rx, foot.sy + (11 + bob) * charScale * 0.58);
          ctx.scale(charScale, -charScale * 0.58);
          drawCharacterBody(pl, isMe, facingAngle, speedEst, true);
          ctx.restore();
        });

        for (const b of balls) {
          const rx = rippleAmp > 0 ? Math.sin(animTime * 4.1 + b.y * 0.09) * rippleAmp : 0;
          renderProjectilePlanarReflection(b, baseAlpha * 0.85, rx);
        }
      };

      // 3c. Glossy Ice Floor Planar Reflections (subtle specular reflection across tiled ice)
      renderScenePlanarReflections(0.16, 0);

      // Fresnel glaze over floor reflections so they sit naturally inside the glossy ice surface
      const iceGlaze = ctx.createLinearGradient(0, iTL.sy, 0, iBL.sy);
      iceGlaze.addColorStop(0, 'rgba(214, 238, 255, 0.14)');
      iceGlaze.addColorStop(0.5, 'rgba(240, 249, 255, 0.08)');
      iceGlaze.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
      ctx.fillStyle = iceGlaze;
      ctx.fillRect(0, iTL.sy - 20, viewW, iBL.sy - iTL.sy + 40);

      // 4. Recessed Frozen Water / Ice-Pond Refill Zones (high-contrast planar mirror!)
      for (const drift of SNOW_DRIFTS) {
        const half = drift.r * 0.96;
        const dx0 = drift.x - half;
        const dx1 = drift.x + half;
        const dy0 = drift.y - half;
        const dy1 = drift.y + half;

        const wTL = proj(dx0, dy0, 0);
        const wTR = proj(dx1, dy0, 0);
        const wBR = proj(dx1, dy1, 0);
        const wBL = proj(dx0, dy1, 0);

        const dTL = proj(dx0, dy0, -6);
        const dTR = proj(dx1, dy0, -6);
        const dBR = proj(dx1, dy1, -6);
        const dBL = proj(dx0, dy1, -6);

        // Deep glacial mirror pond gradient
        const pondGrad = ctx.createLinearGradient(wTL.sx, wTL.sy, wBR.sx, wBR.sy);
        pondGrad.addColorStop(0, '#0E7BC4');
        pondGrad.addColorStop(0.45, '#1FA6F5');
        pondGrad.addColorStop(1, '#1282CE');
        ctx.fillStyle = pondGrad;
        ctx.beginPath();
        ctx.moveTo(wTL.sx, wTL.sy);
        ctx.lineTo(wTR.sx, wTR.sy);
        ctx.lineTo(wBR.sx, wBR.sy);
        ctx.lineTo(wBL.sx, wBL.sy);
        ctx.closePath();
        ctx.fill();

        // Dark recessed back lip wall
        ctx.fillStyle = '#0B5A91';
        ctx.beginPath();
        ctx.moveTo(wTL.sx, wTL.sy);
        ctx.lineTo(wTR.sx, wTR.sy);
        ctx.lineTo(dTR.sx, dTR.sy);
        ctx.lineTo(dTL.sx, dTL.sy);
        ctx.closePath();
        ctx.fill();

        // Clipped high-contrast liquid-mirror planar reflection pass inside this pond
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(wTL.sx, wTL.sy);
        ctx.lineTo(wTR.sx, wTR.sy);
        ctx.lineTo(wBR.sx, wBR.sy);
        ctx.lineTo(wBL.sx, wBL.sy);
        ctx.closePath();
        ctx.clip();

        renderScenePlanarReflections(0.44, 1.45);

        // Translucent Fresnel sky sheen across water surface
        const sheenGrad = ctx.createLinearGradient(wTL.sx, wTL.sy, wBL.sx, wBL.sy);
        sheenGrad.addColorStop(0, 'rgba(186, 230, 253, 0.28)');
        sheenGrad.addColorStop(0.5, 'rgba(14, 116, 144, 0.08)');
        sheenGrad.addColorStop(1, 'rgba(12, 74, 110, 0.22)');
        ctx.fillStyle = sheenGrad;
        ctx.beginPath();
        ctx.moveTo(wTL.sx, wTL.sy);
        ctx.lineTo(wTR.sx, wTR.sy);
        ctx.lineTo(wBR.sx, wBR.sy);
        ctx.lineTo(wBL.sx, wBL.sy);
        ctx.closePath();
        ctx.fill();

        // Inner animated caustic ripple lines projected onto mirror pond
        const wave = Math.sin(animTime * 3 + drift.x) * 4;
        const s1a = proj(dx0 + 12 + wave, dy0 + half * 0.65, 0);
        const s1b = proj(dx1 - 20 + wave, dy0 + half * 0.65, 0);
        const s2a = proj(dx0 + 20 - wave, dy0 + half * 1.3, 0);
        const s2b = proj(dx1 - 12 - wave, dy0 + half * 1.3, 0);
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.52)';
        ctx.lineWidth = Math.max(1.3, 2.0 * renderCam.zoom);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s1a.sx, s1a.sy);
        ctx.lineTo(s1b.sx, s1b.sy);
        ctx.moveTo(s2a.sx, s2a.sy);
        ctx.lineTo(s2b.sx, s2b.sy);
        ctx.stroke();

        ctx.restore();

        // Crisp crystalline beveled rim around pond
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(1.8, 3 * wBL.persp * renderCam.zoom);
        ctx.beginPath();
        ctx.moveTo(wTL.sx, wTL.sy);
        ctx.lineTo(wTR.sx, wTR.sy);
        ctx.lineTo(wBR.sx, wBR.sy);
        ctx.lineTo(wBL.sx, wBL.sy);
        ctx.closePath();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.58)';
        ctx.lineWidth = Math.max(0.9, 1.3 * wBL.persp * renderCam.zoom);
        ctx.beginPath();
        ctx.moveTo(dTL.sx, dTL.sy);
        ctx.lineTo(dTR.sx, dTR.sy);
        ctx.stroke();

        const lbl = proj(drift.x, dy1 - 10, 0);
        ctx.font = `900 ${Math.max(8, Math.round(10 * lbl.persp * renderCam.zoom))}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#0D4B82';
        ctx.strokeText('REFILL', lbl.sx, lbl.sy);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText('REFILL', lbl.sx, lbl.sy);

        // Keep reference to recessed front corners so no dead vars remain
        void dBR;
        void dBL;
      }

      ctx.restore();

      // Crisp island surface top border rim
      ctx.strokeStyle = '#6A9ED1';
      ctx.lineWidth = Math.max(2, 3.2 * renderCam.zoom);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(iTL.sx, iTL.sy);
      ctx.lineTo(iTR.sx, iTR.sy);
      ctx.lineTo(iBR.sx, iBR.sy);
      ctx.lineTo(iBL.sx, iBL.sy);
      ctx.closePath();
      ctx.stroke();

      // Upright billboarded decorative evergreen bush clusters anchored on perspective floor
      const drawProjectedBushes = (bx: number, by: number, count: number) => {
        const bp = proj(bx, by, 0);
        ctx.save();
        ctx.translate(bp.sx, bp.sy);
        ctx.scale(bp.persp * renderCam.zoom, bp.persp * renderCam.zoom);
        drawBushCluster(0, 0, count);
        ctx.restore();
      };
      drawProjectedBushes(42, 44, 4);
      drawProjectedBushes(ARENA_WIDTH - 120, ARENA_HEIGHT - 28, 4);
      drawProjectedBushes(48, ARENA_HEIGHT - 28, 3);

      // 3D Snow-Fort Castle landmark on the far back horizon edge
      const drawCastleBox = (x: number, y: number, w: number, h: number, zH: number) => {
        const fL = proj(x, y + h, 0);
        const fR = proj(x + w, y + h, 0);
        const tFL = proj(x, y + h, zH);
        const tFR = proj(x + w, y + h, zH);
        const tBL = proj(x, y, zH);
        const tBR = proj(x + w, y, zH);
        ctx.fillStyle = '#E09A28';
        ctx.strokeStyle = '#7A4200';
        ctx.lineWidth = Math.max(1.5, 2 * renderCam.zoom);
        ctx.beginPath();
        ctx.moveTo(fL.sx, fL.sy);
        ctx.lineTo(fR.sx, fR.sy);
        ctx.lineTo(tFR.sx, tFR.sy);
        ctx.lineTo(tFL.sx, tFL.sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFD26A';
        ctx.beginPath();
        ctx.moveTo(tBL.sx, tBL.sy);
        ctx.lineTo(tBR.sx, tBR.sy);
        ctx.lineTo(tFR.sx, tFR.sy);
        ctx.lineTo(tFL.sx, tFL.sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      };
      drawCastleBox(ARENA_WIDTH * 0.5 - 24, 2, 48, 26, 32);
      drawCastleBox(ARENA_WIDTH * 0.5 - 34, -2, 16, 32, 48);
      drawCastleBox(ARENA_WIDTH * 0.5 + 18, -2, 16, 32, 48);
      }

      // 4.5 Active ability zones projected flat onto the angled floor plane
      for (const z of activeZones) {
        drawUpgradedZone(ctx, proj, z, renderCam.zoom, animTime);
      }

      // 4.6 Ground shockwaves, trail ribbons & twin portal floor vortices
      vfx.renderGroundEffects(ctx, proj, renderCam.zoom, animTime);

      // Distance-based locked enemy ring (warm gold dashed ellipse projected on angled floor)
      const lockedEnemyUid = targetLockRef.current.lockedUid;
      if (lockedEnemyUid && lockedEnemyUid !== meUid) {
        const lockedEnemy = players.find((pl) => pl.uid === lockedEnemyUid && pl.alive);
        if (lockedEnemy) {
          ctx.save();
          drawGroundRing(
            lockedEnemy.x,
            lockedEnemy.y,
            PLAYER_R + 13 + Math.sin(animTime * 9) * 2,
            'rgba(250, 204, 21, 0.10)',
            '#fde047',
            3,
            [7, 5]
          );
          ctx.restore();
        }
      }

      // Target Lock Reticle + cyan energy tether during Target Dash
      if (activeHomingTarget) {
        const locked = players.find((pl) => pl.uid === activeHomingTarget && pl.alive);
        if (locked) {
          if (me && me.alive) {
            const pFrom = proj(me.x, me.y, 18);
            const pTo = proj(locked.x, locked.y, 18);
            ctx.save();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
            ctx.lineWidth = Math.max(2, 3.2 * renderCam.zoom);
            ctx.setLineDash([8, 6]);
            ctx.beginPath();
            ctx.moveTo(pFrom.sx, pFrom.sy);
            ctx.lineTo(pTo.sx, pTo.sy);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
          ctx.save();
          drawGroundRing(
            locked.x,
            locked.y,
            PLAYER_R + 18 + Math.sin(animTime * 18) * 3,
            'rgba(56, 189, 248, 0.12)',
            '#38bdf8',
            3.5,
            [8, 6]
          );
          ctx.restore();
        }
      }

      // Portal destination highlight hint projected onto the arena floor
      if (portalModeRef.current !== null) {
        const p0 = proj(24, 24, 2);
        const p1 = proj(ARENA_WIDTH - 24, 24, 2);
        const p2 = proj(ARENA_WIDTH - 24, ARENA_HEIGHT - 24, 2);
        const p3 = proj(24, ARENA_HEIGHT - 24, 2);
        ctx.save();
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.9)';
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
        ctx.lineTo(p3.sx, p3.sy);
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 5. True Back-to-Front Depth-Sorted Obstacles + Clones + Players + Projectiles
      type Drawable = { sortY: number; draw: () => void };
      const drawables: Drawable[] = [];

      if (!three3d) {
        SNOW_OBSTACLES.forEach((obs, idx) => {
          drawables.push({
            sortY: obs.y + obs.h,
            draw: () => drawExtrudedBlock(obs, idx, renderCam),
          });
        });

        for (const cloneRef of activeClones) {
          drawables.push({
            sortY: cloneRef.y + 8,
            draw: () => {
              const cp = proj(cloneRef.x, cloneRef.y, 0);
              const cScale = cp.persp * renderCam.zoom * 1.08;
              ctx.save();
              ctx.translate(cp.sx, cp.sy - 11 * cScale);
              ctx.scale(cScale, cScale);
              drawHeroCharacter(
                ctx,
                getSnowballCharacter(cloneRef.characterId || activeHero.id),
                0,
                animTime,
                false,
                0,
                { isClone: true }
              );
              ctx.restore();
            },
          });
        }
      }

      players.forEach((pl) => {
        if (!pl.alive) return;
        drawables.push({
          sortY: pl.y + 8,
          draw: () => drawCuteCharacter(pl, pl.uid === meUid, renderCam),
        });
      });

      // Elevated projectiles depth-sorted (kept in 2D only when WebGL fallback is inactive, or for special VFX trails)
      if (!three3d) {
        for (const b of balls) {
          drawables.push({
            sortY: b.y + 6,
            draw: () => drawSpecialProjectile(ctx, proj, b, renderCam.zoom, animTime),
          });
        }
      }

      drawables.sort((a, b) => a.sortY - b.sortY);
      for (const item of drawables) item.draw();

      // 6. Glowing Crescent Throw/Swing Arcs projected at chest height
      for (const arc of slashes) {
        const t = arc.life / arc.maxLife;
        const ap = proj(arc.x, arc.y, 16);
        const as = ap.persp * renderCam.zoom;
        ctx.save();
        ctx.translate(ap.sx, ap.sy);
        ctx.scale(as, as * 0.82);
        ctx.rotate(arc.angle);
        ctx.globalAlpha = t;
        ctx.strokeStyle = '#FFF7C2';
        ctx.lineWidth = 14 * t + 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, 34 + (1 - t) * 14, -1.1, 1.1);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 6 * t + 2;
        ctx.beginPath();
        ctx.arc(0, 0, 34 + (1 - t) * 14, -0.95, 0.95);
        ctx.stroke();
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      // 7. True Vertical 3D Sky-to-Ground Branching Lightning Bolts
      for (const bolt of activeBolts) {
        drawUpgradedLightningBolt(ctx, proj, bolt, renderCam.zoom);
      }

      if (screenFlash > 0) {
        ctx.save();
        ctx.fillStyle = `rgba(254, 249, 195, ${screenFlash * 0.36})`;
        ctx.fillRect(0, 0, viewW, viewH);
        ctx.restore();
      }

      // 8. Upgraded Upper VFX Layer (Crystal spikes, moving Wind Gusts, Portal beams, Muzzle flares, 3D particles)
      vfx.renderUpperEffects(ctx, proj, renderCam.zoom, animTime);

      // 9. Floating Heal / Status Popups (+10 HP, FREEZE!, etc.) in crisp screen space
      for (const pop of popups) {
        const a = Math.max(0, Math.min(1, pop.life / 0.9));
        const pp = proj(pop.x, pop.y, 52);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = '900 14px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#091529';
        ctx.strokeText(pop.text, pp.sx, pp.sy);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pp.sx, pp.sy);
        ctx.restore();
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      frameDt = dt;

      const input = gameInput.getInput();
      const isLocallyPaused = pausedRef.current && !isOnline;

      if (!isLocallyPaused) {
        animTime += dt;
        shake = Math.max(0, shake - dt * 20);
        vfx.update(dt, SNOW_OBSTACLES);
        trailTimer = Math.max(0, trailTimer - dt);
        healSparkleTimer = Math.max(0, healSparkleTimer - dt);
        wingFeatherTimer = Math.max(0, wingFeatherTimer - dt);
        for (let i = slashes.length - 1; i >= 0; i--) {
          slashes[i].life -= dt;
          if (slashes[i].life <= 0) slashes.splice(i, 1);
        }
        for (let i = emotesRef.current.length - 1; i >= 0; i--) {
          emotesRef.current[i].life -= dt;
          if (emotesRef.current[i].life <= 0) emotesRef.current.splice(i, 1);
        }
        for (const [k, v] of throwAnimMap) {
          const next = v - dt * 4.2;
          if (next <= 0) throwAnimMap.delete(k);
          else throwAnimMap.set(k, next);
        }
        for (const [k, v] of castAnimMap) {
          const next = v - dt * 3.1;
          if (next <= 0) castAnimMap.delete(k);
          else castAnimMap.set(k, next);
        }
        for (const [k, v] of hitFlashMap) {
          const next = v - dt * 4.8;
          if (next <= 0) hitFlashMap.delete(k);
          else hitFlashMap.set(k, next);
        }
      }

      if (isOnline && onOnlineInput && onlineUid) {
        const snap = onlineStateRef.current;
        const me = snap?.players.find((p) => p.uid === onlineUid);
        const myHeroDef = getSnowballCharacter(me?.characterId ?? activeHero.id);
        const aimAngle = computeAimAngle(me, snap?.players ?? [], input, now);

        // Reset local FX & event dedupe cache cleanly on every fresh match / rematch!
        if (snap?.matchId && snap.matchId !== lastMatchIdRef.current) {
          lastMatchIdRef.current = snap.matchId;
          seenEventIdsRef.current.clear();
          facingAngleMap.clear();
          lastPosMap.clear();
          targetLockRef.current = { lockedUid: null, lastSwitchMs: 0 };
          pointerMovedForAimRef.current = false;
          mouseScreenRef.current.active = false;
          mouseButtonDownRef.current = false;
          explicitAimActiveRef.current = false;
          popups.length = 0;
          vfx.reset();
          seenBoltIds.clear();
          prevPlayerPosMap.clear();
          prevOnlineEffectsMap.clear();
          castAnimMap.clear();
          prevHpMap.clear();
          slashes.length = 0;
          emotesRef.current = [];
          rewardedMatchRef.current = false;
          screenFlash = 0;
          shake = 0;
          setPortalModeAbilityIdx(null);
          setSkillsDrawerOpen(false);
          setPaused(false);
        }

        // Tick local popup/flash decay in online mode too
        screenFlash = Math.max(0, screenFlash - dt * 3.4);
        for (let i = popups.length - 1; i >= 0; i--) {
          popups[i].y -= 32 * dt;
          popups[i].life -= dt;
          if (popups[i].life <= 0) popups.splice(i, 1);
        }

        // Consume server-synced FX events once each & trigger signature local cosmetic VFX
        if (snap?.events) {
          for (const ev of snap.events) {
            if (seenEventIdsRef.current.has(ev.id)) continue;
            seenEventIdsRef.current.add(ev.id);
            if (seenEventIdsRef.current.size > 400) {
              const first = seenEventIdsRef.current.values().next().value;
              if (typeof first === 'number') seenEventIdsRef.current.delete(first);
            }
            if (ev.text) {
              popups.push({ x: ev.x, y: ev.y, text: ev.text, color: ev.color, life: 0.9 });
            }
            if (ev.flash) screenFlash = 1;
            if (ev.shake) shake = Math.max(shake, ev.shake);

            const txt = ev.text ?? '';
            const nearestCaster = snap.players
              ? [...snap.players].sort((a, b) => Math.hypot(a.x - ev.x, a.y - ev.y) - Math.hypot(b.x - ev.x, b.y - ev.y))[0]
              : undefined;
            const casterDist = nearestCaster ? Math.hypot(nearestCaster.x - ev.x, nearestCaster.y - ev.y) : 999;
            const casterAngle = nearestCaster ? nearestCaster.aimAngle : aimAngle;

            if (txt === 'BURST!') {
              vfx.spawnBurst('crystal-burst', ev.x, ev.y + 42, 130, '#818cf8', '#e0f2fe', 0.62);
              sfx.crystalBurst();
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (txt === 'STORM!' || txt === 'BLIZZ!') {
              vfx.spawnWindGust(
                ev.x,
                ev.y + 42,
                casterAngle,
                txt === 'BLIZZ!' ? 'blizzard' : 'snowstorm'
              );
              sfx.windGust();
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (txt === 'TRAP!') {
              sfx.trap();
              vfx.spawnPuffs(ev.x, ev.y + 42, 'ice', 6);
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (txt === 'QUAKE!') {
              vfx.spawnBurst('quake', ev.x, ev.y + 44, 145, '#34d399', '#d1fae5', 0.56);
              sfx.quake();
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (txt === 'BLADE WINGS!' || txt === 'WINGS!') {
              vfx.spawnBurst('impact-ring', ev.x, ev.y + 44, 72, '#7dd3fc', '#ffffff', 0.36);
              sfx.blade();
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (txt === 'PROTECT!' || txt === 'SHIELD!') {
              vfx.spawnBurst('shield-pop', ev.x, ev.y + 44, 48, '#67e8f9', '#e0f2fe', 0.34);
              sfx.shieldUp();
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (txt === 'HEALING!') {
              vfx.spawnBurst('heal-wave', ev.x, ev.y + 44, 58, '#4ade80', '#fef08a', 0.45);
              sfx.heal();
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (txt === 'CURSED!') {
              vfx.spawnBurst('curse-slam', ev.x, ev.y + 36, 48, '#ef4444', '#fca5a5', 0.42);
              sfx.curse();
            } else if (txt === 'BLAZE!') {
              vfx.spawnBurst('inferno', ev.x, ev.y + 46, 150, '#fb923c', '#fef08a', 0.58);
              sfx.fireStorm();
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (txt === 'BOOM!') {
              vfx.spawnBurst('inferno', ev.x, ev.y + 40, 82, '#f97316', '#fef08a', 0.48);
              sfx.fireStorm();
            } else if (txt === 'BLAST!' || txt.startsWith('BLAST! -')) {
              const isCast = ev.sfx === 'blast' && !txt.includes('-38');
              vfx.spawnBurst('blast', ev.x, ev.y + 42, txt.includes('-38') ? 105 : isCast ? 58 : 72, '#fb7185', '#fef08a', 0.5);
              if (ev.sfx === 'blast' || txt.includes('-38')) sfx.blast();
              if (isCast && nearestCaster && casterDist < 90) {
                castAnimMap.set(nearestCaster.uid, 1);
                vfx.spawnMuzzleFlash(
                  ev.x + Math.cos(casterAngle) * 24,
                  ev.y + 44 + Math.sin(casterAngle) * 24,
                  casterAngle,
                  '#fef08a',
                  1.45
                );
              }
            } else if (txt === 'FREEZE!') {
              vfx.spawnMuzzleFlash(ev.x, ev.y + 44, casterAngle, '#67e8f9', 1.25);
              sfx.freeze();
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (txt === 'FROZEN 3s!') {
              vfx.spawnBurst('shield-pop', ev.x, ev.y + 40, 44, '#22d3ee', '#e0f2fe', 0.38);
              sfx.freeze();
            } else if (txt === 'PORTAL!') {
              const isDark = nearestCaster?.characterId === 'kweku-bonsam';
              vfx.spawnPortalRift(ev.x, ev.y + 42, isDark, true);
              sfx.portal();
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (txt === 'CLONE!') {
              vfx.spawnPuffs(ev.x, ev.y + 44, 'violet', 9);
              sfx.portal();
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (txt === 'SLIDE!' || txt === 'F-DASH!' || txt === 'DASH!' || txt === 'CRUSH!' || txt === 'LOCK ON!') {
              sfx.dash();
              sfx.speedTrail();
              vfx.spawnMuzzleFlash(ev.x, ev.y + 40, casterAngle, txt === 'F-DASH!' ? '#fde047' : '#bae6fd', 1.1);
              if (nearestCaster && casterDist < 90) castAnimMap.set(nearestCaster.uid, 1);
            } else if (ev.sfx === 'throw') sfx.throwBall();
            else if (ev.sfx === 'hit') {
              sfx.hit();
              vfx.spawnImpactSparks(ev.x, ev.y + 34, '#e0f2fe', '#0284c7', 5, 160);
              spawnPuffs(ev.x, ev.y + 34, 'snow', 5);
            } else if (ev.sfx === 'ko') {
              sfx.ko();
              spawnPuffs(ev.x, ev.y + 46, 'cocoa', 11);
            } else if (ev.sfx === 'portal') {
              sfx.portal();
              spawnPuffs(ev.x, ev.y + 40, 'violet', 8);
            } else if (ev.sfx === 'lightning') {
              sfx.lightning();
            } else if (ev.sfx === 'dash') sfx.dash();
            else if (ev.sfx === 'blast') {
              sfx.blast();
              vfx.spawnBurst('blast', ev.x, ev.y + 40, 86, '#fb7185', '#fef08a', 0.46);
            } else if (ev.sfx === 'bell') sfx.bell();
            else if (ev.sfx === 'flip') sfx.flip();
            else if (ev.sfx === 'win') sfx.win();
            else if (ev.sfx === 'reload') sfx.reload();
            else if (ev.sfx === 'blade') {
              sfx.blade();
              vfx.spawnImpactSparks(ev.x, ev.y + 34, '#e0f2fe', '#0284c7', 6, 175);
            } else if (ev.sfx === 'shield_break') {
              sfx.shieldBreak();
              vfx.spawnIceShatter(ev.x, ev.y + 38);
            }

            if (ev.shieldConsumed && ev.shieldConsumed.uid === onlineUid) {
              onShieldConsumedRef.current?.(ev.shieldConsumed.remaining);
            }
          }
        }

        // Observe server-authoritative bolt spawns & player state transitions for zero-WS-cost VFX
        if (snap?.lightningBolts) {
          for (const bolt of snap.lightningBolts) {
            if (!seenBoltIds.has(bolt.id)) {
              seenBoltIds.add(bolt.id);
              if (seenBoltIds.size > 100) {
                const first = seenBoltIds.values().next().value;
                if (typeof first === 'number') seenBoltIds.delete(first);
              }
              vfx.spawnBurst('lightning-impact', bolt.x, bolt.y, 64, '#facc15', '#fefce8', 0.42);
            }
          }
        }

        if (snap?.players) {
          const emitTrail = trailTimer <= 0;
          const emitHeal = healSparkleTimer <= 0;
          const emitFeather = wingFeatherTimer <= 0;
          if (emitTrail) trailTimer = 0.06;
          if (emitHeal) healSparkleTimer = 0.14;
          if (emitFeather) wingFeatherTimer = 0.09;

          for (const pl of snap.players) {
            const prevHp = prevHpMap.get(pl.uid);
            if (typeof prevHp === 'number' && pl.hp < prevHp) {
              hitFlashMap.set(pl.uid, 1);
            }
            prevHpMap.set(pl.uid, pl.hp);

            // Detect instant teleport jump for portal departure rift
            const prevPos = prevPlayerPosMap.get(pl.uid);
            if (prevPos && pl.alive && Math.hypot(pl.x - prevPos.x, pl.y - prevPos.y) > 95) {
              vfx.spawnPortalRift(prevPos.x, prevPos.y, pl.characterId === 'kweku-bonsam', false);
            }
            prevPlayerPosMap.set(pl.uid, { x: pl.x, y: pl.y });

            const eff = {
              shield: Boolean(pl.effects?.shieldActive),
              ward: Boolean(pl.effects?.wardActive),
              frozen: Boolean(pl.effects?.frozen),
              wings: Boolean(pl.effects?.wingsActive),
            };
            const prevEff = prevOnlineEffectsMap.get(pl.uid);
            if (prevEff) {
              if ((prevEff.ward && !eff.ward) || (prevEff.frozen && !eff.frozen)) {
                vfx.spawnIceShatter(pl.x, pl.y);
              }
            }
            prevOnlineEffectsMap.set(pl.uid, eff);

            if (!pl.alive) continue;
            if (emitHeal && pl.effects?.healing) vfx.spawnHealSparkle(pl.x, pl.y);
            if (emitFeather && pl.effects?.wingsActive) vfx.spawnWingFeather(pl.x, pl.y);
            if (emitTrail && pl.effects?.dashing) {
              const tKind = pl.effects.blazing
                ? 'fire'
                : pl.characterId === 'girly-bee'
                  ? 'bee'
                  : pl.characterId === 'aketi'
                    ? 'crush'
                    : pl.characterId === 'eva' || pl.characterId === 'sandy'
                      ? 'ice'
                      : 'rush';
              vfx.spawnTrailPoint(pl.x, pl.y, tKind, tKind === 'ice' ? 13 : 10);
            }
          }
        }

        if (snap?.phase === 'finished' && !rewardedMatchRef.current) {
          rewardedMatchRef.current = true;
          const won =
            snap.winnerKind === 'player'
              ? snap.winnerUid === onlineUid
              : snap.winnerKind === 'team'
                ? Boolean(me && me.teamSide === snap.winnerTeam)
                : false;
          const earned = Math.min(250, Math.max(40, (won ? 120 : 45) + (me?.eliminations ?? 0) * 15));
          onMatchEndRef.current?.(earned);
          sfx.win();
        }

        // Local online player visual facing follows movement joystick immediately (even against obstacles)
        if (me) {
          const prevF = facingAngleMap.get(me.uid) ?? me.aimAngle;
          const targetF = resolveMovementFacing(prevF, input.moveX, input.moveY);
          facingAngleMap.set(me.uid, smoothFacingAngle(prevF, targetF, Math.min(1, dt * 14)));
        }

        if (now - lastOnlineSend > 16 && !pausedRef.current && snap?.phase !== 'finished') {
          onOnlineInput({
            moveX: input.moveX,
            moveY: input.moveY,
            aimAngle,
            throwBall: input.throwBall,
            reload: input.reload,
          });
          lastOnlineSend = now;
          if (input.throwBall && me && me.ammo > 0 && !me.reloading) {
            sfx.throwBall();
            throwAnimMap.set(me.uid, 1);
            slashes.push({ x: me.x, y: me.y, angle: aimAngle, life: 0.18, maxLife: 0.18 });
          }
        }

        if (snap) {
          // The server simulates at 20Hz. Blend player positions and aim angles smoothly
          // between compact tick packets without triggering 20Hz React re-renders.
          const renderSnapshots = onlineRenderSnapshotsRef.current;
          const previousSnapshot = renderSnapshots.previous;
          const currentSnapshot = renderSnapshots.current;
          const snapshotElapsedMs = Math.max(0, Math.min(50, performance.now() - renderSnapshots.receivedAt));
          const blend = snapshotElapsedMs / 50;
          const previousPlayersByUid = new Map(
            (previousSnapshot && previousSnapshot.matchId === snap.matchId ? previousSnapshot.players : []).map((p) => [p.uid, p] as const)
          );
          const renderPlayers =
            currentSnapshot && currentSnapshot.matchId === snap.matchId
              ? currentSnapshot.players.map((player) => {
                const previous = previousPlayersByUid.get(player.uid);
                const isLocalPlayer = player.uid === onlineUid;
                const resolvedAim = isLocalPlayer
                  ? aimAngle
                  : previous
                    ? lerpAngle(previous.aimAngle, player.aimAngle, blend)
                    : player.aimAngle;

                // Remote players are interpolated between server snapshots. The local player
                // is predicted from the latest authoritative position so their controls do not
                // feel one server tick (50ms) behind. Use the live joystick value so releasing
                // it stops the local visual immediately instead of coasting on stale velocity.
                if (isLocalPlayer) {
                  const moveLength = Math.hypot(input.moveX, input.moveY);
                  const isMoving = moveLength > 0.12 && player.alive;
                  const moveScale = moveLength > 1 ? 1 / moveLength : 1;
                  const speedMultiplier =
                    myHeroDef.speedMultiplier *
                    (player.effects?.wingsActive ? 1.48 : 1) *
                    (player.effects?.cursed ? 0.52 : 1) *
                    (player.effects?.slowed ? 0.58 : 1);
                  const velocityX = isMoving
                    ? input.moveX * moveScale * 240 * speedMultiplier
                    : 0;
                  const velocityY = isMoving
                    ? input.moveY * moveScale * 240 * speedMultiplier
                    : 0;
                  const predictionSeconds = snapshotElapsedMs / 1000;
                  return {
                    ...player,
                    x: Math.max(19, Math.min(ARENA_WIDTH - 19, player.x + velocityX * predictionSeconds)),
                    y: Math.max(19, Math.min(ARENA_HEIGHT - 19, player.y + velocityY * predictionSeconds)),
                    aimAngle: resolvedAim,
                  };
                }

                if (!previous) return { ...player, aimAngle: resolvedAim };
                return {
                  ...player,
                  x: previous.x + (player.x - previous.x) * blend,
                  y: previous.y + (player.y - previous.y) * blend,
                  aimAngle: resolvedAim,
                };
              })
            : snap.players;
          drawWorld(
            renderPlayers,
            snap.projectiles,
            onlineUid,
            snap.zones ?? [],
            snap.lightningBolts ?? [],
            snap.clones ?? [],
            me?.effects?.homingTargetUid ?? null
          );
          if (now - lastHudUpdate > 100) {
            lastHudUpdate = now;
            const myShieldCdMs = me?.shieldCooldownMs ?? 0;
            const wonOnline =
              snap.phase === 'finished'
                ? snap.winnerKind === 'player'
                  ? snap.winnerUid === onlineUid
                  : snap.winnerKind === 'team'
                    ? Boolean(me && me.teamSide === snap.winnerTeam)
                    : false
                : false;
            const onlineCoins =
              snap.phase === 'finished'
                ? Math.min(250, Math.max(40, (wonOnline ? 120 : 45) + (me?.eliminations ?? 0) * 15))
                : 0;
            const reloadDur = Math.max(1, me?.reloadDurationMs ?? SNOWBALL_RELOAD_DURATION_MS);
            const reloadRem = Math.max(0, me?.reloadRemainingMs ?? 0);
            const onlineShieldCount =
              typeof me?.shieldCount === 'number'
                ? Math.max(0, me.shieldCount)
                : effectiveShieldCountRef.current;
            setHud({
              hp: me?.hp ?? 0,
              maxHp: me?.maxHp ?? myHeroDef.maxHp,
              ammo: me?.ammo ?? 0,
              maxAmmo: me?.maxAmmo ?? myHeroDef.ammoMax,
              score: me?.score ?? 0,
              ko: me?.eliminations ?? 0,
              aliveCount: snap.players.filter((p) => p.alive).length,
              totalCount: snap.players.length,
              remainingSec: Math.ceil(snap.remainingMs / 1000),
              durationSec: Math.max(1, Math.round((snap.durationMs ?? 60_000) / 1000)),
              winner: snap.winnerLabel,
              winnerKind: snap.winnerKind ?? null,
              winnerUid: snap.winnerUid ?? null,
              winnerTeam: snap.winnerTeam ?? null,
              coinsEarned: onlineCoins,
              abilityProgress: myHeroDef.abilities.map((ab, i) => {
                if (ab.configurable) return 0;
                const cd = me?.abilityCooldownsMs?.[i] ?? 0;
                return Math.max(0, Math.min(1, 1 - cd / Math.max(1, ab.cooldownMs)));
              }),
              abilityReady: myHeroDef.abilities.map((ab, i) => {
                if (ab.configurable || !me?.alive || snap.phase !== 'active') return false;
                return (me?.abilityCooldownsMs?.[i] ?? 0) <= 0;
              }),
              shieldCooldownSec: Math.ceil(myShieldCdMs / 1000),
              shieldProgress: Math.max(
                0,
                Math.min(1, 1 - myShieldCdMs / Math.max(1, shieldDef.cooldownMs))
              ),
              shieldActive: Boolean(me?.effects?.shieldActive),
              shieldCount: onlineShieldCount,
              reloading: Boolean(me?.reloading || reloadRem > 0),
              reloadProgress: me?.reloading || reloadRem > 0 ? Math.max(0, Math.min(1, 1 - reloadRem / reloadDur)) : 0,
              scoreboard: [...snap.players]
                .sort((a, b) => b.score - a.score || b.eliminations - a.eliminations)
                .map((p) => ({
                  uid: p.uid,
                  name: p.displayName,
                  characterId: p.characterId,
                  score: p.score,
                  ko: p.eliminations,
                  team: p.teamSide,
                  alive: p.alive,
                  connected: p.connected,
                })),
            });
          }
        }
      } else {
        const me = localPlayers[0];
        if (phase === 'active' && !isLocallyPaused) {
          remainingMs = Math.max(0, remainingMs - dt * 1000);
          throwCooldown = Math.max(0, throwCooldown - dt);

          // Tick ability cooldowns / charge timers
          for (let i = 0; i < abilityCdMs.length; i++) {
            abilityCdMs[i] = Math.max(0, abilityCdMs[i] - dt * 1000);
          }
          shieldCdMs = Math.max(0, shieldCdMs - dt * 1000);
          prevShieldActiveMs = shieldActiveMs;
          shieldActiveMs = Math.max(0, shieldActiveMs - dt * 1000);
          if (prevShieldActiveMs > 0 && shieldActiveMs === 0) {
            shieldHitsLeft = 0;
            sfx.shieldBreak();
            vfx.spawnIceShatter(me.x, me.y);
          }
          wingsActiveMs = Math.max(0, wingsActiveMs - dt * 1000);
          if (wingsActiveMs > 0 && me.alive) {
            bladeTickMs -= dt * 1000;
            if (bladeTickMs <= 0) {
              bladeTickMs = BLADE_WINGS_TICK_MS;
              for (const foe of localPlayers.slice(1)) {
                if (!foe.alive || (modeId === 'team-battle' && foe.teamSide === me.teamSide)) continue;
                const d = Math.hypot(foe.x - me.x, foe.y - me.y);
                if (d <= BLADE_WINGS_RADIUS + PLAYER_R * 0.5) {
                  foe.hp = Math.max(0, foe.hp - BLADE_WINGS_DAMAGE);
                  hitFlashMap.set(foe.uid, 1);
                  const ang = Math.atan2(foe.y - me.y, foe.x - me.x);
                  const next = moveWithKnockback(
                    foe.x,
                    foe.y,
                    Math.cos(ang) * 24,
                    Math.sin(ang) * 24,
                    PLAYER_R
                  );
                  foe.x = next.x;
                  foe.y = next.y;
                  vfx.spawnImpactSparks(foe.x, foe.y, '#e0f2fe', '#0284c7', 7, 195);
                  spawnPuffs(foe.x, foe.y, 'ice', 4);
                  popups.push({ x: foe.x, y: foe.y - 36, text: `BLADE -${BLADE_WINGS_DAMAGE}`, color: '#7dd3fc', life: 0.7 });
                  sfx.blade();
                  me.score += 6;
                  if (foe.hp <= 0) {
                    foe.alive = false;
                    foe.respawnTimer = 2.4;
                    me.score += 40;
                    me.eliminations += 1;
                    sfx.ko();
                  }
                }
              }
            }
          } else {
            bladeTickMs = 0;
          }
          dashActiveMs = Math.max(0, dashActiveMs - dt * 1000);
          crushActiveMs = Math.max(0, crushActiveMs - dt * 1000);
          slideActiveMs = Math.max(0, slideActiveMs - dt * 1000);
          fireDashMs = Math.max(0, fireDashMs - dt * 1000);
          homingDashMs = Math.max(0, homingDashMs - dt * 1000);
          if (homingDashMs <= 0) homingTargetUid = null;
          damageWardMs = Math.max(0, damageWardMs - dt * 1000);
          blazingAuraMs = Math.max(0, blazingAuraMs - dt * 1000);
          screenFlash = Math.max(0, screenFlash - dt * 3.4);
          for (let i = lightningBolts.length - 1; i >= 0; i--) {
            lightningBolts[i].life -= dt;
            if (lightningBolts[i].life <= 0) lightningBolts.splice(i, 1);
          }

          // Tick Healing Snow regen
          if (healingSnowMs > 0) {
            healingSnowMs = Math.max(0, healingSnowMs - dt * 1000);
            healingTickAccum += dt;
            if (healingTickAccum >= 0.5 && me.alive && me.hp < me.maxHp) {
              healingTickAccum = 0;
              me.hp = Math.min(me.maxHp, me.hp + 8);
              popups.push({ x: me.x, y: me.y - 36, text: '+8', color: '#4ade80', life: 0.75 });
            }
          }

          // Tick floating popups
          for (let i = popups.length - 1; i >= 0; i--) {
            popups[i].y -= 32 * dt;
            popups[i].life -= dt;
            if (popups[i].life <= 0) popups.splice(i, 1);
          }

          // Tick Sandy's decoy clone
          if (decoyClone) {
            decoyClone.life -= dt;
            if (decoyClone.life <= 0) decoyClone = null;
          }

          // Tick active barrage shots (Eddie Ice Barrage / Eva Double Strike)
          if (barrageQueue.length > 0 && me.alive) {
            const next = barrageQueue[0];
            next.timer -= dt;
            if (next.timer <= 0) {
              barrageQueue.shift();
              sfx.throwBall();
              throwAnimMap.set(me.uid, 0.85);
              vfx.spawnMuzzleFlash(
                me.x + Math.cos(next.angle) * (PLAYER_R + 12),
                me.y + Math.sin(next.angle) * (PLAYER_R + 12),
                next.angle,
                '#e0f2fe',
                1.05
              );
              localBalls.push({
                id: nextBallId++,
                ownerUid: me.uid,
                teamSide: me.teamSide,
                x: me.x + Math.cos(next.angle) * (PLAYER_R + 8),
                y: me.y + Math.sin(next.angle) * (PLAYER_R + 8),
                vx: Math.cos(next.angle) * BALL_SPEED * next.speedMul,
                vy: Math.sin(next.angle) * BALL_SPEED * next.speedMul,
                radius: 8,
                ttl: 1.5,
                kind: 'normal',
              });
            }
          }

          // Handle consumable Frost Shield activation
          if (pendingShieldRef.current) {
            pendingShieldRef.current = false;
            if (localShieldCount > 0 && shieldCdMs <= 0 && me.alive) {
              localShieldCount -= 1;
              shieldActiveMs = shieldDef.durationMs;
              shieldHitsLeft = 4;
              shieldCdMs = shieldDef.cooldownMs;
              castAnimMap.set(me.uid, 1);
              vfx.spawnBurst('shield-pop', me.x, me.y, 48, '#7dd3fc', '#ffffff', 0.36);
              onShieldConsumedRef.current?.(localShieldCount);
              popups.push({ x: me.x, y: me.y - 44, text: `SHIELD x${localShieldCount}`, color: '#7dd3fc', life: 0.9 });
              sfx.shieldUp();
            } else if (localShieldCount <= 0) {
              sfx.back();
            }
          }

          const isHostileFoe = (foe: SnowballPlayerState) =>
            foe.alive && !(modeId === 'team-battle' && foe.teamSide === me.teamSide);
          const applyKoIfDead = (
            foe: SnowballPlayerState,
            killer: SnowballPlayerState | undefined = me
          ) => {
            if (foe.alive && foe.hp <= 0) {
              foe.alive = false;
              foe.respawnTimer = 2.4;
              spawnPuffs(foe.x, foe.y, 'cocoa', 12);
              if (killer) {
                killer.score += 40;
                killer.eliminations += 1;
                if (killer.uid === 'you') sfx.ko();
              }
            }
          };

          const fireAbility = (idx: number, portalTarget?: { x: number; y: number }) => {
            const ab = activeHero.abilities[idx];
            if (!ab || ab.configurable || abilityCdMs[idx] > 0 || !me.alive) return;
            abilityCdMs[idx] = ab.cooldownMs;
            const aim = me.aimAngle;
            castAnimMap.set(me.uid, 1);

            switch (ab.id) {
              case 'frost-wings':
                wingsActiveMs = ab.durationMs ?? 3200;
                sfx.blade();
                vfx.spawnBurst('impact-ring', me.x, me.y, BLADE_WINGS_RADIUS, '#7dd3fc', '#e0f2fe', 0.36);
                popups.push({ x: me.x, y: me.y - 44, text: 'WINGS!', color: '#7dd3fc', life: 0.8 });
                break;
              case 'crystal-burst':
              case 'blizzard':
              case 'snowstorm':
              case 'snow-trap':
                zones.push({
                  x: me.x,
                  y: me.y,
                  r: ab.id === 'blizzard' ? 112 : ab.id === 'snow-trap' ? 54 : 92,
                  kind: ab.id === 'snow-trap' ? 'trap' : ab.id === 'blizzard' ? 'blizzard' : 'snowstorm',
                  ownerUid: me.uid,
                  life: (ab.durationMs ?? 3600) / 1000,
                  maxLife: (ab.durationMs ?? 3600) / 1000,
                });
                if (ab.id === 'crystal-burst') {
                  sfx.crystalBurst();
                  shake = Math.max(shake, 11);
                  screenFlash = 0.7;
                  vfx.spawnBurst('crystal-burst', me.x, me.y, 130, '#818cf8', '#e0f2fe', 0.62);
                  for (const foe of localPlayers.slice(1)) {
                    if (isHostileFoe(foe) && Math.hypot(foe.x - me.x, foe.y - me.y) <= 130) {
                      slowedUntil.set(foe.uid, animTime + 3.2);
                      foe.hp = Math.max(0, foe.hp - 18);
                      hitFlashMap.set(foe.uid, 1);
                      popups.push({ x: foe.x, y: foe.y - 34, text: 'SLOW!', color: '#a5b4fc', life: 0.8 });
                      applyKoIfDead(foe, me);
                    }
                  }
                } else if (ab.id === 'snowstorm' || ab.id === 'blizzard') {
                  sfx.windGust();
                  shake = Math.max(shake, ab.id === 'blizzard' ? 6 : 4.5);
                  vfx.spawnWindGust(me.x, me.y, aim, ab.id === 'blizzard' ? 'blizzard' : 'snowstorm');
                } else {
                  sfx.trap();
                  vfx.spawnPuffs(me.x, me.y, 'ice', 7);
                }
                break;
              case 'ice-crown':
              case 'frost-shield':
              case 'ice-shield':
                damageWardMs = ab.durationMs ?? 3800;
                localBarrierStyle =
                  ab.id === 'ice-crown' ? 'crown' : ab.id === 'ice-shield' ? 'shield' : 'ward';
                sfx.shieldUp();
                vfx.spawnBurst(
                  'shield-pop',
                  me.x,
                  me.y,
                  48,
                  ab.id === 'ice-crown' ? '#fde047' : '#67e8f9',
                  '#ffffff',
                  0.36
                );
                popups.push({ x: me.x, y: me.y - 44, text: 'PROTECT!', color: '#67e8f9', life: 0.8 });
                break;
              case 'bee-dash':
                sfx.dash();
                sfx.speedTrail();
                dashActiveMs = ab.durationMs ?? 360;
                dashDir =
                  Math.hypot(input.moveX, input.moveY) > 0.15
                    ? { x: input.moveX, y: input.moveY }
                    : { x: Math.cos(aim), y: Math.sin(aim) };
                vfx.spawnMuzzleFlash(me.x, me.y, Math.atan2(dashDir.y, dashDir.x), '#fde047', 1.25);
                break;
              case 'triple-snowball':
                vfx.spawnMuzzleFlash(
                  me.x + Math.cos(aim) * (PLAYER_R + 10),
                  me.y + Math.sin(aim) * (PLAYER_R + 10),
                  aim,
                  '#ffffff',
                  1.25
                );
                [-0.26, 0, 0.26].forEach((offset) => {
                  const a = aim + offset;
                  localBalls.push({
                    id: nextBallId++,
                    ownerUid: me.uid,
                    teamSide: me.teamSide,
                    x: me.x + Math.cos(a) * (PLAYER_R + 8),
                    y: me.y + Math.sin(a) * (PLAYER_R + 8),
                    vx: Math.cos(a) * BALL_SPEED,
                    vy: Math.sin(a) * BALL_SPEED,
                    radius: 8,
                    ttl: 1.5,
                    kind: 'normal',
                  });
                });
                sfx.throwBall();
                break;
              case 'snowquake':
                zones.push({ x: me.x, y: me.y, r: 145, kind: 'quake', ownerUid: me.uid, life: 0.55, maxLife: 0.55 });
                vfx.spawnBurst('quake', me.x, me.y, 145, '#34d399', '#d1fae5', 0.56);
                sfx.quake();
                shake = 12;
                for (const foe of localPlayers.slice(1)) {
                  const d = Math.hypot(foe.x - me.x, foe.y - me.y);
                  if (isHostileFoe(foe) && d <= 155) {
                    const ang = Math.atan2(foe.y - me.y, foe.x - me.x);
                    const next = moveWithKnockback(
                      foe.x,
                      foe.y,
                      Math.cos(ang) * 75,
                      Math.sin(ang) * 75,
                      PLAYER_R
                    );
                    foe.x = next.x;
                    foe.y = next.y;
                    foe.hp = Math.max(0, foe.hp - 20);
                    hitFlashMap.set(foe.uid, 1);
                    applyKoIfDead(foe, me);
                  }
                }
                break;
              case 'ice-barrage':
                sfx.windGust();
                for (let k = 0; k < 4; k++) {
                  barrageQueue.push({ timer: k * 0.12, angle: aim + (k - 1.5) * 0.05, speedMul: 1.08 });
                }
                break;
              case 'double-strike':
                sfx.throwBall();
                barrageQueue.push({ timer: 0, angle: aim, speedMul: 1.15 });
                barrageQueue.push({ timer: 0.14, angle: aim, speedMul: 1.15 });
                break;
              case 'frost-freeze':
                sfx.freeze();
                vfx.spawnMuzzleFlash(
                  me.x + Math.cos(aim) * (PLAYER_R + 12),
                  me.y + Math.sin(aim) * (PLAYER_R + 12),
                  aim,
                  '#67e8f9',
                  1.3
                );
                localBalls.push({
                  id: nextBallId++,
                  ownerUid: me.uid,
                  teamSide: me.teamSide,
                  x: me.x + Math.cos(aim) * (PLAYER_R + 10),
                  y: me.y + Math.sin(aim) * (PLAYER_R + 10),
                  vx: Math.cos(aim) * BALL_SPEED * 1.18,
                  vy: Math.sin(aim) * BALL_SPEED * 1.18,
                  radius: 12,
                  ttl: 1.7,
                  kind: 'freeze',
                });
                popups.push({ x: me.x, y: me.y - 44, text: 'FREEZE!', color: '#22d3ee', life: 0.85 });
                break;
              case 'speed-crush':
                sfx.dash();
                sfx.speedTrail();
                crushActiveMs = ab.durationMs ?? 1100;
                crushDir =
                  Math.hypot(input.moveX, input.moveY) > 0.15
                    ? { x: input.moveX, y: input.moveY }
                    : { x: Math.cos(aim), y: Math.sin(aim) };
                vfx.spawnMuzzleFlash(me.x, me.y, Math.atan2(crushDir.y, crushDir.x), '#fb923c', 1.3);
                break;
              case 'portal-blast':
              case 'dark-portal': {
                const rawTx = Math.max(36, Math.min(ARENA_WIDTH - 36, portalTarget?.x ?? me.x + Math.cos(aim) * 160));
                const rawTy = Math.max(36, Math.min(ARENA_HEIGHT - 36, portalTarget?.y ?? me.y + Math.sin(aim) * 160));
                const safePortal = resolveSafePosition(rawTx, rawTy, PLAYER_R);
                const tx = safePortal.x;
                const ty = safePortal.y;
                const isDark = ab.id === 'dark-portal';
                sfx.portal();
                shake = Math.max(shake, 8);
                vfx.spawnPortalRift(me.x, me.y, isDark, false);
                me.x = tx;
                me.y = ty;
                vfx.spawnPortalRift(tx, ty, isDark, true);
                vfx.spawnBurst(isDark ? 'curse-slam' : 'blast', tx, ty, 110, isDark ? '#9333ea' : '#c084fc', '#f5d0fe', 0.48);
                zones.push({
                  x: tx,
                  y: ty,
                  r: 110,
                  kind: ab.id === 'portal-blast' ? 'quake' : 'snowstorm',
                  ownerUid: me.uid,
                  life: 0.7,
                  maxLife: 0.7,
                });
                for (const foe of localPlayers.slice(1)) {
                  if (isHostileFoe(foe) && Math.hypot(foe.x - tx, foe.y - ty) <= 115) {
                    const ang = Math.atan2(foe.y - ty, foe.x - tx);
                    const next = moveWithKnockback(
                      foe.x,
                      foe.y,
                      Math.cos(ang) * 58,
                      Math.sin(ang) * 58,
                      PLAYER_R
                    );
                    foe.x = next.x;
                    foe.y = next.y;
                    foe.hp = Math.max(0, foe.hp - (ab.id === 'portal-blast' ? 28 : 16));
                    hitFlashMap.set(foe.uid, 1);
                    popups.push({ x: foe.x, y: foe.y - 36, text: 'BLAST!', color: '#c084fc', life: 0.85 });
                    applyKoIfDead(foe, me);
                  }
                }
                break;
              }
              case 'snow-clone':
                sfx.portal();
                decoyClone = { x: me.x, y: me.y, life: (ab.durationMs ?? 5500) / 1000 };
                vfx.spawnPuffs(me.x, me.y, 'violet', 10);
                popups.push({ x: me.x, y: me.y - 44, text: 'CLONE!', color: '#c084fc', life: 0.8 });
                break;
              case 'ice-slide':
                sfx.dash();
                sfx.speedTrail();
                slideActiveMs = ab.durationMs ?? 900;
                slideDir =
                  Math.hypot(input.moveX, input.moveY) > 0.15
                    ? { x: input.moveX, y: input.moveY }
                    : { x: Math.cos(aim), y: Math.sin(aim) };
                vfx.spawnPuffs(me.x, me.y, 'ice', 6);
                break;
              case 'healing-snow':
                sfx.heal();
                healingSnowMs = ab.durationMs ?? 4000;
                healingTickAccum = 0;
                vfx.spawnBurst('heal-wave', me.x, me.y, 62, '#4ade80', '#fef08a', 0.48);
                popups.push({ x: me.x, y: me.y - 44, text: 'HEALING!', color: '#4ade80', life: 0.9 });
                break;
              case 'devils-curse': {
                sfx.curse();
                const target = [...localPlayers.slice(1)]
                  .filter(isHostileFoe)
                  .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
                if (target) {
                  cursedUntil.set(target.uid, animTime + 4.2);
                  vfx.spawnBurst('curse-slam', target.x, target.y, 52, '#ef4444', '#fca5a5', 0.45);
                  popups.push({ x: target.x, y: target.y - 36, text: 'CURSED!', color: '#ef4444', life: 0.95 });
                }
                break;
              }
              case 'blazing-storm':
                sfx.fireStorm();
                blazingAuraMs = ab.durationMs ?? 2800;
                shake = 12;
                vfx.spawnBurst('inferno', me.x, me.y, 150, '#fb923c', '#fef08a', 0.6);
                zones.push({ x: me.x, y: me.y, r: 150, kind: 'blazing-storm', ownerUid: me.uid, life: 2.8, maxLife: 2.8 });
                for (const foe of localPlayers.slice(1)) {
                  if (isHostileFoe(foe) && Math.hypot(foe.x - me.x, foe.y - me.y) <= 155) {
                    const ang = Math.atan2(foe.y - me.y, foe.x - me.x);
                    const next = moveWithKnockback(
                      foe.x,
                      foe.y,
                      Math.cos(ang) * 72,
                      Math.sin(ang) * 72,
                      PLAYER_R
                    );
                    foe.x = next.x;
                    foe.y = next.y;
                    foe.hp = Math.max(0, foe.hp - 34);
                    hitFlashMap.set(foe.uid, 1);
                    popups.push({ x: foe.x, y: foe.y - 36, text: 'BLAZE!', color: '#fb923c', life: 0.9 });
                    applyKoIfDead(foe, me);
                  }
                }
                break;
              case 'fire-dash':
                sfx.fireStorm();
                sfx.dash();
                fireDashMs = ab.durationMs ?? 650;
                fireDashDir =
                  Math.hypot(input.moveX, input.moveY) > 0.15
                    ? { x: input.moveX, y: input.moveY }
                    : { x: Math.cos(aim), y: Math.sin(aim) };
                vfx.spawnMuzzleFlash(me.x, me.y, Math.atan2(fireDashDir.y, fireDashDir.x), '#fde047', 1.35);
                break;
              case 'inferno-snowball':
                sfx.fireStorm();
                vfx.spawnMuzzleFlash(
                  me.x + Math.cos(aim) * (PLAYER_R + 12),
                  me.y + Math.sin(aim) * (PLAYER_R + 12),
                  aim,
                  '#fb923c',
                  1.35
                );
                localBalls.push({
                  id: nextBallId++,
                  ownerUid: me.uid,
                  teamSide: me.teamSide,
                  x: me.x + Math.cos(aim) * (PLAYER_R + 10),
                  y: me.y + Math.sin(aim) * (PLAYER_R + 10),
                  vx: Math.cos(aim) * BALL_SPEED * 1.15,
                  vy: Math.sin(aim) * BALL_SPEED * 1.15,
                  radius: 11.5,
                  ttl: 1.6,
                  kind: 'inferno',
                });
                break;
              case 'lightning-strike': {
                const target = [...localPlayers.slice(1)]
                  .filter(isHostileFoe)
                  .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
                const tx = target ? target.x : me.x + Math.cos(aim) * 180;
                const ty = target ? target.y : me.y + Math.sin(aim) * 180;
                const segs: { x: number; y: number }[] = [];
                const topY = Math.max(-80, ty - 340);
                const steps = 8;
                for (let s = 0; s <= steps; s++) {
                  const frac = s / steps;
                  const jitter = s === 0 || s === steps ? 0 : (Math.random() - 0.5) * 44;
                  segs.push({ x: tx + jitter, y: topY + (ty - topY) * frac });
                }
                lightningBolts.push({ x: tx, y: ty, segments: segs, life: 0.42, maxLife: 0.42 });
                vfx.spawnBurst('lightning-impact', tx, ty, 66, '#facc15', '#fefce8', 0.45);
                screenFlash = 1;
                shake = 14;
                sfx.lightning();
                if (target) {
                  target.hp = Math.max(0, target.hp - 36);
                  hitFlashMap.set(target.uid, 1);
                  stunnedUntil.set(target.uid, animTime + 1.4);
                  popups.push({ x: target.x, y: target.y - 42, text: 'ZAP! -36', color: '#facc15', life: 1.05 });
                  me.score += 18;
                  if (target.hp <= 0) {
                    target.alive = false;
                    target.respawnTimer = 2.4;
                    me.score += 40;
                    me.eliminations += 1;
                    sfx.ko();
                  }
                }
                break;
              }
              case 'target-dash': {
                const target = [...localPlayers.slice(1)]
                  .filter(isHostileFoe)
                  .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
                sfx.dash();
                sfx.speedTrail();
                if (target) {
                  homingTargetUid = target.uid;
                  homingDashMs = ab.durationMs ?? 750;
                  popups.push({ x: me.x, y: me.y - 44, text: 'LOCK ON!', color: '#38bdf8', life: 0.75 });
                } else {
                  dashActiveMs = 360;
                  dashDir = { x: Math.cos(aim), y: Math.sin(aim) };
                }
                break;
              }
              case 'shooting-blast': {
                // Strictly follow the player's actual manual aim angle (no auto-aim)
                const blastAngle = aim;
                sfx.blast();
                shake = 8;
                throwAnimMap.set(me.uid, 1);
                vfx.spawnMuzzleFlash(
                  me.x + Math.cos(blastAngle) * (PLAYER_R + 14),
                  me.y + Math.sin(blastAngle) * (PLAYER_R + 14),
                  blastAngle,
                  '#fef08a',
                  1.5
                );
                vfx.spawnPuffs(
                  me.x + Math.cos(blastAngle) * (PLAYER_R + 8),
                  me.y + Math.sin(blastAngle) * (PLAYER_R + 8),
                  'fire',
                  5
                );
                localBalls.push({
                  id: nextBallId++,
                  ownerUid: me.uid,
                  teamSide: me.teamSide,
                  x: me.x + Math.cos(blastAngle) * (PLAYER_R + 12),
                  y: me.y + Math.sin(blastAngle) * (PLAYER_R + 12),
                  vx: Math.cos(blastAngle) * BALL_SPEED * 1.48,
                  vy: Math.sin(blastAngle) * BALL_SPEED * 1.48,
                  radius: 14,
                  ttl: 1.5,
                  kind: 'blast',
                });
                popups.push({ x: me.x, y: me.y - 44, text: 'BLAST!', color: '#fb7185', life: 0.7 });
                break;
              }
            }
          };

          while (pendingAbilityQueueRef.current.length > 0) {
            const idx = pendingAbilityQueueRef.current.shift()!;
            fireAbility(idx);
          }
          if (pendingPortalTargetRef.current) {
            const pt = pendingPortalTargetRef.current;
            pendingPortalTargetRef.current = null;
            fireAbility(pt.idx, { x: pt.x, y: pt.y });
          }

          // Update active zones
          for (let i = zones.length - 1; i >= 0; i--) {
            const z = zones[i];
            z.life -= dt;
            if (z.kind === 'blazing-storm' && me.alive) {
              z.x = me.x;
              z.y = me.y;
            }
            const zoneOwner = localPlayers.find((pl) => pl.uid === z.ownerUid);
            for (const foe of localPlayers.slice(1)) {
              if (!foe.alive || foe.uid === z.ownerUid) continue;
              if (modeId === 'team-battle' && zoneOwner && foe.teamSide === zoneOwner.teamSide) continue;
              if (Math.hypot(foe.x - z.x, foe.y - z.y) <= z.r) {
                if (z.kind === 'blizzard' || z.kind === 'snowstorm' || z.kind === 'trap') {
                  slowedUntil.set(foe.uid, animTime + 0.5);
                } else if (z.kind === 'blazing-storm') {
                  foe.hp = Math.max(0, foe.hp - 12 * dt);
                  applyKoIfDead(foe, zoneOwner);
                }
              }
            }
            if (z.life <= 0) zones.splice(i, 1);
          }

          // Throttled offline trails, heal sparkles, wing feathers, and thaw ice-shatter
          const emitOfflineTrail = trailTimer <= 0;
          const emitOfflineHeal = healSparkleTimer <= 0;
          const emitOfflineFeather = wingFeatherTimer <= 0;
          if (emitOfflineTrail) trailTimer = 0.055;
          if (emitOfflineHeal) healSparkleTimer = 0.14;
          if (emitOfflineFeather) wingFeatherTimer = 0.09;
          if (me.alive) {
            if (emitOfflineHeal && healingSnowMs > 0) vfx.spawnHealSparkle(me.x, me.y);
            if (emitOfflineFeather && wingsActiveMs > 0) vfx.spawnWingFeather(me.x, me.y);
          }
          for (const pl of localPlayers) {
            const isNowFrozen = pl.alive && (frozenUntil.get(pl.uid) ?? 0) > animTime;
            if (prevFrozenSet.has(pl.uid) && !isNowFrozen) {
              vfx.spawnIceShatter(pl.x, pl.y);
              prevFrozenSet.delete(pl.uid);
            } else if (isNowFrozen) {
              prevFrozenSet.add(pl.uid);
            }
          }

          me.aimAngle = computeAimAngle(me, localPlayers, input, now);
          if (me.alive) {
            let moveX = input.moveX;
            let moveY = input.moveY;
            let speedMul = activeHero.speedMultiplier * (wingsActiveMs > 0 ? 1.48 : 1);
            if (dashActiveMs > 0) {
              moveX = dashDir.x;
              moveY = dashDir.y;
              speedMul = 2.75;
              if (emitOfflineTrail) vfx.spawnTrailPoint(me.x, me.y, 'bee', 10);
            } else if (crushActiveMs > 0) {
              moveX = crushDir.x;
              moveY = crushDir.y;
              speedMul = 2.45;
              if (emitOfflineTrail) vfx.spawnTrailPoint(me.x, me.y, 'crush', 12);
            } else if (slideActiveMs > 0) {
              moveX = slideDir.x;
              moveY = slideDir.y;
              speedMul = 2.15;
              if (emitOfflineTrail) vfx.spawnTrailPoint(me.x, me.y, 'ice', 13);
            } else if (fireDashMs > 0) {
              moveX = fireDashDir.x;
              moveY = fireDashDir.y;
              speedMul = 2.8;
              if (emitOfflineTrail) vfx.spawnTrailPoint(me.x, me.y, 'fire', 12);
            } else if (homingDashMs > 0 && homingTargetUid) {
              const target = localPlayers.find((pl) => pl.uid === homingTargetUid && pl.alive);
              if (target) {
                const ang = Math.atan2(target.y - me.y, target.x - me.x);
                moveX = Math.cos(ang);
                moveY = Math.sin(ang);
                me.aimAngle = ang;
                speedMul = 3.15;
                if (emitOfflineTrail) vfx.spawnTrailPoint(me.x, me.y, 'rush', 11);
              } else {
                homingDashMs = 0;
                homingTargetUid = null;
              }
            }

            me.vx = moveX * SPEED * speedMul;
            me.vy = moveY * SPEED * speedMul;
            const prevF = facingAngleMap.get(me.uid) ?? me.aimAngle;
            const targetF = resolveMovementFacing(prevF, moveX, moveY);
            facingAngleMap.set(me.uid, smoothFacingAngle(prevF, targetF, Math.min(1, dt * 14)));

            const nx = Math.max(PLAYER_R, Math.min(ARENA_WIDTH - PLAYER_R, me.x + moveX * SPEED * speedMul * dt));
            const ny = Math.max(PLAYER_R, Math.min(ARENA_HEIGHT - PLAYER_R, me.y + moveY * SPEED * speedMul * dt));
            if (!SNOW_OBSTACLES.some((o) => circleRectHit(nx, me.y, PLAYER_R, o))) me.x = nx;
            if (!SNOW_OBSTACLES.some((o) => circleRectHit(me.x, ny, PLAYER_R, o))) me.y = ny;

            // Speed Crush & Target Dash knockback collision
            if (crushActiveMs > 0 || homingDashMs > 0) {
              for (const foe of localPlayers.slice(1)) {
                if (isHostileFoe(foe) && Math.hypot(foe.x - me.x, foe.y - me.y) <= PLAYER_R * 2.2) {
                  const ang = Math.atan2(foe.y - me.y, foe.x - me.x);
                  const next = moveWithKnockback(
                    foe.x,
                    foe.y,
                    Math.cos(ang) * 74,
                    Math.sin(ang) * 74,
                    PLAYER_R
                  );
                  foe.x = next.x;
                  foe.y = next.y;
                  const impactDmg = homingDashMs > 0 ? 28 : 22;
                  foe.hp = Math.max(0, foe.hp - impactDmg);
                  const wasHoming = homingDashMs > 0;
                  crushActiveMs = 0;
                  homingDashMs = 0;
                  homingTargetUid = null;
                  shake = 10;
                  sfx.hit();
                  me.score += 14;
                  popups.push({
                    x: foe.x,
                    y: foe.y - 36,
                    text: wasHoming ? 'STRIKE! -28' : 'CRUSH!',
                    color: wasHoming ? '#38bdf8' : '#f97316',
                    life: 0.85,
                  });
                  if (foe.hp <= 0) {
                    foe.alive = false;
                    foe.respawnTimer = 2.4;
                    me.score += 40;
                    me.eliminations += 1;
                    sfx.ko();
                  }
                  break;
                }
              }
            }

            // Timed auto-reload (manual or automatic when ammo reaches 0)
            if (localReloadMs > 0) {
              localReloadMs = Math.max(0, localReloadMs - dt * 1000);
              me.reloading = localReloadMs > 0;
              if (localReloadMs === 0) {
                me.ammo = me.maxAmmo;
                spawnPuffs(me.x, me.y, 'snow', 5);
                sfx.reload();
              }
            } else if (input.reload && me.ammo < me.maxAmmo) {
              localReloadMs = SNOWBALL_RELOAD_DURATION_MS;
              me.reloading = true;
              sfx.reload();
            }

            // Ice pond refill immediately restores ammo and cancels any active reload
            for (const d of SNOW_DRIFTS) {
              if (Math.hypot(me.x - d.x, me.y - d.y) <= d.r + PLAYER_R) {
                me.ammo = me.maxAmmo;
                localReloadMs = 0;
                me.reloading = false;
              }
            }

            if (input.throwBall && throwCooldown <= 0 && me.ammo > 0 && localReloadMs <= 0) {
              throwCooldown = 0.12;
              me.ammo -= 1;
              sfx.throwBall();
              throwAnimMap.set(me.uid, 1);
              slashes.push({ x: me.x, y: me.y, angle: me.aimAngle, life: 0.2, maxLife: 0.2 });
              localBalls.push({
                id: nextBallId++,
                ownerUid: me.uid,
                teamSide: me.teamSide,
                x: me.x + Math.cos(me.aimAngle) * (PLAYER_R + 8),
                y: me.y + Math.sin(me.aimAngle) * (PLAYER_R + 8),
                vx: Math.cos(me.aimAngle) * BALL_SPEED,
                vy: Math.sin(me.aimAngle) * BALL_SPEED,
                radius: 7.5,
                ttl: 1.5,
                kind: 'normal',
              });
              // Auto-start timed reload when magazine empties
              if (me.ammo === 0) {
                localReloadMs = SNOWBALL_RELOAD_DURATION_MS;
                me.reloading = true;
              }
            }
          }

          // Offline Bots AI: A* obstacle pathfinding, line-of-sight corner smoothing, rolling net-progress stuck recovery & archetypes
          for (const bot of localPlayers.slice(1)) {
            if (!bot.alive) {
              if (modeId !== 'last-standing') {
                bot.respawnTimer -= dt;
                if (bot.respawnTimer <= 0) {
                  bot.hp = 100;
                  bot.ammo = bot.maxAmmo;
                  bot.reloading = false;
                  bot.alive = true;
                  const rx = bot.teamSide === 'a' ? 110 : ARENA_WIDTH - 110;
                  const ry = 120 + Math.random() * 320;
                  const safeRespawn = resolveSafePosition(rx, ry, PLAYER_R);
                  bot.x = safeRespawn.x;
                  bot.y = safeRespawn.y;
                  bot.vx = 0;
                  bot.vy = 0;
                  spawnPuffs(bot.x, bot.y, 'snow', 7);
                  const mem = botMemoryMap.get(bot.uid);
                  if (mem) {
                    mem.anchorX = bot.x;
                    mem.anchorY = bot.y;
                    mem.anchorTimer = 0;
                    mem.unstuckTimer = 0;
                    mem.escapeAttempt = 0;
                    mem.lastFailedAngle = null;
                    mem.path = [];
                    mem.pathTimer = 0;
                    mem.reloadMs = 0;
                  }
                }
              }
              continue;
            }
            const isFrozen = (frozenUntil.get(bot.uid) ?? 0) > animTime;
            const isStunned = (stunnedUntil.get(bot.uid) ?? 0) > animTime;
            if (isFrozen || isStunned) {
              bot.vx = 0;
              bot.vy = 0;
              const frozenMem = botMemoryMap.get(bot.uid);
              if (frozenMem) {
                frozenMem.anchorX = bot.x;
                frozenMem.anchorY = bot.y;
                frozenMem.anchorTimer = 0;
              }
              continue;
            }

            // Recover gracefully if an external force ever overlapped the bot with a crate or wall
            const safeBotPos = resolveSafePosition(bot.x, bot.y, PLAYER_R);
            bot.x = safeBotPos.x;
            bot.y = safeBotPos.y;

            let mem = botMemoryMap.get(bot.uid);
            if (!mem) {
              const archetype: BotAiMemory['archetype'] =
                bot.uid === 'bot-1' ? 'skirmisher' : bot.uid === 'bot-2' ? 'rusher' : 'flanker';
              mem = {
                anchorX: bot.x,
                anchorY: bot.y,
                anchorTimer: 0,
                unstuckTimer: 0,
                unstuckAngle: Math.PI / 2,
                escapeAttempt: 0,
                lastFailedAngle: null,
                path: [],
                pathTimer: 0,
                pathGoalX: bot.x,
                pathGoalY: bot.y,
                strafeDir: bot.uid.length % 2 === 0 ? 1 : -1,
                strafeTimer: 1.4 + Math.random(),
                archetype,
                reloadMs: 0,
              };
              botMemoryMap.set(bot.uid, mem);
            }

            // Bot timed auto-reload (cancels on ice pond contact)
            if (mem.reloadMs > 0) {
              mem.reloadMs = Math.max(0, mem.reloadMs - dt * 1000);
              bot.reloading = mem.reloadMs > 0;
              if (mem.reloadMs === 0) bot.ammo = bot.maxAmmo;
            }
            for (const d of SNOW_DRIFTS) {
              if (Math.hypot(bot.x - d.x, bot.y - d.y) <= d.r + PLAYER_R) {
                bot.ammo = bot.maxAmmo;
                mem.reloadMs = 0;
                bot.reloading = false;
              }
            }

            const enemies = localPlayers.filter(
              (other) =>
                other.alive &&
                other.uid !== bot.uid &&
                !(modeId === 'team-battle' && other.teamSide === bot.teamSide)
            );
            let target = [...enemies].sort(
              (a, b) => Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y)
            )[0];
            if (decoyClone && Math.hypot(decoyClone.x - bot.x, decoyClone.y - bot.y) < 340) {
              target = { ...bot, uid: 'clone', x: decoyClone.x, y: decoyClone.y };
            }
            if (!target) {
              bot.vx = 0;
              bot.vy = 0;
              continue;
            }

            const dist = Math.hypot(target.x - bot.x, target.y - bot.y);
            bot.aimAngle = Math.atan2(target.y - bot.y, target.x - bot.x) + (Math.random() - 0.5) * 0.04;

            mem.strafeTimer -= dt;
            if (mem.strafeTimer <= 0) {
              mem.strafeTimer = 1.2 + Math.random() * 1.4;
              mem.strafeDir = -mem.strafeDir;
            }

            // Desired goal based on reload state, line of sight, and character archetype
            let desiredAngle = bot.aimAngle;
            let goalX = target.x;
            let goalY = target.y;
            let needsPath = false;

            if (bot.ammo <= 0) {
              if (mem.reloadMs <= 0) {
                mem.reloadMs = SNOWBALL_RELOAD_DURATION_MS;
                bot.reloading = true;
              }
              const drift = [...SNOW_DRIFTS].sort(
                (a, b) => Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y)
              )[0];
              goalX = drift.x;
              goalY = drift.y;
              desiredAngle = Math.atan2(goalY - bot.y, goalX - bot.x);
              needsPath = isSegmentBlocked(bot.x, bot.y, goalX, goalY, PLAYER_R + 2);
            } else {
              const targetBlocked = isSegmentBlocked(bot.x, bot.y, target.x, target.y, PLAYER_R + 2);
              const preferredRange = mem.archetype === 'rusher' ? 190 : mem.archetype === 'flanker' ? 280 : 320;
              if (targetBlocked) {
                // Route cleanly around crates/walls toward the opponent instead of strafing into the obstacle face
                goalX = target.x;
                goalY = target.y;
                desiredAngle = Math.atan2(goalY - bot.y, goalX - bot.x);
                needsPath = true;
              } else {
                const perpAngle = bot.aimAngle + (Math.PI / 2) * mem.strafeDir;
                const radWeight =
                  dist > preferredRange + 55 ? 0.75 : dist < preferredRange - 55 ? -0.65 : 0;
                const gx = Math.cos(perpAngle) * 0.75 + Math.cos(bot.aimAngle) * radWeight;
                const gy = Math.sin(perpAngle) * 0.75 + Math.sin(bot.aimAngle) * radWeight;
                desiredAngle = Math.atan2(gy, gx);
                goalX = Math.max(PLAYER_R + 6, Math.min(ARENA_WIDTH - PLAYER_R - 6, bot.x + Math.cos(desiredAngle) * 110));
                goalY = Math.max(PLAYER_R + 6, Math.min(ARENA_HEIGHT - PLAYER_R - 6, bot.y + Math.sin(desiredAngle) * 110));
                needsPath = isSegmentBlocked(bot.x, bot.y, goalX, goalY, PLAYER_R + 2);
              }
            }

            // Compute or refresh A* route whenever direct swept line is blocked
            mem.pathTimer = Math.max(0, mem.pathTimer - dt);
            if (needsPath) {
              const goalMoved = Math.hypot(goalX - mem.pathGoalX, goalY - mem.pathGoalY);
              if (mem.path.length === 0 || mem.pathTimer <= 0 || goalMoved > 60) {
                mem.path = findArenaPath(bot.x, bot.y, goalX, goalY, PLAYER_R);
                mem.pathGoalX = goalX;
                mem.pathGoalY = goalY;
                mem.pathTimer = 0.38 + Math.random() * 0.14;
              }
            } else {
              mem.path = [];
              mem.pathTimer = 0;
            }

            // Follow smoothed waypoints (skipping ahead whenever a farther waypoint has clear line of sight)
            let steerAngle = desiredAngle;
            if (mem.path.length > 0) {
              while (
                mem.path.length > 0 &&
                Math.hypot(mem.path[0].x - bot.x, mem.path[0].y - bot.y) <= 22
              ) {
                mem.path.shift();
              }
              if (mem.path.length > 1) {
                let skipIdx = 0;
                for (let j = mem.path.length - 1; j > 0; j--) {
                  if (!isSegmentBlocked(bot.x, bot.y, mem.path[j].x, mem.path[j].y, PLAYER_R + 2)) {
                    skipIdx = j;
                    break;
                  }
                }
                if (skipIdx > 0) mem.path.splice(0, skipIdx);
              }
              if (mem.path.length > 0) {
                steerAngle = Math.atan2(mem.path[0].y - bot.y, mem.path[0].x - bot.x);
              }
            }

            // Rolling net-progress stuck detector (catches oscillation, corner pins & wall pushing)
            let moveAngle = steerAngle;
            if (mem.unstuckTimer > 0) {
              mem.unstuckTimer = Math.max(0, mem.unstuckTimer - dt);
              const escapeBlocked = isSegmentBlocked(
                bot.x,
                bot.y,
                bot.x + Math.cos(mem.unstuckAngle) * 28,
                bot.y + Math.sin(mem.unstuckAngle) * 28,
                PLAYER_R + 1
              );
              if (escapeBlocked) {
                mem.unstuckTimer = 0;
                mem.path = [];
                mem.pathTimer = 0;
              } else {
                moveAngle = mem.unstuckAngle;
              }
            }

            const prevBotX = bot.x;
            const prevBotY = bot.y;
            const bx = Math.cos(moveAngle);
            const by = Math.sin(moveAngle);
            const botSpeed =
              (mem.archetype === 'rusher' ? 158 : mem.archetype === 'flanker' ? 152 : 145) *
              ((cursedUntil.get(bot.uid) ?? 0) > animTime ? 0.52 : 1) *
              ((slowedUntil.get(bot.uid) ?? 0) > animTime ? 0.58 : 1);
            const nextBotPos = moveWithKnockback(
              bot.x,
              bot.y,
              bx * botSpeed * dt,
              by * botSpeed * dt,
              PLAYER_R
            );
            bot.x = nextBotPos.x;
            bot.y = nextBotPos.y;
            if (dt > 1e-4) {
              bot.vx = (bot.x - prevBotX) / dt;
              bot.vy = (bot.y - prevBotY) / dt;
            }

            // Check net displacement over 0.38s window to catch back-and-forth oscillation
            mem.anchorTimer += dt;
            if (mem.anchorTimer >= 0.38) {
              const netMoved = Math.hypot(bot.x - mem.anchorX, bot.y - mem.anchorY);
              mem.anchorX = bot.x;
              mem.anchorY = bot.y;
              mem.anchorTimer = 0;
              const stuckThreshold = Math.min(18, Math.max(8, botSpeed * 0.38 * 0.55));
              if (netMoved < stuckThreshold && botSpeed > 1) {
                mem.path = [];
                mem.pathTimer = 0;
                mem.strafeDir = -mem.strafeDir;
                mem.unstuckAngle = pickBestEscapeAngle(
                  bot.x,
                  bot.y,
                  desiredAngle,
                  mem.lastFailedAngle,
                  mem.escapeAttempt++,
                  PLAYER_R
                );
                mem.lastFailedAngle = mem.unstuckAngle;
                mem.unstuckTimer = 0.55;
              } else if (mem.unstuckTimer <= 0) {
                mem.escapeAttempt = 0;
                mem.lastFailedAngle = null;
              }
            }

            const cd = (botTimers.get(bot.uid) ?? 0.6) - dt;
            if (cd <= 0 && bot.ammo > 0 && mem.reloadMs <= 0 && dist < 560) {
              botTimers.set(bot.uid, 0.78 + Math.random() * 0.55);
              bot.ammo -= 1;
              throwAnimMap.set(bot.uid, 1);
              localBalls.push({
                id: nextBallId++,
                ownerUid: bot.uid,
                teamSide: bot.teamSide,
                x: bot.x + Math.cos(bot.aimAngle) * (PLAYER_R + 8),
                y: bot.y + Math.sin(bot.aimAngle) * (PLAYER_R + 8),
                vx: Math.cos(bot.aimAngle) * (BALL_SPEED * 0.85),
                vy: Math.sin(bot.aimAngle) * (BALL_SPEED * 0.85),
                radius: 7.5,
                ttl: 1.5,
              });
              if (bot.ammo === 0) {
                mem.reloadMs = SNOWBALL_RELOAD_DURATION_MS;
                bot.reloading = true;
              }
            } else {
              botTimers.set(bot.uid, cd);
            }
          }

          if (!me.alive && modeId !== 'last-standing') {
            me.respawnTimer -= dt;
            if (me.respawnTimer <= 0) {
              me.hp = me.maxHp;
              me.ammo = me.maxAmmo;
              localReloadMs = 0;
              me.reloading = false;
              me.alive = true;
              me.x = 110;
              me.y = ARENA_HEIGHT / 2;
              spawnPuffs(me.x, me.y, 'snow', 8);
            }
          }

          // Projectiles
          const kept: SpecialBall[] = [];
          for (const b of localBalls) {
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            b.ttl -= dt;
            const hitObs = SNOW_OBSTACLES.some((o) => circleRectHit(b.x, b.y, b.radius, o));
            if (b.ttl <= 0 || b.x < 0 || b.x > ARENA_WIDTH || b.y < 0 || b.y > ARENA_HEIGHT || hitObs) {
              if (b.kind === 'blast' && hitObs) {
                zones.push({ x: b.x, y: b.y, r: 90, kind: 'blast', ownerUid: b.ownerUid, life: 0.48, maxLife: 0.48 });
                vfx.spawnBurst('blast', b.x, b.y, 92, '#fb7185', '#fef08a', 0.48);
                shake = Math.max(shake, 8);
                sfx.blast();
              } else if (b.kind === 'inferno' && hitObs) {
                vfx.spawnBurst('inferno', b.x, b.y, 72, '#f97316', '#fef08a', 0.42);
                sfx.fireStorm();
              } else if (b.kind === 'freeze' && hitObs) {
                vfx.spawnIceShatter(b.x, b.y);
                sfx.freeze();
              } else {
                spawnPuffs(b.x, b.y, hitObs || b.kind === 'inferno' ? 'cocoa' : 'snow', hitObs ? 7 : 5);
              }
              continue;
            }

            let hit = false;
            for (const target of localPlayers) {
              if (!target.alive || target.uid === b.ownerUid) continue;
              if (modeId === 'team-battle' && target.teamSide === b.teamSide) continue;
              if (Math.hypot(target.x - b.x, target.y - b.y) <= PLAYER_R + b.radius) {
                hit = true;
                const blockedByShield = target.uid === 'you' && shieldActiveMs > 0;
                if (blockedByShield) {
                  shieldHitsLeft = Math.max(0, shieldHitsLeft - 1);
                  if (shieldHitsLeft <= 0) {
                    shieldActiveMs = 0;
                    prevShieldActiveMs = 0;
                    vfx.spawnIceShatter(target.x, target.y);
                    vfx.spawnBurst('shield-pop', target.x, target.y, 58, '#7dd3fc', '#ffffff', 0.4);
                    spawnPuffs(target.x, target.y, 'ice', 10);
                    popups.push({ x: target.x, y: target.y - 40, text: 'SHIELD BROKEN!', color: '#93c5fd', life: 0.9 });
                    sfx.shieldBreak();
                  } else {
                    vfx.spawnBurst('shield-pop', target.x, target.y, 44, '#7dd3fc', '#ffffff', 0.32);
                    spawnPuffs(target.x, target.y, 'ice', 6);
                    popups.push({ x: target.x, y: target.y - 38, text: `BLOCKED (${shieldHitsLeft})`, color: '#7dd3fc', life: 0.7 });
                    sfx.flip();
                  }
                  break;
                }

                const baseDmg =
                  b.kind === 'blast' ? 38 : b.kind === 'inferno' ? 40 : b.kind === 'freeze' ? 24 : 25;
                const dmg = target.uid === 'you' && damageWardMs > 0 ? Math.round(baseDmg * 0.45) : baseDmg;
                target.hp = Math.max(0, target.hp - dmg);
                hitFlashMap.set(target.uid, 1);
                if (b.kind === 'freeze') {
                  frozenUntil.set(target.uid, animTime + 3.0);
                  vfx.spawnBurst('shield-pop', target.x, target.y, 46, '#22d3ee', '#e0f2fe', 0.38);
                  sfx.freeze();
                  popups.push({ x: target.x, y: target.y - 40, text: 'FROZEN 3s!', color: '#22d3ee', life: 1.0 });
                } else if (b.kind === 'inferno') {
                  zones.push({ x: target.x, y: target.y, r: 80, kind: 'blazing-storm', ownerUid: b.ownerUid, life: 0.65, maxLife: 0.65 });
                  vfx.spawnBurst('inferno', target.x, target.y, 82, '#f97316', '#fef08a', 0.48);
                  sfx.fireStorm();
                  popups.push({ x: target.x, y: target.y - 40, text: 'BOOM!', color: '#fb923c', life: 0.85 });
                } else if (b.kind === 'blast') {
                  zones.push({ x: target.x, y: target.y, r: 105, kind: 'blast', ownerUid: b.ownerUid, life: 0.52, maxLife: 0.52 });
                  vfx.spawnBurst('blast', target.x, target.y, 105, '#fb7185', '#fef08a', 0.54);
                  sfx.blast();
                  const bang = Math.atan2(b.vy, b.vx);
                  const nextKnock = moveWithKnockback(
                    target.x,
                    target.y,
                    Math.cos(bang) * 64,
                    Math.sin(bang) * 64,
                    PLAYER_R
                  );
                  target.x = nextKnock.x;
                  target.y = nextKnock.y;
                  popups.push({ x: target.x, y: target.y - 42, text: 'BLAST! -38', color: '#fb7185', life: 0.95 });
                  shake = 12;
                  const blastOwner = localPlayers.find((p) => p.uid === b.ownerUid);
                  // Splash damage around blast impact
                  for (const splash of localPlayers) {
                    if (
                      splash.alive &&
                      splash.uid !== target.uid &&
                      splash.uid !== b.ownerUid &&
                      !(modeId === 'team-battle' && splash.teamSide === b.teamSide) &&
                      Math.hypot(splash.x - target.x, splash.y - target.y) <= 105
                    ) {
                      splash.hp = Math.max(0, splash.hp - 18);
                      popups.push({ x: splash.x, y: splash.y - 34, text: '-18', color: '#fda4af', life: 0.75 });
                      applyKoIfDead(splash, blastOwner);
                    }
                  }
                }

                spawnPuffs(target.x, target.y, 'snow', 11);
                if (target.uid === 'you' || b.ownerUid === 'you') {
                  sfx.hit();
                  shake = 7;
                }
                const owner = localPlayers.find((p) => p.uid === b.ownerUid);
                if (owner) {
                  owner.score += 10;
                  // Visible health bar replenishment on successful hits (capped at maxHp!)
                  if (owner.hp < owner.maxHp) {
                    const healAmt = 10;
                    owner.hp = Math.min(owner.maxHp, owner.hp + healAmt);
                    if (owner.uid === 'you') {
                      popups.push({ x: owner.x, y: owner.y - 44, text: `+${healAmt} HP`, color: '#4ade80', life: 0.8 });
                    }
                  }
                }
                if (target.hp <= 0) {
                  target.alive = false;
                  target.respawnTimer = 2.4;
                  spawnPuffs(target.x, target.y, 'cocoa', 12);
                  if (owner) {
                    owner.score += 40;
                    owner.eliminations += 1;
                    if (owner.uid === 'you') sfx.ko();
                  }
                }
                break;
              }
            }
            if (!hit) kept.push(b);
          }
          localBalls = kept;

          // End conditions & coin reward grant
          const alive = localPlayers.filter((p) => p.alive);
          const finishMatch = (label: string, won: boolean) => {
            phase = 'finished';
            winnerLabel = label;
            coinsEarnedForMatch = Math.min(250, Math.max(40, (won ? 120 : 45) + me.eliminations * 15));
            if (!rewardedMatchRef.current) {
              rewardedMatchRef.current = true;
              onMatchEndRef.current?.(coinsEarnedForMatch);
            }
            sfx.win();
          };
          if (modeId === 'last-standing' && alive.length <= 1) {
            finishMatch(alive[0] ? `${alive[0].displayName} wins!` : 'Draw!', alive[0]?.uid === 'you');
          } else if (remainingMs <= 0) {
            if (modeId === 'team-battle') {
              const a = localPlayers.filter((p) => p.teamSide === 'a').reduce((s, p) => s + p.score, 0);
              const b = localPlayers.filter((p) => p.teamSide === 'b').reduce((s, p) => s + p.score, 0);
              finishMatch(
                a === b ? 'Tie Match!' : a > b ? 'Crimson Team Wins!' : 'Evergreen Team Wins!',
                a > b
              );
            } else {
              const top = [...localPlayers].sort((a, b) => b.score - a.score)[0];
              finishMatch(`${top.displayName} wins!`, top.uid === 'you');
            }
          }
        }

        drawWorld(
          localPlayers,
          localBalls,
          'you',
          zones,
          lightningBolts,
          decoyClone
            ? [
                {
                  id: 0,
                  ownerUid: 'you',
                  characterId: activeHero.id,
                  x: decoyClone.x,
                  y: decoyClone.y,
                  life: decoyClone.life,
                },
              ]
            : [],
          homingDashMs > 0 ? homingTargetUid : null
        );

        if (now - lastHudUpdate > 110) {
          lastHudUpdate = now;
          const offlineTop = [...localPlayers].sort((a, b) => b.score - a.score)[0];
          const offlineWinnerKind: 'player' | 'team' | 'draw' | null =
            phase !== 'finished'
              ? null
              : winnerLabel === 'Draw!' || winnerLabel === 'Tie Match!'
                ? 'draw'
                : modeId === 'team-battle'
                  ? 'team'
                  : 'player';
          const offlineWinnerTeam: 'a' | 'b' | null =
            offlineWinnerKind === 'team'
              ? winnerLabel?.includes('Crimson')
                ? 'a'
                : 'b'
              : null;
          setHud({
            hp: me.hp,
            maxHp: me.maxHp,
            ammo: me.ammo,
            maxAmmo: me.maxAmmo,
            score: me.score,
            ko: me.eliminations,
            aliveCount: localPlayers.filter((p) => p.alive).length,
            totalCount: localPlayers.length,
            remainingSec: Math.ceil(remainingMs / 1000),
            durationSec: 60,
            winner: winnerLabel,
            winnerKind: offlineWinnerKind,
            winnerUid: offlineWinnerKind === 'player' ? offlineTop?.uid ?? null : null,
            winnerTeam: offlineWinnerTeam,
            coinsEarned: coinsEarnedForMatch,
            abilityProgress: activeHero.abilities.map((ab, i) =>
              ab.configurable ? 0 : Math.max(0, Math.min(1, 1 - abilityCdMs[i] / Math.max(1, ab.cooldownMs)))
            ),
            abilityReady: activeHero.abilities.map((ab, i) => !ab.configurable && abilityCdMs[i] <= 0),
            shieldCooldownSec: Math.ceil(shieldCdMs / 1000),
            shieldProgress: Math.max(0, Math.min(1, 1 - shieldCdMs / Math.max(1, shieldDef.cooldownMs))),
            shieldActive: shieldActiveMs > 0,
            shieldCount: localShieldCount,
            reloading: localReloadMs > 0,
            reloadProgress:
              localReloadMs > 0
                ? Math.max(0, Math.min(1, 1 - localReloadMs / SNOWBALL_RELOAD_DURATION_MS))
                : 0,
            scoreboard: [...localPlayers]
              .sort((a, b) => b.score - a.score || b.eliminations - a.eliminations)
              .map((p) => ({
                uid: p.uid,
                name: p.displayName,
                characterId: p.uid === 'you' ? activeHero.id : undefined,
                score: p.score,
                ko: p.eliminations,
                team: p.teamSide,
                alive: p.alive,
                connected: true,
              })),
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    setLoadState({
      progress: 4,
      stageLabel: 'Preparing the battlefield...',
      ready: false,
      failed: false,
    });

    const buildInitialSyncState = () => {
      const players =
        isOnline && onlineStateRef.current ? onlineStateRef.current.players : localPlayers;
      const meUid = isOnline && onlineUid ? onlineUid : 'you';
      const me = players.find((p) => p.uid === meUid) ?? players[0];
      const isCompact = viewW < 900 || viewH < 560;
      const initZoom = isCompact
        ? Math.max(0.76, Math.min(1.16, Math.min(viewW / 630, viewH / 355)))
        : Math.max(0.8, Math.min(1.12, Math.min(viewW / 1080, viewH / 540)));
      const camX =
        isCompact && me
          ? ARENA_WIDTH * 0.5 + (me.x - ARENA_WIDTH * 0.5) * 0.72
          : ARENA_WIDTH * 0.5 + ((me?.x ?? ARENA_WIDTH * 0.5) - ARENA_WIDTH * 0.5) * 0.42;
      const camY =
        isCompact && me
          ? ARENA_HEIGHT * 0.5 + (me.y - ARENA_HEIGHT * 0.5) * 0.65
          : ARENA_HEIGHT * 0.5 + ((me?.y ?? ARENA_HEIGHT * 0.5) - ARENA_HEIGHT * 0.5) * 0.28;
      cameraRef.current = { x: camX, y: camY, zoom: initZoom };
      return {
        camX,
        camY,
        zoom: initZoom,
        viewW,
        viewH,
        animTime: 0,
        players,
        clones: isOnline ? onlineStateRef.current?.clones ?? [] : [],
        balls: isOnline ? onlineStateRef.current?.projectiles ?? [] : [],
        meUid,
        isOnline,
        facingAngles: facingAngleMap,
        throwAnims: throwAnimMap,
        castAnims: castAnimMap,
        hitFlashes: hitFlashMap,
        frozenUntil,
        cursedUntil,
        localEffects: {
          shieldActive: shieldActiveMs > 0 || damageWardMs > 0,
          blazing: blazingAuraMs > 0,
          wingsActive: wingsActiveMs > 0,
          healing: healingSnowMs > 0,
          dashing: false,
        },
        botStyleFor: getCharStyle,
        activeHeroId: activeHero.id,
      };
    };

    const startWorld = async () => {
      try {
        if (!threeMount) {
          throw new Error('The 3D game surface could not be created.');
        }
        const created = await createSnowball3DRendererAsync(threeMount, {
          onProgress: (info) => {
            if (!cancelled) {
              setLoadState({
                progress: info.progress,
                stageLabel: info.stageLabel,
                ready: false,
                failed: false,
              });
            }
          },
          isCancelled: () => cancelled,
          initialSyncState: buildInitialSyncState,
        });

        if (cancelled) {
          created?.dispose();
          return;
        }
        if (!created) {
          throw new Error('The 3D renderer could not start. Check WebGL support and available device memory.');
        }

        three3d = created;
        threeUnprojectRef.current = (sx, sy) => three3d!.unproject(sx, sy);
        syncSize();

        // Draw one complete initial frame only after the 3D renderer and its first GPU frame are ready.
        const initPlayers =
          isOnline && onlineStateRef.current ? onlineStateRef.current.players : localPlayers;
        const initMeUid = isOnline && onlineUid ? onlineUid : 'you';
        drawWorld(
          initPlayers,
          isOnline ? onlineStateRef.current?.projectiles ?? [] : [],
          initMeUid,
          isOnline ? onlineStateRef.current?.zones ?? [] : zones,
          isOnline ? onlineStateRef.current?.lightningBolts ?? [] : lightningBolts,
          isOnline ? onlineStateRef.current?.clones ?? [] : [],
          null
        );

        if (cancelled) return;
        setLoadState({
          progress: 100,
          stageLabel: 'Almost ready...',
          ready: true,
          failed: false,
        });
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      } catch (error) {
        if (cancelled) return;
        console.error('[Snowball Fight] 3D world failed to load:', error);
        setLoadState({
          progress: 0,
          stageLabel: 'The 3D battlefield could not be loaded',
          ready: false,
          failed: true,
        });
      }
    };

    void startWorld();

    return () => {
      cancelled = true;
      ro.disconnect();
      cancelAnimationFrame(rafId);
      threeUnprojectRef.current = null;
      three3d?.dispose();
      three3d = null;
    };
  }, [isOnline, onlineUid, onOnlineInput, modeId, localPlayerName, runKey, gameInput, activeHero, shieldDef]);

  const updatePointerTarget = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseScreenRef.current.x = e.clientX - rect.left;
    mouseScreenRef.current.y = e.clientY - rect.top;
    mouseScreenRef.current.active = true;
    pointerMovedForAimRef.current = true;
    lastMouseMoveMsRef.current = performance.now();
  };

  const handleCanvasPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    // Handle Jossy / Kweku / Chris Force Portal destination tap selection (online & offline!)
    if (portalModeRef.current !== null) {
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const pt3 = threeUnprojectRef.current ? threeUnprojectRef.current(sx, sy) : null;
      const { wx, wy } = pt3
        ? { wx: pt3.x, wy: pt3.y }
        : unprojectScreenToWorld(
            sx,
            sy,
            cameraRef.current,
            rect.width,
            rect.height
          );
      const portalAb = activeHero.abilities[portalModeRef.current];
      if (isOnline) {
        if (portalAb) onOnlineAbilityRef.current?.(portalAb.id, wx, wy);
      } else {
        pendingPortalTargetRef.current = { idx: portalModeRef.current, x: wx, y: wy };
      }
      setPortalModeAbilityIdx(null);
      return;
    }

    // Prevent stray touch taps on canvas from hijacking active virtual aim-stick aiming
    if (e.pointerType !== 'mouse' && gameInput.getInput().aimActive) return;

    if (canvasPointerIdRef.current !== null) return;
    canvasPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture issues
    }
    updatePointerTarget(e);
    if (e.pointerType === 'mouse') {
      mouseButtonDownRef.current = true;
      gameInput.setPointerFire(true);
    }
  };

  const handleCanvasPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType !== 'mouse' && gameInput.getInput().aimActive) return;
    if (e.pointerType === 'mouse' || canvasPointerIdRef.current === e.pointerId) {
      updatePointerTarget(e);
    }
  };

  const handleCanvasPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse') {
      mouseButtonDownRef.current = false;
    } else {
      mouseScreenRef.current.active = false;
    }
    if (canvasPointerIdRef.current === e.pointerId) {
      canvasPointerIdRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
      gameInput.setPointerFire(false);
    }
  };

  const handleCanvasPointerLeave = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && !mouseButtonDownRef.current) {
      mouseScreenRef.current.active = false;
    }
  };

  const timerPct = Math.max(0, Math.min(1, hud.remainingSec / Math.max(1, hud.durationSec)));
  const ammoPct = hud.ammo / Math.max(1, hud.maxAmmo);

  return (
    <MobileGameShell
      title="Snowball Fight Arena"
      subtitle={modeLabel}
      exitLabel="Leave"
      floatingHud
      muted={muted}
      onToggleMute={() =>
        setMuted((m) => {
          const next = !m;
          setSfxMuted(next, true);
          return next;
        })
      }
      paused={paused}
      onTogglePause={togglePause}
      {...(!isOnline ? { onRestart: handleRestart } : {})}
      onExit={onExit}
      showControlsToggle
      controlsVisible={showTouchControls}
      onToggleControls={() => setManualControlsOverride(!showTouchControls)}
      topLeftHud={
        <div className="flex flex-col gap-1.5">
          {/* Iconic glossy blue star score badge */}
          <div className="relative flex items-center gap-2 pl-9 pr-4 py-1 rounded-2xl party-hud-pill min-w-[92px]">
            <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-gradient-to-b from-[#4FC2FF] to-[#1272D9] border-[2.5px] border-[#092042] flex items-center justify-center shadow">
              <Star className="w-6 h-6 text-[#FFE46B] fill-[#FFE46B] drop-shadow-[0_1px_0_#0A2247]" />
            </div>
            <span className="text-lg sm:text-xl font-black text-[#FFE46B] party-stroke-text tabular-nums leading-none">
              {hud.score}
            </span>
          </div>

          {/* Segmented Ammo Charge Bar + Timed Auto-Reload Indicator */}
          <div className="flex items-center gap-1 pl-1">
            <div className="flex items-center gap-0.5">
              {Array.from({ length: hud.maxAmmo }).map((_, i) => (
                <span
                  key={i}
                  className={`h-2 w-4 rounded-sm border border-[#0B2040] transition-colors ${
                    i < hud.ammo
                      ? 'bg-gradient-to-b from-[#FFE675] to-[#F0A018]'
                      : hud.reloading
                      ? 'bg-[#38bdf8]/35 animate-pulse'
                      : 'bg-[rgba(12,30,58,0.65)]'
                  }`}
                />
              ))}
            </div>
            {hud.reloading && (
              <span className="px-1.5 py-0.5 rounded bg-[#0c4a6e]/90 border border-[#7dd3fc]/60 text-[8px] font-black uppercase tracking-wider text-[#e0f2fe]">
                Reloading
              </span>
            )}
          </div>
        </div>
      }
      topRightHud={
        <div className="flex items-center rounded-2xl party-hud-pill overflow-hidden">
          <div className="flex flex-col items-center px-2.5 sm:px-3 py-1 border-r border-white/15 leading-none">
            <span className="text-sm sm:text-base font-black text-white party-stroke-text tabular-nums">
              {hud.ko}
            </span>
            <span className="text-[8px] font-black tracking-wider text-[#9CD8FF] uppercase">
              KO
            </span>
          </div>
          <div className="flex flex-col items-center px-2.5 sm:px-3 py-1 leading-none">
            <span className="text-sm sm:text-base font-black text-[#FFE46B] party-stroke-text tabular-nums">
              {hud.aliveCount}
            </span>
            <span className="text-[8px] font-black tracking-wider text-[#9CD8FF] uppercase">
              Alive
            </span>
          </div>
        </div>
      }
    >
      {/* Full-bleed edge-to-edge bright sky & floating snow island viewport */}
      <div ref={containerRef} className="relative w-full h-full overflow-hidden touch-none">
        <div ref={threeMountRef} className="absolute inset-0 pointer-events-none" />
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          onPointerLeave={handleCanvasPointerLeave}
          onLostPointerCapture={handleCanvasPointerUp}
          className="relative z-10 w-full h-full block cursor-crosshair touch-none"
        />

        {/* Portal Destination Selector Banner (Jossy / Kweku Bonsam) */}
        {portalModeAbilityIdx !== null && !hud.winner && (
          <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-2xl bg-[#3b0764]/92 border-2 border-[#d8b4fe] text-xs font-black uppercase tracking-wider text-white shadow-lg">
            Tap Arena Spot to Teleport!
          </div>
        )}

        {/* Floating Emote Bubble Button on Left Edge (nudged cleanly below top safe-area!) */}
        {!hud.winner && (
          <button
            type="button"
            onClick={triggerEmote}
            aria-label="Send cheerful emote"
            className={`absolute left-3 sm:left-5 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-2xl party-icon-btn flex items-center justify-center text-white ${
              isShortLandscape ? 'top-[24%]' : 'top-[38%] sm:top-[34%]'
            }`}
          >
            <Smile className="w-5 h-5" />
          </button>
        )}

        {/* Bottom-Center Compact Circular Match Countdown Ring + Visible Health Bar */}
        {!hud.winner && (
          <div
            className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 ${
              isShortLandscape ? 'bottom-2' : 'bottom-5 sm:bottom-6'
            }`}
          >
            {/* Compact Health Bar */}
            <div className="w-28 sm:w-32 h-3.5 rounded-full bg-[#1a0d12]/85 border-2 border-[#081a36] overflow-hidden relative shadow">
              <div
                className="h-full bg-gradient-to-r from-[#22c55e] to-[#4ade80] transition-all duration-150"
                style={{ width: `${Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100))}%` }}
              />
              <span className="absolute inset-0 flex items-center justify-center text-[9px] font-black text-white party-stroke-text tabular-nums">
                {Math.round(hud.hp)}/{hud.maxHp}
              </span>
            </div>

            <div className="relative w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[rgba(14,32,62,0.82)] border-2 border-[#081A36] flex items-center justify-center shadow-lg">
              <svg viewBox="0 0 60 60" className="absolute -inset-[2px] w-[calc(100%+4px)] h-[calc(100%+4px)] -rotate-90">
                <circle cx="30" cy="30" r="27" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="4" />
                <circle
                  cx="30"
                  cy="30"
                  r="27"
                  fill="none"
                  stroke={hud.remainingSec <= 10 ? '#FF6B70' : '#FFFFFF'}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 27}
                  strokeDashoffset={2 * Math.PI * 27 * (1 - timerPct)}
                />
              </svg>
              <span
                className={`text-[11px] sm:text-xs font-black tabular-nums party-stroke-text ${
                  hud.remainingSec <= 10 ? 'text-[#FF8D90]' : 'text-white'
                }`}
              >
                {hud.remainingSec}s
              </span>
            </div>
          </div>
        )}

        {/* Three customizable in-match ability slots plus the ALL selection box */}
        {!hud.winner && (() => {
          const poolAbilities = getAvailableAllPool(abilityDock, activeHero.abilities);
          const lockedAbilities = activeHero.abilities.filter((a) => a.configurable);
          const readyPoolCount = poolAbilities.filter((ab) => {
            const i = activeHero.abilities.findIndex((a) => a.id === ab.id);
            return i >= 0 && (hud.abilityReady[i] ?? false);
          }).length;
          const sizeCls = isShortLandscape ? 'w-10 h-10' : 'w-11 h-11 sm:w-12 sm:h-12';
          const iconCls = isShortLandscape ? 'w-3.5 h-3.5' : 'w-4 h-4';

          const renderAbilityIcon = (icon: string, ready: boolean, color: string, cls: string) => {
            const style = { color: ready ? color : undefined };
            if (icon === 'heal') return <Heart className={cls} style={style} />;
            if (icon === 'crown' || icon === 'shield') return <Shield className={cls} style={style} />;
            if (icon === 'flame-storm' || icon === 'inferno') return <Sparkles className={cls} style={style} />;
            if (icon === 'target-dash') return <Crosshair className={cls} style={style} />;
            if (icon === 'blast') return <Flame className={cls} style={style} />;
            if (icon === 'blizzard' || icon === 'storm' || icon === 'freeze' || icon === 'crystal') {
              return <Snowflake className={cls} style={style} />;
            }
            if (icon === 'wings' || icon === 'dash' || icon === 'slide' || icon === 'fire-dash' || icon === 'crush') {
              return <Wind className={cls} style={style} />;
            }
            if (icon === 'portal' || icon === 'clone' || icon === 'trap') {
              return <Orbit className={cls} style={style} />;
            }
            return <Zap className={cls} style={style} />;
          };

          const categoryMeta: { id: SnowballCategorySlotId; defaultLabel: string; color: string }[] = [
            { id: 'bolt', defaultLabel: 'SLOT 1', color: '#facc15' },
            { id: 'heal', defaultLabel: 'SLOT 2', color: '#4ade80' },
            { id: 'blast', defaultLabel: 'SLOT 3', color: '#fb7185' },
          ];

          const totalPoolItems = poolAbilities.length + lockedAbilities.length;
          const drawerColsCls =
            totalPoolItems > 10
              ? 'grid-cols-6 sm:grid-cols-7'
              : totalPoolItems >= 4
                ? 'grid-cols-4 sm:grid-cols-5'
                : 'grid-cols-3 sm:grid-cols-4';
          const drawerWidthCls = totalPoolItems > 10 ? 'sm:w-[430px]' : 'sm:w-[300px]';

          const renderPoolSkillButton = (ab: (typeof activeHero.abilities)[number]) => {
            const idx = activeHero.abilities.findIndex((a) => a.id === ab.id);
            const prog = idx >= 0 ? (hud.abilityProgress[idx] ?? 0) : 0;
            const ready = idx >= 0 ? (hud.abilityReady[idx] ?? false) : false;
            return (
              <button
                key={ab.id}
                type="button"
                disabled={ab.configurable}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => handleEquipAbility(ab.id, abilitySlotTarget)}
                aria-label={ab.configurable ? ab.name : `Equip ${ab.name} in slot ${categoryMeta.findIndex((s) => s.id === abilitySlotTarget) + 1}`}
                title={ab.configurable ? ab.name : `Equip ${ab.name} in selected slot`}
                className={`relative rounded-2xl border-2 flex flex-col items-center justify-center shrink-0 transition-transform active:scale-95 touch-manipulation ${sizeCls} ${
                  ab.configurable
                    ? 'bg-[#1e293b]/80 border-slate-500/60 text-slate-400 cursor-not-allowed'
                    : ready
                      ? 'bg-[#0f2547]/95 text-white shadow-lg hover:scale-105'
                      : 'bg-[#091529]/85 text-slate-300'
                }`}
                style={{
                  borderColor: ab.configurable ? 'rgba(100,116,139,0.5)' : ready ? ab.color : 'rgba(255,255,255,0.22)',
                }}
              >
                {!ab.configurable && (
                  <svg viewBox="0 0 44 44" className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none">
                    <circle cx="22" cy="22" r="19" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2.5" />
                    <circle
                      cx="22" cy="22" r="19" fill="none" stroke={ab.color} strokeWidth="2.8"
                      strokeLinecap="round" strokeDasharray={2 * Math.PI * 19}
                      strokeDashoffset={2 * Math.PI * 19 * (1 - prog)}
                    />
                  </svg>
                )}
                {ab.configurable ? <Lock className={iconCls} /> : renderAbilityIcon(ab.icon, ready, ab.color, iconCls)}
                <span className="text-[6.2px] font-black uppercase leading-none mt-0.5 tracking-tight">{ab.shortLabel}</span>
              </button>
            );
          };

          const shieldActiveGroup = activeAbilityGroup === 'shield';

          return (
            <>
              {skillsDrawerOpen && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`pointer-events-auto fixed inset-x-3 sm:inset-x-auto sm:right-6 top-12 sm:top-16 z-40 ${drawerWidthCls} max-h-[54vh] rounded-3xl bg-[rgba(9,21,41,0.97)] border-2 border-[#facc15]/60 p-2.5 sm:p-3 shadow-[0_14px_40px_rgba(0,0,0,0.65)] flex flex-col gap-2`}
                >
                  <div className="flex items-center justify-between px-1 gap-2">
                    <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-[0.14em] text-[#fde047] truncate">
                      {activeHero.name} · ALL ABILITIES ({poolAbilities.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setSkillsDrawerOpen(false)}
                      aria-label="Close all abilities"
                      className="w-7 h-7 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="px-1 text-[9px] font-bold text-[#A9BCD9]">
                    Choose a slot, then choose an ability. Equipping will not activate it.
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {categoryMeta.map((slot, index) => {
                      const selected = abilitySlotTarget === slot.id;
                      const equippedId = abilityDock.categorySlots[slot.id];
                      const equipped = activeHero.abilities.find((a) => a.id === equippedId);
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setAbilitySlotTarget(slot.id)}
                          aria-pressed={selected}
                          className={`rounded-lg border px-2 py-1.5 text-left min-w-0 ${selected ? 'bg-[#173663] border-[#fde047]' : 'bg-[#091529] border-white/15'}`}
                        >
                          <span className="block text-[8px] font-black uppercase" style={{ color: slot.color }}>
                            SLOT {index + 1}
                          </span>
                          <span className="block text-[9px] font-bold text-white truncate">
                            {equipped?.shortLabel ?? 'EMPTY'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className={`grid ${drawerColsCls} gap-1.5 justify-items-center overflow-y-auto pt-1 pr-0.5 pb-1`}>
                    {poolAbilities.map((ab) => renderPoolSkillButton(ab))}
                    {lockedAbilities.map((ab) => renderPoolSkillButton(ab))}
                  </div>
                </div>
              )}

              <div
                onPointerDown={(e) => e.stopPropagation()}
                className={`pointer-events-auto absolute z-30 flex items-center gap-1.5 ${
                  isShortLandscape ? 'bottom-[154px] right-3' : 'bottom-[174px] sm:bottom-[190px] right-3 sm:right-6'
                }`}
              >
                {categoryMeta.map((slot, index) => {
                  const slottedId = abilityDock.categorySlots[slot.id];
                  const idx = slottedId
                    ? activeHero.abilities.findIndex((a) => a.id === slottedId && !a.configurable)
                    : -1;
                  const ab = idx >= 0 ? activeHero.abilities[idx] : null;
                  const isGroupActive = activeAbilityGroup === slot.id;
                  const ready = ab ? (hud.abilityReady[idx] ?? false) : false;
                  const prog = ab ? (hud.abilityProgress[idx] ?? 0) : 0;
                  const isSelectedPortal = ab && portalModeAbilityIdx === idx;
                  const accent = ab?.color ?? slot.color;
                  const isTarget = skillsDrawerOpen && abilitySlotTarget === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      disabled={!ab}
                      aria-pressed={isGroupActive || isTarget}
                      onPointerDown={(e) => {
                        if (!ab) return;
                        e.preventDefault();
                        e.stopPropagation();
                        if (skillsDrawerOpen) {
                          setAbilitySlotTarget(slot.id);
                          return;
                        }
                        // Activate on pointer-down so another finger can keep moving.
                        handleTriggerAbility(idx);
                      }}
                      aria-label={ab ? `Slot ${index + 1}: ${ab.name}` : `Slot ${index + 1} empty`}
                      title={ab ? `${ab.name} · Tap when active to use` : `Slot ${index + 1} is empty`}
                      className={`relative rounded-2xl border-2 flex flex-col items-center justify-center shrink-0 transition-all active:scale-95 touch-manipulation ${sizeCls} ${
                        !ab
                          ? 'bg-[#0f172a]/70 border-slate-600/45 text-slate-500 cursor-not-allowed'
                          : isSelectedPortal
                            ? 'bg-[#581c87] text-white scale-105'
                            : isTarget
                              ? 'bg-[#173663] text-white scale-105'
                              : isGroupActive
                                ? 'bg-[#173663] text-white shadow-[0_0_12px_rgba(255,255,255,0.28)] scale-105'
                                : ready
                                  ? 'bg-[#0f2547]/95 text-white/90 shadow-lg'
                                  : 'bg-[#091529]/85 text-slate-300'
                      }`}
                      style={{
                        borderColor: !ab ? 'rgba(100,116,139,0.45)' : isSelectedPortal ? '#f0abfc' : isTarget ? '#fde047' : isGroupActive ? accent : ready ? `${accent}99` : 'rgba(255,255,255,0.2)',
                      }}
                    >
                      {ab && (
                        <svg viewBox="0 0 44 44" className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none">
                          <circle cx="22" cy="22" r="19" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2.5" />
                          <circle
                            cx="22" cy="22" r="19" fill="none" stroke={accent} strokeWidth="2.8"
                            strokeLinecap="round" strokeDasharray={2 * Math.PI * 19}
                            strokeDashoffset={2 * Math.PI * 19 * (1 - prog)}
                          />
                        </svg>
                      )}
                      {ab ? renderAbilityIcon(ab.icon, ready || isGroupActive, accent, iconCls) : <Lock className={iconCls} />}
                      <span className="text-[6.2px] font-black uppercase leading-none mt-0.5 tracking-tight">
                        {ab ? ab.shortLabel : `SLOT ${index + 1}`}
                      </span>
                    </button>
                  );
                })}

                {/* ALL opens the complete ability pool; it never casts an ability. */}
                <button
                  type="button"
                  aria-pressed={skillsDrawerOpen}
                  onClick={() => {
                    sfx.click();
                    setAbilitySlotTarget('bolt');
                    setSkillsDrawerOpen((v) => !v);
                  }}
                  aria-label="Open all character abilities"
                  title="ALL · Choose which abilities appear in the three main slots"
                  className={`relative rounded-2xl border-2 flex flex-col items-center justify-center shrink-0 transition-all active:scale-95 touch-manipulation ${sizeCls} ${
                    skillsDrawerOpen ? 'bg-[#b45309] border-[#fde047] text-white scale-105' : 'bg-[#0f2547]/95 border-[#fde047]/70 text-[#fde047]'
                  }`}
                >
                  <Grid2x2 className={iconCls} />
                  <span className="text-[6.2px] font-black uppercase leading-none mt-0.5 tracking-tight">ALL {readyPoolCount}</span>
                </button>

                {/* Existing consumable Frost Shield remains separate and unchanged. */}
                <button
                  type="button"
                  disabled={hud.shieldCount <= 0}
                  aria-pressed={shieldActiveGroup}
                  onPointerDown={(e) => {
                    if (hud.shieldCount <= 0) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setActiveAbilityGroup('shield');
                    setSkillsDrawerOpen(false);
                    handleTriggerShield();
                  }}
                  aria-label="Frost Shield"
                  title="SHIELD · Frost Shield barrier"
                  className={`relative rounded-2xl border-2 flex flex-col items-center justify-center shrink-0 transition-all active:scale-95 touch-manipulation ${sizeCls} ${
                    hud.shieldCount <= 0
                      ? 'bg-[#0f172a]/80 border-slate-600/60 text-slate-400 cursor-not-allowed'
                      : hud.shieldActive
                        ? 'bg-[#0284c7] border-[#e0f2fe] text-white scale-105'
                        : shieldActiveGroup
                          ? 'bg-[#0c4a6e] border-[#7dd3fc] text-white shadow-[0_0_12px_rgba(56,189,248,0.45)] scale-105'
                          : hud.shieldCooldownSec === 0
                            ? 'bg-[#0c4a6e]/95 border-[#38bdf8]/80 text-[#7dd3fc]'
                            : 'bg-[#091529]/85 border-white/20 text-slate-300'
                  }`}
                >
                  {shieldActiveGroup && hud.shieldCount > 0 && (
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-[#7dd3fc] border border-[#091529]" />
                  )}
                  {hud.shieldCount > 0 ? (
                    <>
                      <Shield className={iconCls} />
                      <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#38bdf8] border border-[#082f49] text-[8px] font-black text-[#082f49] flex items-center justify-center leading-none">
                        {hud.shieldCount}
                      </span>
                    </>
                  ) : (
                    <Lock className={iconCls} />
                  )}
                  <span className="text-[6.2px] font-black uppercase leading-none mt-0.5">
                    {hud.shieldCount <= 0 ? 'EMPTY' : hud.shieldCooldownSec > 0 ? `${hud.shieldCooldownSec}s` : 'SHIELD'}
                  </span>
                </button>
              </div>
            </>
          );
        })()}

        {/* Desktop keyboard hint when touch controls are hidden */}
        {!showTouchControls && !hud.winner && (
          <div className="hidden lg:block pointer-events-none absolute bottom-24 left-1/2 -translate-x-1/2 px-3 py-1 rounded-xl bg-[rgba(12,34,68,0.65)] text-[11px] font-bold text-white/95 party-stroke-text whitespace-nowrap">
            Move: WASD / Arrows · Aim & Throw: Mouse or Space · Refill: R or Water Ponds
          </div>
        )}

        {/* Playful Floating Mobile Controls (Safe-area cleared & landscape compact!) */}
        {showTouchControls && !hud.winner && (
          <div
            className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-3 sm:px-6 safe-game-shell ${
              isShortLandscape ? 'pb-2.5' : 'pb-6 sm:pb-7'
            }`}
          >
            {/* Bottom-Left: Translucent Sky-Blue 4-Arrow Joystick */}
            <div className="pointer-events-auto">
              <VirtualJoystick
                variant="arrows"
                accent="sky"
                size={isShortLandscape ? 112 : 132}
                knobSize={isShortLandscape ? 54 : 62}
                label="Move"
                disabled={paused}
                onChange={handleMoveJoystick}
              />
            </div>

            {/* Bottom-Right Arc Cluster: Big Gold Snowball THROW + Sky-Blue AIM/LOCK + Purple Ringed REFILL */}
            <div
              className={`pointer-events-auto relative w-[182px] h-[160px] sm:w-[206px] sm:h-[180px] ${
                isShortLandscape ? 'scale-90 origin-bottom-right' : ''
              }`}
            >
              {/* Secondary Sky-Blue Aim Button (right-middle, draggable 360° independent of move joystick) */}
              <div className="absolute right-0 top-1">
                <VirtualJoystick
                  variant="aim-button"
                  accent="sky"
                  size={84}
                  knobSize={64}
                  deadzone={0.08}
                  icon={<AimBatIcon />}
                  label="Aim"
                  disabled={paused}
                  onChange={handleAimJoystick}
                  onQuickTap={handleAimQuickTap}
                />
              </div>

              {/* Primary BIG Golden-Yellow Snowball THROW Button */}
              <div className="absolute left-0 top-10 sm:top-12">
                <ActionButton
                  variant="gold"
                  size="xl"
                  icon={<SnowballIcon />}
                  aria-label="Throw snowball"
                  disabled={paused}
                  onPressStart={handleThrowStart}
                  onPressEnd={handleThrowEnd}
                />
              </div>

              {/* Lower-Right Purple Ringed REFILL Button with live Ammo Count / Reload Progress Arc */}
              <div className="absolute right-2 bottom-0">
                <ActionButton
                  variant="purple"
                  size="md"
                  centerValue={hud.reloading ? '…' : hud.ammo}
                  ringProgress={hud.reloading ? hud.reloadProgress : ammoPct}
                  ringColor={hud.reloading ? '#38bdf8' : hud.ammo === 0 ? '#FFE46B' : '#E2A4FF'}
                  highlight={hud.ammo === 0 && !hud.reloading}
                  disabled={paused || hud.reloading}
                  onPressStart={handleReloadStart}
                  onPressEnd={handleReloadEnd}
                />
              </div>
            </div>
          </div>
        )}

        {/* Complete Multiplayer & Solo Match-End Screen (compact mobile layout, pinned buttons) */}
        {hud.winner && (() => {
          const isDraw = hud.winnerKind === 'draw';
          const isTeamWin = hud.winnerKind === 'team';
          const myUidKey = isOnline && onlineUid ? onlineUid : 'you';
          const meRankIdx = hud.scoreboard.findIndex((r) => r.uid === myUidKey);
          const meRow = meRankIdx >= 0 ? hud.scoreboard[meRankIdx] : undefined;
          const iWon = isDraw
            ? false
            : isTeamWin
              ? Boolean(meRow && meRow.team === hud.winnerTeam)
              : hud.winnerUid === myUidKey;

          return (
            <div className="absolute inset-0 z-40 bg-[rgba(6,18,40,0.78)] flex items-center justify-center p-2 sm:p-5 overflow-hidden">
              <div className="max-w-md [@media(max-height:460px)]:max-w-xl w-full max-h-[calc(100dvh-16px)] sm:max-h-[calc(100dvh-40px)] flex flex-col party-card rounded-[22px] sm:rounded-[30px] p-3 sm:p-6 [@media(max-height:460px)]:p-3 text-center gap-2 sm:gap-3.5 [@media(max-height:460px)]:gap-2 shadow-[0_24px_60px_rgba(0,0,0,0.55)] overflow-hidden">
                {/* Compact Header: Badge, Winner Headline, Player Rank & Coins */}
                <div className="shrink-0 space-y-1 [@media(max-height:460px)]:space-y-0.5">
                  <div className="flex items-center justify-center flex-wrap gap-1.5">
                    <div className="inline-flex items-center gap-1 px-2.5 py-0.5 sm:px-3.5 sm:py-1 rounded-full bg-[#1C66BD] border-2 border-[#0B2852] text-[#FFE46B] text-[9px] sm:text-[10px] font-black uppercase tracking-[0.16em]">
                      {isDraw ? (
                        <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                      ) : (
                        <Trophy className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                      )}
                      {isDraw ? 'Match Draw' : isTeamWin ? 'Team Victory' : 'Match Complete'}
                    </div>
                    {meRankIdx >= 0 && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#0F2A52] border border-[#38bdf8]/60 text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-[#e0f2fe] tabular-nums">
                        Rank #{meRankIdx + 1} / {hud.scoreboard.length}
                      </span>
                    )}
                    {hud.coinsEarned > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 rounded-full bg-[#fef3c7] border border-[#f59e0b] text-[9px] sm:text-xs font-black text-[#92400e] tabular-nums">
                        <Star className="w-3 h-3 fill-current" />
                        +{hud.coinsEarned} Coins
                      </span>
                    )}
                  </div>

                  <h3 className="font-display text-2xl sm:text-4xl [@media(max-height:460px)]:text-xl font-bold text-[#102B54] leading-tight">
                    {hud.winner}
                  </h3>
                  {!isDraw && (
                    <p
                      className={`text-[10px] sm:text-xs font-black uppercase tracking-wider ${
                        iWon ? 'text-[#15803d]' : 'text-[#475569]'
                      }`}
                    >
                      {iWon
                        ? isTeamWin
                          ? 'Your team claimed victory!'
                          : 'You finished #1!'
                        : isTeamWin
                          ? `${hud.winnerTeam === 'a' ? 'Crimson' : 'Evergreen'} Squad won`
                          : 'Final Match Standings'}
                    </p>
                  )}
                </div>

                {/* Independently Scrollable Ranked Scoreboard */}
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1 sm:space-y-1.5 text-left bg-[#DCEEFF] border-2 border-[#163A6B]/25 rounded-2xl p-1.5 sm:p-2.5 max-h-[38vh] [@media(max-height:460px)]:max-h-[36dvh] sm:max-h-[40vh]">
                  {hud.scoreboard.map((row, idx) => {
                    const isMeRow = row.uid === myUidKey;
                    const isWinnerRow = isTeamWin
                      ? row.team === hud.winnerTeam
                      : !isDraw && (row.uid === hud.winnerUid || idx === 0);
                    const heroDef = row.characterId
                      ? getSnowballCharacter(row.characterId)
                      : null;
                    return (
                      <div
                        key={row.uid}
                        className={`flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 sm:px-2.5 sm:py-2 border ${
                          isWinnerRow
                            ? 'bg-[#fef9c3] border-[#eab308]'
                            : isMeRow
                              ? 'bg-white border-[#38bdf8]'
                              : 'bg-white/75 border-[#163A6B]/12'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                          <span
                            className={`w-5 h-5 sm:w-6 sm:h-6 rounded-lg text-[10px] sm:text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums ${
                              idx === 0
                                ? 'bg-[#eab308] text-[#422006]'
                                : idx === 1
                                  ? 'bg-[#94a3b8] text-white'
                                  : idx === 2
                                    ? 'bg-[#b45309] text-white'
                                    : 'bg-[#cbd5e1] text-[#1e293b]'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          {heroDef && (
                            <CharacterPreview
                              character={heroDef}
                              size="sm"
                              className="!w-6 !h-6 sm:!w-8 sm:!h-8 shrink-0 border-[#163A6B]/30"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                              <span className="text-[11px] sm:text-xs font-black text-[#0F2A52] truncate max-w-[115px] sm:max-w-[150px]">
                                {row.name}
                              </span>
                              {isMeRow && (
                                <span className="text-[8px] sm:text-[9px] font-black uppercase px-1 py-0.5 sm:px-1.5 rounded bg-[#0284c7] text-white">
                                  You
                                </span>
                              )}
                              {isWinnerRow && (
                                <span className="text-[8px] sm:text-[9px] font-black uppercase px-1 py-0.5 sm:px-1.5 rounded bg-[#ca8a04] text-white">
                                  Win
                                </span>
                              )}
                              {isOnline && row.connected === false && (
                                <span className="text-[8px] sm:text-[9px] font-black uppercase px-1 py-0.5 sm:px-1.5 rounded bg-[#64748b] text-white">
                                  Off
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[9px] sm:text-[10px] font-bold text-[#475569]">
                              {heroDef && <span className="truncate">{heroDef.name}</span>}
                              {row.team !== 'none' && (
                                <span
                                  className={`uppercase font-black ${
                                    row.team === 'a' ? 'text-[#b91c1c]' : 'text-[#15803d]'
                                  }`}
                                >
                                  {row.team === 'a' ? 'Crimson' : 'Evergreen'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <p className="text-[11px] sm:text-xs font-black text-[#C86E00] leading-tight">
                            {row.score} pts
                          </p>
                          <p className="text-[9px] sm:text-[10px] font-bold text-[#475569] leading-tight">
                            {row.ko} KO
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pinned Action Buttons: Always Visible Without Page Scrolling */}
                <div className="shrink-0 flex flex-col gap-1.5 sm:gap-2 [@media(max-height:460px)]:flex-row [@media(max-height:460px)]:items-stretch">
                  <button
                    type="button"
                    onClick={() => {
                      sfx.portal();
                      if (isOnline) onPlayAgain?.();
                      else handleRestart();
                    }}
                    className="game-btn-gold w-full [@media(max-height:460px)]:flex-1 py-2.5 sm:py-3 min-h-[42px] rounded-xl sm:rounded-2xl border-[3px] border-[#6E3B00] inline-flex items-center justify-center gap-1.5 sm:gap-2 text-[11px] sm:text-sm font-black uppercase tracking-wider whitespace-nowrap px-3"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    {isOnline && !isHost ? 'Ready for Rematch' : 'Play Again'}
                  </button>

                  <div className="grid grid-cols-2 gap-1.5 sm:gap-2 [@media(max-height:460px)]:flex [@media(max-height:460px)]:gap-1.5">
                    {isOnline && onBackToLobby && (
                      <button
                        type="button"
                        onClick={() => {
                          sfx.click();
                          onBackToLobby();
                        }}
                        className="game-btn-blue py-2.5 px-3 min-h-[42px] rounded-xl sm:rounded-2xl border-2 border-[#0b2852] inline-flex items-center justify-center gap-1.5 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-white whitespace-nowrap"
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        Back to Lobby
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        sfx.back();
                        if (onLeaveGame) onLeaveGame();
                        else onExit();
                      }}
                      className={`game-btn-slate py-2.5 px-3 min-h-[42px] rounded-xl sm:rounded-2xl border-2 border-[#0f2947] inline-flex items-center justify-center gap-1.5 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-white whitespace-nowrap ${
                        !(isOnline && onBackToLobby) ? 'col-span-2' : ''
                      }`}
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      Leave Game
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
        {/* Dedicated Animated Winter Loading Screen (waits for real 3D assets, characters & shaders) */}
        <SnowballLoadingScreen
          progress={loadState.progress}
          stageLabel={loadState.stageLabel}
          ready={loadState.ready}
          failed={loadState.failed}
          onRetry={() => {
            setLoadState({
              progress: 4,
              stageLabel: 'Preparing the battlefield...',
              ready: false,
              failed: false,
            });
            setRunKey((key) => key + 1);
          }}
          modeLabel={modeLabel}
        />
        {/* Automatic Portrait Phone Landscape-Only Enforcement Overlay */}
        <RotateToLandscapePrompt
          visible={landscape.isPortraitMobile}
          onBack={onExit}
          backLabel="Leave"
          lockStatus={landscape.lockStatus}
          lockMessage={landscape.lockMessage}
          isLocking={landscape.isLocking}
        />
      </div>
    </MobileGameShell>
  );
}
