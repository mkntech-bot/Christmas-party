import type { RoomSnapshot } from '../../shared/types.ts';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  SNOW_DRIFTS,
  SNOW_OBSTACLES,
  type SnowballMatchSnapshot,
  type SnowballPlayerState,
  type SnowballProjectile,
} from '../../shared/snowball.ts';

interface PlayerInput {
  moveX: number;
  moveY: number;
  aimAngle: number;
  throwCooldown: number;
}

const MATCH_DURATION_MS = 90_000;
const PLAYER_RADIUS = 18;
const PLAYER_SPEED = 235;
const BALL_SPEED = 540;
const TICK_MS = 50; // 20Hz authoritative simulation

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

export class SnowballArenaEngine {
  private players = new Map<string, SnowballPlayerState>();
  private inputs = new Map<string, PlayerInput>();
  private projectiles: SnowballProjectile[] = [];
  private nextBallId = 1;
  private remainingMs = MATCH_DURATION_MS;
  private phase: 'active' | 'finished' = 'active';
  private winnerLabel: string | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private mode: string;
  private onTick: (snapshot: SnowballMatchSnapshot) => void;
  private onFinished: (snapshot: SnowballMatchSnapshot) => void;

  constructor(
    room: RoomSnapshot,
    onTick: (snapshot: SnowballMatchSnapshot) => void,
    onFinished: (snapshot: SnowballMatchSnapshot) => void
  ) {
    this.mode = room.mode;
    this.onTick = onTick;
    this.onFinished = onFinished;

    room.players.forEach((p, idx) => {
      const spawn = this.getSpawn(p.teamSide, idx);
      this.players.set(p.uid, {
        uid: p.uid,
        displayName: p.displayName,
        teamSide: p.teamSide,
        x: spawn.x,
        y: spawn.y,
        vx: 0,
        vy: 0,
        aimAngle: spawn.x < ARENA_WIDTH / 2 ? 0 : Math.PI,
        hp: 100,
        maxHp: 100,
        ammo: 6,
        maxAmmo: 6,
        score: 0,
        eliminations: 0,
        alive: true,
        reloading: false,
        respawnTimer: 0,
      });
      this.inputs.set(p.uid, { moveX: 0, moveY: 0, aimAngle: 0, throwCooldown: 0 });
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

  public applyInput(
    uid: string,
    payload: { moveX: number; moveY: number; aimAngle: number; throwBall?: boolean; reload?: boolean }
  ) {
    const player = this.players.get(uid);
    const input = this.inputs.get(uid);
    if (!player || !input || this.phase !== 'active') return;

    // Clamp client input vectors strictly on the server
    const mx = Math.max(-1, Math.min(1, payload.moveX));
    const my = Math.max(-1, Math.min(1, payload.moveY));
    const len = Math.hypot(mx, my);
    input.moveX = len > 1 ? mx / len : mx;
    input.moveY = len > 1 ? my / len : my;
    input.aimAngle = Number.isFinite(payload.aimAngle) ? payload.aimAngle : input.aimAngle;
    player.aimAngle = input.aimAngle;

    if (!player.alive) return;

    if (payload.reload) {
      player.ammo = player.maxAmmo;
      player.reloading = false;
    }

    if (payload.throwBall && input.throwCooldown <= 0 && player.ammo > 0) {
      input.throwCooldown = 0.28;
      player.ammo -= 1;
      this.projectiles.push({
        id: this.nextBallId++,
        ownerUid: uid,
        teamSide: player.teamSide,
        x: player.x + Math.cos(input.aimAngle) * (PLAYER_RADIUS + 8),
        y: player.y + Math.sin(input.aimAngle) * (PLAYER_RADIUS + 8),
        vx: Math.cos(input.aimAngle) * BALL_SPEED,
        vy: Math.sin(input.aimAngle) * BALL_SPEED,
        radius: 7,
        ttl: 1.5,
      });
    }
  }

  private step(dt: number) {
    if (this.phase !== 'active') return;

    this.remainingMs = Math.max(0, this.remainingMs - dt * 1000);

    // Move players & refill ammo near snowdrifts
    for (const [uid, p] of this.players) {
      const input = this.inputs.get(uid)!;
      input.throwCooldown = Math.max(0, input.throwCooldown - dt);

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
          }
        }
        continue;
      }

      const nextX = Math.max(
        PLAYER_RADIUS,
        Math.min(ARENA_WIDTH - PLAYER_RADIUS, p.x + input.moveX * PLAYER_SPEED * dt)
      );
      const nextY = Math.max(
        PLAYER_RADIUS,
        Math.min(ARENA_HEIGHT - PLAYER_RADIUS, p.y + input.moveY * PLAYER_SPEED * dt)
      );

      if (!SNOW_OBSTACLES.some((obs) => circleIntersectsRect(nextX, p.y, PLAYER_RADIUS, obs))) {
        p.x = nextX;
      }
      if (!SNOW_OBSTACLES.some((obs) => circleIntersectsRect(p.x, nextY, PLAYER_RADIUS, obs))) {
        p.y = nextY;
      }

      for (const drift of SNOW_DRIFTS) {
        if (Math.hypot(p.x - drift.x, p.y - drift.y) <= drift.r + PLAYER_RADIUS) {
          p.ammo = p.maxAmmo;
        }
      }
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
      for (const target of this.players.values()) {
        if (!target.alive || target.uid === ball.ownerUid) continue;
        if (this.mode === 'team-battle' && ball.teamSide !== 'none' && target.teamSide === ball.teamSide) {
          continue;
        }
        if (Math.hypot(target.x - ball.x, target.y - ball.y) <= PLAYER_RADIUS + ball.radius) {
          hit = true;
          target.hp = Math.max(0, target.hp - 25);
          const owner = this.players.get(ball.ownerUid);
          if (owner) owner.score += 10;
          if (target.hp <= 0) {
            target.alive = false;
            target.respawnTimer = 2.6;
            if (owner) {
              owner.score += 40;
              owner.eliminations += 1;
            }
          }
          break;
        }
      }
      if (!hit) survivors.push(ball);
    }
    this.projectiles = survivors;

    // Check match end conditions
    const alivePlayers = [...this.players.values()].filter((p) => p.alive);
    if (this.mode === 'last-standing' && this.players.size > 1 && alivePlayers.length <= 1) {
      this.finishMatch(alivePlayers[0]?.displayName ? `${alivePlayers[0].displayName} wins` : 'Draw');
      return;
    }

    if (this.remainingMs <= 0) {
      if (this.mode === 'team-battle') {
        const aScore = [...this.players.values()]
          .filter((p) => p.teamSide === 'a')
          .reduce((s, p) => s + p.score, 0);
        const bScore = [...this.players.values()]
          .filter((p) => p.teamSide === 'b')
          .reduce((s, p) => s + p.score, 0);
        this.finishMatch(
          aScore === bScore ? 'Tie Match' : aScore > bScore ? 'Team A (Crimson) wins' : 'Team B (Evergreen) wins'
        );
      } else {
        const sorted = [...this.players.values()].sort((a, b) => b.score - a.score);
        this.finishMatch(sorted[0] ? `${sorted[0].displayName} wins` : 'Match Complete');
      }
      return;
    }

    this.onTick(this.getSnapshot());
  }

  private finishMatch(winnerLabel: string) {
    this.phase = 'finished';
    this.winnerLabel = winnerLabel;
    this.stop();
    const snap = this.getSnapshot();
    this.onFinished(snap);
  }

  public getSnapshot(): SnowballMatchSnapshot {
    return {
      arenaWidth: ARENA_WIDTH,
      arenaHeight: ARENA_HEIGHT,
      gameSlug: 'snowball-fight-arena',
      mode: this.mode,
      remainingMs: Math.round(this.remainingMs),
      phase: this.phase,
      players: [...this.players.values()].map((p) => ({ ...p })),
      projectiles: this.projectiles.map((b) => ({ ...b })),
      obstacles: SNOW_OBSTACLES,
      drifts: SNOW_DRIFTS,
      winnerLabel: this.winnerLabel,
    };
  }

  public stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
