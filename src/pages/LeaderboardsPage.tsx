import { useEffect, useState } from 'react';
import { Trophy, AlertCircle, Crown, Award } from 'lucide-react';
import { fetchLeaderboard } from '../lib/firebase.ts';
import { PlayerAvatarBadge } from '../components/PlayerAvatarBadge.tsx';
import { sfx } from '../games/sfx.ts';
import type { LeaderboardRow } from '../../shared/types.ts';

const BOARDS = [
  { key: 'player_overall_all', label: 'Champions' },
  { key: 'team_overall_all', label: 'Clans' },
  { key: 'player_snowball_all', label: 'Snowball Arena' },
  { key: 'player_runner_all', label: 'African Runner' },
  { key: 'player_weekly_current', label: 'Weekly' },
  { key: 'team_seasonal_winter', label: 'Seasonal' },
];

export function LeaderboardsPage() {
  const [boardKey, setBoardKey] = useState(BOARDS[0].key);
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchLeaderboard(boardKey, 25)
      .then((data) => {
        if (active) setRows(data);
      })
      .catch(() => {
        if (active) setError('Unable to read verified standings right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [boardKey]);

  const top3 = rows.slice(0, 3);
  const rest = rows.slice(3);

  return (
    <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-8 pt-[88px] pb-14 space-y-6 screen-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#FFD859] title-logo-bottom">
          Leaderboards
        </h1>
        <span className="px-3.5 py-1.5 rounded-xl game-screen-badge text-xs font-black uppercase tracking-[0.16em] text-[#F2CE7E]">
          Season 1
        </span>
      </div>

      {/* Category Switcher */}
      <div
        role="tablist"
        aria-label="Leaderboard scope"
        className="flex flex-wrap items-center gap-2"
      >
        {BOARDS.map((board) => {
          const active = boardKey === board.key;
          return (
            <button
              key={board.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                sfx.click();
                setBoardKey(board.key);
              }}
              className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider whitespace-nowrap ${
                active
                  ? 'game-btn-gold border-2 border-[#FFF4C4]'
                  : 'game-tab-idle'
              }`}
            >
              {board.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="game-shell-card rounded-[28px] p-14 text-center text-sm font-black uppercase tracking-wider text-[#FFD859]">
          Loading Standings…
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-[#4E161A]/90 border-2 border-[#FF7B7F]/60 p-6 flex items-center justify-center gap-2 text-sm font-bold text-[#FFD5D6]">
          <AlertCircle className="w-5 h-5 text-[#FF8C90]" />
          <span>{error}</span>
        </div>
      ) : rows.length === 0 ? (
        <div className="game-shell-card rounded-[28px] p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-b from-[#FFDD68] to-[#C97E08] border-2 border-[#FFF4C4] shadow-[0_5px_0_#6B3A04] flex items-center justify-center mx-auto">
            <Trophy className="w-8 h-8 text-[#4A2500]" />
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#FFF8E8] game-crest-heading">
            No Rankings Yet
          </h2>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Top-3 Dimensional Podium */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            {[top3[1], top3[0], top3[2]].map((entry, slot) => {
              if (!entry) return <div key={`empty-${slot}`} className="hidden sm:block" />;
              const isFirst = entry.rank === 1;
              const isSecond = entry.rank === 2;
              const accent = isFirst ? '#FFD859' : isSecond ? '#DCE6F5' : '#E39A60';
              const heightClass = isFirst ? 'sm:pb-10 sm:pt-8' : 'sm:py-6';
              return (
                <div
                  key={entry.entityId}
                  className={`game-shell-card rounded-[26px] p-6 ${heightClass} flex flex-col items-center text-center gap-3`}
                  style={{ borderColor: accent }}
                >
                  <div
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#091529] border text-xs font-black uppercase tracking-[0.16em]"
                    style={{ color: accent, borderColor: `${accent}80` }}
                  >
                    {isFirst ? <Crown className="w-4 h-4 fill-current/25" /> : <Award className="w-4 h-4" />}
                    #{entry.rank}
                  </div>
                  <PlayerAvatarBadge name={entry.displayName} size={isFirst ? 'xl' : 'lg'} />
                  <p className="font-display text-xl font-bold text-[#FFF8E8] truncate max-w-full">
                    {entry.displayName}
                  </p>
                  <p className="font-mono text-2xl font-black tabular-nums" style={{ color: accent }}>
                    {entry.points}
                  </p>
                  <p className="text-[11px] font-mono font-bold text-[#A9BCD9] tabular-nums">
                    {entry.wins}W · {entry.gamesPlayed}M
                  </p>
                </div>
              );
            })}
          </div>

          {/* Remaining Ranked Banners */}
          {rest.length > 0 && (
            <div className="space-y-2.5">
              {rest.map((row) => (
                <div
                  key={row.entityId}
                  className="game-slot-card rounded-2xl px-5 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span className="font-mono text-lg font-black text-[#FFD859] w-10 tabular-nums shrink-0">
                      #{row.rank}
                    </span>
                    <PlayerAvatarBadge name={row.displayName} size="sm" />
                    <span className="font-bold text-[#FFF8E8] truncate">{row.displayName}</span>
                  </div>
                  <div className="flex items-center gap-5 text-xs font-mono tabular-nums shrink-0">
                    <span className="hidden sm:inline font-bold text-[#A9BCD9]">
                      {row.wins}W / {row.gamesPlayed}M
                    </span>
                    <span className="px-3 py-1 rounded-lg bg-[#091529] border border-[#F2CE7E]/40 text-sm font-black text-[#FFD859]">
                      {row.points}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
