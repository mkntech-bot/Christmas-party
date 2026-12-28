import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  SNOW_OBSTACLES,
  type SnowFortObstacle,
} from './snowball.ts';

export interface NavPoint {
  x: number;
  y: number;
}

export const NAV_CELL_SIZE = 20;
const GRID_COLS = Math.ceil(ARENA_WIDTH / NAV_CELL_SIZE);
const GRID_ROWS = Math.ceil(ARENA_HEIGHT / NAV_CELL_SIZE);

export function circleRectOverlap(
  cx: number,
  cy: number,
  r: number,
  rect: SnowFortObstacle
): boolean {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

export function isPointBlocked(
  x: number,
  y: number,
  radius: number,
  obstacles: readonly SnowFortObstacle[] = SNOW_OBSTACLES,
  arenaW = ARENA_WIDTH,
  arenaH = ARENA_HEIGHT,
  edgePad = 4
): boolean {
  const minX = radius + edgePad;
  const maxX = arenaW - radius - edgePad;
  const minY = radius + edgePad;
  const maxY = arenaH - radius - edgePad;
  if (x < minX || x > maxX || y < minY || y > maxY) return true;
  for (let i = 0; i < obstacles.length; i++) {
    if (circleRectOverlap(x, y, radius, obstacles[i])) return true;
  }
  return false;
}

/**
 * Swept line-of-sight check sampling every `step` world pixels so thin obstacles
 * (like 42px crates) can never be jumped over by a single-point feeler ray.
 */
export function isSegmentBlocked(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  radius: number,
  obstacles: readonly SnowFortObstacle[] = SNOW_OBSTACLES,
  arenaW = ARENA_WIDTH,
  arenaH = ARENA_HEIGHT,
  step = 10
): boolean {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 1e-3) return isPointBlocked(x1, y1, radius, obstacles, arenaW, arenaH, 2);
  const steps = Math.max(1, Math.ceil(dist / step));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const sx = x1 + (x2 - x1) * t;
    const sy = y1 + (y2 - y1) * t;
    if (isPointBlocked(sx, sy, radius, obstacles, arenaW, arenaH, 2)) return true;
  }
  return false;
}

/** Measures unobstructed travel distance along `angle` up to `maxDist` (used for escape ranking). */
export function measureClearDistance(
  x: number,
  y: number,
  angle: number,
  maxDist: number,
  radius: number,
  obstacles: readonly SnowFortObstacle[] = SNOW_OBSTACLES,
  arenaW = ARENA_WIDTH,
  arenaH = ARENA_HEIGHT,
  step = 10
): number {
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const steps = Math.max(1, Math.ceil(maxDist / step));
  for (let i = 1; i <= steps; i++) {
    const d = Math.min(maxDist, i * step);
    if (isPointBlocked(x + cosA * d, y + sinA * d, radius, obstacles, arenaW, arenaH, 2)) {
      return Math.max(0, (i - 1) * step);
    }
  }
  return maxDist;
}

/**
 * Resolves any accidental spawn/overlap penetration by pushing outward along the shortest
 * valid exit vector while clamping safely inside the arena boundaries. Never teleports.
 */
export function resolveSafePosition(
  x: number,
  y: number,
  radius: number,
  obstacles: readonly SnowFortObstacle[] = SNOW_OBSTACLES,
  arenaW = ARENA_WIDTH,
  arenaH = ARENA_HEIGHT
): NavPoint {
  let px = Math.max(radius + 2, Math.min(arenaW - radius - 2, x));
  let py = Math.max(radius + 2, Math.min(arenaH - radius - 2, y));

  if (!isPointBlocked(px, py, radius, obstacles, arenaW, arenaH, 2)) {
    return { x: px, y: py };
  }

  // Try minimum penetration push from overlapping rectangle(s) first (smooth, local exit).
  for (let iter = 0; iter < 4; iter++) {
    let pushed = false;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (!circleRectOverlap(px, py, radius + 1, o)) continue;
      const leftDist = px - (o.x - radius - 2);
      const rightDist = o.x + o.w + radius + 2 - px;
      const topDist = py - (o.y - radius - 2);
      const botDist = o.y + o.h + radius + 2 - py;
      const minD = Math.min(leftDist, rightDist, topDist, botDist);
      if (minD === leftDist) px = o.x - radius - 2;
      else if (minD === rightDist) px = o.x + o.w + radius + 2;
      else if (minD === topDist) py = o.y - radius - 2;
      else py = o.y + o.h + radius + 2;
      px = Math.max(radius + 2, Math.min(arenaW - radius - 2, px));
      py = Math.max(radius + 2, Math.min(arenaH - radius - 2, py));
      pushed = true;
    }
    if (!pushed || !isPointBlocked(px, py, radius, obstacles, arenaW, arenaH, 2)) {
      return { x: px, y: py };
    }
  }

  // Fallback spiral search for tight multi-crate wedges.
  for (let dist = 12; dist <= 160; dist += 12) {
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI * 2) / 16;
      const cx = Math.max(radius + 2, Math.min(arenaW - radius - 2, x + Math.cos(a) * dist));
      const cy = Math.max(radius + 2, Math.min(arenaH - radius - 2, y + Math.sin(a) * dist));
      if (!isPointBlocked(cx, cy, radius, obstacles, arenaW, arenaH, 2)) {
        return { x: cx, y: cy };
      }
    }
  }

  return { x: px, y: py };
}

/**
 * Steps knockback motion in small substeps checking obstacle & wall collisions per axis,
 * preventing abilities like Snowquake, Portal Blast, Blazing Storm, Speed Crush, or Target Dash
 * from ever shoving an enemy into a crate or out of bounds.
 */
export function moveWithKnockback(
  x: number,
  y: number,
  dx: number,
  dy: number,
  radius: number,
  obstacles: readonly SnowFortObstacle[] = SNOW_OBSTACLES,
  arenaW = ARENA_WIDTH,
  arenaH = ARENA_HEIGHT
): NavPoint {
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / 8));
  const stepX = dx / steps;
  const stepY = dy / steps;
  let px = x;
  let py = y;
  for (let i = 0; i < steps; i++) {
    const nx = Math.max(radius, Math.min(arenaW - radius, px + stepX));
    if (!obstacles.some((o) => circleRectOverlap(nx, py, radius, o))) {
      px = nx;
    }
    const ny = Math.max(radius, Math.min(arenaH - radius, py + stepY));
    if (!obstacles.some((o) => circleRectOverlap(px, ny, radius, o))) {
      py = ny;
    }
  }
  return { x: px, y: py };
}

interface NavGridCache {
  key: string;
  cols: number;
  rows: number;
  cellSize: number;
  blocked: Uint8Array;
  wallPenalty: Float32Array;
}

let cachedGrid: NavGridCache | null = null;

function getNavGrid(
  radius: number,
  obstacles: readonly SnowFortObstacle[] = SNOW_OBSTACLES,
  arenaW = ARENA_WIDTH,
  arenaH = ARENA_HEIGHT
): NavGridCache {
  const key = `${arenaW}x${arenaH}:${radius}:${obstacles.map((o) => `${o.x},${o.y},${o.w},${o.h}`).join('|')}`;
  if (cachedGrid && cachedGrid.key === key) return cachedGrid;

  const cols = arenaW === ARENA_WIDTH ? GRID_COLS : Math.ceil(arenaW / NAV_CELL_SIZE);
  const rows = arenaH === ARENA_HEIGHT ? GRID_ROWS : Math.ceil(arenaH / NAV_CELL_SIZE);
  const blocked = new Uint8Array(cols * rows);
  const wallPenalty = new Float32Array(cols * rows);
  const navRadius = radius + 4;

  for (let r = 0; r < rows; r++) {
    const cy = (r + 0.5) * NAV_CELL_SIZE;
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * NAV_CELL_SIZE;
      const idx = r * cols + c;
      if (isPointBlocked(cx, cy, navRadius, obstacles, arenaW, arenaH, 4)) {
        blocked[idx] = 1;
      } else if (isPointBlocked(cx, cy, navRadius + 14, obstacles, arenaW, arenaH, 8)) {
        // Gentle clearance cost encourages clean routes around crate corners instead of grazing walls
        wallPenalty[idx] = 0.75;
      }
    }
  }

  cachedGrid = { key, cols, rows, cellSize: NAV_CELL_SIZE, blocked, wallPenalty };
  return cachedGrid;
}

function findNearestWalkableCell(
  grid: NavGridCache,
  col: number,
  row: number
): { c: number; r: number } | null {
  const cc = Math.max(0, Math.min(grid.cols - 1, col));
  const rr = Math.max(0, Math.min(grid.rows - 1, row));
  if (!grid.blocked[rr * grid.cols + cc]) return { c: cc, r: rr };

  for (let rad = 1; rad <= Math.max(grid.cols, grid.rows); rad++) {
    let best: { c: number; r: number } | null = null;
    let bestDistSq = Infinity;
    for (let dr = -rad; dr <= rad; dr++) {
      const nr = rr + dr;
      if (nr < 0 || nr >= grid.rows) continue;
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const nc = cc + dc;
        if (nc < 0 || nc >= grid.cols) continue;
        if (grid.blocked[nr * grid.cols + nc]) continue;
        const dSq = dr * dr + dc * dc;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = { c: nc, r: nr };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

const NEIGHBORS_8: readonly [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/**
 * Computes a collision-free, corner-safe, line-of-sight smoothed A* route around solid obstacles
 * and arena walls. Returns waypoints starting after the start position and ending at the goal.
 */
export function findArenaPath(
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  radius: number,
  obstacles: readonly SnowFortObstacle[] = SNOW_OBSTACLES,
  arenaW = ARENA_WIDTH,
  arenaH = ARENA_HEIGHT
): NavPoint[] {
  const safeGoal = resolveSafePosition(goalX, goalY, radius, obstacles, arenaW, arenaH);
  // Fast path: clear swept line directly to goal
  if (!isSegmentBlocked(startX, startY, safeGoal.x, safeGoal.y, radius + 2, obstacles, arenaW, arenaH, 10)) {
    return [safeGoal];
  }

  const grid = getNavGrid(radius, obstacles, arenaW, arenaH);
  const startCell = findNearestWalkableCell(
    grid,
    Math.floor(startX / grid.cellSize),
    Math.floor(startY / grid.cellSize)
  );
  const goalCell = findNearestWalkableCell(
    grid,
    Math.floor(safeGoal.x / grid.cellSize),
    Math.floor(safeGoal.y / grid.cellSize)
  );
  if (!startCell || !goalCell) return [safeGoal];

  const total = grid.cols * grid.rows;
  const gScore = new Float32Array(total);
  const fScore = new Float32Array(total);
  const parent = new Int32Array(total);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);
  gScore.fill(Infinity);
  fScore.fill(Infinity);
  parent.fill(-1);

  const startIdx = startCell.r * grid.cols + startCell.c;
  const goalIdx = goalCell.r * grid.cols + goalCell.c;

  const octile = (c: number, r: number) => {
    const dx = Math.abs(goalCell.c - c);
    const dy = Math.abs(goalCell.r - r);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };

  gScore[startIdx] = 0;
  fScore[startIdx] = octile(startCell.c, startCell.r);
  const open: number[] = [startIdx];
  inOpen[startIdx] = 1;

  let found = false;
  let iterations = 0;
  while (open.length > 0 && iterations++ < total) {
    // Select lowest fScore (grid is tiny <= 1344 cells, linear scan avoids heap overhead)
    let bestPos = 0;
    let current = open[0];
    let bestF = fScore[current];
    for (let i = 1; i < open.length; i++) {
      const idx = open[i];
      if (fScore[idx] < bestF) {
        bestF = fScore[idx];
        current = idx;
        bestPos = i;
      }
    }

    if (current === goalIdx) {
      found = true;
      break;
    }

    open[bestPos] = open[open.length - 1];
    open.pop();
    inOpen[current] = 0;
    closed[current] = 1;

    const cc = current % grid.cols;
    const cr = (current - cc) / grid.cols;

    for (let i = 0; i < NEIGHBORS_8.length; i++) {
      const [dc, dr, stepCost] = NEIGHBORS_8[i];
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
      const nIdx = nr * grid.cols + nc;
      if (closed[nIdx] || grid.blocked[nIdx]) continue;

      // Forbid diagonal corner cutting around solid crates!
      if (dc !== 0 && dr !== 0) {
        if (grid.blocked[cr * grid.cols + nc] || grid.blocked[nr * grid.cols + cc]) {
          continue;
        }
      }

      const tentativeG = gScore[current] + stepCost + grid.wallPenalty[nIdx];
      if (tentativeG < gScore[nIdx]) {
        parent[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + octile(nc, nr);
        if (!inOpen[nIdx]) {
          open.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  if (!found) {
    return [safeGoal];
  }

  const rawPoints: NavPoint[] = [];
  let trace = goalIdx;
  while (trace !== -1 && trace !== startIdx) {
    const tc = trace % grid.cols;
    const tr = (trace - tc) / grid.cols;
    rawPoints.push({
      x: (tc + 0.5) * grid.cellSize,
      y: (tr + 0.5) * grid.cellSize,
    });
    trace = parent[trace];
  }
  rawPoints.reverse();
  if (rawPoints.length > 0) {
    rawPoints[rawPoints.length - 1] = safeGoal;
  } else {
    rawPoints.push(safeGoal);
  }

  // Greedy line-of-sight string-pulling so bots walk straight around corners instead of zig-zagging
  const smoothed: NavPoint[] = [];
  let anchorX = startX;
  let anchorY = startY;
  let i = 0;
  while (i < rawPoints.length) {
    let farthest = i;
    for (let j = rawPoints.length - 1; j > i; j--) {
      if (
        !isSegmentBlocked(
          anchorX,
          anchorY,
          rawPoints[j].x,
          rawPoints[j].y,
          radius + 2,
          obstacles,
          arenaW,
          arenaH,
          10
        )
      ) {
        farthest = j;
        break;
      }
    }
    const nextPt = rawPoints[farthest];
    smoothed.push(nextPt);
    anchorX = nextPt.x;
    anchorY = nextPt.y;
    i = farthest + 1;
  }

  return smoothed;
}

/**
 * Ranks recovery escape angles around obstacles, excluding recently failed directions,
 * and returns the angle with the longest unobstructed swept travel distance.
 */
export function pickBestEscapeAngle(
  x: number,
  y: number,
  desiredAngle: number,
  lastFailedAngle: number | null,
  attemptIdx: number,
  radius: number,
  obstacles: readonly SnowFortObstacle[] = SNOW_OBSTACLES,
  arenaW = ARENA_WIDTH,
  arenaH = ARENA_HEIGHT
): number {
  const offsets = [
    Math.PI * 0.5,
    -Math.PI * 0.5,
    Math.PI * 0.72,
    -Math.PI * 0.72,
    Math.PI * 0.3,
    -Math.PI * 0.3,
    Math.PI,
  ];
  // Rotate starting bias by attempt index so repeated stuck events always try a different route
  const flip = attemptIdx % 2 === 1 ? -1 : 1;
  const candidates = offsets.map((o) => desiredAngle + o * flip);
  candidates.push(Math.atan2(arenaH / 2 - y, arenaW / 2 - x));

  let bestAngle = candidates[0];
  let bestScore = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i];
    const clearDist = measureClearDistance(x, y, a, 120, radius + 2, obstacles, arenaW, arenaH, 10);
    let score = clearDist;
    // Penalize repeating a direction that just failed
    if (lastFailedAngle !== null) {
      const diff = Math.abs(Math.atan2(Math.sin(a - lastFailedAngle), Math.cos(a - lastFailedAngle)));
      if (diff < 0.75) score -= 90;
    }
    if (clearDist >= 30 && i < 2) score += 12; // Prefer smooth lateral flank around the crate
    if (score > bestScore) {
      bestScore = score;
      bestAngle = a;
    }
  }
  return bestAngle;
}
