import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  X,
  Share,
  PlusSquare,
  MoreVertical,
  Monitor,
  Smartphone,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import { sfx } from '../games/sfx.ts';
import type { usePWAInstall } from '../hooks/usePWAInstall.ts';
import type { InstallPlatform } from '../hooks/usePWAInstall.ts';

const fallbackInstall: ReturnType<typeof usePWAInstall> = {
  isInstalled: false,
  canPromptNatively: false,
  platform: 'desktop',
  isInIframe: false,
  triggerInstall: async () => 'unavailable',
};

export function PWAInstallButton({ install = fallbackInstall }: { install?: ReturnType<typeof usePWAInstall> }) {
  const { isInstalled, canPromptNatively, platform, isInIframe, triggerInstall } = install;
  const [showInstructions, setShowInstructions] = useState(false);
  const [selectedTab, setSelectedTab] = useState<InstallPlatform>(platform);
  const [justInstalled, setJustInstalled] = useState(false);

  // Keep the page behind the install guide stationary. The guide is portaled
  // to body below so parent transforms/overflow cannot move or clip the dialog.
  useEffect(() => {
    if (!showInstructions) return;
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
    };
  }, [showInstructions]);

  if (isInstalled && !justInstalled) {
    return null;
  }

  const handleClick = async () => {
    sfx.click();
    if (canPromptNatively) {
      const result = await triggerInstall();
      if (result === 'accepted') {
        sfx.bell();
        setJustInstalled(true);
        return;
      }
      if (result === 'dismissed') {
        return;
      }
    }
    setSelectedTab(platform);
    setShowInstructions(true);
  };

  if (justInstalled) {
    return (
      <div className="w-full h-[44px] sm:h-[46px] rounded-[16px] px-4 flex items-center justify-center gap-2 bg-gradient-to-b from-[#1e8d62]/95 to-[#105339]/95 border-2 border-[#a8ffd8]/80 shadow-[0_3px_0_#093222,0_6px_14px_rgba(0,0,0,0.4)] text-white select-none">
        <CheckCircle2 className="w-4 h-4 text-[#b8ffe1]" />
        <span className="text-[11px] sm:text-xs font-black tracking-[0.07em] party-stroke-text">
          INSTALLED
        </span>
      </div>
    );
  }

  const tabs: { id: InstallPlatform; label: string; icon: typeof Smartphone }[] = [
    { id: 'ios', label: 'iPhone / iPad', icon: Smartphone },
    { id: 'android', label: 'Android', icon: Smartphone },
    { id: 'desktop', label: 'Computer', icon: Monitor },
  ];

  return (
    <>
      <button
        type="button"
        onMouseEnter={() => sfx.hover()}
        onClick={() => void handleClick()}
        className="title-tile relative w-full h-[44px] sm:h-[48px] rounded-[16px] px-4 flex items-center justify-center gap-2 text-white overflow-hidden bg-gradient-to-b from-[#2fd0f5] via-[#1391c9] to-[#0b5e8f] border-[#dff8ff]"
      >
        <span className="pointer-events-none absolute top-[2px] left-[9%] right-[9%] h-[32%] rounded-full bg-white/25" />
        <Download className="relative z-10 w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0 drop-shadow-[0_2px_0_rgba(6,38,68,0.85)]" />
        <span className="relative z-10 text-[11px] sm:text-xs font-black tracking-[0.08em] whitespace-nowrap party-stroke-text">
          INSTALL APP
        </span>
      </button>

      {showInstructions && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#040a18]/78 backdrop-blur-md pointer-events-auto overflow-y-auto overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label="Install Christmas Party"
          onClick={() => {
            sfx.click();
            setShowInstructions(false);
          }}
        >
          <div
            className="relative my-auto w-full max-w-[390px] max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-[26px] bg-gradient-to-b from-[#172952] via-[#0e1c3b] to-[#081227] border-[2.5px] border-[#FFD859]/80 shadow-[0_18px_50px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.2)] p-5 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              type="button"
              aria-label="Close"
              onClick={() => {
                sfx.click();
                setShowInstructions(false);
              }}
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center text-[#dce7ff] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Header with app icon */}
            <div className="flex items-center gap-3 pr-8 mb-4">
              <img
                src="/pwa-192x192.png"
                alt="Christmas Party"
                className="w-12 h-12 rounded-[14px] border-2 border-[#FFD859]/80 shadow-[0_4px_12px_rgba(0,0,0,0.45)] shrink-0"
              />
              <div>
                <h2 className="font-display text-xl font-bold leading-tight text-[#FFF6D6] party-stroke-text">
                  Install Christmas Party
                </h2>
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#7edcff]">
                  Full App · All Games &amp; Modes
                </p>
              </div>
            </div>

            {/* Platform Tabs */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-[14px] bg-[#071024]/90 border border-white/10 mb-4">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = selectedTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      sfx.click();
                      setSelectedTab(tab.id);
                    }}
                    className={`flex items-center justify-center gap-1 py-2 px-1.5 rounded-[10px] text-[10.5px] font-extrabold transition-all ${
                      active
                        ? 'bg-gradient-to-b from-[#2fd0f5] to-[#0f74ad] text-white shadow-[0_2px_0_#073d60]'
                        : 'text-[#a9bddf] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Step List */}
            <div className="space-y-2.5 mb-4">
              {selectedTab === 'ios' && (
                <>
                  <StepRow
                    number={1}
                    icon={<Share className="w-4 h-4 text-[#7edcff]" />}
                    text="Open in Safari and tap the Share button."
                  />
                  <StepRow
                    number={2}
                    icon={<PlusSquare className="w-4 h-4 text-[#ffd859]" />}
                    text='Scroll and tap "Add to Home Screen".'
                  />
                  <StepRow
                    number={3}
                    icon={<CheckCircle2 className="w-4 h-4 text-[#4ef0a4]" />}
                    text='Tap "Add" to launch full screen.'
                  />
                </>
              )}

              {selectedTab === 'android' && (
                <>
                  <StepRow
                    number={1}
                    icon={<MoreVertical className="w-4 h-4 text-[#7edcff]" />}
                    text="Open in Chrome and tap the menu (⋮)."
                  />
                  <StepRow
                    number={2}
                    icon={<Download className="w-4 h-4 text-[#ffd859]" />}
                    text='Tap "Install app" or "Add to Home screen".'
                  />
                  <StepRow
                    number={3}
                    icon={<CheckCircle2 className="w-4 h-4 text-[#4ef0a4]" />}
                    text="Confirm to install on your phone."
                  />
                </>
              )}

              {selectedTab === 'desktop' && (
                <>
                  <StepRow
                    number={1}
                    icon={<Monitor className="w-4 h-4 text-[#7edcff]" />}
                    text="Open in Chrome, Edge, or a supported browser."
                  />
                  <StepRow
                    number={2}
                    icon={<Download className="w-4 h-4 text-[#ffd859]" />}
                    text="Click the install icon in the address bar."
                  />
                  <StepRow
                    number={3}
                    icon={<CheckCircle2 className="w-4 h-4 text-[#4ef0a4]" />}
                    text='Click "Install" to open as its own app.'
                  />
                </>
              )}
            </div>

            {isInIframe && (
              <div className="mb-4 flex items-start gap-2 rounded-[12px] bg-[#ffd859]/12 border border-[#ffd859]/40 px-3 py-2 text-[11px] text-[#ffe9a6]">
                <ExternalLink className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#ffd859]" />
                <span>Open this page directly in its own browser tab to trigger one-tap install.</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                sfx.click();
                setShowInstructions(false);
              }}
              className="title-tile relative w-full h-[46px] rounded-[16px] bg-gradient-to-b from-[#ffdd68] via-[#f0ad22] to-[#c97e08] border-[#fff4c2] text-white font-black text-xs tracking-[0.08em] overflow-hidden"
            >
              <span className="pointer-events-none absolute top-[2px] left-[8%] right-[8%] h-[34%] rounded-full bg-white/25" />
              <span className="relative z-10 party-stroke-text">GOT IT</span>
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

function StepRow({
  number,
  icon,
  text,
}: {
  number: number;
  icon: ReactNode;
  text: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-[14px] bg-[#0a152e]/85 border border-white/12 px-3 py-2.5">
      <span className="w-6 h-6 rounded-full bg-[#ffd859] text-[#4d2600] font-black text-xs flex items-center justify-center shrink-0 shadow-[0_2px_0_#9b6204]">
        {number}
      </span>
      <span className="shrink-0">{icon}</span>
      <span className="text-[12px] font-semibold text-[#e6eefc] leading-snug">{text}</span>
    </div>
  );
}
