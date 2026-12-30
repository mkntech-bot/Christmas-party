/**
 * Lightweight Canvas 2D hard-surface modeling & directional metallic/ceramic shading helpers.
 * Designed for crisp 60fps mobile rendering with zero per-frame shadowBlur or offscreen allocations.
 */

export type Vec2 = readonly [number, number];

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [isNaN(r) ? 140 : r, isNaN(g) ? 160 : g, isNaN(b) ? 185 : b];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [isNaN(r) ? 140 : r, isNaN(g) ? 160 : g, isNaN(b) ? 185 : b];
  }
  return [140, 160, 185];
}

function toHex(r: number, g: number, b: number): string {
  return (
    '#' +
    clampByte(r).toString(16).padStart(2, '0') +
    clampByte(g).toString(16).padStart(2, '0') +
    clampByte(b).toString(16).padStart(2, '0')
  );
}

/** Lightens (amount > 0) or darkens (amount < 0) a hex color toward crisp specular white or deep slate. */
export function shadeHex(hex: string, amount: number): string {
  const [r, g, b] = parseHexRgb(hex);
  if (amount >= 0) {
    return toHex(r + (248 - r) * amount, g + (252 - g) * amount, b + (255 - b) * amount);
  }
  const f = 1 + amount;
  // Slight cool blue shift in shadow recesses for authentic hard-surface ambient occlusion
  return toHex(r * f * 0.94, g * f * 0.96, b * f * 1.04);
}

export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parseHexRgb(a);
  const [r2, g2, b2] = parseHexRgb(b);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function tracePoly(ctx: CanvasRenderingContext2D, pts: readonly Vec2[]) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
    else ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}

export interface HardPlateOptions {
  /** Base armor/material color (hex). */
  base: string;
  /** Outline/panel seam stroke color. */
  stroke: string;
  /** Stroke thickness (default 1.9). */
  lineWidth?: number;
  /** Specular highlight intensity 0..1 (default 0.36). */
  gloss?: number;
  /** Shadow falloff intensity 0..1 (default 0.34). */
  depth?: number;
  /** Draw top-left chamfered rim glint (default true). */
  rim?: boolean;
  /** Optional custom specular tint (default cool white). */
  rimColor?: string;
}

/**
 * Renders a hard-surface beveled armor plate with a directional key-light gradient,
 * recessed dark seam outline, and a crisp top-left chamfer specular edge.
 */
export function drawHardPlate(
  ctx: CanvasRenderingContext2D,
  pts: readonly Vec2[],
  opts: HardPlateOptions
) {
  if (pts.length < 3) return;
  let minX = pts[0][0];
  let maxX = pts[0][0];
  let minY = pts[0][1];
  let maxY = pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [px, py] = pts[i];
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }

  const gloss = opts.gloss ?? 0.36;
  const depth = opts.depth ?? 0.34;
  const grad = ctx.createLinearGradient(minX, minY, maxX, maxY);
  grad.addColorStop(0, shadeHex(opts.base, gloss));
  grad.addColorStop(0.42, opts.base);
  grad.addColorStop(1, shadeHex(opts.base, -depth));

  tracePoly(ctx, pts);
  ctx.fillStyle = grad;
  ctx.fill();

  // Sharp chamfered bevel highlight along the first lit edges (top-left ridge)
  if (opts.rim !== false && pts.length >= 3) {
    ctx.save();
    ctx.strokeStyle = opts.rimColor ?? 'rgba(255, 255, 255, 0.62)';
    ctx.lineWidth = Math.max(0.9, (opts.lineWidth ?? 1.9) * 0.56);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    if (pts.length >= 4) {
      ctx.lineTo(pts[2][0], pts[2][1]);
    }
    ctx.stroke();
    ctx.restore();
  }

  tracePoly(ctx, pts);
  ctx.strokeStyle = opts.stroke;
  ctx.lineWidth = opts.lineWidth ?? 1.9;
  ctx.lineJoin = 'bevel';
  ctx.stroke();
}

/** Draws a crisp recessed mechanical seam line across an armor plate. */
export function drawPanelSeam(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  darkColor = 'rgba(15, 23, 42, 0.58)',
  highlightColor = 'rgba(255, 255, 255, 0.36)'
) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = darkColor;
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();

  ctx.strokeStyle = highlightColor;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.6, y0 + 0.85);
  ctx.lineTo(x1 + 0.6, y1 + 0.85);
  ctx.stroke();
  ctx.restore();
}

/** Draws a machined metallic joint bolt / rivet pin. */
export function drawRivet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r = 1.4,
  metalColor = '#cbd5e1',
  outline = '#0f172a'
) {
  ctx.save();
  ctx.fillStyle = metalColor;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.3, Math.max(0.45, r * 0.35), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Renders a hard-surface beveled hexagonal crest / power core node. */
export function drawHexCore(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  coreColor: string,
  frameColor = '#1e293b'
) {
  const pts: Vec2[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  drawHardPlate(ctx, pts, {
    base: frameColor,
    stroke: '#020617',
    lineWidth: 1.2,
    gloss: 0.28,
    depth: 0.4,
  });
  ctx.fillStyle = coreColor;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const px = cx + Math.cos(a) * (r * 0.62);
    const py = cy + Math.sin(a) * (r * 0.62);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.beginPath();
  ctx.arc(cx - r * 0.18, cy - r * 0.18, Math.max(0.8, r * 0.22), 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draws an angular hard-surface practice bot chassis so offline bots match the
 * faceted mechanical/ceramic style of all 12 playable heroes.
 */
export function drawHardSurfaceBot(
  ctx: CanvasRenderingContext2D,
  style: { fur: string; belly: string; hat: string },
  accentColor: string,
  facingLeft: boolean,
  stride: number,
  aimAngle: number,
  ammo: number
) {
  const faceDir = facingLeft ? -1 : 1;

  // Armored beveled feet
  for (const [fx, fy] of [
    [-7.5, 10 + stride * 0.4],
    [7.5, 10 - stride * 0.4],
  ] as const) {
    drawHardPlate(
      ctx,
      [
        [fx - 5, fy - 4],
        [fx + 5, fy - 4],
        [fx + 6.5, fy + 2.5],
        [fx - 6.5, fy + 2.5],
      ],
      { base: style.belly, stroke: '#0f172a', lineWidth: 1.8, gloss: 0.42, depth: 0.35 }
    );
  }

  // Faceted armored torso cuirass
  drawHardPlate(
    ctx,
    [
      [-13, -8.5],
      [0, -11.5],
      [13, -8.5],
      [15, 3],
      [10, 7.5],
      [-10, 7.5],
      [-15, 3],
    ],
    { base: style.fur, stroke: '#0f172a', lineWidth: 2.1, gloss: 0.4, depth: 0.38 }
  );

  // Chest bevel collar armor + team-colored core stripe
  drawHardPlate(
    ctx,
    [
      [-13.5, -8.5],
      [13.5, -8.5],
      [11.5, -2],
      [-11.5, -2],
    ],
    { base: accentColor, stroke: '#0f172a', lineWidth: 1.7, gloss: 0.45, depth: 0.28 }
  );
  drawHexCore(ctx, 0, 2.5, 3.8, accentColor, '#0f172a');
  drawPanelSeam(ctx, -10.5, 0.5, -4, 3);
  drawPanelSeam(ctx, 10.5, 0.5, 4, 3);

  // Faceted octagonal helmet head
  drawHardPlate(
    ctx,
    [
      [-11.5, -31],
      [11.5, -31],
      [16.5, -24],
      [15.5, -13],
      [9.5, -7.5],
      [-9.5, -7.5],
      [-15.5, -13],
      [-16.5, -24],
    ],
    { base: style.fur, stroke: '#0f172a', lineWidth: 2.1, gloss: 0.42, depth: 0.34 }
  );

  // Angular headgear silhouette preserving Frosty / Pine Zara / Cocoa Eli identity
  if (style.hat === 'bunny') {
    for (const side of [-1, 1]) {
      drawHardPlate(
        ctx,
        [
          [side * 10, -29],
          [side * 14, -44],
          [side * 7, -47],
          [side * 4, -30],
        ],
        { base: style.fur, stroke: '#0f172a', lineWidth: 1.7, gloss: 0.45 }
      );
    }
  } else if (style.hat === 'cat') {
    for (const side of [-1, 1]) {
      drawHardPlate(
        ctx,
        [
          [side * 14, -27],
          [side * 12.5, -42],
          [side * 3.5, -32],
        ],
        { base: style.fur, stroke: '#0f172a', lineWidth: 1.8, gloss: 0.42 }
      );
    }
  } else if (style.hat === 'antlers') {
    ctx.strokeStyle = '#6E3E16';
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(-8, -30);
    ctx.lineTo(-15, -43);
    ctx.moveTo(-12, -37);
    ctx.lineTo(-6, -42);
    ctx.moveTo(8, -30);
    ctx.lineTo(15, -43);
    ctx.moveTo(12, -37);
    ctx.lineTo(6, -42);
    ctx.stroke();
  } else {
    drawHardPlate(
      ctx,
      [
        [-15, -28],
        [0, -44],
        [15, -28],
      ],
      { base: '#E63946', stroke: '#450a0a', lineWidth: 2, gloss: 0.4 }
    );
    drawRivet(ctx, 0, -44, 3.6, '#f8fafc', '#450a0a');
  }

  // Glossy dark visor slit with glowing eyes
  const eyeOffsetX = faceDir * 3.2;
  drawHardPlate(
    ctx,
    [
      [eyeOffsetX - 10.5, -22],
      [eyeOffsetX + 10.5, -22],
      [eyeOffsetX + 9.2, -13.5],
      [eyeOffsetX - 9.2, -13.5],
    ],
    { base: '#0f172a', stroke: '#334155', lineWidth: 1.4, gloss: 0.3, depth: 0.4 }
  );
  ctx.fillStyle = '#7dd3fc';
  ctx.fillRect(eyeOffsetX - 6.5, -19.2, 4.4, 3.2);
  ctx.fillRect(eyeOffsetX + 2.1, -19.2, 4.4, 3.2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(eyeOffsetX - 5.6, -18.7, 1.5, 1.3);
  ctx.fillRect(eyeOffsetX + 3.0, -18.7, 1.5, 1.3);

  // Faceted cryo-snowball emitter in hand
  if (ammo > 0) {
    const hx = Math.cos(aimAngle) * 19;
    const hy = Math.sin(aimAngle) * 12 - 2;
    drawHardPlate(
      ctx,
      [
        [hx, hy - 6.8],
        [hx + 6.2, hy - 2.6],
        [hx + 4.8, hy + 5.2],
        [hx - 4.8, hy + 5.2],
        [hx - 6.2, hy - 2.6],
      ],
      { base: '#e0f2fe', stroke: '#1d4ed8', lineWidth: 1.7, gloss: 0.55, depth: 0.25 }
    );
  }
}
