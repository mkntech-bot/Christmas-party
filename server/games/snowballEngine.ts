import crypto from 'node:crypto';
import type { RoomSnapshot } from '../../shared/types.ts';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BLADE_WINGS_DAMAGE,
  BLADE_WINGS_RADIUS,
  BLADE_WINGS_TICK_MS,
  SNOW_DRIFTS,
  SNOW_OBSTACLES,
  SNOWBALL_RELOAD_DURATION_MS,
  type SnowballCloneState,
  type SnowballEventPopup,
  type SnowballLightningBoltState,
  type SnowballMatchSnapshot,
  type SnowballPlayerEffects,
  type SnowballPlayerState,
  type SnowballProjectile,
  type SnowballTickSnapshot,
  type SnowballZoneState,
} from '../../shared/snowball.ts';
import {
  SNOWBALL_SHOP_ITEMS,
  getSnowballCharacter,
  type SnowballCharacterDef,
} from '../../shared/snowballCharacters.ts';

interface PlayerRuntime {
  state: SnowballPlayerState;
  hero: SnowballCharacterDef;
  moveX: number;
  moveY: number;
  aimAngle: number;
  throwCooldown: number;
  reloadRemainingMs: number;
  abilityCooldownsMs: number[];
  shieldCooldownMs: number;
  shieldActiveMs: number;
  shieldHitsLeft: number;
  wardActiveMs: number;
  wingsActiveMs: number;
  wingsTickMs: number;
  dashActiveMs: number;
  dashDir: { x: number; y: number };
  crushActiveMs: number;
  crushDir: { x: number; y: number };
  slideActiveMs: number;
  slideDir: { x: number; y: number };
  fireDashMs: number;
  fireDashDir: { x: number; y: number };
  homingDashMs: number;
  homingTargetUid: string | null;
  healingSnowMs: number;
  healingTickAccum: number;
  blazingAuraMs: number;
  frozenMs: number;
  stunnedMs: number;
  cursedMs: number;
  slowedMs: number;
  barrageQueue: { timer: number; angle: number; speedMul: number }[];
}

const MATCH_DURATION_MS = 90_000;
const PLAYER_RADIUS = 19;
const PLAYER_SPEED = 240;
const BALL_SPEED = 720;
const TICK_MS = 50; // 20Hz authoritative simulation
const EVENT_TTL_MS = 900;

const SHIELD_DEF = SNOWBALL_SHOP_ITEMS[0];

function circleIntersectsRect(
  cx: number,
  cy: number,
  r: number,
  rect: { x: number; y: number; w: number; h: number }
): boolean {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= r * r;
}

function clampArenaPos(x: number, y: number, margin = PLAYER_RADIUS + 4): { x: number; y: number } {
  let cx = Math.max(margin, Math.min(ARENA_WIDTH - margin, Number.isFinite(x) ? x : ARENA_WIDTH / 2));
  let cy = Math.max(margin, Math.min(ARENA_HEIGHT - margin, Number.isFinite(y) ? y : ARENA_HEIGHT / 2));
  // Nudge out of solid snow-fort obstacles so portal teleports never trap a player inside a block
  for (const obs of SNOW_OBSTACLES) {
    if (circleIntersectsRect(cx, cy, PLAYER_RADIUS, obs)) {
      const leftDist = Math.abs(cx - obs.x);
      const rightDist = Math.abs(obs.x + obs.w - cx);
      const topDist = Math.abs(cy - obs.y);
      const bottomDist = Math.abs(obs.y + obs.h - cy);
      const m = Math.min(leftDist, rightDist, topDist, bottomDist);
      if (m === leftDist) cx = obs.x - PLAYER_RADIUS - 2;
      else if (m === rightDist) cx = obs.x + obs.w + PLAYER_RADIUS + 2;
      else if (m === topDist) cy = obs.y - PLAYER_RADIUS - 2;
      else cy = obs.y + obs.h + PLAYER_RADIUS + 2;
      cx = Math.max(margin, Math.min(ARENA_WIDTH - margin, cx));
      cy = Math.max(margin, Math.min(ARENA_HEIGHT - margin, cy));
    }
  }
  return { x: cx, y: cy };
}

export class SnowballArenaEngine {
  private readonly matchId: string;
  private runtimes = new Map<string, PlayerRuntime>();
  private projectiles: SnowballProjectile[] = [];
  private zones: SnowballZoneState[] = [];
  private lightningBolts: SnowballLightningBoltState[] = [];
  private clones: SnowballCloneState[] = [];
  private events: { event: SnowballEventPopup; expiresAt: number }[] = [];
  private nextId = 1;
  private remainingMs = MATCH_DURATION_MS;
  private phase: 'active' | 'finished' = 'active';
  private winnerLabel: string | null = null;
  private winnerKind: 'player' | 'team' | 'draw' | null = null;
  private winnerUid: string | null = null;
  private winnerTeam: 'a' | 'b' | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private mode: string;
  private onTick: (snapshot: SnowballMatchSnapshot) => void;
  private onFinished: (snapshot: SnowballMatchSnapshot) => void;
  private onCompactTick?: (tick: SnowballTickSnapshot) => void;

  constructor(
    room: RoomSnapshot,
    onTick: (snapshot: SnowballMatchSnapshot) => void,
    onFinished: (snapshot: SnowballMatchSnapshot) => void,
    shieldConfigByUid?: Map<string, boolean | number>,
    onCompactTick?: (tick: SnowballTickSnapshot) => void
  ) {
    this.matchId = crypto.randomUUID();
    this.mode = room.mode;
    this.onTick = onTick;
    this.onFinished = onFinished;
    this.onCompactTick = onCompactTick;

    room.players.forEach((p, idx) => {
      const hero = getSnowballCharacter(p.characterId);
      const spawn = this.getSpawn(p.teamSide, idx);
      const aimAngle = spawn.x < ARENA_WIDTH / 2 ? 0 : Math.PI;
      const rawShield = shieldConfigByUid?.get(p.uid);
      const initialShieldCount =
        typeof rawShield === 'number'
          ? Math.max(0, Math.min(999, Math.floor(rawShield)))
          : rawShield
            ? 1
            : 0;
      const runtime: PlayerRuntime = {
        state: {
          uid: p.uid,
          displayName: p.displayName,
          characterId: hero.id,
          teamSide: p.teamSide,
          connected: p.connected,
          shieldOwned: initialShieldCount > 0,
          shieldCount: initialShieldCount,
          x: spawn.x,
          y: spawn.y,
          vx: 0,
          vy: 0,
          aimAngle,
          hp: hero.maxHp,
          maxHp: hero.maxHp,
          ammo: 15,
          maxAmmo: 15,
          score: 0,
          eliminations: 0,
          alive: true,
          reloading: false,
          reloadRemainingMs: 0,
          reloadDurationMs: SNOWBALL_RELOAD_DURATION_MS,
          respawnTimer: 0,
        },
        hero,
        moveX: 0,
        moveY: 0,
        aimAngle,
        throwCooldown: 0,
        reloadRemainingMs: 0,
        // Match offline behavior: chargeBased abilities start on full cooldown and auto-charge
        abilityCooldownsMs: hero.abilities.map((a) => (a.chargeBased ? a.cooldownMs : 0)),
        shieldCooldownMs: 0,
        shieldActiveMs: 0,
        shieldHitsLeft: 0,
        wardActiveMs: 0,
        wingsActiveMs: 0,
        wingsTickMs: 0,
        dashActiveMs: 0,
        dashDir: { x: 1, y: 0 },
        crushActiveMs: 0,
        crushDir: { x: 1, y: 0 },
        slideActiveMs: 0,
        slideDir: { x: 1, y: 0 },
        fireDashMs: 0,
        fireDashDir: { x: 1, y: 0 },
        homingDashMs: 0,
        homingTargetUid: null,
        healingSnowMs: 0,
        healingTickAccum: 0,
        blazingAuraMs: 0,
        frozenMs: 0,
        stunnedMs: 0,
        cursedMs: 0,
        slowedMs: 0,
        barrageQueue: [],
      };
      this.runtimes.set(p.uid, runtime);
    });

    this.timer = setInterval(() => this.step(TICK_MS / 1000), TICK_MS);
  }

  private getSpawn(teamSide: 'none' | 'a' | 'b', idx: number) {
    if (teamSide === 'a') {
      return { x: 86, y: 120 + (idx % 4) * 105 };
    }
    if (teamSide === 'b') {
      return { x: ARENA_WIDTH - 86, y: 120 + (idx % 4) * 105 };
    }
    const angles = [0, Math.PI, Math.PI / 2, (3 * Math.PI) / 2, 0.7, 2.4, 3.8, 5.5];
    const angle = angles[idx % angles.length];
    return {
      x: ARENA_WIDTH / 2 + Math.cos(angle) * 340,
      y: ARENA_HEIGHT / 2 + Math.sin(angle) * 190,
    };
  }

  private isEnemy(attacker: PlayerRuntime, target: PlayerRuntime): boolean {
    if (attacker.state.uid === target.state.uid) return false;
    if (
      this.mode === 'team-battle' &&
      attacker.state.teamSide !== 'none' &&
      attacker.state.teamSide === target.state.teamSide
    ) {
      return false;
    }
    return true;
  }

  private findNearestAliveEnemy(rt: PlayerRuntime): PlayerRuntime | null {
    let best: PlayerRuntime | null = null;
    let bestDist = Infinity;
    for (const other of this.runtimes.values()) {
      if (!other.state.alive || !other.state.connected || !this.isEnemy(rt, other)) continue;
      const d = Math.hypot(other.state.x - rt.state.x, other.state.y - rt.state.y);
      if (d < bestDist) {
        bestDist = d;
        best = other;
      }
    }
    return best;
  }

  private emitEvent(
    x: number,
    y: number,
    text: string,
    color: string,
    sfx?: SnowballEventPopup['sfx'],
    extra?: { flash?: boolean; shake?: number; shieldConsumed?: { uid: string; remaining: number } }
  ) {
    this.events.push({
      event: {
        id: this.nextId++,
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        text,
        color,
        ...(sfx ? { sfx } : {}),
        ...(extra?.flash ? { flash: extra.flash } : {}),
        ...(typeof extra?.shake === 'number' ? { shake: extra.shake } : {}),
        ...(extra?.shieldConsumed ? { shieldConsumed: extra.shieldConsumed } : {}),
      },
      expiresAt: Date.now() + EVENT_TTL_MS,
    });
    if (this.events.length > 24) {
      this.events.splice(0, this.events.length - 24);
    }
  }

  private damageTarget(
    attacker: PlayerRuntime | undefined,
    target: PlayerRuntime,
    baseDamage: number,
    opts?: { scoreOnHit?: number; healAttacker?: number; knockoutBonus?: number; ignoreShield?: boolean }
  ): boolean {
    if (!target.state.alive) return false;

    if (!opts?.ignoreShield && target.shieldActiveMs > 0) {
      target.shieldHitsLeft = Math.max(0, target.shieldHitsLeft - 1);
      if (target.shieldHitsLeft <= 0) {
        target.shieldActiveMs = 0;
        this.emitEvent(target.state.x, target.state.y - 40, 'SHIELD BROKEN!', '#93c5fd', 'shield_break');
      } else {
        this.emitEvent(target.state.x, target.state.y - 38, `BLOCKED (${target.shieldHitsLeft})`, '#7dd3fc', 'flip');
      }
      return false;
    }

    const dmg = target.wardActiveMs > 0 ? Math.round(baseDamage * 0.45) : baseDamage;
    target.state.hp = Math.max(0, target.state.hp - dmg);

    if (attacker) {
      attacker.state.score += opts?.scoreOnHit ?? 10;
      if (opts?.healAttacker && attacker.state.alive && attacker.state.hp < attacker.state.maxHp) {
        attacker.state.hp = Math.min(attacker.state.maxHp, attacker.state.hp + opts.healAttacker);
        this.emitEvent(attacker.state.x, attacker.state.y - 44, `+${opts.healAttacker} HP`, '#4ade80');
      }
    }

    if (target.state.hp <= 0) {
      target.state.alive = false;
      target.state.respawnTimer = 2.5;
      target.barrageQueue = [];
      target.homingDashMs = 0;
      target.homingTargetUid = null;
      if (attacker) {
        attacker.state.score += opts?.knockoutBonus ?? 40;
        attacker.state.eliminations += 1;
      }
      this.emitEvent(target.state.x, target.state.y - 46, 'KO!', '#fde047', 'ko', { shake: 10 });
    }
    return true;
  }

  private resetPlayerStatusesOnRespawn(rt: PlayerRuntime) {
    rt.frozenMs = 0;
    rt.stunnedMs = 0;
    rt.cursedMs = 0;
    rt.slowedMs = 0;
    rt.dashActiveMs = 0;
    rt.crushActiveMs = 0;
    rt.slideActiveMs = 0;
    rt.fireDashMs = 0;
    rt.homingDashMs = 0;
    rt.homingTargetUid = null;
    rt.blazingAuraMs = 0;
    rt.healingSnowMs = 0;
    rt.wardActiveMs = 0;
    rt.wingsActiveMs = 0;
    rt.wingsTickMs = 0;
    rt.shieldActiveMs = 0;
    rt.shieldHitsLeft = 0;
    rt.reloadRemainingMs = 0;
    rt.state.reloading = false;
    rt.state.reloadRemainingMs = 0;
    rt.barrageQueue = [];
  }

  public setPlayerConnection(uid: string, connected: boolean) {
    const rt = this.runtimes.get(uid);
    if (!rt) return;
    rt.state.connected = connected;
    if (!connected) {
      rt.moveX = 0;
      rt.moveY = 0;
    }
  }

  public removePlayer(uid: string) {
    this.runtimes.delete(uid);
    this.clones = this.clones.filter((c) => c.ownerUid !== uid);
    if (this.phase !== 'active') return;
    if (this.runtimes.size === 0) {
      this.stop();
      return;
    }
    if (this.runtimes.size === 1) {
      const only = [...this.runtimes.values()][0];
      this.finishMatch(`${only.state.displayName} wins`, 'player', only.state.uid, null);
    }
  }

  public applyInput(
    uid: string,
    payload: { moveX: number; moveY: number; aimAngle: number; throwBall?: boolean; reload?: boolean }
  ) {
    const rt = this.runtimes.get(uid);
    if (!rt || this.phase !== 'active' || !rt.state.connected) return;

    const mx = Math.max(-1, Math.min(1, Number.isFinite(payload.moveX) ? payload.moveX : 0));
    const my = Math.max(-1, Math.min(1, Number.isFinite(payload.moveY) ? payload.moveY : 0));
    const len = Math.hypot(mx, my);
    rt.moveX = len > 1 ? mx / len : mx;
    rt.moveY = len > 1 ? my / len : my;
    if (Number.isFinite(payload.aimAngle)) {
      rt.aimAngle = Math.atan2(Math.sin(payload.aimAngle), Math.cos(payload.aimAngle));
    }
    rt.state.aimAngle = rt.aimAngle;

    if (!rt.state.alive || rt.frozenMs > 0 || rt.stunnedMs > 0) return;

    if (payload.reload && !rt.state.reloading && rt.state.ammo < rt.state.maxAmmo) {
      // Timed reload prevents instant-refill spam and duplicate reload triggers
      rt.state.reloading = true;
      rt.reloadRemainingMs = SNOWBALL_RELOAD_DURATION_MS;
      rt.state.reloadRemainingMs = SNOWBALL_RELOAD_DURATION_MS;
    }

    if (payload.throwBall && !rt.state.reloading && rt.throwCooldown <= 0 && rt.state.ammo > 0) {
      rt.throwCooldown = 0.12;
      rt.state.ammo -= 1;
      this.projectiles.push({
        id: this.nextId++,
        ownerUid: uid,
        teamSide: rt.state.teamSide,
        x: rt.state.x + Math.cos(rt.aimAngle) * (PLAYER_RADIUS + 8),
        y: rt.state.y + Math.sin(rt.aimAngle) * (PLAYER_RADIUS + 8),
        vx: Math.cos(rt.aimAngle) * BALL_SPEED,
        vy: Math.sin(rt.aimAngle) * BALL_SPEED,
        radius: 7.5,
        ttl: 1.5,
        kind: 'normal',
      });
      this.emitEvent(rt.state.x, rt.state.y, '', '#ffffff', 'throw');
      // Auto-start reload immediately when the last snowball is thrown
      if (rt.state.ammo <= 0) {
        rt.state.ammo = 0;
        rt.state.reloading = true;
        rt.reloadRemainingMs = SNOWBALL_RELOAD_DURATION_MS;
        rt.state.reloadRemainingMs = SNOWBALL_RELOAD_DURATION_MS;
      }
    }
  }

  public applyShield(uid: string): boolean {
    const rt = this.runtimes.get(uid);
    if (!rt || this.phase !== 'active' || !rt.state.connected || !rt.state.alive) return false;
    const count = rt.state.shieldCount ?? (rt.state.shieldOwned ? 1 : 0);
    if (count <= 0) return false;
    if (rt.frozenMs > 0 || rt.stunnedMs > 0) return false;
    if (rt.shieldCooldownMs > 0 || rt.shieldActiveMs > 0) return false;

    const remaining = Math.max(0, count - 1);
    rt.state.shieldCount = remaining;
    rt.state.shieldOwned = remaining > 0;
    rt.shieldActiveMs = SHIELD_DEF.durationMs;
    rt.shieldHitsLeft = 4;
    rt.shieldCooldownMs = SHIELD_DEF.cooldownMs;
    this.emitEvent(rt.state.x, rt.state.y - 44, 'SHIELD!', '#7dd3fc', 'bell', {
      shieldConsumed: { uid, remaining },
    });
    return true;
  }

  public applyAbility(uid: string, abilityId: string, targetX?: number, targetY?: number): boolean {
    const rt = this.runtimes.get(uid);
    if (!rt || this.phase !== 'active' || !rt.state.connected || !rt.state.alive) return false;
    if (rt.frozenMs > 0 || rt.stunnedMs > 0) return false;

    const abIdx = rt.hero.abilities.findIndex((a) => a.id === abilityId);
    if (abIdx < 0) return false;
    const ab = rt.hero.abilities[abIdx];
    if (ab.configurable) return false;
    if ((rt.abilityCooldownsMs[abIdx] ?? 0) > 0) return false;

    rt.abilityCooldownsMs[abIdx] = ab.cooldownMs;
    const me = rt.state;
    const aim = rt.aimAngle;
    const moveDir =
      Math.hypot(rt.moveX, rt.moveY) > 0.15
        ? { x: rt.moveX / Math.hypot(rt.moveX, rt.moveY), y: rt.moveY / Math.hypot(rt.moveX, rt.moveY) }
        : { x: Math.cos(aim), y: Math.sin(aim) };

    switch (ab.id) {
      case 'frost-wings':
        rt.wingsActiveMs = ab.durationMs ?? 3200;
        rt.wingsTickMs = 0; // Strike immediately on activation, then every BLADE_WINGS_TICK_MS
        this.emitEvent(me.x, me.y - 44, 'BLADE WINGS!', '#7dd3fc', 'blade');
        break;
      case 'crystal-burst':
      case 'blizzard':
      case 'snowstorm':
      case 'snow-trap':
        this.zones.push({
          id: this.nextId++,
          x: me.x,
          y: me.y,
          r: ab.id === 'blizzard' ? 112 : ab.id === 'snow-trap' ? 54 : 92,
          kind: ab.id === 'snow-trap' ? 'trap' : ab.id === 'blizzard' ? 'blizzard' : 'snowstorm',
          ownerUid: me.uid,
          life: (ab.durationMs ?? 3600) / 1000,
          maxLife: (ab.durationMs ?? 3600) / 1000,
        });
        this.emitEvent(me.x, me.y - 42, ab.shortLabel + '!', ab.color, 'portal');
        if (ab.id === 'crystal-burst') {
          for (const foe of this.runtimes.values()) {
            if (foe.state.alive && this.isEnemy(rt, foe) && Math.hypot(foe.state.x - me.x, foe.state.y - me.y) <= 130) {
              foe.slowedMs = Math.max(foe.slowedMs, 3200);
              if (this.damageTarget(rt, foe, 18, { scoreOnHit: 10 })) {
                this.emitEvent(foe.state.x, foe.state.y - 34, 'SLOW!', '#a5b4fc');
              }
            }
          }
        }
        break;
      case 'ice-crown':
      case 'frost-shield':
      case 'ice-shield':
        rt.wardActiveMs = ab.durationMs ?? 3800;
        this.emitEvent(me.x, me.y - 44, 'PROTECT!', '#67e8f9', 'bell');
        break;
      case 'bee-dash':
        rt.dashActiveMs = ab.durationMs ?? 360;
        rt.dashDir = moveDir;
        this.emitEvent(me.x, me.y - 40, 'DASH!', '#facc15', 'dash');
        break;
      case 'triple-snowball':
        [-0.26, 0, 0.26].forEach((offset) => {
          const a = aim + offset;
          this.projectiles.push({
            id: this.nextId++,
            ownerUid: me.uid,
            teamSide: me.teamSide,
            x: me.x + Math.cos(a) * (PLAYER_RADIUS + 8),
            y: me.y + Math.sin(a) * (PLAYER_RADIUS + 8),
            vx: Math.cos(a) * BALL_SPEED,
            vy: Math.sin(a) * BALL_SPEED,
            radius: 8,
            ttl: 1.5,
            kind: 'normal',
          });
        });
        this.emitEvent(me.x, me.y - 38, 'TRIPLE!', '#fb923c', 'throw');
        break;
      case 'snowquake':
        this.zones.push({
          id: this.nextId++,
          x: me.x,
          y: me.y,
          r: 145,
          kind: 'quake',
          ownerUid: me.uid,
          life: 0.55,
          maxLife: 0.55,
        });
        this.emitEvent(me.x, me.y - 44, 'QUAKE!', '#34d399', 'blast', { shake: 10 });
        for (const foe of this.runtimes.values()) {
          if (!foe.state.alive || !this.isEnemy(rt, foe)) continue;
          const d = Math.hypot(foe.state.x - me.x, foe.state.y - me.y);
          if (d <= 155) {
            const ang = Math.atan2(foe.state.y - me.y, foe.state.x - me.x);
            const pushed = clampArenaPos(foe.state.x + Math.cos(ang) * 75, foe.state.y + Math.sin(ang) * 75);
            foe.state.x = pushed.x;
            foe.state.y = pushed.y;
            this.damageTarget(rt, foe, 20, { scoreOnHit: 10 });
          }
        }
        break;
      case 'ice-barrage':
        for (let k = 0; k < 4; k++) {
          rt.barrageQueue.push({ timer: k * 0.12, angle: aim + (k - 1.5) * 0.05, speedMul: 1.08 });
        }
        this.emitEvent(me.x, me.y - 40, 'BARRAGE!', '#2dd4bf', 'portal');
        break;
      case 'double-strike':
        rt.barrageQueue.push({ timer: 0, angle: aim, speedMul: 1.15 });
        rt.barrageQueue.push({ timer: 0.14, angle: aim, speedMul: 1.15 });
        this.emitEvent(me.x, me.y - 40, 'DOUBLE!', '#f472b6', 'throw');
        break;
      case 'frost-freeze':
        this.projectiles.push({
          id: this.nextId++,
          ownerUid: me.uid,
          teamSide: me.teamSide,
          x: me.x + Math.cos(aim) * (PLAYER_RADIUS + 10),
          y: me.y + Math.sin(aim) * (PLAYER_RADIUS + 10),
          vx: Math.cos(aim) * BALL_SPEED * 1.18,
          vy: Math.sin(aim) * BALL_SPEED * 1.18,
          radius: 12,
          ttl: 1.7,
          kind: 'freeze',
        });
        this.emitEvent(me.x, me.y - 44, 'FREEZE!', '#22d3ee', 'throw');
        break;
      case 'speed-crush':
        rt.crushActiveMs = ab.durationMs ?? 1100;
        rt.crushDir = moveDir;
        this.emitEvent(me.x, me.y - 40, 'CRUSH!', '#f97316', 'dash');
        break;
      case 'portal-blast':
      case 'dark-portal': {
        const dest = clampArenaPos(
          typeof targetX === 'number' && Number.isFinite(targetX) ? targetX : me.x + Math.cos(aim) * 160,
          typeof targetY === 'number' && Number.isFinite(targetY) ? targetY : me.y + Math.sin(aim) * 160,
          36
        );
        me.x = dest.x;
        me.y = dest.y;
        this.zones.push({
          id: this.nextId++,
          x: dest.x,
          y: dest.y,
          r: 110,
          kind: ab.id === 'portal-blast' ? 'quake' : 'snowstorm',
          ownerUid: me.uid,
          life: 0.7,
          maxLife: 0.7,
        });
        this.emitEvent(dest.x, dest.y - 42, 'PORTAL!', '#c084fc', 'portal', { shake: 8 });
        for (const foe of this.runtimes.values()) {
          if (!foe.state.alive || !this.isEnemy(rt, foe)) continue;
          if (Math.hypot(foe.state.x - dest.x, foe.state.y - dest.y) <= 115) {
            const ang = Math.atan2(foe.state.y - dest.y, foe.state.x - dest.x);
            const pushed = clampArenaPos(foe.state.x + Math.cos(ang) * 58, foe.state.y + Math.sin(ang) * 58);
            foe.state.x = pushed.x;
            foe.state.y = pushed.y;
            if (this.damageTarget(rt, foe, ab.id === 'portal-blast' ? 28 : 16, { scoreOnHit: 12 })) {
              this.emitEvent(foe.state.x, foe.state.y - 36, 'BLAST!', '#c084fc');
            }
          }
        }
        break;
      }
      case 'snow-clone':
        this.clones = this.clones.filter((c) => c.ownerUid !== me.uid);
        this.clones.push({
          id: this.nextId++,
          ownerUid: me.uid,
          characterId: rt.hero.id,
          x: me.x,
          y: me.y,
          life: (ab.durationMs ?? 5500) / 1000,
        });
        this.emitEvent(me.x, me.y - 44, 'CLONE!', '#c084fc', 'portal');
        break;
      case 'ice-slide':
        rt.slideActiveMs = ab.durationMs ?? 900;
        rt.slideDir = moveDir;
        this.emitEvent(me.x, me.y - 40, 'SLIDE!', '#7dd3fc', 'dash');
        break;
      case 'healing-snow':
        rt.healingSnowMs = ab.durationMs ?? 4000;
        rt.healingTickAccum = 0;
        this.emitEvent(me.x, me.y - 44, 'HEALING!', '#4ade80', 'bell');
        break;
      case 'devils-curse': {
        const target = this.findNearestAliveEnemy(rt);
        if (target) {
          target.cursedMs = Math.max(target.cursedMs, 4200);
          this.emitEvent(target.state.x, target.state.y - 36, 'CURSED!', '#ef4444', 'portal');
        }
        break;
      }
      case 'blazing-storm':
        rt.blazingAuraMs = ab.durationMs ?? 2800;
        this.zones.push({
          id: this.nextId++,
          x: me.x,
          y: me.y,
          r: 150,
          kind: 'blazing-storm',
          ownerUid: me.uid,
          life: 2.8,
          maxLife: 2.8,
        });
        this.emitEvent(me.x, me.y - 46, 'BLAZE!', '#fb923c', 'blast', { shake: 12 });
        for (const foe of this.runtimes.values()) {
          if (!foe.state.alive || !this.isEnemy(rt, foe)) continue;
          if (Math.hypot(foe.state.x - me.x, foe.state.y - me.y) <= 155) {
            const ang = Math.atan2(foe.state.y - me.y, foe.state.x - me.x);
            const pushed = clampArenaPos(foe.state.x + Math.cos(ang) * 72, foe.state.y + Math.sin(ang) * 72);
            foe.state.x = pushed.x;
            foe.state.y = pushed.y;
            this.damageTarget(rt, foe, 34, { scoreOnHit: 14 });
          }
        }
        break;
      case 'fire-dash':
        rt.fireDashMs = ab.durationMs ?? 650;
        rt.fireDashDir = moveDir;
        this.emitEvent(me.x, me.y - 40, 'F-DASH!', '#fbbf24', 'dash');
        break;
      case 'inferno-snowball':
        this.projectiles.push({
          id: this.nextId++,
          ownerUid: me.uid,
          teamSide: me.teamSide,
          x: me.x + Math.cos(aim) * (PLAYER_RADIUS + 10),
          y: me.y + Math.sin(aim) * (PLAYER_RADIUS + 10),
          vx: Math.cos(aim) * BALL_SPEED * 1.15,
          vy: Math.sin(aim) * BALL_SPEED * 1.15,
          radius: 11.5,
          ttl: 1.6,
          kind: 'inferno',
        });
        this.emitEvent(me.x, me.y - 40, 'INFERNO!', '#ef4444', 'throw');
        break;
      case 'lightning-strike': {
        const target = this.findNearestAliveEnemy(rt);
        const tx = target ? target.state.x : me.x + Math.cos(aim) * 180;
        const ty = target ? target.state.y : me.y + Math.sin(aim) * 180;
        const clamped = clampArenaPos(tx, ty, 20);
        const segs: { x: number; y: number }[] = [];
        const topY = Math.max(-80, clamped.y - 340);
        const steps = 8;
        for (let s = 0; s <= steps; s++) {
          const frac = s / steps;
          const jitter = s === 0 || s === steps ? 0 : (Math.random() - 0.5) * 44;
          segs.push({ x: clamped.x + jitter, y: topY + (clamped.y - topY) * frac });
        }
        this.lightningBolts.push({
          id: this.nextId++,
          x: clamped.x,
          y: clamped.y,
          segments: segs,
          life: 0.42,
          maxLife: 0.42,
        });
        this.emitEvent(clamped.x, clamped.y - 44, target ? 'ZAP! -36' : 'ZAP!', '#facc15', 'lightning', {
          flash: true,
          shake: 14,
        });
        if (target) {
          if (this.damageTarget(rt, target, 36, { scoreOnHit: 18 })) {
            target.stunnedMs = Math.max(target.stunnedMs, 1400);
          }
        }
        break;
      }
      case 'target-dash': {
        const target = this.findNearestAliveEnemy(rt);
        if (target) {
          rt.homingTargetUid = target.state.uid;
          rt.homingDashMs = ab.durationMs ?? 750;
          this.emitEvent(me.x, me.y - 44, 'LOCK ON!', '#38bdf8', 'dash');
        } else {
          rt.dashActiveMs = 360;
          rt.dashDir = { x: Math.cos(aim), y: Math.sin(aim) };
          this.emitEvent(me.x, me.y - 40, 'DASH!', '#38bdf8', 'dash');
        }
        break;
      }
      case 'shooting-blast': {
        // Travel strictly forward in the player's actual aim direction (no auto-aiming!)
        const blastAngle = aim;
        this.projectiles.push({
          id: this.nextId++,
          ownerUid: me.uid,
          teamSide: me.teamSide,
          x: me.x + Math.cos(blastAngle) * (PLAYER_RADIUS + 12),
          y: me.y + Math.sin(blastAngle) * (PLAYER_RADIUS + 12),
          vx: Math.cos(blastAngle) * BALL_SPEED * 1.48,
          vy: Math.sin(blastAngle) * BALL_SPEED * 1.48,
          radius: 14,
          ttl: 1.5,
          kind: 'blast',
        });
        this.emitEvent(me.x, me.y - 44, 'BLAST!', '#fb7185', 'blast', { shake: 8 });
        break;
      }
      default:
        return false;
    }

    return true;
  }

  private step(dt: number) {
    if (this.phase !== 'active') return;
    const dtMs = dt * 1000;
    const now = Date.now();

    this.remainingMs = Math.max(0, this.remainingMs - dtMs);

    // Prune expired events
    this.events = this.events.filter((e) => e.expiresAt > now);

    // Tick lightning bolts
    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      this.lightningBolts[i].life -= dt;
      if (this.lightningBolts[i].life <= 0) this.lightningBolts.splice(i, 1);
    }

    // Tick clones
    for (let i = this.clones.length - 1; i >= 0; i--) {
      this.clones[i].life -= dt;
      if (this.clones[i].life <= 0) this.clones.splice(i, 1);
    }

    // Tick players, cooldowns, movement, barrages & collisions
    for (const rt of this.runtimes.values()) {
      const p = rt.state;
      rt.throwCooldown = Math.max(0, rt.throwCooldown - dt);
      for (let i = 0; i < rt.abilityCooldownsMs.length; i++) {
        rt.abilityCooldownsMs[i] = Math.max(0, rt.abilityCooldownsMs[i] - dtMs);
      }
      rt.shieldCooldownMs = Math.max(0, rt.shieldCooldownMs - dtMs);
      const prevShieldActiveMs = rt.shieldActiveMs;
      rt.shieldActiveMs = Math.max(0, rt.shieldActiveMs - dtMs);
      if (prevShieldActiveMs > 0 && rt.shieldActiveMs === 0) {
        rt.shieldHitsLeft = 0;
        this.emitEvent(p.x, p.y - 38, 'SHIELD END', '#93c5fd', 'shield_break');
      }
      rt.wardActiveMs = Math.max(0, rt.wardActiveMs - dtMs);
      rt.wingsActiveMs = Math.max(0, rt.wingsActiveMs - dtMs);
      rt.wingsTickMs = Math.max(0, rt.wingsTickMs - dtMs);
      rt.dashActiveMs = Math.max(0, rt.dashActiveMs - dtMs);
      rt.crushActiveMs = Math.max(0, rt.crushActiveMs - dtMs);
      rt.slideActiveMs = Math.max(0, rt.slideActiveMs - dtMs);
      rt.fireDashMs = Math.max(0, rt.fireDashMs - dtMs);
      rt.homingDashMs = Math.max(0, rt.homingDashMs - dtMs);
      if (rt.homingDashMs <= 0) rt.homingTargetUid = null;
      rt.blazingAuraMs = Math.max(0, rt.blazingAuraMs - dtMs);
      rt.frozenMs = Math.max(0, rt.frozenMs - dtMs);
      rt.stunnedMs = Math.max(0, rt.stunnedMs - dtMs);
      rt.cursedMs = Math.max(0, rt.cursedMs - dtMs);
      rt.slowedMs = Math.max(0, rt.slowedMs - dtMs);

      // Authoritative auto-reload timer
      if (p.alive && p.reloading) {
        rt.reloadRemainingMs = Math.max(0, rt.reloadRemainingMs - dtMs);
        p.reloadRemainingMs = Math.round(rt.reloadRemainingMs);
        if (rt.reloadRemainingMs <= 0) {
          p.ammo = p.maxAmmo;
          p.reloading = false;
          p.reloadRemainingMs = 0;
          this.emitEvent(p.x, p.y - 42, 'RELOADED', '#fde047', 'reload');
        }
      }

      // Healing Snow regen
      if (rt.healingSnowMs > 0) {
        rt.healingSnowMs = Math.max(0, rt.healingSnowMs - dtMs);
        rt.healingTickAccum += dt;
        if (rt.healingTickAccum >= 0.5 && p.alive && p.hp < p.maxHp) {
          rt.healingTickAccum = 0;
          p.hp = Math.min(p.maxHp, p.hp + 8);
          this.emitEvent(p.x, p.y - 36, '+8', '#4ade80');
        }
      }

      if (!p.alive) {
        if (this.mode !== 'last-standing') {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            const spawn = this.getSpawn(p.teamSide, Math.floor(Math.random() * 4));
            p.x = spawn.x;
            p.y = spawn.y;
            p.hp = p.maxHp;
            p.ammo = p.maxAmmo;
            p.alive = true;
            this.resetPlayerStatusesOnRespawn(rt);
          }
        }
        continue;
      }

      if (!p.connected) continue;

      // Active barrage shots (Eddie Ice Barrage / Eva Double Strike)
      if (rt.barrageQueue.length > 0 && rt.frozenMs <= 0 && rt.stunnedMs <= 0) {
        const next = rt.barrageQueue[0];
        next.timer -= dt;
        if (next.timer <= 0) {
          rt.barrageQueue.shift();
          this.projectiles.push({
            id: this.nextId++,
            ownerUid: p.uid,
            teamSide: p.teamSide,
            x: p.x + Math.cos(next.angle) * (PLAYER_RADIUS + 8),
            y: p.y + Math.sin(next.angle) * (PLAYER_RADIUS + 8),
            vx: Math.cos(next.angle) * BALL_SPEED * next.speedMul,
            vy: Math.sin(next.angle) * BALL_SPEED * next.speedMul,
            radius: 8,
            ttl: 1.5,
            kind: 'normal',
          });
          this.emitEvent(p.x, p.y, '', '#ffffff', 'throw');
        }
      }

      // Skip movement if frozen or stunned
      if (rt.frozenMs > 0 || rt.stunnedMs > 0) {
        p.vx = 0;
        p.vy = 0;
        continue;
      }

      let moveX = rt.moveX;
      let moveY = rt.moveY;
      let speedMul =
        rt.hero.speedMultiplier *
        (rt.wingsActiveMs > 0 ? 1.48 : 1) *
        (rt.cursedMs > 0 ? 0.52 : 1) *
        (rt.slowedMs > 0 ? 0.58 : 1);

      if (rt.dashActiveMs > 0) {
        moveX = rt.dashDir.x;
        moveY = rt.dashDir.y;
        speedMul = 2.75;
      } else if (rt.crushActiveMs > 0) {
        moveX = rt.crushDir.x;
        moveY = rt.crushDir.y;
        speedMul = 2.45;
      } else if (rt.slideActiveMs > 0) {
        moveX = rt.slideDir.x;
        moveY = rt.slideDir.y;
        speedMul = 2.15;
      } else if (rt.fireDashMs > 0) {
        moveX = rt.fireDashDir.x;
        moveY = rt.fireDashDir.y;
        speedMul = 2.8;
      } else if (rt.homingDashMs > 0 && rt.homingTargetUid) {
        const target = this.runtimes.get(rt.homingTargetUid);
        if (target && target.state.alive && target.state.connected) {
          const ang = Math.atan2(target.state.y - p.y, target.state.x - p.x);
          moveX = Math.cos(ang);
          moveY = Math.sin(ang);
          rt.aimAngle = ang;
          p.aimAngle = ang;
          speedMul = 3.15;
        } else {
          rt.homingDashMs = 0;
          rt.homingTargetUid = null;
        }
      }

      p.vx = moveX * PLAYER_SPEED * speedMul;
      p.vy = moveY * PLAYER_SPEED * speedMul;
      const nextX = Math.max(PLAYER_RADIUS, Math.min(ARENA_WIDTH - PLAYER_RADIUS, p.x + p.vx * dt));
      const nextY = Math.max(PLAYER_RADIUS, Math.min(ARENA_HEIGHT - PLAYER_RADIUS, p.y + p.vy * dt));

      if (!SNOW_OBSTACLES.some((obs) => circleIntersectsRect(nextX, p.y, PLAYER_RADIUS, obs))) {
        p.x = nextX;
      }
      if (!SNOW_OBSTACLES.some((obs) => circleIntersectsRect(p.x, nextY, PLAYER_RADIUS, obs))) {
        p.y = nextY;
      }

      // Speed Crush & Target Dash collision knockback
      if (rt.crushActiveMs > 0 || rt.homingDashMs > 0) {
        for (const foe of this.runtimes.values()) {
          if (!foe.state.alive || !this.isEnemy(rt, foe)) continue;
          if (Math.hypot(foe.state.x - p.x, foe.state.y - p.y) <= PLAYER_RADIUS * 2.2) {
            const ang = Math.atan2(foe.state.y - p.y, foe.state.x - p.x);
            const pushed = clampArenaPos(foe.state.x + Math.cos(ang) * 74, foe.state.y + Math.sin(ang) * 74);
            foe.state.x = pushed.x;
            foe.state.y = pushed.y;
            const wasHoming = rt.homingDashMs > 0;
            rt.crushActiveMs = 0;
            rt.homingDashMs = 0;
            rt.homingTargetUid = null;
            const impactDmg = wasHoming ? 28 : 22;
            if (this.damageTarget(rt, foe, impactDmg, { scoreOnHit: 14 })) {
              this.emitEvent(
                foe.state.x,
                foe.state.y - 38,
                wasHoming ? 'STRIKE! -28' : 'CRUSH!',
                wasHoming ? '#38bdf8' : '#f97316',
                'hit',
                { shake: 10 }
              );
            }
            break;
          }
        }
      }

      // Lia's orbiting Blade Wings authoritative melee ring (matches client BLADE_WINGS_RADIUS = 72)
      if (rt.wingsActiveMs > 0 && rt.wingsTickMs <= 0) {
        let hitAny = false;
        for (const foe of this.runtimes.values()) {
          if (!foe.state.alive || !this.isEnemy(rt, foe)) continue;
          const dist = Math.hypot(foe.state.x - p.x, foe.state.y - p.y);
          if (dist <= BLADE_WINGS_RADIUS + PLAYER_RADIUS * 0.5) {
            hitAny = true;
            const ang = Math.atan2(foe.state.y - p.y, foe.state.x - p.x);
            if (this.damageTarget(rt, foe, BLADE_WINGS_DAMAGE, { scoreOnHit: 8 })) {
              const pushed = clampArenaPos(foe.state.x + Math.cos(ang) * 28, foe.state.y + Math.sin(ang) * 28);
              foe.state.x = pushed.x;
              foe.state.y = pushed.y;
              this.emitEvent(foe.state.x, foe.state.y - 34, `SLICE -${BLADE_WINGS_DAMAGE}`, '#bae6fd', 'blade', { shake: 4 });
            }
          }
        }
        rt.wingsTickMs = hitAny ? BLADE_WINGS_TICK_MS : 120;
      }

      // Refill ammo on ice ponds (also cancels any pending reload timer cleanly)
      for (const drift of SNOW_DRIFTS) {
        if (Math.hypot(p.x - drift.x, p.y - drift.y) <= drift.r + PLAYER_RADIUS) {
          if (p.ammo < p.maxAmmo || p.reloading) {
            p.ammo = p.maxAmmo;
            p.reloading = false;
            rt.reloadRemainingMs = 0;
            p.reloadRemainingMs = 0;
          }
        }
      }
    }

    // Update active zones (blizzard, snowstorm, trap, blazing-storm, quake, blast)
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.life -= dt;
      const owner = this.runtimes.get(z.ownerUid);
      if (z.kind === 'blazing-storm' && owner && owner.state.alive && z.maxLife > 1) {
        z.x = owner.state.x;
        z.y = owner.state.y;
      }
      if (owner) {
        for (const foe of this.runtimes.values()) {
          if (!foe.state.alive || !this.isEnemy(owner, foe)) continue;
          if (Math.hypot(foe.state.x - z.x, foe.state.y - z.y) <= z.r) {
            if (z.kind === 'blizzard' || z.kind === 'snowstorm' || z.kind === 'trap') {
              foe.slowedMs = Math.max(foe.slowedMs, 500);
            } else if (z.kind === 'blazing-storm') {
              if (foe.shieldActiveMs > 0) continue;
              const burnDmg = (foe.wardActiveMs > 0 ? 0.45 : 1) * 12 * dt;
              foe.state.hp = Math.max(0, foe.state.hp - burnDmg);
              if (foe.state.hp <= 0) {
                foe.state.alive = false;
                foe.state.respawnTimer = 2.5;
                foe.barrageQueue = [];
                foe.homingDashMs = 0;
                foe.homingTargetUid = null;
                owner.state.score += 40;
                owner.state.eliminations += 1;
                this.emitEvent(foe.state.x, foe.state.y - 46, 'KO!', '#fde047', 'ko', { shake: 8 });
              }
            }
          }
        }
      }
      if (z.life <= 0) this.zones.splice(i, 1);
    }

    // Advance projectiles & resolve hits
    const survivors: SnowballProjectile[] = [];
    for (const ball of this.projectiles) {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.ttl -= dt;

      if (
        ball.ttl <= 0 ||
        ball.x < 0 ||
        ball.x > ARENA_WIDTH ||
        ball.y < 0 ||
        ball.y > ARENA_HEIGHT ||
        SNOW_OBSTACLES.some((obs) => circleIntersectsRect(ball.x, ball.y, ball.radius, obs))
      ) {
        continue;
      }

      let hit = false;
      const owner = this.runtimes.get(ball.ownerUid);

      // Check clone decoy hit (absorbs normal shots cleanly)
      for (let c = this.clones.length - 1; c >= 0; c--) {
        const clone = this.clones[c];
        if (clone.ownerUid === ball.ownerUid) continue;
        if (Math.hypot(clone.x - ball.x, clone.y - ball.y) <= PLAYER_RADIUS + ball.radius) {
          hit = true;
          this.emitEvent(clone.x, clone.y - 34, 'DECOY!', '#c084fc', 'flip');
          this.clones.splice(c, 1);
          break;
        }
      }
      if (hit) continue;

      for (const target of this.runtimes.values()) {
        if (!target.state.alive || target.state.uid === ball.ownerUid) continue;
        if (this.mode === 'team-battle' && ball.teamSide !== 'none' && target.state.teamSide === ball.teamSide) {
          continue;
        }
        if (Math.hypot(target.state.x - ball.x, target.state.y - ball.y) <= PLAYER_RADIUS + ball.radius) {
          hit = true;
          const baseDmg =
            ball.kind === 'blast' ? 38 : ball.kind === 'inferno' ? 40 : ball.kind === 'freeze' ? 24 : 25;

          const landed = this.damageTarget(owner, target, baseDmg, {
            scoreOnHit: 10,
            healAttacker: 10,
            knockoutBonus: 40,
          });
          if (!landed) break;

          if (ball.kind === 'freeze') {
            target.frozenMs = Math.max(target.frozenMs, 3000);
            this.emitEvent(target.state.x, target.state.y - 40, 'FROZEN 3s!', '#22d3ee', 'hit', { shake: 7 });
          } else if (ball.kind === 'inferno') {
            this.zones.push({
              id: this.nextId++,
              x: target.state.x,
              y: target.state.y,
              r: 80,
              kind: 'blazing-storm',
              ownerUid: ball.ownerUid,
              life: 0.65,
              maxLife: 0.65,
            });
            this.emitEvent(target.state.x, target.state.y - 40, 'BOOM!', '#fb923c', 'blast', { shake: 10 });
          } else if (ball.kind === 'blast') {
            this.zones.push({
              id: this.nextId++,
              x: target.state.x,
              y: target.state.y,
              r: 105,
              kind: 'blast',
              ownerUid: ball.ownerUid,
              life: 0.52,
              maxLife: 0.52,
            });
            const bang = Math.atan2(ball.vy, ball.vx);
            const pushed = clampArenaPos(
              target.state.x + Math.cos(bang) * 64,
              target.state.y + Math.sin(bang) * 64
            );
            target.state.x = pushed.x;
            target.state.y = pushed.y;
            this.emitEvent(target.state.x, target.state.y - 42, 'BLAST! -38', '#fb7185', 'blast', { shake: 12 });
            for (const splash of this.runtimes.values()) {
              if (!splash.state.alive || splash.state.uid === target.state.uid || splash.state.uid === ball.ownerUid) {
                continue;
              }
              if (
                this.mode === 'team-battle' &&
                ball.teamSide !== 'none' &&
                splash.state.teamSide === ball.teamSide
              ) {
                continue;
              }
              if (Math.hypot(splash.state.x - target.state.x, splash.state.y - target.state.y) <= 105) {
                this.damageTarget(owner, splash, 18, { scoreOnHit: 6 });
                this.emitEvent(splash.state.x, splash.state.y - 34, '-18', '#fda4af');
              }
            }
          } else {
            this.emitEvent(target.state.x, target.state.y - 34, `-${baseDmg}`, '#ffffff', 'hit', { shake: 5 });
          }
          break;
        }
      }
      if (!hit) survivors.push(ball);
    }
    this.projectiles = survivors;

    // Match end checks
    const alivePlayers = [...this.runtimes.values()].filter((r) => r.state.alive);
    if (this.mode === 'last-standing' && this.runtimes.size > 1 && alivePlayers.length <= 1) {
      const winner = alivePlayers[0];
      if (winner) {
        this.finishMatch(`${winner.state.displayName} wins!`, 'player', winner.state.uid, winner.state.teamSide === 'none' ? null : winner.state.teamSide);
      } else {
        this.finishMatch('Draw Match!', 'draw', null, null);
      }
      return;
    }

    if (this.remainingMs <= 0) {
      if (this.mode === 'team-battle') {
        const aScore = [...this.runtimes.values()]
          .filter((r) => r.state.teamSide === 'a')
          .reduce((s, r) => s + r.state.score, 0);
        const bScore = [...this.runtimes.values()]
          .filter((r) => r.state.teamSide === 'b')
          .reduce((s, r) => s + r.state.score, 0);
        if (aScore === bScore) {
          this.finishMatch('Draw Match!', 'draw', null, null);
        } else if (aScore > bScore) {
          this.finishMatch('Crimson Team Wins!', 'team', null, 'a');
        } else {
          this.finishMatch('Evergreen Team Wins!', 'team', null, 'b');
        }
      } else {
        const sorted = [...this.runtimes.values()].sort(
          (a, b) => b.state.score - a.state.score || b.state.eliminations - a.state.eliminations
        );
        const first = sorted[0];
        const second = sorted[1];
        if (!first) {
          this.finishMatch('Draw Match!', 'draw', null, null);
        } else if (second && first.state.score === second.state.score && first.state.eliminations === second.state.eliminations) {
          this.finishMatch('Draw Match!', 'draw', null, null);
        } else {
          this.finishMatch(`${first.state.displayName} wins!`, 'player', first.state.uid, null);
        }
      }
      return;
    }

    if (this.onCompactTick) {
      this.onCompactTick(this.getCompactTick());
    } else {
      this.onTick(this.getSnapshot());
    }
  }

  private finishMatch(
    winnerLabel: string,
    winnerKind: 'player' | 'team' | 'draw',
    winnerUid: string | null,
    winnerTeam: 'a' | 'b' | null
  ) {
    this.phase = 'finished';
    this.winnerLabel = winnerLabel;
    this.winnerKind = winnerKind;
    this.winnerUid = winnerUid;
    this.winnerTeam = winnerTeam;
    this.emitEvent(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, winnerLabel, '#fde047', 'win');
    this.stop();
    const snap = this.getSnapshot();
    this.onFinished(snap);
  }

  private buildEffects(rt: PlayerRuntime): SnowballPlayerEffects {
    return {
      shieldActive: rt.shieldActiveMs > 0,
      wardActive: rt.wardActiveMs > 0,
      wingsActive: rt.wingsActiveMs > 0,
      dashing:
        rt.dashActiveMs > 0 ||
        rt.crushActiveMs > 0 ||
        rt.fireDashMs > 0 ||
        rt.slideActiveMs > 0 ||
        rt.homingDashMs > 0,
      blazing: rt.blazingAuraMs > 0,
      healing: rt.healingSnowMs > 0,
      frozen: rt.frozenMs > 0,
      stunned: rt.stunnedMs > 0,
      cursed: rt.cursedMs > 0,
      slowed: rt.slowedMs > 0,
      homingTargetUid: rt.homingDashMs > 0 ? rt.homingTargetUid : null,
    };
  }

  private round1(n: number): number {
    return Math.round(n * 10) / 10;
  }

  private round2(n: number): number {
    return Math.round(n * 100) / 100;
  }

  private serializePlayer(rt: PlayerRuntime): SnowballPlayerState {
    return {
      ...rt.state,
      x: this.round1(rt.state.x),
      y: this.round1(rt.state.y),
      vx: Math.round(rt.state.vx),
      vy: Math.round(rt.state.vy),
      aimAngle: this.round2(rt.state.aimAngle),
      hp: this.round1(rt.state.hp),
      reloadRemainingMs: Math.round(rt.reloadRemainingMs),
      reloadDurationMs: SNOWBALL_RELOAD_DURATION_MS,
      respawnTimer: this.round1(rt.state.respawnTimer),
      abilityCooldownsMs: rt.abilityCooldownsMs.map((ms) => Math.round(ms)),
      shieldCooldownMs: Math.round(rt.shieldCooldownMs),
      effects: this.buildEffects(rt),
    };
  }

  public getCompactTick(): SnowballTickSnapshot {
    const now = Date.now();
    const activeEvents = this.events.filter((e) => e.expiresAt > now).map((e) => ({ ...e.event }));
    const tick: SnowballTickSnapshot = {
      matchId: this.matchId,
      remainingMs: Math.round(this.remainingMs),
      phase: this.phase,
      players: [...this.runtimes.values()].map((rt) => this.serializePlayer(rt)),
      projectiles: this.projectiles.map((b) => ({
        ...b,
        x: this.round1(b.x),
        y: this.round1(b.y),
        vx: Math.round(b.vx),
        vy: Math.round(b.vy),
        ttl: this.round2(b.ttl),
      })),
    };
    if (this.zones.length > 0) {
      tick.zones = this.zones.map((z) => ({
        ...z,
        x: this.round1(z.x),
        y: this.round1(z.y),
        life: this.round2(z.life),
      }));
    }
    if (this.lightningBolts.length > 0) {
      tick.lightningBolts = this.lightningBolts.map((lb) => ({
        ...lb,
        life: this.round2(lb.life),
        segments: lb.segments.map((s) => ({ x: Math.round(s.x), y: Math.round(s.y) })),
      }));
    }
    if (this.clones.length > 0) {
      tick.clones = this.clones.map((c) => ({
        ...c,
        x: this.round1(c.x),
        y: this.round1(c.y),
        life: this.round1(c.life),
      }));
    }
    if (activeEvents.length > 0) {
      tick.events = activeEvents;
    }
    return tick;
  }

  public getSnapshot(): SnowballMatchSnapshot {
    const now = Date.now();
    return {
      matchId: this.matchId,
      arenaWidth: ARENA_WIDTH,
      arenaHeight: ARENA_HEIGHT,
      gameSlug: 'snowball-fight-arena',
      mode: this.mode,
      durationMs: MATCH_DURATION_MS,
      remainingMs: Math.round(this.remainingMs),
      phase: this.phase,
      players: [...this.runtimes.values()].map((rt) => this.serializePlayer(rt)),
      projectiles: this.projectiles.map((b) => ({
        ...b,
        x: this.round1(b.x),
        y: this.round1(b.y),
        vx: Math.round(b.vx),
        vy: Math.round(b.vy),
        ttl: this.round2(b.ttl),
      })),
      zones: this.zones.map((z) => ({ ...z })),
      lightningBolts: this.lightningBolts.map((lb) => ({
        ...lb,
        segments: lb.segments.map((s) => ({ ...s })),
      })),
      clones: this.clones.map((c) => ({ ...c })),
      events: this.events.filter((e) => e.expiresAt > now).map((e) => ({ ...e.event })),
      obstacles: SNOW_OBSTACLES,
      drifts: SNOW_DRIFTS,
      winnerLabel: this.winnerLabel,
      winnerKind: this.winnerKind,
      winnerUid: this.winnerUid,
      winnerTeam: this.winnerTeam,
    };
  }

  public stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
