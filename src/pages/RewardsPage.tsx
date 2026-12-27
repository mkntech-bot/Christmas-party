import { Coins, Award, Sparkles, Gift } from 'lucide-react';
import { REWARDS_CATALOG_PREVIEW } from '../../shared/games/registry.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { sfx } from '../games/sfx.ts';

export function RewardsPage() {
  const { user, profile, openAuthModal } = useAuth();

  const rarityColor = (rarity: string) => {
    if (rarity === 'Legendary') return '#F2C762';
    if (rarity === 'Rare') return '#79B8FF';
    if (rarity === 'Festive') return '#5CE4A7';
    return '#C7D2E2';
  };

  return (
    <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-8 pt-[88px] pb-14 space-y-6 screen-enter">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#FFD859] title-logo-bottom">
          Holiday Vault
        </h1>

        <div className="game-shell-card rounded-2xl px-5 py-3.5 min-w-[210px] border-[#FFD859]/60">
          {user && profile ? (
            <div className="flex items-center gap-3 tabular-nums">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-b from-[#FFDE6B] to-[#C97E08] border-2 border-[#FFF4C4] flex items-center justify-center shrink-0">
                <Coins className="w-5 h-5 text-[#4A2500]" />
              </div>
              <div>
                <p className="font-mono text-xl font-black text-[#FFD859] leading-none">
                  {profile.coins.toLocaleString()}
                </p>
                <p className="text-[11px] font-mono font-bold text-[#A9BCD9] mt-1">
                  Lv {profile.level} · {profile.xp} XP
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[#FFD859]">
                <Coins className="w-4 h-4" />
                Vault
              </span>
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  openAuthModal('signin');
                }}
                className="game-btn-gold px-4 py-2 rounded-xl border-2 border-[#FFF4C4] text-xs font-black uppercase tracking-wider"
              >
                Sign In
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Treasure Pedestals */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {REWARDS_CATALOG_PREVIEW.map((item) => {
          const accent = rarityColor(item.rarity);
          return (
            <div
              key={item.id}
              className="game-shell-card rounded-[24px] p-5 flex flex-col justify-between gap-5 transition-transform hover:-translate-y-1"
              style={{ borderColor: `${accent}88` }}
            >
              <div>
                <div
                  className="w-14 h-14 rounded-2xl border-2 flex items-center justify-center mb-4 shadow-[0_4px_0_rgba(0,0,0,0.5)]"
                  style={{
                    backgroundColor: `${accent}26`,
                    borderColor: `${accent}99`,
                    color: accent,
                  }}
                >
                  <Gift className="w-7 h-7" />
                </div>
                <span
                  className="inline-block px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-[0.14em]"
                  style={{ backgroundColor: `${accent}20`, color: accent }}
                >
                  {item.rarity}
                </span>
                <h2 className="font-display text-xl font-bold text-[#FFF8E8] mt-2 leading-snug">
                  {item.name}
                </h2>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#90A6C7] mt-1">
                  {item.category}
                </p>
              </div>

              <div className="pt-3 border-t-2 border-white/[0.08] flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-base font-black text-[#FFD859] tabular-nums">
                  <Coins className="w-4 h-4" />
                  {item.coinCost}
                </span>
                <span className="px-2.5 py-0.5 rounded-lg bg-[#091529] border border-white/10 text-[10px] font-black uppercase tracking-wider text-[#A9BCD9]">
                  Preview
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="game-slot-card rounded-2xl px-5 py-4 flex items-center gap-3.5 border-[#F2CE7E]/40">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#FFDD68] to-[#C97E08] border-2 border-[#FFF4C4] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-[#4A2500]" />
          </div>
          <h3 className="font-display text-lg font-bold text-[#FFF8E8]">Daily Quests</h3>
        </div>
        <div className="game-slot-card rounded-2xl px-5 py-4 flex items-center gap-3.5 border-[#5CE4A7]/40">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-b from-[#34d08c] to-[#13744a] border-2 border-[#A7F5D2] flex items-center justify-center shrink-0">
            <Award className="w-5 h-5 text-white" />
          </div>
          <h3 className="font-display text-lg font-bold text-[#FFF8E8]">Verified Ledger</h3>
        </div>
      </div>
    </div>
  );
}
