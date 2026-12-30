import { useEffect, useMemo, useState } from 'react';
import { Snowflake } from 'lucide-react';

interface SnowballLoadingScreenProps {
  /** Genuine 0..100 progress reported by the Snowball Fight loader. */
  progress: number;
  /** Current stage description (e.g. "Preparing the battlefield..."). */
  stageLabel: string;
  /** True once the 3D environment, assets, characters, and first frame are completely ready. */
  ready: boolean;
  /** True when 3D initialization failed; never silently reveal the 2D fallback. */
  failed?: boolean;
  /** Retry 3D initialization after a failure. */
  onRetry?: () => void;
  /** Match mode label shown quietly beneath the title (optional). */
  modeLabel?: string;
}

interface FlakeSpec {
  id: number;
  leftPct: number;
  sizePx: number;
  durationS: number;
  delayS: number;
  opacity: number;
}

function buildFlakes(count: number): FlakeSpec[] {
  const list: FlakeSpec[] = [];
  for (let i = 0; i < count; i++) {
    // Deterministic spread so loading screen stays silky & avoids random flicker on re-render
    const seed = (i * 9301 + 49297) % 233280;
    const r1 = seed / 233280;
    const r2 = ((seed * 7 + 131) % 233280) / 233280;
    const r3 = ((seed * 13 + 719) % 233280) / 233280;
    list.push({
      id: i,
      leftPct: 2 + r1 * 96,
      sizePx: 3 + Math.round(r2 * 5),
      durationS: 4.8 + r3 * 4.2,
      delayS: -(r1 * 8),
      opacity: 0.32 + r2 * 0.55,
    });
  }
  return list;
}

/**
 * Dedicated winter-themed loading screen for Snowball Fight.
 * Uses only lightweight GPU-composited CSS animations & SVG so the main thread
 * and WebGL GPU stay free to finish loading the real 3D arena efficiently.
 */
export function SnowballLoadingScreen({
  progress,
  stageLabel,
  ready,
  failed = false,
  onRetry,
  modeLabel,
}: SnowballLoadingScreenProps) {
  const [unmounted, setUnmounted] = useState(false);
  const flakes = useMemo(() => buildFlakes(24), []);

  useEffect(() => {
    if (!ready) {
      setUnmounted(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setUnmounted(true);
    }, 440);
    return () => window.clearTimeout(timer);
  }, [ready]);

  if (unmounted) return null;

  const clampedPct = Math.max(0, Math.min(100, Math.round(progress)));
  const cleanLabel = stageLabel.replace(/\.+$/, '');

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={failed ? 'Snowball Fight 3D loading failed' : `Loading Snowball Fight: ${clampedPct}%`}
      className={`fixed inset-0 z-[60] overflow-hidden flex items-center justify-center select-none transition-all duration-[420ms] ease-out ${
        ready ? 'opacity-0 scale-[1.025] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      style={{
        background:
          'radial-gradient(ellipse 80% 70% at 50% 24%, #184377 0%, #0d2649 48%, #061224 100%)',
      }}
    >
      {/* Subtle northern glow aura behind centerpiece */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[480px] h-[260px] rounded-full blur-3xl opacity-35"
        style={{
          background:
            'radial-gradient(circle, rgba(125,211,252,0.75) 0%, rgba(56,189,248,0.22) 55%, rgba(6,18,36,0) 100%)',
        }}
      />

      {/* Lightweight GPU-accelerated falling snowflakes */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {flakes.map((flake) => (
          <span
            key={flake.id}
            className="snowflake-drift absolute -top-6 rounded-full bg-white shadow-[0_0_8px_rgba(186,230,253,0.75)]"
            style={{
              left: `${flake.leftPct}%`,
              width: `${flake.sizePx}px`,
              height: `${flake.sizePx}px`,
              opacity: flake.opacity,
              animationDuration: `${flake.durationS}s`,
              animationDelay: `${flake.delayS}s`,
            }}
          />
        ))}
      </div>

      {/* Landscape-friendly centered winter loading cluster */}
      <div className="relative z-10 w-full max-w-[420px] px-6 py-4 flex flex-col items-center text-center gap-4 sm:gap-5 [@media(max-height:420px)]:gap-2.5">
        {/* Gently rotating 3D-shaded snowball centerpiece */}
        <div className="relative w-24 h-24 [@media(max-height:420px)]:w-[74px] [@media(max-height:420px)]:h-[74px] flex items-center justify-center animate-float">
          {/* Outer orbit frost ring */}
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full border-2 border-dashed border-[#7dd3fc]/55 snowball-spin-slow"
          />
          <div
            aria-hidden="true"
            className="absolute -inset-2 rounded-full border border-[#bae6fd]/20 snowball-spin-reverse"
          />
          {/* Orbiting star crystal */}
          <div aria-hidden="true" className="absolute inset-0 snowball-spin-slow">
            <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#e0f2fe] shadow-[0_0_12px_rgba(125,211,252,0.95)]" />
          </div>

          {/* 3D-lit rotating snowball SVG */}
          <svg
            viewBox="0 0 96 96"
            className="w-[70px] h-[70px] [@media(max-height:420px)]:w-[54px] [@media(max-height:420px)]:h-[54px] drop-shadow-[0_10px_22px_rgba(0,0,0,0.48)] snowball-roll"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="sbCoreGrad" cx="35%" cy="30%" r="72%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="52%" stopColor="#e4f3ff" />
                <stop offset="82%" stopColor="#a8d8fa" />
                <stop offset="100%" stopColor="#5b9ed1" />
              </radialGradient>
              <radialGradient id="sbGlintGrad" cx="32%" cy="28%" r="40%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="48" cy="48" r="40" fill="url(#sbCoreGrad)" stroke="#ccebff" strokeWidth="1.5" />
            {/* Subtle sculpted snow dimples & facets so rotation reads clearly */}
            <path
              d="M28 34 Q42 26 56 32 M26 54 Q46 66 70 50 M38 72 Q52 76 62 66"
              fill="none"
              stroke="#7ebee8"
              strokeOpacity="0.45"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="34" cy="43" r="4" fill="#b7dff7" opacity="0.55" />
            <circle cx="60" cy="39" r="3" fill="#9fd2f4" opacity="0.5" />
            <circle cx="52" cy="60" r="3.5" fill="#9fd2f4" opacity="0.45" />
            {/* Crisp specular highlight */}
            <ellipse cx="35" cy="30" rx="14" ry="9" fill="url(#sbGlintGrad)" transform="rotate(-24 35 30)" />
          </svg>

          <Snowflake className="w-4 h-4 text-[#FFD859] absolute -bottom-1 -right-1 drop-shadow-[0_0_6px_rgba(255,216,89,0.75)]" />
        </div>

        {/* Title */}
        <div className="space-y-0.5">
          <h2 className="font-display text-3xl sm:text-4xl [@media(max-height:420px)]:text-2xl font-bold text-[#FFD859] game-title-shadow tracking-wide leading-none">
            Snowball Fight
          </h2>
          {modeLabel && (
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#93c5fd]/85">
              {modeLabel}
            </p>
          )}
        </div>

        {/* Keep progress visible while loading; show a clear retry state on failure. */}
        {!failed ? (
        <div className="w-full space-y-2">
          <div className="relative h-4 w-full rounded-full bg-[#071529]/95 border-2 border-[#7dd3fc]/45 overflow-hidden shadow-[inset_0_2px_6px_rgba(0,0,0,0.65),0_4px_16px_rgba(0,0,0,0.35)]">
            <div
              className="relative h-full rounded-full transition-[width] duration-300 ease-out overflow-hidden"
              style={{
                width: `${Math.max(4, clampedPct)}%`,
                background:
                  'linear-gradient(90deg, #0ea5e9 0%, #38bdf8 48%, #7dd3fc 80%, #e0f2fe 100%)',
                boxShadow: '0 0 16px rgba(56,189,248,0.65)',
              }}
            >
              <div className="absolute inset-0 loading-bar-shimmer" />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 px-0.5 text-xs">
            <p className="font-bold text-[#E2E8F0] tracking-wide truncate inline-flex items-center">
              <span>{cleanLabel}</span>
              <span className="inline-flex w-5 text-left ml-0.5">
                <span className="loading-dot-1">.</span>
                <span className="loading-dot-2">.</span>
                <span className="loading-dot-3">.</span>
              </span>
            </p>
            <span className="font-mono font-black text-[#FFD859] tabular-nums shrink-0">
              {clampedPct}%
            </span>
          </div>
        </div>
        ) : (
          <div className="w-full flex flex-col items-center gap-3 rounded-2xl border border-rose-300/35 bg-[#071529]/75 p-4">
            <p className="text-sm font-bold text-rose-100">The 3D battlefield could not be started.</p>
            <p className="text-xs leading-relaxed text-slate-300">
              Your device or browser may have blocked WebGL, or it may not have enough available graphics memory.
            </p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-1 rounded-xl border border-sky-200/50 bg-sky-500/20 px-5 py-2.5 text-sm font-black text-white transition-colors hover:bg-sky-500/35"
              >
                Retry 3D Loading
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
