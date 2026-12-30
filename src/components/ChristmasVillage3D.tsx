import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { detectSoftwareGl } from '../games/threePbrKit.ts';

export type VillageCameraPreset =
  | 'menu'
  | 'games'
  | 'multiplayer'
  | 'teams'
  | 'leaderboards'
  | 'rewards'
  | 'profile'
  | 'settings';

interface ChristmasVillage3DProps {
  preset: VillageCameraPreset;
  snowEnabled: boolean;
  dimmed?: boolean;
  paused?: boolean;
}

const CAMERA_TARGETS: Record<
  VillageCameraPreset,
  { pos: [number, number, number]; look: [number, number, number] }
> = {
  // Menu pushes the grand tree slightly right so the left-aligned menu reads clearly
  menu: { pos: [-7.8, 5.2, 18.8], look: [1.8, 2.5, 0] },
  games: { pos: [0.5, 8.8, 21.5], look: [0, 1.8, -1] },
  multiplayer: { pos: [8.4, 3.8, 12.6], look: [-0.8, 2.2, -1.8] },
  teams: { pos: [-10.8, 4.4, 13.0], look: [0.5, 2.2, -1.5] },
  leaderboards: { pos: [0.2, 2.6, 13.2], look: [0, 4.6, 0] },
  rewards: { pos: [9.5, 4.8, 14.5], look: [0, 1.6, 0.5] },
  profile: { pos: [-6.0, 3.6, 12.5], look: [0, 2.3, 0] },
  settings: { pos: [4.5, 6.2, 19.5], look: [0, 2.0, 0] },
};

// Reusable pre-allocated math objects to avoid per-frame GC
const _vec3 = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _lookCurrent = new THREE.Vector3(1.8, 2.5, 0);
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  // Flat central village plaza
  if (dist < 13) return 0;
  const ring = Math.max(0, (dist - 13) * 0.09);
  const roll =
    Math.sin(x * 0.11) * Math.cos(z * 0.09) * 0.85 +
    Math.sin(dist * 0.16) * 0.35;
  return Math.max(0, ring * ring * 0.55 + roll * Math.min(1, (dist - 13) / 10));
}

function createSnowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#dce8f6';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = Math.random() * 2.2;
    const b = 215 + Math.floor(Math.random() * 40);
    ctx.fillStyle = `rgb(${b - 8}, ${b}, ${Math.min(255, b + 12)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCobbleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#334157';
  ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 12; row++) {
    const offset = row % 2 === 0 ? 0 : 12;
    for (let col = 0; col < 10; col++) {
      const shade = 68 + Math.floor(Math.random() * 34);
      ctx.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 22})`;
      ctx.beginPath();
      ctx.roundRect(col * 28 + offset - 8, row * 22 + 2, 24, 18, 5);
      ctx.fill();
    }
  }
  // Light snow dusting in seams
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = 'rgba(220,235,250,0.28)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWoodTexture(baseHex: string, plankDark: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = plankDark;
    ctx.fillRect(0, y, 256, 2);
    for (let g = 0; g < 18; g++) {
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      ctx.fillRect(0, y + 4 + Math.random() * 24, 256, 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStarGeometry(outerR = 0.65, innerR = 0.28, depth = 0.18): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createSnowflakeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(230,242,255,0.85)');
  grad.addColorStop(1, 'rgba(200,225,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildGrandTree(disposables: { geo: THREE.BufferGeometry[]; mat: THREE.Material[] }) {
  const group = new THREE.Group();

  // Snow mound base
  const moundGeo = new THREE.CylinderGeometry(2.8, 3.6, 0.35, 24);
  const moundMat = new THREE.MeshStandardMaterial({ color: 0xe6f0fa, roughness: 0.92, metalness: 0 });
  const mound = new THREE.Mesh(moundGeo, moundMat);
  mound.position.y = 0.16;
  mound.receiveShadow = true;
  group.add(mound);

  // Trunk
  const trunkGeo = new THREE.CylinderGeometry(0.42, 0.62, 1.8, 12);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b2e1d, roughness: 0.9, metalness: 0 });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.9;
  trunk.castShadow = true;
  group.add(trunk);

  // Multi-tier foliage boughs with snow rims
  const boughMat = new THREE.MeshStandardMaterial({ color: 0x165e3e, roughness: 0.85, metalness: 0.02 });
  const boughSnowMat = new THREE.MeshStandardMaterial({ color: 0xe8f2fc, roughness: 0.9, metalness: 0 });
  const tiers = [
    { y: 2.3, r: 3.1, h: 2.1 },
    { y: 3.6, r: 2.55, h: 1.9 },
    { y: 4.8, r: 2.0, h: 1.7 },
    { y: 5.9, r: 1.5, h: 1.5 },
    { y: 6.85, r: 1.0, h: 1.3 },
    { y: 7.65, r: 0.56, h: 1.05 },
  ];

  tiers.forEach((t) => {
    const coneGeo = new THREE.ConeGeometry(t.r, t.h, 14);
    const cone = new THREE.Mesh(coneGeo, boughMat);
    cone.position.y = t.y;
    cone.castShadow = true;
    cone.receiveShadow = true;
    group.add(cone);
    disposables.geo.push(coneGeo);

    // Subtle frosted rim ring along lower edge
    const rimGeo = new THREE.TorusGeometry(t.r * 0.78, 0.11, 6, 18);
    const rim = new THREE.Mesh(rimGeo, boughSnowMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = t.y - t.h * 0.34;
    group.add(rim);
    disposables.geo.push(rimGeo);
  });

  // Spiral fairy light bulbs (InstancedMesh)
  const bulbCount = 96;
  const bulbGeo = new THREE.SphereGeometry(0.085, 8, 8);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a0,
    emissive: 0xffc85a,
    emissiveIntensity: 2.6,
    roughness: 0.2,
    metalness: 0.1,
  });
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbCount);
  const lightColors = [0xffcf66, 0xff5a5f, 0x62f0a8, 0x7fd4ff, 0xfff2c2];
  for (let i = 0; i < bulbCount; i++) {
    const p = i / (bulbCount - 1);
    const y = 1.65 + p * 6.0;
    const radius = (1 - p) * 2.85 + 0.18;
    const angle = p * Math.PI * 12;
    _dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    _dummy.scale.setScalar(0.85 + (i % 3) * 0.18);
    _dummy.updateMatrix();
    bulbs.setMatrixAt(i, _dummy.matrix);
    _color.setHex(lightColors[i % lightColors.length]);
    bulbs.setColorAt(i, _color);
  }
  bulbs.instanceMatrix.needsUpdate = true;
  if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
  bulbs.computeBoundingSphere();
  group.add(bulbs);

  // Glossy metallic ornaments (InstancedMesh)
  const ornCount = 46;
  const ornGeo = new THREE.SphereGeometry(0.145, 12, 12);
  const ornMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.18,
    metalness: 0.85,
  });
  const ornaments = new THREE.InstancedMesh(ornGeo, ornMat, ornCount);
  const ornPalette = [0xc8373b, 0xe8b64c, 0x2ca973, 0x45a1e5, 0xf2f6fb];
  for (let i = 0; i < ornCount; i++) {
    const p = (i + 0.5) / ornCount;
    const y = 1.9 + p * 5.2;
    const radius = (1 - p) * 2.62 + 0.25;
    const angle = i * 2.399; // golden angle
    _dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    _dummy.scale.setScalar(0.8 + (i % 4) * 0.12);
    _dummy.updateMatrix();
    ornaments.setMatrixAt(i, _dummy.matrix);
    _color.setHex(ornPalette[i % ornPalette.length]);
    ornaments.setColorAt(i, _color);
  }
  ornaments.instanceMatrix.needsUpdate = true;
  if (ornaments.instanceColor) ornaments.instanceColor.needsUpdate = true;
  ornaments.computeBoundingSphere();
  group.add(ornaments);

  // Golden beveled star topper
  const starGeo = createStarGeometry(0.66, 0.28, 0.16);
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xffd966,
    emissive: 0xf7b93e,
    emissiveIntensity: 1.9,
    roughness: 0.18,
    metalness: 0.92,
  });
  const star = new THREE.Mesh(starGeo, starMat);
  star.position.y = 8.45;
  group.add(star);

  // Wrapped presents around the base
  const giftSpecs = [
    { x: 1.65, z: 1.15, w: 0.85, h: 0.62, d: 0.78, color: 0xc8373b, ribbon: 0xf2ce7e, rot: 0.35 },
    { x: -1.55, z: 1.4, w: 0.75, h: 0.78, d: 0.75, color: 0x1c7c54, ribbon: 0xe63f44, rot: -0.4 },
    { x: 0.35, z: 1.95, w: 0.95, h: 0.52, d: 0.7, color: 0xd9a441, ribbon: 0xc8373b, rot: 0.15 },
    { x: -1.85, z: -0.95, w: 0.88, h: 0.65, d: 0.82, color: 0x2c5c9c, ribbon: 0xf7e19c, rot: 0.6 },
    { x: 1.75, z: -1.05, w: 0.7, h: 0.88, d: 0.7, color: 0xc8373b, ribbon: 0xffffff, rot: -0.2 },
    { x: -0.5, z: -1.85, w: 0.92, h: 0.56, d: 0.72, color: 0x1c7c54, ribbon: 0xd9a441, rot: 0.48 },
    { x: 1.1, z: 1.65, w: 0.52, h: 0.44, d: 0.52, color: 0xf2f5f9, ribbon: 0xc8373b, rot: 0.9 },
  ];
  const ribGeo = new THREE.BoxGeometry(1, 1, 1);
  giftSpecs.forEach((g) => {
    const gift = new THREE.Group();
    const boxGeo = new THREE.BoxGeometry(g.w, g.h, g.d);
    const boxMat = new THREE.MeshStandardMaterial({ color: g.color, roughness: 0.55, metalness: 0.08 });
    const box = new THREE.Mesh(boxGeo, boxMat);
    box.position.y = g.h / 2;
    box.castShadow = true;
    gift.add(box);

    const ribbonMat = new THREE.MeshStandardMaterial({ color: g.ribbon, roughness: 0.25, metalness: 0.65 });
    const r1 = new THREE.Mesh(ribGeo, ribbonMat);
    r1.scale.set(g.w + 0.04, g.h + 0.03, 0.12);
    r1.position.y = g.h / 2;
    const r2 = new THREE.Mesh(ribGeo, ribbonMat);
    r2.scale.set(0.12, g.h + 0.03, g.d + 0.04);
    r2.position.y = g.h / 2;
    gift.add(r1, r2);

    const bowGeo = new THREE.TorusKnotGeometry(0.11, 0.032, 24, 6);
    const bow = new THREE.Mesh(bowGeo, ribbonMat);
    bow.position.y = g.h + 0.08;
    gift.add(bow);

    gift.position.set(g.x, 0.3, g.z);
    gift.rotation.y = g.rot;
    group.add(gift);
    disposables.geo.push(boxGeo, bowGeo);
    disposables.mat.push(boxMat, ribbonMat);
  });

  disposables.geo.push(moundGeo, trunkGeo, bulbGeo, ornGeo, starGeo, ribGeo);
  disposables.mat.push(moundMat, trunkMat, boughMat, boughSnowMat, bulbMat, ornMat, starMat);
  return { group, star };
}

function buildCottage(
  opts: {
    width: number;
    depth: number;
    height: number;
    wallColor: number;
    roofColor: number;
    trimColor: number;
    woodTex: THREE.CanvasTexture;
    snowTex: THREE.CanvasTexture;
  },
  disposables: { geo: THREE.BufferGeometry[]; mat: THREE.Material[] }
) {
  const g = new THREE.Group();

  // Stone foundation plinth
  const plinthGeo = new THREE.BoxGeometry(opts.width + 0.45, 0.55, opts.depth + 0.45);
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x4e596d, roughness: 0.92, metalness: 0.02 });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = 0.275;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  g.add(plinth);

  // Timber walls
  const wallGeo = new THREE.BoxGeometry(opts.width, opts.height, opts.depth);
  const wallMat = new THREE.MeshStandardMaterial({
    color: opts.wallColor,
    map: opts.woodTex,
    roughness: 0.86,
    metalness: 0.02,
  });
  const walls = new THREE.Mesh(wallGeo, wallMat);
  walls.position.y = 0.55 + opts.height / 2;
  walls.castShadow = true;
  walls.receiveShadow = true;
  g.add(walls);

  // Pitched roof (triangular prism)
  const roofH = opts.height * 0.72;
  const roofShape = new THREE.Shape();
  const rw = opts.width / 2 + 0.55;
  roofShape.moveTo(-rw, 0);
  roofShape.lineTo(0, roofH);
  roofShape.lineTo(rw, 0);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: opts.depth + 0.9,
    bevelEnabled: false,
  });
  roofGeo.translate(0, 0, -(opts.depth + 0.9) / 2);
  const roofMat = new THREE.MeshStandardMaterial({ color: opts.roofColor, roughness: 0.82, metalness: 0.05 });
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 0.55 + opts.height - 0.1;
  roof.castShadow = true;
  g.add(roof);

  // Thick snow blanket on roof
  const snowCapShape = new THREE.Shape();
  snowCapShape.moveTo(-rw - 0.12, -0.05);
  snowCapShape.lineTo(0, roofH + 0.22);
  snowCapShape.lineTo(rw + 0.12, -0.05);
  snowCapShape.lineTo(rw - 0.18, -0.22);
  snowCapShape.lineTo(0, roofH - 0.06);
  snowCapShape.lineTo(-rw + 0.18, -0.22);
  snowCapShape.closePath();
  const snowCapGeo = new THREE.ExtrudeGeometry(snowCapShape, {
    depth: opts.depth + 1.05,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  snowCapGeo.translate(0, 0, -(opts.depth + 1.05) / 2);
  const snowCapMat = new THREE.MeshStandardMaterial({
    color: 0xeef5fc,
    map: opts.snowTex,
    roughness: 0.9,
    metalness: 0,
  });
  const snowCap = new THREE.Mesh(snowCapGeo, snowCapMat);
  snowCap.position.y = 0.55 + opts.height + 0.06;
  snowCap.receiveShadow = true;
  g.add(snowCap);

  // Chimney
  const chimGeo = new THREE.BoxGeometry(0.75, 1.8, 0.75);
  const chimMat = new THREE.MeshStandardMaterial({ color: 0x7c3e3a, roughness: 0.92, metalness: 0 });
  const chim = new THREE.Mesh(chimGeo, chimMat);
  chim.position.set(opts.width * 0.26, 0.55 + opts.height + roofH * 0.55, -opts.depth * 0.18);
  chim.castShadow = true;
  g.add(chim);

  // Glowing warm front door
  const doorGeo = new THREE.BoxGeometry(1.05, 1.75, 0.14);
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x5c2b1e, roughness: 0.7, metalness: 0.08 });
  const door = new THREE.Mesh(doorGeo, doorMat);
  door.position.set(0, 0.55 + 0.875, opts.depth / 2 + 0.05);
  g.add(door);

  // Wreath on door
  const wreathGeo = new THREE.TorusGeometry(0.28, 0.075, 6, 14);
  const wreathMat = new THREE.MeshStandardMaterial({ color: 0x1c7c54, roughness: 0.85, metalness: 0 });
  const wreath = new THREE.Mesh(wreathGeo, wreathMat);
  wreath.position.set(0, 1.65, opts.depth / 2 + 0.15);
  g.add(wreath);

  // Warm glowing amber windows on front & sides
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xffe19c,
    emissive: 0xffb347,
    emissiveIntensity: 1.9,
    roughness: 0.15,
    metalness: 0.2,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: opts.trimColor, roughness: 0.65, metalness: 0.05 });
  const winGeo = new THREE.BoxGeometry(0.95, 0.95, 0.12);
  const frameGeo = new THREE.BoxGeometry(1.12, 1.12, 0.08);

  const frontOffsets = [-opts.width * 0.29, opts.width * 0.29];
  frontOffsets.forEach((wx) => {
    const f = new THREE.Mesh(frameGeo, frameMat);
    f.position.set(wx, 0.55 + opts.height * 0.52, opts.depth / 2 + 0.03);
    const w = new THREE.Mesh(winGeo, winMat);
    w.position.set(wx, 0.55 + opts.height * 0.52, opts.depth / 2 + 0.06);
    g.add(f, w);
  });

  // Side windows
  [-1, 1].forEach((side) => {
    const sw = new THREE.Mesh(winGeo, winMat);
    sw.rotation.y = Math.PI / 2;
    sw.position.set(side * (opts.width / 2 + 0.04), 0.55 + opts.height * 0.52, 0);
    g.add(sw);
  });

  // Eave fairy lights
  const eaveGeo = new THREE.SphereGeometry(0.08, 6, 6);
  const eaveMat = new THREE.MeshStandardMaterial({
    color: 0xffefc2,
    emissive: 0xffbe55,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  for (let i = -3; i <= 3; i++) {
    const lx = (i / 3) * (opts.width * 0.48);
    const bulb = new THREE.Mesh(eaveGeo, eaveMat);
    bulb.position.set(lx, 0.55 + opts.height - 0.14, opts.depth / 2 + 0.44);
    g.add(bulb);
  }

  // Porch posts
  const postGeo = new THREE.CylinderGeometry(0.09, 0.09, 1.85, 8);
  const postMat = new THREE.MeshStandardMaterial({ color: 0xc8373b, roughness: 0.5, metalness: 0.05 });
  [-0.95, 0.95].forEach((px) => {
    const p = new THREE.Mesh(postGeo, postMat);
    p.position.set(px, 0.55 + 0.925, opts.depth / 2 + 0.38);
    g.add(p);
  });

  disposables.geo.push(plinthGeo, wallGeo, roofGeo, snowCapGeo, chimGeo, doorGeo, wreathGeo, winGeo, frameGeo, eaveGeo, postGeo);
  disposables.mat.push(plinthMat, wallMat, roofMat, snowCapMat, chimMat, doorMat, wreathMat, winMat, frameMat, eaveMat, postMat);

  return { group: g, chimneyTop: new THREE.Vector3(opts.width * 0.26, 0.55 + opts.height + roofH * 0.55 + 1.0, -opts.depth * 0.18) };
}

function buildLamppost(disposables: { geo: THREE.BufferGeometry[]; mat: THREE.Material[] }) {
  const g = new THREE.Group();
  const baseGeo = new THREE.CylinderGeometry(0.18, 0.26, 0.45, 8);
  const poleGeo = new THREE.CylinderGeometry(0.065, 0.095, 3.1, 8);
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1d2633, roughness: 0.4, metalness: 0.8 });
  const base = new THREE.Mesh(baseGeo, ironMat);
  base.position.y = 0.225;
  const pole = new THREE.Mesh(poleGeo, ironMat);
  pole.position.y = 1.9;
  pole.castShadow = true;

  const headGeo = new THREE.OctahedronGeometry(0.26, 0);
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff0c4,
    emissive: 0xffba4d,
    emissiveIntensity: 2.8,
    roughness: 0.15,
    metalness: 0.1,
  });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.y = 3.6;

  const capGeo = new THREE.ConeGeometry(0.32, 0.22, 6);
  const cap = new THREE.Mesh(capGeo, ironMat);
  cap.position.y = 3.88;

  g.add(base, pole, head, cap);
  disposables.geo.push(baseGeo, poleGeo, headGeo, capGeo);
  disposables.mat.push(ironMat, headMat);
  return g;
}

function buildVillager(coatColor: number, hatColor: number, scarfColor: number, disposables: { geo: THREE.BufferGeometry[]; mat: THREE.Material[] }) {
  const g = new THREE.Group();
  const bodyGeo = new THREE.ConeGeometry(0.28, 0.68, 10);
  const bodyMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.78, metalness: 0.05 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.46;
  body.castShadow = true;

  const headGeo = new THREE.SphereGeometry(0.19, 10, 10);
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0c29e, roughness: 0.72, metalness: 0 });
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 0.9;

  const scarfGeo = new THREE.TorusGeometry(0.17, 0.05, 6, 12);
  const scarfMat = new THREE.MeshStandardMaterial({ color: scarfColor, roughness: 0.85, metalness: 0 });
  const scarf = new THREE.Mesh(scarfGeo, scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 0.74;

  const hatGeo = new THREE.ConeGeometry(0.21, 0.34, 10);
  const hatMat = new THREE.MeshStandardMaterial({ color: hatColor, roughness: 0.8, metalness: 0 });
  const hat = new THREE.Mesh(hatGeo, hatMat);
  hat.position.y = 1.15;

  const pomGeo = new THREE.SphereGeometry(0.065, 8, 8);
  const pomMat = new THREE.MeshStandardMaterial({ color: 0xf5f8fc, roughness: 0.95 });
  const pom = new THREE.Mesh(pomGeo, pomMat);
  pom.position.y = 1.33;

  g.add(body, head, scarf, hat, pom);
  disposables.geo.push(bodyGeo, headGeo, scarfGeo, hatGeo, pomGeo);
  disposables.mat.push(bodyMat, skinMat, scarfMat, hatMat, pomMat);
  return g;
}

export function ChristmasVillage3D({
  preset,
  snowEnabled,
  dimmed = false,
  paused = false,
}: ChristmasVillage3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const presetRef = useRef<VillageCameraPreset>(preset);
  const snowRef = useRef<boolean>(snowEnabled);
  const pausedRef = useRef<boolean>(paused);
  const resumeLoopRef = useRef<(() => void) | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    presetRef.current = preset;
  }, [preset]);

  useEffect(() => {
    snowRef.current = snowEnabled;
  }, [snowEnabled]);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused) {
      resumeLoopRef.current?.();
    }
  }, [paused]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointerRef.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerRef.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const disposables: { geo: THREE.BufferGeometry[]; mat: THREE.Material[]; tex: THREE.Texture[] } = {
      geo: [],
      mat: [],
      tex: [],
    };

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c1730);
    scene.fog = new THREE.FogExp2(0x101f3d, 0.0175);

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.2,
      180
    );
    const initial = CAMERA_TARGETS[presetRef.current];
    camera.position.set(...initial.pos);
    _lookCurrent.set(...initial.look);
    camera.lookAt(_lookCurrent);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Procedural textures
    const snowTex = createSnowTexture();
    const cobbleTex = createCobbleTexture();
    const woodWarmTex = createWoodTexture('#784c32', '#4c2d1d');
    const woodCrimsonTex = createWoodTexture('#7d3034', '#4d191d');
    const woodPineTex = createWoodTexture('#2e5c4a', '#1b3b2f');
    const flakeTex = createSnowflakeTexture();
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    [snowTex, cobbleTex, woodWarmTex, woodCrimsonTex, woodPineTex].forEach((t) => {
      t.anisotropy = maxAniso;
    });
    disposables.tex.push(snowTex, cobbleTex, woodWarmTex, woodCrimsonTex, woodPineTex, flakeTex, envTex);

    // Warm/cool twilight holiday lighting rig (<= 3 shadow casters)
    const hemi = new THREE.HemisphereLight(0x88b3f5, 0x2a3b59, 0.95);
    scene.add(hemi);

    const moonKey = new THREE.DirectionalLight(0xcbe0ff, 1.35);
    moonKey.position.set(-18, 28, 16);
    moonKey.castShadow = !isSoftwareGl;
    moonKey.shadow.mapSize.set(1024, 1024);
    moonKey.shadow.camera.near = 4;
    moonKey.shadow.camera.far = 75;
    moonKey.shadow.camera.left = -22;
    moonKey.shadow.camera.right = 22;
    moonKey.shadow.camera.top = 22;
    moonKey.shadow.camera.bottom = -22;
    moonKey.shadow.bias = -0.0005;
    moonKey.shadow.normalBias = 0.03;
    scene.add(moonKey);

    const treeGlow = new THREE.PointLight(0xffb84d, 38, 28, 1.6);
    treeGlow.position.set(0, 4.2, 0.8);
    scene.add(treeGlow);

    const warmRim = new THREE.DirectionalLight(0xffc980, 0.55);
    warmRim.position.set(20, 12, -16);
    scene.add(warmRim);

    // Rolling snow terrain extending seamlessly to horizon
    const terrainGeo = new THREE.PlaneGeometry(140, 140, 64, 64);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const x = tPos.getX(i);
      const z = tPos.getZ(i);
      tPos.setY(i, groundHeightAt(x, z));
    }
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xd9e6f6,
      map: snowTex,
      roughness: 0.94,
      metalness: 0.0,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    scene.add(terrain);
    disposables.geo.push(terrainGeo);
    disposables.mat.push(terrainMat);

    // Cobblestone circular village plaza (offset +0.03 to prevent Z-fighting)
    const plazaGeo = new THREE.CylinderGeometry(9.6, 10.1, 0.14, 48);
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0x8ea0b8,
      map: cobbleTex,
      roughness: 0.85,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plaza = new THREE.Mesh(plazaGeo, plazaMat);
    plaza.position.y = 0.04;
    plaza.receiveShadow = true;
    scene.add(plaza);
    disposables.geo.push(plazaGeo);
    disposables.mat.push(plazaMat);

    // Frozen skating pond off to the right-front
    const pondGeo = new THREE.CircleGeometry(4.2, 36);
    pondGeo.rotateX(-Math.PI / 2);
    const pondMat = new THREE.MeshPhysicalMaterial({
      color: 0x6ea9da,
      roughness: 0.08,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 0.9,
    });
    const pond = new THREE.Mesh(pondGeo, pondMat);
    pond.position.set(6.2, 0.08, 6.2);
    scene.add(pond);
    disposables.geo.push(pondGeo);
    disposables.mat.push(pondMat);

    // Grand Central Christmas Tree
    const { group: grandTree, star } = buildGrandTree(disposables);
    scene.add(grandTree);

    // Cozy Snow-Covered Village Buildings encircling the plaza
    const chimneyPoints: THREE.Vector3[] = [];
    const cottageConfigs = [
      { x: -8.6, z: -5.4, rot: 0.58, w: 4.8, d: 3.9, h: 3.1, wall: 0xffffff, roof: 0x7d292d, trim: 0xd9a441, tex: woodWarmTex },
      { x: -1.4, z: -10.8, rot: 0.08, w: 6.2, d: 4.4, h: 3.6, wall: 0xffffff, roof: 0x1c4a38, trim: 0xe6b64c, tex: woodCrimsonTex },
      { x: 7.4, z: -7.0, rot: -0.52, w: 5.0, d: 3.8, h: 3.0, wall: 0xffffff, roof: 0x7c2d31, trim: 0xf4e3b8, tex: woodPineTex },
      { x: 11.4, z: 0.8, rot: -1.35, w: 4.4, d: 3.4, h: 2.8, wall: 0xffffff, roof: 0x223b5e, trim: 0xd9a441, tex: woodWarmTex },
      { x: -11.4, z: 2.6, rot: 1.38, w: 4.4, d: 3.5, h: 2.85, wall: 0xffffff, roof: 0x1d4f3b, trim: 0xf4e3b8, tex: woodCrimsonTex },
    ];

    cottageConfigs.forEach((cfg) => {
      const { group, chimneyTop } = buildCottage(
        {
          width: cfg.w,
          depth: cfg.d,
          height: cfg.h,
          wallColor: cfg.wall,
          roofColor: cfg.roof,
          trimColor: cfg.trim,
          woodTex: cfg.tex,
          snowTex,
        },
        disposables
      );
      const gy = groundHeightAt(cfg.x, cfg.z);
      group.position.set(cfg.x, gy - 0.1, cfg.z);
      group.rotation.y = cfg.rot;
      scene.add(group);

      const worldChim = chimneyTop.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), cfg.rot);
      worldChim.add(group.position);
      chimneyPoints.push(worldChim);
    });

    // Warm lampposts around the square + catenary fairy-light strings
    const lampPositions: [number, number][] = [
      [-6.8, 3.6],
      [6.8, 3.0],
      [-5.6, -4.4],
      [5.4, -4.6],
      [0.4, 8.2],
      [-7.6, 0.2],
    ];
    const lampTops: THREE.Vector3[] = [];
    lampPositions.forEach(([lx, lz]) => {
      const lamp = buildLamppost(disposables);
      lamp.position.set(lx, 0, lz);
      scene.add(lamp);
      lampTops.push(new THREE.Vector3(lx, 3.55, lz));
    });

    // Overhead glowing festoon bulbs linking adjacent lampposts
    const stringBulbGeo = new THREE.SphereGeometry(0.075, 6, 6);
    const stringBulbMat = new THREE.MeshStandardMaterial({
      color: 0xffefb8,
      emissive: 0xffbf52,
      emissiveIntensity: 2.5,
      roughness: 0.2,
    });
    const cordMat = new THREE.MeshBasicMaterial({ color: 0x1a2433 });
    disposables.geo.push(stringBulbGeo);
    disposables.mat.push(stringBulbMat, cordMat);

    const pairs = [
      [0, 5],
      [5, 2],
      [2, 3],
      [3, 1],
      [1, 4],
      [4, 0],
    ];
    pairs.forEach(([a, b]) => {
      const p0 = lampTops[a];
      const p2 = lampTops[b];
      const mid = new THREE.Vector3().addVectors(p0, p2).multiplyScalar(0.5);
      mid.y -= 0.72;
      const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
      const tubeGeo = new THREE.TubeGeometry(curve, 14, 0.02, 4, false);
      const tube = new THREE.Mesh(tubeGeo, cordMat);
      scene.add(tube);
      disposables.geo.push(tubeGeo);
      for (let i = 1; i < 8; i++) {
        const pt = curve.getPoint(i / 8);
        const bulb = new THREE.Mesh(stringBulbGeo, stringBulbMat);
        bulb.position.copy(pt);
        bulb.position.y -= 0.07;
        scene.add(bulb);
      }
    });

    // Stylized festive villagers enjoying the plaza & skating pond
    const villagers: { mesh: THREE.Group; baseAngle: number; radius: number; speed: number; center: [number, number]; bobOffset: number }[] = [];
    const skaterSpecs = [
      { coat: 0xc8373b, hat: 0x1c7c54, scarf: 0xf2ce7e, r: 2.1, a: 0.2, sp: 0.42 },
      { coat: 0x2c6db3, hat: 0xc8373b, scarf: 0xffffff, r: 2.9, a: 2.4, sp: -0.34 },
      { coat: 0xd9a441, hat: 0xc8373b, scarf: 0x1c7c54, r: 1.5, a: 4.1, sp: 0.5 },
    ];
    skaterSpecs.forEach((s, idx) => {
      const v = buildVillager(s.coat, s.hat, s.scarf, disposables);
      scene.add(v);
      villagers.push({ mesh: v, baseAngle: s.a, radius: s.r, speed: s.sp, center: [6.2, 6.2], bobOffset: idx * 1.3 });
    });

    const walkerSpecs = [
      { coat: 0x1c7c54, hat: 0xd9a441, scarf: 0xc8373b, r: 4.6, a: 0.8, sp: 0.16 },
      { coat: 0x9b2d3c, hat: 0xf4f7fb, scarf: 0x1c7c54, r: 5.2, a: 3.5, sp: -0.14 },
    ];
    walkerSpecs.forEach((s, idx) => {
      const v = buildVillager(s.coat, s.hat, s.scarf, disposables);
      scene.add(v);
      villagers.push({ mesh: v, baseAngle: s.a, radius: s.r, speed: s.sp, center: [0, 0], bobOffset: idx * 2.1 });
    });

    // Surrounding snow-dusted pine forest (InstancedMesh)
    const pineCount = 72;
    const pineTrunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.3, 6);
    const pineCone1Geo = new THREE.ConeGeometry(1.55, 2.4, 7);
    const pineCone2Geo = new THREE.ConeGeometry(1.12, 2.1, 7);
    const pineSnowGeo = new THREE.ConeGeometry(0.68, 1.0, 7);
    pineCone1Geo.translate(0, 1.9, 0);
    pineCone2Geo.translate(0, 3.2, 0);
    pineSnowGeo.translate(0, 4.15, 0);

    const pineTrunkMat = new THREE.MeshStandardMaterial({ color: 0x452d1d, roughness: 0.92 });
    const pineFoliageMat = new THREE.MeshStandardMaterial({ color: 0x154d38, roughness: 0.86 });
    const pineSnowMat = new THREE.MeshStandardMaterial({ color: 0xdce8f8, roughness: 0.9 });

    const trunksMesh = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, pineCount);
    const cone1Mesh = new THREE.InstancedMesh(pineCone1Geo, pineFoliageMat, pineCount);
    const cone2Mesh = new THREE.InstancedMesh(pineCone2Geo, pineFoliageMat, pineCount);
    const snowCapMesh = new THREE.InstancedMesh(pineSnowGeo, pineSnowMat, pineCount);

    for (let i = 0; i < pineCount; i++) {
      const ring = i < 34 ? 17 + (i % 4) * 2.5 : 27 + (i % 5) * 3.4;
      const angle = (i / (i < 34 ? 34 : pineCount - 34)) * Math.PI * 2 + (i * 0.37);
      const px = Math.cos(angle) * ring;
      const pz = Math.sin(angle) * ring;
      const py = groundHeightAt(px, pz) - 0.15;
      const scale = 0.82 + ((i * 19) % 10) * 0.065;

      _dummy.position.set(px, py, pz);
      _dummy.rotation.y = (i * 1.1) % (Math.PI * 2);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      trunksMesh.setMatrixAt(i, _dummy.matrix);
      cone1Mesh.setMatrixAt(i, _dummy.matrix);
      cone2Mesh.setMatrixAt(i, _dummy.matrix);
      snowCapMesh.setMatrixAt(i, _dummy.matrix);

      const shade = 0.85 + ((i * 7) % 5) * 0.07;
      _color.setRGB(0.08 * shade, 0.32 * shade, 0.23 * shade);
      cone1Mesh.setColorAt(i, _color);
      cone2Mesh.setColorAt(i, _color);
    }
    [trunksMesh, cone1Mesh, cone2Mesh, snowCapMesh].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
      scene.add(m);
    });
    disposables.geo.push(pineTrunkGeo, pineCone1Geo, pineCone2Geo, pineSnowGeo);
    disposables.mat.push(pineTrunkMat, pineFoliageMat, pineSnowMat);

    // Distant twilight mountain silhouette ring
    const mtnGeo = new THREE.ConeGeometry(16, 20, 6);
    const mtnMat = new THREE.MeshStandardMaterial({ color: 0x162747, roughness: 0.96, metalness: 0 });
    const mtnCount = 16;
    const mountains = new THREE.InstancedMesh(mtnGeo, mtnMat, mtnCount);
    for (let i = 0; i < mtnCount; i++) {
      const a = (i / mtnCount) * Math.PI * 2;
      const dist = 62 + (i % 3) * 8;
      _dummy.position.set(Math.cos(a) * dist, 7, Math.sin(a) * dist);
      _dummy.scale.set(1.2 + (i % 3) * 0.35, 0.85 + (i % 4) * 0.25, 1.0);
      _dummy.rotation.y = i * 0.9;
      _dummy.updateMatrix();
      mountains.setMatrixAt(i, _dummy.matrix);
    }
    mountains.instanceMatrix.needsUpdate = true;
    mountains.computeBoundingSphere();
    scene.add(mountains);
    disposables.geo.push(mtnGeo);
    disposables.mat.push(mtnMat);

    // Twinkling night sky stars
    const starCount = 260;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 75 + Math.random() * 15;
      starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPositions[i * 3 + 1] = Math.cos(phi) * r + 8;
      starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starsGeo = new THREE.BufferGeometry();
    starsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starsMat = new THREE.PointsMaterial({ color: 0xf4f7ff, size: 0.55, sizeAttenuation: true });
    scene.add(new THREE.Points(starsGeo, starsMat));
    disposables.geo.push(starsGeo);
    disposables.mat.push(starsMat);

    // Glowing winter moon
    const moonGeo = new THREE.SphereGeometry(3.2, 24, 24);
    const moonMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });
    const moon = new THREE.Mesh(moonGeo, moonMat);
    moon.position.set(-28, 30, -52);
    scene.add(moon);
    disposables.geo.push(moonGeo);
    disposables.mat.push(moonMat);

    // Chimney smoke puffs
    const smokePuffs: { mesh: THREE.Mesh; origin: THREE.Vector3; phase: number }[] = [];
    const puffGeo = new THREE.SphereGeometry(0.32, 8, 8);
    const puffMat = new THREE.MeshBasicMaterial({ color: 0xcbd8eb, transparent: true, opacity: 0.24, depthWrite: false });
    chimneyPoints.forEach((pt, idx) => {
      for (let j = 0; j < 3; j++) {
        const mesh = new THREE.Mesh(puffGeo, puffMat);
        mesh.position.copy(pt);
        scene.add(mesh);
        smokePuffs.push({ mesh, origin: pt, phase: (j / 3) + idx * 0.21 });
      }
    });
    disposables.geo.push(puffGeo);
    disposables.mat.push(puffMat);

    // 3D Falling Snow particles
    const snowCount = 720;
    const snowCoords = new Float32Array(snowCount * 3);
    const snowSpeeds = new Float32Array(snowCount);
    for (let i = 0; i < snowCount; i++) {
      snowCoords[i * 3] = (Math.random() - 0.5) * 56;
      snowCoords[i * 3 + 1] = Math.random() * 28;
      snowCoords[i * 3 + 2] = (Math.random() - 0.5) * 56;
      snowSpeeds[i] = 1.4 + Math.random() * 1.9;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowCoords, 3));
    const snowMat = new THREE.PointsMaterial({
      map: flakeTex,
      color: 0xffffff,
      size: 0.36,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const snowPoints = new THREE.Points(snowGeo, snowMat);
    scene.add(snowPoints);
    disposables.geo.push(snowGeo);
    disposables.mat.push(snowMat);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let disposed = false;
    let frameId = 0;
    let lastTs = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let loopRunning = true;

    function tick(now: number) {
      if (disposed) return;
      if (pausedRef.current) {
        loopRunning = false;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      elapsed += dt;

      // Rotate golden star topper & subtly breathe warm tree glow
      star.rotation.y += dt * 0.55;
      treeGlow.intensity = 36 + Math.sin(elapsed * 2.1) * 4;

      // Animate skaters & walkers
      for (let i = 0; i < villagers.length; i++) {
        const v = villagers[i];
        const a = v.baseAngle + elapsed * v.speed;
        const vx = v.center[0] + Math.cos(a) * v.radius;
        const vz = v.center[1] + Math.sin(a) * v.radius;
        v.mesh.position.set(vx, 0.08 + Math.abs(Math.sin(elapsed * 3.8 + v.bobOffset)) * 0.06, vz);
        v.mesh.rotation.y = -a + (v.speed >= 0 ? Math.PI : 0);
      }

      // Chimney smoke puffs drifting upward
      for (let i = 0; i < smokePuffs.length; i++) {
        const sp = smokePuffs[i];
        const life = (elapsed * 0.28 + sp.phase) % 1;
        sp.mesh.position.set(
          sp.origin.x + Math.sin(elapsed + sp.phase * 5) * 0.35 + life * 0.9,
          sp.origin.y + life * 2.6,
          sp.origin.z + life * 0.25
        );
        sp.mesh.scale.setScalar(0.6 + life * 1.45);
      }

      // Falling snow particle drift
      snowPoints.visible = snowRef.current;
      if (snowRef.current) {
        const posAttr = snowGeo.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        for (let i = 0; i < snowCount; i++) {
          const i3 = i * 3;
          arr[i3 + 1] -= snowSpeeds[i] * dt;
          arr[i3] += Math.sin(elapsed * 0.7 + i) * 0.35 * dt;
          if (arr[i3 + 1] < 0) {
            arr[i3 + 1] = 26 + Math.random() * 4;
            arr[i3] = (Math.random() - 0.5) * 56;
            arr[i3 + 2] = (Math.random() - 0.5) * 56;
          }
        }
        posAttr.needsUpdate = true;
      }

      // Smooth damped camera choreography + gentle pointer parallax
      const cfg = CAMERA_TARGETS[presetRef.current];
      const swayX = Math.sin(elapsed * 0.22) * 0.65 + pointerRef.current.x * 1.05;
      const swayY = Math.cos(elapsed * 0.18) * 0.18 - pointerRef.current.y * 0.45;
      _targetPos.set(cfg.pos[0] + swayX, cfg.pos[1] + swayY, cfg.pos[2]);
      _targetLook.set(cfg.look[0] + pointerRef.current.x * 0.25, cfg.look[1], cfg.look[2]);

      const dampLambda = isSoftwareGl ? 8 : 3.2;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, dampLambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, dampLambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, dampLambda, dt);

      _lookCurrent.x = THREE.MathUtils.damp(_lookCurrent.x, _targetLook.x, dampLambda, dt);
      _lookCurrent.y = THREE.MathUtils.damp(_lookCurrent.y, _targetLook.y, dampLambda, dt);
      _lookCurrent.z = THREE.MathUtils.damp(_lookCurrent.z, _targetLook.z, dampLambda, dt);
      camera.lookAt(_vec3.copy(_lookCurrent));

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(() => tick(performance.now()));
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    resumeLoopRef.current = () => {
      if (disposed || loopRunning || pausedRef.current) return;
      loopRunning = true;
      lastTs = performance.now();
      frameId = requestAnimationFrame(tick);
    };

    if (!pausedRef.current) {
      frameId = requestAnimationFrame(tick);
    } else {
      loopRunning = false;
    }

    return () => {
      disposed = true;
      resumeLoopRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      disposables.geo.forEach((g) => g.dispose());
      disposables.mat.forEach((m) => m.dispose());
      disposables.tex.forEach((t) => t.dispose());
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-0 overflow-hidden bg-[#0C1730]"
      style={paused ? { visibility: 'hidden' } : undefined}
      aria-hidden="true"
    >
      <div ref={mountRef} className="w-full h-full" />
      {/* Subtle atmospheric vignette for readable game UI (no blur over WebGL) */}
      <div
        className="pointer-events-none fixed inset-0 transition-opacity duration-500"
        style={{
          background: dimmed
            ? 'radial-gradient(ellipse at 50% 40%, rgba(10,18,36,0.52), rgba(7,12,24,0.86) 80%)'
            : 'linear-gradient(95deg, rgba(8,15,30,0.72) 0%, rgba(8,15,30,0.30) 42%, rgba(8,15,30,0.08) 72%, rgba(8,15,30,0.35) 100%)',
        }}
      />
    </div>
  );
}
