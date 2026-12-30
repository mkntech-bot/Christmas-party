import * as THREE from 'three';

/** Deterministic PRNG so procedural PBR textures & instanced props stay consistent. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedSoftwareGl: boolean | null = null;

/** Detects software WebGL renderers (SwiftShader, llvmpipe, etc.) from the GPU string. */
export function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

/** Creates an ACES-filmic sRGB WebGL renderer with soft shadows and software-WebGL guards. */
export function createPbrRenderer(
  mount: HTMLElement,
  isSoftwareGl: boolean,
  alpha = false
): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    alpha,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(Math.max(1, mount.clientWidth), Math.max(1, mount.clientHeight), false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  mount.innerHTML = '';
  mount.appendChild(renderer.domElement);
  return renderer;
}

/** Safe frame pacer for software WebGL using a GPU fence rather than bare setTimeout. */
export function scheduleAfterDraw(
  renderer: THREE.WebGLRenderer,
  cb: () => void,
  onTimerId: (id: number) => void
) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!gl || typeof gl.fenceSync !== 'function') {
    onTimerId(window.setTimeout(cb, 80));
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      onTimerId(window.setTimeout(poll, 5));
    } else {
      if (sync) gl.deleteSync(sync);
      onTimerId(window.setTimeout(cb, 80));
    }
  };
  onTimerId(window.setTimeout(poll, 5));
}

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAniso: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function bundlePbr(
  albedo: HTMLCanvasElement,
  rough: HTMLCanvasElement,
  bump: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const map = finalizeTex(albedo, true, repeatX, repeatY, maxAniso);
  const roughnessMap = finalizeTex(rough, false, repeatX, repeatY, maxAniso);
  const bumpMap = finalizeTex(bump, false, repeatX, repeatY, maxAniso);
  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

export interface ProceduralHdriSkyResult {
  envTexture: THREE.Texture;
  skyMesh: THREE.Mesh;
  skyTexture: THREE.CanvasTexture;
  fogColor: THREE.Color;
  dispose: () => void;
}

/**
 * Generates a high-dynamic-style procedural equirectangular HDRI sky texture
 * converted through PMREMGenerator for true PBR environment reflections, clearcoat
 * glints, and a visible atmospheric sky dome with sun corona, clouds, and horizon haze.
 */
export function createProceduralHdriSky(
  renderer: THREE.WebGLRenderer,
  preset: 'winter' | 'savanna'
): ProceduralHdriSkyResult {
  const w = 1024;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  const rng = mulberry32(preset === 'winter' ? 1207 : 2026);

  // Base atmospheric Rayleigh/Mie sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (preset === 'winter') {
    grad.addColorStop(0.0, '#0a3d8c');
    grad.addColorStop(0.24, '#1b76d1');
    grad.addColorStop(0.45, '#72c8f8');
    grad.addColorStop(0.51, '#e6f4ff');
    grad.addColorStop(0.56, '#c7e3f7');
    grad.addColorStop(0.75, '#7aa4c9');
    grad.addColorStop(1.0, '#3e5e80');
  } else {
    grad.addColorStop(0.0, '#0c68c9');
    grad.addColorStop(0.26, '#39a7f2');
    grad.addColorStop(0.44, '#95dcff');
    grad.addColorStop(0.5, '#ffefc1');
    grad.addColorStop(0.54, '#f7c981');
    grad.addColorStop(0.72, '#8b6a46');
    grad.addColorStop(1.0, '#3e4f28');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle aurora shimmer ribbons in winter sky
  if (preset === 'winter') {
    for (let i = 0; i < 3; i++) {
      const ay = 65 + i * 32;
      const ag = ctx.createLinearGradient(0, ay - 18, 0, ay + 24);
      ag.addColorStop(0, 'rgba(125,211,252,0)');
      ag.addColorStop(0.5, i === 1 ? 'rgba(167,243,208,0.16)' : 'rgba(196,181,253,0.14)');
      ag.addColorStop(1, 'rgba(125,211,252,0)');
      ctx.fillStyle = ag;
      ctx.fillRect(0, ay - 18, w, 42);
    }
  }

  // Sun disc + multi-stop HDR-like atmospheric corona for crisp clearcoat highlights
  const sunX = preset === 'winter' ? w * 0.24 : w * 0.5;
  const sunY = preset === 'winter' ? h * 0.28 : h * 0.41;
  const corona = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, preset === 'winter' ? 140 : 185);
  if (preset === 'winter') {
    corona.addColorStop(0, 'rgba(255, 255, 252, 1.0)');
    corona.addColorStop(0.1, 'rgba(255, 249, 224, 0.92)');
    corona.addColorStop(0.32, 'rgba(190, 232, 255, 0.35)');
    corona.addColorStop(1, 'rgba(190, 232, 255, 0)');
  } else {
    corona.addColorStop(0, 'rgba(255, 255, 244, 1.0)');
    corona.addColorStop(0.12, 'rgba(255, 234, 158, 0.92)');
    corona.addColorStop(0.36, 'rgba(255, 198, 108, 0.38)');
    corona.addColorStop(1, 'rgba(255, 198, 108, 0)');
  }
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(sunX, sunY, preset === 'winter' ? 140 : 185, 0, Math.PI * 2);
  ctx.fill();

  // Layered cloud banks with warm sunlit tops & cool shadowed bellies
  for (let i = 0; i < 28; i++) {
    const cx = rng() * w;
    const cy = h * (0.2 + rng() * 0.25);
    const rw = 28 + rng() * 68;
    const rh = 10 + rng() * 18;
    const cg = ctx.createLinearGradient(cx, cy - rh, cx, cy + rh);
    if (preset === 'winter') {
      cg.addColorStop(0, 'rgba(255,255,255,0.85)');
      cg.addColorStop(1, 'rgba(182,216,245,0.35)');
    } else {
      cg.addColorStop(0, 'rgba(255,251,235,0.88)');
      cg.addColorStop(1, 'rgba(244,199,138,0.36)');
    }
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx - rw * 0.45, cy + 3, rw * 0.55, rh * 0.72, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + rw * 0.42, cy + 2, rw * 0.5, rh * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant atmospheric mountain ridge along equator horizon
  ctx.fillStyle = preset === 'winter' ? 'rgba(148, 191, 229, 0.55)' : 'rgba(155, 134, 96, 0.35)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.54);
  for (let x = 0; x <= w; x += 32) {
    const ridge =
      Math.sin(x * 0.014) * 14 +
      Math.sin(x * 0.037 + 1.2) * 8 +
      (rng() - 0.5) * 4;
    ctx.lineTo(x, h * 0.5 - Math.abs(ridge));
  }
  ctx.lineTo(w, h * 0.55);
  ctx.lineTo(0, h * 0.55);
  ctx.closePath();
  ctx.fill();

  const skyTexture = new THREE.CanvasTexture(canvas);
  skyTexture.mapping = THREE.EquirectangularReflectionMapping;
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  skyTexture.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTarget = pmrem.fromEquirectangular(skyTexture);
  pmrem.dispose();

  const skyGeo = new THREE.SphereGeometry(240, 32, 20);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTexture,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;

  const fogColor = preset === 'winter' ? new THREE.Color('#c7e7ff') : new THREE.Color('#ffe8b8');

  return {
    envTexture: envTarget.texture,
    skyMesh,
    skyTexture,
    fogColor,
    dispose: () => {
      envTarget.dispose();
      skyTexture.dispose();
      skyGeo.dispose();
      skyMat.dispose();
    },
  };
}

/** Glossy frosted arena ice tiles with paired roughness & bump variation. */
export function createIceTilePbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(421);

  const half = s / 2;
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      const alt = (tx + ty) % 2 === 0;
      const x = tx * half;
      const y = ty * half;
      a.fillStyle = alt ? '#eef7ff' : '#d6ebff';
      a.fillRect(x, y, half, half);

      // Roughness: polished ice center (dark = glossy), frostier seam edges (lighter = rougher)
      r.fillStyle = alt ? '#2e2e2e' : '#3d3d3d';
      r.fillRect(x, y, half, half);

      b.fillStyle = '#d8d8d8';
      b.fillRect(x, y, half, half);

      // Subtle bevel mortar groove between tiles
      a.strokeStyle = 'rgba(98, 152, 206, 0.55)';
      a.lineWidth = 4;
      a.strokeRect(x + 2, y + 2, half - 4, half - 4);
      r.strokeStyle = '#c8c8c8';
      r.lineWidth = 5;
      r.strokeRect(x + 2, y + 2, half - 4, half - 4);
      b.strokeStyle = '#404040';
      b.lineWidth = 5;
      b.strokeRect(x + 2, y + 2, half - 4, half - 4);
    }
  }

  // Fine ice skate scratches & crystal frost patches
  for (let i = 0; i < 420; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const rad = 1 + rng() * 5;
    a.fillStyle = `rgba(255,255,255,${0.08 + rng() * 0.14})`;
    a.beginPath();
    a.arc(x, y, rad, 0, Math.PI * 2);
    a.fill();
    r.fillStyle = `rgba(130,130,130,${0.12 + rng() * 0.16})`;
    r.beginPath();
    r.arc(x, y, rad * 1.1, 0, Math.PI * 2);
    r.fill();
  }
  for (let i = 0; i < 65; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const ang = rng() * Math.PI;
    const len = 8 + rng() * 28;
    a.strokeStyle = 'rgba(255,255,255,0.28)';
    a.lineWidth = 0.8;
    a.beginPath();
    a.moveTo(x, y);
    a.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    a.stroke();
    r.strokeStyle = '#a8a8a8';
    r.lineWidth = 1.0;
    r.beginPath();
    r.moveTo(x, y);
    r.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    r.stroke();
    b.strokeStyle = '#707070';
    b.lineWidth = 1.0;
    b.beginPath();
    b.moveTo(x, y);
    b.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    b.stroke();
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/**
 * Realistic dark blue-grey / slate-grey frozen winter earth arena floor with subtle
 * glossy icy patches, natural grit/frost cracks, and sparse thin wind-dusted snow so
 * white snowballs stand out clearly while travelling across the battlefield.
 */
export function createFrozenArenaGroundPbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(9021);

  // Base: rich dark slate-blue frozen winter earth (strong contrast against white snowballs)
  a.fillStyle = '#303f52';
  a.fillRect(0, 0, s, s);
  // Rough matte earth default
  r.fillStyle = '#d8d8d8';
  r.fillRect(0, 0, s, s);
  // Neutral mid height bump
  b.fillStyle = '#8a8a8a';
  b.fillRect(0, 0, s, s);

  // Tile-safe helper so radial blotches wrap seamlessly across texture edges
  const wrapDraw = (cx: number, cy: number, rad: number, draw: (ox: number, oy: number) => void) => {
    for (const dx of [-s, 0, s]) {
      for (const dy of [-s, 0, s]) {
        const ox = cx + dx;
        const oy = cy + dy;
        if (ox + rad < 0 || ox - rad > s || oy + rad < 0 || oy - rad > s) continue;
        draw(ox, oy);
      }
    }
  };

  // 1. Broad permafrost soil mottling (subtle slate-blue & cool charcoal depth)
  for (let i = 0; i < 42; i++) {
    const cx = rng() * s;
    const cy = rng() * s;
    const rad = 18 + rng() * 36;
    const darker = rng() > 0.45;
    wrapDraw(cx, cy, rad, (ox, oy) => {
      const g = a.createRadialGradient(ox, oy, 2, ox, oy, rad);
      if (darker) {
        g.addColorStop(0, 'rgba(32, 44, 60, 0.55)');
        g.addColorStop(1, 'rgba(32, 44, 60, 0)');
      } else {
        g.addColorStop(0, 'rgba(64, 82, 104, 0.45)');
        g.addColorStop(1, 'rgba(64, 82, 104, 0)');
      }
      a.fillStyle = g;
      a.beginPath();
      a.arc(ox, oy, rad, 0, Math.PI * 2);
      a.fill();

      const bg = b.createRadialGradient(ox, oy, 2, ox, oy, rad);
      const bv = darker ? 110 : 158;
      bg.addColorStop(0, `rgba(${bv},${bv},${bv},0.32)`);
      bg.addColorStop(1, `rgba(${bv},${bv},${bv},0)`);
      b.fillStyle = bg;
      b.beginPath();
      b.arc(ox, oy, rad, 0, Math.PI * 2);
      b.fill();
    });
  }

  // 2. Irregular smooth icy glaze patches (dark blue-slate black ice + glossy roughness)
  for (let i = 0; i < 14; i++) {
    const cx = rng() * s;
    const cy = rng() * s;
    const rx = 14 + rng() * 26;
    const ry = 10 + rng() * 20;
    const rot = rng() * Math.PI;
    const maxR = Math.max(rx, ry) + 4;
    wrapDraw(cx, cy, maxR, (ox, oy) => {
      a.save();
      a.translate(ox, oy);
      a.rotate(rot);
      a.scale(rx / maxR, ry / maxR);
      const ig = a.createRadialGradient(0, 0, 2, 0, 0, maxR);
      ig.addColorStop(0, 'rgba(42, 66, 92, 0.62)');
      ig.addColorStop(0.68, 'rgba(54, 82, 112, 0.42)');
      ig.addColorStop(1, 'rgba(54, 82, 112, 0)');
      a.fillStyle = ig;
      a.beginPath();
      a.arc(0, 0, maxR, 0, Math.PI * 2);
      a.fill();
      a.restore();

      // Low roughness inside ice patches so sunlight glints realistically off frozen puddles
      r.save();
      r.translate(ox, oy);
      r.rotate(rot);
      r.scale(rx / maxR, ry / maxR);
      const rg = r.createRadialGradient(0, 0, 2, 0, 0, maxR);
      rg.addColorStop(0, 'rgba(54, 54, 54, 0.85)');
      rg.addColorStop(0.7, 'rgba(78, 78, 78, 0.55)');
      rg.addColorStop(1, 'rgba(78, 78, 78, 0)');
      r.fillStyle = rg;
      r.beginPath();
      r.arc(0, 0, maxR, 0, Math.PI * 2);
      r.fill();
      r.restore();

      // Slightly recessed & smoother surface in bump map
      b.save();
      b.translate(ox, oy);
      b.rotate(rot);
      b.scale(rx / maxR, ry / maxR);
      const bg = b.createRadialGradient(0, 0, 2, 0, 0, maxR);
      bg.addColorStop(0, 'rgba(116, 116, 116, 0.5)');
      bg.addColorStop(1, 'rgba(116, 116, 116, 0)');
      b.fillStyle = bg;
      b.beginPath();
      b.arc(0, 0, maxR, 0, Math.PI * 2);
      b.fill();
      b.restore();
    });
  }

  // 3. Sparse thin wind-dusted snow patches (kept subtle cool frost-grey so white snowballs pop!)
  for (let i = 0; i < 18; i++) {
    const cx = rng() * s;
    const cy = rng() * s;
    const rx = 10 + rng() * 24;
    const ry = 5 + rng() * 11;
    const rot = (rng() - 0.5) * 0.7;
    const maxR = Math.max(rx, ry) + 2;
    wrapDraw(cx, cy, maxR, (ox, oy) => {
      a.save();
      a.translate(ox, oy);
      a.rotate(rot);
      a.scale(rx / maxR, ry / maxR);
      const sg = a.createRadialGradient(0, 0, 1, 0, 0, maxR);
      sg.addColorStop(0, 'rgba(168, 192, 214, 0.28)');
      sg.addColorStop(0.55, 'rgba(136, 162, 186, 0.16)');
      sg.addColorStop(1, 'rgba(136, 162, 186, 0)');
      a.fillStyle = sg;
      a.beginPath();
      a.arc(0, 0, maxR, 0, Math.PI * 2);
      a.fill();
      a.restore();

      r.save();
      r.translate(ox, oy);
      r.rotate(rot);
      r.scale(rx / maxR, ry / maxR);
      const srg = r.createRadialGradient(0, 0, 1, 0, 0, maxR);
      srg.addColorStop(0, 'rgba(225, 225, 225, 0.55)');
      srg.addColorStop(1, 'rgba(225, 225, 225, 0)');
      r.fillStyle = srg;
      r.beginPath();
      r.arc(0, 0, maxR, 0, Math.PI * 2);
      r.fill();
      r.restore();
    });
  }

  // 4. Fine frozen earth grit, pebbles & micro-roughness texture
  for (let i = 0; i < 1100; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const sz = 1 + rng() * 2.1;
    const roll = rng();
    if (roll < 0.45) {
      a.fillStyle = 'rgba(22, 31, 44, 0.34)';
      b.fillStyle = 'rgba(92, 92, 92, 0.42)';
    } else if (roll < 0.82) {
      a.fillStyle = 'rgba(84, 102, 124, 0.28)';
      b.fillStyle = 'rgba(176, 176, 176, 0.45)';
    } else {
      // Tiny sparkling frost grain speck
      a.fillStyle = 'rgba(182, 206, 228, 0.26)';
      b.fillStyle = 'rgba(205, 205, 205, 0.48)';
    }
    a.fillRect(x, y, sz, sz);
    b.fillRect(x, y, sz, sz);
  }

  // 5. Subtle hairline frost cracks & ice fissure veins
  for (let i = 0; i < 36; i++) {
    const x0 = rng() * s;
    const y0 = rng() * s;
    const ang = rng() * Math.PI * 2;
    const len = 10 + rng() * 24;
    const xm = x0 + Math.cos(ang + (rng() - 0.5) * 0.45) * (len * 0.52);
    const ym = y0 + Math.sin(ang + (rng() - 0.5) * 0.45) * (len * 0.52);
    const x1 = x0 + Math.cos(ang) * len;
    const y1 = y0 + Math.sin(ang) * len;

    a.strokeStyle = rng() > 0.35 ? 'rgba(18, 28, 40, 0.32)' : 'rgba(154, 192, 222, 0.22)';
    a.lineWidth = 0.8 + rng() * 0.6;
    a.beginPath();
    a.moveTo(x0, y0);
    a.lineTo(xm, ym);
    a.lineTo(x1, y1);
    a.stroke();

    b.strokeStyle = 'rgba(55, 55, 55, 0.45)';
    b.lineWidth = 1.0;
    b.beginPath();
    b.moveTo(x0, y0);
    b.lineTo(xm, ym);
    b.lineTo(x1, y1);
    b.stroke();
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Natural carved wood planks with linear grain roughness & bump. */
export function createWoodPbrTextures(
  baseHex: string,
  grainHex: string,
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(811);

  a.fillStyle = baseHex;
  a.fillRect(0, 0, s, s);
  r.fillStyle = '#b8b8b8';
  r.fillRect(0, 0, s, s);
  b.fillStyle = '#b0b0b0';
  b.fillRect(0, 0, s, s);

  const plankH = 32;
  for (let py = 0; py < s; py += plankH) {
    a.fillStyle = grainHex;
    a.fillRect(0, py, s, 3);
    r.fillStyle = '#e8e8e8';
    r.fillRect(0, py, s, 3);
    b.fillStyle = '#383838';
    b.fillRect(0, py, s, 3);

    const tint = (rng() - 0.5) * 0.1;
    a.fillStyle = tint > 0 ? `rgba(255,235,200,${tint})` : `rgba(30,15,5,${-tint})`;
    a.fillRect(0, py + 3, s, plankH - 3);

    for (let g = 0; g < 24; g++) {
      const gy = py + 4 + rng() * (plankH - 6);
      const gh = 0.8 + rng() * 1.4;
      a.fillStyle = rng() > 0.4 ? 'rgba(0,0,0,0.09)' : 'rgba(255,220,175,0.06)';
      a.fillRect(0, gy, s, gh);
      r.fillStyle = rng() > 0.5 ? '#c6c6c6' : '#969696';
      r.fillRect(0, gy, s, gh);
      b.fillStyle = rng() > 0.5 ? '#888888' : '#c8c8c8';
      b.fillRect(0, gy, s, gh);
    }
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Metallic brushed gold gift-wrap foil texture with satin sheen bands. */
export function createGoldGiftPbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(909);

  const grad = a.createLinearGradient(0, 0, s, s);
  grad.addColorStop(0, '#f5b82e');
  grad.addColorStop(0.5, '#ffda59');
  grad.addColorStop(1, '#d98c00');
  a.fillStyle = grad;
  a.fillRect(0, 0, s, s);
  r.fillStyle = '#3b3b3b';
  r.fillRect(0, 0, s, s);
  b.fillStyle = '#c8c8c8';
  b.fillRect(0, 0, s, s);

  // Subtle foil diamond embossing
  a.strokeStyle = 'rgba(255,248,200,0.22)';
  a.lineWidth = 1.6;
  r.strokeStyle = '#686868';
  r.lineWidth = 1.6;
  b.strokeStyle = '#e8e8e8';
  b.lineWidth = 1.6;
  for (let i = -s; i < s * 2; i += 32) {
    a.beginPath();
    a.moveTo(i, 0);
    a.lineTo(i + s, s);
    a.moveTo(i, s);
    a.lineTo(i + s, 0);
    a.stroke();

    r.beginPath();
    r.moveTo(i, 0);
    r.lineTo(i + s, s);
    r.moveTo(i, s);
    r.lineTo(i + s, 0);
    r.stroke();

    b.beginPath();
    b.moveTo(i, 0);
    b.lineTo(i + s, s);
    b.moveTo(i, s);
    b.lineTo(i + s, 0);
    b.stroke();
  }
  for (let i = 0; i < 160; i++) {
    const x = rng() * s;
    const y = rng() * s;
    a.fillStyle = 'rgba(255,255,220,0.12)';
    a.fillRect(x, y, 2 + rng() * 6, 1);
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Rippling glacial mirror pond PBR textures. */
export function createWaterPondPbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(314);

  a.fillStyle = '#1896e8';
  a.fillRect(0, 0, s, s);
  r.fillStyle = '#181818'; // Very smooth glossy mirror water
  r.fillRect(0, 0, s, s);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, s, s);

  for (let i = 0; i < 70; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const rx = 10 + rng() * 26;
    const ry = 4 + rng() * 10;
    a.strokeStyle = `rgba(186,230,253,${0.18 + rng() * 0.25})`;
    a.lineWidth = 2;
    a.beginPath();
    a.ellipse(x, y, rx, ry, rng() * 0.5, 0, Math.PI * 2);
    a.stroke();

    b.strokeStyle = rng() > 0.5 ? '#c4c4c4' : '#4a4a4a';
    b.lineWidth = 2.4;
    b.beginPath();
    b.ellipse(x, y, rx, ry, rng() * 0.5, 0, Math.PI * 2);
    b.stroke();

    r.strokeStyle = '#383838';
    r.lineWidth = 2;
    r.beginPath();
    r.ellipse(x, y, rx, ry, rng() * 0.5, 0, Math.PI * 2);
    r.stroke();
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Crisp sparkling powder snow PBR textures. */
export function createSnowPbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(555);

  a.fillStyle = '#eaf3fc';
  a.fillRect(0, 0, s, s);
  r.fillStyle = '#c8c8c8';
  r.fillRect(0, 0, s, s);
  b.fillStyle = '#a0a0a0';
  b.fillRect(0, 0, s, s);

  for (let i = 0; i < 1400; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const rad = 0.8 + rng() * 2.8;
    const shade = 225 + Math.floor(rng() * 30);
    a.fillStyle = `rgb(${shade - 6}, ${shade}, ${Math.min(255, shade + 8)})`;
    a.beginPath();
    a.arc(x, y, rad, 0, Math.PI * 2);
    a.fill();

    // Occasional ice sparkle crystal (low roughness glint!)
    if (rng() > 0.92) {
      r.fillStyle = '#242424';
      r.fillRect(x, y, 2, 2);
    } else {
      const rv = 175 + Math.floor(rng() * 60);
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.fillRect(x, y, 2, 2);
    }
    const bv = 120 + Math.floor(rng() * 110);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.beginPath();
    b.arc(x, y, rad, 0, Math.PI * 2);
    b.fill();
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Sunlit sandy-gold African boulevard road texture with fine packed stone grain. */
export function createSandRoadPbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(707);

  a.fillStyle = '#e8c474';
  a.fillRect(0, 0, s, s);
  r.fillStyle = '#d4d4d4';
  r.fillRect(0, 0, s, s);
  b.fillStyle = '#9e9e9e';
  b.fillRect(0, 0, s, s);

  // Subtle paved cobble bands
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    const off = row % 2 === 0 ? 0 : 16;
    for (let col = -1; col < 9; col++) {
      const x = col * 32 + off;
      const v = Math.floor((rng() - 0.5) * 26);
      a.fillStyle = `rgb(${232 + v}, ${194 + Math.floor(v * 0.85)}, ${112 + Math.floor(v * 0.6)})`;
      a.beginPath();
      a.roundRect(x + 2, y + 2, 28, 28, 4);
      a.fill();

      const rv = 175 + Math.floor(rng() * 55);
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.beginPath();
      r.roundRect(x + 2, y + 2, 28, 28, 4);
      r.fill();

      b.fillStyle = '#c8c8c8';
      b.beginPath();
      b.roundRect(x + 3, y + 3, 26, 26, 4);
      b.fill();
    }
  }

  for (let i = 0; i < 800; i++) {
    const x = rng() * s;
    const y = rng() * s;
    a.fillStyle = rng() > 0.5 ? 'rgba(255,244,210,0.2)' : 'rgba(130,82,24,0.14)';
    a.fillRect(x, y, 2, 2);
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Lush tropical African savanna turf texture. */
export function createSavannaGrassPbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(1337);

  a.fillStyle = '#38a849';
  a.fillRect(0, 0, s, s);
  r.fillStyle = '#dbdbdb';
  r.fillRect(0, 0, s, s);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, s, s);

  for (let i = 0; i < 1600; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const len = 4 + rng() * 9;
    const warm = rng() > 0.72;
    a.strokeStyle = warm ? 'rgba(132,196,68,0.45)' : rng() > 0.5 ? 'rgba(34,125,48,0.45)' : 'rgba(68,186,78,0.42)';
    a.lineWidth = 1.6;
    a.beginPath();
    a.moveTo(x, y);
    a.lineTo(x + (rng() - 0.5) * 4, y - len);
    a.stroke();

    const bv = 100 + Math.floor(rng() * 140);
    b.strokeStyle = `rgb(${bv},${bv},${bv})`;
    b.lineWidth = 1.6;
    b.beginPath();
    b.moveTo(x, y);
    b.lineTo(x + (rng() - 0.5) * 4, y - len);
    b.stroke();
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Authentic vibrant woven Kente cloth PBR pattern with metallic gold thread sheen. */
export function createKentePbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);

  const bands = ['#16a34a', '#eab308', '#dc2626', '#111827', '#eab308', '#1d4ed8', '#16a34a', '#f59e0b'];
  const bh = s / bands.length;
  bands.forEach((col, i) => {
    const y = i * bh;
    a.fillStyle = col;
    a.fillRect(0, y, s, bh);
    // Gold threads are shinier (darker roughness) than matte cotton weave
    const isGold = col === '#eab308' || col === '#f59e0b';
    r.fillStyle = isGold ? '#5a5a5a' : '#d2d2d2';
    r.fillRect(0, y, s, bh);
    b.fillStyle = isGold ? '#c8c8c8' : '#969696';
    b.fillRect(0, y, s, bh);

    // Geometric woven motifs
    for (let x = 0; x < s; x += 32) {
      a.fillStyle = i % 2 === 0 ? '#111827' : '#fde047';
      a.fillRect(x + 4, y + 6, 8, bh - 12);
      a.fillStyle = i % 2 === 0 ? '#fde047' : '#dc2626';
      a.fillRect(x + 18, y + 10, 10, bh - 20);
      b.fillStyle = '#e0e0e0';
      b.fillRect(x + 4, y + 6, 8, bh - 12);
    }
  });

  // Fine cross-hatch weave bump
  b.strokeStyle = 'rgba(0,0,0,0.18)';
  b.lineWidth = 1;
  for (let i = 0; i < s; i += 4) {
    b.beginPath();
    b.moveTo(0, i);
    b.lineTo(s, i);
    b.stroke();
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Anisotropic brushed metallic texture for armor plates, trims, and coins. */
export function createMetalBrushedPbrTextures(
  baseHex: string,
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 128;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(256);

  a.fillStyle = baseHex;
  a.fillRect(0, 0, s, s);
  r.fillStyle = '#484848';
  r.fillRect(0, 0, s, s);
  b.fillStyle = '#909090';
  b.fillRect(0, 0, s, s);

  for (let y = 0; y < s; y++) {
    const shade = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    a.fillStyle = shade;
    a.fillRect(0, y, s, 1);

    const rv = 48 + Math.floor(rng() * 58);
    r.fillStyle = `rgb(${rv},${rv},${rv})`;
    r.fillRect(0, y, s, 1);

    const bv = 115 + Math.floor(rng() * 60);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(0, y, s, 1);
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Soft radial contact shadow decal texture for grounded 3D actors and props. */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const s = 128;
  const [canvas, ctx] = makeCanvas(s, s);
  const g = ctx.createRadialGradient(s / 2, s / 2, 6, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(8, 22, 46, 0.52)');
  g.addColorStop(0.5, 'rgba(8, 22, 46, 0.22)');
  g.addColorStop(1, 'rgba(8, 22, 46, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Rough vertical pine bark PBR textures with deep fissures and natural brown undertones. */
export function createBarkPbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(4409);

  a.fillStyle = '#4e3322';
  a.fillRect(0, 0, s, s);
  r.fillStyle = '#dcdcdc';
  r.fillRect(0, 0, s, s);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, s, s);

  // Vertical bark ridges & dark fissures
  for (let i = 0; i < 64; i++) {
    const x = rng() * s;
    const w = 3 + rng() * 9;
    const dark = rng() > 0.45;
    a.fillStyle = dark
      ? `rgba(${34 + Math.floor(rng() * 18)}, ${20 + Math.floor(rng() * 12)}, ${12 + Math.floor(rng() * 8)}, 0.85)`
      : `rgba(${96 + Math.floor(rng() * 28)}, ${66 + Math.floor(rng() * 20)}, ${44 + Math.floor(rng() * 14)}, 0.72)`;
    a.fillRect(x, 0, w, s);

    r.fillStyle = dark ? '#efefef' : '#bdbdbd';
    r.fillRect(x, 0, w, s);

    b.fillStyle = dark ? '#2a2a2a' : '#d2d2d2';
    b.fillRect(x, 0, w, s);
  }

  // Horizontal bark plate cracks & subtle moss/frost specks
  for (let i = 0; i < 140; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const len = 8 + rng() * 26;
    a.fillStyle = rng() > 0.88 ? 'rgba(220, 236, 248, 0.25)' : 'rgba(20, 10, 6, 0.45)';
    a.fillRect(x, y, len, 1.8 + rng() * 1.4);
    b.fillStyle = '#202020';
    b.fillRect(x, y, len, 2);
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Coursed sandstone ashlar castle masonry PBR textures with mortar seams and light frost dusting. */
export function createStoneMasonryPbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(7731);

  // Recessed lime mortar bed
  a.fillStyle = '#8b6f47';
  a.fillRect(0, 0, s, s);
  r.fillStyle = '#e8e8e8';
  r.fillRect(0, 0, s, s);
  b.fillStyle = '#323232';
  b.fillRect(0, 0, s, s);

  const rows = 8;
  const rh = s / rows;
  for (let row = 0; row < rows; row++) {
    const y = row * rh;
    const offset = row % 2 === 0 ? 0 : 24;
    let x = -offset;
    while (x < s + 32) {
      const bw = 38 + Math.floor(rng() * 26);
      // Warm sandstone keeping the castle's signature golden-amber winter palette
      const v = Math.floor((rng() - 0.5) * 28);
      const R = Math.min(255, Math.max(0, 214 + v));
      const G = Math.min(255, Math.max(0, 166 + Math.floor(v * 0.85)));
      const B = Math.min(255, Math.max(0, 96 + Math.floor(v * 0.65)));

      a.fillStyle = `rgb(${R},${G},${B})`;
      a.beginPath();
      a.roundRect(x + 2, y + 2, bw - 4, rh - 4, 3);
      a.fill();

      // Subtle bevel edge highlight along top of each stone block
      a.fillStyle = 'rgba(255, 244, 214, 0.25)';
      a.fillRect(x + 4, y + 3, bw - 8, 3);
      a.fillStyle = 'rgba(72, 42, 12, 0.22)';
      a.fillRect(x + 4, y + rh - 6, bw - 8, 3);

      const rv = 158 + Math.floor(rng() * 52);
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.beginPath();
      r.roundRect(x + 2, y + 2, bw - 4, rh - 4, 3);
      r.fill();

      const bv = 165 + Math.floor(rng() * 55);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.beginPath();
      b.roundRect(x + 2, y + 2, bw - 4, rh - 4, 3);
      b.fill();

      // Surface grain pitting
      for (let p = 0; p < 10; p++) {
        const px = x + 4 + rng() * (bw - 8);
        const py = y + 4 + rng() * (rh - 8);
        a.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(60,36,12,0.14)';
        a.fillRect(px, py, 2, 2);
      }
      x += bw;
    }
  }

  // Light winter frost tucked into horizontal mortar ledges
  for (let i = 0; i < 160; i++) {
    const row = Math.floor(rng() * rows);
    const fx = rng() * s;
    a.fillStyle = 'rgba(232, 244, 255, 0.34)';
    a.fillRect(fx, row * rh - 1, 6 + rng() * 14, 2.2);
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Scalloped crimson winter castle slate/shingle roof PBR textures. */
export function createRoofSlatePbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 256;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(9907);

  a.fillStyle = '#5c1118';
  a.fillRect(0, 0, s, s);
  r.fillStyle = '#9a9a9a';
  r.fillRect(0, 0, s, s);
  b.fillStyle = '#383838';
  b.fillRect(0, 0, s, s);

  const rows = 10;
  const cols = 8;
  const rh = s / rows;
  const cw = s / cols;

  for (let row = 0; row < rows; row++) {
    const y = row * rh;
    const off = row % 2 === 0 ? 0 : cw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + off;
      const v = Math.floor((rng() - 0.5) * 32);
      const grad = a.createLinearGradient(0, y, 0, y + rh);
      grad.addColorStop(0, `rgb(${Math.min(255, 198 + v)}, ${34 + Math.max(0, v * 0.4)}, ${40 + Math.max(0, v * 0.4)})`);
      grad.addColorStop(1, `rgb(${Math.max(85, 134 + v)}, 20, 26)`);

      a.fillStyle = grad;
      a.beginPath();
      a.moveTo(x + 1, y);
      a.lineTo(x + cw - 1, y);
      a.lineTo(x + cw - 1, y + rh * 0.68);
      a.quadraticCurveTo(x + cw * 0.5, y + rh * 1.12, x + 1, y + rh * 0.68);
      a.closePath();
      a.fill();

      // Subtle snow dusting on occasional tile ridges
      if (rng() > 0.62) {
        a.fillStyle = 'rgba(235, 246, 255, 0.36)';
        a.fillRect(x + 4, y + rh * 0.62, cw - 8, 3);
      }

      const rv = 112 + Math.floor(rng() * 44);
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.beginPath();
      r.moveTo(x + 1, y);
      r.lineTo(x + cw - 1, y);
      r.lineTo(x + cw - 1, y + rh * 0.68);
      r.quadraticCurveTo(x + cw * 0.5, y + rh * 1.12, x + 1, y + rh * 0.68);
      r.closePath();
      r.fill();

      const bg = b.createLinearGradient(0, y, 0, y + rh);
      bg.addColorStop(0, '#606060');
      bg.addColorStop(0.75, '#f0f0f0');
      bg.addColorStop(1, '#282828');
      b.fillStyle = bg;
      b.beginPath();
      b.moveTo(x + 1, y);
      b.lineTo(x + cw - 1, y);
      b.lineTo(x + cw - 1, y + rh * 0.68);
      b.quadraticCurveTo(x + cw * 0.5, y + rh * 1.12, x + 1, y + rh * 0.68);
      b.closePath();
      b.fill();
    }
  }

  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Heavy dark oak castle gate door planks with subtle iron hardware lines. */
export function createTimberDoorPbrTextures(
  repeatX: number,
  repeatY: number,
  maxAniso: number
): PbrTextureSet {
  const s = 128;
  const [aC, a] = makeCanvas(s, s);
  const [rC, r] = makeCanvas(s, s);
  const [bC, b] = makeCanvas(s, s);
  const rng = mulberry32(6011);

  a.fillStyle = '#4c2912';
  a.fillRect(0, 0, s, s);
  r.fillStyle = '#c8c8c8';
  r.fillRect(0, 0, s, s);
  b.fillStyle = '#9c9c9c';
  b.fillRect(0, 0, s, s);

  const plankW = 21;
  for (let x = 0; x < s; x += plankW) {
    a.fillStyle = '#241106';
    a.fillRect(x, 0, 2, s);
    b.fillStyle = '#222222';
    b.fillRect(x, 0, 2, s);
    for (let g = 0; g < 16; g++) {
      a.fillStyle = rng() > 0.5 ? 'rgba(255,210,165,0.06)' : 'rgba(0,0,0,0.12)';
      a.fillRect(x + 2 + rng() * (plankW - 4), 0, 1.5, s);
    }
  }
  return bundlePbr(aC, rC, bC, repeatX, repeatY, maxAniso);
}

/** Recursively disposes geometries and materials inside a Three.js hierarchy. */
export function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat && typeof mat.dispose === 'function') {
      mat.dispose();
    }
  });
}
