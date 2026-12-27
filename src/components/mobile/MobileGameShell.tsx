import { useEffect, type ReactNode } from 'react';
import { ArrowLeft, Pause, Play, RotateCcw, Volume2, VolumeX, Gamepad2 } from 'lucide-react';
import { sfx } from '../../games/sfx.ts';

interface MobileGameShellProps {
  title: string;
  subtitle?: string;
  exitLabel?: string;
  /** Standard center HUD strip (used when floatingHud=false) */
  hudContent?: ReactNode;
  /** When true, hides the dark top header bar and lets the bright game world fill 100% edge-to-edge with floating corner badges */
  floatingHud?: boolean;
  /** Top-left floating badge content (when floatingHud=true) */
  topLeftHud?: ReactNode;
  /** Top-right floating badge content (when floatingHud=true) */
  topRightHud?: ReactNode;
  muted?: boolean;
  onToggleMute?: () => void;
  paused?: boolean;
  onTogglePause?: () => void;
  onRestart?: () => void;
  onExit: () => void;
  showControlsToggle?: boolean;
  controlsVisible?: boolean;
  onToggleControls?: () => void;
  allowBodyScroll?: boolean;
  accentColor?: string;
  children: ReactNode;
}

/**
 * Full-screen mobile-first active gameplay container.
 * In `floatingHud` mode, the game fills 100% of the viewport with playful
 * corner badges floating directly over the bright sky/arena — just like
 * commercial mobile party games.
 */
export function MobileGameShell({
  title,
  subtitle,
  exitLabel = 'Exit',
  hudContent,
  floatingHud = false,
  topLeftHud,
  topRightHud,
  muted,
  onToggleMute,
  paused = false,
  onTogglePause,
  onRestart,
  onExit,
  showControlsToggle = false,
  controlsVisible = false,
  onToggleControls,
  allowBodyScroll = false,
  accentColor = '#F2CE7E',
  children,
}: MobileGameShellProps) {
  useEffect(() => {
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
    };
  }, []);

  const utilityButtons = (
    <div className="flex items-center gap-1.5 shrink-0">
      {showControlsToggle && onToggleControls && (
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onToggleControls();
          }}
          aria-label={controlsVisible ? 'Hide touch controls' : 'Show touch controls'}
          className={`w-9 h-9 rounded-xl flex items-center justify-center party-icon-btn ${
            controlsVisible ? 'text-[#FFE169]' : 'text-white/90'
          }`}
        >
          <Gamepad2 className="w-4 h-4" />
        </button>
      )}
      {onToggleMute && (
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          className="w-9 h-9 rounded-xl flex items-center justify-center party-icon-btn text-white"
        >
          {muted ? <VolumeX className="w-4 h-4 text-[#FF9D9F]" /> : <Volume2 className="w-4 h-4" />}
        </button>
      )}
      {onTogglePause && (
        <button
          type="button"
          onClick={() => {
            sfx.click();
            onTogglePause();
          }}
          aria-label={paused ? 'Resume game' : 'Pause game'}
          className="w-9 h-9 rounded-xl flex items-center justify-center party-icon-btn text-[#FFE169]"
        >
          {paused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
        </button>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 h-[100dvh] w-screen overflow-hidden flex flex-col bg-[#1DA5FF] safe-game-shell">
      {floatingHud ? (
        /* Floating Corner HUD Overlay — zero solid bar blocking the game world */
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 px-3 sm:px-4 pt-5 sm:pt-6 pb-2 safe-game-shell">
          <div className="pointer-events-auto flex flex-col items-start gap-2 min-w-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  sfx.back();
                  onExit();
                }}
                aria-label={exitLabel}
                className="w-9 h-9 rounded-xl flex items-center justify-center party-icon-btn text-white"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              {topLeftHud}
            </div>
          </div>

          <div className="pointer-events-auto flex flex-col items-end gap-2 shrink-0">
            <div className="flex items-center gap-2">
              {topRightHud}
              {utilityButtons}
            </div>
          </div>
        </div>
      ) : (
        <header
          className="relative z-20 shrink-0 flex items-center justify-between gap-2 px-2.5 sm:px-4 py-2 bg-[#103870] border-b-[3px] border-[#082042]"
          style={{ borderBottomColor: accentColor ? '#082042' : undefined }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                sfx.back();
                onExit();
              }}
              aria-label={exitLabel}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl party-icon-btn text-[11px] font-black uppercase tracking-wider text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#FFE169]" />
              <span className="hidden sm:inline">{exitLabel}</span>
            </button>

            <div className="min-w-0 hidden md:block">
              <p className="text-xs font-black text-white truncate leading-tight party-stroke-text">
                {title}
              </p>
              {subtitle && (
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] truncate leading-tight text-[#FFE169]">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {hudContent && (
            <div className="flex items-center justify-center gap-2.5 sm:gap-4 px-3 py-1 rounded-xl party-hud-pill text-[11px] sm:text-xs font-black tabular-nums">
              {hudContent}
            </div>
          )}

          {utilityButtons}
        </header>
      )}

      {/* Main Full-Screen Gameplay Stage */}
      <main
        className={`relative flex-1 min-h-0 w-full ${
          allowBodyScroll ? 'overflow-y-auto overflow-x-hidden game-scroll-y' : 'overflow-hidden'
        }`}
      >
        {children}

        {/* Playful Cartoon Pause Modal */}
        {paused && (
          <div className="absolute inset-0 z-40 bg-[rgba(7,26,56,0.68)] flex items-center justify-center p-5">
            <div className="max-w-xs w-full party-card-blue rounded-[28px] p-6 text-center space-y-4">
              <p className="text-xs font-black uppercase tracking-[0.22em] text-[#FFE169] party-stroke-text">
                Paused
              </p>
              <h2 className="font-display text-2xl font-bold text-white party-stroke-text">
                {title}
              </h2>
              <div className="flex flex-col gap-2.5 pt-1">
                {onTogglePause && (
                  <button
                    type="button"
                    onClick={() => {
                      sfx.click();
                      onTogglePause();
                    }}
                    className="game-btn-gold w-full py-3 rounded-2xl border-[3px] border-[#6E3B00] inline-flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Resume
                  </button>
                )}
                {onRestart && (
                  <button
                    type="button"
                    onClick={() => {
                      sfx.portal();
                      onRestart();
                    }}
                    className="game-btn-evergreen w-full py-3 rounded-2xl border-[3px] border-[#083F24] inline-flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider text-white party-stroke-text"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Restart
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    sfx.back();
                    onExit();
                  }}
                  className="w-full py-3 rounded-2xl party-icon-btn text-xs font-black uppercase tracking-wider text-white"
                >
                  Leave Match
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
