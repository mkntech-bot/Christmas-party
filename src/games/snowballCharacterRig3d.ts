import * as THREE from 'three';
import type { SnowballCharacterDef } from '../../shared/snowballCharacters.ts';

function wrapAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.damp(current, target, lambda, dt);
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = wrapAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function getEyeColorHex(hero: SnowballCharacterDef): number {
  switch (hero.id) {
    case 'lia':
    case 'princess-frost':
      return 0x2563eb;
    case 'aketi':
      return 0x0284c7;
    case 'eva':
      return 0x7e22ce;
    case 'lani':
      return 0x0f766e;
    case 'sandy':
      return 0x92400e;
    case 'eddie':
      return 0x9a3412;
    case 'kweku-bonsam':
      return 0xf59e0b;
    case 'chris-force':
      return 0xf97316;
    default:
      return 0x2f1e14;
  }
}

function getLipColorHex(hero: SnowballCharacterDef, isFemale: boolean): number {
  if (hero.id === 'kweku-bonsam') return 0xfde047;
  if (hero.id === 'chris-force') return 0x431407;
  if (hero.id === 'eddie') return 0xffffff;
  if (isFemale) {
    return hero.visual.skinTone === '#fceae0' || hero.visual.skinTone === '#fde2cf'
      ? 0xdb5b75
      : 0xc24962;
  }
  return 0x5b2c1d;
}

export interface RigAnimState {
  initialized: boolean;
  facingYaw: number;
  turnVel: number;
  stridePhase: number;
  speedNorm: number;
  hopHeight: number;
  squash: number;
  hairPitch: number;
  hairRoll: number;
  hairYaw: number;
  throwBlend: number;
  castBlend: number;
  prevDashing: boolean;
  prevWings: boolean;
  prevCast: number;
  idleSeed: number;
}

export interface ActorRig {
  root: THREE.Group;
  body: THREE.Group;
  torsoGroup: THREE.Group;
  head: THREE.Group;
  hairPivot: THREE.Group | null;
  skirt: THREE.Mesh | null;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group | null;
  rightShin: THREE.Group | null;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group | null;
  rightForearm: THREE.Group | null;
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
  isFemale: boolean;
  isBot: boolean;
  key: string;
  anim: RigAnimState;
}

export interface RigPoseInput {
  px: number;
  pz: number;
  velMag: number;
  facingAngle: number;
  animTime: number;
  dt: number;
  throwAnim: number;
  castAnim: number;
  ammo: number;
  wingsActive: boolean;
  dashing: boolean;
  shieldOn: boolean;
  frozen: boolean;
  stunned: boolean;
  cursed: boolean;
  blazing: boolean;
  healing: boolean;
  hitFlash: number;
}

function makeFreshAnimState(seed: number): RigAnimState {
  return {
    initialized: false,
    facingYaw: 0,
    turnVel: 0,
    stridePhase: seed * 1.7,
    speedNorm: 0,
    hopHeight: 0,
    squash: 0,
    hairPitch: 0,
    hairRoll: 0,
    hairYaw: 0,
    throwBlend: 0,
    castBlend: 0,
    prevDashing: false,
    prevWings: false,
    prevCast: 0,
    idleSeed: seed,
  };
}

function addBraidChain(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  tiltZ: number,
  hairMat: THREE.Material,
  beadMat: THREE.Material,
  links: number,
  isSoftwareGl: boolean,
  isClone: boolean
): void {
  const braid = new THREE.Group();
  braid.position.set(x, y, z);
  braid.rotation.z = tiltZ;
  braid.rotation.x = 0.08;
  for (let i = 0; i < links; i++) {
    const r = 0.088 - i * 0.008;
    const seg = new THREE.Mesh(new THREE.SphereGeometry(r, 7, 6), hairMat);
    seg.scale.set(0.92, 1.32, 0.88);
    seg.position.set(0, -i * 0.145, 0);
    if (i === 0) seg.castShadow = !isSoftwareGl && !isClone;
    braid.add(seg);
  }
  const bead = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.072, 0.09, 7), beadMat);
  bead.position.set(0, -(links - 1) * 0.145 - 0.055, 0);
  braid.add(bead);

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.16, 6), hairMat);
  tip.rotation.x = Math.PI;
  tip.position.set(0, -(links - 1) * 0.145 - 0.16, 0);
  braid.add(tip);
  parent.add(braid);
}

function addHighPonytail(
  pivot: THREE.Group,
  hairMat: THREE.Material,
  bandMat: THREE.Material,
  beadMat: THREE.Material | null,
  withBands: boolean,
  isSoftwareGl: boolean,
  isClone: boolean
): void {
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.042, 6, 10), bandMat);
  band.rotation.x = 0.48;
  pivot.add(band);

  // Upper voluminous arch of the ponytail
  const upper = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 7), hairMat);
  upper.scale.set(0.95, 1.42, 1.02);
  upper.position.set(0, -0.02, -0.17);
  upper.rotation.x = 0.72;
  upper.castShadow = !isSoftwareGl && !isClone;
  pivot.add(upper);

  // Flowing lower sweep
  const mid = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 7), hairMat);
  mid.scale.set(0.86, 1.65, 0.9);
  mid.position.set(0, -0.26, -0.29);
  mid.rotation.x = 0.34;
  pivot.add(mid);

  const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.34, 7), hairMat);
  tailTip.position.set(0, -0.52, -0.34);
  tailTip.rotation.x = Math.PI - 0.24;
  pivot.add(tailTip);

  if (withBands && beadMat) {
    for (const [by, bz, br] of [
      [-0.14, -0.24, 0.115],
      [-0.36, -0.32, 0.095],
    ] as const) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(br, 0.022, 5, 8), beadMat);
      ring.position.set(0, by, bz);
      ring.rotation.x = Math.PI * 0.44;
      pivot.add(ring);
    }
  }
}

export function buildCompositeHeroRig(
  hero: SnowballCharacterDef,
  shadowTex: THREE.CanvasTexture,
  metalTex: THREE.CanvasTexture,
  metalRough: THREE.CanvasTexture,
  isSoftwareGl: boolean,
  isClone = false
): ActorRig {
  const v = hero.visual;
  const isFemale = v.presentation === 'female';
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Consistent stylized PBR winter-hero materials (strong roughness/metalness contrast)
  const armorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(v.primaryColor),
    roughness: 0.3,
    metalness: 0.22,
    clearcoat: 0.95,
    clearcoatRoughness: 0.09,
    envMapIntensity: 1.3,
    transparent: isClone,
    opacity: isClone ? 0.58 : 1.0,
  });
  const secondaryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(v.secondaryColor),
    roughness: 0.64,
    metalness: 0.06,
    clearcoat: 0.32,
    clearcoatRoughness: 0.28,
    transparent: isClone,
    opacity: isClone ? 0.55 : 1.0,
  });
  const metalTrimMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(v.accentColor),
    map: metalTex,
    roughnessMap: metalRough,
    roughness: 0.4,
    metalness: 0.88,
    clearcoat: 0.8,
    clearcoatRoughness: 0.1,
    transparent: isClone,
    opacity: isClone ? 0.6 : 1.0,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(v.skinTone),
    roughness: 0.82,
    metalness: 0.02,
    transparent: isClone,
    opacity: isClone ? 0.58 : 1.0,
  });
  const hairMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(v.hairColor),
    roughness: isFemale ? 0.52 : 0.62,
    metalness: 0.05,
    clearcoat: isFemale ? 0.38 : 0.18,
    clearcoatRoughness: 0.38,
    transparent: isClone,
    opacity: isClone ? 0.56 : 1.0,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(v.accentColor),
    emissive: new THREE.Color(v.auraColor || v.accentColor),
    emissiveIntensity: isClone ? 0.45 : 1.1,
    roughness: 0.16,
    metalness: 0.38,
  });
  const darkDetailMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    roughness: 0.68,
    metalness: 0.05,
    transparent: isClone,
    opacity: isClone ? 0.6 : 1.0,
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

  // Gender-distinguished proportions (identical overall height ~2.45m & hitbox footprint!)
  const hipY = isFemale ? 0.785 : 0.802;
  const hipX = isFemale ? 0.18 : 0.24;
  const shoulderX = isFemale ? 0.44 : 0.56;
  const waistY = isFemale ? 0.86 : 0.84;

  // Articulated legs with thigh + knee-pivoted shin + contoured winter boots
  const makeLeg = (side: -1 | 1): { hip: THREE.Group; shin: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * hipX, hipY, 0);

    const thighGeo = new THREE.CylinderGeometry(
      isFemale ? 0.125 : 0.155,
      isFemale ? 0.108 : 0.138,
      0.38,
      8
    );
    const thigh = new THREE.Mesh(thighGeo, isFemale ? secondaryMat : armorMat);
    thigh.position.y = -0.18;
    thigh.castShadow = !isSoftwareGl && !isClone;
    hip.add(thigh);

    const shin = new THREE.Group();
    shin.position.set(0, -0.34, 0);
    hip.add(shin);

    const kneePad = new THREE.Mesh(
      isFemale ? new THREE.SphereGeometry(0.105, 7, 6) : new THREE.OctahedronGeometry(0.125, 0),
      metalTrimMat
    );
    kneePad.scale.set(0.95, 0.85, 0.62);
    kneePad.position.set(0, -0.01, isFemale ? 0.095 : 0.12);
    shin.add(kneePad);

    const calf = new THREE.Mesh(
      new THREE.CylinderGeometry(
        isFemale ? 0.102 : 0.132,
        isFemale ? 0.092 : 0.124,
        0.34,
        8
      ),
      secondaryMat
    );
    calf.position.y = -0.17;
    calf.castShadow = !isSoftwareGl && !isClone;
    shin.add(calf);

    // Boot cuff trim
    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(
        isFemale ? 0.118 : 0.145,
        isFemale ? 0.112 : 0.14,
        0.09,
        8
      ),
      isFemale ? metalTrimMat : armorMat
    );
    cuff.position.y = -0.24;
    shin.add(cuff);

    const boot = new THREE.Mesh(
      new THREE.BoxGeometry(isFemale ? 0.215 : 0.285, isFemale ? 0.17 : 0.205, isFemale ? 0.37 : 0.45),
      armorMat
    );
    boot.position.set(0, -0.36, isFemale ? 0.065 : 0.085);
    boot.castShadow = !isSoftwareGl && !isClone;
    shin.add(boot);

    // Rounded boot toe cap
    const toe = new THREE.Mesh(
      new THREE.SphereGeometry(isFemale ? 0.108 : 0.14, 7, 5),
      armorMat
    );
    toe.scale.set(0.96, 0.72, 0.88);
    toe.position.set(0, -0.37, isFemale ? 0.22 : 0.28);
    shin.add(toe);

    return { hip, shin };
  };
  const leftLegBuilt = makeLeg(-1);
  const rightLegBuilt = makeLeg(1);
  body.add(leftLegBuilt.hip, rightLegBuilt.hip);

  // Pelvis / Belt & Female Flared Winter Skirt/Tunic vs Male Athletic Hip Armor
  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(
      isFemale ? 0.28 : 0.36,
      isFemale ? 0.34 : 0.37,
      0.22,
      9
    ),
    isFemale ? armorMat : secondaryMat
  );
  pelvis.position.y = hipY + 0.04;
  pelvis.scale.set(isFemale ? 1.06 : 1.04, 1, 0.82);
  body.add(pelvis);

  let skirt: THREE.Mesh | null = null;
  if (isFemale) {
    // Graceful flared pleated winter tunic / skirt hem — instant silhouette read!
    skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.30, 0.49, 0.36, 10),
      armorMat
    );
    skirt.position.set(0, hipY - 0.02, 0);
    skirt.scale.set(1.06, 1.0, 0.92);
    skirt.castShadow = !isSoftwareGl && !isClone;
    skirt.receiveShadow = true;
    body.add(skirt);

    const hemTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.04, 6, 12),
      secondaryMat
    );
    hemTrim.rotation.x = Math.PI / 2;
    hemTrim.position.set(0, -0.17, 0);
    hemTrim.scale.set(1.0, 0.92, 1.0);
    skirt.add(hemTrim);
  } else {
    // Masculine structured utility belt + side hip tassets
    const hipTassetGeo = new THREE.BoxGeometry(0.16, 0.22, 0.32);
    for (const side of [-1, 1]) {
      const tasset = new THREE.Mesh(hipTassetGeo, armorMat);
      tasset.position.set(side * 0.38, hipY + 0.01, 0);
      tasset.rotation.z = side * -0.14;
      body.add(tasset);
    }
  }

  // Waist-pivoted upper torso group (enables athletic counter-twist & throw torque!)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, waistY, 0);
  body.add(torsoGroup);

  // Belt right at waist pivot
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(isFemale ? 0.295 : 0.375, isFemale ? 0.315 : 0.38, isFemale ? 0.1 : 0.13, 9),
    metalTrimMat
  );
  belt.position.y = 0.0;
  belt.scale.set(isFemale ? 1.05 : 1.06, 1, isFemale ? 0.78 : 0.84);
  torsoGroup.add(belt);

  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(isFemale ? 0.14 : 0.2, isFemale ? 0.1 : 0.13, 0.07),
    isFemale ? coreMat : metalTrimMat
  );
  buckle.position.set(0, 0, isFemale ? 0.25 : 0.33);
  torsoGroup.add(buckle);

  // Sculpted Torso Cuirass (hourglass tapered waist for girls; V-taper broad chest for boys)
  const torsoLower = new THREE.Mesh(
    new THREE.CylinderGeometry(isFemale ? 0.34 : 0.44, isFemale ? 0.275 : 0.365, 0.36, 9),
    armorMat
  );
  torsoLower.position.y = 0.21;
  torsoLower.scale.set(isFemale ? 1.02 : 1.08, 1.0, isFemale ? 0.76 : 0.82);
  torsoLower.castShadow = !isSoftwareGl && !isClone;
  torsoLower.receiveShadow = true;
  torsoGroup.add(torsoLower);

  const torsoUpper = new THREE.Mesh(
    new THREE.CylinderGeometry(isFemale ? 0.375 : 0.52, isFemale ? 0.335 : 0.435, 0.44, 9),
    armorMat
  );
  torsoUpper.position.y = 0.54;
  torsoUpper.scale.set(isFemale ? 1.04 : 1.12, 1.0, isFemale ? 0.78 : 0.82);
  torsoUpper.castShadow = !isSoftwareGl && !isClone;
  torsoUpper.receiveShadow = true;
  torsoGroup.add(torsoUpper);

  // Chest detail & glowing hex emblem
  if (isFemale) {
    // Sleek sculpted collar & tailored winter trim
    const chestPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.28, 8), secondaryMat);
    chestPlate.position.set(0, 0.56, 0.14);
    chestPlate.scale.set(1.06, 1.0, 0.65);
    torsoGroup.add(chestPlate);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.055, 6, 12), secondaryMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.74, 0.02);
    torsoGroup.add(collar);

    const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), coreMat);
    jewel.scale.set(0.95, 1.15, 0.55);
    jewel.position.set(0, 0.57, 0.33);
    torsoGroup.add(jewel);
  } else {
    // Broad beveled chest armor plate & larger glowing hex core
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.38, 0.2), secondaryMat);
    chestPlate.position.set(0, 0.54, 0.28);
    torsoGroup.add(chestPlate);

    const chestBevel = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.14, 0.14), metalTrimMat);
    chestBevel.position.set(0, 0.72, 0.26);
    torsoGroup.add(chestBevel);

    const hexCore = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.09, 6), coreMat);
    hexCore.rotation.x = Math.PI / 2;
    hexCore.position.set(0, 0.54, 0.4);
    torsoGroup.add(hexCore);
  }

  // Distinct Girl vs Boy neck
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(isFemale ? 0.105 : 0.14, isFemale ? 0.115 : 0.155, 0.2, 8),
    skinMat
  );
  neck.position.set(0, 0.81, 0);
  torsoGroup.add(neck);

  // Articulated Arms with upper arm + elbow-pivoted forearm + hand
  const makeArm = (side: -1 | 1): { shoulder: THREE.Group; forearm: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * shoulderX, 0.67, 0);

    if (isFemale) {
      // Soft rounded sleeve/pauldron cap
      const pauldron = new THREE.Mesh(
        new THREE.SphereGeometry(0.165, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.65),
        metalTrimMat
      );
      pauldron.position.set(side * 0.01, 0.02, 0);
      pauldron.rotation.z = side * -0.28;
      pauldron.castShadow = !isSoftwareGl && !isClone;
      shoulder.add(pauldron);
    } else {
      // Broad squared heroic shoulder pauldron
      const pauldron = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.22, 0.32),
        metalTrimMat
      );
      pauldron.position.set(side * 0.04, 0.04, 0);
      pauldron.rotation.z = side * -0.22;
      pauldron.castShadow = !isSoftwareGl && !isClone;
      shoulder.add(pauldron);
    }

    const upper = new THREE.Mesh(
      new THREE.CylinderGeometry(
        isFemale ? 0.088 : 0.122,
        isFemale ? 0.078 : 0.11,
        0.32,
        7
      ),
      armorMat
    );
    upper.position.y = -0.17;
    upper.castShadow = !isSoftwareGl && !isClone;
    shoulder.add(upper);

    // Elbow-pivoted forearm
    const forearm = new THREE.Group();
    forearm.position.set(0, -0.32, 0);
    shoulder.add(forearm);

    const elbow = new THREE.Mesh(
      new THREE.SphereGeometry(isFemale ? 0.078 : 0.105, 6, 5),
      secondaryMat
    );
    forearm.add(elbow);

    const wrist = new THREE.Mesh(
      new THREE.CylinderGeometry(
        isFemale ? 0.078 : 0.112,
        isFemale ? 0.07 : 0.102,
        0.26,
        7
      ),
      isFemale ? secondaryMat : metalTrimMat
    );
    wrist.position.y = -0.14;
    wrist.castShadow = !isSoftwareGl && !isClone;
    forearm.add(wrist);

    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(isFemale ? 0.076 : 0.104, 0.022, 5, 8),
      isFemale ? metalTrimMat : armorMat
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.24;
    forearm.add(cuff);

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(isFemale ? 0.092 : 0.12, 7, 6),
      skinMat
    );
    hand.position.y = -0.32;
    forearm.add(hand);

    return { shoulder, forearm };
  };
  const leftArmBuilt = makeArm(-1);
  const rightArmBuilt = makeArm(1);
  torsoGroup.add(leftArmBuilt.shoulder, rightArmBuilt.shoulder);

  // Held faceted cryo-snowball in right hand
  const heldBall = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.21, 1),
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
  heldBall.position.set(0, -0.44, 0.14);
  rightArmBuilt.forearm.add(heldBall);

  // ── SCULPTED HEAD, EXPRESSIVE FACE & CANON HAIRSTYLES ────────────────────
  const head = new THREE.Group();
  head.position.set(0, 1.21, 0);
  torsoGroup.add(head);

  // Cranium & gender-tuned facial shape
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.395, 12, 10), skinMat);
  skull.scale.set(isFemale ? 0.96 : 1.0, isFemale ? 1.0 : 1.02, isFemale ? 0.92 : 0.94);
  skull.castShadow = !isSoftwareGl && !isClone;
  head.add(skull);

  if (isFemale) {
    // Softly tapered chin & fuller cheeks
    const cheekGeo = new THREE.SphereGeometry(0.115, 7, 6);
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(cheekGeo, skinMat);
      cheek.position.set(side * 0.22, -0.07, 0.24);
      cheek.scale.set(1.0, 0.72, 0.65);
      head.add(cheek);
    }
  } else {
    // Defined, slightly squarer masculine lower jawline
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.38), skinMat);
    jaw.position.set(0, -0.22, 0.06);
    head.add(jaw);
    const chin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.18), skinMat);
    chin.position.set(0, -0.29, 0.22);
    head.add(chin);
  }

  // Ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 5), skinMat);
    ear.scale.set(0.46, 0.88, 0.62);
    ear.position.set(side * (isFemale ? 0.37 : 0.39), -0.02, -0.02);
    head.add(ear);
  }

  // Small sculpted nose
  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(isFemale ? 0.052 : 0.066, 7, 6),
    skinMat
  );
  nose.scale.set(0.95, 0.78, 1.15);
  nose.position.set(0, -0.035, isFemale ? 0.375 : 0.382);
  head.add(nose);

  // Expressive Eyes (replacing the old generic black visor!)
  const scleraMat = new THREE.MeshBasicMaterial({
    color: hero.id === 'kweku-bonsam' || hero.id === 'chris-force' ? 0xfde047 : 0xffffff,
  });
  const irisMat = new THREE.MeshBasicMaterial({ color: getEyeColorHex(hero) });
  const pupilMat = new THREE.MeshBasicMaterial({
    color: hero.id === 'kweku-bonsam' ? 0xef4444 : hero.id === 'chris-force' ? 0xea580c : 0x0f172a,
  });
  const sparkleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const blushMat = new THREE.MeshBasicMaterial({
    color: 0xfb7185,
    transparent: true,
    opacity: isClone ? 0.22 : 0.44,
    depthWrite: false,
  });

  const eyeY = isFemale ? 0.035 : 0.05;
  const eyeX = isFemale ? 0.142 : 0.145;
  for (const side of [-1, 1]) {
    // Sclera
    const eye = new THREE.Mesh(new THREE.SphereGeometry(isFemale ? 0.082 : 0.072, 8, 7), scleraMat);
    eye.scale.set(isFemale ? 0.96 : 1.08, isFemale ? 1.08 : 0.74, 0.42);
    eye.position.set(side * eyeX, eyeY, 0.33);
    head.add(eye);

    // Iris
    const iris = new THREE.Mesh(new THREE.CircleGeometry(isFemale ? 0.056 : 0.044, 10), irisMat);
    iris.position.set(side * eyeX, eyeY, 0.368);
    head.add(iris);

    // Pupil
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(isFemale ? 0.032 : 0.025, 8), pupilMat);
    pupil.position.set(side * eyeX, eyeY, 0.371);
    head.add(pupil);

    // Catchlight sparkle (brighter & slightly larger for feminine charm)
    const sparkle = new THREE.Mesh(
      new THREE.CircleGeometry(isFemale ? 0.019 : 0.012, 6),
      sparkleMat
    );
    sparkle.position.set(side * eyeX - 0.018, eyeY + 0.022, 0.374);
    head.add(sparkle);

    if (isFemale) {
      // Crisp upper eyelashes & subtle outer lash wing
      const lash = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.022, 0.03), darkDetailMat);
      lash.position.set(side * (eyeX + 0.008), eyeY + 0.068, 0.352);
      lash.rotation.z = side * -0.14;
      head.add(lash);

      const wingLash = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.016, 0.026), darkDetailMat);
      wingLash.position.set(side * (eyeX + 0.072), eyeY + 0.078, 0.344);
      wingLash.rotation.z = side * 0.45;
      head.add(wingLash);

      // Soft arched feminine eyebrows
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.022, 0.026), hairMat);
      brow.position.set(side * eyeX, eyeY + 0.132, 0.348);
      brow.rotation.z = side * -0.14;
      head.add(brow);

      // Warm rosy cheek blush
      const blush = new THREE.Mesh(new THREE.CircleGeometry(0.062, 8), blushMat);
      blush.scale.set(1.2, 0.72, 1);
      blush.position.set(side * (eyeX + 0.068), eyeY - 0.095, 0.348);
      blush.rotation.y = side * 0.42;
      head.add(blush);
    } else {
      // Bold thick angled masculine eyebrows
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.044, 0.036), darkDetailMat);
      brow.position.set(side * eyeX, eyeY + 0.098, 0.358);
      brow.rotation.z = side * 0.24;
      head.add(brow);
    }
  }

  // Expressive Mouth (sweet smile for girls; confident grin/smirk for boys)
  const lipMat = new THREE.MeshBasicMaterial({ color: getLipColorHex(hero, isFemale) });
  if (isFemale) {
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.068, 0.017, 5, 10, Math.PI),
      lipMat
    );
    smile.rotation.z = Math.PI;
    smile.position.set(0, -0.145, 0.354);
    head.add(smile);
  } else if (hero.id === 'eddie') {
    // Wide confident toothy grin for Eddie
    const grin = new THREE.Mesh(new THREE.CircleGeometry(0.092, 9, Math.PI, Math.PI), lipMat);
    grin.position.set(0, -0.135, 0.362);
    head.add(grin);
  } else {
    // Confident smirk for Kweku Bonsam & Chris Force
    const smirk = new THREE.Mesh(
      new THREE.TorusGeometry(0.072, 0.019, 5, 10, Math.PI * 0.85),
      lipMat
    );
    smirk.rotation.z = Math.PI + 0.22;
    smirk.position.set(0.018, -0.14, 0.364);
    head.add(smirk);
  }

  // ── DISTINCTIVE CANON 3D HAIRSTYLES (+ Dynamic Hair Pivot for Secondary Sway!) ─
  let hairPivot: THREE.Group | null = null;
  const goldBeadMat = new THREE.MeshPhysicalMaterial({
    color: 0xfbbf24,
    metalness: 0.9,
    roughness: 0.2,
    clearcoat: 0.9,
  });

  // Base hair crown cap (shaped fuller/softer for girls, cropped/tapered for boys)
  if (!v.explorerGear) {
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(isFemale ? 0.425 : 0.42, 11, 9, 0, Math.PI * 2, 0, Math.PI * (isFemale ? 0.68 : 0.56)),
      hairMat
    );
    hairCap.position.set(0, isFemale ? 0.035 : 0.055, isFemale ? -0.045 : -0.04);
    hairCap.rotation.x = isFemale ? -0.32 : -0.22;
    hairCap.castShadow = !isSoftwareGl && !isClone;
    head.add(hairCap);
  }

  // Sweeping side bangs framing face for female heroes without full hats covering brow
  if (isFemale && !v.explorerGear && v.outfitStyle !== 'winter-scout' && v.outfitStyle !== 'aketi-base') {
    for (const side of [-1, 1]) {
      const bang = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), hairMat);
      bang.scale.set(0.76, 1.55, 0.68);
      bang.position.set(side * 0.31, 0.06, 0.16);
      bang.rotation.z = side * 0.26;
      bang.rotation.x = -0.12;
      head.add(bang);
    }
    // Soft forehead fringe sweep
    const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), hairMat);
    fringe.scale.set(1.38, 0.52, 0.72);
    fringe.position.set(0.06, 0.24, 0.24);
    fringe.rotation.z = -0.22;
    head.add(fringe);
  }

  if (v.outfitStyle === 'wings') {
    // Lia: high braided dark-blue bun/puff with pale-ice scrunchy
    hairPivot = new THREE.Group();
    hairPivot.position.set(0, 0.36, -0.2);
    const scrunchy = new THREE.Mesh(
      new THREE.TorusGeometry(0.125, 0.04, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.5 })
    );
    scrunchy.rotation.x = Math.PI * 0.42;
    hairPivot.add(scrunchy);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.21, 9, 8), hairMat);
    bun.position.set(0, 0.14, -0.05);
    bun.scale.set(1.04, 0.94, 1.0);
    bun.castShadow = !isSoftwareGl && !isClone;
    hairPivot.add(bun);
    head.add(hairPivot);
  } else if (v.outfitStyle === 'princess') {
    // Princess Frost: regal silver-ice sculpted updo + cascading back waves
    hairPivot = new THREE.Group();
    hairPivot.position.set(0, -0.02, -0.25);
    const backMane = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.62, 9), hairMat);
    backMane.position.set(0, -0.2, -0.08);
    backMane.scale.set(1.08, 1, 0.56);
    backMane.castShadow = !isSoftwareGl && !isClone;
    hairPivot.add(backMane);
    for (const side of [-1, 1]) {
      const curl = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 6), hairMat);
      curl.position.set(side * 0.24, -0.42, -0.06);
      curl.scale.set(0.88, 1.35, 0.78);
      hairPivot.add(curl);
    }
    head.add(hairPivot);
  } else if (v.outfitStyle === 'bee') {
    // Girly Bee: twin fluffy curly afro puffs with tiny golden-black bee hair clips!
    const beeGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.25 });
    hairPivot = new THREE.Group();
    hairPivot.position.set(0, 0.18, -0.08);
    for (const side of [-1, 1]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.22, 9, 8), hairMat);
      puff.position.set(side * 0.37, 0.12, -0.02);
      puff.castShadow = !isSoftwareGl && !isClone;
      hairPivot.add(puff);
      // Tiny bee clip accent
      const clipBody = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 5), beeGoldMat);
      clipBody.scale.set(1.25, 0.78, 0.65);
      clipBody.position.set(side * 0.38, 0.08, 0.19);
      hairPivot.add(clipBody);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.085, 0.06), darkDetailMat);
      stripe.position.set(side * 0.38, 0.08, 0.215);
      hairPivot.add(stripe);
    }
    head.add(hairPivot);
  } else if (v.outfitStyle === 'frost-girl') {
    // Eva: voluminous plum-purple high ponytail with icy cyan crystal scrunchy
    hairPivot = new THREE.Group();
    hairPivot.position.set(0, 0.24, -0.32);
    const crystalBandMat = new THREE.MeshPhysicalMaterial({
      color: 0x67e8f9,
      roughness: 0.18,
      metalness: 0.2,
      clearcoat: 1.0,
    });
    addHighPonytail(hairPivot, hairMat, crystalBandMat, null, false, isSoftwareGl, isClone);
    head.add(hairPivot);
  } else if (v.outfitStyle === 'ninja-ice') {
    // Sandy: high chestnut ponytail with golden beads/bands
    hairPivot = new THREE.Group();
    hairPivot.position.set(0, 0.24, -0.32);
    addHighPonytail(hairPivot, hairMat, goldBeadMat, goldBeadMat, true, isSoftwareGl, isClone);
    head.add(hairPivot);
    // Gold temple bead accents on bangs
    for (const side of [-1, 1]) {
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.044, 6, 5), goldBeadMat);
      bead.position.set(side * 0.35, -0.04, 0.16);
      head.add(bead);
    }
  } else if (v.outfitStyle === 'winter-scout') {
    // Lani: twin braided pigtails with gold beads tucked cleanly under winter scout beanie
    hairPivot = new THREE.Group();
    hairPivot.position.set(0, -0.02, -0.04);
    addBraidChain(hairPivot, -0.36, -0.04, 0.05, -0.18, hairMat, goldBeadMat, 4, isSoftwareGl, isClone);
    addBraidChain(hairPivot, 0.36, -0.04, 0.05, 0.18, hairMat, goldBeadMat, 4, isSoftwareGl, isClone);
    head.add(hairPivot);
  } else if (v.outfitStyle === 'explorer') {
    // Jossy: twin braided pigtails with gold beads emerging under explorer hat
    hairPivot = new THREE.Group();
    hairPivot.position.set(0, -0.04, -0.02);
    addBraidChain(hairPivot, -0.35, -0.03, 0.04, -0.22, hairMat, goldBeadMat, 4, isSoftwareGl, isClone);
    addBraidChain(hairPivot, 0.35, -0.03, 0.04, 0.22, hairMat, goldBeadMat, 4, isSoftwareGl, isClone);
    head.add(hairPivot);
  } else if (v.outfitStyle === 'aketi-base') {
    // Aketi: long flowing silver-blue hair curtain + articulated side braid
    hairPivot = new THREE.Group();
    hairPivot.position.set(0, 0.02, -0.2);
    const flowing = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 0.78, 9), hairMat);
    flowing.position.set(0, -0.28, -0.1);
    flowing.scale.set(1.06, 1.0, 0.56);
    flowing.castShadow = !isSoftwareGl && !isClone;
    hairPivot.add(flowing);
    const iceRibbonMat = new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.35 });
    addBraidChain(hairPivot, 0.35, -0.04, 0.24, 0.12, hairMat, iceRibbonMat, 4, isSoftwareGl, isClone);
    head.add(hairPivot);
  } else if (v.outfitStyle === 'royal-baby') {
    // Adepa Baby: soft twin curly dark puffs under her golden crown
    hairPivot = new THREE.Group();
    hairPivot.position.set(0, 0.06, -0.06);
    for (const side of [-1, 1]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 7), hairMat);
      puff.position.set(side * 0.36, 0.02, -0.02);
      puff.castShadow = !isSoftwareGl && !isClone;
      hairPivot.add(puff);
    }
    head.add(hairPivot);
  } else if (v.outfitStyle === 'rocker') {
    // Eddie: short athletic dark hair rim & crisp sideburns under green beanie
    for (const side of [-1, 1]) {
      const sideburn = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.14), hairMat);
      sideburn.position.set(side * 0.37, 0.02, 0.11);
      head.add(sideburn);
    }
    const backCrop = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.18), hairMat);
    backCrop.position.set(0, -0.08, -0.34);
    head.add(backCrop);
  } else if (v.outfitStyle === 'devil') {
    // Kweku Bonsam: sharp swept-back cropped masculine hair spikes framing horns
    for (const [sx, sy, sz, rz] of [
      [0, 0.32, -0.18, 0],
      [-0.18, 0.26, -0.22, 0.36],
      [0.18, 0.26, -0.22, -0.36],
      [0, 0.16, -0.33, 0],
    ] as const) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 5), hairMat);
      spike.position.set(sx, sy, sz);
      spike.rotation.x = -0.92;
      spike.rotation.z = rz;
      head.add(spike);
    }
  } else if (v.outfitStyle === 'blazing-hero') {
    // Chris Force: bold heroic spiky dark hair swept upward & back
    const spikes: readonly [number, number, number, number, number][] = [
      [0, 0.42, 0.04, -0.32, 0],
      [-0.18, 0.36, 0.02, -0.28, 0.4],
      [0.18, 0.36, 0.02, -0.28, -0.4],
      [-0.28, 0.24, -0.12, -0.62, 0.62],
      [0.28, 0.24, -0.12, -0.62, -0.62],
      [0, 0.33, -0.2, -0.82, 0],
      [-0.14, 0.2, -0.31, -1.02, 0.25],
      [0.14, 0.2, -0.31, -1.02, -0.25],
    ];
    for (const [sx, sy, sz, rx, rz] of spikes) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.28, 5), hairMat);
      spike.position.set(sx, sy, sz);
      spike.rotation.set(rx, 0, rz);
      spike.castShadow = !isSoftwareGl && !isClone;
      head.add(spike);
    }
  }

  // ── OPTIONAL HERO HATS & ACCESSORIES (Preserved 100%!) ────────────────────
  // Winter beanie for Eddie, Lani & Aketi (matching canon hatColor)
  if (!v.explorerGear && v.hatColor && !v.hasCrown && !v.hasHorns) {
    const hatMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(v.hatColor),
      roughness: 0.72,
      metalness: 0.08,
      transparent: isClone,
      opacity: isClone ? 0.58 : 1.0,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(v.outfitStyle === 'aketi-base' ? '#93c5fd' : v.primaryColor),
      roughness: 0.65,
      metalness: 0.1,
    });
    const beanie = new THREE.Mesh(
      new THREE.SphereGeometry(0.425, 11, 8, 0, Math.PI * 2, 0, Math.PI * 0.54),
      hatMat
    );
    beanie.position.set(0, 0.08, -0.02);
    beanie.castShadow = !isSoftwareGl && !isClone;
    head.add(beanie);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.068, 6, 12), rimMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 0.17, 0);
    head.add(cuff);

    if (v.outfitStyle === 'aketi-base') {
      const pom = new THREE.Mesh(new THREE.OctahedronGeometry(0.105, 0), coreMat);
      pom.position.set(0, 0.52, -0.04);
      head.add(pom);
    } else {
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.05), goldBeadMat);
      badge.position.set(0, 0.19, 0.42);
      head.add(badge);
    }
  }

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
    leftWing.position.set(-0.2, 0.56, -0.28);
    const lwMesh = new THREE.Mesh(wingGeo, wingMat);
    lwMesh.scale.x = -1;
    leftWing.add(lwMesh);

    rightWing = new THREE.Group();
    rightWing.position.set(0.2, 0.56, -0.28);
    const rwMesh = new THREE.Mesh(wingGeo, wingMat);
    rightWing.add(rwMesh);
    torsoGroup.add(leftWing, rightWing);
  }

  let cape: THREE.Mesh | null = null;
  if (v.hasCape) {
    const capeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(v.accentColor),
      roughness: 0.72,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });
    cape = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1.08, 2, 4), capeMat);
    cape.position.set(0, 0.12, -0.36);
    cape.rotation.x = 0.24;
    cape.castShadow = !isSoftwareGl && !isClone;
    torsoGroup.add(cape);
  }

  if (v.hasCrown) {
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.37, 0.02);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.28, 0.15, 6),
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
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.2, 4), metalTrimMat);
      prong.position.set(Math.cos(a) * 0.22, 0.17, Math.sin(a) * 0.22);
      crownGroup.add(prong);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), coreMat);
    gem.position.set(0, 0.11, 0.29);
    crownGroup.add(gem);
    head.add(crownGroup);
  }

  if (v.hasHorns) {
    const hornMat = new THREE.MeshPhysicalMaterial({
      color: 0x7f1d1d,
      roughness: 0.24,
      metalness: 0.55,
      clearcoat: 1.0,
    });
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.48, 6), hornMat);
      horn.position.set(side * 0.29, 0.36, 0.05);
      horn.rotation.z = side * -0.5;
      horn.rotation.x = 0.28;
      head.add(horn);
    }
  }

  if (v.explorerGear) {
    const hatMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(v.hatColor || '#6b4226'),
      roughness: 0.78,
      metalness: 0.08,
    });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.64, 0.065, 10), hatMat);
    brim.position.set(0, 0.27, 0);
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.28, 8), hatMat);
    dome.position.set(0, 0.41, 0);
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.405, 0.07, 8), goldBeadMat);
    hatBand.position.set(0, 0.31, 0);
    head.add(brim, dome, hatBand);

    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.58, 0.3),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(v.backpackColor || '#7c4d2b'),
        roughness: 0.74,
        metalness: 0.1,
      })
    );
    pack.position.set(0, 0.4, -0.38);
    torsoGroup.add(pack);
  }

  if (v.hasFieryAura) {
    const crestMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });
    for (const side of [-1, 1]) {
      const flare = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.44, 5), crestMat);
      flare.position.set(side * 0.58, 0.9, 0);
      flare.rotation.z = side * -0.4;
      torsoGroup.add(flare);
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

  const seed = hero.progressionOrder * 1.13 + (isClone ? 2.4 : 0);
  return {
    root,
    body,
    torsoGroup,
    head,
    hairPivot,
    skirt,
    leftLeg: leftLegBuilt.hip,
    rightLeg: rightLegBuilt.hip,
    leftShin: leftLegBuilt.shin,
    rightShin: rightLegBuilt.shin,
    leftArm: leftArmBuilt.shoulder,
    rightArm: rightArmBuilt.shoulder,
    leftForearm: leftArmBuilt.forearm,
    rightForearm: rightArmBuilt.forearm,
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
    isFemale,
    isBot: false,
    key: `hero:${hero.id}:${isClone ? 'clone' : 'live'}`,
    anim: makeFreshAnimState(seed),
  };
}

export function buildCompositeBotRig(
  style: { fur: string; belly: string; hat: string },
  accentHex: string,
  shadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean
): ActorRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const torsoGroup = new THREE.Group();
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

  torsoGroup.position.set(0, 0.62, 0);
  body.add(torsoGroup);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.42, 0.74, 8), armorMat);
  torso.position.y = 0.34;
  torso.castShadow = !isSoftwareGl;
  torsoGroup.add(torso);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.18, 0.68), accentMat);
  collar.position.set(0, 0.62, 0);
  torsoGroup.add(collar);

  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.08, 6),
    new THREE.MeshBasicMaterial({ color: accentHex })
  );
  core.rotation.x = Math.PI / 2;
  core.position.set(0, 0.34, 0.44);
  torsoGroup.add(core);

  const makeBotArm = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(side * 0.58, 0.6, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.54, 0.22), armorMat);
    arm.position.y = -0.24;
    g.add(arm);
    return g;
  };
  const leftArm = makeBotArm(-1);
  const rightArm = makeBotArm(1);
  torsoGroup.add(leftArm, rightArm);

  const heldBall = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.22, 1),
    new THREE.MeshPhysicalMaterial({ color: 0xe6f6ff, roughness: 0.18, clearcoat: 1.0 })
  );
  heldBall.position.set(0, -0.58, 0.18);
  rightArm.add(heldBall);

  const head = new THREE.Group();
  head.position.set(0, 1.1, 0);
  const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.66, 8), armorMat);
  helm.castShadow = !isSoftwareGl;
  head.add(helm);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.2, 0.14),
    new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.6, clearcoat: 1.0 })
  );
  visor.position.set(0, 0.06, 0.41);
  head.add(visor);

  for (const side of [-1, 1]) {
    const led = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.08, 0.04),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
    );
    led.position.set(side * 0.16, 0.06, 0.48);
    head.add(led);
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
  torsoGroup.add(head);

  const shieldDome = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.42, 1),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.3, depthWrite: false })
  );
  shieldDome.position.y = 1.1;
  shieldDome.visible = false;
  root.add(shieldDome);

  const frozenCube = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 2.35, 1.4),
    new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.48, depthWrite: false })
  );
  frozenCube.position.y = 1.2;
  frozenCube.visible = false;
  root.add(frozenCube);

  const curseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.15, 20),
    new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
  );
  curseRing.rotation.x = -Math.PI / 2;
  curseRing.position.y = 0.08;
  curseRing.visible = false;
  root.add(curseRing);

  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.82, 1.12, 20),
    new THREE.MeshBasicMaterial({ color: 0xfb923c, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.06;
  auraRing.visible = false;
  root.add(auraRing);

  return {
    root,
    body,
    torsoGroup,
    head,
    hairPivot: null,
    skirt: null,
    leftLeg,
    rightLeg,
    leftShin: null,
    rightShin: null,
    leftArm,
    rightArm,
    leftForearm: null,
    rightForearm: null,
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
    isFemale: false,
    isBot: true,
    key: `bot:${style.fur}:${style.hat}:${accentHex}`,
    anim: makeFreshAnimState(style.fur.charCodeAt(1) * 0.37),
  };
}

/**
 * Smooth, frame-rate-independent expressive procedural animation for local & online characters.
 * Zero heap allocations per frame.
 */
export function updateActorRigAnimation(rig: ActorRig, inp: RigPoseInput): void {
  const a = rig.anim;
  const dt = Math.max(0.001, Math.min(0.06, inp.dt));
  const targetYaw = Math.PI * 0.5 - inp.facingAngle;

  if (!a.initialized) {
    a.facingYaw = targetYaw;
    a.prevDashing = inp.dashing;
    a.prevWings = inp.wingsActive;
    a.prevCast = inp.castAnim;
    a.initialized = true;
  }

  // Smooth turn yaw + angular turn velocity for natural leaning/banking into turns
  const prevYaw = a.facingYaw;
  if (!inp.frozen) {
    a.facingYaw = dampAngle(a.facingYaw, targetYaw, 18, dt);
  }
  const rawTurnVel = wrapAngle(a.facingYaw - prevYaw) / dt;
  a.turnVel = damp(a.turnVel, THREE.MathUtils.clamp(rawTurnVel, -8, 8), 10, dt);

  rig.root.position.set(inp.px, 0, inp.pz);
  rig.body.rotation.y = a.facingYaw;

  // Smooth speed normalization: 0 = idle, ~0.4 = walk, ~1.0+ = run/sprint
  const rawSpeed = inp.frozen ? 0 : Math.min(1.4, inp.velMag / 225);
  a.speedNorm = damp(a.speedNorm, rawSpeed, 14, dt);
  const moveBlend = THREE.MathUtils.clamp(a.speedNorm / 0.22, 0, 1);
  const runBlend = THREE.MathUtils.clamp((a.speedNorm - 0.32) / 0.65, 0, 1);

  // Trigger natural subtle hop/landing squash-stretch on dash, wings takeoff, or big cast
  if (
    !inp.frozen &&
    ((inp.dashing && !a.prevDashing) ||
      (inp.wingsActive && !a.prevWings) ||
      (inp.castAnim > 0.72 && a.prevCast <= 0.72))
  ) {
    a.squash = 0.095; // brief takeoff stretch
  }
  if (!inp.dashing && a.prevDashing && !inp.frozen) {
    a.squash = -0.09; // soft landing absorption
  }
  a.prevDashing = inp.dashing;
  a.prevWings = inp.wingsActive;
  a.prevCast = inp.castAnim;

  const isAirborne = inp.wingsActive || inp.dashing;
  const targetHop = inp.frozen
    ? a.hopHeight
    : inp.wingsActive
      ? 0.42 + Math.sin(inp.animTime * 5.2 + a.idleSeed) * 0.08
      : inp.dashing
        ? 0.22
        : inp.castAnim > 0.15
          ? Math.sin(inp.castAnim * Math.PI) * 0.16
          : 0;
  a.hopHeight = damp(a.hopHeight, targetHop, isAirborne ? 11 : 13, dt);
  a.squash = damp(a.squash, 0, 11, dt);

  // Smooth throw & cast envelope blending
  a.throwBlend = damp(a.throwBlend, inp.frozen ? 0 : inp.throwAnim, 24, dt);
  a.castBlend = damp(a.castBlend, inp.frozen ? 0 : inp.castAnim, 18, dt);

  const isF = rig.isFemale;

  // Stride phase advances proportionally to actual travel speed (never moonwalks!)
  if (!inp.frozen && a.speedNorm > 0.04) {
    const baseRate = isF ? 10.6 : 9.4;
    a.stridePhase += dt * baseRate * (0.45 + a.speedNorm * 0.85);
  }
  const sp = a.stridePhase;
  const sSin = Math.sin(sp);
  const sCos = Math.cos(sp);
  const idleT = inp.animTime * (isF ? 2.85 : 2.25) + a.idleSeed;
  const breath = Math.sin(idleT);
  const idleSway = Math.sin(idleT * 0.55);

  // ── Multi-phase Throw Curve (wind-up -> whip release -> smooth follow-through) ──
  // inp.throwAnim starts at 1.0 and decays toward 0.0
  const th = a.throwBlend;
  let throwArmX = 0;
  let throwArmZ = 0;
  let throwForearmX = 0;
  let throwTorsoYaw = 0;
  let throwTorsoPitch = 0;
  let throwOffArmX = 0;
  if (th > 0.01) {
    if (th > 0.68) {
      // Wind-up / cock back
      const p = (th - 0.68) / 0.32;
      throwArmX = -2.05 * p - 0.4;
      throwArmZ = (isF ? 0.32 : 0.42) * p;
      throwForearmX = -1.25 * p;
      throwTorsoYaw = (isF ? -0.34 : -0.44) * p;
      throwTorsoPitch = -0.08 * p;
      throwOffArmX = -0.58 * p;
    } else if (th > 0.25) {
      // Explosive forward whip release
      const p = (th - 0.25) / 0.43; // 1 -> 0
      const whip = Math.sin(p * Math.PI);
      throwArmX = -1.55 * p - 0.25 * (1 - p);
      throwArmZ = -0.22 * (1 - p);
      throwForearmX = -0.35 * whip - 0.12;
      throwTorsoYaw = (isF ? 0.28 : 0.38) * (1 - p * 0.45);
      throwTorsoPitch = (isF ? 0.14 : 0.2) * whip;
      throwOffArmX = 0.24 * (1 - p);
    } else {
      // Smooth follow-through & recovery
      const p = th / 0.25;
      throwArmX = -0.25 * p;
      throwArmZ = -0.18 * p;
      throwForearmX = -0.12 * p;
      throwTorsoYaw = (isF ? 0.22 : 0.3) * p;
      throwTorsoPitch = 0.06 * p;
      throwOffArmX = 0.14 * p;
    }
  }

  // ── Body Elevation, Weight Shift, Lean & Turn Banking ────────────────────
  const strideBob = isAirborne
    ? 0
    : moveBlend * Math.abs(sSin) * (isF ? 0.135 : 0.105) * (0.55 + runBlend * 0.55);
  const idleBob = (1 - moveBlend) * breath * (isF ? 0.026 : 0.02);
  rig.body.position.y = a.hopHeight + strideBob + idleBob;

  // Natural weight-shift hip sway (more graceful & expressive for girls, steadier for boys)
  const hipSway =
    (1 - moveBlend) * idleSway * (isF ? 0.032 : 0.014) +
    moveBlend * sSin * (isF ? 0.028 : 0.012);
  rig.body.position.x = 0;

  // Gentle banking into turns + subtle hip roll
  const turnBank = THREE.MathUtils.clamp(-a.turnVel * 0.032, -0.18, 0.18);
  const hipRoll =
    turnBank +
    (moveBlend * sSin * (isF ? 0.055 : 0.024) + (1 - moveBlend) * idleSway * (isF ? 0.035 : 0.012));
  rig.body.rotation.z = hipRoll;

  // Subtle squash & stretch (height vs width) on jump/dash takeoff & landing
  const sy = 1 + a.squash;
  const sxz = 1 - a.squash * 0.48;
  rig.body.scale.set(sxz, sy, sxz);

  // Contact shadow shrinks/softens gracefully while airborne
  const shadowScale = THREE.MathUtils.clamp(1 - a.hopHeight * 0.38, 0.68, 1.04);
  rig.shadow.scale.set(shadowScale, shadowScale, 1);
  (rig.shadow.material as THREE.MeshBasicMaterial).opacity =
    (rig.key.endsWith(':clone') ? 0.28 : 0.62) * THREE.MathUtils.clamp(1 - a.hopHeight * 0.45, 0.52, 1);

  // ── Torso Counter-Twist, Athletic Forward Lean & Throw Torque ─────────────
  const forwardLean =
    (isF ? 0.04 : 0.075) * moveBlend +
    (isF ? 0.11 : 0.145) * runBlend +
    (inp.dashing ? 0.22 : 0) +
    (inp.wingsActive ? 0.18 : 0);
  const torsoCounterYaw =
    moveBlend * -sSin * (isF ? 0.11 : 0.15) * (0.6 + runBlend * 0.45) + throwTorsoYaw;
  rig.torsoGroup.rotation.x =
    forwardLean + throwTorsoPitch - a.castBlend * 0.16 + (1 - moveBlend) * breath * 0.018;
  rig.torsoGroup.rotation.y = torsoCounterYaw;
  rig.torsoGroup.rotation.z = -hipSway * 1.4 - (isF ? 0.025 : 0.008) * (1 - moveBlend) * idleSway;

  // ── Head Stabilization, Turn Lead & Expressive Idle Tilt ──────────────────
  const stunSway = inp.stunned ? Math.sin(inp.animTime * 11) * 0.22 : 0;
  rig.head.rotation.y =
    -torsoCounterYaw * 0.55 +
    THREE.MathUtils.clamp(a.turnVel * 0.045, -0.24, 0.24) +
    (1 - moveBlend) * Math.sin(idleT * 0.38) * (isF ? 0.09 : 0.06);
  rig.head.rotation.x =
    -forwardLean * 0.52 +
    (1 - moveBlend) * breath * 0.025 +
    a.castBlend * -0.14 +
    Math.sin(th * Math.PI) * 0.08;
  rig.head.rotation.z =
    (1 - moveBlend) * idleSway * (isF ? 0.065 : 0.025) - turnBank * 0.45 + stunSway;

  // ── Legs & Knees (Walk / Run / Airborne Tuck / Grounded Stance) ──────────
  if (isAirborne) {
    const glide = inp.wingsActive ? 0.25 : 0.48;
    rig.leftLeg.rotation.x = damp(rig.leftLeg.rotation.x, -glide * 0.72, 12, dt);
    rig.rightLeg.rotation.x = damp(rig.rightLeg.rotation.x, glide * 0.58, 12, dt);
    if (rig.leftShin && rig.rightShin) {
      rig.leftShin.rotation.x = damp(rig.leftShin.rotation.x, 0.58, 12, dt);
      rig.rightShin.rotation.x = damp(rig.rightShin.rotation.x, 0.38, 12, dt);
    }
  } else {
    const strideAmp = (isF ? 0.54 : 0.62) * (0.45 + runBlend * 0.68) * moveBlend;
    rig.leftLeg.rotation.x = sSin * strideAmp;
    rig.rightLeg.rotation.x = -sSin * strideAmp;
    // Slight natural knee flexion on recovery & grounded idle bend
    if (rig.leftShin && rig.rightShin) {
      const idleKnee = isF ? 0.04 : 0.08;
      const leftLift = Math.max(0, -sCos) * moveBlend * (isF ? 0.68 : 0.58) * (0.5 + runBlend * 0.65);
      const rightLift = Math.max(0, sCos) * moveBlend * (isF ? 0.68 : 0.58) * (0.5 + runBlend * 0.65);
      rig.leftShin.rotation.x = idleKnee + leftLift;
      rig.rightShin.rotation.x = idleKnee + rightLift;
    }
  }

  // Subtle foot stance & skirt sway
  rig.leftLeg.rotation.z = isF ? 0.02 : -0.025;
  rig.rightLeg.rotation.z = isF ? -0.02 : 0.025;
  if (rig.skirt) {
    rig.skirt.rotation.x =
      moveBlend * 0.14 + (inp.dashing ? 0.2 : 0) + Math.sin(sp * 2) * moveBlend * 0.035;
    rig.skirt.rotation.z = -hipRoll * 0.55;
    const flare = 1 + moveBlend * 0.06 + (isAirborne ? 0.1 : 0);
    rig.skirt.scale.set(1.06 * flare, 1.0, 0.92 * flare);
  }

  // ── Arms & Bent Elbows (Natural Swing + Throw Whip + Ability Cast) ───────
  const armSwingAmp = (isF ? 0.48 : 0.58) * (0.45 + runBlend * 0.65) * moveBlend;
  const castRaise = a.castBlend * 1.18;
  const leftIdleZ = isF ? -0.11 - breath * 0.025 : -0.16 - breath * 0.018;
  const rightIdleZ = isF ? 0.11 + breath * 0.025 : 0.16 + breath * 0.018;

  rig.leftArm.rotation.x =
    (isAirborne ? 0.28 : -sSin * armSwingAmp) + throwOffArmX - castRaise;
  rig.leftArm.rotation.z = leftIdleZ - moveBlend * (isF ? 0.04 : 0.07) - a.castBlend * 0.22;

  rig.rightArm.rotation.x =
    (isAirborne ? 0.22 : sSin * armSwingAmp * (1 - Math.min(1, th * 1.4))) +
    throwArmX -
    castRaise;
  rig.rightArm.rotation.z = rightIdleZ + throwArmZ + moveBlend * (isF ? 0.04 : 0.07) + a.castBlend * 0.22;

  if (rig.leftForearm && rig.rightForearm) {
    const baseElbow = isF ? -0.28 : -0.34;
    const runElbow = moveBlend * (isF ? -0.52 : -0.46) * (0.55 + runBlend * 0.55);
    rig.leftForearm.rotation.x = baseElbow + runElbow - a.castBlend * 0.42;
    rig.rightForearm.rotation.x =
      th > 0.02
        ? throwForearmX
        : baseElbow + runElbow - (inp.ammo > 0 ? 0.14 : 0) - a.castBlend * 0.42;
  }

  rig.heldBall.visible = inp.ammo > 0;

  // ── Secondary Hair Motion (Ponytails, Braids, Long Hair, Puffs!) ─────────
  if (rig.hairPivot) {
    const targetHairPitch =
      0.08 +
      moveBlend * (isF ? 0.36 : 0.22) * (0.55 + runBlend * 0.65) +
      (inp.dashing ? 0.42 : 0) +
      (inp.wingsActive ? 0.32 : 0) +
      Math.abs(sSin) * moveBlend * 0.14 +
      (th > 0.25 && th < 0.72 ? -0.22 : 0) +
      breath * 0.03;
    const targetHairRoll = THREE.MathUtils.clamp(-a.turnVel * 0.065, -0.38, 0.38) + sSin * moveBlend * 0.075;
    const targetHairYaw = THREE.MathUtils.clamp(a.turnVel * 0.055, -0.35, 0.35);
    a.hairPitch = damp(a.hairPitch, targetHairPitch, 9.5, dt);
    a.hairRoll = damp(a.hairRoll, targetHairRoll, 8.5, dt);
    a.hairYaw = damp(a.hairYaw, targetHairYaw, 8.5, dt);
    rig.hairPivot.rotation.set(a.hairPitch, a.hairYaw, a.hairRoll);
  }

  // ── Wings & Cape Secondary Motion ─────────────────────────────────────────
  if (rig.leftWing && rig.rightWing) {
    const flap = Math.sin(inp.animTime * (inp.wingsActive ? 20 : 5.6) + a.idleSeed) * (inp.wingsActive ? 0.56 : 0.14);
    rig.leftWing.rotation.y = 0.28 + flap;
    rig.rightWing.rotation.y = -0.28 - flap;
  }
  if (rig.cape) {
    rig.cape.rotation.x =
      0.2 +
      moveBlend * 0.36 * (0.55 + runBlend * 0.5) +
      (inp.dashing ? 0.34 : 0) +
      Math.sin(inp.animTime * 7.5 + a.idleSeed) * 0.055;
    rig.cape.rotation.z = THREE.MathUtils.clamp(-a.turnVel * 0.04, -0.22, 0.22);
  }

  // ── Status Effects & Hit Flash (Preserved 100%!) ──────────────────────────
  rig.shieldDome.visible = inp.shieldOn;
  if (inp.shieldOn) rig.shieldDome.rotation.y = inp.animTime * 1.8;
  rig.frozenCube.visible = inp.frozen;
  rig.curseRing.visible = inp.cursed;
  rig.auraRing.visible = inp.blazing || inp.healing;
  if (inp.blazing || inp.healing) {
    (rig.auraRing.material as THREE.MeshBasicMaterial).color.setHex(
      inp.blazing ? 0xfb923c : 0x34d399
    );
  }

  if (inp.hitFlash > 0.05) {
    rig.armorMat.emissive.setHex(0xffffff);
    rig.armorMat.emissiveIntensity = Math.min(1.4, inp.hitFlash * 1.8);
  } else {
    rig.armorMat.emissive.setHex(0x000000);
    rig.armorMat.emissiveIntensity = 0;
  }
}

export function updateCloneRigAnimation(
  rig: ActorRig,
  cx: number,
  cz: number,
  animTime: number,
  dt: number
): void {
  updateActorRigAnimation(rig, {
    px: cx,
    pz: cz,
    velMag: 0,
    facingAngle: Math.PI * 0.5,
    animTime,
    dt,
    throwAnim: 0,
    castAnim: 0,
    ammo: 1,
    wingsActive: false,
    dashing: false,
    shieldOn: false,
    frozen: false,
    stunned: false,
    cursed: false,
    blazing: false,
    healing: false,
    hitFlash: 0,
  });
}
