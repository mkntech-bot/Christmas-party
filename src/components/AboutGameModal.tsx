import { X, Users, Clock, Coins, Info } from 'lucide-react';
import type { GameDefinition } from '../../shared/types.ts';
import { sfx } from '../games/sfx.ts';

interface AboutGameModalProps {
  game: GameDefinition;
  open: boolean;
  onClose: () => void;
}

export function AboutGameModal({ game, open, onClose }: AboutGameModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`About ${game.title}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#040a16]/82"
      onClick={() => {
        sfx.back();
        onClose();
      }}
    >
      <div
        className="game-shell-card rounded-[26px] w-full max-w-lg max-h-[84dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-[#091529]/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-b from-[#FFDE6B] to-[#C97E08] border border-[#FFF4C4] flex items-center justify-center shrink-0">
              <Info className="w-5 h-5 text-[#3A1D00]" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#F2CE7E]">
                About Game
              </p>
              <h2 className="font-display text-xl font-bold text-[#FFF8E8] truncate">
                {game.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => {
              sfx.back();
              onClose();
            }}
            className="w-9 h-9 rounded-xl game-btn-slate flex items-center justify-center text-[#FFF8E8] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <p className="text-sm text-[#DCE7F7] leading-relaxed">{game.description}</p>

          <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
            <div className="game-slot-card rounded-xl p-2.5">
              <Users className="w-4 h-4 text-[#F2CE7E] mx-auto mb-1" />
              <p className="font-mono font-black text-[#FFF8E8]">
                {game.minPlayers}–{game.maxPlayers}
              </p>
              <p className="text-[9px] font-bold uppercase text-[#94A9C7]">Players</p>
            </div>
            <div className="game-slot-card rounded-xl p-2.5">
              <Clock className="w-4 h-4 text-[#5CE4A7] mx-auto mb-1" />
              <p className="font-mono font-black text-[#FFF8E8]">{game.estimatedMinutes}</p>
              <p className="text-[9px] font-bold uppercase text-[#94A9C7]">Match</p>
            </div>
            <div className="game-slot-card rounded-xl p-2.5">
              <Coins className="w-4 h-4 text-[#FFD859] mx-auto mb-1" />
              <p className="font-mono font-black text-[#FFD859]">+{game.rewardPreview.winCoins}c</p>
              <p className="text-[9px] font-bold uppercase text-[#94A9C7]">Win Bonus</p>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-black uppercase tracking-[0.16em] text-[#FFD859]">
              Modes
            </h3>
            <div className="space-y-2">
              {game.modes.map((mode) => (
                <div
                  key={mode.id}
                  className="game-slot-card rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-[#FFF8E8]">{mode.label}</p>
                    <p className="text-[11px] text-[#A9BCD9] mt-0.5">{mode.description}</p>
                  </div>
                  <span className="text-[10px] font-mono font-black text-[#FFD859] shrink-0">
                    {mode.minPlayers}–{mode.maxPlayers}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-black uppercase tracking-[0.16em] text-[#FFD859]">
              How to Play
            </h3>
            <ul className="space-y-1.5">
              {game.rules.map((rule, idx) => (
                <li
                  key={idx}
                  className="game-slot-card rounded-xl px-3 py-2 flex items-start gap-2.5 text-xs text-[#DCE7F7]"
                >
                  <span className="w-5 h-5 rounded-md bg-gradient-to-b from-[#FFDE6B] to-[#C97E08] text-[#3A1D00] text-[10px] font-black flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
