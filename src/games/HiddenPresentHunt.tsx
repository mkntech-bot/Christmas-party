import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Gift, Hand, Star } from 'lucide-react';
import { setSfxMuted, sfx } from './sfx.ts';
import { useGameInput, useIsTouchDevice } from '../hooks/useGameInput.ts';
import { MobileGameShell } from '../components/mobile/MobileGameShell.tsx';
import { VirtualJoystick } from '../components/mobile/VirtualJoystick.tsx';
import { ActionButton } from '../components/mobile/ActionButton.tsx';
import VILLAGE_IMAGE from '../assets/images/game_present_hunt_1798162922099.jpg';

interface HuntProps {
  onExit: () => void;
}

interface HiddenGift {
  id: number;
  xPct: number;
  yPct: number;
  points: number;
  rarity: 'Classic' | 'Crimson' | 'Golden Star';
  found: boolean;
}



function generateGifts(): HiddenGift[] {
  const spots: { x: number; y: number; points: number; rarity: HiddenGift['rarity'] }[] = [
    { x: 14, y: 72, points: 50, rarity: 'Classic' },
    { x: 24, y: 40, points: 80, rarity: 'Crimson' },
    { x: 35, y: 65, points: 50, rarity: 'Classic' },
    { x: 47, y: 55, points: 100, rarity: 'Golden Star' },
    { x: 58, y: 38, points: 80, rarity: 'Crimson' },
    { x: 67, y: 68, points: 50, rarity: 'Classic' },
    { x: 78, y: 74, points: 100, rarity: 'Golden Star' },
    { x: 86, y: 43, points: 80, rarity: 'Crimson' },
  ];
  return spots.map((s, id) => ({
    id,
    xPct: Math.max(10, Math.min(90, s.x + (Math.random() - 0.5) * 6)),
    yPct: Math.max(20, Math.min(82, s.y + (Math.random() - 0.5) * 6)),
    points: s.points,
    rarity: s.rarity,
    found: false,
  }));
}

export function HiddenPresentHunt({ onExit }: HuntProps) {
  const isTouchDevice = useIsTouchDevice();
  const [gifts, setGifts] = useState<HiddenGift[]>(() => generateGifts());
  const [timeLeft, setTimeLeft] = useState(40);
  const [score, setScore] = useState(0);
  const [rivalScore, setRivalScore] = useState(0);
  const [phase, setPhase] = useState<'playing' | 'done'>('playing');
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [lastPop, setLastPop] = useState<string | null>(null);
  const [manualControlsOverride, setManualControlsOverride] = useState<boolean | null>(null);
  const showTouchControls = manualControlsOverride ?? isTouchDevice;

  const [cursor, setCursor] = useState({ xPct: 50, yPct: 55 });
  const [cursorActive, setCursorActive] = useState(false);
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;
  const giftsRef = useRef(gifts);
  giftsRef.current = gifts;

  const foundCount = gifts.filter((g) => g.found).length;

  useEffect(() => {
    setSfxMuted(muted);
  }, [muted]);

  const togglePause = useCallback(() => {
    if (phase !== 'playing') return;
    setPaused((p) => !p);
  }, [phase]);

  const gameInput = useGameInput({
    enabled: phase === 'playing',
    onPauseToggle: togglePause,
  });

  const claimGift = useCallback(
    (id: number) => {
      if (phase !== 'playing' || paused) return;
      const target = giftsRef.current.find((g) => g.id === id);
      if (!target || target.found) return;
      sfx.coin();
      setGifts((prev) => {
        const next = prev.map((g) => (g.id === id ? { ...g, found: true } : g));
        if (next.every((g) => g.found)) {
          setPhase('done');
          sfx.win();
        }
        return next;
      });
      setScore((s) => s + target.points);
      setLastPop(`+${target.points} ${target.rarity}!`);
    },
    [phase, paused]
  );

  const findHighlightedGift = (cx: number, cy: number): HiddenGift | null => {
    let best: HiddenGift | null = null;
    let bestDist = 14;
    for (const g of giftsRef.current) {
      if (g.found) continue;
      const d = Math.hypot(g.xPct - cx, g.yPct - cy);
      if (d <= bestDist) {
        bestDist = d;
        best = g;
      }
    }
    return best;
  };

  const claimUnderCursor = useCallback(() => {
    if (phase !== 'playing' || paused) return;
    const hit = findHighlightedGift(cursorRef.current.xPct, cursorRef.current.yPct);
    if (hit) claimGift(hit.id);
    else sfx.error();
  }, [phase, paused, claimGift]);

  useEffect(() => {
    if (phase !== 'playing' || paused) return;
    const timer = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          setPhase('done');
          sfx.win();
          return 0;
        }
        return t - 1;
      });
      if (Math.random() < 0.14) setRivalScore((s) => s + 50);
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, paused]);

  useEffect(() => {
    if (phase !== 'playing') return;
    let last = performance.now();
    let raf = 0;

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!paused) {
        const input = gameInput.getInput();
        if (Math.hypot(input.moveX, input.moveY) > 0.08) {
          setCursorActive(true);
          setCursor((prev) => ({
            xPct: Math.max(6, Math.min(94, prev.xPct + input.moveX * 52 * dt)),
            yPct: Math.max(12, Math.min(88, prev.yPct + input.moveY * 52 * dt)),
          }));
        }
        if (input.interact) {
          claimUnderCursor();
          gameInput.setVirtualInteract(false);
        }
      }
      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [phase, paused, gameInput, claimUnderCursor]);

  const restart = () => {
    setGifts(generateGifts());
    setTimeLeft(40);
    setScore(0);
    setRivalScore(0);
    setLastPop(null);
    setCursor({ xPct: 50, yPct: 55 });
    setPaused(false);
    setPhase('playing');
  };

  const highlighted = cursorActive ? findHighlightedGift(cursor.xPct, cursor.yPct) : null;

  return (
    <MobileGameShell
      title="Hidden Present Hunt"
      subtitle="Tap gifts or use search stick"
      exitLabel="Leave"
      floatingHud
      muted={muted}
      onToggleMute={() => setMuted((m) => !m)}
      paused={paused}
      onTogglePause={phase === 'playing' ? togglePause : undefined}
      onRestart={restart}
      onExit={onExit}
      showControlsToggle
      controlsVisible={showTouchControls}
      onToggleControls={() => setManualControlsOverride(!showTouchControls)}
      topLeftHud={
        <div className="relative flex items-center gap-2 pl-9 pr-4 py-1 rounded-2xl party-hud-pill min-w-[96px]">
          <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-gradient-to-b from-[#4FC2FF] to-[#1272D9] border-[2.5px] border-[#092042] flex items-center justify-center shadow">
            <Star className="w-6 h-6 text-[#FFE46B] fill-[#FFE46B]" />
          </div>
          <span className="text-lg font-black text-[#FFE46B] party-stroke-text tabular-nums leading-none">
            {score}
          </span>
        </div>
      }
      topRightHud={
        <div className="flex items-center rounded-2xl party-hud-pill overflow-hidden">
          <div className="flex flex-col items-center px-2.5 py-1 border-r border-white/15 leading-none">
            <span className="text-sm font-black text-white party-stroke-text tabular-nums">
              {foundCount}/{gifts.length}
            </span>
            <span className="text-[8px] font-black text-[#9CD8FF] uppercase">Gifts</span>
          </div>
          <div className="flex flex-col items-center px-2.5 py-1 leading-none">
            <span
              className={`text-sm font-black party-stroke-text tabular-nums ${
                timeLeft <= 10 ? 'text-[#FF8D90]' : 'text-[#FFE46B]'
              }`}
            >
              {timeLeft}s
            </span>
            <span className="text-[8px] font-black text-[#9CD8FF] uppercase">Left</span>
          </div>
        </div>
      }
    >
      <div className="relative w-full h-full overflow-hidden touch-none">
        <img
          src={VILLAGE_IMAGE}
          alt="Snowy village square hiding wrapped Christmas presents"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover select-none pointer-events-none"
        />

        {gifts.map(
          (gift) =>
            !gift.found && (
              <button
                key={gift.id}
                type="button"
                onClick={() => claimGift(gift.id)}
                aria-label={`Claim ${gift.rarity} present`}
                style={{ left: `${gift.xPct}%`, top: `${gift.yPct}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center border-[3px] shadow-[0_5px_0_rgba(10,24,48,0.65)] transition-transform hover:scale-110 active:scale-90 animate-float ${
                  highlighted?.id === gift.id ? 'ring-4 ring-white scale-115' : ''
                } ${
                  gift.rarity === 'Golden Star'
                    ? 'bg-gradient-to-b from-[#FFE675] to-[#E58A00] border-[#6E3B00] text-[#4A2500]'
                    : gift.rarity === 'Crimson'
                      ? 'bg-gradient-to-b from-[#FF6E72] to-[#C8282D] border-[#5B0C10] text-white'
                      : 'bg-gradient-to-b from-[#45D68E] to-[#178752] border-[#083F24] text-white'
                }`}
              >
                <Gift className="w-6 h-6" />
              </button>
            )
        )}

        {cursorActive && phase === 'playing' && (
          <div
            style={{ left: `${cursor.xPct}%`, top: `${cursor.yPct}%` }}
            className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-16 h-16 rounded-full border-[3.5px] flex items-center justify-center ${
              highlighted
                ? 'border-[#FFE46B] bg-[#FFE46B]/25 shadow-[0_0_20px_rgba(255,228,107,0.6)]'
                : 'border-white bg-[#2194F0]/20'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white border border-[#0A2B5C]" />
          </div>
        )}

        {lastPop && phase === 'playing' && (
          <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full party-hud-pill text-xs font-black text-[#FFE46B] party-stroke-text">
            {lastPop}
          </div>
        )}

        {showTouchControls && phase === 'playing' && (
          <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-4 sm:px-6 pb-5 safe-game-shell">
            <div className="pointer-events-auto">
              <VirtualJoystick
                variant="arrows"
                accent="sky"
                size={130}
                knobSize={60}
                label="Search"
                disabled={paused}
                onChange={(x, y, active) => {
                  gameInput.setVirtualMove(x, y, active);
                  if (active) setCursorActive(true);
                }}
              />
            </div>
            <div className="pointer-events-auto">
              <ActionButton
                variant={highlighted ? 'gold' : 'sky'}
                size="xl"
                icon={<Hand className="w-8 h-8" />}
                label="Claim"
                highlight={Boolean(highlighted)}
                disabled={paused}
                onTap={claimUnderCursor}
              />
            </div>
          </div>
        )}

        {phase === 'done' && (
          <div className="absolute inset-0 z-40 bg-[rgba(10,36,76,0.6)] flex items-center justify-center p-4">
            <div className="max-w-xs w-full party-card rounded-[32px] p-6 text-center space-y-4">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#1C66BD]">
                Hunt Complete
              </p>
              <h3 className="font-display text-3xl font-bold text-[#102B54]">
                {score >= rivalScore ? 'You Won!' : 'Rival Won!'}
              </h3>
              <p className="text-sm text-[#2A4A7A] font-bold tabular-nums">
                You {score} pts · Rival {rivalScore} pts
              </p>
              <button
                type="button"
                onClick={restart}
                className="game-btn-gold w-full py-3.5 rounded-2xl border-[3px] border-[#6E3B00] inline-flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider"
              >
                <RotateCcw className="w-4 h-4" />
                Hunt Again
              </button>
            </div>
          </div>
        )}
      </div>
    </MobileGameShell>
  );
}
