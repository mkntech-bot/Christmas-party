import { useEffect, useState } from 'react';
import { RotateCw, Smartphone } from 'lucide-react';
import { sfx } from '../../games/sfx.ts';

interface RotateToLandscapePromptProps {
  visible: boolean;
  onRetryLock: () => void;
  onDismiss?: () => void;
}

export function RotateToLandscapePrompt({
  visible,
  onRetryLock,
  onDismiss,
}: RotateToLandscapePromptProps) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!visible) setDismissed(false);
  }, [visible]);

  if (!visible || dismissed) return null;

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
      <div className="flex flex-col gap-2.5 w-full max-w-[240px]">
        <button
          type="button"
          onClick={() => {
            onRetryLock();
            sfx.click();
          }}
          className="game-btn-blue w-full py-3 rounded-2xl border-2 border-[#93c5fd] text-xs font-black uppercase tracking-wider text-white inline-flex items-center justify-center gap-2"
        >
          <RotateCw className="w-4 h-4" />
          Switch to Landscape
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
