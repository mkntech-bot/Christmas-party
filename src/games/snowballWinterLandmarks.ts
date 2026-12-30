import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createBarkPbrTextures,
  createRoofSlatePbrTextures,
  createStoneMasonryPbrTextures,
  createTimberDoorPbrTextures,
  disposeObject3D,
  mulberry32,
} from './threePbrKit.ts';
import { getCachedPbrTextures } from './snowballTextureCache.ts';

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/** Converts any BufferGeometry to non-indexed with guaranteed position, normal, uv attributes. */
function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep only the standard attribute trio so mergeGeometries never rejects mismatched channels
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function safeMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map(normalizeForMerge);
  parts.forEach((p) => p.dispose());
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((n) => n.dispose());
  if (!merged) {
    return new THREE.ConeGeometry(1.2, 2.5, 8);
  }
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds an organic drooping pine branch whorl (NOT a flat cone!) by radially sculpting
 * alternating needle bough tips that sag gently under winter snow weight.
 */
function createBranchWhorlGeo(
  outerR: number,
  height: number,
  boughs: number,
  droop: number,
  phase: number,
  yBase: number,
  tiltX = 0,
  tiltZ = 0
): THREE.BufferGeometry {
  const radialSegs = boughs * 2;
  const geo = new THREE.ConeGeometry(outerR, height, radialSegs, 3, false);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const t = Math.max(0, Math.min(1, (height * 0.5 - y) / height)); // 0 = apex, 1 = bottom rim

    if (r > 0.001) {
      const ang = Math.atan2(z, x);
      const lobe = Math.cos(ang * boughs + phase);
      const secondary = Math.sin(ang * (boughs - 1) - phase * 0.7) * 0.12;
      // Alternating projecting boughs and recessed gaps between branches
      const radialScale = 0.74 + 0.34 * lobe + secondary;
      const scaleBlend = 1 + (radialScale - 1) * t;
      x *= scaleBlend;
      z *= scaleBlend;
      // Arch lower bough tips naturally downward under snow weight
      y -= Math.pow(t, 1.8) * droop * (0.65 + 0.45 * Math.max(0, lobe));
    }

    // Subtle wind-swept lean offset
    x += tiltX * (1 - t);
    z += tiltZ * (1 - t);

    pos.setXYZ(i, x, y + yBase + height * 0.5, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an irregular snow blanket sitting ONLY on the upper sunlit shoulders of a pine whorl
 * so dark evergreen needles remain richly visible underneath.
 */
function createWhorlSnowGeo(
  outerR: number,
  height: number,
  boughs: number,
  droop: number,
  phase: number,
  yBase: number,
  tiltX = 0,
  tiltZ = 0
): THREE.BufferGeometry {
  const radialSegs = boughs * 2;
  const snowH = height * 0.52;
  const geo = new THREE.ConeGeometry(outerR * 0.88, snowH, radialSegs, 2, true);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const t = Math.max(0, Math.min(1, (snowH * 0.5 - y) / snowH));

    if (r > 0.001) {
      const ang = Math.atan2(z, x);
      const lobe = Math.cos(ang * boughs + phase);
      const radialScale = 0.72 + 0.36 * lobe;
      const blend = 1 + (radialScale - 1) * t;
      x *= blend;
      z *= blend;
      // Slightly heavier snow on the upper-left sunlit side
      y -= Math.pow(t, 1.7) * droop * 0.58 * (0.6 + 0.45 * Math.max(0, lobe));
      y += Math.max(0, -x * 0.06 - z * 0.04) * t;
    }

    x += tiltX * (1 - t * 0.5);
    z += tiltZ * (1 - t * 0.5);

    pos.setXYZ(i, x, y + yBase + height - snowH * 0.44 + 0.055, z);
  }
  geo.computeVertexNormals();
  return geo;
}

interface PineVariantGeos {
  bark: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
  snow: THREE.BufferGeometry;
}

function buildDetailedPineVariant(
  variant: 'spruce' | 'fir' | 'windswept'
): PineVariantGeos {
  const barkParts: THREE.BufferGeometry[] = [];
  const foliageParts: THREE.BufferGeometry[] = [];
  const snowParts: THREE.BufferGeometry[] = [];

  const isFir = variant === 'fir';
  const isWind = variant === 'windswept';

  const trunkH = isFir ? 4.4 : isWind ? 3.5 : 3.9;
  const trunkTopR = isFir ? 0.11 : 0.14;
  const trunkBotR = isFir ? 0.28 : isWind ? 0.34 : 0.32;

  // Tapered main trunk with gentle curve for natural silhouettes
  const trunk = new THREE.CylinderGeometry(trunkTopR, trunkBotR, trunkH, 8, 4);
  const tPos = trunk.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const y = tPos.getY(i);
    const t = (y + trunkH * 0.5) / trunkH; // 0 = base, 1 = top
    let x = tPos.getX(i);
    let z = tPos.getZ(i);
    // Natural root flare near bottom collar
    if (t < 0.22) {
      const flare = 1 + Math.pow((0.22 - t) / 0.22, 1.8) * 0.48;
      x *= flare;
      z *= flare;
    }
    // Gentle trunk bend
    if (isWind) {
      x += Math.pow(t, 1.5) * 0.42;
      z -= Math.pow(t, 1.8) * 0.16;
    } else if (!isFir) {
      x += Math.sin(t * Math.PI) * 0.08;
    }
    tPos.setXYZ(i, x, y + trunkH * 0.5 - 0.18, z);
  }
  trunk.computeVertexNormals();
  barkParts.push(trunk);

  // Subtle exposed lower branch stubs beneath the foliage canopy
  const stubCount = isWind ? 4 : 3;
  for (let s = 0; s < stubCount; s++) {
    const ang = (s / stubCount) * Math.PI * 2 + (isWind ? 0.4 : 0.9);
    const sy = 1.05 + s * 0.32;
    const stub = new THREE.CylinderGeometry(0.03, 0.075, 0.72, 5);
    stub.rotateZ(Math.PI * 0.38);
    stub.rotateY(ang);
    stub.translate(Math.cos(ang) * 0.28 + (isWind ? 0.08 : 0), sy, -Math.sin(ang) * 0.28);
    barkParts.push(stub);
  }

  // Layered multi-tier drooping branch whorls + upper snow blankets
  const tiers = isFir
    ? [
        { y: 1.5, r: 1.52, h: 1.65, b: 8, d: 0.34, p: 0.1 },
        { y: 2.35, r: 1.32, h: 1.5, b: 7, d: 0.3, p: 0.9 },
        { y: 3.15, r: 1.1, h: 1.4, b: 7, d: 0.26, p: 1.7 },
        { y: 3.9, r: 0.88, h: 1.25, b: 6, d: 0.22, p: 2.4 },
        { y: 4.6, r: 0.65, h: 1.12, b: 6, d: 0.18, p: 3.1 },
        { y: 5.28, r: 0.42, h: 1.05, b: 5, d: 0.12, p: 0.6 },
      ]
    : isWind
      ? [
          { y: 1.35, r: 1.98, h: 1.68, b: 9, d: 0.46, p: 0.3 },
          { y: 2.28, r: 1.62, h: 1.55, b: 8, d: 0.38, p: 1.4 },
          { y: 3.16, r: 1.24, h: 1.4, b: 7, d: 0.3, p: 2.2 },
          { y: 3.96, r: 0.82, h: 1.28, b: 6, d: 0.22, p: 3.0 },
        ]
      : [
          { y: 1.25, r: 1.88, h: 1.72, b: 9, d: 0.42, p: 0.0 },
          { y: 2.15, r: 1.56, h: 1.58, b: 8, d: 0.36, p: 0.85 },
          { y: 3.0, r: 1.24, h: 1.45, b: 7, d: 0.3, p: 1.65 },
          { y: 3.82, r: 0.92, h: 1.32, b: 6, d: 0.24, p: 2.5 },
          { y: 4.58, r: 0.56, h: 1.18, b: 5, d: 0.16, p: 3.3 },
        ];

  tiers.forEach((tier, idx) => {
    const leanX = isWind ? 0.12 + idx * 0.1 : 0;
    const leanZ = isWind ? -0.04 - idx * 0.04 : 0;
    foliageParts.push(
      createBranchWhorlGeo(tier.r, tier.h, tier.b, tier.d, tier.p, tier.y, leanX, leanZ)
    );
    snowParts.push(
      createWhorlSnowGeo(tier.r, tier.h, tier.b, tier.d, tier.p, tier.y, leanX, leanZ)
    );
  });

  return {
    bark: safeMerge(barkParts),
    foliage: safeMerge(foliageParts),
    snow: safeMerge(snowParts),
  };
}

/** Lightweight distant LOD pine geometry (2 whorls + trunk) for smooth mobile FPS. */
function buildFarLodPine(): PineVariantGeos {
  const trunk = new THREE.CylinderGeometry(0.16, 0.3, 2.8, 5);
  trunk.translate(0, 1.3, 0);

  const low = createBranchWhorlGeo(1.75, 2.55, 6, 0.34, 0.2, 1.55);
  const high = createBranchWhorlGeo(1.05, 2.15, 5, 0.22, 1.1, 3.25);

  const snowLow = createWhorlSnowGeo(1.75, 2.55, 6, 0.34, 0.2, 1.55);
  const snowHigh = createWhorlSnowGeo(1.05, 2.15, 5, 0.22, 1.1, 3.25);

  const bark = normalizeForMerge(trunk);
  trunk.dispose();

  return {
    bark,
    foliage: safeMerge([low, high]),
    snow: safeMerge([snowLow, snowHigh]),
  };
}

export interface WinterForestResult {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Replaces the basic cone trees with 3 detailed instanced pine species + 1 distant LOD group,
 * keeping the EXACT original 110 tree positions, ground heights, sightline clearance, and scales.
 */
export function buildWinterForest(opts: {
  arenaW: number;
  arenaD: number;
  rng: () => number;
  snowMat: THREE.Material;
  shadowTex: THREE.CanvasTexture;
  maxAniso: number;
  isSoftwareGl: boolean;
}): WinterForestResult {
  const { arenaW, arenaD, rng, snowMat, shadowTex, maxAniso, isSoftwareGl } = opts;
  const group = new THREE.Group();

  const barkTex = getCachedPbrTextures('winter:bark', 1, 2, maxAniso, () =>
    createBarkPbrTextures(1, 2, maxAniso)
  );
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex.map,
    roughnessMap: barkTex.roughnessMap,
    bumpMap: barkTex.bumpMap,
    bumpScale: 0.14,
    roughness: 0.92,
    metalness: 0.02,
  });

  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.FrontSide,
  });

  const treeCount = 110;
  interface TreePlacement {
    x: number;
    y: number;
    z: number;
    s: number;
    sx: number;
    sy: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
    hue: number;
    sat: number;
    lit: number;
    castShadow: boolean;
  }

  const buckets: [TreePlacement[], TreePlacement[], TreePlacement[], TreePlacement[]] = [
    [], // Variant 0: Spruce (near/mid)
    [], // Variant 1: Fir (near/mid)
    [], // Variant 2: Windswept (near/mid)
    [], // Variant 3: Far LOD
  ];

  // Reproduce EXACT original seeded placement loop so tree positions & scale match 1:1
  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + (rng() - 0.5) * 0.2;
    const radiusX = arenaW * 0.64 + rng() * 52;
    const radiusZ = arenaD * 0.72 + rng() * 48;
    const tx = Math.cos(angle) * radiusX;
    const tz = Math.sin(angle) * radiusZ;
    const dist = Math.hypot(tx * 0.85, tz * 1.15);
    const groundY =
      tz > arenaD * 0.48 && Math.abs(tx) < 16
        ? -20
        : Math.max(-1.6, Math.pow(Math.min(1, Math.max(0, (dist - 28) / 72)), 1.65) * 28 - 2.1);
    const s = 0.78 + rng() * 0.55;
    const rotY = rng() * Math.PI * 2;
    const hue = 0.36 + (rng() - 0.5) * 0.05;
    const sat = 0.48 + rng() * 0.16;
    const lit = 0.24 + rng() * 0.12;

    const varRng = mulberry32(1000 + i * 73);
    const placement: TreePlacement = {
      x: tx,
      y: groundY,
      z: tz,
      s,
      sx: s * (0.9 + varRng() * 0.22),
      sy: s * (0.88 + varRng() * 0.28),
      rotY,
      tiltX: (varRng() - 0.5) * 0.08,
      tiltZ: (varRng() - 0.5) * 0.08,
      hue,
      sat,
      lit,
      castShadow: !isSoftwareGl && dist < 44 && groundY > -5,
    };

    if (dist >= 58) {
      buckets[3].push(placement);
    } else {
      buckets[i % 3].push(placement);
    }
  }

  const variantGeos: PineVariantGeos[] = [
    buildDetailedPineVariant('spruce'),
    buildDetailedPineVariant('fir'),
    buildDetailedPineVariant('windswept'),
    buildFarLodPine(),
  ];

  // Ground contact shadow discs for foreground trees
  const contactPlacements = buckets.slice(0, 3).flat().filter((p) => p.y > -5);
  const shadowGeo = new THREE.PlaneGeometry(3.8, 3.8);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.44,
  });
  const shadowMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, Math.max(1, contactPlacements.length));
  shadowMesh.count = contactPlacements.length;
  contactPlacements.forEach((p, idx) => {
    _dummy.position.set(p.x, p.y + 0.06, p.z);
    _dummy.rotation.set(-Math.PI / 2, 0, 0);
    _dummy.scale.set(p.sx, p.sx, 1);
    _dummy.updateMatrix();
    shadowMesh.setMatrixAt(idx, _dummy.matrix);
  });
  shadowMesh.computeBoundingSphere();
  if (contactPlacements.length > 0) {
    group.add(shadowMesh);
  }

  buckets.forEach((list, bIdx) => {
    if (list.length === 0) return;
    const geos = variantGeos[bIdx];
    const isNearBucket = bIdx < 3;

    const barkMesh = new THREE.InstancedMesh(geos.bark, barkMat, list.length);
    const folMesh = new THREE.InstancedMesh(geos.foliage, foliageMat, list.length);
    const snowMesh = new THREE.InstancedMesh(geos.snow, snowMat, list.length);

    barkMesh.castShadow = !isSoftwareGl && isNearBucket;
    barkMesh.receiveShadow = true;
    folMesh.castShadow = !isSoftwareGl && isNearBucket;
    folMesh.receiveShadow = true;
    snowMesh.receiveShadow = true;

    list.forEach((p, idx) => {
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ);
      _dummy.scale.set(p.sx, p.sy, p.sx);
      _dummy.updateMatrix();
      barkMesh.setMatrixAt(idx, _dummy.matrix);
      folMesh.setMatrixAt(idx, _dummy.matrix);
      snowMesh.setMatrixAt(idx, _dummy.matrix);

      // Natural evergreen variation: deep blue-spruce -> forest pine -> frosted olive
      _color.setHSL(p.hue + (bIdx === 1 ? 0.03 : bIdx === 2 ? -0.025 : 0), p.sat, p.lit);
      folMesh.setColorAt(idx, _color);
    });

    barkMesh.computeBoundingSphere();
    folMesh.computeBoundingSphere();
    snowMesh.computeBoundingSphere();
    if (folMesh.instanceColor) folMesh.instanceColor.needsUpdate = true;

    group.add(barkMesh, folMesh, snowMesh);
  });

  return {
    group,
    dispose: () => {
      variantGeos.forEach((v) => {
        v.bark.dispose();
        v.foliage.dispose();
        v.snow.dispose();
      });
      barkTex.dispose();
      barkMat.dispose();
      foliageMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
    },
  };
}

export interface WinterCastleResult {
  group: THREE.Group;
  dispose: () => void;
}

/** Creates an arched window frame with dark timber mullions and warm inviting interior lantern glow. */
function buildArchedWindow(
  w: number,
  h: number,
  stoneTrimMat: THREE.Material,
  woodMat: THREE.Material,
  glowMat: THREE.Material,
  snowMat: THREE.Material
): THREE.Group {
  const wg = new THREE.Group();

  // Outer carved stone surround
  const surround = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, h + 0.22, 0.16), stoneTrimMat);
  surround.position.y = h * 0.5;
  wg.add(surround);

  // Curved arched stone lintel cap (half-cylinder oriented upright in XY plane, axis along +Z)
  const archCap = new THREE.Mesh(
    new THREE.CylinderGeometry((w + 0.24) * 0.5, (w + 0.24) * 0.5, 0.18, 12, 1, false, 0, Math.PI),
    stoneTrimMat
  );
  archCap.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  archCap.position.y = h + 0.04;
  wg.add(archCap);

  // Warm recessed glass pane
  const pane = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, h * 0.88, 0.06), glowMat);
  pane.position.set(0, h * 0.5, 0.07);
  wg.add(pane);

  const paneArch = new THREE.Mesh(
    new THREE.CylinderGeometry(w * 0.42, w * 0.42, 0.06, 10, 1, false, 0, Math.PI),
    glowMat
  );
  paneArch.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  paneArch.position.set(0, h * 0.94, 0.07);
  wg.add(paneArch);

  // Crossed timber mullions
  const vMul = new THREE.Mesh(new THREE.BoxGeometry(0.06, h * 1.12, 0.08), woodMat);
  vMul.position.set(0, h * 0.56, 0.1);
  const hMul = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.06, 0.08), woodMat);
  hMul.position.set(0, h * 0.54, 0.1);
  wg.add(vMul, hMul);

  // Protruding snow-dusted window sill
  const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.42, 0.14, 0.28), stoneTrimMat);
  sill.position.set(0, -0.02, 0.1);
  const sillSnow = new THREE.Mesh(new THREE.BoxGeometry(w + 0.36, 0.08, 0.22), snowMat);
  sillSnow.position.set(0, 0.08, 0.12);
  wg.add(sill, sillSnow);

  return wg;
}

/** Creates a wrought-iron wall sconce lantern with warm emissive glass. */
function buildWallLantern(ironMat: THREE.Material, glowMat: THREE.Material): THREE.Group {
  const lg = new THREE.Group();
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.32), ironMat);
  bracket.position.set(0, 0.12, 0.16);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.18, 4), ironMat);
  cap.position.set(0, 0.04, 0.3);
  cap.rotation.y = Math.PI / 4;
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.24, 6), glowMat);
  glass.position.set(0, -0.1, 0.3);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.08, 6), ironMat);
  base.position.set(0, -0.24, 0.3);
  lg.add(bracket, cap, glass, base);
  return lg;
}

/**
 * Upgrades the far-horizon Snow-Fort Castle into a detailed 3D winter castle
 * at the EXACT same world position `(0, 0, -arenaD * 0.5 - 5.2)` and footprint/height proportions.
 */
export function buildWinterCastle(opts: {
  arenaD: number;
  snowMat: THREE.Material;
  shadowTex: THREE.CanvasTexture;
  maxAniso: number;
  isSoftwareGl: boolean;
}): WinterCastleResult {
  const { arenaD, snowMat, shadowTex, maxAniso, isSoftwareGl } = opts;
  const castle = new THREE.Group();
  castle.position.set(0, 0, -arenaD * 0.5 - 5.2);

  // Paired PBR textures (256x256 cached for low memory + crisp anisotropic filtering)
  const masonryTex = getCachedPbrTextures('winter:masonry', 2.5, 1.5, maxAniso, () =>
    createStoneMasonryPbrTextures(2.5, 1.5, maxAniso)
  );
  const roofTex = getCachedPbrTextures('winter:roof-slate', 3.5, 2.2, maxAniso, () =>
    createRoofSlatePbrTextures(3.5, 2.2, maxAniso)
  );
  const doorTex = getCachedPbrTextures('winter:timber-door', 1, 1, maxAniso, () =>
    createTimberDoorPbrTextures(1, 1, maxAniso)
  );

  const stoneMat = new THREE.MeshStandardMaterial({
    map: masonryTex.map,
    roughnessMap: masonryTex.roughnessMap,
    bumpMap: masonryTex.bumpMap,
    bumpScale: 0.12,
    roughness: 0.84,
    metalness: 0.06,
  });

  const stoneTrimMat = new THREE.MeshStandardMaterial({
    color: 0xc29356,
    roughness: 0.78,
    metalness: 0.08,
  });

  const roofMat = new THREE.MeshPhysicalMaterial({
    map: roofTex.map,
    roughnessMap: roofTex.roughnessMap,
    bumpMap: roofTex.bumpMap,
    bumpScale: 0.11,
    roughness: 0.56,
    metalness: 0.08,
    clearcoat: 0.45,
    clearcoatRoughness: 0.28,
  });

  const doorMat = new THREE.MeshStandardMaterial({
    map: doorTex.map,
    roughnessMap: doorTex.roughnessMap,
    bumpMap: doorTex.bumpMap,
    bumpScale: 0.09,
    roughness: 0.86,
    metalness: 0.06,
  });

  const ironMat = new THREE.MeshPhysicalMaterial({
    color: 0x262d3a,
    roughness: 0.42,
    metalness: 0.86,
    clearcoat: 0.35,
  });

  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4b942,
    roughness: 0.22,
    metalness: 0.92,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
  });

  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a1,
    emissive: 0xffb347,
    emissiveIntensity: 0.95,
    roughness: 0.2,
    metalness: 0.1,
  });

  const icicleMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff4ff,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.78,
  });

  // Grounding contact shadow plane beneath the castle footprint
  const baseShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(16.5, 8.8),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    })
  );
  baseShadow.rotation.x = -Math.PI / 2;
  baseShadow.position.set(0, 0.04, 0.35);
  castle.add(baseShadow);

  // ── 1. Central Keep Body (exact original 9.6 x 4.4 x 3.2 footprint) ──
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(10.1, 0.75, 3.7), stoneTrimMat);
  plinth.position.set(0, 0.18, 0);
  plinth.receiveShadow = true;
  castle.add(plinth);

  const keep = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.4, 3.2), stoneMat);
  keep.position.y = 2.2;
  keep.castShadow = !isSoftwareGl;
  keep.receiveShadow = true;
  castle.add(keep);

  // Molded horizontal stone stringcourse belt
  const belt = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.22, 3.5), stoneTrimMat);
  belt.position.set(0, 2.55, 0);
  castle.add(belt);

  // Front tapered structural stone buttresses framing the entrance bay
  for (const bx of [-3.4, 3.4]) {
    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.68, 4.1, 0.55), stoneTrimMat);
    butt.position.set(bx, 2.05, 1.72);
    butt.castShadow = !isSoftwareGl;
    const buttCap = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.38, 4), snowMat);
    buttCap.rotation.y = Math.PI / 4;
    buttCap.position.set(bx, 4.24, 1.72);
    castle.add(butt, buttCap);
  }

  // Projecting upper cornice + sculpted battlements/merlons with snow caps
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(9.95, 0.26, 3.55), stoneTrimMat);
  cornice.position.set(0, 4.42, 0);
  castle.add(cornice);

  const merlonXs = [-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6];
  for (const mx of merlonXs) {
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.62, 0.42), stoneMat);
    merlon.position.set(mx, 4.84, 1.54);
    merlon.castShadow = !isSoftwareGl;
    const mSnow = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.16, 0.5), snowMat);
    mSnow.position.set(mx, 5.2, 1.54);
    castle.add(merlon, mSnow);
  }

  // Pitched crimson slate roof behind the keep battlements + stone chimney
  const keepRoofShape = new THREE.Shape();
  keepRoofShape.moveTo(-1.6, 0);
  keepRoofShape.lineTo(0, 1.65);
  keepRoofShape.lineTo(1.6, 0);
  keepRoofShape.closePath();
  const keepRoofGeo = new THREE.ExtrudeGeometry(keepRoofShape, {
    depth: 9.0,
    bevelEnabled: false,
  });
  // Scale ExtrudeGeometry world-unit UVs so roof shingles match the tower roofs
  const krUv = keepRoofGeo.attributes.uv;
  for (let i = 0; i < krUv.count; i++) {
    krUv.setXY(i, krUv.getX(i) * 0.18, krUv.getY(i) * 0.28);
  }
  keepRoofGeo.rotateY(Math.PI / 2);
  keepRoofGeo.translate(-4.5, 4.46, 0);
  const keepRoof = new THREE.Mesh(keepRoofGeo, roofMat);
  keepRoof.castShadow = !isSoftwareGl;
  keepRoof.receiveShadow = true;
  castle.add(keepRoof);

  // Subtle ridge snow cap along keep roof peak
  const ridgeSnow = new THREE.Mesh(new THREE.BoxGeometry(9.1, 0.24, 0.62), snowMat);
  ridgeSnow.position.set(0, 6.08, 0);
  castle.add(ridgeSnow);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.6, 0.82), stoneMat);
  chimney.position.set(2.5, 6.25, -0.45);
  chimney.castShadow = !isSoftwareGl;
  const chimRim = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.2, 1.02), stoneTrimMat);
  chimRim.position.set(2.5, 7.05, -0.45);
  const chimSnow = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.16, 0.98), snowMat);
  chimSnow.position.set(2.5, 7.2, -0.45);
  castle.add(chimney, chimRim, chimSnow);

  // Upper keep arched mullioned windows
  for (const wx of [-2.25, 2.25]) {
    const win = buildArchedWindow(0.76, 1.05, stoneTrimMat, doorMat, windowGlowMat, snowMat);
    win.position.set(wx, 2.86, 1.62);
    castle.add(win);
  }

  // Central gilded royal snowflake crest mounted above the entrance arch
  const crestShield = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.12, 6), brassMat);
  crestShield.rotation.x = Math.PI / 2;
  crestShield.position.set(0, 3.68, 1.68);
  const crestGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.75,
      roughness: 0.1,
      clearcoat: 1.0,
    })
  );
  crestGem.position.set(0, 3.68, 1.78);
  castle.add(crestShield, crestGem);

  // ── 2. Grand Arched Entrance Gatehouse Portico ──
  const portico = new THREE.Group();
  portico.position.set(0, 0, 1.62);
  castle.add(portico);

  // Side jamb pillars
  for (const side of [-1, 1]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 2.25, 0.68), stoneTrimMat);
    jamb.position.set(side * 1.48, 1.12, 0.2);
    jamb.castShadow = !isSoftwareGl;
    portico.add(jamb);
  }

  // Arched stone voussoir ring framing the entrance
  const archCount = 9;
  for (let i = 0; i < archCount; i++) {
    const a = (i / (archCount - 1)) * Math.PI;
    const voussoir = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.74), stoneTrimMat);
    voussoir.position.set(Math.cos(a) * 1.42, 1.98 + Math.sin(a) * 1.12, 0.22);
    voussoir.rotation.z = a - Math.PI * 0.5;
    portico.add(voussoir);
  }

  // Recessed arched heavy oak double doors
  const doorShape = new THREE.Shape();
  doorShape.moveTo(-1.18, 0);
  doorShape.lineTo(-1.18, 1.85);
  doorShape.absarc(0, 1.85, 1.18, Math.PI, 0, true);
  doorShape.lineTo(1.18, 0);
  doorShape.closePath();
  const doorGeo = new THREE.ExtrudeGeometry(doorShape, { depth: 0.22, bevelEnabled: false });
  // Normalize UVs across the arched oak double doors so vertical planks align symmetrically
  const dUv = doorGeo.attributes.uv;
  for (let i = 0; i < dUv.count; i++) {
    dUv.setXY(i, (dUv.getX(i) + 1.18) / 2.36, dUv.getY(i) / 3.03);
  }
  const doorMesh = new THREE.Mesh(doorGeo, doorMat);
  doorMesh.position.set(0, 0.08, -0.02);
  portico.add(doorMesh);

  // Iron central seam, cross-hinge straps & brass door knockers
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.95, 0.06), ironMat);
  seam.position.set(0, 1.56, 0.22);
  portico.add(seam);
  for (const hy of [0.72, 1.64]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.14, 0.06), ironMat);
    strap.position.set(0, hy, 0.22);
    portico.add(strap);
  }
  for (const side of [-1, 1]) {
    const knocker = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.032, 6, 12), brassMat);
    knocker.position.set(side * 0.34, 1.18, 0.25);
    portico.add(knocker);
  }

  // Raised snow-dusted stone entry threshold steps
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 1.1), stoneTrimMat);
  step1.position.set(0, 0.09, 0.45);
  step1.receiveShadow = true;
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.12, 1.48), snowMat);
  step2.position.set(0, 0.04, 0.65);
  step2.receiveShadow = true;
  portico.add(step1, step2);

  // Flanking wrought-iron glowing sconces
  for (const side of [-1, 1]) {
    const lantern = buildWallLantern(ironMat, windowGlowMat);
    lantern.position.set(side * 1.98, 2.15, 0.05);
    portico.add(lantern);
  }

  // ── 3. Twin Iconic Red-Roofed Side Towers (exact ±5.2, 0, 0.4 positions!) ──
  // Bell-curved lathe roof profile for architectural realism & flared eaves
  const roofProfile: THREE.Vector2[] = [
    new THREE.Vector2(2.14, 0.0),
    new THREE.Vector2(1.88, 0.48),
    new THREE.Vector2(1.42, 1.18),
    new THREE.Vector2(0.88, 1.98),
    new THREE.Vector2(0.36, 2.66),
    new THREE.Vector2(0.06, 3.05),
    new THREE.Vector2(0.0, 3.12),
  ];
  const towerRoofGeo = new THREE.LatheGeometry(roofProfile, 18);

  // Sculpted snow cap draped cleanly outside the flared lower slopes of each tower roof
  const snowRoofProfile: THREE.Vector2[] = [
    new THREE.Vector2(2.19, -0.02),
    new THREE.Vector2(1.94, 0.46),
    new THREE.Vector2(1.62, 0.96),
    new THREE.Vector2(1.5, 0.94),
  ];
  const towerSnowRimGeo = new THREE.LatheGeometry(snowRoofProfile, 18);

  for (const side of [-1, 1]) {
    const tg = new THREE.Group();
    tg.position.set(side * 5.2, 0, 0.4);
    castle.add(tg);

    // Flared stone tower base
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.92, 0.9, 16), stoneTrimMat);
    base.position.y = 0.25;
    base.receiveShadow = true;
    tg.add(base);

    // Coursed masonry cylindrical drum (16 segments for smooth shading)
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.66, 5.55, 16), stoneMat);
    drum.position.y = 3.0;
    drum.castShadow = !isSoftwareGl;
    drum.receiveShadow = true;
    tg.add(drum);

    // Mid-tower belt molding ring
    const tBelt = new THREE.Mesh(new THREE.TorusGeometry(1.61, 0.09, 6, 18), stoneTrimMat);
    tBelt.rotation.x = Math.PI / 2;
    tBelt.position.y = 3.1;
    tg.add(tBelt);

    // Projecting corbel stone collar supporting overhanging eaves
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.5, 0.42, 16), stoneTrimMat);
    collar.position.y = 5.88;
    collar.castShadow = !isSoftwareGl;
    tg.add(collar);

    // Dark timber eaves trim band
    const eavesBand = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.82, 0.16, 18), doorMat);
    eavesBand.position.y = 6.12;
    tg.add(eavesBand);

    // Bell-curved crimson shingle roof
    const roof = new THREE.Mesh(towerRoofGeo, roofMat);
    roof.position.y = 6.12;
    roof.castShadow = !isSoftwareGl;
    roof.receiveShadow = true;
    tg.add(roof);

    // Snow collar resting on overhanging tower roof eaves
    const roofSnow = new THREE.Mesh(towerSnowRimGeo, snowMat);
    roofSnow.position.y = 6.16;
    tg.add(roofSnow);

    // Delicate winter icicles under the camera-facing overhanging eaves
    for (let ic = 0; ic < 6; ic++) {
      const ia = 0.25 + ic * 0.52;
      const icicle = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.34 + (ic % 2) * 0.14, 5), icicleMat);
      icicle.rotation.x = Math.PI;
      icicle.position.set(Math.cos(ia) * 1.98, 5.95, Math.sin(ia) * 1.98);
      tg.add(icicle);
    }

    // Ornate gilded bronze spire finial & small fluttering crimson pennant
    const finialBase = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), brassMat);
    finialBase.position.y = 9.2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.85, 6), brassMat);
    pole.position.y = 9.65;
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 4), roofMat);
    flag.rotation.z = -Math.PI / 2;
    flag.position.set(0.36, 9.9, 0);
    tg.add(finialBase, pole, flag);

    // Two levels of arched illuminated tower windows facing forward & slightly outward
    const winAngles = [0, side * 0.68];
    for (const wa of winAngles) {
      for (const wy of [2.05, 4.15]) {
        const tw = buildArchedWindow(0.56, 0.88, stoneTrimMat, doorMat, windowGlowMat, snowMat);
        tw.position.set(Math.sin(wa) * 1.56, wy, Math.cos(wa) * 1.56);
        tw.rotation.y = wa;
        tg.add(tw);
      }
    }

    // Sculpted powdery snowbank hugging each tower base
    const drift = new THREE.Mesh(new THREE.SphereGeometry(1.55, 10, 7), snowMat);
    drift.scale.set(1.25, 0.32, 0.9);
    drift.position.set(side * 1.05, 0.12, 1.38);
    drift.receiveShadow = true;
    tg.add(drift);
  }

  // Batch static castle meshes by (material, castShadow, receiveShadow) to minimize mobile draw calls
  castle.updateMatrixWorld(true);
  const castleInv = castle.matrixWorld.clone().invert();
  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      meshes: THREE.Mesh[];
    }
  >();
  castle.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return;
    const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: obj.material,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        meshes: [],
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(obj);
  });

  const batchedCastle = new THREE.Group();
  batchedCastle.position.copy(castle.position);
  const relMat = new THREE.Matrix4();
  const usedSharedGeos = new Set<THREE.BufferGeometry>();

  buckets.forEach((bucket) => {
    if (bucket.meshes.length === 1) {
      const m = bucket.meshes[0];
      relMat.multiplyMatrices(castleInv, m.matrixWorld);
      const geo = m.geometry.clone();
      geo.applyMatrix4(relMat);
      usedSharedGeos.add(m.geometry);
      const single = new THREE.Mesh(geo, bucket.material);
      single.castShadow = bucket.castShadow;
      single.receiveShadow = bucket.receiveShadow;
      batchedCastle.add(single);
      return;
    }
    const parts: THREE.BufferGeometry[] = [];
    for (const m of bucket.meshes) {
      relMat.multiplyMatrices(castleInv, m.matrixWorld);
      const geo = m.geometry.clone();
      geo.applyMatrix4(relMat);
      usedSharedGeos.add(m.geometry);
      parts.push(geo);
    }
    const mergedGeo = safeMerge(parts);
    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    batchedCastle.add(mergedMesh);
  });
  usedSharedGeos.forEach((g) => g.dispose());

  return {
    group: batchedCastle,
    dispose: () => {
      masonryTex.dispose();
      roofTex.dispose();
      doorTex.dispose();
      stoneMat.dispose();
      stoneTrimMat.dispose();
      roofMat.dispose();
      doorMat.dispose();
      ironMat.dispose();
      brassMat.dispose();
      windowGlowMat.dispose();
      icicleMat.dispose();
      disposeObject3D(batchedCastle);
    },
  };
}
