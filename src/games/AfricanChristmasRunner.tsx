import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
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

export function AfricanChristmasRunner({
  selectedToolId = 'bare-hands',
  onMatchEnd,
  onExit,
}: RunnerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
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
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let W = Math.max(320, container.clientWidth);
    let H = Math.max(320, container.clientHeight);
    let dpr = Math.min(2, window.devicePixelRatio || 1);

    const syncSize = () => {
      W = Math.max(320, container.clientWidth);
      H = Math.max(320, container.clientHeight);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(container);

    const isPlaying = gameState === 'playing';
    let laneIdx = 1;
    let lanePos = 1; // smooth 0..2
    let jumpZ = 0;
    let jumpVel = 0;
    let slideTimer = 0;
    let speed = 340;
    let distance = 0;
    let coins = 0;
    let spawnTimer = 0.9;
    let coinTimer = 0.45;
    let bgScroll = 0;
    let animTime = 0;
    let lastTs = performance.now();
    let rafId = 0;
    let alive = true;
    let lastStatPush = 0;

    interface Obs {
      lane: number;
      z: number;
      kind: 'cart' | 'banner';
    }
    interface CoinItem {
      lane: number;
      z: number;
    }

    const obstacles: Obs[] = [];
    const coinItems: CoinItem[] = [];

    const horizonY = () => H * 0.34;
    const nearY = () => H * 0.84;

    const laneScreenPos = (laneFloat: number, z: number) => {
      const t = 1 - Math.min(1, z / 900);
      const hy = horizonY();
      const ny = nearY();
      const y = hy + (ny - hy) * (t * t * 0.72 + t * 0.28);
      const roadHalfNear = Math.min(W * 0.46, 360);
      const roadHalfFar = Math.min(W * 0.14, 95);
      const roadHalf = roadHalfFar + (roadHalfNear - roadHalfFar) * t;
      const offset = (laneFloat - 1) * 0.64;
      const x = W / 2 + offset * roadHalf;
      return { x, y, scale: 0.32 + 0.78 * t };
    };

    const drawScene = () => {
      ctx.save();
      ctx.scale(dpr, dpr);

      const hy = horizonY();
      const roadHalfNear = Math.min(W * 0.46, 360);
      const roadHalfFar = Math.min(W * 0.14, 95);

      // Bright joyful coastal sky
      const sky = ctx.createLinearGradient(0, 0, 0, hy + 20);
      sky.addColorStop(0, '#1FA5FF');
      sky.addColorStop(0.65, '#68D8FF');
      sky.addColorStop(1, '#FFE69C');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, hy + 24);

      // Fluffy cartoon clouds
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      for (const [cx, cy, cs] of [
        [W * 0.18, hy * 0.36, 1],
        [W * 0.82, hy * 0.44, 0.9],
        [W * 0.52, hy * 0.25, 0.75],
      ]) {
        ctx.beginPath();
        ctx.arc(cx - 22 * cs, cy, 18 * cs, 0, Math.PI * 2);
        ctx.arc(cx, cy - 10 * cs, 24 * cs, 0, Math.PI * 2);
        ctx.arc(cx + 24 * cs, cy, 18 * cs, 0, Math.PI * 2);
        ctx.fill();
      }

      // Warm sunny orb
      ctx.fillStyle = '#FFE46B';
      ctx.strokeStyle = '#FFF6C8';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(W / 2, hy - 6, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bright tropical turf sides
      ctx.fillStyle = '#38C25B';
      ctx.fillRect(0, hy, W, H - hy);

      // Extruded sunlit sandy-gold boulevard road
      ctx.fillStyle = '#FFE194';
      ctx.strokeStyle = '#9C621C';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(W / 2 - roadHalfFar, hy);
      ctx.lineTo(W / 2 + roadHalfFar, hy);
      ctx.lineTo(W / 2 + roadHalfNear, H + 8);
      ctx.lineTo(W / 2 - roadHalfNear, H + 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Dashed bright lane stripes
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 4;
      ctx.setLineDash([18, 16]);
      for (const offset of [-0.32, 0.32]) {
        ctx.beginPath();
        ctx.moveTo(W / 2 + roadHalfFar * offset, hy);
        ctx.lineTo(W / 2 + roadHalfNear * offset, H);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Festive palm trees strung with glowing holiday bulbs
      for (let i = 0; i < 6; i++) {
        const z = (i * 155 - bgScroll + 930) % 930;
        const t = 1 - z / 930;
        const py = hy + (H - hy + 20) * (t * t * 0.72 + t * 0.28);
        const roadHalf = roadHalfFar + (roadHalfNear - roadHalfFar) * t;
        for (const dir of [-1, 1]) {
          const px = W / 2 + dir * (roadHalf + 26 + 34 * t);
          const treeH = 44 + 88 * t;
          ctx.strokeStyle = '#6E3E16';
          ctx.lineWidth = 5 + 7 * t;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + dir * 10 * t, py - treeH);
          ctx.stroke();

          ctx.fillStyle = '#26AD4B';
          ctx.strokeStyle = '#145D28';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(px + dir * 10 * t, py - treeH, 20 + 22 * t, 9 + 8 * t, dir * 0.22, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = i % 2 === 0 ? '#FFE46B' : '#FF6B70';
          ctx.beginPath();
          ctx.arc(px + dir * 4 * t, py - treeH * 0.56, 3 + 3 * t, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Coins
      for (const c of coinItems) {
        const pos = laneScreenPos(c.lane, c.z);
        ctx.fillStyle = '#FFC926';
        ctx.strokeStyle = '#7A4200';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y - 26 * pos.scale, 14 * pos.scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFF7B8';
        ctx.beginPath();
        ctx.arc(pos.x - 3 * pos.scale, pos.y - 29 * pos.scale, 4 * pos.scale, 0, Math.PI * 2);
        ctx.fill();
      }

      // Obstacles (chunky 3D outlined street carts & overhead Kente arches)
      for (const obs of [...obstacles].sort((a, b) => b.z - a.z)) {
        const pos = laneScreenPos(obs.lane, obs.z);
        if (obs.kind === 'cart') {
          const w = 96 * pos.scale;
          const h = 52 * pos.scale;
          ctx.fillStyle = 'rgba(72,42,8,0.22)';
          ctx.beginPath();
          ctx.ellipse(pos.x, pos.y + 4, w * 0.52, 9 * pos.scale, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FF4D57';
          ctx.strokeStyle = '#66141A';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(pos.x - w / 2, pos.y - h, w, h, 10 * pos.scale);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFE05C';
          ctx.fillRect(pos.x - w / 2 + 4, pos.y - h + 8 * pos.scale, w - 8, 9 * pos.scale);
        } else {
          const w = 118 * pos.scale;
          ctx.strokeStyle = '#124024';
          ctx.fillStyle = '#25B864';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(pos.x - w / 2, pos.y - 102 * pos.scale, w, 34 * pos.scale, 7 * pos.scale);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FFD43B';
          ctx.fillRect(pos.x - w / 2 + 4, pos.y - 78 * pos.scale, w - 8, 8 * pos.scale);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 4 * pos.scale;
          ctx.beginPath();
          ctx.moveTo(pos.x - w / 2 + 4, pos.y - 100 * pos.scale);
          ctx.lineTo(pos.x - w / 2 + 4, pos.y);
          ctx.moveTo(pos.x + w / 2 - 4, pos.y - 100 * pos.scale);
          ctx.lineTo(pos.x + w / 2 - 4, pos.y);
          ctx.stroke();
        }
      }

      // Cute animated Holiday Chicken being chased ahead on the boulevard!
      const chickenLane = 1 + Math.sin(animTime * 1.15) * 0.92;
      const chickenZ = 215 + Math.sin(animTime * 2.2) * 18;
      const cPos = laneScreenPos(chickenLane, chickenZ);
      const cScale = Math.max(0.75, cPos.scale * 1.12);
      const cBob = Math.abs(Math.sin(animTime * 18)) * 8 * cScale;
      const cFlap = Math.sin(animTime * 24) * 0.4;
      const cLeg = Math.sin(animTime * 18) * 6 * cScale;
      ctx.save();
      ctx.translate(cPos.x, cPos.y);
      // Chicken shadow
      ctx.fillStyle = 'rgba(72,42,8,0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 4 * cScale, 16 * cScale, 5.5 * cScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.translate(0, -cBob);
      // Running legs
      ctx.strokeStyle = '#ea580c';
      ctx.lineWidth = 3 * cScale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4 * cScale, -10 * cScale);
      ctx.lineTo(-4 * cScale - cLeg * 0.6, 2 * cScale);
      ctx.moveTo(4 * cScale, -10 * cScale);
      ctx.lineTo(4 * cScale + cLeg * 0.6, 2 * cScale);
      ctx.stroke();
      // Flapping wings
      ctx.save();
      ctx.rotate(-0.2 + cFlap);
      ctx.fillStyle = '#fef3c7';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.2 * cScale;
      ctx.beginPath();
      ctx.ellipse(-15 * cScale, -19 * cScale, 8 * cScale, 5 * cScale, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.rotate(0.2 - cFlap);
      ctx.fillStyle = '#fef3c7';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.2 * cScale;
      ctx.beginPath();
      ctx.ellipse(15 * cScale, -19 * cScale, 8 * cScale, 5 * cScale, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // Plump tail feathers
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(0, -14 * cScale, 9 * cScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Body
      ctx.fillStyle = '#fffdf7';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.4 * cScale;
      ctx.beginPath();
      ctx.ellipse(0, -21 * cScale, 14 * cScale, 12.5 * cScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Bright red comb
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(-3 * cScale, -35 * cScale, 4 * cScale, 0, Math.PI * 2);
      ctx.arc(2 * cScale, -36.5 * cScale, 4.5 * cScale, 0, Math.PI * 2);
      ctx.arc(7 * cScale, -34 * cScale, 3.8 * cScale, 0, Math.PI * 2);
      ctx.fill();
      // Cute tail tuft / beak accent
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(0, -27 * cScale);
      ctx.lineTo(5 * cScale, -24 * cScale);
      ctx.lineTo(-5 * cScale, -24 * cScale);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Articulated running cartoon character chasing the chicken!
      const pPos = laneScreenPos(lanePos, 45);
      const strideFreq = 12 + (speed - 340) * 0.015;
      const runPhase = animTime * strideFreq;
      const isRunning = isPlaying && jumpZ <= 1 && slideTimer <= 0;
      const bob = isRunning ? Math.abs(Math.sin(runPhase)) * 8 : 0;
      const legSwing = isRunning ? Math.sin(runPhase) * 14 : jumpZ > 1 ? 10 : 0;
      const armSwing = isRunning ? Math.cos(runPhase) * 14 : 0;
      const torsoLean = isPlaying ? 0.14 : 0;
      const pY = pPos.y - jumpZ - bob;
      const pH = slideTimer > 0 ? 30 : 48;

      // Ground contact shadow
      ctx.fillStyle = 'rgba(72,42,8,0.28)';
      ctx.beginPath();
      ctx.ellipse(pPos.x, pPos.y + 6, 26, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(pPos.x, pY);
      ctx.rotate(torsoLean);

      // Alternating Running Legs + Shoes (behind/below torso)
      const drawLeg = (xOff: number, lift: number, back: boolean) => {
        ctx.strokeStyle = '#122238';
        ctx.lineWidth = 3;
        ctx.fillStyle = back ? '#1e3a5f' : '#2563eb';
        ctx.beginPath();
        ctx.roundRect(xOff - 5.5, -18 - Math.max(0, lift) * 0.65, 11, 20 - Math.max(0, lift) * 0.35, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.roundRect(xOff - 7, -3 - Math.max(0, lift) * 0.9, 14, 8, 4);
        ctx.fill();
        ctx.stroke();
      };
      if (slideTimer > 0) {
        drawLeg(-14, 4, true);
        drawLeg(12, 8, false);
      } else {
        drawLeg(-9, legSwing, legSwing < 0);
        drawLeg(9, -legSwing, legSwing >= 0);
      }

      // Left swinging arm
      ctx.save();
      ctx.translate(-21, -pH + 10);
      ctx.rotate((armSwing * 0.04) - 0.15);
      ctx.fillStyle = skin.coat;
      ctx.strokeStyle = '#122238';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.roundRect(-5, 0, 10, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#6B4229';
      ctx.beginPath();
      ctx.arc(0, 24, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Torso jacket
      ctx.fillStyle = skin.coat;
      ctx.strokeStyle = '#122238';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.roundRect(-19, -pH - 12, 38, pH - 2, 13);
      ctx.fill();
      ctx.stroke();

      // Fluttering scarf tail synced with speed!
      const scarfWave = Math.sin(animTime * 16) * 6;
      ctx.fillStyle = skin.scarf;
      ctx.beginPath();
      ctx.roundRect(-24, -pH - 2, 48, 9, 4.5);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(14, -pH + 2);
      ctx.quadraticCurveTo(32, -pH + 10 + scarfWave, 42, -pH + 18 + scarfWave * 0.7);
      ctx.lineTo(35, -pH + 24 + scarfWave * 0.7);
      ctx.quadraticCurveTo(25, -pH + 16 + scarfWave, 10, -pH + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Right swinging arm + Equipped Runner Tool visibly in hand!
      ctx.save();
      ctx.translate(21, -pH + 10);
      ctx.rotate((-armSwing * 0.04) - 0.35);
      ctx.fillStyle = skin.coat;
      ctx.strokeStyle = '#122238';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.roundRect(-5, 0, 10, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#6B4229';
      ctx.beginPath();
      ctx.arc(0, 24, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Render equipped Runner Tool right in the runner's hand!
      if (activeTool.id !== 'bare-hands') {
        ctx.save();
        ctx.translate(2, 22);
        ctx.rotate(-0.65);
        if (activeTool.id === 'wooden-spoon') {
          ctx.fillStyle = activeTool.primaryColor;
          ctx.strokeStyle = '#3b1c06';
          ctx.lineWidth = 2;
          ctx.fillRect(-2.5, -24, 5, 24);
          ctx.beginPath();
          ctx.ellipse(0, -28, 7, 10, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (activeTool.id === 'calabash') {
          ctx.fillStyle = activeTool.primaryColor;
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(0, -10, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = activeTool.accentColor;
          ctx.fillRect(-9, -12, 18, 4);
        } else if (activeTool.id === 'kente-fan') {
          ctx.fillStyle = activeTool.primaryColor;
          ctx.strokeStyle = '#14532d';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, -4, 16, Math.PI * 1.15, Math.PI * 1.85);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = activeTool.accentColor;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-6, -15);
          ctx.lineTo(6, -15);
          ctx.stroke();
        } else if (activeTool.id === 'golden-drumstick') {
          ctx.fillStyle = '#d97706';
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = 2;
          ctx.fillRect(-2.5, -26, 5, 26);
          ctx.fillStyle = activeTool.accentColor;
          ctx.beginPath();
          ctx.arc(0, -28, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (activeTool.id === 'festive-spear') {
          ctx.fillStyle = activeTool.primaryColor;
          ctx.strokeStyle = '#1e3a8a';
          ctx.lineWidth = 2;
          ctx.fillRect(-2.5, -34, 5, 36);
          ctx.fillStyle = activeTool.accentColor;
          ctx.beginPath();
          ctx.moveTo(0, -45);
          ctx.lineTo(6, -34);
          ctx.lineTo(0, -29);
          ctx.lineTo(-6, -34);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();

      // Big cute head
      ctx.fillStyle = '#6B4229';
      ctx.strokeStyle = '#122238';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -pH - 25, 16.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Santa cap highlight
      ctx.fillStyle = '#FF4D57';
      ctx.beginPath();
      ctx.arc(0, -pH - 35, 12.5, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(11, -pH - 41, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
      ctx.restore();
    };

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
          if (act === 'jump' && jumpZ <= 1) {
            jumpVel = 450;
            slideTimer = 0;
            sfx.jump();
          }
          if (act === 'slide') {
            slideTimer = 0.55;
            if (jumpZ > 0) jumpVel = -520;
          }
        }

        lanePos += (laneIdx - lanePos) * Math.min(1, dt * 15);
        if (jumpZ > 0 || jumpVel > 0) {
          jumpZ += jumpVel * dt;
          jumpVel -= 1180 * dt;
          if (jumpZ <= 0) {
            jumpZ = 0;
            jumpVel = 0;
          }
        }
        if (slideTimer > 0) slideTimer = Math.max(0, slideTimer - dt);

        speed = Math.min(640, speed + dt * 11);
        distance += speed * dt * 0.08;
        bgScroll = (bgScroll + speed * dt) % 160;

        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnTimer = Math.max(0.55, 1.35 - (speed - 340) * 0.002);
          obstacles.push({
            lane: Math.floor(Math.random() * 3),
            z: 900,
            kind: Math.random() > 0.38 ? 'cart' : 'banner',
          });
        }
        coinTimer -= dt;
        if (coinTimer <= 0) {
          coinTimer = 0.45 + Math.random() * 0.35;
          const cl = Math.floor(Math.random() * 3);
          coinItems.push({ lane: cl, z: 900 });
          coinItems.push({ lane: cl, z: 830 });
        }

        for (let i = obstacles.length - 1; i >= 0; i--) {
          const obs = obstacles[i];
          obs.z -= speed * dt;
          if (obs.z < 72 && obs.z > 20 && obs.lane === laneIdx) {
            const cleared =
              (obs.kind === 'cart' && jumpZ > 44) || (obs.kind === 'banner' && slideTimer > 0);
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
          if (obs.z < -40) obstacles.splice(i, 1);
        }

        for (let i = coinItems.length - 1; i >= 0; i--) {
          const c = coinItems[i];
          c.z -= speed * dt;
          if (c.z < 78 && c.z > 15 && c.lane === laneIdx) {
            coins += 1;
            sfx.coin();
            coinItems.splice(i, 1);
            continue;
          }
          if (c.z < -30) coinItems.splice(i, 1);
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
      }

      drawScene();
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      alive = false;
      ro.disconnect();
      cancelAnimationFrame(rafId);
    };
  }, [gameState, runKey, skin.coat, skin.scarf, activeTool.id, activeTool.primaryColor, activeTool.accentColor, activeTool.coinBonusPct]);

  const handleSwipeDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (gameState !== 'playing' || paused) return;
    swipeStartRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };

  const handleSwipeUp = (e: PointerEvent<HTMLCanvasElement>) => {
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
      <div ref={containerRef} className="relative w-full h-full overflow-hidden touch-none">
        <canvas
          ref={canvasRef}
          onPointerDown={handleSwipeDown}
          onPointerUp={handleSwipeUp}
          onPointerCancel={() => {
            swipeStartRef.current = null;
          }}
          className="w-full h-full block touch-none"
        />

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
