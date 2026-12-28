import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BLADE_WINGS_RADIUS,
  SNOW_OBSTACLES,
  type SnowFortObstacle,
  type SnowballLightningBoltState,
  type SnowballProjectile,
  type SnowballZoneState,
} from '../../shared/snowball.ts';

export interface ProjectedPt {
  sx: number;
  sy: number;
  persp: number;
}

export type ProjectorFn = (wx: number, wy: number, wz?: number) => ProjectedPt;

export type VfxParticleKind =
  | 'puff'
  | 'shard'
  | 'spark'
  | 'ember'
  | 'plus'
  | 'snow'
  | 'smoke'
  | 'feather';

export interface VfxParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  radius: number;
  color: string;
  outline: string;
  kind: VfxParticleKind;
  rot: number;
  vRot: number;
}

export interface ExpandingBurstFx {
  kind:
    | 'crystal-burst'
    | 'quake'
    | 'blast'
    | 'inferno'
    | 'lightning-impact'
    | 'shield-pop'
    | 'shield-shatter'
    | 'heal-wave'
    | 'curse-slam'
    | 'impact-ring';
  x: number;
  y: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: string;
  coreColor: string;
  seed: number;
}

export interface WindGustFx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  life: number;
  maxLife: number;
  width: number;
  color: string;
  accent: string;
  trail: { x: number; y: number }[];
}

export interface PortalRiftFx {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  dark: boolean;
  arrival: boolean;
}

export interface MuzzleFlareFx {
  x: number;
  y: number;
  angle: number;
  life: number;
  maxLife: number;
  color: string;
  scale: number;
}

export interface TrailRibbonNode {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  kind: 'ice' | 'fire' | 'bee' | 'crush' | 'rush';
  radius: number;
}

const MAX_PARTICLES = 110;
const MAX_BURSTS = 24;
const MAX_WINDS = 10;
const MAX_PORTALS = 12;
const MAX_MUZZLES = 16;
const MAX_TRAILS = 64;

function circleHitsObstacle(x: number, y: number, r: number, obs: SnowFortObstacle): boolean {
  const cx = Math.max(obs.x, Math.min(x, obs.x + obs.w));
  const cy = Math.max(obs.y, Math.min(y, obs.y + obs.h));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function drawProjectedEllipse(
  ctx: CanvasRenderingContext2D,
  proj: ProjectorFn,
  cx: number,
  cy: number,
  radius: number,
  wz: number,
  segs = 28
) {
  ctx.beginPath();
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const pt = proj(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, wz);
    if (i === 0) ctx.moveTo(pt.sx, pt.sy);
    else ctx.lineTo(pt.sx, pt.sy);
  }
  ctx.closePath();
}

export function createVfxManager() {
  const particles: VfxParticle[] = [];
  const bursts: ExpandingBurstFx[] = [];
  const windGusts: WindGustFx[] = [];
  const portals: PortalRiftFx[] = [];
  const muzzles: MuzzleFlareFx[] = [];
  const trails: TrailRibbonNode[] = [];

  const pushParticle = (p: VfxParticle) => {
    if (particles.length >= MAX_PARTICLES) {
      particles.shift();
    }
    particles.push(p);
  };

  const spawnPuffs = (x: number, y: number, kind: 'snow' | 'cocoa' | 'fire' | 'ice' | 'heal' | 'violet', count = 8) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 42 + Math.random() * 140;
      let color = '#FFFFFF';
      let outline = '#64A1DA';
      let pKind: VfxParticleKind = 'puff';
      let radius = 6.5 + Math.random() * 6;
      if (kind === 'cocoa') {
        color = '#E8A574';
        outline = '#6E3514';
      } else if (kind === 'fire') {
        color = Math.random() > 0.45 ? '#fb923c' : '#fde047';
        outline = '#9a3412';
        pKind = 'ember';
        radius = 4.5 + Math.random() * 4.5;
      } else if (kind === 'ice') {
        color = Math.random() > 0.4 ? '#bae6fd' : '#e0f2fe';
        outline = '#0284c7';
        pKind = 'shard';
        radius = 5 + Math.random() * 5;
      } else if (kind === 'heal') {
        color = Math.random() > 0.4 ? '#4ade80' : '#fef08a';
        outline = '#14532d';
        pKind = 'plus';
        radius = 5.5 + Math.random() * 2.5;
      } else if (kind === 'violet') {
        color = Math.random() > 0.45 ? '#c084fc' : '#f0abfc';
        outline = '#581c87';
        pKind = 'spark';
        radius = 4.5 + Math.random() * 4;
      }
      pushParticle({
        x,
        y,
        z: 10 + Math.random() * 10,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        vz: 45 + Math.random() * 85,
        life: 0.34 + Math.random() * 0.28,
        maxLife: 0.62,
        radius,
        color,
        outline,
        kind: pKind,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 9,
      });
    }
  };

  const spawnImpactSparks = (x: number, y: number, color: string, outline: string, count = 8, speed = 175) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spd = speed * (0.55 + Math.random() * 0.65);
      pushParticle({
        x,
        y,
        z: 14 + Math.random() * 8,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        vz: 65 + Math.random() * 90,
        life: 0.26 + Math.random() * 0.22,
        maxLife: 0.48,
        radius: 4.5 + Math.random() * 3.5,
        color,
        outline,
        kind: 'spark',
        rot: a,
        vRot: (Math.random() - 0.5) * 10,
      });
    }
  };

  const spawnBurst = (
    kind: ExpandingBurstFx['kind'],
    x: number,
    y: number,
    maxR: number,
    color: string,
    coreColor: string,
    duration = 0.52
  ) => {
    if (bursts.length >= MAX_BURSTS) bursts.shift();
    bursts.push({
      kind,
      x,
      y,
      maxR,
      life: duration,
      maxLife: duration,
      color,
      coreColor,
      seed: Math.random() * Math.PI * 2,
    });

    if (kind === 'crystal-burst') {
      spawnPuffs(x, y, 'ice', 12);
      spawnImpactSparks(x, y, '#e0e7ff', '#4f46e5', 8, 220);
    } else if (kind === 'quake') {
      spawnPuffs(x, y, 'snow', 10);
      spawnImpactSparks(x, y, '#6ee7b7', '#065f46', 8, 210);
    } else if (kind === 'blast') {
      spawnPuffs(x, y, 'fire', 10);
      spawnImpactSparks(x, y, '#fef08a', '#be123c', 10, 240);
    } else if (kind === 'inferno') {
      spawnPuffs(x, y, 'fire', 12);
      spawnImpactSparks(x, y, '#fdba74', '#991b1b', 8, 195);
    } else if (kind === 'lightning-impact') {
      spawnImpactSparks(x, y, '#fef08a', '#ca8a04', 10, 250);
    } else if (kind === 'shield-shatter') {
      spawnPuffs(x, y, 'ice', 10);
    } else if (kind === 'heal-wave') {
      spawnPuffs(x, y, 'heal', 6);
    } else if (kind === 'curse-slam') {
      spawnImpactSparks(x, y, '#f87171', '#7f1d1d', 8, 165);
    }
  };

  /**
   * Forward-moving swirling Wind Gust cosmetic wave launched strictly along the caster's aim direction.
   * Stops with a snow-puff impact when striking a solid crate or arena wall.
   */
  const spawnWindGust = (
    x: number,
    y: number,
    angle: number,
    variant: 'snowstorm' | 'blizzard' = 'snowstorm'
  ) => {
    if (windGusts.length >= MAX_WINDS) windGusts.shift();
    const speed = variant === 'blizzard' ? 355 : 410;
    const ox = x + Math.cos(angle) * 20;
    const oy = y + Math.sin(angle) * 20;
    windGusts.push({
      x: ox,
      y: oy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle,
      life: variant === 'blizzard' ? 0.92 : 0.78,
      maxLife: variant === 'blizzard' ? 0.92 : 0.78,
      width: variant === 'blizzard' ? 46 : 36,
      color: variant === 'blizzard' ? '#93c5fd' : '#7dd3fc',
      accent: '#f0f9ff',
      trail: [{ x: ox, y: oy }],
    });
    spawnMuzzleFlash(ox, oy, angle, '#e0f2fe', variant === 'blizzard' ? 1.35 : 1.15);
  };

  const spawnPortalRift = (x: number, y: number, dark: boolean, arrival: boolean) => {
    if (portals.length >= MAX_PORTALS) portals.shift();
    portals.push({ x, y, life: arrival ? 0.72 : 0.56, maxLife: arrival ? 0.72 : 0.56, dark, arrival });
    spawnPuffs(x, y, dark ? 'violet' : 'ice', arrival ? 9 : 6);
  };

  const spawnMuzzleFlash = (x: number, y: number, angle: number, color: string, scale = 1) => {
    if (muzzles.length >= MAX_MUZZLES) muzzles.shift();
    muzzles.push({ x, y, angle, life: 0.2, maxLife: 0.2, color, scale });
  };

  const spawnTrailPoint = (
    x: number,
    y: number,
    kind: TrailRibbonNode['kind'],
    radius = 10
  ) => {
    if (trails.length >= MAX_TRAILS) trails.shift();
    const maxLife = kind === 'ice' ? 0.52 : kind === 'fire' ? 0.42 : 0.34;
    trails.push({ x, y, life: maxLife, maxLife, kind, radius });
  };

  const spawnHealSparkle = (x: number, y: number) => {
    pushParticle({
      x: x + (Math.random() - 0.5) * 34,
      y: y + (Math.random() - 0.5) * 20,
      z: 6 + Math.random() * 14,
      vx: (Math.random() - 0.5) * 18,
      vy: (Math.random() - 0.5) * 10,
      vz: 52 + Math.random() * 38,
      life: 0.55 + Math.random() * 0.25,
      maxLife: 0.8,
      radius: 5.5 + Math.random() * 2,
      color: Math.random() > 0.35 ? '#4ade80' : '#fef08a',
      outline: '#166534',
      kind: 'plus',
      rot: 0,
      vRot: 0,
    });
  };

  const spawnWingFeather = (x: number, y: number) => {
    const a = Math.random() * Math.PI * 2;
    const r = BLADE_WINGS_RADIUS * (0.6 + Math.random() * 0.4);
    pushParticle({
      x: x + Math.cos(a) * r,
      y: y + Math.sin(a) * r,
      z: 10 + Math.random() * 12,
      vx: -Math.sin(a) * 60,
      vy: Math.cos(a) * 60,
      vz: 38 + Math.random() * 28,
      life: 0.36,
      maxLife: 0.36,
      radius: 4.5,
      color: '#e0f2fe',
      outline: '#0284c7',
      kind: 'feather',
      rot: a,
      vRot: 7,
    });
  };

  const spawnIceShatter = (x: number, y: number) => {
    spawnBurst('shield-shatter', x, y, 54, '#7dd3fc', '#e0f2fe', 0.38);
  };

  const update = (dt: number, obstacles: readonly SnowFortObstacle[] = SNOW_OBSTACLES) => {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z = Math.max(2, p.z + p.vz * dt);
      p.vx *= 0.93;
      p.vy *= 0.93;
      p.vz -= p.kind === 'plus' || p.kind === 'ember' || p.kind === 'snow' ? 28 * dt : 220 * dt;
      p.rot += p.vRot * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = bursts.length - 1; i >= 0; i--) {
      bursts[i].life -= dt;
      if (bursts[i].life <= 0) bursts.splice(i, 1);
    }

    for (let i = windGusts.length - 1; i >= 0; i--) {
      const w = windGusts[i];
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.life -= dt;
      w.trail.push({ x: w.x, y: w.y });
      if (w.trail.length > 9) w.trail.shift();

      // Occasional wispy snow particle trailing the forward-moving gust
      if (Math.random() < dt * 18) {
        pushParticle({
          x: w.x + (Math.random() - 0.5) * w.width * 0.7,
          y: w.y + (Math.random() - 0.5) * w.width * 0.7,
          z: 14 + Math.random() * 14,
          vx: -w.vx * 0.14 + (Math.random() - 0.5) * 40,
          vy: -w.vy * 0.14 + (Math.random() - 0.5) * 40,
          vz: 20,
          life: 0.28,
          maxLife: 0.28,
          radius: 4 + Math.random() * 3.5,
          color: '#e0f2fe',
          outline: '#38bdf8',
          kind: 'snow',
          rot: 0,
          vRot: 0,
        });
      }

      const hitWall =
        w.x < 10 || w.x > ARENA_WIDTH - 10 || w.y < 10 || w.y > ARENA_HEIGHT - 10;
      const hitObs = obstacles.some((obs) => circleHitsObstacle(w.x, w.y, 16, obs));
      if (hitWall || hitObs) {
        spawnBurst('impact-ring', w.x, w.y, 44, '#7dd3fc', '#ffffff', 0.32);
        spawnPuffs(w.x, w.y, 'ice', 5);
        windGusts.splice(i, 1);
        continue;
      }

      if (w.life <= 0) {
        windGusts.splice(i, 1);
      }
    }

    for (let i = portals.length - 1; i >= 0; i--) {
      portals[i].life -= dt;
      if (portals[i].life <= 0) portals.splice(i, 1);
    }

    for (let i = muzzles.length - 1; i >= 0; i--) {
      muzzles[i].life -= dt;
      if (muzzles[i].life <= 0) muzzles.splice(i, 1);
    }

    for (let i = trails.length - 1; i >= 0; i--) {
      trails[i].life -= dt;
      if (trails[i].life <= 0) trails.splice(i, 1);
    }
  };

  const reset = () => {
    particles.length = 0;
    bursts.length = 0;
    windGusts.length = 0;
    portals.length = 0;
    muzzles.length = 0;
    trails.length = 0;
  };

  /** Ground layer: trail ribbons, expanding burst shockwaves, portal floor vortices, ground cracks. */
  const renderGroundEffects = (
    ctx: CanvasRenderingContext2D,
    proj: ProjectorFn,
    zoom: number,
    animTime: number
  ) => {
    // Ground ribbons behind Ice Slide / Fire Dash / Bee Dash / Speed Crush / Target Rush
    for (const tr of trails) {
      const a = Math.max(0, tr.life / tr.maxLife);
      const pt = proj(tr.x, tr.y, 2);
      const s = pt.persp * zoom;
      ctx.save();
      ctx.globalAlpha = a * (tr.kind === 'ice' ? 0.65 : 0.72);
      if (tr.kind === 'ice') {
        ctx.fillStyle = '#bae6fd';
        ctx.strokeStyle = '#38bdf8';
      } else if (tr.kind === 'fire') {
        ctx.fillStyle = a > 0.5 ? '#fde047' : '#f97316';
        ctx.strokeStyle = '#dc2626';
      } else if (tr.kind === 'bee') {
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#d97706';
      } else if (tr.kind === 'crush') {
        ctx.fillStyle = '#fb923c';
        ctx.strokeStyle = '#ea580c';
      } else {
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#0284c7';
      }
      ctx.lineWidth = Math.max(1, 1.5 * s);
      ctx.beginPath();
      ctx.ellipse(pt.sx, pt.sy, tr.radius * (0.6 + a * 0.5) * s, tr.radius * 0.42 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      if (tr.kind === 'ice') ctx.stroke();
      ctx.restore();
    }

    // Twin Departure / Arrival Portal Floor Vortices (Jossy violet / Kweku crimson-shadow)
    for (const p of portals) {
      const t = Math.max(0, p.life / p.maxLife);
      const progress = 1 - t;
      const rad = p.arrival ? 24 + Math.sin(progress * Math.PI) * 52 : 58 * t + 10;
      const c1 = p.dark ? '#9333ea' : '#a855f7';
      const c2 = p.dark ? '#ef4444' : '#e879f9';
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.4);
      drawProjectedEllipse(ctx, proj, p.x, p.y, rad, 2, 24);
      ctx.fillStyle = p.dark ? `rgba(24, 9, 34, ${0.78 * t})` : `rgba(88, 28, 135, ${0.46 * t})`;
      ctx.fill();
      ctx.strokeStyle = c1;
      ctx.lineWidth = Math.max(2, 5.5 * t * zoom);
      ctx.stroke();

      // Inner rotating spiral arcs
      for (let i = 0; i < 3; i++) {
        const baseA = animTime * (p.dark ? -9 : 9) + (i * Math.PI * 2) / 3;
        ctx.strokeStyle = c2;
        ctx.lineWidth = Math.max(1.5, 3.2 * t * zoom);
        ctx.beginPath();
        for (let k = 0; k <= 8; k++) {
          const frac = k / 8;
          const r = rad * (0.2 + frac * 0.7);
          const a = baseA + frac * 1.9;
          const pt = proj(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 3);
          if (k === 0) ctx.moveTo(pt.sx, pt.sy);
          else ctx.lineTo(pt.sx, pt.sy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Expanding Ground Shockwaves & Fissures (exact radius matching server damage!)
    for (const b of bursts) {
      const t = Math.max(0, b.life / b.maxLife);
      const p = 1 - t;
      const easeOut = 1 - (1 - p) * (1 - p);
      const r = b.maxR * (0.2 + easeOut * 0.85);
      const cp = proj(b.x, b.y, 2);

      ctx.save();
      if (b.kind === 'crystal-burst') {
        // Large dramatic expanding Crystal Burst floor wave + 12 radial ice shards
        const fillAlpha = Math.max(0, t * 0.42);
        drawProjectedEllipse(ctx, proj, b.x, b.y, r, 2, 28);
        ctx.fillStyle = `rgba(129, 140, 248, ${fillAlpha})`;
        ctx.fill();
        ctx.strokeStyle = b.coreColor;
        ctx.globalAlpha = t;
        ctx.lineWidth = Math.max(2, (11 * t + 3) * zoom);
        ctx.stroke();

        // Outer crisp cyan shockwave rim reaching full authoritative 130px radius
        drawProjectedEllipse(ctx, proj, b.x, b.y, b.maxR * easeOut, 3, 28);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = Math.max(1.5, 4.5 * t * zoom);
        ctx.stroke();

        // Bright flash core at start of detonation
        if (p < 0.45) {
          const coreT = 1 - p / 0.45;
          drawProjectedEllipse(ctx, proj, b.x, b.y, b.maxR * 0.45 * (0.5 + coreT * 0.5), 4, 20);
          ctx.fillStyle = `rgba(255, 255, 255, ${coreT * 0.78})`;
          ctx.fill();
        }
      } else if (b.kind === 'quake') {
        // Snowquake expanding emerald shockwave + radial ground cracks
        drawProjectedEllipse(ctx, proj, b.x, b.y, r, 2, 28);
        ctx.strokeStyle = b.color;
        ctx.globalAlpha = t;
        ctx.lineWidth = Math.max(2.2, (12 * t + 3) * zoom);
        ctx.stroke();

        ctx.strokeStyle = '#064e3b';
        ctx.lineWidth = Math.max(1.5, 3.2 * t * zoom);
        for (let i = 0; i < 8; i++) {
          const a = b.seed + (i * Math.PI * 2) / 8;
          const p0 = proj(b.x + Math.cos(a) * 16, b.y + Math.sin(a) * 16, 2);
          const pMid = proj(
            b.x + Math.cos(a + 0.14) * (r * 0.52),
            b.y + Math.sin(a + 0.14) * (r * 0.52),
            2
          );
          const pEnd = proj(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r, 2);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(pMid.sx, pMid.sy);
          ctx.lineTo(pEnd.sx, pEnd.sy);
          ctx.stroke();
        }
      } else if (b.kind === 'blast' || b.kind === 'inferno') {
        // Explosive energy blast shockwave matching exact 105px/80px splash radius
        drawProjectedEllipse(ctx, proj, b.x, b.y, r, 2, 28);
        ctx.fillStyle = b.kind === 'blast' ? `rgba(251, 113, 133, ${0.42 * t})` : `rgba(249, 115, 22, ${0.44 * t})`;
        ctx.fill();
        ctx.strokeStyle = b.coreColor;
        ctx.globalAlpha = t;
        ctx.lineWidth = Math.max(2, (13 * t + 3) * zoom);
        ctx.stroke();
        if (p < 0.35) {
          const ft = 1 - p / 0.35;
          drawProjectedEllipse(ctx, proj, b.x, b.y, r * 0.58, 5, 20);
          ctx.fillStyle = `rgba(255, 255, 240, ${ft * 0.85})`;
          ctx.fill();
        }
      } else if (b.kind === 'heal-wave') {
        drawProjectedEllipse(ctx, proj, b.x, b.y, r, 2, 24);
        ctx.fillStyle = `rgba(74, 222, 128, ${0.18 * t})`;
        ctx.fill();
        ctx.strokeStyle = '#4ade80';
        ctx.globalAlpha = t;
        ctx.lineWidth = Math.max(1.8, 4 * t * zoom);
        ctx.stroke();
      } else if (b.kind === 'curse-slam') {
        drawProjectedEllipse(ctx, proj, b.x, b.y, r, 2, 6);
        ctx.strokeStyle = '#ef4444';
        ctx.globalAlpha = t;
        ctx.lineWidth = Math.max(2, 5 * t * zoom);
        ctx.stroke();
      } else if (b.kind === 'shield-pop' || b.kind === 'shield-shatter') {
        drawProjectedEllipse(ctx, proj, b.x, b.y, r, 3, 24);
        ctx.strokeStyle = b.color;
        ctx.globalAlpha = t;
        ctx.lineWidth = Math.max(1.8, 5 * t * zoom);
        ctx.stroke();
      } else {
        drawProjectedEllipse(ctx, proj, b.x, b.y, r, 3, 24);
        ctx.strokeStyle = b.color;
        ctx.globalAlpha = t;
        ctx.lineWidth = Math.max(1.5, 5.5 * t * zoom);
        ctx.stroke();
      }
      void cp;
      ctx.restore();
    }
  };

  /** Mid/chest-height effects: Crystal Burst 3D spikes, forward-moving swirling Wind Gusts, Portal beams, Muzzle flares. */
  const renderUpperEffects = (
    ctx: CanvasRenderingContext2D,
    proj: ProjectorFn,
    zoom: number,
    animTime: number
  ) => {
    // 1. 3D Crystal Burst & Blast rising vertical spikes/domes
    for (const b of bursts) {
      const t = Math.max(0, b.life / b.maxLife);
      const p = 1 - t;
      const easeOut = 1 - (1 - p) * (1 - p);

      if (b.kind === 'crystal-burst') {
        const spikeCount = 10;
        ctx.save();
        ctx.globalAlpha = Math.min(1, t * 1.25);
        for (let i = 0; i < spikeCount; i++) {
          const a = b.seed + (i * Math.PI * 2) / spikeCount;
          const dist = b.maxR * (0.22 + easeOut * 0.68);
          const bx = b.x + Math.cos(a) * dist;
          const by = b.y + Math.sin(a) * dist;
          const h = (26 + (i % 3) * 14) * Math.sin(Math.min(1, p * 1.3) * Math.PI * 0.85 + 0.15) * (0.35 + t * 0.65);
          const baseL = proj(bx - Math.sin(a) * 8, by + Math.cos(a) * 8, 0);
          const baseR = proj(bx + Math.sin(a) * 8, by - Math.cos(a) * 8, 0);
          const tip = proj(bx + Math.cos(a) * 10, by + Math.sin(a) * 10, h);
          ctx.fillStyle = i % 2 === 0 ? '#a5b4fc' : '#bae6fd';
          ctx.strokeStyle = '#312e81';
          ctx.lineWidth = Math.max(1.2, 1.8 * zoom);
          ctx.beginPath();
          ctx.moveTo(baseL.sx, baseL.sy);
          ctx.lineTo(tip.sx, tip.sy);
          ctx.lineTo(baseR.sx, baseR.sy);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      } else if (b.kind === 'blast' && p < 0.65) {
        const domeT = 1 - p / 0.65;
        const cp = proj(b.x, b.y, 18);
        const rad = b.maxR * 0.72 * (0.35 + (1 - domeT) * 0.72) * cp.persp * zoom;
        ctx.save();
        const grad = ctx.createRadialGradient(cp.sx, cp.sy, 2, cp.sx, cp.sy, Math.max(4, rad));
        grad.addColorStop(0, `rgba(255, 255, 240, ${domeT * 0.92})`);
        grad.addColorStop(0.5, `rgba(251, 113, 133, ${domeT * 0.55})`);
        grad.addColorStop(1, 'rgba(225, 29, 72, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cp.sx, cp.sy, Math.max(4, rad), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (b.kind === 'inferno' && p < 0.6) {
        const domeT = 1 - p / 0.6;
        const cp = proj(b.x, b.y, 16);
        const rad = b.maxR * 0.85 * (0.3 + (1 - domeT) * 0.78) * cp.persp * zoom;
        ctx.save();
        const grad = ctx.createRadialGradient(cp.sx, cp.sy, 2, cp.sx, cp.sy, Math.max(4, rad));
        grad.addColorStop(0, `rgba(254, 240, 138, ${domeT * 0.9})`);
        grad.addColorStop(0.55, `rgba(249, 115, 22, ${domeT * 0.6})`);
        grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cp.sx, cp.sy, Math.max(4, rad), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 2. Arrival Portal Vertical Light Column
    for (const p of portals) {
      if (!p.arrival) continue;
      const t = Math.max(0, p.life / p.maxLife);
      const base = proj(p.x, p.y, 0);
      const top = proj(p.x, p.y, 180 * t + 40);
      const w = (36 * t + 8) * base.persp * zoom;
      ctx.save();
      const beam = ctx.createLinearGradient(0, top.sy, 0, base.sy);
      beam.addColorStop(0, 'rgba(255, 255, 255, 0)');
      beam.addColorStop(0.5, p.dark ? `rgba(147, 51, 234, ${0.42 * t})` : `rgba(192, 132, 252, ${0.55 * t})`);
      beam.addColorStop(1, p.dark ? `rgba(239, 68, 68, ${0.55 * t})` : `rgba(255, 255, 255, ${0.65 * t})`);
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(top.sx - w * 0.45, top.sy);
      ctx.lineTo(top.sx + w * 0.45, top.sy);
      ctx.lineTo(base.sx + w, base.sy);
      ctx.lineTo(base.sx - w, base.sy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 3. FORWARD-MOVING SWIRLING WIND GUST ATTACK (travels visibly across the arena!)
    for (const w of windGusts) {
      const alpha = Math.max(0, Math.min(1, (w.life / w.maxLife) * 1.35));
      const head = proj(w.x, w.y, 20);
      const hs = head.persp * zoom;
      const perpX = -Math.sin(w.angle);
      const perpY = Math.cos(w.angle);

      ctx.save();
      ctx.globalAlpha = alpha;

      // Trailing sweeping air ribbons connecting historical positions
      if (w.trail.length >= 2) {
        for (const side of [-1, 0, 1]) {
          ctx.beginPath();
          for (let i = 0; i < w.trail.length; i++) {
            const frac = i / (w.trail.length - 1);
            const swirl = Math.sin(animTime * 24 + i * 0.9 + side * 2) * (6 + side * 4) * (0.45 + (1 - frac) * 0.75);
            const off = side * (w.width * 0.46) * (0.55 + frac * 0.45) + swirl;
            const tp = proj(w.trail[i].x + perpX * off, w.trail[i].y + perpY * off, 18 + Math.cos(animTime * 20 + i) * 6);
            if (i === 0) ctx.moveTo(tp.sx, tp.sy);
            else ctx.lineTo(tp.sx, tp.sy);
          }
          ctx.strokeStyle = side === 0 ? w.accent : w.color;
          ctx.lineWidth = Math.max(2, (side === 0 ? 5.5 : 3.5) * hs);
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }

      // Forward-curving crescent gust wall + swirling air rings in screen space along projected travel angle
      const back = proj(w.x - Math.cos(w.angle) * 28, w.y - Math.sin(w.angle) * 28, 20);
      const screenAng = Math.atan2(head.sy - back.sy, head.sx - back.sx);
      ctx.translate(head.sx, head.sy);
      ctx.rotate(screenAng);

      // Leading bright wind arc
      ctx.strokeStyle = w.accent;
      ctx.lineWidth = Math.max(3, 8 * hs);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-10 * hs, 0, w.width * 0.78 * hs, -0.95, 0.95);
      ctx.stroke();

      ctx.strokeStyle = w.color;
      ctx.lineWidth = Math.max(2, 4.5 * hs);
      ctx.beginPath();
      ctx.arc(-20 * hs, 0, w.width * 0.62 * hs, -0.82, 0.82);
      ctx.stroke();

      // Rotating mini-cyclone vortex coils inside the moving gust
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, 2.6 * hs);
      for (let i = 0; i < 2; i++) {
        const yOff = (i === 0 ? -1 : 1) * w.width * 0.34 * hs;
        const spin = animTime * 18 + i * Math.PI;
        ctx.beginPath();
        ctx.arc(-6 * hs, yOff, 9 * hs, spin, spin + Math.PI * 1.3);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Crisp Muzzle Launch Flares
    for (const m of muzzles) {
      const t = Math.max(0, m.life / m.maxLife);
      const mp = proj(m.x, m.y, 18);
      const back = proj(m.x - Math.cos(m.angle) * 20, m.y - Math.sin(m.angle) * 20, 18);
      const ang = Math.atan2(mp.sy - back.sy, mp.sx - back.sx);
      const ms = mp.persp * zoom * m.scale;
      ctx.save();
      ctx.translate(mp.sx, mp.sy);
      ctx.rotate(ang);
      ctx.globalAlpha = t;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.moveTo(22 * ms * t + 6 * ms, 0);
      ctx.lineTo(-4 * ms, -12 * ms * t);
      ctx.lineTo(2 * ms, 0);
      ctx.lineTo(-4 * ms, 12 * ms * t);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 5. Projected 3D Particles (puffs, crystal shards, sparks, embers, healing '+', feathers)
    for (const pt of particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      const pp = proj(pt.x, pt.y, pt.z);
      const ps = pp.persp * zoom;
      const r = pt.radius * (0.55 + alpha * 0.55) * ps;

      ctx.save();
      ctx.globalAlpha = Math.min(1, alpha * 1.2);
      ctx.translate(pp.sx, pp.sy);
      if (pt.kind === 'plus') {
        const len = Math.max(3, r);
        ctx.strokeStyle = pt.outline;
        ctx.lineWidth = Math.max(2.6, len * 0.62);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-len, 0);
        ctx.lineTo(len, 0);
        ctx.moveTo(0, -len);
        ctx.lineTo(0, len);
        ctx.stroke();
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1.5, len * 0.34);
        ctx.stroke();
      } else if (pt.kind === 'shard' || pt.kind === 'feather') {
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = pt.outline;
        ctx.lineWidth = Math.max(1, 1.5 * ps);
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.45);
        ctx.lineTo(r * 0.65, 0);
        ctx.lineTo(0, r * 1.15);
        ctx.lineTo(-r * 0.65, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (pt.kind === 'spark') {
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = pt.outline;
        ctx.lineWidth = Math.max(1, 1.2 * ps);
        ctx.beginPath();
        ctx.moveTo(r * 1.6, 0);
        ctx.lineTo(0, r * 0.45);
        ctx.lineTo(-r * 1.1, 0);
        ctx.lineTo(0, -r * 0.45);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = pt.outline;
        ctx.lineWidth = Math.max(1.1, 1.8 * ps);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  return {
    spawnPuffs,
    spawnImpactSparks,
    spawnBurst,
    spawnWindGust,
    spawnPortalRift,
    spawnMuzzleFlash,
    spawnTrailPoint,
    spawnHealSparkle,
    spawnWingFeather,
    spawnIceShatter,
    update,
    reset,
    renderGroundEffects,
    renderUpperEffects,
  };
}

/**
 * Renders Lia's Blade Wings formation FLAT on the angled 2.5D floor plane at exact server radius
 * (`BLADE_WINGS_RADIUS = 72`), with 6 gleaming crystalline blades and sweeping slash arcs.
 */
export function drawBladeWingsFloorRing(
  ctx: CanvasRenderingContext2D,
  proj: ProjectorFn,
  wx: number,
  wy: number,
  zoom: number,
  animTime: number
) {
  const r = BLADE_WINGS_RADIUS;
  const spin = animTime * 11.2;

  ctx.save();
  // Soft inner energy band
  drawProjectedEllipse(ctx, proj, wx, wy, r + 4, 4, 30);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.fill();

  // Rotating dashed outer perimeter matching exact server attack radius
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
  ctx.lineWidth = Math.max(2, 3 * zoom);
  ctx.setLineDash([12, 9]);
  drawProjectedEllipse(ctx, proj, wx, wy, r, 6, 30);
  ctx.stroke();
  ctx.setLineDash([]);

  // 6 orbiting crystalline wing-blades with crescent motion arcs
  const bladeCount = 6;
  for (let i = 0; i < bladeCount; i++) {
    const a = spin + (i * Math.PI * 2) / bladeCount;

    // Sweeping motion trail arc projected on angled floor
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.72)';
    ctx.lineWidth = Math.max(2, 5.5 * zoom);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let s = 0; s <= 6; s++) {
      const sa = a - 0.58 + (s / 6) * 0.54;
      const pt = proj(wx + Math.cos(sa) * r, wy + Math.sin(sa) * r, 16);
      if (s === 0) ctx.moveTo(pt.sx, pt.sy);
      else ctx.lineTo(pt.sx, pt.sy);
    }
    ctx.stroke();

    // Blade glyph oriented along tangent velocity in screen space
    const bp = proj(wx + Math.cos(a) * r, wy + Math.sin(a) * r, 18);
    const ahead = proj(wx + Math.cos(a + 0.18) * r, wy + Math.sin(a + 0.18) * r, 18);
    const screenAng = Math.atan2(ahead.sy - bp.sy, ahead.sx - bp.sx);
    const bs = bp.persp * zoom;
    ctx.save();
    ctx.translate(bp.sx, bp.sy);
    ctx.rotate(screenAng + Math.PI / 2);
    ctx.fillStyle = '#e0f2fe';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = Math.max(1.5, 2.2 * bs);
    ctx.beginPath();
    ctx.moveTo(0, -16 * bs);
    ctx.quadraticCurveTo(10 * bs, -4 * bs, 4.5 * bs, 12 * bs);
    ctx.lineTo(0, 7 * bs);
    ctx.lineTo(-4.5 * bs, 12 * bs);
    ctx.quadraticCurveTo(-10 * bs, -4 * bs, 0, -16 * bs);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -5 * bs, 2.4 * bs, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** Upgrades all persistent arena zones to distinctive 2.5D animated effects matching exact server radii. */
export function drawUpgradedZone(
  ctx: CanvasRenderingContext2D,
  proj: ProjectorFn,
  z: Pick<SnowballZoneState, 'x' | 'y' | 'r' | 'kind' | 'life' | 'maxLife'>,
  zoom: number,
  animTime: number
) {
  const t = Math.max(0, z.life / Math.max(0.01, z.maxLife));
  ctx.save();

  if (z.kind === 'blazing-storm') {
    // Roaring fiery storm ring with rotating flame tongues along perimeter
    drawProjectedEllipse(ctx, proj, z.x, z.y, z.r, 2, 30);
    ctx.fillStyle = `rgba(249, 115, 22, ${0.22 * t})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.9 * t})`;
    ctx.lineWidth = Math.max(2, 4.5 * zoom);
    ctx.stroke();

    const flames = 10;
    for (let i = 0; i < flames; i++) {
      const a = animTime * 5.2 + (i * Math.PI * 2) / flames;
      const fx = z.x + Math.cos(a) * z.r * 0.94;
      const fy = z.y + Math.sin(a) * z.r * 0.94;
      const fh = (20 + Math.sin(animTime * 16 + i * 2) * 8) * Math.min(1, t * 1.4);
      const base = proj(fx, fy, 2);
      const tip = proj(fx + Math.cos(a + 0.4) * 8, fy + Math.sin(a + 0.4) * 8, fh);
      const w = 9 * base.persp * zoom;
      ctx.fillStyle = i % 2 === 0 ? `rgba(251, 146, 60, ${0.85 * t})` : `rgba(253, 224, 71, ${0.85 * t})`;
      ctx.beginPath();
      ctx.moveTo(base.sx - w, base.sy);
      ctx.quadraticCurveTo(base.sx, base.sy - fh * 0.55 * zoom, tip.sx, tip.sy);
      ctx.quadraticCurveTo(base.sx + w * 0.4, base.sy - fh * 0.25 * zoom, base.sx + w, base.sy);
      ctx.closePath();
      ctx.fill();
    }
  } else if (z.kind === 'trap') {
    // Grounded crystalline snap-trap pad with pulsing jagged teeth
    const pulse = 1 + Math.sin(animTime * 5) * 0.05;
    drawProjectedEllipse(ctx, proj, z.x, z.y, z.r * pulse, 2, 20);
    ctx.fillStyle = 'rgba(20, 184, 166, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = Math.max(1.8, 2.8 * zoom);
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Inner interlocking frost teeth ring
    ctx.fillStyle = '#ccfbf1';
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = Math.max(1.2, 1.8 * zoom);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8 + animTime * 0.6;
      const b0 = proj(z.x + Math.cos(a - 0.14) * z.r * 0.52, z.y + Math.sin(a - 0.14) * z.r * 0.52, 2);
      const b1 = proj(z.x + Math.cos(a + 0.14) * z.r * 0.52, z.y + Math.sin(a + 0.14) * z.r * 0.52, 2);
      const tip = proj(z.x + Math.cos(a) * z.r * 0.28, z.y + Math.sin(a) * z.r * 0.28, 12);
      ctx.beginPath();
      ctx.moveTo(b0.sx, b0.sy);
      ctx.lineTo(tip.sx, tip.sy);
      ctx.lineTo(b1.sx, b1.sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (z.kind === 'quake') {
    const rad = z.r * (1.15 - t * 0.65);
    drawProjectedEllipse(ctx, proj, z.x, z.y, rad, 2, 28);
    ctx.strokeStyle = `rgba(52, 211, 153, ${t})`;
    ctx.lineWidth = Math.max(2, (8 * t + 2) * zoom);
    ctx.stroke();
  } else if (z.kind === 'blast') {
    const rad = z.r * (1.18 - t * 0.68);
    drawProjectedEllipse(ctx, proj, z.x, z.y, rad, 2, 28);
    ctx.fillStyle = `rgba(251, 113, 133, ${0.3 * t})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(254, 240, 138, ${0.95 * t})`;
    ctx.lineWidth = Math.max(2, (9 * t + 3) * zoom);
    ctx.stroke();
  } else {
    // Blizzard / Snowstorm: swirling layered vortex arms + orbiting snowflakes
    const isBlizz = z.kind === 'blizzard';
    drawProjectedEllipse(ctx, proj, z.x, z.y, z.r, 2, 28);
    ctx.fillStyle = isBlizz ? `rgba(96, 165, 250, ${0.24 * t})` : `rgba(56, 189, 248, ${0.18 * t})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(224, 242, 254, ${0.85 * t})`;
    ctx.lineWidth = Math.max(1.8, 3 * zoom);
    ctx.stroke();

    // Rotating spiral wind bands inside the zone
    const arms = isBlizz ? 4 : 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < arms; i++) {
      const baseA = animTime * (isBlizz ? 4.4 : 5.4) + (i * Math.PI * 2) / arms;
      ctx.strokeStyle = i % 2 === 0 ? `rgba(240, 249, 255, ${0.72 * t})` : `rgba(125, 211, 252, ${0.65 * t})`;
      ctx.lineWidth = Math.max(1.8, 3.6 * zoom);
      ctx.beginPath();
      for (let k = 0; k <= 8; k++) {
        const frac = k / 8;
        const rad = z.r * (0.24 + frac * 0.68);
        const a = baseA + frac * 1.45;
        const pt = proj(z.x + Math.cos(a) * rad, z.y + Math.sin(a) * rad, 8 + frac * 14);
        if (k === 0) ctx.moveTo(pt.sx, pt.sy);
        else ctx.lineTo(pt.sx, pt.sy);
      }
      ctx.stroke();
    }

    // Orbiting elevated snow crystals for unmistakable depth
    const flakes = isBlizz ? 8 : 5;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.9 * t})`;
    for (let i = 0; i < flakes; i++) {
      const a = animTime * 3.6 + (i * Math.PI * 2) / flakes;
      const fr = z.r * (0.35 + ((i * 37) % 10) * 0.058);
      const fz = 12 + ((i * 19 + Math.floor(animTime * 40)) % 34);
      const fp = proj(z.x + Math.cos(a) * fr, z.y + Math.sin(a) * fr, fz);
      ctx.beginPath();
      ctx.arc(fp.sx, fp.sy, Math.max(1.8, 3.1 * fp.persp * zoom), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/** Draws upgraded special projectiles (blast beam orb, inferno comet, glacial freeze spear, snowball). */
export function drawSpecialProjectile(
  ctx: CanvasRenderingContext2D,
  proj: ProjectorFn,
  b: SnowballProjectile,
  zoom: number,
  animTime: number
) {
  const gSh = proj(b.x, b.y, 0);
  const bp = proj(b.x, b.y, 18);
  const bs = bp.persp * zoom;

  // Ground shadow flat on angled floor
  ctx.fillStyle = 'rgba(16, 44, 82, 0.26)';
  ctx.beginPath();
  ctx.ellipse(
    gSh.sx,
    gSh.sy,
    b.radius * 0.95 * gSh.persp * zoom,
    b.radius * 0.44 * gSh.persp * zoom,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  if (b.kind === 'blast') {
    const tailWorld = proj(b.x - b.vx * 0.12, b.y - b.vy * 0.12, 18);
    const ang = Math.atan2(bp.sy - tailWorld.sy, bp.sx - tailWorld.sx);
    const tailLen = Math.max(38, Math.hypot(bp.sx - tailWorld.sx, bp.sy - tailWorld.sy));
    ctx.save();
    ctx.translate(bp.sx, bp.sy);
    ctx.rotate(ang);
    // Outer fiery plasma ribbon
    const grad = ctx.createLinearGradient(-tailLen, 0, 14 * bs, 0);
    grad.addColorStop(0, 'rgba(225, 29, 72, 0)');
    grad.addColorStop(0.45, 'rgba(251, 113, 133, 0.78)');
    grad.addColorStop(1, 'rgba(254, 240, 138, 0.98)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(-tailLen, -b.radius * 0.85 * bs, tailLen + 10 * bs, b.radius * 1.7 * bs, b.radius * bs);
    ctx.fill();

    // Orbiting shock-rings trailing behind the blast projectile
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(1.5, 2.5 * bs);
    for (let i = 0; i < 2; i++) {
      const rx = -14 * bs - i * 18 * bs;
      ctx.beginPath();
      ctx.ellipse(rx, 0, 3.5 * bs, (b.radius * (0.95 - i * 0.18)) * bs, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Glowing core orb
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#e11d48';
    ctx.lineWidth = Math.max(2.2, 3.4 * bs);
    ctx.beginPath();
    ctx.arc(0, 0, (b.radius + 3 + Math.sin(animTime * 28) * 1.2) * bs, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(2.5 * bs, -2 * bs, b.radius * 0.52 * bs, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (b.kind === 'inferno') {
    const tailWorld = proj(b.x - b.vx * 0.09, b.y - b.vy * 0.09, 18);
    const ang = Math.atan2(bp.sy - tailWorld.sy, bp.sx - tailWorld.sx);
    const tailLen = Math.max(28, Math.hypot(bp.sx - tailWorld.sx, bp.sy - tailWorld.sy));
    ctx.save();
    ctx.translate(bp.sx, bp.sy);
    ctx.rotate(ang);
    const grad = ctx.createLinearGradient(-tailLen, 0, 10 * bs, 0);
    grad.addColorStop(0, 'rgba(220, 38, 38, 0)');
    grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.78)');
    grad.addColorStop(1, 'rgba(254, 240, 138, 0.96)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(8 * bs, -b.radius * 0.9 * bs);
    ctx.lineTo(-tailLen, 0);
    ctx.lineTo(8 * bs, b.radius * 0.9 * bs);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = Math.max(2, 3.2 * bs);
    ctx.beginPath();
    ctx.arc(0, 0, (b.radius + 2.5) * bs, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(2 * bs, -1 * bs, b.radius * 0.48 * bs, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (b.kind === 'freeze') {
    const tailWorld = proj(b.x - b.vx * 0.08, b.y - b.vy * 0.08, 18);
    const ang = Math.atan2(bp.sy - tailWorld.sy, bp.sx - tailWorld.sx);
    const tailLen = Math.max(24, Math.hypot(bp.sx - tailWorld.sx, bp.sy - tailWorld.sy));
    ctx.save();
    ctx.translate(bp.sx, bp.sy);
    ctx.rotate(ang);
    const grad = ctx.createLinearGradient(-tailLen, 0, 12 * bs, 0);
    grad.addColorStop(0, 'rgba(6, 182, 212, 0)');
    grad.addColorStop(0.6, 'rgba(103, 232, 249, 0.72)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.95)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(10 * bs, -b.radius * 0.7 * bs);
    ctx.lineTo(-tailLen, 0);
    ctx.lineTo(10 * bs, b.radius * 0.7 * bs);
    ctx.closePath();
    ctx.fill();

    // Jagged glacial diamond crystal spearhead
    ctx.fillStyle = '#67e8f9';
    ctx.strokeStyle = '#0e7490';
    ctx.lineWidth = Math.max(2, 2.8 * bs);
    ctx.beginPath();
    ctx.moveTo((b.radius + 7) * bs, 0);
    ctx.lineTo(-2 * bs, -(b.radius + 1) * bs);
    ctx.lineTo(-(b.radius + 2) * bs, 0);
    ctx.lineTo(-2 * bs, (b.radius + 1) * bs);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(3 * bs, -2 * bs, 3.2 * bs, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Normal snowball with crisp motion trail puff
  const tr = proj(b.x - b.vx * 0.026, b.y - b.vy * 0.026, 18);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.beginPath();
  ctx.arc(tr.sx, tr.sy, b.radius * 0.85 * bs, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#1E5285';
  ctx.lineWidth = Math.max(1.8, 2.5 * bs);
  ctx.beginPath();
  ctx.arc(bp.sx, bp.sy, (b.radius + 1.5) * bs, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/** Draws branching 3D sky-to-ground lightning bolt with crackling forks and scorched ground ring. */
export function drawUpgradedLightningBolt(
  ctx: CanvasRenderingContext2D,
  proj: ProjectorFn,
  bolt: Pick<SnowballLightningBoltState, 'x' | 'y' | 'segments' | 'life' | 'maxLife'>,
  zoom: number
) {
  const alpha = Math.max(0, bolt.life / Math.max(0.01, bolt.maxLife));
  ctx.save();
  ctx.globalAlpha = alpha;

  // Ground impact electric ring & core flash
  const ringR = 54 * (1.25 - alpha * 0.55);
  drawProjectedEllipse(ctx, proj, bolt.x, bolt.y, ringR, 2, 24);
  ctx.fillStyle = `rgba(254, 240, 138, ${0.32 * alpha})`;
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = Math.max(2, (7 * alpha + 2) * zoom);
  ctx.stroke();

  const total = Math.max(1, bolt.segments.length - 1);
  const projectedSegs = bolt.segments.map((seg, sIdx) => {
    const zHeight = (1 - sIdx / total) * 330;
    return proj(seg.x, bolt.y, zHeight);
  });

  // Outer golden glow
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
  ctx.lineWidth = Math.max(4, (18 * alpha + 5) * zoom);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  projectedSegs.forEach((ps, sIdx) => {
    if (sIdx === 0) ctx.moveTo(ps.sx, ps.sy);
    else ctx.lineTo(ps.sx, ps.sy);
  });
  ctx.stroke();

  // Secondary crackling electric side forks
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = Math.max(1.8, (4.5 * alpha + 1) * zoom);
  for (let sIdx = 2; sIdx < projectedSegs.length - 1; sIdx += 2) {
    const base = projectedSegs[sIdx];
    const side = sIdx % 4 === 0 ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(base.sx, base.sy);
    ctx.lineTo(base.sx + side * 24 * zoom, base.sy + 18 * zoom);
    ctx.lineTo(base.sx + side * 38 * zoom, base.sy + 40 * zoom);
    ctx.stroke();
  }

  // Hot white inner core
  ctx.strokeStyle = '#fefce8';
  ctx.lineWidth = Math.max(2, (5.5 * alpha + 2) * zoom);
  ctx.beginPath();
  projectedSegs.forEach((ps, sIdx) => {
    if (sIdx === 0) ctx.moveTo(ps.sx, ps.sy);
    else ctx.lineTo(ps.sx, ps.sy);
  });
  ctx.stroke();

  ctx.restore();
}
