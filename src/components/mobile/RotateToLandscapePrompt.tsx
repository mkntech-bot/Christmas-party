import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, RotateCw, Smartphone } from 'lucide-react';
import { sfx } from '../../games/sfx.ts';
import type { LandscapeLockStatus } from '../../hooks/useLandscapeLock.ts';

interface RotateToLandscapePromptProps {
  visible: boolean;
  onRetryLock: () => void | Promise<boolean>;
  onDismiss?: () => void;
  lockStatus?: LandscapeLockStatus;
  lockMessage?: string | null;
  isLocking?: boolean;
}

export function RotateToLandscapePrompt({
  visible,
  onRetryLock,
  onDismiss,
  lockStatus = 'idle',
  lockMessage = null,
  isLocking = false,
}: RotateToLandscapePromptProps) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!visible) setDismissed(false);
  }, [visible]);

  if (!visible || dismissed) return null;

  const showManualFallback =
    lockStatus === 'manual-required' || lockStatus === 'fullscreen-only' || Boolean(lockMessage);

  return (
    <div className="fixed inset-0 z-50 bg-[#061224]/95 flex flex-col items-center justify-center p-6 text-center gap-5">
      <div className="relative w-20 h-20 rounded-3xl bg-[#0e2a50] border-2 border-[#7dd3fc] flex items-center justify-center shadow-[0_0_28px_rgba(56,189,248,0.35)]">
        <Smartphone className="w-10 h-10 text-[#bfe7ff] rotate-90 transition-transform" />
        <RotateCw className="w-5 h-5 text-[#FFD859] absolute -top-2 -right-2 bg-[#061224] rounded-full p-0.5" />
      </div>

      <div className="space-y-1.5 max-w-xs">
        <h3 className="font-display text-3xl font-bold text-[#FFD859] game-title-shadow">
          Rotate Your Phone
        </h3>
        <p className="text-xs font-bold text-[#C7D2E2]">
          Snowball Fight plays in landscape orientation for wider visibility and smoother dual-thumb controls.
        </p>
      </div>

      {showManualFallback && (
        <div
          role="status"
          aria-live="polite"
          className="w-full max-w-xs rounded-2xl bg-[#102647] border border-[#38bdf8]/45 px-4 py-3 text-left flex gap-2.5 items-start"
        >
          <AlertCircle className="w-4 h-4 text-[#FFD859] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-[11px] font-black uppercase tracking-wider text-[#FFD859]">
              Manual Rotation Needed
            </p>
            <p className="text-xs font-semibold leading-snug text-[#E2E8F0]">
              {lockMessage ??
                'Automatic rotation is not available in this browser. Turn off Portrait Lock / enable Auto-Rotate, then turn your phone sideways.'}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2.5 w-full max-w-[260px]">
        <button
          type="button"
          disabled={isLocking}
          onClick={() => {
            // Call synchronously inside the user tap so fullscreen + orientation lock retain gesture activation.
            void onRetryLock();
            sfx.click();
          }}
          className="game-btn-blue w-full py-3 rounded-2xl border-2 border-[#93c5fd] text-xs font-black uppercase tracking-wider text-white inline-flex items-center justify-center gap-2 disabled:opacity-70"
        >
          {isLocking ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Switching…
            </>
          ) : (
            <>
              <RotateCw className="w-4 h-4" />
              {showManualFallback ? 'Try Landscape Again' : 'Switch to Landscape'}
            </>
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            setDismissed(true);
            onDismiss?.();
          }}
          className="py-2 rounded-xl text-[11px] font-black uppercase tracking-wider text-[#94a3b8] hover:text-white"
        >
          Continue Anyway
        </button>
      </div>
    </div>
  );
}
