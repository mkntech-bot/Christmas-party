import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  Crosshair,
  Flame,
  Grid2x2,
  Lock,
  LogOut,
  RotateCcw,
  RotateCw,
  Shield,
  Smartphone,
  Smile,
  Sparkles,
  Star,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  SNOW_DRIFTS,
  SNOW_OBSTACLES,
  type SnowballCloneState,
  type SnowballLightningBoltState,
  type SnowballMatchSnapshot,
  type SnowballPlayerState,
  type SnowballProjectile,
  type SnowballZoneState,
} from '../../shared/snowball.ts';
import {
  SNOWBALL_SHOP_ITEMS,
  getSnowballCharacter,
} from '../../shared/snowballCharacters.ts';
import { CharacterPreview } from '../components/CharacterPreview.tsx';
import { drawHeroCharacter } from './snowballCharacterDraw.ts';
import { setSfxMuted, sfx } from './sfx.ts';
import { useGameInput, useIsTouchDevice } from '../hooks/useGameInput.ts';
import { VirtualJoystick } from '../components/mobile/VirtualJoystick.tsx';
import { ActionButton } from '../components/mobile/ActionButton.tsx';
import { MobileGameShell } from '../components/mobile/MobileGameShell.tsx';

interface SnowballFightArenaProps {
  modeLabel?: string;
  modeId?: 'ffa' | 'team-battle' | 'last-standing';
  localPlayerName?: string;
  selectedCharacterId?: string;
  shieldOwned?: boolean;
  onMatchEnd?: (coinsEarned: number) => void;
  /** When provided, renders real authoritative server state & sends WS inputs */
  onlineState?: SnowballMatchSnapshot | null;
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

interface PuffParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  radius: number;
  color: string;
  outline: string;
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
  shieldOwned = false,
  onMatchEnd,
  onlineState,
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
  const myOnlinePlayer =
    isOnline && onlineState ? onlineState.players.find((p) => p.uid === onlineUid) : null;
  const resolvedCharacterId = myOnlinePlayer?.characterId ?? selectedCharacterId;
  const activeHero = useMemo(
    () => getSnowballCharacter(resolvedCharacterId),
    [resolvedCharacterId]
  );
  const shieldDef = SNOWBALL_SHOP_ITEMS[0];
  const effectiveShieldOwned = isOnline
    ? Boolean(myOnlinePlayer?.shieldOwned ?? shieldOwned)
    : shieldOwned;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [manualControlsOverride, setManualControlsOverride] = useState<boolean | null>(null);
  const showTouchControls = manualControlsOverride ?? isTouchDevice;

  // Landscape phone enforcement: lock orientation where supported & prompt rotation in portrait
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [isShortLandscape, setIsShortLandscape] = useState(false);
  const [dismissedRotatePrompt, setDismissedRotatePrompt] = useState(false);

  const attemptLandscapeLock = useCallback(() => {
    try {
      const ori = window.screen?.orientation as { lock?: (o: string) => Promise<void> } | undefined;
      ori?.lock?.('landscape')?.catch(() => {});
    } catch {
      // Gracefully ignore when browser restricts orientation lock
    }
  }, []);

  useEffect(() => {
    const syncViewport = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const touchLike = isTouchDevice || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      setIsPortraitMobile(touchLike && h > w && w < 768);
      setIsShortLandscape(w > h && h <= 500);
    };
    syncViewport();
    attemptLandscapeLock();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      try {
        window.screen?.orientation?.unlock?.();
      } catch {
        // Ignore unlock errors
      }
    };
  }, [isTouchDevice, attemptLandscapeLock]);

  const [portalModeAbilityIdx, setPortalModeAbilityIdx] = useState<number | null>(null);
  const [skillsDrawerOpen, setSkillsDrawerOpen] = useState(false);
  const portalModeRef = useRef<number | null>(null);
  portalModeRef.current = portalModeAbilityIdx;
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
    ammo: activeHero.ammoMax,
    maxAmmo: activeHero.ammoMax,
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
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const emotesRef = useRef<FloatingEmote[]>([]);
  const emoteIdxRef = useRef(0);
  const snapAimRequestRef = useRef(false);

  const onlineStateRef = useRef<SnowballMatchSnapshot | null>(onlineState ?? null);
  onlineStateRef.current = onlineState ?? null;
  const onlineRenderSnapshotsRef = useRef<{
    previous: SnowballMatchSnapshot | null;
    current: SnowballMatchSnapshot | null;
    receivedAt: number;
  }>({ previous: null, current: onlineState ?? null, receivedAt: performance.now() });

  useEffect(() => {
    if (!isOnline || !onlineState) return;
    const snapshots = onlineRenderSnapshotsRef.current;
    if (snapshots.current?.matchId !== onlineState.matchId) {
      onlineRenderSnapshotsRef.current = {
        previous: onlineState,
        current: onlineState,
        receivedAt: performance.now(),
      };
      return;
    }
    if (snapshots.current !== onlineState) {
      onlineRenderSnapshotsRef.current = {
        previous: snapshots.current,
        current: onlineState,
        receivedAt: performance.now(),
      };
    }
  }, [isOnline, onlineState]);

  const togglePause = useCallback(() => {
    setPaused((p) => !p);
  }, []);

  const gameInput = useGameInput({
    enabled: true,
    onPauseToggle: togglePause,
  });

  useEffect(() => {
    setSfxMuted(muted);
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
    setPortalModeAbilityIdx(null);
    setPaused(false);
    setHud((h) => ({ ...h, winner: null, coinsEarned: 0 }));
    setRunKey((k) => k + 1);
  }, [gameInput]);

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
    if (pausedRef.current || !effectiveShieldOwned) return;
    if (isOnline) {
      if (hud.shieldCooldownSec > 0) {
        sfx.back();
        return;
      }
      onOnlineShield?.();
      return;
    }
    pendingShieldRef.current = true;
  }, [effectiveShieldOwned, isOnline, hud.shieldCooldownSec, onOnlineShield]);

  const triggerEmote = useCallback(() => {
    const uid = isOnline && onlineUid ? onlineUid : 'you';
    const symbol = EMOTES[emoteIdxRef.current % EMOTES.length];
    emoteIdxRef.current += 1;
    emotesRef.current = [...emotesRef.current.filter((e) => e.uid !== uid), { uid, symbol, life: 1.9 }];
    sfx.coin();
  }, [isOnline, onlineUid]);

  const handleMoveJoystick = useCallback(
    (x: number, y: number, active: boolean) => {
      gameInput.setVirtualMove(x, y, active);
      if (active && Math.hypot(x, y) > 0.2) {
        mouseScreenRef.current.active = false;
      }
    },
    [gameInput]
  );

  const handleAimJoystick = useCallback(
    (x: number, y: number, active: boolean) => {
      gameInput.setVirtualAim(x, y, active);
      if (active && Math.hypot(x, y) > 0.15) {
        mouseScreenRef.current.active = false;
        lastAimAngleRef.current = Math.atan2(y, x);
      }
    },
    [gameInput]
  );

  const handleAimQuickTap = useCallback(() => {
    snapAimRequestRef.current = true;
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
    const BALL_SPEED = 540;
    const BLOCK_EXTRUDE = 22;
    const ISLAND_THICKNESS = 48;

    const particles: PuffParticle[] = [];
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
    let dpr = Math.min(isOnline ? 1.25 : 2, window.devicePixelRatio || 1);

    const syncSize = () => {
      viewW = Math.max(320, container.clientWidth);
      viewH = Math.max(320, container.clientHeight);
      dpr = Math.min(isOnline ? 1.25 : 2, window.devicePixelRatio || 1);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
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
    let shieldCdMs = 0;
    let shieldActiveMs = 0;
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
        ammo: activeHero.ammoMax,
        maxAmmo: activeHero.ammoMax,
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
        x: ARENA_WIDTH - 230,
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
    let localBalls: SpecialBall[] = [];
    const lastPosMap = new Map<string, { x: number; y: number }>();

    const spawnPuffs = (x: number, y: number, kind: 'snow' | 'cocoa', count = 9) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 145;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 20,
          life: 0.38 + Math.random() * 0.28,
          maxLife: 0.62,
          radius: 8 + Math.random() * 9,
          color: kind === 'snow' ? '#FFFFFF' : '#7D4B2A',
          outline: kind === 'snow' ? '#8AC8F5' : '#432512',
        });
      }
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
      idx: number
    ) => {
      const isGoldGift = idx % 2 === 0;
      const topFill = isGoldGift ? '#FFC42E' : '#96542B';
      const topRim = isGoldGift ? '#FFE57F' : '#BA7242';
      const frontFill = isGoldGift ? '#E88B00' : '#6D3A1A';
      const outline = isGoldGift ? '#8C4E00' : '#3E1F0C';

      // Ground contact shadow
      ctx.fillStyle = 'rgba(20, 48, 86, 0.24)';
      ctx.beginPath();
      ctx.roundRect(obs.x + 5, obs.y + 8, obs.w, obs.h, 8);
      ctx.fill();

      // Front 3D extruded face
      ctx.fillStyle = frontFill;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(obs.x, obs.y + obs.h - BLOCK_EXTRUDE, obs.w, BLOCK_EXTRUDE + 4, [0, 0, 8, 8]);
      ctx.fill();
      ctx.stroke();

      // Raised top face
      const topY = obs.y - BLOCK_EXTRUDE + 4;
      ctx.fillStyle = topFill;
      ctx.beginPath();
      ctx.roundRect(obs.x, topY, obs.w, obs.h, 8);
      ctx.fill();
      ctx.stroke();

      // Glossy bevel inner edge
      ctx.strokeStyle = topRim;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(obs.x + 3, topY + 3, obs.w - 6, obs.h - 6, 6);
      ctx.stroke();

      if (isGoldGift) {
        // Festive ribbon cross & snowflake emblem on gold gift block
        ctx.fillStyle = '#FFE888';
        ctx.globalAlpha = 0.55;
        ctx.fillRect(obs.x + obs.w / 2 - 6, topY + 4, 12, obs.h - 8);
        ctx.fillRect(obs.x + 4, topY + obs.h / 2 - 6, obs.w - 8, 12);
        ctx.globalAlpha = 1;
        // Front face bow dots
        ctx.fillStyle = '#B86400';
        ctx.beginPath();
        ctx.arc(obs.x + obs.w * 0.28, obs.y + obs.h - 8, 3.5, 0, Math.PI * 2);
        ctx.arc(obs.x + obs.w * 0.72, obs.y + obs.h - 8, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Carved cocoa gingerbread 'X' stitch marks
        ctx.strokeStyle = '#4A250E';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        const cx = obs.x + obs.w / 2;
        const cy = topY + obs.h / 2;
        ctx.beginPath();
        ctx.moveTo(cx - 7, cy - 7);
        ctx.lineTo(cx + 7, cy + 7);
        ctx.moveTo(cx + 7, cy - 7);
        ctx.lineTo(cx - 7, cy + 7);
        ctx.stroke();

        // Subtle frosting rivets
        ctx.fillStyle = '#532A10';
        ctx.beginPath();
        ctx.arc(obs.x + 12, obs.y + obs.h - 7, 3, 0, Math.PI * 2);
        ctx.arc(obs.x + obs.w - 12, obs.y + obs.h - 7, 3, 0, Math.PI * 2);
        ctx.fill();
      }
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

    const drawCuteCharacter = (p: SnowballPlayerState, isMe: boolean) => {
      const style = getCharStyle(p, isMe);
      const prev = lastPosMap.get(p.uid);
      const speedEst = prev ? Math.hypot(p.x - prev.x, p.y - prev.y) : 0;
      lastPosMap.set(p.uid, { x: p.x, y: p.y });
      const bob = speedEst > 0.4 ? Math.abs(Math.sin(animTime * 15)) * 5 : Math.sin(animTime * 3.5 + p.x) * 1.4;
      const facingLeft = Math.cos(p.aimAngle) < 0;

      // Ground contact shadow
      ctx.fillStyle = 'rgba(18, 42, 74, 0.28)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 12, PLAYER_R * 0.95, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Aim chevron indicator for local player
      if (isMe) {
        const ax = p.x + Math.cos(p.aimAngle) * 34;
        const ay = p.y + Math.sin(p.aimAngle) * 34;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(p.aimAngle);
        ctx.fillStyle = '#FFE46B';
        ctx.strokeStyle = '#733D00';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-4, -6);
        ctx.lineTo(-1, 0);
        ctx.lineTo(-4, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.x, p.y - bob);
      if (isOnline && p.connected === false) {
        ctx.globalAlpha = 0.45;
      }

      const drawHeroChar = Boolean(p.characterId || (isMe && !isOnline));
      const heroDef = drawHeroChar
        ? getSnowballCharacter(p.characterId || activeHero.id)
        : null;

      // Render every real player with their own distinct hero design & synced effect flags!
      if (heroDef) {
        const visualFlags = isOnline
          ? {
              shieldActive: Boolean(p.effects?.shieldActive || p.effects?.wardActive),
              blazing: Boolean(p.effects?.blazing),
              wingsActive: Boolean(p.effects?.wingsActive),
              healing: Boolean(p.effects?.healing),
              dashing: Boolean(p.effects?.dashing),
              frozen: Boolean(p.effects?.frozen),
              cursed: Boolean(p.effects?.cursed),
              slowed: Boolean(p.effects?.slowed),
            }
          : isMe
            ? {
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
                frozen: (frozenUntil.get(p.uid) ?? 0) > animTime,
                cursed: (cursedUntil.get(p.uid) ?? 0) > animTime,
              }
            : {
                frozen: (frozenUntil.get(p.uid) ?? 0) > animTime,
                cursed: (cursedUntil.get(p.uid) ?? 0) > animTime,
              };
        drawHeroCharacter(ctx, heroDef, p.aimAngle, animTime, speedEst > 0.4, p.ammo, visualFlags);
        if (isOnline && p.effects?.stunned) {
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.arc(0, -18, 22 + Math.sin(animTime * 16) * 2, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        // Cute stubby feet (offline practice bots)
        const stride = speedEst > 0.4 ? Math.sin(animTime * 15) * 5 : 0;
        ctx.fillStyle = style.belly;
        ctx.strokeStyle = '#182436';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(-7, 10 + stride * 0.4, 5.5, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(7, 10 - stride * 0.4, 5.5, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Plump torso
        ctx.fillStyle = style.fur;
        ctx.beginPath();
        ctx.ellipse(0, -1, 15, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Cozy scarf
        ctx.fillStyle = isMe ? '#21A6FF' : p.teamSide === 'b' ? '#FFC83B' : '#FF4D57';
        ctx.beginPath();
        ctx.roundRect(-13, -7, 26, 7, 4);
        ctx.fill();
        ctx.stroke();

        // Big cute round head
        ctx.fillStyle = style.fur;
        ctx.beginPath();
        ctx.arc(0, -18, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Striped ears / bunny ears / antlers / santa hat
        if (style.hat === 'bunny') {
          ctx.fillStyle = style.fur;
          ctx.beginPath();
          ctx.ellipse(-8, -37, 5, 12, -0.18, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(8, -37, 5, 12, 0.18, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (style.hat === 'cat') {
          ctx.fillStyle = style.fur;
          ctx.beginPath();
          ctx.moveTo(-14, -27);
          ctx.lineTo(-12, -41);
          ctx.lineTo(-3, -33);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(14, -27);
          ctx.lineTo(12, -41);
          ctx.lineTo(3, -33);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (style.hat === 'antlers') {
          ctx.strokeStyle = '#6E3E16';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-8, -32);
          ctx.lineTo(-15, -44);
          ctx.moveTo(-12, -38);
          ctx.lineTo(-6, -42);
          ctx.moveTo(8, -32);
          ctx.lineTo(15, -44);
          ctx.moveTo(12, -38);
          ctx.lineTo(6, -42);
          ctx.stroke();
        } else {
          ctx.fillStyle = '#E63946';
          ctx.strokeStyle = '#5E1117';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-15, -28);
          ctx.quadraticCurveTo(0, -49, 16, -28);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(13, -39, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        const eyeOffsetX = facingLeft ? -4 : 4;
        ctx.fillStyle = style.belly;
        ctx.beginPath();
        ctx.ellipse(eyeOffsetX * 0.5, -13, 10, 7.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#182436';
        ctx.beginPath();
        ctx.arc(eyeOffsetX - 4.5, -17, 2.3, 0, Math.PI * 2);
        ctx.arc(eyeOffsetX + 4.5, -17, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(eyeOffsetX - 5.2, -18, 0.9, 0, Math.PI * 2);
        ctx.arc(eyeOffsetX + 3.8, -18, 0.9, 0, Math.PI * 2);
        ctx.fill();

        if (p.ammo > 0) {
          const hx = Math.cos(p.aimAngle) * 19;
          const hy = Math.sin(p.aimAngle) * 12 - 2;
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#2A5585';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hx, hy, 6.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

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

      ctx.restore();

      // Floating Name + Mini Portrait + Thick Outlined HP Bar
      const barW = 54;
      const barX = p.x - barW / 2 + 10;
      const barY = p.y - bob - 56;
      const hpPct = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));

      // Nameplate
      ctx.font = '800 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#0D213F';
      const label =
        isOnline && p.connected === false ? `${p.displayName} (sync)` : p.displayName;
      ctx.strokeText(label, barX, barY - 4);
      ctx.fillStyle = isMe ? '#8EFF69' : p.connected === false ? '#94a3b8' : '#FFE36E';
      ctx.fillText(label, barX, barY - 4);

      // HP Bar Track
      ctx.fillStyle = '#2D1A1A';
      ctx.strokeStyle = '#122238';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, 12, 4);
      ctx.fill();
      ctx.stroke();

      // HP Bar Fill
      ctx.fillStyle = isMe ? '#4CE36B' : '#FF5A5F';
      ctx.beginPath();
      ctx.roundRect(barX + 1.5, barY + 1.5, (barW - 3) * hpPct, 9, 3);
      ctx.fill();

      // HP Number
      ctx.font = '900 9px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#0D1F36';
      ctx.strokeText(String(Math.round(p.hp)), barX + barW / 2, barY + 9);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(String(Math.round(p.hp)), barX + barW / 2, barY + 9);

      // Square Mini Avatar Badge beside HP bar (hero emblem for players, cute head for bots)
      if (p.characterId || (isMe && !isOnline)) {
        const heroBadge = getSnowballCharacter(p.characterId || activeHero.id);
        ctx.save();
        ctx.fillStyle = heroBadge.visual.primaryColor;
        ctx.strokeStyle = heroBadge.visual.accentColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(barX - 24, barY - 12, 22, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.font = '900 11px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(heroBadge.name.slice(0, 1).toUpperCase(), barX - 13, barY + 3);
        ctx.restore();
      } else {
        drawMiniAvatarHead(barX - 24, barY - 12, 22, style);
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
        ctx.arc(p.x, barY - 30 - rise, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = '18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(emote.symbol, p.x, barY - 23 - rise);
        ctx.restore();
      }
    };

    const computeAimAngle = (
      me: SnowballPlayerState | undefined,
      allPlayers: SnowballPlayerState[],
      input: ReturnType<typeof gameInput.getInput>
    ) => {
      // Quick-tap aim lock onto nearest foe
      if (snapAimRequestRef.current && me) {
        snapAimRequestRef.current = false;
        const foes = allPlayers.filter(
          (other) =>
            other.alive &&
            other.uid !== me.uid &&
            !(modeId === 'team-battle' && other.teamSide === me.teamSide)
        );
        if (foes.length > 0) {
          const nearest = [...foes].sort(
            (a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y)
          )[0];
          const a = Math.atan2(nearest.y - me.y, nearest.x - me.x);
          lastAimAngleRef.current = a;
          return a;
        }
      }

      // 1. Explicit virtual aim button drag
      if (input.aimActive && Math.hypot(input.aimX, input.aimY) > 0.15) {
        const a = Math.atan2(input.aimY, input.aimX);
        lastAimAngleRef.current = a;
        return a;
      }

      // 2. Direct mouse/canvas aim transformed into world coordinates
      if (me && mouseScreenRef.current.active) {
        const cam = cameraRef.current;
        const wx = cam.x + (mouseScreenRef.current.x - viewW / 2) / cam.zoom;
        const wy = cam.y + (mouseScreenRef.current.y - viewH / 2) / cam.zoom;
        const a = Math.atan2(wy - me.y, wx - me.x);
        lastAimAngleRef.current = a;
        return a;
      }

      // 3. Smart mobile fallback: auto-aim nearest enemy when firing stationary, else follow movement
      if (me && input.throwBall && Math.hypot(input.moveX, input.moveY) < 0.2) {
        const foes = allPlayers.filter(
          (other) =>
            other.alive &&
            other.uid !== me.uid &&
            !(modeId === 'team-battle' && other.teamSide === me.teamSide)
        );
        if (foes.length > 0) {
          const nearest = [...foes].sort(
            (a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y)
          )[0];
          const a = Math.atan2(nearest.y - me.y, nearest.x - me.x);
          lastAimAngleRef.current = a;
          return a;
        }
      }

      if (Math.hypot(input.moveX, input.moveY) > 0.2) {
        const a = Math.atan2(input.moveY, input.moveX);
        lastAimAngleRef.current = a;
        return a;
      }

      return lastAimAngleRef.current;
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

      // Responsive mobile zoom: characters appear big, chunky & crystal clear on phones!
      const isCompact = viewW < 900 || viewH < 560;
      const targetZoom = isCompact
        ? Math.max(0.95, Math.min(1.42, Math.min(viewW / 490, viewH / 390)))
        : Math.max(0.88, Math.min(1.18, Math.min(viewW / 920, viewH / 560)));

      const cam = cameraRef.current;
      cam.zoom += (targetZoom - cam.zoom) * 0.14;
      const desiredX = isCompact && me ? me.x : ARENA_WIDTH / 2 + ((me?.x ?? ARENA_WIDTH / 2) - ARENA_WIDTH / 2) * 0.3;
      const desiredY = isCompact && me ? me.y : ARENA_HEIGHT / 2 + ((me?.y ?? ARENA_HEIGHT / 2) - ARENA_HEIGHT / 2) * 0.22;
      cam.x += (desiredX - cam.x) * 0.12;
      cam.y += (desiredY - cam.y) * 0.12;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Bright Joyful Sky Background
      const sky = ctx.createLinearGradient(0, 0, 0, viewH);
      sky.addColorStop(0, '#1B9CFF');
      sky.addColorStop(0.55, '#59D2FF');
      sky.addColorStop(1, '#9BE6FF');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, viewW, viewH);

      // Parallax Sky Clouds behind the floating island
      ctx.save();
      for (const c of clouds) {
        const cx = ((c.x + animTime * c.speed) % (ARENA_WIDTH + 520)) - 220;
        const sx = (cx - cam.x * 0.28) * 0.65 + viewW / 2 - 220;
        const sy = (c.y - cam.y * 0.22) * 0.65 + viewH / 2 - 140;
        drawCloud(sx, sy, c.scale);
      }
      ctx.restore();

      // World camera transform
      ctx.translate(viewW / 2, viewH / 2);
      if (shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      }
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      // 2. Floating Island 3D Extruded Underside Cliff
      ctx.fillStyle = 'rgba(8, 72, 130, 0.24)';
      ctx.beginPath();
      ctx.roundRect(-14, 18 + ISLAND_THICKNESS, ARENA_WIDTH + 28, ARENA_HEIGHT + 12, 22);
      ctx.fill();

      ctx.fillStyle = '#B9884A';
      ctx.strokeStyle = '#6A441D';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-6, ISLAND_THICKNESS - 16, ARENA_WIDTH + 12, ARENA_HEIGHT + 22, 18);
      ctx.fill();
      ctx.stroke();

      // 3. Sunlit Gridded Island Top Surface (festive warm snow-cream tiles like screenshot's warm arena!)
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT, 14);
      ctx.clip();

      const TILE = 60;
      for (let gx = 0; gx < ARENA_WIDTH; gx += TILE) {
        for (let gy = 0; gy < ARENA_HEIGHT; gy += TILE) {
          const alt = ((gx / TILE) + (gy / TILE)) % 2 === 0;
          ctx.fillStyle = alt ? '#F7FBFF' : '#EAF5FF';
          ctx.fillRect(gx, gy, TILE, TILE);
          ctx.strokeStyle = 'rgba(104, 168, 224, 0.34)';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(gx, gy, TILE, TILE);
        }
      }

      // Playful golden festive center ribbon line
      ctx.strokeStyle = 'rgba(255, 190, 48, 0.42)';
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 12]);
      ctx.beginPath();
      ctx.moveTo(ARENA_WIDTH / 2, 14);
      ctx.lineTo(ARENA_WIDTH / 2, ARENA_HEIGHT - 14);
      ctx.stroke();
      ctx.setLineDash([]);

      // 4. Sparkling Turquoise Frozen Water / Ice-Pond Refill Zones
      for (const drift of SNOW_DRIFTS) {
        const size = drift.r * 1.95;
        const dx = drift.x - size / 2;
        const dy = drift.y - size / 2;
        ctx.fillStyle = '#25A8F5';
        ctx.beginPath();
        ctx.roundRect(dx, dy, size, size, 12);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.stroke();

        // Inner bright water shimmer lines
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        const wave = Math.sin(animTime * 3 + drift.x) * 4;
        ctx.beginPath();
        ctx.moveTo(dx + 14 + wave, dy + size * 0.32);
        ctx.lineTo(dx + size * 0.62 + wave, dy + size * 0.32);
        ctx.moveTo(dx + size * 0.35 - wave, dy + size * 0.64);
        ctx.lineTo(dx + size - 14 - wave, dy + size * 0.64);
        ctx.stroke();

        ctx.font = '900 10px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#0D4B82';
        ctx.strokeText('REFILL', drift.x, dy + size - 7);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText('REFILL', drift.x, dy + size - 7);
      }

      ctx.restore();

      // Island top lip border
      ctx.strokeStyle = '#6A9ED1';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT, 14);
      ctx.stroke();

      // Decorative evergreen bush tufts around the island edge
      drawBushCluster(38, 38, 4);
      drawBushCluster(ARENA_WIDTH - 122, ARENA_HEIGHT - 36, 4);
      drawBushCluster(42, ARENA_HEIGHT - 38, 3);

      // Cute decorative snow-fort castle accent on top edge
      ctx.save();
      const sx = ARENA_WIDTH / 2 - 22;
      ctx.fillStyle = '#FFC65C';
      ctx.strokeStyle = '#9C5C12';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(sx, 6, 44, 24, 5);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(sx - 6, 0, 14, 28, 3);
      ctx.roundRect(sx + 36, 0, 14, 28, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // 4.5 Active ability zones (Blizzard, Snowstorm, Blazing Storm, Snow Trap, Snowquake)
      for (const z of activeZones) {
        const t = Math.max(0, z.life / Math.max(0.01, z.maxLife));
        ctx.save();
        if (z.kind === 'blazing-storm') {
          ctx.fillStyle = `rgba(249, 115, 22, ${0.24 * t})`;
          ctx.strokeStyle = `rgba(253, 224, 71, ${0.85 * t})`;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (z.kind === 'trap') {
          ctx.fillStyle = 'rgba(45, 212, 191, 0.25)';
          ctx.strokeStyle = '#2dd4bf';
          ctx.lineWidth = 2.6;
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (z.kind === 'quake') {
          ctx.strokeStyle = `rgba(52, 211, 153, ${t})`;
          ctx.lineWidth = 8 * t + 2;
          ctx.beginPath();
          ctx.arc(z.x, z.y, z.r * (1.15 - t * 0.65), 0, Math.PI * 2);
          ctx.stroke();
        } else if (z.kind === 'blast') {
          const rad = z.r * (1.2 - t * 0.72);
          ctx.fillStyle = `rgba(251, 113, 133, ${0.32 * t})`;
          ctx.beginPath();
          ctx.arc(z.x, z.y, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(254, 240, 138, ${0.95 * t})`;
          ctx.lineWidth = 10 * t + 3;
          ctx.beginPath();
          ctx.arc(z.x, z.y, rad, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(96, 165, 250, ${0.24 * t})`;
          ctx.strokeStyle = `rgba(224, 242, 254, ${0.85 * t})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Target Lock Reticle during Target Dash
      if (activeHomingTarget) {
        const locked = players.find((pl) => pl.uid === activeHomingTarget && pl.alive);
        if (locked) {
          ctx.save();
          ctx.translate(locked.x, locked.y);
          ctx.rotate(animTime * 4);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 3.2;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.arc(0, 0, PLAYER_R + 12 + Math.sin(animTime * 18) * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }

      // Portal destination highlight hint when selecting teleport spot
      if (portalModeRef.current !== null) {
        ctx.save();
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 8]);
        ctx.strokeRect(24, 24, ARENA_WIDTH - 48, ARENA_HEIGHT - 48);
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 5. Depth-sorted Blocks + Players + Decoy Clones
      type Drawable = { sortY: number; draw: () => void };
      const drawables: Drawable[] = [];

      SNOW_OBSTACLES.forEach((obs, idx) => {
        drawables.push({
          sortY: obs.y + obs.h,
          draw: () => drawExtrudedBlock(obs, idx),
        });
      });

      for (const cloneRef of activeClones) {
        drawables.push({
          sortY: cloneRef.y + 12,
          draw: () => {
            ctx.save();
            ctx.translate(cloneRef.x, cloneRef.y);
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

      players.forEach((p) => {
        if (!p.alive) return;
        drawables.push({
          sortY: p.y + 12,
          draw: () => drawCuteCharacter(p, p.uid === meUid),
        });
      });

      drawables.sort((a, b) => a.sortY - b.sortY);
      for (const item of drawables) item.draw();

      // 6. Glowing Crescent Throw/Swing Arcs
      for (const arc of slashes) {
        const t = arc.life / arc.maxLife;
        ctx.save();
        ctx.translate(arc.x, arc.y - 6);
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

      // 7. Chunky Cartoon Snowball, Freeze, Inferno & Shooting Blast Projectiles
      for (const b of balls) {
        // Ground shadow
        ctx.fillStyle = 'rgba(20, 50, 90, 0.22)';
        ctx.beginPath();
        ctx.ellipse(b.x, b.y + 12, b.radius * 0.9, 4, 0, 0, Math.PI * 2);
        ctx.fill();

        if (b.kind === 'blast') {
          const ang = Math.atan2(b.vy, b.vx);
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(ang);
          // Elongated glowing energy beam tail
          const grad = ctx.createLinearGradient(-56, 0, 12, 0);
          grad.addColorStop(0, 'rgba(251, 113, 133, 0)');
          grad.addColorStop(0.55, 'rgba(251, 113, 133, 0.72)');
          grad.addColorStop(1, 'rgba(254, 240, 138, 0.95)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(-56, -b.radius * 0.72, 60, b.radius * 1.44, b.radius);
          ctx.fill();
          // Blazing energy core
          ctx.fillStyle = '#fef08a';
          ctx.strokeStyle = '#e11d48';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(0, 0, b.radius + 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(2, -2, b.radius * 0.45, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          continue;
        }

        if (b.kind === 'inferno') {
          ctx.fillStyle = 'rgba(249, 115, 22, 0.52)';
          ctx.beginPath();
          ctx.arc(b.x - b.vx * 0.025, b.y - b.vy * 0.025, b.radius * 1.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f97316';
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.radius + 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          continue;
        }

        if (b.kind === 'freeze') {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.45)';
          ctx.beginPath();
          ctx.arc(b.x - b.vx * 0.025, b.y - b.vy * 0.025, b.radius * 1.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#67e8f9';
          ctx.strokeStyle = '#0e7490';
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.radius + 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          continue;
        }

        // Motion trail puff
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.arc(b.x - b.vx * 0.02, b.y - b.vy * 0.02, b.radius * 0.85, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#1E5285';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius + 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // 7.5 Sky-to-Target Lightning Bolts
      for (const bolt of activeBolts) {
        const alpha = Math.max(0, bolt.life / Math.max(0.01, bolt.maxLife));
        ctx.save();
        ctx.globalAlpha = alpha;
        // Electric impact ring on ground
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 6 * alpha + 2;
        ctx.beginPath();
        ctx.ellipse(bolt.x, bolt.y + 4, 48 * (1.2 - alpha * 0.5), 22 * (1.2 - alpha * 0.5), 0, 0, Math.PI * 2);
        ctx.stroke();
        // Outer golden glow stroke
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 12 * alpha + 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        bolt.segments.forEach((seg, sIdx) => {
          if (sIdx === 0) ctx.moveTo(seg.x, seg.y);
          else ctx.lineTo(seg.x, seg.y);
        });
        ctx.stroke();
        // Crisp bright white lightning core
        ctx.strokeStyle = '#fefce8';
        ctx.lineWidth = 4.5 * alpha + 1.5;
        ctx.stroke();
        ctx.restore();
      }

      if (screenFlash > 0) {
        ctx.save();
        ctx.fillStyle = `rgba(254, 249, 195, ${screenFlash * 0.42})`;
        ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
        ctx.restore();
      }

      // 8. Cartoon Puff Cloud Explosions
      for (const pt of particles) {
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.save();
        ctx.globalAlpha = Math.min(1, alpha * 1.15);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = pt.outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius * (0.55 + alpha * 0.55), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 9. Floating Heal / Status Popups (+10 HP, FREEZE!, etc.)
      for (const pop of popups) {
        const a = Math.max(0, Math.min(1, pop.life / 0.9));
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = '900 14px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#091529';
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const input = gameInput.getInput();
      const isLocallyPaused = pausedRef.current && !isOnline;

      if (!isLocallyPaused) {
        animTime += dt;
        shake = Math.max(0, shake - dt * 20);
        for (let i = particles.length - 1; i >= 0; i--) {
          particles[i].x += particles[i].vx * dt;
          particles[i].y += particles[i].vy * dt;
          particles[i].vx *= 0.94;
          particles[i].vy *= 0.94;
          particles[i].life -= dt;
          if (particles[i].life <= 0) particles.splice(i, 1);
        }
        for (let i = slashes.length - 1; i >= 0; i--) {
          slashes[i].life -= dt;
          if (slashes[i].life <= 0) slashes.splice(i, 1);
        }
        for (let i = emotesRef.current.length - 1; i >= 0; i--) {
          emotesRef.current[i].life -= dt;
          if (emotesRef.current[i].life <= 0) emotesRef.current.splice(i, 1);
        }
      }

      if (isOnline && onOnlineInput && onlineUid) {
        const snap = onlineStateRef.current;
        const me = snap?.players.find((p) => p.uid === onlineUid);
        const myHeroDef = getSnowballCharacter(me?.characterId ?? activeHero.id);
        const aimAngle = computeAimAngle(me, snap?.players ?? [], input);

        // Reset local FX & event dedupe cache cleanly on every fresh match / rematch!
        if (snap?.matchId && snap.matchId !== lastMatchIdRef.current) {
          lastMatchIdRef.current = snap.matchId;
          seenEventIdsRef.current.clear();
          popups.length = 0;
          particles.length = 0;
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

        // Consume server-synced FX events once each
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
            if (ev.sfx === 'throw') sfx.throwBall();
            else if (ev.sfx === 'hit') {
              sfx.hit();
              spawnPuffs(ev.x, ev.y, 'snow', 7);
            } else if (ev.sfx === 'ko') {
              sfx.ko();
              spawnPuffs(ev.x, ev.y, 'cocoa', 11);
            } else if (ev.sfx === 'portal') {
              sfx.portal();
              spawnPuffs(ev.x, ev.y, 'snow', 9);
            } else if (ev.sfx === 'lightning') {
              sfx.lightning();
              spawnPuffs(ev.x, ev.y, 'cocoa', 9);
            } else if (ev.sfx === 'dash') sfx.dash();
            else if (ev.sfx === 'blast') sfx.blast();
            else if (ev.sfx === 'bell') sfx.bell();
            else if (ev.sfx === 'flip') sfx.flip();
            else if (ev.sfx === 'win') sfx.win();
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

        if (now - lastOnlineSend > 45 && !pausedRef.current && snap?.phase !== 'finished') {
          onOnlineInput({
            moveX: input.moveX,
            moveY: input.moveY,
            aimAngle,
            throwBall: input.throwBall,
            reload: input.reload,
          });
          lastOnlineSend = now;
          if (input.throwBall && me && me.ammo > 0) {
            sfx.throwBall();
            slashes.push({ x: me.x, y: me.y, angle: aimAngle, life: 0.18, maxLife: 0.18 });
          }
        }

        if (snap) {
          // The server simulates at 20Hz. Blend player positions between snapshots
          // so the online canvas does not visibly jump on every network update.
          const renderSnapshots = onlineRenderSnapshotsRef.current;
          const previousSnapshot = renderSnapshots.previous;
          const currentSnapshot = renderSnapshots.current;
          const blend = Math.max(0, Math.min(1, (performance.now() - renderSnapshots.receivedAt) / 50));
          const previousPlayersByUid = new Map(
            (previousSnapshot?.matchId === snap.matchId ? previousSnapshot.players : []).map((p) => [p.uid, p] as const)
          );
          const renderPlayers = currentSnapshot?.matchId === snap.matchId
            ? currentSnapshot.players.map((player) => {
                const previous = previousPlayersByUid.get(player.uid);
                if (!previous) return player;
                return {
                  ...player,
                  x: previous.x + (player.x - previous.x) * blend,
                  y: previous.y + (player.y - previous.y) * blend,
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
          shieldActiveMs = Math.max(0, shieldActiveMs - dt * 1000);
          wingsActiveMs = Math.max(0, wingsActiveMs - dt * 1000);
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

          // Handle Frost Shield activation
          if (pendingShieldRef.current) {
            pendingShieldRef.current = false;
            if (shieldOwned && shieldCdMs <= 0 && me.alive) {
              shieldActiveMs = shieldDef.durationMs;
              shieldCdMs = shieldDef.cooldownMs;
              popups.push({ x: me.x, y: me.y - 44, text: 'SHIELD!', color: '#7dd3fc', life: 0.85 });
              sfx.bell();
            }
          }

          const fireAbility = (idx: number, portalTarget?: { x: number; y: number }) => {
            const ab = activeHero.abilities[idx];
            if (!ab || ab.configurable || abilityCdMs[idx] > 0 || !me.alive) return;
            abilityCdMs[idx] = ab.cooldownMs;
            const aim = me.aimAngle;
            sfx.portal();

            switch (ab.id) {
              case 'frost-wings':
                wingsActiveMs = ab.durationMs ?? 3200;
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
                  for (const foe of localPlayers.slice(1)) {
                    if (foe.alive && Math.hypot(foe.x - me.x, foe.y - me.y) <= 130) {
                      slowedUntil.set(foe.uid, animTime + 3.2);
                      foe.hp = Math.max(0, foe.hp - 18);
                      popups.push({ x: foe.x, y: foe.y - 34, text: 'SLOW!', color: '#a5b4fc', life: 0.8 });
                    }
                  }
                }
                break;
              case 'ice-crown':
              case 'frost-shield':
              case 'ice-shield':
                damageWardMs = ab.durationMs ?? 3800;
                popups.push({ x: me.x, y: me.y - 44, text: 'PROTECT!', color: '#67e8f9', life: 0.8 });
                break;
              case 'bee-dash':
                dashActiveMs = ab.durationMs ?? 360;
                dashDir =
                  Math.hypot(input.moveX, input.moveY) > 0.15
                    ? { x: input.moveX, y: input.moveY }
                    : { x: Math.cos(aim), y: Math.sin(aim) };
                break;
              case 'triple-snowball':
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
                shake = 10;
                for (const foe of localPlayers.slice(1)) {
                  const d = Math.hypot(foe.x - me.x, foe.y - me.y);
                  if (foe.alive && d <= 155) {
                    const ang = Math.atan2(foe.y - me.y, foe.x - me.x);
                    foe.x = Math.max(PLAYER_R, Math.min(ARENA_WIDTH - PLAYER_R, foe.x + Math.cos(ang) * 75));
                    foe.y = Math.max(PLAYER_R, Math.min(ARENA_HEIGHT - PLAYER_R, foe.y + Math.sin(ang) * 75));
                    foe.hp = Math.max(0, foe.hp - 20);
                  }
                }
                break;
              case 'ice-barrage':
                for (let k = 0; k < 4; k++) {
                  barrageQueue.push({ timer: k * 0.12, angle: aim + (k - 1.5) * 0.05, speedMul: 1.08 });
                }
                break;
              case 'double-strike':
                barrageQueue.push({ timer: 0, angle: aim, speedMul: 1.15 });
                barrageQueue.push({ timer: 0.14, angle: aim, speedMul: 1.15 });
                break;
              case 'frost-freeze':
                sfx.throwBall();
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
                crushActiveMs = ab.durationMs ?? 1100;
                crushDir =
                  Math.hypot(input.moveX, input.moveY) > 0.15
                    ? { x: input.moveX, y: input.moveY }
                    : { x: Math.cos(aim), y: Math.sin(aim) };
                break;
              case 'portal-blast':
              case 'dark-portal': {
                const tx = Math.max(36, Math.min(ARENA_WIDTH - 36, portalTarget?.x ?? me.x + Math.cos(aim) * 160));
                const ty = Math.max(36, Math.min(ARENA_HEIGHT - 36, portalTarget?.y ?? me.y + Math.sin(aim) * 160));
                spawnPuffs(me.x, me.y, 'snow', 10);
                me.x = tx;
                me.y = ty;
                spawnPuffs(tx, ty, 'cocoa', 12);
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
                  if (foe.alive && Math.hypot(foe.x - tx, foe.y - ty) <= 115) {
                    const ang = Math.atan2(foe.y - ty, foe.x - tx);
                    foe.x = Math.max(PLAYER_R, Math.min(ARENA_WIDTH - PLAYER_R, foe.x + Math.cos(ang) * 58));
                    foe.y = Math.max(PLAYER_R, Math.min(ARENA_HEIGHT - PLAYER_R, foe.y + Math.sin(ang) * 58));
                    foe.hp = Math.max(0, foe.hp - (ab.id === 'portal-blast' ? 28 : 16));
                    popups.push({ x: foe.x, y: foe.y - 36, text: 'BLAST!', color: '#c084fc', life: 0.85 });
                  }
                }
                break;
              }
              case 'snow-clone':
                decoyClone = { x: me.x, y: me.y, life: (ab.durationMs ?? 5500) / 1000 };
                popups.push({ x: me.x, y: me.y - 44, text: 'CLONE!', color: '#c084fc', life: 0.8 });
                break;
              case 'ice-slide':
                slideActiveMs = ab.durationMs ?? 900;
                slideDir =
                  Math.hypot(input.moveX, input.moveY) > 0.15
                    ? { x: input.moveX, y: input.moveY }
                    : { x: Math.cos(aim), y: Math.sin(aim) };
                break;
              case 'healing-snow':
                healingSnowMs = ab.durationMs ?? 4000;
                healingTickAccum = 0;
                popups.push({ x: me.x, y: me.y - 44, text: 'HEALING!', color: '#4ade80', life: 0.9 });
                break;
              case 'devils-curse': {
                const target = [...localPlayers.slice(1)]
                  .filter((f) => f.alive)
                  .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
                if (target) {
                  cursedUntil.set(target.uid, animTime + 4.2);
                  popups.push({ x: target.x, y: target.y - 36, text: 'CURSED!', color: '#ef4444', life: 0.95 });
                }
                break;
              }
              case 'blazing-storm':
                blazingAuraMs = ab.durationMs ?? 2800;
                shake = 12;
                zones.push({ x: me.x, y: me.y, r: 150, kind: 'blazing-storm', ownerUid: me.uid, life: 2.8, maxLife: 2.8 });
                for (const foe of localPlayers.slice(1)) {
                  if (foe.alive && Math.hypot(foe.x - me.x, foe.y - me.y) <= 155) {
                    const ang = Math.atan2(foe.y - me.y, foe.x - me.x);
                    foe.x = Math.max(PLAYER_R, Math.min(ARENA_WIDTH - PLAYER_R, foe.x + Math.cos(ang) * 72));
                    foe.y = Math.max(PLAYER_R, Math.min(ARENA_HEIGHT - PLAYER_R, foe.y + Math.sin(ang) * 72));
                    foe.hp = Math.max(0, foe.hp - 34);
                    popups.push({ x: foe.x, y: foe.y - 36, text: 'BLAZE!', color: '#fb923c', life: 0.9 });
                  }
                }
                break;
              case 'fire-dash':
                fireDashMs = ab.durationMs ?? 650;
                fireDashDir =
                  Math.hypot(input.moveX, input.moveY) > 0.15
                    ? { x: input.moveX, y: input.moveY }
                    : { x: Math.cos(aim), y: Math.sin(aim) };
                break;
              case 'inferno-snowball':
                sfx.throwBall();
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
                  .filter((f) => f.alive)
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
                screenFlash = 1;
                shake = 14;
                sfx.lightning();
                spawnPuffs(tx, ty, 'cocoa', 10);
                if (target) {
                  target.hp = Math.max(0, target.hp - 36);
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
                  .filter((f) => f.alive)
                  .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
                if (target) {
                  homingTargetUid = target.uid;
                  homingDashMs = ab.durationMs ?? 750;
                  sfx.dash();
                  popups.push({ x: me.x, y: me.y - 44, text: 'LOCK ON!', color: '#38bdf8', life: 0.75 });
                } else {
                  dashActiveMs = 360;
                  dashDir = { x: Math.cos(aim), y: Math.sin(aim) };
                }
                break;
              }
              case 'shooting-blast': {
                const nearest = [...localPlayers.slice(1)]
                  .filter((f) => f.alive)
                  .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
                const blastAngle = nearest ? Math.atan2(nearest.y - me.y, nearest.x - me.x) : aim;
                sfx.blast();
                shake = 8;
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
            for (const foe of localPlayers.slice(1)) {
              if (!foe.alive) continue;
              if (Math.hypot(foe.x - z.x, foe.y - z.y) <= z.r) {
                if (z.kind === 'blizzard' || z.kind === 'snowstorm' || z.kind === 'trap') {
                  slowedUntil.set(foe.uid, animTime + 0.5);
                } else if (z.kind === 'blazing-storm') {
                  foe.hp = Math.max(0, foe.hp - 12 * dt);
                }
              }
            }
            if (z.life <= 0) zones.splice(i, 1);
          }

          me.aimAngle = computeAimAngle(me, localPlayers, input);
          if (me.alive) {
            let moveX = input.moveX;
            let moveY = input.moveY;
            let speedMul = activeHero.speedMultiplier * (wingsActiveMs > 0 ? 1.48 : 1);
            if (dashActiveMs > 0) {
              moveX = dashDir.x;
              moveY = dashDir.y;
              speedMul = 2.75;
            } else if (crushActiveMs > 0) {
              moveX = crushDir.x;
              moveY = crushDir.y;
              speedMul = 2.45;
            } else if (slideActiveMs > 0) {
              moveX = slideDir.x;
              moveY = slideDir.y;
              speedMul = 2.15;
            } else if (fireDashMs > 0) {
              moveX = fireDashDir.x;
              moveY = fireDashDir.y;
              speedMul = 2.8;
              spawnPuffs(me.x, me.y, 'cocoa', 1);
            } else if (homingDashMs > 0 && homingTargetUid) {
              const target = localPlayers.find((pl) => pl.uid === homingTargetUid && pl.alive);
              if (target) {
                const ang = Math.atan2(target.y - me.y, target.x - me.x);
                moveX = Math.cos(ang);
                moveY = Math.sin(ang);
                me.aimAngle = ang;
                speedMul = 3.15;
                spawnPuffs(me.x, me.y, 'snow', 1);
              } else {
                homingDashMs = 0;
                homingTargetUid = null;
              }
            }

            const nx = Math.max(PLAYER_R, Math.min(ARENA_WIDTH - PLAYER_R, me.x + moveX * SPEED * speedMul * dt));
            const ny = Math.max(PLAYER_R, Math.min(ARENA_HEIGHT - PLAYER_R, me.y + moveY * SPEED * speedMul * dt));
            if (!SNOW_OBSTACLES.some((o) => circleRectHit(nx, me.y, PLAYER_R, o))) me.x = nx;
            if (!SNOW_OBSTACLES.some((o) => circleRectHit(me.x, ny, PLAYER_R, o))) me.y = ny;

            // Speed Crush & Target Dash knockback collision
            if (crushActiveMs > 0 || homingDashMs > 0) {
              for (const foe of localPlayers.slice(1)) {
                if (foe.alive && Math.hypot(foe.x - me.x, foe.y - me.y) <= PLAYER_R * 2.2) {
                  const ang = Math.atan2(foe.y - me.y, foe.x - me.x);
                  foe.x = Math.max(PLAYER_R, Math.min(ARENA_WIDTH - PLAYER_R, foe.x + Math.cos(ang) * 74));
                  foe.y = Math.max(PLAYER_R, Math.min(ARENA_HEIGHT - PLAYER_R, foe.y + Math.sin(ang) * 74));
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

            if (input.reload) {
              me.ammo = me.maxAmmo;
              spawnPuffs(me.x, me.y, 'snow', 5);
            }
            for (const d of SNOW_DRIFTS) {
              if (Math.hypot(me.x - d.x, me.y - d.y) <= d.r + PLAYER_R) {
                me.ammo = me.maxAmmo;
              }
            }
            if (input.throwBall && throwCooldown <= 0 && me.ammo > 0) {
              throwCooldown = 0.25;
              me.ammo -= 1;
              sfx.throwBall();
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
            }
          }

          // Bots AI
          for (const bot of localPlayers.slice(1)) {
            if (!bot.alive) {
              if (modeId !== 'last-standing') {
                bot.respawnTimer -= dt;
                if (bot.respawnTimer <= 0) {
                  bot.hp = 100;
                  bot.ammo = 6;
                  bot.alive = true;
                  bot.x = bot.teamSide === 'a' ? 110 : ARENA_WIDTH - 110;
                  bot.y = 120 + Math.random() * 320;
                  spawnPuffs(bot.x, bot.y, 'snow', 7);
                }
              }
              continue;
            }
            const isFrozen = (frozenUntil.get(bot.uid) ?? 0) > animTime;
            const isStunned = (stunnedUntil.get(bot.uid) ?? 0) > animTime;
            if (isFrozen || isStunned) continue;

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
            if (!target) continue;

            const dist = Math.hypot(target.x - bot.x, target.y - bot.y);
            bot.aimAngle = Math.atan2(target.y - bot.y, target.x - bot.x) + (Math.random() - 0.5) * 0.04;

            let bx = 0;
            let by = 0;
            if (bot.ammo <= 0) {
              const drift = [...SNOW_DRIFTS].sort(
                (a, b) => Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y)
              )[0];
              bx = (drift.x - bot.x) / Math.max(1, Math.hypot(drift.x - bot.x, drift.y - bot.y));
              by = (drift.y - bot.y) / Math.max(1, Math.hypot(drift.x - bot.x, drift.y - bot.y));
              if (Math.hypot(bot.x - drift.x, bot.y - drift.y) <= drift.r + PLAYER_R) {
                bot.ammo = bot.maxAmmo;
              }
            } else {
              const perpAngle = bot.aimAngle + Math.PI / 2;
              const strafeDir = Math.sin(now * 0.0012 + bot.uid.length) > 0 ? 1 : -1;
              bx = Math.cos(perpAngle) * strafeDir * 0.65 + (dist > 340 ? Math.cos(bot.aimAngle) * 0.5 : 0);
              by = Math.sin(perpAngle) * strafeDir * 0.65 + (dist > 340 ? Math.sin(bot.aimAngle) * 0.5 : 0);
            }

            const botSpeed =
              145 *
              ((cursedUntil.get(bot.uid) ?? 0) > animTime ? 0.52 : 1) *
              ((slowedUntil.get(bot.uid) ?? 0) > animTime ? 0.58 : 1);
            const nbX = Math.max(PLAYER_R, Math.min(ARENA_WIDTH - PLAYER_R, bot.x + bx * botSpeed * dt));
            const nbY = Math.max(PLAYER_R, Math.min(ARENA_HEIGHT - PLAYER_R, bot.y + by * botSpeed * dt));
            if (!SNOW_OBSTACLES.some((o) => circleRectHit(nbX, bot.y, PLAYER_R, o))) bot.x = nbX;
            if (!SNOW_OBSTACLES.some((o) => circleRectHit(bot.x, nbY, PLAYER_R, o))) bot.y = nbY;

            const cd = (botTimers.get(bot.uid) ?? 0.6) - dt;
            if (cd <= 0 && bot.ammo > 0 && dist < 560) {
              botTimers.set(bot.uid, 0.78 + Math.random() * 0.55);
              bot.ammo -= 1;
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
            } else {
              botTimers.set(bot.uid, cd);
            }
          }

          if (!me.alive && modeId !== 'last-standing') {
            me.respawnTimer -= dt;
            if (me.respawnTimer <= 0) {
              me.hp = me.maxHp;
              me.ammo = me.maxAmmo;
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
              spawnPuffs(b.x, b.y, hitObs || b.kind === 'inferno' ? 'cocoa' : 'snow', hitObs ? 7 : 5);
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
                  spawnPuffs(target.x, target.y, 'snow', 8);
                  popups.push({ x: target.x, y: target.y - 38, text: 'BLOCKED', color: '#7dd3fc', life: 0.7 });
                  sfx.flip();
                  break;
                }

                const baseDmg =
                  b.kind === 'blast' ? 38 : b.kind === 'inferno' ? 40 : b.kind === 'freeze' ? 24 : 25;
                const dmg = target.uid === 'you' && damageWardMs > 0 ? Math.round(baseDmg * 0.45) : baseDmg;
                target.hp = Math.max(0, target.hp - dmg);
                if (b.kind === 'freeze') {
                  frozenUntil.set(target.uid, animTime + 3.0);
                  popups.push({ x: target.x, y: target.y - 40, text: 'FROZEN 3s!', color: '#22d3ee', life: 1.0 });
                } else if (b.kind === 'inferno') {
                  zones.push({ x: target.x, y: target.y, r: 80, kind: 'blazing-storm', ownerUid: b.ownerUid, life: 0.65, maxLife: 0.65 });
                  popups.push({ x: target.x, y: target.y - 40, text: 'BOOM!', color: '#fb923c', life: 0.85 });
                } else if (b.kind === 'blast') {
                  zones.push({ x: target.x, y: target.y, r: 105, kind: 'blast', ownerUid: b.ownerUid, life: 0.52, maxLife: 0.52 });
                  const bang = Math.atan2(b.vy, b.vx);
                  target.x = Math.max(PLAYER_R, Math.min(ARENA_WIDTH - PLAYER_R, target.x + Math.cos(bang) * 64));
                  target.y = Math.max(PLAYER_R, Math.min(ARENA_HEIGHT - PLAYER_R, target.y + Math.sin(bang) * 64));
                  popups.push({ x: target.x, y: target.y - 42, text: 'BLAST! -38', color: '#fb7185', life: 0.95 });
                  shake = 12;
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

    rafId = requestAnimationFrame(tick);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(rafId);
    };
  }, [isOnline, onlineUid, onOnlineInput, modeId, localPlayerName, runKey, gameInput, activeHero, shieldOwned, shieldDef]);

  const updatePointerTarget = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseScreenRef.current.x = e.clientX - rect.left;
    mouseScreenRef.current.y = e.clientY - rect.top;
    mouseScreenRef.current.active = true;
  };

  const handleCanvasPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    // Handle Jossy / Kweku / Chris Force Portal destination tap selection (online & offline!)
    if (portalModeRef.current !== null) {
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cam = cameraRef.current;
      const wx = cam.x + (sx - rect.width / 2) / cam.zoom;
      const wy = cam.y + (sy - rect.height / 2) / cam.zoom;
      if (isOnline) {
        const ab = activeHero.abilities[portalModeRef.current];
        if (ab) onOnlineAbilityRef.current?.(ab.id, wx, wy);
      } else {
        pendingPortalTargetRef.current = { idx: portalModeRef.current, x: wx, y: wy };
      }
      setPortalModeAbilityIdx(null);
      return;
    }

    if (canvasPointerIdRef.current !== null) return;
    canvasPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture issues
    }
    updatePointerTarget(e);
    if (e.pointerType === 'mouse') {
      gameInput.setPointerFire(true);
    }
  };

  const handleCanvasPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' || canvasPointerIdRef.current === e.pointerId) {
      updatePointerTarget(e);
    }
  };

  const handleCanvasPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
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

  const timerPct = Math.max(0, Math.min(1, hud.remainingSec / Math.max(1, hud.durationSec)));
  const ammoPct = hud.ammo / Math.max(1, hud.maxAmmo);

  return (
    <MobileGameShell
      title="Snowball Fight Arena"
      subtitle={modeLabel}
      exitLabel="Leave"
      floatingHud
      muted={muted}
      onToggleMute={() => setMuted((m) => !m)}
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

          {/* Segmented Ammo Charge Bar */}
          <div className="flex items-center gap-0.5 pl-1">
            {Array.from({ length: hud.maxAmmo }).map((_, i) => (
              <span
                key={i}
                className={`h-2 w-4 rounded-sm border border-[#0B2040] transition-colors ${
                  i < hud.ammo ? 'bg-gradient-to-b from-[#FFE675] to-[#F0A018]' : 'bg-[rgba(12,30,58,0.65)]'
                }`}
              />
            ))}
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
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          onLostPointerCapture={handleCanvasPointerUp}
          className="w-full h-full block cursor-crosshair touch-none"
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

        {/* Character Special Abilities + Purchasable Frost Shield Dock (Online & Offline!) */}
        {!hud.winner && (() => {
          const hasSkillDrawer = activeHero.abilities.length > 5;
          // Surface up to 3 signature action skills (Lightning / Target Dash / Shooting Blast first, then hero's earliest playable skills)
          const quickIndices: number[] = [];
          if (hasSkillDrawer) {
            for (const prefId of ['lightning-strike', 'target-dash', 'shooting-blast']) {
              const found = activeHero.abilities.findIndex((a) => a.id === prefId && !a.configurable);
              if (found >= 0 && !quickIndices.includes(found) && quickIndices.length < 3) {
                quickIndices.push(found);
              }
            }
            for (let i = 0; i < activeHero.abilities.length && quickIndices.length < 3; i++) {
              if (!activeHero.abilities[i].configurable && !quickIndices.includes(i)) {
                quickIndices.push(i);
              }
            }
          } else {
            activeHero.abilities.forEach((_, i) => quickIndices.push(i));
          }
          const readyTotal = activeHero.abilities.filter((_, i) => hud.abilityReady[i]).length;

          const renderAbilityIcon = (icon: string, ready: boolean, color: string, cls: string) => {
            const style = { color: ready ? color : undefined };
            if (icon === 'flame-storm' || icon === 'inferno') return <Sparkles className={cls} style={style} />;
            if (icon === 'target-dash') return <Crosshair className={cls} style={style} />;
            if (icon === 'blast') return <Flame className={cls} style={style} />;
            return <Zap className={cls} style={style} />;
          };

          const renderSkillButton = (idx: number, compact = false) => {
            const ab = activeHero.abilities[idx];
            if (!ab) return null;
            const prog = hud.abilityProgress[idx] ?? 0;
            const ready = hud.abilityReady[idx] ?? false;
            const isSelectedPortal = portalModeAbilityIdx === idx;
            const sizeCls = compact || isShortLandscape ? 'w-10 h-10' : 'w-11 h-11 sm:w-12 sm:h-12';
            const iconCls = compact || isShortLandscape ? 'w-3.5 h-3.5' : 'w-4 h-4';
            return (
              <button
                key={ab.id}
                type="button"
                disabled={ab.configurable}
                onClick={() => {
                  handleTriggerAbility(idx);
                  if (skillsDrawerOpen && ab.targetType !== 'portal') setSkillsDrawerOpen(false);
                }}
                aria-label={ab.name}
                title={ab.name}
                className={`relative rounded-2xl border-2 flex flex-col items-center justify-center shrink-0 transition-transform active:scale-95 ${sizeCls} ${
                  ab.configurable
                    ? 'bg-[#1e293b]/80 border-slate-500/60 text-slate-400 cursor-not-allowed'
                    : isSelectedPortal
                      ? 'bg-[#581c87] border-[#f0abfc] text-white scale-105'
                      : ready
                        ? 'bg-[#0f2547]/95 text-white shadow-lg'
                        : 'bg-[#091529]/85 text-slate-300'
                }`}
                style={{ borderColor: isSelectedPortal ? '#f0abfc' : ready ? ab.color : 'rgba(255,255,255,0.22)' }}
              >
                {!ab.configurable && (
                  <svg viewBox="0 0 44 44" className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none">
                    <circle cx="22" cy="22" r="19" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2.5" />
                    <circle
                      cx="22"
                      cy="22"
                      r="19"
                      fill="none"
                      stroke={ab.color}
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 19}
                      strokeDashoffset={2 * Math.PI * 19 * (1 - prog)}
                    />
                  </svg>
                )}
                {ab.configurable ? (
                  <Lock className={iconCls} />
                ) : (
                  renderAbilityIcon(ab.icon, ready, ab.color, iconCls)
                )}
                <span className="text-[6.2px] font-black uppercase leading-none mt-0.5 tracking-tight">
                  {ab.shortLabel}
                </span>
              </button>
            );
          };

          const drawerColsCls =
            activeHero.abilities.length > 10
              ? 'grid-cols-6 sm:grid-cols-7'
              : 'grid-cols-4 sm:grid-cols-5';
          const drawerWidthCls =
            activeHero.abilities.length > 10 ? 'sm:w-[430px]' : 'sm:w-[300px]';

          return (
            <>
              {/* Expandable All Skills Grid Drawer (for heroes with 7+ skills including Chris Force!) */}
              {hasSkillDrawer && skillsDrawerOpen && (
                <div className={`pointer-events-auto fixed inset-x-3 sm:inset-x-auto sm:right-6 top-14 sm:top-16 z-40 ${drawerWidthCls} max-h-[58vh] rounded-3xl bg-[rgba(9,21,41,0.96)] border-2 border-[#facc15]/60 p-3 shadow-[0_14px_40px_rgba(0,0,0,0.65)] flex flex-col gap-2`}>
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[#fde047]">
                      {activeHero.name} · All Skills ({readyTotal}/{activeHero.abilities.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setSkillsDrawerOpen(false)}
                      aria-label="Close all skills"
                      className="w-7 h-7 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className={`grid ${drawerColsCls} gap-1.5 justify-items-center overflow-y-auto pr-0.5 pb-1`}>
                    {activeHero.abilities.map((_, idx) => renderSkillButton(idx, true))}
                  </div>
                </div>
              )}

              <div
                className={`pointer-events-auto absolute z-30 flex items-center gap-1.5 ${
                  isShortLandscape
                    ? 'bottom-[156px] right-3'
                    : 'bottom-[174px] sm:bottom-[190px] right-3 sm:right-6'
                }`}
              >
                {hasSkillDrawer && (
                  <button
                    type="button"
                    onClick={() => setSkillsDrawerOpen((v) => !v)}
                    aria-label="Toggle all skills"
                    className={`relative rounded-2xl border-2 flex flex-col items-center justify-center shrink-0 transition-transform active:scale-95 ${
                      isShortLandscape ? 'w-10 h-10' : 'w-11 h-11 sm:w-12 sm:h-12'
                    } ${
                      skillsDrawerOpen
                        ? 'bg-[#b45309] border-[#fde047] text-white'
                        : 'bg-[#0f2547]/95 border-[#facc15] text-[#fde047]'
                    }`}
                  >
                    <Grid2x2 className={isShortLandscape ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
                    <span className="text-[6.2px] font-black uppercase leading-none mt-0.5">
                      ALL {readyTotal}
                    </span>
                  </button>
                )}

                {quickIndices.map((idx) => renderSkillButton(idx))}

                {/* Purchasable Frost Shield Slot */}
                <button
                  type="button"
                  disabled={!effectiveShieldOwned}
                  onClick={handleTriggerShield}
                  aria-label="Frost Shield"
                  className={`relative rounded-2xl border-2 flex flex-col items-center justify-center shrink-0 transition-transform active:scale-95 ${
                    isShortLandscape ? 'w-10 h-10' : 'w-11 h-11 sm:w-12 sm:h-12'
                  } ${
                    !effectiveShieldOwned
                      ? 'bg-[#0f172a]/80 border-slate-600/60 text-slate-400 cursor-not-allowed'
                      : hud.shieldActive
                        ? 'bg-[#0284c7] border-[#e0f2fe] text-white'
                        : hud.shieldCooldownSec === 0
                          ? 'bg-[#0c4a6e]/95 border-[#38bdf8] text-[#7dd3fc]'
                          : 'bg-[#091529]/85 border-white/20 text-slate-300'
                  }`}
                >
                  {effectiveShieldOwned ? (
                    <Shield className={isShortLandscape ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
                  ) : (
                    <Lock className={isShortLandscape ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
                  )}
                  <span className="text-[6.2px] font-black uppercase leading-none mt-0.5">
                    {!effectiveShieldOwned ? 'SHOP' : hud.shieldCooldownSec > 0 ? `${hud.shieldCooldownSec}s` : 'SHIELD'}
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
              {/* Secondary Sky-Blue Aim Button (right-middle, draggable 360° or tap to snap-lock foe) */}
              <div className="absolute right-0 top-1">
                <VirtualJoystick
                  variant="aim-button"
                  accent="sky"
                  size={84}
                  knobSize={64}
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

              {/* Lower-Right Purple Ringed REFILL Button with live Ammo Count */}
              <div className="absolute right-2 bottom-0">
                <ActionButton
                  variant="purple"
                  size="md"
                  centerValue={hud.ammo}
                  ringProgress={ammoPct}
                  ringColor={hud.ammo === 0 ? '#FFE46B' : '#E2A4FF'}
                  highlight={hud.ammo === 0}
                  disabled={paused}
                  onPressStart={handleReloadStart}
                  onPressEnd={handleReloadEnd}
                />
              </div>
            </div>
          </div>
        )}

        {/* Complete Multiplayer & Solo Match-End Screen */}
        {hud.winner && (() => {
          const isDraw = hud.winnerKind === 'draw';
          const isTeamWin = hud.winnerKind === 'team';
          const myUidKey = isOnline && onlineUid ? onlineUid : 'you';
          const meRow = hud.scoreboard.find((r) => r.uid === myUidKey);
          const iWon = isDraw
            ? false
            : isTeamWin
              ? Boolean(meRow && meRow.team === hud.winnerTeam)
              : hud.winnerUid === myUidKey;

          return (
            <div className="absolute inset-0 z-40 bg-[rgba(6,18,40,0.78)] flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
              <div className="max-w-md w-full party-card rounded-[30px] p-5 sm:p-6 text-center space-y-4 my-auto shadow-[0_24px_60px_rgba(0,0,0,0.55)]">
                {/* Match Victory / Draw Badge */}
                <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#1C66BD] border-2 border-[#0B2852] text-[#FFE46B] text-[10px] font-black uppercase tracking-[0.18em]">
                  {isDraw ? (
                    <Users className="w-3.5 h-3.5" />
                  ) : (
                    <Trophy className="w-3.5 h-3.5" />
                  )}
                  {isDraw ? 'Match Draw' : isTeamWin ? 'Team Victory' : 'Match Complete'}
                </div>

                {/* Winner Headline */}
                <div className="space-y-1">
                  <h3 className="font-display text-3xl sm:text-4xl font-bold text-[#102B54] leading-tight">
                    {hud.winner}
                  </h3>
                  {!isDraw && (
                    <p
                      className={`text-xs font-black uppercase tracking-wider ${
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

                {hud.coinsEarned > 0 && (
                  <p className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fef3c7] border border-[#f59e0b] text-xs font-black text-[#92400e]">
                    <Star className="w-3.5 h-3.5 fill-current" />
                    +{hud.coinsEarned} Coins Earned!
                  </p>
                )}

                {/* Ranked Scoreboard with Heroes, Teams, Scores & KOs */}
                <div className="space-y-1.5 text-left bg-[#DCEEFF] border-2 border-[#163A6B]/25 rounded-2xl p-2.5 max-h-[40vh] overflow-y-auto">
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
                        className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 border ${
                          isWinnerRow
                            ? 'bg-[#fef9c3] border-[#eab308]'
                            : isMeRow
                              ? 'bg-white border-[#38bdf8]'
                              : 'bg-white/75 border-[#163A6B]/12'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-lg text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums ${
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
                              className="!w-8 !h-8 shrink-0 border-[#163A6B]/30"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-black text-[#0F2A52] truncate max-w-[115px] sm:max-w-[140px]">
                                {row.name}
                              </span>
                              {isMeRow && (
                                <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-[#0284c7] text-white">
                                  You
                                </span>
                              )}
                              {isWinnerRow && (
                                <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-[#ca8a04] text-white">
                                  Win
                                </span>
                              )}
                              {isOnline && row.connected === false && (
                                <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-[#64748b] text-white">
                                  Off
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#475569]">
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
                          <p className="text-xs font-black text-[#C86E00] leading-tight">
                            {row.score} pts
                          </p>
                          <p className="text-[10px] font-bold text-[#475569] leading-tight">
                            {row.ko} KO
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Action Buttons: Play Again, Back to Lobby, Leave Game */}
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sfx.portal();
                      if (isOnline) onPlayAgain?.();
                      else handleRestart();
                    }}
                    className="game-btn-gold w-full py-3 rounded-2xl border-[3px] border-[#6E3B00] inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-black uppercase tracking-wider"
                  >
                    <RotateCcw className="w-4 h-4" />
                    {isOnline && !isHost ? 'Ready for Rematch' : 'Play Again'}
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    {isOnline && onBackToLobby && (
                      <button
                        type="button"
                        onClick={() => {
                          sfx.click();
                          onBackToLobby();
                        }}
                        className="game-btn-blue py-2.5 px-3 rounded-2xl border-2 border-[#0b2852] inline-flex items-center justify-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-white"
                      >
                        <Users className="w-3.5 h-3.5" />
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
                      className={`game-btn-slate py-2.5 px-3 rounded-2xl border-2 border-[#0f2947] inline-flex items-center justify-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-white ${
                        !(isOnline && onBackToLobby) ? 'col-span-2' : ''
                      }`}
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Leave Game
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
        {/* Portrait Phone Rotate-to-Landscape Overlay */}
        {isPortraitMobile && !dismissedRotatePrompt && (
          <div className="fixed inset-0 z-50 bg-[#061224]/95 flex flex-col items-center justify-center p-6 text-center gap-5">
            <div className="relative w-20 h-20 rounded-3xl bg-[#0e2a50] border-2 border-[#7dd3fc] flex items-center justify-center shadow-[0_0_28px_rgba(56,189,248,0.35)]">
              <Smartphone className="w-10 h-10 text-[#bfe7ff] rotate-90 transition-transform" />
              <RotateCw className="w-5 h-5 text-[#FFD859] absolute -top-2 -right-2 bg-[#061224] rounded-full p-0.5" />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <h3 className="font-display text-3xl font-bold text-[#FFD859] game-title-shadow">
                Rotate Your Phone
              </h3>
              <p className="text-xs font-bold text-[#C7D2E2]">
                Snowball Fight Arena plays in landscape mode for wider visibility and smoother dual-thumb controls.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 w-full max-w-[240px]">
              <button
                type="button"
                onClick={() => {
                  attemptLandscapeLock();
                  sfx.click();
                }}
                className="game-btn-blue w-full py-3 rounded-2xl border-2 border-[#93c5fd] text-xs font-black uppercase tracking-wider text-white inline-flex items-center justify-center gap-2"
              >
                <RotateCw className="w-4 h-4" />
                Switch to Landscape
              </button>
              <button
                type="button"
                onClick={() => setDismissedRotatePrompt(true)}
                className="py-2 rounded-xl text-[11px] font-black uppercase tracking-wider text-[#94a3b8] hover:text-white"
              >
                Continue Anyway
              </button>
            </div>
          </div>
        )}
      </div>
    </MobileGameShell>
  );
}
