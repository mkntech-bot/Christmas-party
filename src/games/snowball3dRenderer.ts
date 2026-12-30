import * as THREE from 'three';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  SNOW_DRIFTS,
  SNOW_OBSTACLES,
  type SnowballCloneState,
  type SnowballPlayerState,
} from '../../shared/snowball.ts';
import {
  getSnowballCharacter,
  type SnowballCharacterDef,
} from '../../shared/snowballCharacters.ts';
import {
  createContactShadowTexture,
  createGoldGiftPbrTextures,
  createIceTilePbrTextures,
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

interface ActorRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftWing: THREE.Group | null;
  rightWing: THREE.Group | null;
  cape: THREE.Mesh | null;
  heldBall: THREE.Mesh;
  shieldDome: THREE.Mesh;
  frozenCube: THREE.Mesh;
  curseRing: THREE.Mesh;
  auraRing: THREE.Mesh;
  shadow: THREE.Mesh;
  armorMat: THREE.MeshPhysicalMaterial;
  baseEmissive: number;
  key: string;
}

function worldTo3D(wx: number, wy: number, wz = 0): [number, number, number] {
  return [(wx - ARENA_WIDTH * 0.5) * SCALE, wz * SCALE, (wy - ARENA_HEIGHT * 0.5) * SCALE];
}

function buildCompositeHeroRig(
  hero: SnowballCharacterDef,
  shadowTex: THREE.CanvasTexture,
  metalTex: THREE.CanvasTexture,
  metalRough: THREE.CanvasTexture,
  isSoftwareGl: boolean,
  isClone = false
): ActorRig {
  const v = hero.visual;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Materials with strong roughness & metalness contrast (>= 0.25 separation)
  const armorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(v.primaryColor),
    roughness: 0.28,
    metalness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
    transparent: isClone,
    opacity: isClone ? 0.58 : 1.0,
  });
  const secondaryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(v.secondaryColor),
    roughness: 0.62,
    metalness: 0.08,
    clearcoat: 0.35,
    clearcoatRoughness: 0.25,
    transparent: isClone,
    opacity: isClone ? 0.55 : 1.0,
  });
  const metalTrimMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(v.accentColor),
    map: metalTex,
    roughnessMap: metalRough,
    roughness: 0.42,
    metalness: 0.88,
    clearcoat: 0.8,
    clearcoatRoughness: 0.1,
    transparent: isClone,
    opacity: isClone ? 0.6 : 1.0,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(v.skinTone),
    roughness: 0.84,
    metalness: 0.02,
    transparent: isClone,
    opacity: isClone ? 0.58 : 1.0,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(v.hairColor),
    roughness: 0.68,
    metalness: 0.08,
    transparent: isClone,
    opacity: isClone ? 0.55 : 1.0,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(v.accentColor),
    emissive: new THREE.Color(v.auraColor || v.accentColor),
    emissiveIntensity: isClone ? 0.45 : 1.15,
    roughness: 0.15,
    metalness: 0.4,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b172a,
    roughness: 0.1,
    metalness: 0.5,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  // Ground contact shadow plane
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.9),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: isClone ? 0.28 : 0.62,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  // Legs + faceted armored boots
  const makeLeg = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(side * 0.26, 0.72, 0);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.46, 8), secondaryMat);
    shin.position.y = -0.25;
    shin.castShadow = !isSoftwareGl && !isClone;
    g.add(shin);

    const knee = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), metalTrimMat);
    knee.scale.set(0.9, 0.9, 0.65);
    knee.position.set(0, -0.1, 0.13);
    g.add(knee);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.44), armorMat);
    boot.position.set(0, -0.58, 0.08);
    boot.castShadow = !isSoftwareGl && !isClone;
    g.add(boot);
    return g;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  // Sculpted armored torso cuirass (tapered chamfered silhouette)
  const isFemale = v.presentation === 'female';
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(isFemale ? 0.44 : 0.5, isFemale ? 0.34 : 0.42, 0.88, 8),
    armorMat
  );
  torso.position.y = 1.16;
  torso.scale.set(1.05, 1.0, 0.76);
  torso.castShadow = !isSoftwareGl && !isClone;
  torso.receiveShadow = true;
  body.add(torso);

  // Waist belt + metallic buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.39, 0.14, 8), metalTrimMat);
  belt.position.y = 0.79;
  belt.scale.set(1.05, 1, 0.82);
  body.add(belt);

  // Beveled chest breastplate & glowing hexagonal power core
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.18), secondaryMat);
  chestPlate.position.set(0, 1.26, 0.28);
  body.add(chestPlate);

  const hexCore = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.09, 6), coreMat);
  hexCore.rotation.x = Math.PI / 2;
  hexCore.position.set(0, 1.26, 0.39);
  body.add(hexCore);

  // Articulated shoulder pauldrons + arms + gauntlets
  const makeArm = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(side * (isFemale ? 0.54 : 0.6), 1.48, 0);

    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62),
      metalTrimMat
    );
    pauldron.position.y = 0.02;
    pauldron.rotation.z = side * -0.22;
    pauldron.castShadow = !isSoftwareGl && !isClone;
    g.add(pauldron);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.44, 7), armorMat);
    upper.position.y = -0.24;
    upper.castShadow = !isSoftwareGl && !isClone;
    g.add(upper);

    const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.24, 6), metalTrimMat);
    gauntlet.position.y = -0.5;
    g.add(gauntlet);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), skinMat);
    hand.position.y = -0.64;
    g.add(hand);
    return g;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  body.add(leftArm, rightArm);

  // Held faceted cryo-snowball
  const heldBall = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.22, 1),
    new THREE.MeshPhysicalMaterial({
      color: 0xe6f6ff,
      roughness: 0.18,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.25,
    })
  );
  heldBall.position.set(0, -0.78, 0.16);
  rightArm.add(heldBall);

  // Sculpted head + jawline + hair + glossy visor/eyes
  const head = new THREE.Group();
  head.position.set(0, 1.96, 0);
  body.add(head);

  const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), skinMat);
  skull.scale.set(1.0, 1.04, 0.94);
  skull.castShadow = !isSoftwareGl && !isClone;
  head.add(skull);

  // Hair cap / sculptural helmet back
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hairCap.position.set(0, 0.04, -0.04);
  hairCap.rotation.x = -0.18;
  hairCap.castShadow = !isSoftwareGl && !isClone;
  head.add(hairCap);

  if (isFemale && !v.explorerGear) {
    const ponytail = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.56, 7), hairMat);
    ponytail.position.set(0, -0.08, -0.44);
    ponytail.rotation.x = -2.3;
    head.add(ponytail);
  }

  // Expressive eyes + visor band
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.12), visorMat);
  visor.position.set(0, 0.03, 0.36);
  head.add(visor);

  const eyeGlowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.04), eyeGlowMat);
    eye.position.set(side * 0.14, 0.035, 0.42);
    head.add(eye);
  }

  // Optional Hero Accessories matching CharacterVisualSpec
  let leftWing: THREE.Group | null = null;
  let rightWing: THREE.Group | null = null;
  if (v.hasWings) {
    const wingMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(v.outfitStyle === 'bee' ? '#fde047' : '#bae6fd'),
      emissive: new THREE.Color(v.outfitStyle === 'bee' ? '#f59e0b' : '#38bdf8'),
      emissiveIntensity: 0.45,
      roughness: 0.14,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    });
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.lineTo(0.85, 0.48);
    wingShape.lineTo(0.95, 0.15);
    wingShape.lineTo(0.56, -0.22);
    wingShape.lineTo(0.12, -0.18);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.05,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 1,
    });

    leftWing = new THREE.Group();
    leftWing.position.set(-0.22, 1.38, -0.34);
    const lwMesh = new THREE.Mesh(wingGeo, wingMat);
    lwMesh.scale.x = -1;
    leftWing.add(lwMesh);

    rightWing = new THREE.Group();
    rightWing.position.set(0.22, 1.38, -0.34);
    const rwMesh = new THREE.Mesh(wingGeo, wingMat);
    rightWing.add(rwMesh);
    body.add(leftWing, rightWing);
  }

  let cape: THREE.Mesh | null = null;
  if (v.hasCape) {
    const capeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(v.accentColor),
      roughness: 0.72,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });
    cape = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1.12, 2, 4), capeMat);
    cape.position.set(0, 0.96, -0.4);
    cape.rotation.x = 0.24;
    cape.castShadow = !isSoftwareGl && !isClone;
    body.add(cape);
  }

  if (v.hasCrown) {
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.42, 0.02);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.3, 0.16, 6),
      new THREE.MeshPhysicalMaterial({
        color: 0xffcf40,
        metalness: 0.94,
        roughness: 0.16,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      })
    );
    crownGroup.add(band);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 4), metalTrimMat);
      prong.position.set(Math.cos(a) * 0.24, 0.18, Math.sin(a) * 0.24);
      crownGroup.add(prong);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), coreMat);
    gem.position.set(0, 0.12, 0.31);
    crownGroup.add(gem);
    head.add(crownGroup);
  }

  if (v.hasHorns) {
    const hornMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b0764,
      roughness: 0.22,
      metalness: 0.65,
      clearcoat: 1.0,
    });
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.48, 6), hornMat);
      horn.position.set(side * 0.32, 0.36, 0.04);
      horn.rotation.z = side * -0.52;
      horn.rotation.x = 0.28;
      head.add(horn);
    }
  }

  if (v.explorerGear) {
    const hatMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(v.hatColor || '#b45309'),
      roughness: 0.78,
      metalness: 0.08,
    });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.07, 10), hatMat);
    brim.position.set(0, 0.28, 0);
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.28, 8), hatMat);
    dome.position.set(0, 0.42, 0);
    head.add(brim, dome);

    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.64, 0.34),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(v.backpackColor || '#92400e'),
        roughness: 0.74,
        metalness: 0.1,
      })
    );
    pack.position.set(0, 1.18, -0.44);
    body.add(pack);
  }

  if (v.hasFieryAura) {
    const crestMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
    for (const side of [-1, 1]) {
      const flare = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.46, 5), crestMat);
      flare.position.set(side * 0.56, 1.72, 0);
      flare.rotation.z = side * -0.4;
      body.add(flare);
    }
  }

  // Translucent glossy Shield / Ward dome
  const shieldDome = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.48, 2),
    new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      roughness: 0.08,
      metalness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  shieldDome.position.y = 1.2;
  shieldDome.visible = false;
  shieldDome.renderOrder = 3;
  root.add(shieldDome);

  // Frozen crystal ice block shell
  const frozenCube = new THREE.Mesh(
    new THREE.BoxGeometry(1.65, 2.55, 1.45),
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.1,
      metalness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    })
  );
  frozenCube.position.y = 1.28;
  frozenCube.visible = false;
  frozenCube.renderOrder = 3;
  root.add(frozenCube);

  // Ground curse & blazing/healing aura rings
  const curseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.22, 24),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  curseRing.rotation.x = -Math.PI / 2;
  curseRing.position.y = 0.08;
  curseRing.visible = false;
  root.add(curseRing);

  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.18, 24),
    new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.06;
  auraRing.visible = false;
  root.add(auraRing);

  return {
    root,
    body,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    leftWing,
    rightWing,
    cape,
    heldBall,
    shieldDome,
    frozenCube,
    curseRing,
    auraRing,
    shadow,
    armorMat,
    baseEmissive: 0,
    key: `hero:${hero.id}:${isClone ? 'clone' : 'live'}`,
  };
}

function buildCompositeBotRig(
  style: { fur: string; belly: string; hat: string },
  accentHex: string,
  shadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean
): ActorRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(style.fur),
    roughness: 0.34,
    metalness: 0.25,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(style.belly),
    roughness: 0.76,
    metalness: 0.05,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(accentHex),
    roughness: 0.22,
    metalness: 0.65,
    clearcoat: 1.0,
  });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 1.75),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.56,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const makeBotLeg = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(side * 0.28, 0.56, 0);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.42), bellyMat);
    foot.position.set(0, -0.42, 0.06);
    foot.castShadow = !isSoftwareGl;
    g.add(foot);
    return g;
  };
  const leftLeg = makeBotLeg(-1);
  const rightLeg = makeBotLeg(1);
  body.add(leftLeg, rightLeg);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.42, 0.74, 8), armorMat);
  torso.position.y = 0.96;
  torso.castShadow = !isSoftwareGl;
  body.add(torso);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.18, 0.68), accentMat);
  collar.position.set(0, 1.24, 0);
  body.add(collar);

  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.08, 6),
    new THREE.MeshBasicMaterial({ color: accentHex })
  );
  core.rotation.x = Math.PI / 2;
  core.position.set(0, 0.96, 0.44);
  body.add(core);

  const makeBotArm = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(side * 0.58, 1.22, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.54, 0.22), armorMat);
    arm.position.y = -0.24;
    g.add(arm);
    return g;
  };
  const leftArm = makeBotArm(-1);
  const rightArm = makeBotArm(1);
  body.add(leftArm, rightArm);

  const heldBall = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.22, 1),
    new THREE.MeshPhysicalMaterial({ color: 0xe6f6ff, roughness: 0.18, clearcoat: 1.0 })
  );
  heldBall.position.set(0, -0.58, 0.18);
  rightArm.add(heldBall);

  // Octagonal hard-surface helmet
  const head = new THREE.Group();
  head.position.set(0, 1.72, 0);
  const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.66, 8), armorMat);
  helm.castShadow = !isSoftwareGl;
  head.add(helm);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.22, 0.1),
    new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.1, clearcoat: 1.0 })
  );
  visor.position.set(0, 0.0, 0.44);
  head.add(visor);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.04), eyeMat);
    eye.position.set(side * 0.15, 0.01, 0.5);
    head.add(eye);
  }

  if (style.hat === 'bunny') {
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.56, 0.12), armorMat);
      ear.position.set(side * 0.22, 0.56, 0);
      ear.rotation.z = side * -0.15;
      head.add(ear);
    }
  } else if (style.hat === 'cat') {
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.36, 4), armorMat);
      ear.position.set(side * 0.28, 0.48, 0);
      head.add(ear);
    }
  } else if (style.hat === 'antlers') {
    const antMat = new THREE.MeshStandardMaterial({ color: 0x6e3e16, roughness: 0.85 });
    for (const side of [-1, 1]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.56, 5), antMat);
      ant.position.set(side * 0.28, 0.54, 0);
      ant.rotation.z = side * -0.45;
      head.add(ant);
    }
  } else {
    const hat = new THREE.Mesh(
      new THREE.ConeGeometry(0.46, 0.62, 7),
      new THREE.MeshPhysicalMaterial({ color: 0xe63946, roughness: 0.65, clearcoat: 0.2 })
    );
    hat.position.set(0, 0.58, 0);
    const pom = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 })
    );
    pom.position.set(0, 0.9, 0);
    head.add(hat, pom);
  }
  body.add(head);

  const shieldDome = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.38, 1),
    new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      clearcoat: 1.0,
    })
  );
  shieldDome.visible = false;
  root.add(shieldDome);

  const frozenCube = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 2.35, 1.35),
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    })
  );
  frozenCube.position.y = 1.18;
  frozenCube.visible = false;
  root.add(frozenCube);

  const curseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1.16, 20),
    new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false })
  );
  curseRing.rotation.x = -Math.PI / 2;
  curseRing.position.y = 0.08;
  curseRing.visible = false;
  root.add(curseRing);

  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.1, 20),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.65, depthWrite: false })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.06;
  auraRing.visible = false;
  root.add(auraRing);

  return {
    root,
    body,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    leftWing: null,
    rightWing: null,
    cape: null,
    heldBall,
    shieldDome,
    frozenCube,
    curseRing,
    auraRing,
    shadow,
    armorMat,
    baseEmissive: 0,
    key: `bot:${style.fur}:${style.hat}:${accentHex}`,
  };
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
  const iceTex = getCachedPbrTextures('arena:ice-tile', 9, 5, maxAniso, () =>
    createIceTilePbrTextures(9, 5, maxAniso)
  );
  const woodTex = getCachedPbrTextures('arena:wood-crate', 1, 1, maxAniso, () =>
    createWoodPbrTextures('#8c5128', '#42220c', 1, 1, maxAniso)
  );
  const goldTex = getCachedPbrTextures('arena:gold-gift', 1, 1, maxAniso, () =>
    createGoldGiftPbrTextures(1, 1, maxAniso)
  );
  pendingDisposables.push(() => iceTex.dispose(), () => woodTex.dispose(), () => goldTex.dispose());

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

  // Glossy clearcoated Ice Arena Platform
  const floorMat = new THREE.MeshPhysicalMaterial({
    map: iceTex.map,
    roughnessMap: iceTex.roughnessMap,
    bumpMap: iceTex.bumpMap,
    bumpScale: 0.05,
    roughness: 0.36,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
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

  const syncFrame = (st: Snowball3DSyncState) => {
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
      const moving = velMag > 8;
      const bob = moving ? Math.abs(Math.sin(st.animTime * 15)) * 0.22 : Math.sin(st.animTime * 3.5 + pl.x) * 0.05;
      rig.root.position.set(px, 0, pz);
      rig.body.position.y = bob;

      // Exact world-space facing: angle 0 = +X, PI/2 = +Z -> Three.js Y rotation = PI/2 - angle
      const facing = st.facingAngles.get(pl.uid) ?? pl.aimAngle;
      rig.body.rotation.y = Math.PI * 0.5 - facing;

      // Stride, throw & cast animations
      const stride = moving ? Math.sin(st.animTime * 15) * 0.65 : 0;
      const throwAnim = st.throwAnims.get(pl.uid) ?? 0;
      const castAnim = st.castAnims.get(pl.uid) ?? 0;
      rig.leftLeg.rotation.x = stride;
      rig.rightLeg.rotation.x = -stride;
      rig.leftArm.rotation.x = -stride * 0.7 - castAnim * 1.1;
      rig.rightArm.rotation.x = stride * 0.7 - throwAnim * 1.35 - castAnim * 1.1;
      rig.heldBall.visible = pl.ammo > 0;

      const wingsActive = st.isOnline
        ? Boolean(pl.effects?.wingsActive)
        : isMe && st.localEffects.wingsActive;
      if (rig.leftWing && rig.rightWing) {
        const flap = Math.sin(st.animTime * (wingsActive ? 20 : 6)) * (wingsActive ? 0.55 : 0.16);
        rig.leftWing.rotation.y = 0.28 + flap;
        rig.rightWing.rotation.y = -0.28 - flap;
      }
      if (rig.cape) {
        rig.cape.rotation.x = 0.24 + (moving ? 0.34 : 0) + Math.sin(st.animTime * 8) * 0.06;
      }

      const shieldOn = st.isOnline
        ? Boolean(pl.effects?.shieldActive || pl.effects?.wardActive)
        : isMe && st.localEffects.shieldActive;
      const frozen = st.isOnline
        ? Boolean(pl.effects?.frozen)
        : (st.frozenUntil.get(pl.uid) ?? 0) > st.animTime;
      const cursed = st.isOnline
        ? Boolean(pl.effects?.cursed)
        : (st.cursedUntil.get(pl.uid) ?? 0) > st.animTime;
      const blazing = st.isOnline ? Boolean(pl.effects?.blazing) : isMe && st.localEffects.blazing;
      const healing = st.isOnline ? Boolean(pl.effects?.healing) : isMe && st.localEffects.healing;
      const hitFlash = st.hitFlashes.get(pl.uid) ?? 0;

      rig.shieldDome.visible = shieldOn;
      if (shieldOn) rig.shieldDome.rotation.y = st.animTime * 1.8;
      rig.frozenCube.visible = frozen;
      rig.curseRing.visible = cursed;
      rig.auraRing.visible = blazing || healing;
      if (blazing || healing) {
        (rig.auraRing.material as THREE.MeshBasicMaterial).color.setHex(blazing ? 0xfb923c : 0x34d399);
      }

      if (hitFlash > 0.05) {
        rig.armorMat.emissive.setHex(0xffffff);
        rig.armorMat.emissiveIntensity = Math.min(1.4, hitFlash * 1.8);
      } else {
        rig.armorMat.emissive.setHex(0x000000);
        rig.armorMat.emissiveIntensity = 0;
      }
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
      rig.root.position.set(cx, 0, cz);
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
      iceTex.dispose();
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
