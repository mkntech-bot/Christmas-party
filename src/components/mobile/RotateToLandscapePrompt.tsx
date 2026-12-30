import { AlertCircle, ArrowLeft, Loader2, RotateCw, Smartphone } from 'lucide-react';
import { sfx } from '../../games/sfx.ts';
import type { LandscapeLockStatus } from '../../hooks/useLandscapeLock.ts';

interface RotateToLandscapePromptProps {
  visible: boolean;
  onBack?: () => void;
  backLabel?: string;
  lockStatus?: LandscapeLockStatus;
  lockMessage?: string | null;
  isLocking?: boolean;
}

/**
 * Fullscreen landscape-enforcement overlay for portrait mobile viewports inside Snowball Fight.
 * Manual "Switch to Landscape" button is intentionally removed: rotation is requested
 * automatically on entry and on touch, and this overlay guides players whose device
 * requires manual rotation (e.g. Portrait Lock enabled or iOS Safari).
 */
export function RotateToLandscapePrompt({
  visible,
  onBack,
  backLabel = 'Back',
  lockStatus = 'idle',
  lockMessage = null,
  isLocking = false,
}: RotateToLandscapePromptProps) {
  if (!visible) return null;

  const showManualGuidance =
    lockStatus === 'manual-required' || lockStatus === 'fullscreen-only' || Boolean(lockMessage);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rotate your phone to landscape"
      className="fixed inset-0 z-[70] bg-[#061224]/98 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-5"
    >
      <div className="relative w-24 h-24 rounded-3xl bg-[#0e2a50] border-2 border-[#7dd3fc] flex items-center justify-center shadow-[0_0_32px_rgba(56,189,248,0.38)]">
        <Smartphone className="w-12 h-12 text-[#bfe7ff] animate-[pulse_2s_ease-in-out_infinite] rotate-90 transition-transform duration-500" />
        <RotateCw className="w-6 h-6 text-[#FFD859] absolute -top-2 -right-2 bg-[#061224] rounded-full p-0.5 animate-[spin_5s_linear_infinite]" />
      </div>

      <div className="space-y-1.5 max-w-xs">
        <h3 className="font-display text-3xl font-bold text-[#FFD859] game-title-shadow">
          Rotate Your Phone
        </h3>
        <p className="text-xs font-bold text-[#C7D2E2] leading-relaxed">
          Snowball Fight runs strictly in landscape orientation from menu to gameplay.
        </p>
      </div>

      {isLocking && (
        <div
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#0e2a50] border border-[#38bdf8]/45 text-xs font-black uppercase tracking-wider text-[#bfe7ff]"
        >
          <Loader2 className="w-4 h-4 animate-spin text-[#7dd3fc]" />
          Rotating to landscape…
        </div>
      )}

      {!isLocking && showManualGuidance && (
        <div
          role="status"
          aria-live="polite"
          className="w-full max-w-xs rounded-2xl bg-[#102647] border border-[#38bdf8]/45 px-4 py-3 text-left flex gap-2.5 items-start"
        >
          <AlertCircle className="w-4 h-4 text-[#FFD859] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-[11px] font-black uppercase tracking-wider text-[#FFD859]">
              Turn Your Phone Sideways
            </p>
            <p className="text-xs font-semibold leading-snug text-[#E2E8F0]">
              {lockMessage ??
                'Automatic rotation is unavailable here. Turn off Portrait Lock / enable Auto-Rotate, then hold your phone sideways.'}
            </p>
          </div>
        </div>
      )}

      {onBack && (
        <button
          type="button"
          onClick={() => {
            sfx.back();
            onBack();
          }}
          className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider text-[#94a3b8] hover:text-white border border-white/10 hover:border-white/25 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {backLabel}
        </button>
      )}
    </div>
  );
}
