import * as THREE from 'three';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  SNOW_DRIFTS,
  SNOW_OBSTACLES,
  type SnowballCloneState,
  type SnowballPlayerState,
} from '../../shared/snowball.ts';
import { getSnowballCharacter } from '../../shared/snowballCharacters.ts';
import {
  createContactShadowTexture,
  createFrozenArenaGroundPbrTextures,
  createGoldGiftPbrTextures,
  createMetalBrushedPbrTextures,
  createPbrRenderer,
  createProceduralHdriSky,
  createSnowPbrTextures,
  createWaterPondPbrTextures,
  createWoodPbrTextures,
  detectSoftwareGl,
  disposeObject3D,
  mulberry32,
} from './threePbrKit.ts';
import { buildWinterCastle, buildWinterForest } from './snowballWinterLandmarks.ts';
import { getCachedPbrTextures, getCachedSingleTexture } from './snowballTextureCache.ts';
import {
  buildCompositeBotRig,
  buildCompositeHeroRig,
  updateActorRigAnimation,
  updateCloneRigAnimation,
  type ActorRig,
} from './snowballCharacterRig3d.ts';

const SCALE = 0.04; // 1040px -> 41.6m, 600px -> 24.0m
const BLOCK_HEIGHT = 48;

const _projVec = new THREE.Vector3();
const _unprojOrigin = new THREE.Vector3();
const _unprojDir = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export interface Snowball3DProjectile {
  id?: number;
  x: number;
  y: number;
  radius?: number;
  kind?: 'normal' | 'freeze' | 'inferno' | 'blast';
}

export interface Snowball3DSyncState {
  camX: number;
  camY: number;
  zoom: number;
  viewW: number;
  viewH: number;
  animTime: number;
  players: SnowballPlayerState[];
  clones: SnowballCloneState[];
  balls: Snowball3DProjectile[];
  meUid: string;
  isOnline: boolean;
  facingAngles: Map<string, number>;
  throwAnims: Map<string, number>;
  castAnims: Map<string, number>;
  hitFlashes: Map<string, number>;
  frozenUntil: Map<string, number>;
  cursedUntil: Map<string, number>;
  localEffects: {
    shieldActive: boolean;
    blazing: boolean;
    wingsActive: boolean;
    healing: boolean;
    dashing: boolean;
  };
  botStyleFor: (p: SnowballPlayerState, isMe: boolean) => { fur: string; belly: string; hat: string };
  activeHeroId: string;
}

export interface Snowball3DLoadProgress {
  progress: number; // 0..100 genuine completed stage progress
  stageLabel: string;
}

export interface Snowball3DCreateOptions {
  onProgress?: (info: Snowball3DLoadProgress) => void;
  isCancelled?: () => boolean;
  initialSyncState?: () => Snowball3DSyncState | null;
}

export interface Snowball3DRendererHandle {
  isSoftwareGl: boolean;
  resize: (w: number, h: number) => void;
  updateCamera: (camX: number, camY: number, zoom: number, viewW: number, viewH: number) => void;
  project: (wx: number, wy: number, wz?: number) => { sx: number; sy: number; persp: number };
  unproject: (sx: number, sy: number) => { x: number; y: number };
  syncFrame: (state: Snowball3DSyncState) => void;
  dispose: () => void;
}

function isMobileGraphicsDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.innerWidth < 900 ||
    window.matchMedia('(pointer: coarse)').matches ||
    navigator.maxTouchPoints > 0
  );
}

function yieldToBrowserFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const t = window.setTimeout(done, 40);
      requestAnimationFrame(() => {
        window.clearTimeout(t);
        done();
      });
    } else {
      window.setTimeout(resolve, 16);
    }
  });
}

function worldTo3D(wx: number, wy: number, wz = 0): [number, number, number] {
  return [(wx - ARENA_WIDTH * 0.5) * SCALE, wz * SCALE, (wy - ARENA_HEIGHT * 0.5) * SCALE];
}



/**
 * Asynchronously initializes the complete 3D Snowball Fight world in frame-yielding stages,
 * reporting genuine measurable loading progress across sky, textures, terrain, castle, trees,
 * decorations, characters, shader compilation, and first rendered frame.
 */
export async function createSnowball3DRendererAsync(
  mount: HTMLElement,
  opts: Snowball3DCreateOptions = {}
): Promise<Snowball3DRendererHandle | null> {
  const { onProgress, isCancelled, initialSyncState } = opts;
  const aborted = () => Boolean(isCancelled?.());
  const report = (progress: number, stageLabel: string) => {
    if (!aborted()) {
      onProgress?.({ progress: Math.max(0, Math.min(100, progress)), stageLabel });
    }
  };

  report(4, 'Preparing the battlefield...');
  await yieldToBrowserFrame();
  if (aborted()) return null;

  const isSoftwareGl = detectSoftwareGl();
  const isMobileDevice = isMobileGraphicsDevice();
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = createPbrRenderer(mount, isSoftwareGl, false);
  } catch {
    return null;
  }

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const scene = new THREE.Scene();

  const cleanupPartial = (disposables: Array<(() => void) | undefined>) => {
    for (const fn of disposables) {
      try {
        fn?.();
      } catch {
        // Ignore partial cleanup errors
      }
    }
    disposeObject3D(scene);
    renderer.dispose();
    if (renderer.domElement.parentNode === mount) {
      mount.removeChild(renderer.domElement);
    }
  };

  const pendingDisposables: Array<() => void> = [];

  const initW = Math.max(320, mount.clientWidth);
  const initH = Math.max(320, mount.clientHeight);
  const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.5, 420);

  // Studio-grade 3-point winter lighting with soft PCF shadows
  const hemiLight = new THREE.HemisphereLight(0xbbe4ff, 0x4c7098, 1.0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5e2, 2.25);
  sunLight.position.set(-22, 34, 24);
  if (!isSoftwareGl) {
    sunLight.castShadow = true;
    // Keep mobile shadow maps lighter to reduce GPU memory pressure and frame-time spikes.
    const shadowResolution = isMobileDevice ? 1024 : 2048;
    sunLight.shadow.mapSize.set(shadowResolution, shadowResolution);
    sunLight.shadow.camera.near = 6;
    sunLight.shadow.camera.far = 96;
    const d = 32;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.04;
    sunLight.shadow.radius = 3.2;
  }
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0xa3dcff, 0.85);
  rimLight.position.set(24, 18, -28);
  scene.add(rimLight);

  report(10, 'Preparing the battlefield...');
  await yieldToBrowserFrame();
  if (aborted()) {
    cleanupPartial(pendingDisposables);
    return null;
  }

  // Procedural HDRI Sky + true PMREM environment reflection map
  const hdri = createProceduralHdriSky(renderer, 'winter');
  pendingDisposables.push(() => hdri.dispose());
  scene.environment = hdri.envTexture;
  scene.add(hdri.skyMesh);
  scene.fog = new THREE.FogExp2(hdri.fogColor.getHex(), 0.0072);

  report(20, 'Loading winter environment...');
  await yieldToBrowserFrame();
  if (aborted()) {
    cleanupPartial(pendingDisposables);
    return null;
  }

  // Paired PBR textures (cached CPU canvases across matches for instant Android replays)
  const frozenGroundTex = getCachedPbrTextures('arena:frozen-ground', 6, 3.5, maxAniso, () =>
    createFrozenArenaGroundPbrTextures(6, 3.5, maxAniso)
  );
  const woodTex = getCachedPbrTextures('arena:wood-crate', 1, 1, maxAniso, () =>
    createWoodPbrTextures('#8c5128', '#42220c', 1, 1, maxAniso)
  );
  const goldTex = getCachedPbrTextures('arena:gold-gift', 1, 1, maxAniso, () =>
    createGoldGiftPbrTextures(1, 1, maxAniso)
  );
  pendingDisposables.push(
    () => frozenGroundTex.dispose(),
    () => woodTex.dispose(),
    () => goldTex.dispose()
  );

  report(28, 'Loading winter environment...');
  await yieldToBrowserFrame();
  if (aborted()) {
    cleanupPartial(pendingDisposables);
    return null;
  }

  const pondTex = getCachedPbrTextures('arena:water-pond', 2, 2, maxAniso, () =>
    createWaterPondPbrTextures(2, 2, maxAniso)
  );
  const snowTex = getCachedPbrTextures('arena:snow-ground', 16, 16, maxAniso, () =>
    createSnowPbrTextures(16, 16, maxAniso)
  );
  const metalTex = getCachedPbrTextures('arena:metal-brushed', 1, 1, maxAniso, () =>
    createMetalBrushedPbrTextures('#f1f5f9', 1, 1, maxAniso)
  );
  const shadowTex = getCachedSingleTexture('arena:contact-shadow', true, () =>
    createContactShadowTexture()
  );
  pendingDisposables.push(
    () => pondTex.dispose(),
    () => snowTex.dispose(),
    () => metalTex.dispose(),
    () => shadowTex.dispose()
  );

  report(36, 'Loading winter environment...');
  await yieldToBrowserFrame();
  if (aborted()) {
    cleanupPartial(pendingDisposables);
    return null;
  }

  const arenaW = ARENA_WIDTH * SCALE;
  const arenaD = ARENA_HEIGHT * SCALE;

  // Extended natural snowy alpine basin beyond the playable zone (no floating box in void!)
  const outerGroundGeo = new THREE.PlaneGeometry(340, 340, 36, 36);
  const posAttr = outerGroundGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const dist = Math.hypot(x * 0.85, y * 1.15);
    if (dist < 28) {
      posAttr.setZ(i, -1.8);
    } else {
      const h =
        Math.pow(Math.min(1, (dist - 28) / 72), 1.65) * 28 +
        Math.sin(x * 0.08) * Math.cos(y * 0.09) * 3.4 -
        1.8;
      posAttr.setZ(i, h);
    }
  }
  outerGroundGeo.computeVertexNormals();
  const outerGroundMat = new THREE.MeshStandardMaterial({
    map: snowTex.map,
    roughnessMap: snowTex.roughnessMap,
    bumpMap: snowTex.bumpMap,
    bumpScale: 0.14,
    roughness: 0.9,
    metalness: 0.02,
  });
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.35;
  outerGround.receiveShadow = true;
  scene.add(outerGround);

  // Dark slate-blue frozen winter earth arena floor with subtle icy glaze patches
  const floorMat = new THREE.MeshPhysicalMaterial({
    map: frozenGroundTex.map,
    roughnessMap: frozenGroundTex.roughnessMap,
    bumpMap: frozenGroundTex.bumpMap,
    bumpScale: 0.09,
    roughness: 0.88,
    metalness: 0.04,
    clearcoat: 0.36,
    clearcoatRoughness: 0.32,
    envMapIntensity: 0.85,
  });
  const arenaFloor = new THREE.Mesh(new THREE.BoxGeometry(arenaW, 1.4, arenaD), floorMat);
  arenaFloor.position.set(0, -0.7, 0);
  arenaFloor.receiveShadow = true;
  scene.add(arenaFloor);

  // Wooden cliff trim & snow rim framing the arena edge cleanly
  const deckRimMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    roughnessMap: woodTex.roughnessMap,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.08,
    roughness: 0.85,
  });
  const deckRim = new THREE.Mesh(new THREE.BoxGeometry(arenaW + 1.0, 2.2, arenaD + 1.0), deckRimMat);
  deckRim.position.set(0, -1.55, 0);
  deckRim.receiveShadow = true;
  scene.add(deckRim);

  // Golden brushed center divider stripe (polygonOffset prevents z-fighting)
  const centerLine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.28, arenaD - 0.8),
    new THREE.MeshPhysicalMaterial({
      color: 0xffc83b,
      metalness: 0.86,
      roughness: 0.24,
      clearcoat: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  centerLine.rotation.x = -Math.PI / 2;
  centerLine.position.y = 0.015;
  scene.add(centerLine);

  // Recessed glossy mirror refill ponds (SNOW_DRIFTS)
  const pondMat = new THREE.MeshPhysicalMaterial({
    map: pondTex.map,
    roughnessMap: pondTex.roughnessMap,
    bumpMap: pondTex.bumpMap,
    bumpScale: 0.04,
    color: 0x38bdf8,
    roughness: 0.09,
    metalness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.85,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const rimSnowMat = new THREE.MeshStandardMaterial({
    map: snowTex.map,
    roughnessMap: snowTex.roughnessMap,
    roughness: 0.82,
    metalness: 0.02,
  });

  for (const drift of SNOW_DRIFTS) {
    const [dx, , dz] = worldTo3D(drift.x, drift.y, 0);
    const size = drift.r * 1.92 * SCALE;
    const water = new THREE.Mesh(new THREE.BoxGeometry(size, 0.08, size), pondMat);
    water.position.set(dx, 0.02, dz);
    water.receiveShadow = true;
    scene.add(water);

    // Beveled crystalline curb around pond
    const curbGeo = new THREE.BoxGeometry(size + 0.34, 0.18, 0.22);
    for (const side of [-1, 1]) {
      const hBar = new THREE.Mesh(curbGeo, rimSnowMat);
      hBar.position.set(dx, 0.06, dz + side * (size * 0.5 + 0.08));
      scene.add(hBar);
      const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, size + 0.34), rimSnowMat);
      vBar.position.set(dx + side * (size * 0.5 + 0.08), 0.06, dz);
      scene.add(vBar);
    }
  }

  // Real 3D Obstacles (SNOW_OBSTACLES): Gold clearcoated gift boxes & wood crates with brass rivets
  const goldCrateMat = new THREE.MeshPhysicalMaterial({
    map: goldTex.map,
    roughnessMap: goldTex.roughnessMap,
    bumpMap: goldTex.bumpMap,
    bumpScale: 0.05,
    metalness: 0.72,
    roughness: 0.26,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.45,
  });
  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: 0xdc2626,
    roughness: 0.34,
    metalness: 0.16,
    clearcoat: 0.75,
    clearcoatRoughness: 0.18,
  });
  const woodCrateMat = new THREE.MeshStandardMaterial({
    map: woodTex.map,
    roughnessMap: woodTex.roughnessMap,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.09,
    roughness: 0.84,
    metalness: 0.04,
  });
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf59e0b,
    metalness: 0.9,
    roughness: 0.22,
    clearcoat: 0.8,
  });

  const blockH = BLOCK_HEIGHT * SCALE;
  SNOW_OBSTACLES.forEach((obs, idx) => {
    const isGold = idx % 2 === 0;
    const w = obs.w * SCALE;
    const d = obs.h * SCALE;
    const [cx, , cz] = worldTo3D(obs.x + obs.w * 0.5, obs.y + obs.h * 0.5, 0);

    const g = new THREE.Group();
    g.position.set(cx, 0, cz);

    const box = new THREE.Mesh(new THREE.BoxGeometry(w, blockH, d), isGold ? goldCrateMat : woodCrateMat);
    box.position.y = blockH * 0.5;
    box.castShadow = !isSoftwareGl;
    box.receiveShadow = true;
    g.add(box);

    if (isGold) {
      // Satin cross ribbons + sculpted 3D bow loops
      const rib1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, blockH + 0.06, d * 0.22), ribbonMat);
      rib1.position.y = blockH * 0.5;
      const rib2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, blockH + 0.06, d + 0.06), ribbonMat);
      rib2.position.y = blockH * 0.5;
      g.add(rib1, rib2);

      for (let b = 0; b < 4; b++) {
        const ang = (b * Math.PI) / 2 + Math.PI / 4;
        const loop = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.09, 6, 12), ribbonMat);
        loop.position.set(Math.cos(ang) * 0.28, blockH + 0.22, Math.sin(ang) * 0.28);
        loop.rotation.y = -ang;
        loop.rotation.x = 0.6;
        g.add(loop);
      }
    } else {
      // Snow cap slab + brass corner rivets
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.16, d + 0.14), rimSnowMat);
      cap.position.y = blockH + 0.06;
      cap.receiveShadow = true;
      g.add(cap);
      const rivetGeo = new THREE.SphereGeometry(0.11, 6, 5);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const r = new THREE.Mesh(rivetGeo, brassMat);
          r.position.set(sx * (w * 0.36), blockH * 0.45, sz * (d * 0.5 + 0.02));
          g.add(r);
        }
      }
    }
    scene.add(g);
  });

  report(50, 'Building the winter castle...');
  await yieldToBrowserFrame();
  if (aborted()) {
    cleanupPartial(pendingDisposables);
    return null;
  }

  // Far horizon upgraded 3D Winter Castle (exact original position & footprint)
  const winterCastle = buildWinterCastle({
    arenaD,
    snowMat: rimSnowMat,
    shadowTex,
    maxAniso,
    isSoftwareGl,
  });
  pendingDisposables.push(() => winterCastle.dispose());
  scene.add(winterCastle.group);

  report(64, 'Growing the winter forest...');
  await yieldToBrowserFrame();
  if (aborted()) {
    cleanupPartial(pendingDisposables);
    return null;
  }

  // ── PROCEDURAL INSTANCING (InstancedMesh) ──────────────────────────────────
  const rng = mulberry32(202512);

  // 1. Detailed Instanced Snow-Dusted Pine Trees (3 species + far LOD, exact 110 placements)
  const winterForest = buildWinterForest({
    arenaW,
    arenaD,
    rng,
    snowMat: rimSnowMat,
    shadowTex,
    maxAniso,
    isSoftwareGl,
  });
  pendingDisposables.push(() => winterForest.dispose());
  scene.add(winterForest.group);

  report(78, 'Placing arena decorations...');
  await yieldToBrowserFrame();
  if (aborted()) {
    cleanupPartial(pendingDisposables);
    return null;
  }

  // 2. Instanced Faceted Frost Crystals & Boulders (90 instances)
  const crystalCount = 90;
  const crystalGeo = new THREE.OctahedronGeometry(0.9, 0);
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.6,
  });
  const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, crystalCount);
  for (let i = 0; i < crystalCount; i++) {
    const a = (i / crystalCount) * Math.PI * 2;
    const rx = arenaW * 0.55 + 2.2 + rng() * 20;
    const rz = arenaD * 0.55 + 2.2 + rng() * 18;
    const cx = Math.cos(a) * rx;
    const cz = Math.sin(a) * rz;
    const s = 0.55 + rng() * 1.15;
    _dummy.position.set(cx, -0.4 + s * 0.3, cz);
    _dummy.rotation.set(rng() * 0.6, rng() * Math.PI, rng() * 0.6);
    _dummy.scale.set(s * 0.72, s * 1.45, s * 0.72);
    _dummy.updateMatrix();
    crystals.setMatrixAt(i, _dummy.matrix);
    _color.setHSL(0.55 + (rng() - 0.5) * 0.05, 0.78, 0.76 + rng() * 0.18);
    crystals.setColorAt(i, _color);
  }
  crystals.computeBoundingSphere();
  if (crystals.instanceColor) crystals.instanceColor.needsUpdate = true;
  scene.add(crystals);

  // 3. Instanced Arena Perimeter Gold Lantern Posts (28 instances)
  const postCount = 28;
  const postGeo = new THREE.CylinderGeometry(0.12, 0.16, 1.45, 6);
  const posts = new THREE.InstancedMesh(postGeo, brassMat, postCount);
  const bulbGeo = new THREE.SphereGeometry(0.22, 8, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, postCount);
  let pi = 0;
  const addPost = (px: number, pz: number) => {
    if (pi >= postCount) return;
    _dummy.position.set(px, 0.62, pz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    posts.setMatrixAt(pi, _dummy.matrix);
    _dummy.position.set(px, 1.45, pz);
    _dummy.updateMatrix();
    bulbs.setMatrixAt(pi, _dummy.matrix);
    pi++;
  };
  for (let i = 0; i < 8; i++) {
    const t = -arenaW * 0.48 + (i / 7) * arenaW * 0.96;
    addPost(t, -arenaD * 0.51);
    addPost(t, arenaD * 0.51);
  }
  for (let i = 1; i < 7; i++) {
    const t = -arenaD * 0.48 + (i / 7) * arenaD * 0.96;
    addPost(-arenaW * 0.51, t);
    addPost(arenaW * 0.51, t);
  }
  posts.count = pi;
  bulbs.count = pi;
  posts.computeBoundingSphere();
  bulbs.computeBoundingSphere();
  scene.add(posts, bulbs);

  // 4. Instanced Drifting Winter Snowfall (160 animated flakes!)
  const flakeCount = 160;
  const flakeGeo = new THREE.OctahedronGeometry(0.11, 0);
  const flakeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  const flakes = new THREE.InstancedMesh(flakeGeo, flakeMat, flakeCount);
  const flakeSeeds = new Float32Array(flakeCount * 4);
  for (let i = 0; i < flakeCount; i++) {
    flakeSeeds[i * 4] = (rng() - 0.5) * 62;
    flakeSeeds[i * 4 + 1] = rng() * 24;
    flakeSeeds[i * 4 + 2] = (rng() - 0.5) * 44;
    flakeSeeds[i * 4 + 3] = 1.6 + rng() * 2.4;
  }
  flakes.frustumCulled = false;
  scene.add(flakes);

  // Dynamic actor & projectile pools
  const actorRigs = new Map<string, ActorRig>();
  const cloneRigs = new Map<number, ActorRig>();
  const ballMeshes = new Map<number, THREE.Mesh>();

  const ballGeos = {
    normal: new THREE.IcosahedronGeometry(0.32, 1),
    freeze: new THREE.OctahedronGeometry(0.38, 0),
    inferno: new THREE.IcosahedronGeometry(0.4, 1),
    blast: new THREE.DodecahedronGeometry(0.48, 0),
  };
  const ballMats = {
    normal: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.2,
    }),
    freeze: new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.85,
    }),
    inferno: new THREE.MeshPhysicalMaterial({
      color: 0xfb923c,
      roughness: 0.22,
      clearcoat: 0.8,
      emissive: 0xea580c,
      emissiveIntensity: 1.25,
    }),
    blast: new THREE.MeshPhysicalMaterial({
      color: 0xfde047,
      roughness: 0.12,
      clearcoat: 1.0,
      emissive: 0xf43f5e,
      emissiveIntensity: 1.15,
    }),
  };

  let lastW = initW;
  let lastH = initH;

  const updateCamera = (camX: number, camY: number, zoom: number, viewW: number, viewH: number) => {
    if (viewW !== lastW || viewH !== lastH) {
      lastW = viewW;
      lastH = viewH;
      camera.aspect = Math.max(0.2, viewW / Math.max(1, viewH));
      camera.updateProjectionMatrix();
      renderer.setSize(viewW, viewH, false);
    }
    const [tx, , tz] = worldTo3D(camX, camY, 0);
    const invZoom = 1 / Math.max(0.65, zoom);
    const dist = 25.5 * invZoom;
    const height = 22.8 * invZoom;
    camera.position.set(tx, height, tz + dist);
    camera.lookAt(tx, 0.35, tz - 1.2);
    camera.updateMatrixWorld();
  };

  const project = (wx: number, wy: number, wz = 0) => {
    const [x, y, z] = worldTo3D(wx, wy, wz);
    _projVec.set(x, y, z).project(camera);
    const sx = (_projVec.x * 0.5 + 0.5) * lastW;
    const sy = (-_projVec.y * 0.5 + 0.5) * lastH;
    const camDist = Math.max(6, camera.position.distanceTo(_unprojOrigin.set(x, y, z)));
    const persp = Math.max(0.45, Math.min(1.65, 32 / camDist));
    return { sx, sy, persp };
  };

  const unproject = (sx: number, sy: number) => {
    const ndcX = (sx / Math.max(1, lastW)) * 2 - 1;
    const ndcY = -(sy / Math.max(1, lastH)) * 2 + 1;
    _unprojDir.set(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();
    const denom = _unprojDir.y;
    const t = Math.abs(denom) > 1e-4 ? -camera.position.y / denom : 30;
    const hitX = camera.position.x + _unprojDir.x * Math.max(0, t);
    const hitZ = camera.position.z + _unprojDir.z * Math.max(0, t);
    return {
      x: hitX / SCALE + ARENA_WIDTH * 0.5,
      y: hitZ / SCALE + ARENA_HEIGHT * 0.5,
    };
  };

  let prevAnimTime = -1;
  const syncFrame = (st: Snowball3DSyncState) => {
    const dt = prevAnimTime < 0 ? 1 / 60 : Math.max(0.001, Math.min(0.06, st.animTime - prevAnimTime));
    prevAnimTime = st.animTime;
    updateCamera(st.camX, st.camY, st.zoom, st.viewW, st.viewH);

    // Animate water ripple UV scroll
    pondTex.map.offset.set(st.animTime * 0.04, st.animTime * 0.025);
    pondTex.bumpMap.offset.set(st.animTime * 0.05, -st.animTime * 0.03);

    // Animate drifting snowflakes
    for (let i = 0; i < flakeCount; i++) {
      const bx = flakeSeeds[i * 4];
      const by = flakeSeeds[i * 4 + 1];
      const bz = flakeSeeds[i * 4 + 2];
      const spd = flakeSeeds[i * 4 + 3];
      const y = ((by - st.animTime * spd) % 24 + 24) % 24;
      const x = bx + Math.sin(st.animTime * 0.9 + i) * 1.1;
      _dummy.position.set(x, y, bz);
      _dummy.rotation.set(st.animTime + i, st.animTime * 0.6, 0);
      _dummy.scale.setScalar(0.8 + (i % 3) * 0.25);
      _dummy.updateMatrix();
      flakes.setMatrixAt(i, _dummy.matrix);
    }
    flakes.instanceMatrix.needsUpdate = true;

    // Sync live players & offline bots
    const liveUids = new Set<string>();
    for (const pl of st.players) {
      if (!pl.alive) continue;
      liveUids.add(pl.uid);
      const isMe = pl.uid === st.meUid;
      const drawHeroChar = Boolean(pl.characterId || (isMe && !st.isOnline));
      const heroDef = drawHeroChar ? getSnowballCharacter(pl.characterId || st.activeHeroId) : null;
      const style = st.botStyleFor(pl, isMe);
      const accentHex = isMe ? '#21A6FF' : pl.teamSide === 'b' ? '#FFC83B' : '#FF4D57';
      const wantKey = heroDef
        ? `hero:${heroDef.id}:live`
        : `bot:${style.fur}:${style.hat}:${accentHex}`;

      let rig = actorRigs.get(pl.uid);
      if (!rig || rig.key !== wantKey) {
        if (rig) {
          scene.remove(rig.root);
          disposeObject3D(rig.root);
        }
        rig = heroDef
          ? buildCompositeHeroRig(heroDef, shadowTex, metalTex.map, metalTex.roughnessMap, isSoftwareGl, false)
          : buildCompositeBotRig(style, accentHex, shadowTex, isSoftwareGl);
        actorRigs.set(pl.uid, rig);
        scene.add(rig.root);
      }

      const [px, , pz] = worldTo3D(pl.x, pl.y, 0);
      const velMag = Math.hypot(pl.vx, pl.vy);
      const facing = st.facingAngles.get(pl.uid) ?? pl.aimAngle;
      const throwAnim = st.throwAnims.get(pl.uid) ?? 0;
      const castAnim = st.castAnims.get(pl.uid) ?? 0;
      const wingsActive = st.isOnline
        ? Boolean(pl.effects?.wingsActive)
        : isMe && st.localEffects.wingsActive;
      const dashing = st.isOnline
        ? Boolean(pl.effects?.dashing)
        : isMe && st.localEffects.dashing;
      const shieldOn = st.isOnline
        ? Boolean(pl.effects?.shieldActive || pl.effects?.wardActive)
        : isMe && st.localEffects.shieldActive;
      const frozen = st.isOnline
        ? Boolean(pl.effects?.frozen)
        : (st.frozenUntil.get(pl.uid) ?? 0) > st.animTime;
      const stunned = st.isOnline ? Boolean(pl.effects?.stunned) : false;
      const cursed = st.isOnline
        ? Boolean(pl.effects?.cursed)
        : (st.cursedUntil.get(pl.uid) ?? 0) > st.animTime;
      const blazing = st.isOnline ? Boolean(pl.effects?.blazing) : isMe && st.localEffects.blazing;
      const healing = st.isOnline ? Boolean(pl.effects?.healing) : isMe && st.localEffects.healing;
      const hitFlash = st.hitFlashes.get(pl.uid) ?? 0;

      updateActorRigAnimation(rig, {
        px,
        pz,
        velMag,
        facingAngle: facing,
        animTime: st.animTime,
        dt,
        throwAnim,
        castAnim,
        ammo: pl.ammo,
        wingsActive,
        dashing,
        shieldOn,
        frozen,
        stunned,
        cursed,
        blazing,
        healing,
        hitFlash,
      });
    }

    for (const [uid, rig] of actorRigs.entries()) {
      if (!liveUids.has(uid)) {
        scene.remove(rig.root);
        disposeObject3D(rig.root);
        actorRigs.delete(uid);
      }
    }

    // Sync decoy clones
    const cloneIds = new Set<number>();
    for (const c of st.clones) {
      cloneIds.add(c.id);
      let rig = cloneRigs.get(c.id);
      const heroDef = getSnowballCharacter(c.characterId || st.activeHeroId);
      if (!rig) {
        rig = buildCompositeHeroRig(heroDef, shadowTex, metalTex.map, metalTex.roughnessMap, isSoftwareGl, true);
        cloneRigs.set(c.id, rig);
        scene.add(rig.root);
      }
      const [cx, , cz] = worldTo3D(c.x, c.y, 0);
      updateCloneRigAnimation(rig, cx, cz, st.animTime, dt);
    }
    for (const [cid, rig] of cloneRigs.entries()) {
      if (!cloneIds.has(cid)) {
        scene.remove(rig.root);
        disposeObject3D(rig.root);
        cloneRigs.delete(cid);
      }
    }

    // Sync airborne 3D projectiles
    const activeBallIds = new Set<number>();
    st.balls.forEach((b, idx) => {
      const id = b.id ?? -(idx + 1);
      activeBallIds.add(id);
      let m = ballMeshes.get(id);
      const kind = b.kind ?? 'normal';
      if (!m) {
        m = new THREE.Mesh(ballGeos[kind], ballMats[kind]);
        m.castShadow = !isSoftwareGl;
        ballMeshes.set(id, m);
        scene.add(m);
      }
      const [bx, , bz] = worldTo3D(b.x, b.y, 26);
      m.position.set(bx, 1.05, bz);
      m.rotation.set(st.animTime * 6 + id, st.animTime * 8, 0);
    });
    for (const [bid, m] of ballMeshes.entries()) {
      if (!activeBallIds.has(bid)) {
        scene.remove(m);
        ballMeshes.delete(bid);
      }
    }

    renderer.render(scene, camera);
  };

  report(88, 'Preparing characters...');
  await yieldToBrowserFrame();
  if (aborted()) {
    cleanupPartial(pendingDisposables);
    return null;
  }

  // Pre-build initial player/bot rigs & warm camera framing BEFORE compiling shaders
  // so no character pops in invisible or stalls on the first frame of gameplay.
  const seedState = initialSyncState?.() ?? null;
  if (seedState) {
    syncFrame(seedState);
  } else {
    updateCamera(ARENA_WIDTH * 0.5, ARENA_HEIGHT * 0.5, 1, initW, initH);
  }

  report(95, 'Almost ready...');
  await yieldToBrowserFrame();
  if (aborted()) {
    cleanupPartial(pendingDisposables);
    return null;
  }

  // Explicit shader pre-compilation can stall lower-end mobile GPUs. The first warm-up
  // render below still compiles and uploads the visible scene before the loading screen closes.
  if (!isSoftwareGl && !isMobileDevice) {
    try {
      renderer.compile(scene, camera);
    } catch {
      // The warm-up render below remains the final readiness check.
    }
  }

  // Render the complete warm-up frame so GPU buffers/textures are uploaded before reveal.
  renderer.render(scene, camera);
  await yieldToBrowserFrame();
  if (aborted()) {
    cleanupPartial(pendingDisposables);
    return null;
  }

  report(100, 'Almost ready...');

  return {
    isSoftwareGl,
    resize: (w, h) => {
      lastW = Math.max(1, w);
      lastH = Math.max(1, h);
      camera.aspect = Math.max(0.2, lastW / lastH);
      camera.updateProjectionMatrix();
      renderer.setSize(lastW, lastH, false);
    },
    updateCamera,
    project,
    unproject,
    syncFrame,
    dispose: () => {
      actorRigs.forEach((r) => disposeObject3D(r.root));
      actorRigs.clear();
      cloneRigs.forEach((r) => disposeObject3D(r.root));
      cloneRigs.clear();
      ballMeshes.clear();
      Object.values(ballGeos).forEach((g) => g.dispose());
      Object.values(ballMats).forEach((m) => m.dispose());
      frozenGroundTex.dispose();
      woodTex.dispose();
      goldTex.dispose();
      pondTex.dispose();
      snowTex.dispose();
      metalTex.dispose();
      shadowTex.dispose();
      hdri.dispose();
      winterCastle.dispose();
      winterForest.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    },
  };
}
