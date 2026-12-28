import type { SnowballCharacterDef } from '../../shared/snowballCharacters.ts';
import { BLADE_WINGS_RADIUS, angleToFacing8 } from '../../shared/snowball.ts';

export interface ActiveCharVisualFlags {
  shieldActive?: boolean;
  barrierStyle?: 'shield' | 'ward' | 'crown';
  frozen?: boolean;
  cursed?: boolean;
  slowed?: boolean;
  stunned?: boolean;
  blazing?: boolean;
  wingsActive?: boolean;
  skipFloorBlades?: boolean;
  healing?: boolean;
  dashing?: boolean;
  isClone?: boolean;
  throwAnim?: number; // 0..1 follow-through decay
  castAnim?: number; // 0..1 ability cast activation & recovery
  hitFlash?: number; // 0..1 recoil & white flash
  defeated?: boolean;
  victory?: boolean;
  abilityActive?: boolean;
}

function drawCurvedLash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: number,
  r: number
) {
  ctx.strokeStyle = '#141923';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.9, y - r * 0.4);
  ctx.quadraticCurveTo(x, y - r * 1.15, x + r * 0.95 + dir * 1.3, y - r * 0.55);
  ctx.stroke();
  // Small outer winged lash flick
  ctx.beginPath();
  ctx.moveTo(x + dir * (r * 0.85), y - r * 0.45);
  ctx.lineTo(x + dir * (r * 1.55), y - r * 0.95);
  ctx.stroke();
}

function drawPonytail(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  swingX: number,
  swingY: number,
  fill: string,
  stroke: string,
  scrunchyColor: string,
  isBeaded = false
) {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(anchorX - 3, anchorY + 2);
  ctx.quadraticCurveTo(
    anchorX + swingX * 0.55,
    anchorY - 11 + swingY * 0.25,
    anchorX + swingX * 1.25,
    anchorY - 1 + swingY * 0.75
  );
  ctx.quadraticCurveTo(
    anchorX + swingX * 1.05,
    anchorY + 10 + swingY * 0.65,
    anchorX + swingX * 0.35,
    anchorY + 5 + swingY * 0.35
  );
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Hair band / crystal scrunchy / gold beads
  if (isBeaded) {
    ctx.fillStyle = scrunchyColor;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(anchorX + i * 2.8, anchorY - 0.5 + Math.abs(i) * 0.8, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = scrunchyColor;
    ctx.beginPath();
    ctx.roundRect(anchorX - 4.5, anchorY - 3, 9, 5.5, 2.5);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawFlameHairLocs(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  isBack: boolean,
  leanX: number,
  animTime: number
) {
  const count = isBack ? 7 : 6;
  const startA = isBack ? Math.PI * 0.82 : Math.PI * 1.08;
  const endA = isBack ? Math.PI * 2.18 : Math.PI * 1.92;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const a = startA + (endA - startA) * t;
    const bx = cx + Math.cos(a) * 12;
    const by = cy + Math.sin(a) * 10 - (isBack ? 2 : 5);
    const len = 9 + (i % 2) * 3.5;
    const sway = Math.sin(animTime * 9 + i * 0.9) * 1.2 + leanX * 2.2;
    const tx = bx + Math.cos(a) * len + sway;
    const ty = by + Math.sin(a) * len - 2;

    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    // Glowing orange/yellow blazing highlight streak
    ctx.strokeStyle = i % 2 === 0 ? '#f97316' : '#fde047';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(bx + (tx - bx) * 0.25, by + (ty - by) * 0.25);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  }
}

export function drawHeroCharacter(
  ctx: CanvasRenderingContext2D,
  hero: SnowballCharacterDef,
  aimAngle: number,
  animTime: number,
  isMoving: boolean,
  ammo: number,
  flags: ActiveCharVisualFlags = {},
  facingAngle?: number
) {
  const v = hero.visual;
  const isFemale =
    v.presentation === 'female' ||
    (v.presentation !== 'male' &&
      v.outfitStyle !== 'rocker' &&
      v.outfitStyle !== 'devil' &&
      v.outfitStyle !== 'blazing-hero');

  // Movement drives visual orientation; Lia spins smoothly while Blade Wings are active!
  const baseOrient = facingAngle !== undefined ? facingAngle : aimAngle;
  const moveOrient = flags.wingsActive && !flags.defeated ? animTime * 11.2 : baseOrient;
  const dir8 = angleToFacing8(moveOrient);
  const cosF = Math.cos(moveOrient);
  const sinF = Math.sin(moveOrient);

  const isBackView = dir8 === 'n' || dir8 === 'ne' || dir8 === 'nw';
  const isStrictBack = dir8 === 'n';
  const isFrontView = dir8 === 's';
  const isSideView = dir8 === 'e' || dir8 === 'w';
  const facingLeft = cosF < -0.08;
  const faceDirX = Math.abs(cosF) < 0.1 ? 0 : Math.sign(cosF);
  const faceShiftX = isStrictBack || isFrontView ? 0 : cosF * (isSideView ? 6.2 : 4.2);

  // Female characters have a lively bounce; male characters have a grounded confident stride
  const strideFreq = isFemale ? 15.5 : 13.5;
  const stridePhase = isMoving && !flags.defeated ? Math.sin(animTime * strideFreq) : 0;
  const strideX = stridePhase * cosF * 5.8;
  const strideY = stridePhase * sinF * 4.2;
  const idleSway = !isMoving && !flags.defeated ? Math.sin(animTime * (isFemale ? 3.8 : 2.8)) : 0;

  const castAmt = Math.max(0, Math.min(1, flags.castAnim ?? 0));
  const castPop = Math.sin(castAmt * Math.PI) * 7.5;
  const hitRecoil = flags.hitFlash && flags.hitFlash > 0 ? flags.hitFlash : 0;

  const bob = flags.defeated
    ? 6
    : flags.victory
      ? -Math.abs(Math.sin(animTime * 7.5)) * 10
      : flags.wingsActive
        ? -4.5 - Math.abs(Math.sin(animTime * 14)) * 3.5
        : (isMoving
            ? -Math.abs(stridePhase) * (isFemale ? 3.1 : 2.2)
            : idleSway * (isFemale ? 1.5 : 0.95)) - castPop;

  const lean = flags.defeated
    ? (facingLeft ? -0.42 : 0.42)
    : hitRecoil > 0
      ? (facingLeft ? 0.22 : -0.22) * hitRecoil
      : flags.dashing
        ? (cosF >= 0 ? 0.24 : -0.24)
        : isMoving
          ? cosF * 0.085 + stridePhase * (isFemale ? 0.04 : 0.055) * (faceDirX || 1)
          : isFemale
            ? idleSway * 0.025
            : 0;

  // Secondary motion trail opposite movement direction (ponytails, braids, scarves, capes)
  const hairSwingX = isMoving ? -cosF * 11 + Math.sin(animTime * strideFreq + 0.8) * 2.2 : Math.sin(animTime * 3.1) * 1.6;
  const hairSwingY = isMoving ? Math.abs(sinF) * 4 + (sinF < -0.2 ? 5 : 0) : Math.cos(animTime * 3.1) * 0.8;

  const bladeSpin = flags.wingsActive ? animTime * 10.5 : 0;
  const throwAmt = Math.max(0, Math.min(1, flags.throwAnim ?? 0));

  // Silhouette proportions: distinct masculine vs feminine cartoon framing (NOT simply bigger/smaller!)
  const shoulderHalfW = isFemale ? 11.2 : 14.8;
  const waistHalfW = isFemale ? 9.8 : 13.4;
  const hemHalfW = isFemale ? 14.2 : 13.6;
  const torsoTopY = isFemale ? -9.5 : -10.5;
  const torsoBotY = isFemale ? 7.2 : 7.5;
  const headRadiusX = isFemale ? 15.2 : 15.6;
  const headRadiusY = isFemale ? 14.6 : 15.0;
  const headCY = -20.5;

  // Held snowball helper (drawn behind body when aiming up/away, in front when aiming down/sideways!)
  const drawHeldSnowball = () => {
    if (ammo <= 0 || flags.defeated) return;
    const reach = 20 + throwAmt * 11;
    const armOffset = Math.sin(animTime * strideFreq) * (isMoving ? 2 : 0) * (1 - throwAmt);
    const hx = Math.cos(aimAngle) * reach;
    const hy = Math.sin(aimAngle) * (12.5 + throwAmt * 6) - 3 + armOffset;
    // Small gloved hand reaching toward aimAngle independently of body facing
    ctx.fillStyle = isFemale ? v.secondaryColor : '#1f2937';
    ctx.strokeStyle = v.outlineColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(hx * 0.82, hy - 0.5, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = v.hasFieryAura ? '#fde047' : '#ffffff';
    ctx.strokeStyle = v.hasFieryAura ? '#ea580c' : '#2a5585';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, 6.2 + throwAmt * 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };

  // Back-accessory helpers so layering flips naturally in back view (`n`, `ne`, `nw`)!
  const drawWings = () => {
    if (!v.hasWings) return;
    const flap = Math.sin(animTime * (flags.wingsActive ? 22 : 11)) * 0.24;
    const spreadX = isSideView ? 0.72 : 1.0;
    ctx.save();
    if (v.outfitStyle === 'wings') {
      // Faceted crystalline fairy wings for Lia
      ctx.fillStyle = flags.wingsActive ? 'rgba(224, 242, 254, 0.94)' : 'rgba(186, 230, 253, 0.88)';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.8;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(spreadX, 1);
        ctx.translate(side * 9, -7);
        ctx.rotate(side * (0.28 - flap));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(side * 19, -12);
        ctx.lineTo(side * 15, -1);
        ctx.lineTo(side * 18, 5);
        ctx.lineTo(side * 8, 9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Lavender crystal facet line
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.72)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(side * 2, 0);
        ctx.lineTo(side * 13, -5);
        ctx.stroke();
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 1.8;
        ctx.restore();
      }
    } else {
      // Fluttering golden-tinted bee wings for Girly Bee
      ctx.fillStyle = 'rgba(254, 249, 195, 0.9)';
      ctx.strokeStyle = '#ca8a04';
      ctx.lineWidth = 1.7;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(spreadX, 1);
        ctx.translate(side * 11, -8);
        ctx.rotate(side * (0.35 - flap));
        ctx.beginPath();
        ctx.ellipse(side * 7, -3, 10, 5.5, side * 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  };

  const drawCape = () => {
    if (!v.hasCape) return;
    const wave = Math.sin(animTime * (isMoving ? 10.5 : 5.5)) * (isMoving ? 4.2 : 1.6);
    const trail = isMoving ? -cosF * 6.5 : 0;
    const fill =
      v.outfitStyle === 'princess'
        ? '#1d4ed8'
        : v.outfitStyle === 'devil'
          ? '#4c1d95'
          : '#111827';
    const trim =
      v.outfitStyle === 'princess'
        ? '#e0f2fe'
        : v.outfitStyle === 'devil'
          ? '#dc2626'
          : '#f97316';
    ctx.save();
    ctx.fillStyle = fill;
    ctx.strokeStyle = v.outlineColor;
    ctx.lineWidth = 2.1;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-shoulderHalfW * 0.88, torsoTopY + 1);
    ctx.lineTo(-hemHalfW - 6 + wave + trail, torsoBotY + 7);
    ctx.quadraticCurveTo(trail * 0.6, torsoBotY + 3, hemHalfW + 6 + wave + trail, torsoBotY + 7);
    ctx.lineTo(shoulderHalfW * 0.88, torsoTopY + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner lining / royal fur hem / flame trim
    ctx.strokeStyle = trim;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-hemHalfW - 4 + wave + trail, torsoBotY + 6);
    ctx.quadraticCurveTo(trail * 0.6, torsoBotY + 2, hemHalfW + 4 + wave + trail, torsoBotY + 6);
    ctx.stroke();

    if (v.outfitStyle === 'blazing-hero') {
      // Glowing gold lining along Chris Force's billowing coat
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-hemHalfW - 1 + wave + trail, torsoBotY + 4);
      ctx.lineTo(hemHalfW + 1 + wave + trail, torsoBotY + 4);
      ctx.stroke();
    }
    ctx.restore();
  };

  const drawBackpack = () => {
    if (!v.explorerGear) return;
    const bx = isBackView ? 0 : -cosF * 11 - (isStrictBack ? 0 : faceDirX * 2);
    ctx.save();
    ctx.fillStyle = v.backpackColor || '#7c4d2b';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.roundRect(bx - 8.5, -10.5, 17, 17.5, 4.5);
    ctx.fill();
    ctx.stroke();
    // Flap + gold buckle
    ctx.fillStyle = '#9a6035';
    ctx.beginPath();
    ctx.roundRect(bx - 8, -10.5, 16, 6.5, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#eab308';
    ctx.fillRect(bx - 2, -5.5, 4, 3);
    ctx.restore();
  };

  const drawBackHairSilhouette = () => {
    if (v.outfitStyle === 'ninja-ice') {
      // Sandy: high chestnut ponytail with gold beads!
      const anchorX = isBackView ? -cosF * 2 : -faceDirX * 9;
      const sx = isBackView ? hairSwingX * 0.65 - cosF * 4 : -faceDirX * 14 + hairSwingX * 0.55;
      drawPonytail(ctx, anchorX, headCY - 12, sx, hairSwingY - 2, '#6b2713', '#3b150a', '#f59e0b', true);
    } else if (v.outfitStyle === 'frost-girl') {
      // Eva: voluminous plum-purple high ponytail with icy cyan crystal scrunchy!
      const anchorX = isBackView ? -cosF * 2 : -faceDirX * 8;
      const sx = isBackView ? hairSwingX * 0.6 - cosF * 5 : -faceDirX * 14 + hairSwingX * 0.5;
      drawPonytail(ctx, anchorX, headCY - 13, sx, hairSwingY - 4, '#581c87', '#2e1065', '#67e8f9', false);
    } else if (v.outfitStyle === 'wings') {
      // Lia: high braided dark-blue puff with pale ice scrunchy
      const bx = isBackView ? -cosF * 2 : -faceDirX * 7;
      ctx.save();
      ctx.fillStyle = '#1e3a8a';
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(bx + hairSwingX * 0.16, headCY - 17, 9.2, 8.2, -faceDirX * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.roundRect(bx - 5, headCY - 12.5, 10, 4, 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (v.outfitStyle === 'princess') {
      // Princess Frost: silver-ice regal sculpted updo hair behind crown
      ctx.save();
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.ellipse(-cosF * 2, headCY - 5, 18.2, 16.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (v.outfitStyle === 'bee') {
      // Girly Bee: twin fluffy dark curly afro puffs with tiny golden bee hair clips!
      for (const side of [-1, 1]) {
        const px = side * (isSideView ? 8.5 : 13.5) + hairSwingX * 0.12;
        const py = headCY - 11.5;
        ctx.fillStyle = '#241c1a';
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(px, py, 7.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Tiny golden bee clip accent
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.ellipse(px + side * 2.2, py - 1.5, 2.8, 1.8, side * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(px + side * 1.4, py - 3.2, 1.2, 3.4);
      }
    } else if (v.outfitStyle === 'winter-scout' || v.explorerGear) {
      // Lani & Jossy: twin dark braids hanging cleanly on either side
      const braidColor = v.outfitStyle === 'winter-scout' ? '#231712' : '#1f1612';
      const beadColor = v.outfitStyle === 'winter-scout' ? '#fbbf24' : '#eab308';
      for (const side of [-1, 1]) {
        const sx = side * (isSideView ? 7 : 13.5);
        ctx.strokeStyle = braidColor;
        ctx.lineWidth = 4.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, headCY + 4);
        ctx.quadraticCurveTo(
          sx + side * 3 + hairSwingX * 0.25,
          headCY + 13,
          sx + side * 1.5 + hairSwingX * 0.35,
          headCY + 22
        );
        ctx.stroke();
        ctx.fillStyle = beadColor;
        ctx.beginPath();
        ctx.arc(sx + side * 2 + hairSwingX * 0.22, headCY + 16, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (v.outfitStyle === 'aketi-base') {
      // Aketi: long flowing silver-blue hair + side braid
      ctx.fillStyle = '#dbeafe';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(-cosF * 1.5, headCY - 1, 17.5, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#93c5fd';
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(12, headCY + 3);
      ctx.quadraticCurveTo(16 + hairSwingX * 0.2, headCY + 12, 13 + hairSwingX * 0.35, headCY + 21);
      ctx.stroke();
    } else if (v.outfitStyle === 'royal-baby') {
      // Adepa Baby: soft dark curly puffs under her royal crown
      ctx.fillStyle = '#1f1612';
      ctx.strokeStyle = '#422006';
      ctx.lineWidth = 1.8;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(side * 12.5, headCY - 6, 7.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  };

  ctx.save();
  if (flags.isClone) {
    ctx.globalAlpha = 0.72;
  } else if (flags.defeated) {
    ctx.globalAlpha = 0.58;
  }

  // Lia's Blade Wings fallback flat ring (skipped when SnowballFightArena draws the true 2.5D floor projection!)
  if (flags.wingsActive && !flags.skipFloorBlades) {
    ctx.save();
    const r = BLADE_WINGS_RADIUS;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.52)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, r, bladeSpin * 0.4, bladeSpin * 0.4 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const aura = ctx.createRadialGradient(0, 0, 12, 0, 0, r + 6);
    aura.addColorStop(0, 'rgba(186, 230, 253, 0.04)');
    aura.addColorStop(0.75, 'rgba(56, 189, 248, 0.12)');
    aura.addColorStop(1, 'rgba(125, 211, 252, 0.28)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 4; i++) {
      const a = bladeSpin + (i * Math.PI) / 2;
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r - 2, a - 0.72, a - 0.04);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, r - 4, a - 0.52, a - 0.08);
      ctx.stroke();

      const wx = Math.cos(a) * r;
      const wy = Math.sin(a) * r;
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(10, -4, 4, 12);
      ctx.lineTo(0, 7);
      ctx.lineTo(-4, 12);
      ctx.quadraticCurveTo(-10, -4, 0, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -4, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    for (let i = 0; i < 6; i++) {
      const sa = -bladeSpin * 0.75 + i * 1.05;
      const sr = r * (0.68 + ((i * 19) % 10) * 0.032);
      ctx.beginPath();
      ctx.arc(Math.cos(sa) * sr, Math.sin(sa) * sr, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Apply body bob, lean, energetic cast squash/stretch, and speed lines when dashing
  ctx.translate(0, bob);
  if (castAmt > 0.02) {
    const stretch = 1 + Math.sin(castAmt * Math.PI) * 0.14;
    ctx.scale(1 / Math.sqrt(stretch), stretch);
  } else if (hitRecoil > 0.05) {
    const squash = 1 + hitRecoil * 0.11;
    ctx.scale(squash, 1 / squash);
  }
  ctx.rotate(lean);

  // Crisp speed wind streaks slicing past character during dashes / rushes / ice slides
  if (flags.dashing && !flags.defeated) {
    ctx.save();
    ctx.strokeStyle = v.hasFieryAura ? 'rgba(253, 224, 71, 0.85)' : 'rgba(224, 242, 254, 0.88)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    const dir = cosF >= 0 ? -1 : 1;
    for (let i = 0; i < 3; i++) {
      const sy = -28 + i * 16;
      const sx = dir * (16 + ((animTime * 90 + i * 11) % 14));
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dir * 18, sy + sinF * 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Ability power ring underneath hero during active abilities
  if (flags.abilityActive && !flags.wingsActive && !flags.defeated) {
    ctx.save();
    ctx.strokeStyle = v.accentColor || '#FFD859';
    ctx.lineWidth = 2.6;
    ctx.globalAlpha *= 0.72;
    ctx.beginPath();
    ctx.ellipse(0, 12, 25 + Math.sin(animTime * 14) * 3, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Fiery Aura (Chris Force signature or active blazing storm)
  if (v.hasFieryAura || flags.blazing) {
    ctx.save();
    const pulse = 1 + Math.sin(animTime * 10) * 0.1;
    const grad = ctx.createRadialGradient(0, -10, 8, 0, -10, (flags.blazing ? 56 : 36) * pulse);
    grad.addColorStop(0, 'rgba(253, 224, 71, 0.58)');
    grad.addColorStop(0.55, 'rgba(249, 115, 22, 0.38)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -10, (flags.blazing ? 56 : 36) * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Healing Snow warm light beam + glowing green-gold aura
  if (flags.healing) {
    ctx.save();
    const beam = ctx.createLinearGradient(0, -76, 0, 16);
    beam.addColorStop(0, 'rgba(74, 222, 128, 0)');
    beam.addColorStop(0.55, 'rgba(74, 222, 128, 0.28)');
    beam.addColorStop(1, 'rgba(254, 240, 138, 0.36)');
    ctx.fillStyle = beam;
    ctx.fillRect(-20, -76, 40, 92);
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.ellipse(0, 10, 26 + Math.sin(animTime * 8) * 3, 11, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Held snowball behind torso when aiming upward/away from camera
  if (Math.sin(aimAngle) < -0.25) {
    drawHeldSnowball();
  }

  // Layer behind torso when facing front/sideways
  if (!isBackView) {
    drawCape();
    drawWings();
    drawBackpack();
  }

  // ── Legs & Boots (stride aligns naturally with 8-way movement direction!) ──
  ctx.save();
  ctx.strokeStyle = v.outlineColor;
  ctx.lineWidth = 2.1;
  const footSpreadX = isSideView ? 4.5 : 6.8;
  const leftFootX = -footSpreadX + strideX * 0.72;
  const rightFootX = footSpreadX - strideX * 0.72;
  const leftFootY = 10.2 + strideY * 0.75;
  const rightFootY = 10.2 - strideY * 0.75;

  const legColor =
    v.outfitStyle === 'ninja-ice' ||
    v.outfitStyle === 'devil' ||
    v.outfitStyle === 'blazing-hero' ||
    v.outfitStyle === 'rocker'
      ? '#1f2937'
      : v.outfitStyle === 'frost-girl'
        ? '#f9a8d4'
        : v.outfitStyle === 'winter-scout'
          ? '#1e293b'
          : v.explorerGear
            ? '#d6b47c'
            : v.secondaryColor;

  ctx.fillStyle = legColor;
  ctx.beginPath();
  ctx.roundRect(leftFootX - 4.2, 2.5, 8.4, Math.max(4, leftFootY - 2.5), 3);
  ctx.roundRect(rightFootX - 4.2, 2.5, 8.4, Math.max(4, rightFootY - 2.5), 3);
  ctx.fill();
  ctx.stroke();

  // Glowing cyan knee pads on Sandy's dark cargo pants!
  if (v.outfitStyle === 'ninja-ice') {
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(leftFootX - 3, 5.2, 6, 3.2, 1.2);
    ctx.roundRect(rightFootX - 3, 5.2, 6, 3.2, 1.2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = v.outlineColor;
    ctx.lineWidth = 2.1;
  }

  // Boots / sneakers
  const bootColor =
    v.outfitStyle === 'ninja-ice'
      ? '#d97706'
      : v.outfitStyle === 'winter-scout'
        ? '#0f766e'
        : v.outfitStyle === 'frost-girl'
          ? '#ec4899'
          : v.outfitStyle === 'rocker'
            ? '#15803d'
            : v.outfitStyle === 'devil' || v.outfitStyle === 'blazing-hero'
              ? '#b91c1c'
              : v.explorerGear
                ? '#5c3317'
                : v.secondaryColor;
  const bootW = isFemale ? 5.2 : 6.2;
  ctx.fillStyle = bootColor;
  ctx.beginPath();
  ctx.ellipse(leftFootX + cosF * 1.4, leftFootY, bootW, 4.1, 0, 0, Math.PI * 2);
  ctx.ellipse(rightFootX + cosF * 1.4, rightFootY, bootW, 4.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // ── Torso (Distinct Feminine Tapered Jacket vs Masculine Broad-Shouldered Silhouette) ──
  ctx.save();
  ctx.fillStyle = v.outfitStyle === 'blazing-hero' ? '#111827' : v.primaryColor;
  ctx.strokeStyle = v.outlineColor;
  ctx.lineWidth = 2.3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-shoulderHalfW, torsoTopY + 2);
  ctx.quadraticCurveTo(0, torsoTopY - 3, shoulderHalfW, torsoTopY + 2);
  ctx.quadraticCurveTo(waistHalfW + 1.5, -1, hemHalfW, torsoBotY);
  ctx.quadraticCurveTo(0, torsoBotY + 3.2, -hemHalfW, torsoBotY);
  ctx.quadraticCurveTo(-waistHalfW - 1.5, -1, -shoulderHalfW, torsoTopY + 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Side arms swinging subtly opposite legs for lively locomotion
  const armSwing = stridePhase * 3.2;
  const armColor = v.outfitStyle === 'blazing-hero' ? '#1f2937' : v.primaryColor;
  for (const side of [-1, 1]) {
    if (isSideView && side * faceDirX > 0) continue; // far arm tucked cleanly in side profile
    const ax = side * (shoulderHalfW + 1.6);
    const ay = torsoTopY + 7 + side * armSwing * 0.55;
    ctx.fillStyle = armColor;
    ctx.strokeStyle = v.outlineColor;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.ellipse(ax, ay, isFemale ? 3.5 : 4.3, 5.4, side * -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Front outfit details (hidden in strict back view!)
  if (!isBackView) {
    if (v.outfitStyle === 'bee') {
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(-waistHalfW - 1, -3.5, (waistHalfW + 1) * 2, 3.6);
      ctx.fillRect(-hemHalfW + 1, 2.2, (hemHalfW - 1) * 2, 3.6);
      // Fuzzy yellow-black collar
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-10.5, torsoTopY - 1.5, 21, 5.2, 2.6);
      ctx.fill();
      ctx.stroke();
    } else if (v.outfitStyle === 'ninja-ice') {
      // Sandy: white fur hood collar + glowing sky-blue flowing scarf
      ctx.fillStyle = '#fef3c7';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-11, torsoTopY - 2, 22, 5.5, 2.8);
      ctx.fill();
      ctx.stroke();
      // Sky-blue scarf front + fluttering tail
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-9.5, torsoTopY + 0.5, 19, 5, 2.4);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(2 + faceShiftX * 0.4, torsoTopY + 4);
      ctx.quadraticCurveTo(
        -faceDirX * 8 + hairSwingX * 0.7,
        torsoTopY + 12,
        -faceDirX * 13 + hairSwingX * 0.9,
        torsoTopY + 16
      );
      ctx.lineTo(-faceDirX * 9 + hairSwingX * 0.9, torsoTopY + 19);
      ctx.quadraticCurveTo(-faceDirX * 4 + hairSwingX * 0.4, torsoTopY + 12, -1 + faceShiftX * 0.4, torsoTopY + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (v.outfitStyle === 'winter-scout') {
      // Lani: fluffy white fur parka collar + warm mustard scarf + utility belt pouch
      ctx.fillStyle = '#f0fdfa';
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-11.5, torsoTopY - 2, 23, 5.4, 2.6);
      ctx.fill();
      ctx.stroke();
      // Mustard scarf
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-8.5, torsoTopY + 1, 17, 4.6, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(2 + faceShiftX * 0.35, torsoTopY + 4, 4.5, 8.5);
      // Utility belt + glowing cyan vial
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-waistHalfW, 2.2, waistHalfW * 2, 3.2);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-7, 1.5, 3, 5);
    } else if (v.outfitStyle === 'frost-girl') {
      // Eva: cropped pink & sky-blue jacket over dark inner top with cyan snowflake emblem!
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-5.5, torsoTopY + 2, 11, 14);
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-11.5, torsoTopY - 2, 23, 5.2, 2.5);
      ctx.fill();
      ctx.stroke();
      // Glowing cyan stripe accents
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-shoulderHalfW + 1.8, -2, 3.2, 6);
      ctx.fillRect(shoulderHalfW - 5, -2, 3.2, 6);
      ctx.beginPath();
      ctx.arc(faceShiftX * 0.35, -1, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (v.outfitStyle === 'princess') {
      // Princess Frost: royal fur trim & golden snowflake clasps
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-11.5, torsoTopY - 2, 23, 5.4, 2.7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-4.5, torsoTopY + 2, 9, 14);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0, -2.5, 2.2, 0, Math.PI * 2);
      ctx.arc(0, 3.2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (v.outfitStyle === 'wings') {
      // Lia: sky-blue & lavender puffer jacket with white fur collar + central zip
      ctx.fillStyle = '#f0f9ff';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(-11, torsoTopY - 2, 22, 5, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#a78bfa';
      ctx.fillRect(-2.4, torsoTopY + 2, 4.8, 13.5);
      ctx.fillRect(-hemHalfW + 1, torsoBotY - 2.4, (hemHalfW - 1) * 2, 2.6);
    } else if (v.outfitStyle === 'aketi-base') {
      ctx.fillStyle = '#6d9cd2';
      ctx.fillRect(-3.2, torsoTopY + 1, 6.4, 15.5);
      ctx.fillStyle = '#f8fbff';
      ctx.strokeStyle = '#6d9cd2';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-12, torsoTopY - 1.5, 24, 5.6, 2.6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(3.5, -5, 4.6, 10);
    } else if (v.explorerGear) {
      ctx.fillStyle = '#d6b47c';
      ctx.fillRect(-hemHalfW + 2, 1.4, (hemHalfW - 2) * 2, 5.2);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-3.2, 1.4, 6.4, 5.2);
      ctx.fillStyle = '#eab308';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-9, 4.5, 3.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (v.outfitStyle === 'rocker') {
      // Eddie: broad green & gold streetwear hoodie + straps + snowflake chest emblem!
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-9.5, torsoTopY + 1, 3.2, 14);
      ctx.fillRect(6.3, torsoTopY + 1, 3.2, 14);
      // Center green tee snowflake emblem
      ctx.fillStyle = '#14532d';
      ctx.fillRect(-5.5, torsoTopY + 2, 11, 13.5);
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -4.5);
      ctx.lineTo(0, 3.5);
      ctx.moveTo(-4, -0.5);
      ctx.lineTo(4, -0.5);
      ctx.stroke();
    } else if (v.outfitStyle === 'devil') {
      // Kweku Bonsam: open dark purple coat + crimson lapels + glowing flame chest emblem!
      ctx.fillStyle = '#111827';
      ctx.fillRect(-5.8, torsoTopY + 1, 11.6, 15.5);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-8.6, torsoTopY + 1, 2.8, 14.5);
      ctx.fillRect(5.8, torsoTopY + 1, 2.8, 14.5);
      // Glowing flame emblem
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.quadraticCurveTo(4.2, -1, 0, 3.2);
      ctx.quadraticCurveTo(-4.2, -1, 0, -6.5);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0, -0.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (v.outfitStyle === 'blazing-hero') {
      // Chris Force: open black & crimson jacket with glowing gold trim + crown chest emblem!
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-9.2, torsoTopY + 1, 3.4, 15);
      ctx.fillRect(5.8, torsoTopY + 1, 3.4, 15);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(-4.5, 0.5);
      ctx.lineTo(-4.5, -5.5);
      ctx.lineTo(-1.8, -2.5);
      ctx.lineTo(0, -6.5);
      ctx.lineTo(1.8, -2.5);
      ctx.lineTo(4.5, -5.5);
      ctx.lineTo(4.5, 0.5);
      ctx.closePath();
      ctx.fill();
      // Gold belt buckle
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-3.6, 3.5, 7.2, 3.2);
    }
  } else {
    // Back-view jacket/hood details so moving UP clearly shows the character's back!
    if (v.outfitStyle === 'ninja-ice') {
      // Flowing sky-blue scarf trailing across back!
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-10.5, torsoTopY, 21, 5.2, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-2, torsoTopY + 4);
      ctx.quadraticCurveTo(hairSwingX * 0.7, torsoTopY + 13, hairSwingX, torsoTopY + 19);
      ctx.lineTo(hairSwingX + 5.5, torsoTopY + 17);
      ctx.quadraticCurveTo(hairSwingX * 0.5 + 3, torsoTopY + 11, 3.5, torsoTopY + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (v.outfitStyle === 'rocker') {
      // Back of Eddie's green hoodie hood & gold straps
      ctx.fillStyle = '#15803d';
      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, torsoTopY + 4, 10.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-8, -2, 16, 2.4);
    } else if (v.outfitStyle === 'bee') {
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(-waistHalfW - 1, -3.5, (waistHalfW + 1) * 2, 3.6);
      ctx.fillRect(-hemHalfW + 1, 2.2, (hemHalfW - 1) * 2, 3.6);
    } else if (v.outfitStyle === 'blazing-hero') {
      // Glowing gold spine flame crest on back of Chris Force's trench coat
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(5, 2);
      ctx.lineTo(0, 5.5);
      ctx.lineTo(-5, 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0, 0, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Back hair drawn behind head when facing front/sides
  if (!isBackView) {
    drawBackHairSilhouette();
  }

  // ── Head (Distinct Feminine Oval vs Masculine Slightly Squarer Jaw!) ──
  ctx.save();
  ctx.fillStyle = isBackView && !v.explorerGear ? v.hairColor : v.skinTone;
  ctx.strokeStyle = v.outlineColor;
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  if (isFemale) {
    ctx.ellipse(0, headCY, headRadiusX, headRadiusY, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(-headRadiusX, headCY - 2);
    ctx.quadraticCurveTo(-headRadiusX, headCY - headRadiusY - 2, 0, headCY - headRadiusY - 1);
    ctx.quadraticCurveTo(headRadiusX, headCY - headRadiusY - 2, headRadiusX, headCY - 2);
    ctx.quadraticCurveTo(headRadiusX, headCY + headRadiusY * 0.85, 7, headCY + headRadiusY * 0.96);
    ctx.quadraticCurveTo(0, headCY + headRadiusY * 1.04, -7, headCY + headRadiusY * 0.96);
    ctx.quadraticCurveTo(-headRadiusX, headCY + headRadiusY * 0.85, -headRadiusX, headCY - 2);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // In diagonal back view (`ne`/`nw`), show a subtle sliver of cheek/ear on the turning side
  if (isBackView && !isStrictBack) {
    ctx.fillStyle = v.skinTone;
    ctx.beginPath();
    ctx.ellipse(faceDirX * (headRadiusX - 2.6), headCY + 2.5, 4.2, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Small front/side ear hint for readability
  if (!isBackView && Math.abs(cosF) > 0.3) {
    ctx.fillStyle = v.skinTone;
    ctx.strokeStyle = v.outlineColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(-faceDirX * (headRadiusX - 1), headCY + 2, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Hair cap / bangs / hood
  if (v.outfitStyle === 'blazing-hero') {
    drawFlameHairLocs(ctx, 0, headCY, isBackView, isMoving ? -cosF : 0, animTime);
  } else if (v.outfitStyle === 'devil') {
    // Deep purple hood with crimson inner trim framing braided orange-streaked hair
    ctx.fillStyle = '#3b0764';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (isBackView) {
      ctx.ellipse(0, headCY - 1, headRadiusX + 1.6, headRadiusY + 1.4, 0, 0, Math.PI * 2);
    } else {
      ctx.arc(0, headCY - 2, headRadiusX + 1.8, Math.PI * 0.88, Math.PI * 2.12);
    }
    ctx.fill();
    ctx.stroke();
    if (!isBackView) {
      // Glowing orange-streaked braids peeking under hood
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-4, headCY - 11);
      ctx.lineTo(-2, headCY - 6);
      ctx.moveTo(4, headCY - 11);
      ctx.lineTo(2, headCY - 6);
      ctx.stroke();
    }
  } else if (!v.explorerGear && !isBackView) {
    ctx.fillStyle = v.hairColor;
    ctx.beginPath();
    ctx.arc(0, headCY - 3.5, headRadiusX - 0.5, Math.PI * 0.96, Math.PI * 2.04);
    ctx.fill();

    // Sweeping face-framing side strands for female heroes!
    if (v.outfitStyle === 'ninja-ice' || v.outfitStyle === 'frost-girl' || v.outfitStyle === 'wings' || v.outfitStyle === 'princess') {
      ctx.strokeStyle = v.hairColor;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * (headRadiusX - 3), headCY - 9);
        ctx.quadraticCurveTo(side * (headRadiusX + 1.2), headCY, side * (headRadiusX - 4), headCY + 7);
        ctx.stroke();
      }
      if (v.outfitStyle === 'ninja-ice') {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(-headRadiusX + 2.5, headCY - 2, 1.8, 0, Math.PI * 2);
        ctx.arc(headRadiusX - 2.5, headCY - 2, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Hats / Crowns / Horns
  if (v.explorerGear) {
    ctx.fillStyle = '#6b4226';
    ctx.strokeStyle = '#3b200d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, headCY - 10, 21, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7c4d2b';
    ctx.beginPath();
    ctx.arc(0, headCY - 11, 12, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#eab308';
    ctx.fillRect(-11.5, headCY - 13.5, 23, 3.2);
  } else if (v.hatColor) {
    ctx.fillStyle = v.hatColor;
    ctx.strokeStyle = v.outlineColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, headCY - 5, headRadiusX + 0.5, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle =
      v.outfitStyle === 'aketi-base'
        ? '#93c5fd'
        : v.outfitStyle === 'rocker'
          ? '#16a34a'
          : v.outfitStyle === 'winter-scout'
            ? '#0d9488'
            : v.secondaryColor;
    ctx.beginPath();
    ctx.roundRect(-headRadiusX - 0.5, headCY - 9.5, (headRadiusX + 0.5) * 2, 6.2, 3);
    ctx.fill();
    ctx.stroke();
    // Knit beanie gold badge for Eddie & Lani!
    if (!isBackView && (v.outfitStyle === 'rocker' || v.outfitStyle === 'winter-scout')) {
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(faceShiftX * 0.45 - 3.6, headCY - 9, 7.2, 4.6, 1.5);
      ctx.fill();
      ctx.stroke();
    } else if (v.outfitStyle === 'aketi-base') {
      ctx.fillStyle = '#f8fbff';
      ctx.beginPath();
      ctx.arc(0, headCY - 20.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (v.hasCrown) {
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-11, headCY - 11.5);
    ctx.lineTo(-9, headCY - 22.5);
    ctx.lineTo(-3, headCY - 15.5);
    ctx.lineTo(0, headCY - 24.5);
    ctx.lineTo(3, headCY - 15.5);
    ctx.lineTo(9, headCY - 22.5);
    ctx.lineTo(11, headCY - 11.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isBackView && v.outfitStyle === 'princess') {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, headCY - 16, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (v.hasHorns) {
    ctx.fillStyle = '#991b1b';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 9.5, headCY - 9.5);
      ctx.quadraticCurveTo(side * 20, headCY - 24, side * 16, headCY - 30);
      ctx.quadraticCurveTo(side * 6.5, headCY - 21, side * 5, headCY - 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Subtle dark horn bands
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(side * 8.5, headCY - 15);
      ctx.lineTo(side * 13.5, headCY - 16.5);
      ctx.stroke();
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 2;
    }
  }

  // Facial Features (ONLY when facing front, front-diagonal, or side — hidden cleanly in back views!)
  if (!isBackView) {
    const eyeSpan = isSideView ? 3.5 : 5.2;
    const eyeY = headCY + 2.5;
    const leftEyeX = faceShiftX - eyeSpan;
    const rightEyeX = faceShiftX + eyeSpan;
    const leftScaleX = isSideView && faceDirX > 0 ? 0.68 : 1;
    const rightScaleX = isSideView && faceDirX < 0 ? 0.68 : 1;

    if (v.hasHorns || v.outfitStyle === 'blazing-hero') {
      // Fierce glowing golden-amber eyes for Kweku Bonsam & Chris Force
      for (const [ex, sx] of [
        [leftEyeX, leftScaleX],
        [rightEyeX, rightScaleX],
      ] as const) {
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, 3.1 * sx, 2.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = v.hasHorns ? '#ef4444' : '#ea580c';
        ctx.beginPath();
        ctx.arc(ex + faceDirX * 0.6, eyeY, 1.25, 0, Math.PI * 2);
        ctx.fill();
      }
      // Bold angled masculine eyebrows
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(leftEyeX - 3.6, eyeY - 4.8);
      ctx.lineTo(leftEyeX + 2.8, eyeY - 2.6);
      ctx.moveTo(rightEyeX + 3.6, eyeY - 4.8);
      ctx.lineTo(rightEyeX - 2.8, eyeY - 2.6);
      ctx.stroke();
      // Confident smirk
      ctx.strokeStyle = v.hasHorns ? '#fde047' : '#431407';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 3.4, eyeY + 6.5);
      ctx.quadraticCurveTo(faceShiftX + 1.2, eyeY + 8.6, faceShiftX + 4.4, eyeY + 5.6);
      ctx.stroke();
    } else if (isFemale) {
      // Expressive feminine eyes with crisp upper eyelashes, brighter sparkle, rosy blush & warm smile
      for (const [ex, sx, dir] of [
        [leftEyeX, leftScaleX, -1],
        [rightEyeX, rightScaleX, 1],
      ] as const) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, 3.0 * sx, 2.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1f2937';
        ctx.beginPath();
        ctx.ellipse(ex + faceDirX * 0.5, eyeY, 1.9 * sx, 2.1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex - 0.8 + faceDirX * 0.3, eyeY - 1.0, 0.9, 0, Math.PI * 2);
        ctx.fill();
        drawCurvedLash(ctx, ex, eyeY, dir, 2.8 * sx);
      }
      // Soft arched eyebrows
      ctx.strokeStyle = v.hairColor;
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(leftEyeX - 2.6, eyeY - 5.2);
      ctx.quadraticCurveTo(leftEyeX, eyeY - 6.8, leftEyeX + 2.6, eyeY - 5.2);
      ctx.moveTo(rightEyeX - 2.6, eyeY - 5.2);
      ctx.quadraticCurveTo(rightEyeX, eyeY - 6.8, rightEyeX + 2.6, eyeY - 5.2);
      ctx.stroke();
      // Rosy cheeks + smile
      ctx.fillStyle = 'rgba(251, 113, 133, 0.42)';
      ctx.beginPath();
      ctx.ellipse(leftEyeX - 2.8, eyeY + 4.4, 2.5, 1.5, 0, 0, Math.PI * 2);
      ctx.ellipse(rightEyeX + 2.8, eyeY + 4.4, 2.5, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 3.6, eyeY + 6.4);
      ctx.quadraticCurveTo(faceShiftX, eyeY + 9.2, faceShiftX + 3.6, eyeY + 6.4);
      ctx.stroke();
    } else {
      // Eddie (male): determined amber-brown eyes, thick angled brows, wide confident toothy grin!
      for (const [ex, sx] of [
        [leftEyeX, leftScaleX],
        [rightEyeX, rightScaleX],
      ] as const) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, 2.9 * sx, 2.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.arc(ex + faceDirX * 0.5, eyeY, 1.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.arc(ex + faceDirX * 0.5, eyeY, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      // Thick bold brows
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(leftEyeX - 3.2, eyeY - 4.8);
      ctx.lineTo(leftEyeX + 2.8, eyeY - 2.9);
      ctx.moveTo(rightEyeX + 3.2, eyeY - 4.8);
      ctx.lineTo(rightEyeX - 2.8, eyeY - 2.9);
      ctx.stroke();
      // Wide confident grin
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(faceShiftX - 4.4, eyeY + 5.6);
      ctx.quadraticCurveTo(faceShiftX, eyeY + 9.4, faceShiftX + 4.4, eyeY + 5.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();

  // Back accessories & hair drawn IN FRONT of head/torso when moving UP (`n`, `ne`, `nw`)!
  if (isBackView) {
    drawBackHairSilhouette();
    drawCape();
    drawWings();
    drawBackpack();
  }

  // Held snowball in front when aiming sideways or downward
  if (Math.sin(aimAngle) >= -0.25) {
    drawHeldSnowball();
  }

  // Victory celebration sparkle stars above head
  if (flags.victory) {
    ctx.save();
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 3; i++) {
      const a = animTime * 3.5 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(a) * 22;
      const sy = -42 + Math.sin(a * 2) * 5;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Hit recoil flash highlight + impact ring
  if (flags.hitFlash && flags.hitFlash > 0.05) {
    ctx.save();
    ctx.fillStyle = `rgba(255, 245, 245, ${Math.min(0.68, flags.hitFlash * 0.68)})`;
    ctx.beginPath();
    ctx.arc(0, -10, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(254, 240, 138, ${flags.hitFlash * 0.8})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, -10, 22 + (1 - flags.hitFlash) * 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Distinct Protective Barriers: Frost Shield (energy dome), Ward (faceted frost), Ice Crown (royal orbiting shards)
  if (flags.shieldActive) {
    ctx.save();
    const isCrown = flags.barrierStyle === 'crown';
    const isWard = flags.barrierStyle === 'ward';
    const r = 34 + Math.sin(animTime * 7) * 1.4;
    const domeGrad = ctx.createRadialGradient(-8, -22, 4, 0, -12, r);
    domeGrad.addColorStop(0, isCrown ? 'rgba(254, 249, 195, 0.34)' : 'rgba(224, 242, 254, 0.34)');
    domeGrad.addColorStop(0.65, isWard ? 'rgba(96, 165, 250, 0.22)' : 'rgba(56, 189, 248, 0.2)');
    domeGrad.addColorStop(1, isCrown ? 'rgba(103, 232, 249, 0.45)' : 'rgba(56, 189, 248, 0.46)');
    ctx.fillStyle = domeGrad;
    ctx.strokeStyle = isCrown ? '#fde047' : '#7dd3fc';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    if (isWard) {
      for (let i = 0; i < 6; i++) {
        const a = animTime * 0.8 + (i * Math.PI) / 3;
        const px = Math.cos(a) * r;
        const py = -12 + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else {
      ctx.arc(0, -12, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();

    // Sweeping specular shield highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const sweep = animTime * 2.4;
    ctx.arc(0, -12, r - 4, sweep, sweep + 1.05);
    ctx.stroke();

    // Orbiting golden-ice crown shards for Princess Frost's Ice Crown
    if (isCrown) {
      for (let i = 0; i < 3; i++) {
        const a = animTime * 3.8 + (i * Math.PI * 2) / 3;
        const cx = Math.cos(a) * 26;
        const cy = -44 + Math.sin(a) * 5;
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#0369a1';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 6);
        ctx.lineTo(cx + 4, cy);
        ctx.lineTo(cx, cy + 5);
        ctx.lineTo(cx - 4, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Slowed frost chill swirls around boots
  if (flags.slowed && !flags.frozen) {
    ctx.save();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.ellipse(0, 10, 22, 9, 0, animTime * 4, animTime * 4 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Faceted 3D glacial ice block encasement (Aketi Frost Freeze!)
  if (flags.frozen) {
    ctx.save();
    ctx.fillStyle = 'rgba(103, 232, 249, 0.56)';
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(-24, -44, 48, 59, 6);
    ctx.fill();
    ctx.stroke();
    // Diagonal translucent crystal shine planes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.beginPath();
    ctx.moveTo(-20, -40);
    ctx.lineTo(-4, -40);
    ctx.lineTo(-20, -8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(10, -40);
    ctx.lineTo(20, -40);
    ctx.lineTo(-6, 10);
    ctx.lineTo(-16, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Crackling electric stun halo (Lightning Strike!)
  if (flags.stunned) {
    ctx.save();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = animTime * 11 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(a) * 20;
      const sy = -38 + Math.sin(a) * 7;
      ctx.beginPath();
      ctx.moveTo(sx - 5, sy);
      ctx.lineTo(sx, sy - 6);
      ctx.lineTo(sx + 2, sy + 2);
      ctx.lineTo(sx + 7, sy - 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Devil's Curse rotating crimson arcane ring (Kweku Bonsam!)
  if (flags.cursed) {
    ctx.save();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    const cr = 28 + Math.sin(animTime * 10) * 2;
    ctx.arc(0, -12, cr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fca5a5';
    for (let i = 0; i < 3; i++) {
      const a = -animTime * 4.5 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * cr, -12 + Math.sin(a) * cr, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}
