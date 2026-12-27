import { ExternalLink, Snowflake, Music2, Volume2 } from 'lucide-react';
import { FIREBASE_PROJECT_INFO } from '../lib/firebase.ts';
import { sfx } from '../games/sfx.ts';

interface SettingsPageProps {
  snowEnabled: boolean;
  onToggleSnow: () => void;
  muted: boolean;
  onToggleMute: () => void;
  musicOn: boolean;
  onToggleMusic: () => void;
}

export function SettingsPage({
  snowEnabled,
  onToggleSnow,
  muted,
  onToggleMute,
  musicOn,
  onToggleMusic,
}: SettingsPageProps) {
  const setupLinks = [
    { label: 'Overview', url: FIREBASE_PROJECT_INFO.consoleUrl },
    { label: 'Auth Sign-In', url: FIREBASE_PROJECT_INFO.authConsoleUrl },
    { label: 'Realtime DB', url: FIREBASE_PROJECT_INFO.rtdbConsoleUrl },
    { label: 'Messaging', url: FIREBASE_PROJECT_INFO.messagingConsoleUrl },
    { label: 'Functions', url: FIREBASE_PROJECT_INFO.functionsConsoleUrl },
  ];

  return (
    <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-8 pt-[88px] pb-14 space-y-6 screen-enter">
      <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#FFD859] title-logo-bottom">
        Settings
      </h1>

      {/* Glossy Game Toggles */}
      <div className="game-shell-card rounded-[28px] p-5 sm:p-6 space-y-3.5">
        <div className="game-slot-card rounded-2xl px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#49c2ff] to-[#1162bd] border-2 border-[#D9F3FF] shadow-[0_3px_0_#09356E] flex items-center justify-center shrink-0">
              <Snowflake className="w-5 h-5 text-white" />
            </div>
            <h2 className="text-base font-black uppercase tracking-wider text-[#FFF8E8]">
              Snowfall
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              sfx.click();
              onToggleSnow();
            }}
            className={
              snowEnabled
                ? 'game-btn-evergreen px-6 py-2.5 rounded-xl border-2 border-[#9BF5CB] text-xs font-black uppercase tracking-wider text-white party-stroke-text'
                : 'game-btn-slate px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-[#A9BCD9]'
            }
          >
            {snowEnabled ? 'On' : 'Off'}
          </button>
        </div>

        <div className="game-slot-card rounded-2xl px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#ff6368] to-[#b51f25] border-2 border-[#FFD2B8] shadow-[0_3px_0_#6B1115] flex items-center justify-center shrink-0">
              <Volume2 className="w-5 h-5 text-white" />
            </div>
            <h2 className="text-base font-black uppercase tracking-wider text-[#FFF8E8]">
              Sound Effects
            </h2>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            className={
              !muted
                ? 'game-btn-evergreen px-6 py-2.5 rounded-xl border-2 border-[#9BF5CB] text-xs font-black uppercase tracking-wider text-white party-stroke-text'
                : 'game-btn-slate px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-[#A9BCD9]'
            }
          >
            {!muted ? 'On' : 'Off'}
          </button>
        </div>

        <div className="game-slot-card rounded-2xl px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#FFDD68] to-[#C97E08] border-2 border-[#FFF4C4] shadow-[0_3px_0_#6B3A04] flex items-center justify-center shrink-0">
              <Music2 className="w-5 h-5 text-[#4A2500]" />
            </div>
            <h2 className="text-base font-black uppercase tracking-wider text-[#FFF8E8]">
              Music Box
            </h2>
          </div>
          <button
            type="button"
            onClick={onToggleMusic}
            className={
              musicOn
                ? 'game-btn-gold px-6 py-2.5 rounded-xl border-2 border-[#FFF4C4] text-xs font-black uppercase tracking-wider'
                : 'game-btn-slate px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-[#A9BCD9]'
            }
          >
            {musicOn ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      {/* Compact Firebase Service Console Tiles */}
      <section className="game-shell-card rounded-[28px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-bold text-[#FFD859] game-crest-heading">
            Services
          </h2>
          <span className="px-2.5 py-1 rounded-lg bg-[#091529] border border-white/10 text-[11px] font-mono text-[#A9BCD9]">
            {FIREBASE_PROJECT_INFO.projectId}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {setupLinks.map((item) => (
            <a
              key={item.label}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="game-slot-card rounded-xl px-4 py-3 flex items-center justify-between gap-2 text-xs font-black uppercase tracking-wider text-[#FFF8E8] hover:text-[#FFD859]"
            >
              <span className="truncate">{item.label}</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#FFD859] shrink-0" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
