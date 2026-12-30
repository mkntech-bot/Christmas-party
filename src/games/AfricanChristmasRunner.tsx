import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import * as THREE from 'three';
import {
  RotateCcw,
  Coins,
  Star,
  ArrowLeft as ArrowLeftIcon,
  ArrowRight as ArrowRightIcon,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { setSfxMuted, sfx } from './sfx.ts';
import { useGameInput, useIsTouchDevice } from '../hooks/useGameInput.ts';
import { MobileGameShell } from '../components/mobile/MobileGameShell.tsx';
import { ActionButton } from '../components/mobile/ActionButton.tsx';
import { getRunnerTool, type RunnerToolId } from '../../shared/runnerTools.ts';
import {
  createContactShadowTexture,
  createKentePbrTextures,
  createMetalBrushedPbrTextures,
  createPbrRenderer,
  createProceduralHdriSky,
  createSandRoadPbrTextures,
  createSavannaGrassPbrTextures,
  createWoodPbrTextures,
  detectSoftwareGl,
  disposeObject3D,
  mulberry32,
  scheduleAfterDraw,
} from './threePbrKit.ts';

interface RunnerProps {
  selectedToolId?: RunnerToolId;
  onMatchEnd?: (coinsEarned: number) => void;
  onExit: () => void;
}

interface CharacterSkin {
  id: string;
  name: string;
  unlockBest: number;
  coat: string;
  scarf: string;
  accent: string;
}

const CHARACTERS: CharacterSkin[] = [
  { id: 'amara', name: 'Amara', unlockBest: 0, coat: '#FF5A65', scarf: '#FFD644', accent: '#FFF3C4' },
  { id: 'kwame', name: 'Kwame', unlockBest: 400, coat: '#28C76F', scarf: '#FFE066', accent: '#D8FFE9' },
  { id: 'zuri', name: 'Zuri', unlockBest: 900, coat: '#FFB82E', scarf: '#2194F0', accent: '#FFF6D1' },
];

const LANE_X = [-3.0, 0, 3.0];
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function buildRunnerTool3D(
  toolId: RunnerToolId,
  primaryHex: string,
  accentHex: string
): THREE.Group {
  const g = new THREE.Group();
  if (toolId === 'bare-hands') return g;

  const primMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(primaryHex),
    roughness: toolId === 'golden-drumstick' ? 0.18 : 0.42,
    metalness: toolId === 'golden-drumstick' || toolId === 'festive-spear' ? 0.86 : 0.12,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
  });
  const accMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(accentHex),
    roughness: 0.22,
    metalness: 0.78,
    clearcoat: 1.0,
    emissive: toolId === 'festive-spear' ? new THREE.Color(accentHex) : new THREE.Color(0x000000),
    emissiveIntensity: toolId === 'festive-spear' ? 0.65 : 0,
  });

  if (toolId === 'wooden-spoon') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.95, 7), primMat);
    handle.position.y = 0.45;
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), primMat);
    bowl.scale.set(1.0, 1.35, 0.45);
    bowl.position.y = 0.98;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 6, 10), accMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.72;
    g.add(handle, bowl, band);
  } else if (toolId === 'calabash') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), primMat);
    body.scale.set(1, 0.85, 1);
    body.position.y = 0.28;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.2, 8), primMat);
    neck.position.y = 0.5;
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 6, 14), accMat);
    strap.rotation.x = Math.PI / 2;
    strap.position.y = 0.28;
    g.add(body, neck, strap);
  } else if (toolId === 'kente-fan') {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 6), accMat);
    stick.position.y = 0.22;
    const fan = new THREE.Mesh(new THREE.CircleGeometry(0.36, 12, 0.2, Math.PI - 0.4), primMat);
    fan.position.y = 0.42;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.025, 6, 14, Math.PI - 0.4), accMat);
    rim.rotation.z = 0.2;
    rim.position.y = 0.42;
    g.add(stick, fan, rim);
  } else if (toolId === 'golden-drumstick') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.92, 8), primMat);
    shaft.position.y = 0.42;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), accMat);
    tip.position.y = 0.92;
    g.add(shaft, tip);
  } else if (toolId === 'festive-spear') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.45, 8), primMat);
    pole.position.y = 0.58;
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), accMat);
    head.scale.set(0.8, 1.65, 0.4);
    head.position.y = 1.42;
    g.add(pole, head);
  }
  return g;
}

function buildRunnerHeroModel(
  skin: CharacterSkin,
  toolId: RunnerToolId,
  toolPrimary: string,
  toolAccent: string,
  shadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean
) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const coatMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(skin.coat),
    roughness: 0.36,
    metalness: 0.14,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });
  const scarfMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(skin.scarf),
    roughness: 0.72,
    metalness: 0.08,
    sheen: 0.55,
    sheenColor: new THREE.Color(skin.accent),
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.78 });
  const shoeMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
    clearcoat: 0.8,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x6b4229, roughness: 0.82 });
  const hatMat = new THREE.MeshPhysicalMaterial({
    color: 0xef4444,
    roughness: 0.58,
    clearcoat: 0.3,
  });
  const pomMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 2.1),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.6 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const makeLeg = (side: -1 | 1) => {
    const g = new THREE.Group();
    g.position.set(side * 0.24, 0.76, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.44, 8), pantsMat);
    thigh.position.y = -0.22;
    thigh.castShadow = !isSoftwareGl;
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.32, 8), pantsMat);
    shin.position.y = -0.5;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.19, 0.48), shoeMat);
    shoe.position.set(0, -0.66, -0.09);
    shoe.castShadow = !isSoftwareGl;
    g.add(thigh, shin, shoe);
    return g;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  // Sculpted torso jacket with collar & belt
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.92, 10), coatMat);
  torso.position.y = 1.24;
  torso.scale.set(1.06, 1, 0.78);
  torso.castShadow = !isSoftwareGl;
  body.add(torso);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.38, 0.12, 10),
    new THREE.MeshPhysicalMaterial({ color: 0xf59e0b, metalness: 0.88, roughness: 0.22, clearcoat: 0.9 })
  );
  belt.position.y = 0.86;
  belt.scale.set(1.08, 1, 0.82);
  body.add(belt);

  // Neck scarf ring + fluttering trailing tail
  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.1, 8, 14), scarfMat);
  scarfRing.rotation.x = Math.PI / 2;
  scarfRing.position.y = 1.66;
  body.add(scarfRing);

  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.95), scarfMat);
  scarfTail.position.set(0.22, 1.56, 0.56);
  scarfTail.rotation.y = 0.18;
  body.add(scarfTail);

  const makeArm = (side: -1 | 1, withTool: boolean) => {
    const g = new THREE.Group();
    g.position.set(side * 0.52, 1.54, 0);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), coatMat);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.48, 8), coatMat);
    sleeve.position.y = -0.26;
    sleeve.castShadow = !isSoftwareGl;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), skinMat);
    hand.position.y = -0.54;
    g.add(shoulder, sleeve, hand);

    if (withTool) {
      const tool = buildRunnerTool3D(toolId, toolPrimary, toolAccent);
      tool.position.set(0, -0.56, -0.1);
      tool.rotation.x = -0.9;
      g.add(tool);
    }
    return g;
  };
  const leftArm = makeArm(-1, false);
  const rightArm = makeArm(1, true);
  body.add(leftArm, rightArm);

  // Head + Santa hat + pom-pom
  const head = new THREE.Group();
  head.position.set(0, 2.04, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), skinMat);
  skull.castShadow = !isSoftwareGl;
  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.09, 8, 16), pomMat);
  hatBrim.rotation.x = Math.PI / 2;
  hatBrim.position.y = 0.24;
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.58, 10), hatMat);
  hatCone.position.set(0, 0.52, 0.08);
  hatCone.rotation.x = 0.28;
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), pomMat);
  pom.position.set(0, 0.78, 0.22);
  head.add(skull, hatBrim, hatCone, pom);
  body.add(head);

  return { root, body, leftLeg, rightLeg, leftArm, rightArm, scarfTail, shadow };
}

function buildHolidayChickenModel(shadowTex: THREE.CanvasTexture, isSoftwareGl: boolean) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const featherMat = new THREE.MeshPhysicalMaterial({
    color: 0xfffbeb,
    roughness: 0.72,
    sheen: 0.6,
    sheenColor: 0xfef3c7,
  });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.68 });
  const combMat = new THREE.MeshPhysicalMaterial({ color: 0xef4444, roughness: 0.3, clearcoat: 0.8 });
  const beakMat = new THREE.MeshPhysicalMaterial({ color: 0xf97316, roughness: 0.32, clearcoat: 0.7 });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 1.3),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.5 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), featherMat);
  torso.scale.set(0.92, 0.88, 1.15);
  torso.position.y = 0.68;
  torso.castShadow = !isSoftwareGl;
  body.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), featherMat);
  head.position.set(0, 1.12, -0.34);
  body.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 6), beakMat);
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, 1.08, -0.64);
  body.add(beak);

  for (let i = 0; i < 3; i++) {
    const comb = new THREE.Mesh(new THREE.SphereGeometry(0.09 + (i === 1 ? 0.025 : 0), 8, 6), combMat);
    comb.position.set(0, 1.38 + (i === 1 ? 0.05 : 0), -0.44 + i * 0.12);
    body.add(comb);
  }

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.48, 6), tailMat);
  tail.position.set(0, 0.86, 0.56);
  tail.rotation.x = 0.68;
  body.add(tail);

  const makeWing = (side: -1 | 1) => {
    const g = new THREE.Group();
    g.position.set(side * 0.4, 0.72, 0);
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.52), tailMat);
    w.position.x = side * 0.12;
    g.add(w);
    return g;
  };
  const leftWing = makeWing(-1);
  const rightWing = makeWing(1);
  body.add(leftWing, rightWing);

  const makeLeg = (side: -1 | 1) => {
    const g = new THREE.Group();
    g.position.set(side * 0.16, 0.36, 0);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 6), beakMat);
    stick.position.y = -0.18;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.24), beakMat);
    foot.position.set(0, -0.34, -0.05);
    g.add(stick, foot);
    return g;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  return { root, body, leftWing, rightWing, leftLeg, rightLeg };
}

export function AfricanChristmasRunner({
  selectedToolId = 'bare-hands',
  onMatchEnd,
  onExit,
}: RunnerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const isTouchDevice = useIsTouchDevice();
  const activeTool = getRunnerTool(selectedToolId);
  const onMatchEndRef = useRef(onMatchEnd);
  onMatchEndRef.current = onMatchEnd;

  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('cp_runner_best') || 0);
    } catch {
      return 0;
    }
  });
  const [selectedChar, setSelectedChar] = useState<string>('amara');
  const [gameState, setGameState] = useState<'ready' | 'playing' | 'over'>('ready');
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [manualControlsOverride, setManualControlsOverride] = useState<boolean | null>(null);
  const showTouchControls = manualControlsOverride ?? isTouchDevice;

  const [stats, setStats] = useState({ distance: 0, coins: 0, score: 0, reward: 0 });
  const [runKey, setRunKey] = useState(0);

  const actionQueueRef = useRef<('left' | 'right' | 'jump' | 'slide')[]>([]);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const swipeStartRef = useRef<{ id: number; x: number; y: number } | null>(null);

  const skin = CHARACTERS.find((c) => c.id === selectedChar) ?? CHARACTERS[0];

  useEffect(() => {
    setSfxMuted(muted);
  }, [muted]);

  const queueAction = useCallback((action: 'left' | 'right' | 'jump' | 'slide') => {
    if (pausedRef.current) return;
    actionQueueRef.current.push(action);
  }, []);

  const togglePause = useCallback(() => {
    if (gameState !== 'playing') return;
    setPaused((p) => !p);
  }, [gameState]);

  useGameInput({
    enabled: gameState === 'playing',
    onPauseToggle: togglePause,
    onActionKey: (act) => {
      if (act === 'left' || act === 'right' || act === 'jump' || act === 'slide') {
        queueAction(act);
      }
    },
  });

  const startRun = useCallback(() => {
    sfx.portal();
    actionQueueRef.current = [];
    setPaused(false);
    setStats({ distance: 0, coins: 0, score: 0, reward: 0 });
    setGameState('playing');
    setRunKey((k) => k + 1);
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = createPbrRenderer(mount, isSoftwareGl, false);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const scene = new THREE.Scene();

    // Procedural Savanna Coastal HDRI Sky + true PMREM reflections
    const hdri = createProceduralHdriSky(renderer, 'savanna');
    scene.environment = hdri.envTexture;
    scene.add(hdri.skyMesh);
    scene.fog = new THREE.FogExp2(hdri.fogColor.getHex(), 0.0115);

    const W = Math.max(320, mount.clientWidth);
    const H = Math.max(320, mount.clientHeight);
    const camera = new THREE.PerspectiveCamera(50, W / H, 0.4, 280);
    camera.position.set(0, 5.4, 8.8);
    camera.lookAt(0, 1.5, -14);

    // Warm golden African sunlight + cool sky / warm sand Hemisphere fill + rim light
    const hemi = new THREE.HemisphereLight(0xaadfff, 0xc49450, 1.05);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1cc, 2.45);
    sun.position.set(14, 24, 16);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 90;
      const d = 26;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.03;
      sun.shadow.radius = 3.2;
    }
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0xffcf88, 0.85);
    rim.position.set(-14, 10, -24);
    scene.add(rim);

    // Paired PBR texture library
    const roadTex = createSandRoadPbrTextures(2, 18, maxAniso);
    const grassTex = createSavannaGrassPbrTextures(22, 22, maxAniso);
    const kenteTex = createKentePbrTextures(2, 1, maxAniso);
    const woodTex = createWoodPbrTextures('#8a4b20', '#45200a', 1, 1, maxAniso);
    const metalTex = createMetalBrushedPbrTextures('#ffd44a', 1, 1, maxAniso);
    const shadowTex = createContactShadowTexture();

    // Extended savanna ground plane
    const groundMat = new THREE.MeshStandardMaterial({
      map: grassTex.map,
      roughnessMap: grassTex.roughnessMap,
      bumpMap: grassTex.bumpMap,
      bumpScale: 0.14,
      roughness: 0.9,
      metalness: 0.02,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 260), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.05, -80);
    ground.receiveShadow = true;
    scene.add(ground);

    // Boulevard sandy-gold cobble road
    const roadMat = new THREE.MeshPhysicalMaterial({
      map: roadTex.map,
      roughnessMap: roadTex.roughnessMap,
      bumpMap: roadTex.bumpMap,
      bumpScale: 0.08,
      roughness: 0.68,
      metalness: 0.04,
      clearcoat: 0.25,
      clearcoatRoughness: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 220), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, -78);
    road.receiveShadow = true;
    scene.add(road);

    // Lane dividers
    const stripeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const stripeGeo = new THREE.PlaneGeometry(0.18, 2.2);
    const stripeCount = 34;
    const stripes = new THREE.InstancedMesh(stripeGeo, stripeMat, stripeCount);
    stripes.frustumCulled = false;
    scene.add(stripes);

    // Clearcoat lacquered cart materials + Kente arch materials
    const cartRedMat = new THREE.MeshPhysicalMaterial({
      color: 0xe63946,
      roughness: 0.24,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      envMapIntensity: 1.4,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: woodTex.map,
      roughnessMap: woodTex.roughnessMap,
      bumpMap: woodTex.bumpMap,
      bumpScale: 0.08,
      roughness: 0.85,
    });
    const goldMat = new THREE.MeshPhysicalMaterial({
      color: 0xffcf40,
      map: metalTex.map,
      roughnessMap: metalTex.roughnessMap,
      metalness: 0.94,
      roughness: 0.18,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.5,
    });
    const kenteMat = new THREE.MeshPhysicalMaterial({
      map: kenteTex.map,
      roughnessMap: kenteTex.roughnessMap,
      bumpMap: kenteTex.bumpMap,
      bumpScale: 0.06,
      roughness: 0.64,
      metalness: 0.14,
      sheen: 0.45,
      sheenColor: new THREE.Color('#fde047'),
    });

    // Reusable 3D builder for street carts
    const buildCart3D = () => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.05, 1.55), cartRedMat);
      body.position.y = 0.92;
      body.castShadow = !isSoftwareGl;
      body.receiveShadow = true;
      g.add(body);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.2, 1.62), goldMat);
      trim.position.y = 1.24;
      g.add(trim);

      const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.18, 1.75), woodMat);
      canopy.position.y = 1.52;
      canopy.castShadow = !isSoftwareGl;
      g.add(canopy);

      const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.16, 12);
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x3b1f0e, roughness: 0.88 });
      const hubGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.2, 8);
      for (const sx of [-1, 1]) {
        for (const sz of [-0.55, 0.55]) {
          const w = new THREE.Mesh(wheelGeo, wheelMat);
          w.rotation.z = Math.PI / 2;
          w.position.set(sx * 1.18, 0.4, sz);
          const hub = new THREE.Mesh(hubGeo, goldMat);
          hub.rotation.z = Math.PI / 2;
          hub.position.set(sx * 1.18, 0.4, sz);
          g.add(w, hub);
        }
      }
      return g;
    };

    // Reusable 3D builder for overhead Kente arch
    const buildBanner3D = () => {
      const g = new THREE.Group();
      const postGeo = new THREE.CylinderGeometry(0.13, 0.16, 3.6, 8);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, woodMat);
        post.position.set(side * 1.32, 1.8, 0);
        post.castShadow = !isSoftwareGl;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 6), goldMat);
        cap.position.set(side * 1.32, 3.65, 0);
        g.add(post, cap);
      }
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.1, 0.18), kenteMat);
      panel.position.set(0, 2.85, 0);
      panel.castShadow = !isSoftwareGl;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.18, 0.24), goldMat);
      bar.position.set(0, 2.25, 0);
      g.add(panel, bar);
      return g;
    };

    // Festive roadside coastal palms (composite curved trunks + frond crowns + holiday bulbs!)
    const palmGroups: { group: THREE.Group; z: number }[] = [];
    const palmBarkMat = new THREE.MeshStandardMaterial({
      map: woodTex.map,
      roughness: 0.9,
      metalness: 0.02,
    });
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x1e9e44,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    const bulbMats = [
      new THREE.MeshBasicMaterial({ color: 0xffe46b }),
      new THREE.MeshBasicMaterial({ color: 0xff6b70 }),
    ];

    for (let i = 0; i < 10; i++) {
      const pz = 4 - i * 11;
      for (const dir of [-1, 1]) {
        const palm = new THREE.Group();
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(dir * 0.45, 2.8, 0),
          new THREE.Vector3(dir * 0.85, 5.4, 0),
        ]);
        const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.24, 6, false), palmBarkMat);
        trunk.castShadow = !isSoftwareGl;
        palm.add(trunk);

        const crown = new THREE.Group();
        crown.position.set(dir * 0.85, 5.4, 0);
        for (let f = 0; f < 6; f++) {
          const ang = (f / 6) * Math.PI * 2;
          const frond = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.8, 4), frondMat);
          frond.rotation.z = Math.PI * 0.62;
          frond.rotation.y = ang;
          frond.position.set(Math.cos(ang) * 1.15, 0.05, Math.sin(ang) * 1.15);
          crown.add(frond);
        }
        palm.add(crown);

        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), bulbMats[i % 2]);
        bulb.position.set(dir * 0.45, 3.2, 0.24);
        palm.add(bulb);

        palm.position.set(dir * 6.9, 0, pz);
        scene.add(palm);
        palmGroups.push({ group: palm, z: pz });
      }
    }

    // ── PROCEDURAL INSTANCING (Grass tufts, curb cobblestones, golden breeze motes) ──
    const rng = mulberry32(202612);
    const tuftCount = 130;
    const tuftGeo = new THREE.ConeGeometry(0.26, 0.85, 5);
    const tuftMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
    const tuftSeeds = new Float32Array(tuftCount * 3);
    for (let i = 0; i < tuftCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      tuftSeeds[i * 3] = side * (6.2 + rng() * 16);
      tuftSeeds[i * 3 + 1] = 6 - rng() * 116;
      tuftSeeds[i * 3 + 2] = 0.65 + rng() * 0.85;
      _color.setHSL(0.3 + (rng() - 0.5) * 0.08, 0.58 + rng() * 0.2, 0.34 + rng() * 0.16);
      tufts.setColorAt(i, _color);
    }
    tufts.frustumCulled = false;
    if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
    scene.add(tufts);

    const curbCount = 80;
    const curbGeo = new THREE.BoxGeometry(0.45, 0.24, 1.15);
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xc29248, roughness: 0.78 });
    const curbs = new THREE.InstancedMesh(curbGeo, curbMat, curbCount);
    curbs.frustumCulled = false;
    scene.add(curbs);

    const moteCount = 90;
    const moteGeo = new THREE.OctahedronGeometry(0.1, 0);
    const moteMat = new THREE.MeshBasicMaterial({ color: 0xffe494, transparent: true, opacity: 0.72 });
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    const moteSeeds = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      moteSeeds[i * 3] = (rng() - 0.5) * 26;
      moteSeeds[i * 3 + 1] = 0.8 + rng() * 8;
      moteSeeds[i * 3 + 2] = 6 - rng() * 64;
    }
    motes.frustumCulled = false;
    scene.add(motes);

    // Distant sculpted savanna hills / baobab silhouettes along horizon
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x2c8c42, roughness: 0.92 });
    for (let i = 0; i < 7; i++) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(14 + (i % 3) * 5, 16, 10), hillMat);
      hill.scale.set(1.6, 0.48, 0.9);
      hill.position.set(-60 + i * 20, -2, -108 - (i % 2) * 18);
      scene.add(hill);
    }

    // Hero runner & Holiday Chicken 3D composite models
    const heroRig = buildRunnerHeroModel(
      skin,
      activeTool.id,
      activeTool.primaryColor,
      activeTool.accentColor,
      shadowTex,
      isSoftwareGl
    );
    scene.add(heroRig.root);

    const chickenRig = buildHolidayChickenModel(shadowTex, isSoftwareGl);
    scene.add(chickenRig.root);

    // Dynamic obstacle & coin pools
    interface Obs {
      id: number;
      lane: number;
      z: number;
      kind: 'cart' | 'banner';
      mesh: THREE.Group;
    }
    interface CoinItem {
      id: number;
      lane: number;
      z: number;
      mesh: THREE.Group;
    }
    const coinGeoDisc = new THREE.CylinderGeometry(0.46, 0.46, 0.14, 16);
    const coinGeoRim = new THREE.TorusGeometry(0.46, 0.06, 8, 16);
    const makeCoin3D = () => {
      const g = new THREE.Group();
      const disc = new THREE.Mesh(coinGeoDisc, goldMat);
      disc.rotation.x = Math.PI / 2;
      const rimMesh = new THREE.Mesh(coinGeoRim, goldMat);
      g.add(disc, rimMesh);
      return g;
    };

    const obstacles: Obs[] = [];
    const coinItems: CoinItem[] = [];
    let nextId = 1;

    const isPlaying = gameState === 'playing';
    let laneIdx = 1;
    let lanePos = 1;
    let jumpY = 0;
    let jumpVel = 0;
    let slideTimer = 0;
    let speed = 22; // meters/sec
    let distance = 0;
    let coins = 0;
    let spawnTimer = 0.85;
    let coinTimer = 0.4;
    let worldScroll = 0;
    let animTime = 0;
    let lastTs = performance.now();
    let frameId = 0;
    let alive = true;
    let lastStatPush = 0;

    const syncSize = () => {
      const nw = Math.max(320, mount.clientWidth);
      const nh = Math.max(320, mount.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh, false);
    };
    const ro = new ResizeObserver(syncSize);
    ro.observe(mount);

    const loop = (now: number) => {
      if (!alive) return;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      if (isPlaying && !pausedRef.current) {
        animTime += dt;
        while (actionQueueRef.current.length > 0) {
          const act = actionQueueRef.current.shift()!;
          if (act === 'left' && laneIdx > 0) laneIdx -= 1;
          if (act === 'right' && laneIdx < 2) laneIdx += 1;
          if (act === 'jump' && jumpY <= 0.05) {
            jumpVel = 12.6;
            slideTimer = 0;
            sfx.jump();
          }
          if (act === 'slide') {
            slideTimer = 0.56;
            if (jumpY > 0) jumpVel = -16;
          }
        }

        lanePos += (laneIdx - lanePos) * Math.min(1, dt * 15);
        if (jumpY > 0 || jumpVel > 0) {
          jumpY += jumpVel * dt;
          jumpVel -= 32 * dt;
          if (jumpY <= 0) {
            jumpY = 0;
            jumpVel = 0;
          }
        }
        if (slideTimer > 0) slideTimer = Math.max(0, slideTimer - dt);

        speed = Math.min(42, speed + dt * 0.72);
        distance += speed * dt * 1.1;
        worldScroll += speed * dt;

        // Scroll road & turf PBR UVs smoothly
        roadTex.map.offset.y = worldScroll * 0.085;
        roadTex.roughnessMap.offset.y = worldScroll * 0.085;
        roadTex.bumpMap.offset.y = worldScroll * 0.085;
        grassTex.map.offset.y = worldScroll * 0.085;
        grassTex.bumpMap.offset.y = worldScroll * 0.085;

        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnTimer = Math.max(0.58, 1.32 - (speed - 22) * 0.025);
          const kind: 'cart' | 'banner' = Math.random() > 0.38 ? 'cart' : 'banner';
          const mesh = kind === 'cart' ? buildCart3D() : buildBanner3D();
          const lane = Math.floor(Math.random() * 3);
          mesh.position.set(LANE_X[lane], 0, -96);
          scene.add(mesh);
          obstacles.push({ id: nextId++, lane, z: -96, kind, mesh });
        }

        coinTimer -= dt;
        if (coinTimer <= 0) {
          coinTimer = 0.48 + Math.random() * 0.35;
          const cl = Math.floor(Math.random() * 3);
          for (const dz of [0, -3.5, -7.0]) {
            const cm = makeCoin3D();
            cm.position.set(LANE_X[cl], 1.15, -96 + dz);
            scene.add(cm);
            coinItems.push({ id: nextId++, lane: cl, z: -96 + dz, mesh: cm });
          }
        }

        for (let i = obstacles.length - 1; i >= 0; i--) {
          const obs = obstacles[i];
          obs.z += speed * dt;
          obs.mesh.position.z = obs.z;
          if (obs.z > -1.3 && obs.z < 1.3 && obs.lane === laneIdx) {
            const cleared =
              (obs.kind === 'cart' && jumpY > 1.35) || (obs.kind === 'banner' && slideTimer > 0);
            if (!cleared) {
              alive = false;
              sfx.error();
              const finalScore = Math.floor(distance) + coins * 15;
              const bonusMul = 1 + activeTool.coinBonusPct / 100;
              const rewardCoins = Math.min(240, Math.max(20, Math.round((coins * 3 + distance * 0.25) * bonusMul)));
              onMatchEndRef.current?.(rewardCoins);
              setStats({ distance: Math.floor(distance), coins, score: finalScore, reward: rewardCoins });
              setBestScore((prev) => {
                const next = Math.max(prev, finalScore);
                try {
                  localStorage.setItem('cp_runner_best', String(next));
                } catch {
                  // Ignore storage errors
                }
                return next;
              });
              setGameState('over');
              return;
            }
          }
          if (obs.z > 14) {
            scene.remove(obs.mesh);
            obstacles.splice(i, 1);
          }
        }

        for (let i = coinItems.length - 1; i >= 0; i--) {
          const c = coinItems[i];
          c.z += speed * dt;
          c.mesh.position.z = c.z;
          c.mesh.rotation.y = animTime * 4 + c.id;
          if (c.z > -1.6 && c.z < 1.6 && c.lane === laneIdx) {
            coins += 1;
            sfx.coin();
            scene.remove(c.mesh);
            coinItems.splice(i, 1);
            continue;
          }
          if (c.z > 12) {
            scene.remove(c.mesh);
            coinItems.splice(i, 1);
          }
        }

        if (now - lastStatPush > 90) {
          lastStatPush = now;
          setStats({
            distance: Math.floor(distance),
            coins,
            score: Math.floor(distance) + coins * 15,
            reward: 0,
          });
        }
      } else {
        animTime += dt * 0.65;
      }

      // Scroll roadside palm trees & instanced scenery
      for (const p of palmGroups) {
        p.z = ((p.z + (isPlaying && !pausedRef.current ? speed * dt : 0) + 106) % 110) - 104;
        p.group.position.z = p.z;
      }

      let si = 0;
      for (const laneLine of [-1.5, 1.5]) {
        for (let j = 0; j < 17; j++) {
          const sz = (((j * 7) + worldScroll) % 119) - 108;
          _dummy.position.set(laneLine, 0.02, sz);
          _dummy.rotation.set(-Math.PI / 2, 0, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          stripes.setMatrixAt(si++, _dummy.matrix);
        }
      }
      stripes.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < curbCount; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const idx = Math.floor(i / 2);
        const cz = (((idx * 2.95) + worldScroll) % 118) - 106;
        _dummy.position.set(side * 5.45, 0.1, cz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        curbs.setMatrixAt(i, _dummy.matrix);
      }
      curbs.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < tuftCount; i++) {
        const tx = tuftSeeds[i * 3];
        const tz = (((tuftSeeds[i * 3 + 1] + 110) + worldScroll) % 118) - 108;
        const sc = tuftSeeds[i * 3 + 2];
        _dummy.position.set(tx, 0.36 * sc, tz);
        _dummy.rotation.set(0, i, Math.sin(animTime * 2.8 + i) * 0.14);
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        tufts.setMatrixAt(i, _dummy.matrix);
      }
      tufts.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < moteCount; i++) {
        const mx = moteSeeds[i * 3] + Math.sin(animTime + i) * 0.5;
        const my = moteSeeds[i * 3 + 1] + Math.cos(animTime * 1.4 + i) * 0.35;
        const mz = (((moteSeeds[i * 3 + 2] + 64) + worldScroll * 0.45) % 68) - 58;
        _dummy.position.set(mx, my, mz);
        _dummy.rotation.set(animTime, animTime * 0.7, 0);
        _dummy.scale.setScalar(0.8 + (i % 3) * 0.25);
        _dummy.updateMatrix();
        motes.setMatrixAt(i, _dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;

      // Animate articulated Hero Runner
      const runnerX = LANE_X[0] + lanePos * 3.0;
      const strideFreq = 12 + (speed - 22) * 0.25;
      const phase = animTime * strideFreq;
      const running = isPlaying && jumpY <= 0.05 && slideTimer <= 0;
      const bob = running ? Math.abs(Math.sin(phase)) * 0.22 : 0;
      const legSwing = running ? Math.sin(phase) * 0.85 : jumpY > 0.05 ? 0.55 : 0;
      const armSwing = running ? Math.cos(phase) * 0.85 : 0;

      heroRig.root.position.set(runnerX, 0, 0);
      heroRig.body.position.y = jumpY + bob;
      heroRig.body.scale.y = slideTimer > 0 ? 0.58 : 1;
      heroRig.body.rotation.x = slideTimer > 0 ? 0.5 : isPlaying ? -0.14 : 0;
      heroRig.leftLeg.rotation.x = legSwing;
      heroRig.rightLeg.rotation.x = -legSwing;
      heroRig.leftArm.rotation.x = armSwing;
      heroRig.rightArm.rotation.x = -armSwing;
      heroRig.scarfTail.rotation.x = Math.sin(animTime * 16) * 0.16;

      // Animate Holiday Chicken racing ahead!
      const cLaneX = Math.sin(animTime * 1.15) * 2.8;
      const cZ = -10.8 + Math.sin(animTime * 2.2) * 1.4;
      chickenRig.root.position.set(cLaneX, 0, cZ);
      chickenRig.body.position.y = Math.abs(Math.sin(animTime * 18)) * 0.35;
      chickenRig.leftWing.rotation.z = 0.2 + Math.sin(animTime * 22) * 0.5;
      chickenRig.rightWing.rotation.z = -0.2 - Math.sin(animTime * 22) * 0.5;
      chickenRig.leftLeg.rotation.x = Math.sin(animTime * 18) * 0.7;
      chickenRig.rightLeg.rotation.x = -Math.sin(animTime * 18) * 0.7;

      // Smooth follow camera damping
      camera.position.x = THREE.MathUtils.damp(camera.position.x, runnerX * 0.48, 6, dt);
      camera.lookAt(runnerX * 0.28, 1.45, -14);

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        scheduleAfterDraw(renderer, () => loop(performance.now()), (id) => {
          frameId = id;
        });
      } else {
        frameId = requestAnimationFrame(loop);
      }
    };

    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Ignore shader warm-up error on unusual drivers
      }
    }
    frameId = requestAnimationFrame(loop);

    return () => {
      alive = false;
      ro.disconnect();
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      roadTex.dispose();
      grassTex.dispose();
      kenteTex.dispose();
      woodTex.dispose();
      metalTex.dispose();
      shadowTex.dispose();
      hdri.dispose();
      coinGeoDisc.dispose();
      coinGeoRim.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [gameState, runKey, skin.id, skin.coat, skin.scarf, skin.accent, activeTool.id, activeTool.primaryColor, activeTool.accentColor, activeTool.coinBonusPct]);

  const handleSwipeDown = (e: PointerEvent<HTMLDivElement>) => {
    if (gameState !== 'playing' || paused) return;
    swipeStartRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };

  const handleSwipeUp = (e: PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start || start.id !== e.pointerId) return;
    swipeStartRef.current = null;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) queueAction(dx > 0 ? 'right' : 'left');
    else queueAction(dy > 0 ? 'slide' : 'jump');
  };

  return (
    <MobileGameShell
      title="African Christmas Runner"
      subtitle="Swipe or Tap Controls"
      exitLabel="Leave"
      floatingHud
      muted={muted}
      onToggleMute={() => setMuted((m) => !m)}
      paused={paused}
      onTogglePause={gameState === 'playing' ? togglePause : undefined}
      onRestart={gameState !== 'ready' ? startRun : undefined}
      onExit={onExit}
      showControlsToggle
      controlsVisible={showTouchControls}
      onToggleControls={() => setManualControlsOverride(!showTouchControls)}
      topLeftHud={
        <div className="relative flex items-center gap-2 pl-9 pr-4 py-1 rounded-2xl party-hud-pill min-w-[92px]">
          <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-gradient-to-b from-[#4FC2FF] to-[#1272D9] border-[2.5px] border-[#092042] flex items-center justify-center shadow">
            <Star className="w-6 h-6 text-[#FFE46B] fill-[#FFE46B]" />
          </div>
          <span className="text-lg font-black text-[#FFE46B] party-stroke-text tabular-nums leading-none">
            {stats.score}
          </span>
        </div>
      }
      topRightHud={
        <div className="flex items-center rounded-2xl party-hud-pill overflow-hidden">
          <div className="flex items-center gap-1 px-2.5 py-1.5 border-r border-white/15">
            <Coins className="w-4 h-4 text-[#FFE46B]" />
            <span className="text-sm font-black text-white party-stroke-text tabular-nums">
              {stats.coins}
            </span>
          </div>
          <div className="flex flex-col items-center px-2.5 py-1 leading-none">
            <span className="text-xs font-black text-[#FFE46B] party-stroke-text tabular-nums">
              {bestScore}
            </span>
            <span className="text-[8px] font-black text-[#9CD8FF] uppercase">Best</span>
          </div>
        </div>
      }
    >
      <div
        onPointerDown={handleSwipeDown}
        onPointerUp={handleSwipeUp}
        onPointerCancel={() => {
          swipeStartRef.current = null;
        }}
        className="relative w-full h-full overflow-hidden touch-none"
      >
        <div ref={mountRef} className="w-full h-full block touch-none" />

        {gameState === 'ready' && (
          <div className="absolute inset-0 bg-[rgba(10,36,76,0.48)] flex items-center justify-center p-4">
            <div className="max-w-sm w-full party-card rounded-[32px] p-6 text-center space-y-4">
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#1C66BD] border-2 border-[#0B2852] text-[#FFE46B] text-[11px] font-black uppercase tracking-[0.18em]">
                Coastal Holiday Dash
              </div>
              <h3 className="font-display text-3xl font-bold text-[#102B54]">
                African Christmas Runner
              </h3>
              <p className="text-xs sm:text-sm text-[#2A4A7A] font-medium">
                Swipe or tap buttons to dodge red carts, slide under banners, and grab golden coins!
              </p>

              <div className="grid grid-cols-3 gap-2.5">
                {CHARACTERS.map((char) => {
                  const unlocked = bestScore >= char.unlockBest;
                  const active = selectedChar === char.id;
                  return (
                    <button
                      key={char.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        sfx.click();
                        setSelectedChar(char.id);
                      }}
                      className={`p-2.5 rounded-2xl border-[3px] text-xs font-extrabold transition-transform ${
                        active
                          ? 'border-[#1266C4] bg-[#D6ECFF] text-[#0E2E5C] -translate-y-0.5 shadow-[0_3px_0_#0D4180]'
                          : unlocked
                            ? 'border-[#163A6B]/25 bg-white text-[#234572]'
                            : 'border-[#163A6B]/15 bg-[#E5ECF4] text-[#6E84A3] opacity-75 cursor-not-allowed'
                      }`}
                    >
                      <div
                        className="w-8 h-8 rounded-full mx-auto mb-1 border-2 border-[#163A6B]"
                        style={{ backgroundColor: char.coat }}
                      />
                      <span className="block truncate">{char.name}</span>
                      <span className="block text-[10px] font-bold mt-0.5">
                        {unlocked ? 'Ready' : `${char.unlockBest}`}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={startRun}
                className="game-btn-gold w-full py-3.5 rounded-2xl border-[3px] border-[#6E3B00] font-display text-xl font-bold tracking-wider"
              >
                PLAY
              </button>
            </div>
          </div>
        )}

        {gameState === 'over' && (
          <div className="absolute inset-0 bg-[rgba(10,36,76,0.58)] flex items-center justify-center p-4">
            <div className="max-w-xs w-full party-card rounded-[32px] p-6 text-center space-y-4">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#1C66BD]">
                Run Complete
              </p>
              <h3 className="font-display text-4xl font-bold text-[#102B54] tabular-nums">
                {stats.score} pts
              </h3>
              <p className="text-xs sm:text-sm text-[#2A4A7A] font-bold tabular-nums">
                {stats.distance}m · {stats.coins} coins · Best {bestScore}
              </p>
              {stats.reward > 0 && (
                <p className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fef3c7] border border-[#f59e0b] text-xs font-black text-[#92400e]">
                  +{stats.reward} Shop Coins Earned!
                </p>
              )}
              <button
                type="button"
                onClick={startRun}
                className="game-btn-gold w-full py-3.5 rounded-2xl border-[3px] border-[#6E3B00] inline-flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider"
              >
                <RotateCcw className="w-4 h-4" />
                Run Again
              </button>
            </div>
          </div>
        )}

        {showTouchControls && gameState === 'playing' && (
          <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-4 sm:px-6 pb-5 safe-game-shell">
            <div className="pointer-events-auto flex items-center gap-3">
              <ActionButton
                variant="sky"
                size="lg"
                icon={<ArrowLeftIcon className="w-7 h-7" />}
                aria-label="Move left"
                disabled={paused}
                onTap={() => queueAction('left')}
              />
              <ActionButton
                variant="sky"
                size="lg"
                icon={<ArrowRightIcon className="w-7 h-7" />}
                aria-label="Move right"
                disabled={paused}
                onTap={() => queueAction('right')}
              />
            </div>

            <div className="pointer-events-auto flex items-end gap-3">
              <ActionButton
                variant="purple"
                size="md"
                icon={<ArrowDown className="w-6 h-6" />}
                aria-label="Slide"
                disabled={paused}
                onTap={() => queueAction('slide')}
              />
              <ActionButton
                variant="gold"
                size="xl"
                icon={<ArrowUp className="w-9 h-9" />}
                aria-label="Jump"
                disabled={paused}
                onTap={() => queueAction('jump')}
              />
            </div>
          </div>
        )}
      </div>
    </MobileGameShell>
  );
}
