import { useEffect, useState } from 'react';
import { Users, Shield, Swords, AlertCircle, Crown, Sparkles } from 'lucide-react';
import { fetchTeamsDirectory } from '../lib/firebase.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { sfx } from '../games/sfx.ts';

interface TeamSummary {
  id: string;
  name?: string;
  slug?: string;
  description?: string;
  primaryColor?: string;
  secondaryColor?: string;
  memberCount?: number;
  isRecruiting?: boolean;
  wins?: number;
  losses?: number;
}

function ClanEmblem({
  name,
  primary = '#C8373B',
  secondary = '#1C7C54',
}: {
  name: string;
  primary?: string;
  secondary?: string;
}) {
  const letter = (name || 'C').charAt(0).toUpperCase();
  return (
    <svg viewBox="0 0 64 72" className="w-14 h-16 shrink-0 drop-shadow-lg" aria-hidden="true">
      <defs>
        <linearGradient id={`clan-${letter}-${primary.slice(1)}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={primary} />
          <stop offset="100%" stopColor={secondary} />
        </linearGradient>
      </defs>
      <path
        d="M32 4 L58 14 V36 C58 53 45 63 32 68 C19 63 6 53 6 36 V14 Z"
        fill={`url(#clan-${letter}-${primary.slice(1)})`}
        stroke="#F2CE7E"
        strokeWidth="3"
      />
      <text
        x="32"
        y="43"
        textAnchor="middle"
        fill="#FFF8E8"
        fontSize="26"
        fontWeight="700"
        fontFamily="Fraunces, Georgia, serif"
      >
        {letter}
      </text>
    </svg>
  );
}

export function TeamsPage() {
  const { user, authReady, openAuthModal } = useAuth();
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !user) {
      setTeams([]);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    fetchTeamsDirectory(24)
      .then((rows) => {
        if (active) setTeams(rows as TeamSummary[]);
      })
      .catch(() => {
        if (active) setError('Unable to load clans from Firestore right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, user]);

  return (
    <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-8 pt-[88px] pb-14 space-y-6 screen-enter">
      {/* Clan Hall Title */}
      <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#FFD859] title-logo-bottom">
        Clan Hall
      </h1>

      {/* Compact Crest Badges */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {[
          { icon: Crown, grad: 'from-[#FFDD68] to-[#C97E08]', border: '#FFF4C4', title: '1 Clan / Player' },
          { icon: Shield, grad: 'from-[#34d08c] to-[#13744a]', border: '#A7F5D2', title: 'Custom Emblems' },
          { icon: Swords, grad: 'from-[#ff6368] to-[#b51f25]', border: '#FFD2B8', title: '1v1 – 5v5 Battles' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="game-slot-card rounded-2xl px-4 py-3.5 flex items-center gap-3.5">
              <div
                className={`w-11 h-11 rounded-xl bg-gradient-to-b ${item.grad} border-2 flex items-center justify-center shrink-0 shadow-[0_3px_0_rgba(0,0,0,0.5)]`}
                style={{ borderColor: item.border }}
              >
                <Icon className="w-5 h-5 text-white drop-shadow" />
              </div>
              <span className="text-sm font-black uppercase tracking-wider text-[#FFF8E8]">
                {item.title}
              </span>
            </div>
          );
        })}
      </div>

      {/* Clan Directory */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <h2 className="font-display text-2xl font-bold text-[#FFF8E8] game-crest-heading inline-flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#FFD859]" />
          Clans
        </h2>
        {user && teams.length > 0 && (
          <span className="px-3 py-1 rounded-xl game-screen-badge text-xs font-mono font-bold text-[#FFD859] tabular-nums">
            {teams.length} Active
          </span>
        )}
      </div>

      {!user ? (
        <div className="game-shell-card rounded-[28px] p-9 sm:p-11 text-center max-w-lg mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-b from-[#a875ff] to-[#5628b0] border-2 border-[#E6D4FF] shadow-[0_5px_0_#2F1466] flex items-center justify-center mx-auto mb-5">
            <Users className="w-8 h-8 text-white drop-shadow" />
          </div>
          <p className="font-display text-3xl font-bold text-[#FFF8E8] game-crest-heading mb-6">
            Clan Hall
          </p>
          <button
            type="button"
            onClick={() => {
              sfx.click();
              openAuthModal('signin');
            }}
            className="game-btn-gold px-8 py-3.5 rounded-2xl border-2 border-[#FFF4C4] text-sm font-black uppercase tracking-[0.08em]"
          >
            Sign In
          </button>
        </div>
      ) : loading ? (
        <div className="game-shell-card rounded-[28px] p-12 text-center text-sm font-black uppercase tracking-wider text-[#FFD859]">
          Loading Clans…
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-[#4E161A]/90 border-2 border-[#FF7B7F]/60 p-6 flex items-center justify-center gap-3 text-sm font-bold text-[#FFD5D6]">
          <AlertCircle className="w-5 h-5 shrink-0 text-[#FF8C90]" />
          <span>{error}</span>
        </div>
      ) : teams.length === 0 ? (
        <div className="game-shell-card rounded-[28px] p-11 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-[#D9A441]/20 border-2 border-[#F2CE7E]/50 flex items-center justify-center mx-auto">
            <Shield className="w-7 h-7 text-[#FFD859]" />
          </div>
          <p className="font-display text-2xl font-bold text-[#FFF8E8] game-crest-heading">
            No Clans Yet
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.map((team) => (
            <div
              key={team.id}
              className="game-shell-card rounded-[24px] p-5 flex flex-col gap-4 transition-transform hover:-translate-y-1"
              style={{
                borderColor: `${team.primaryColor || '#F2CE7E'}88`,
              }}
            >
              <div className="flex items-center gap-4">
                <ClanEmblem
                  name={team.name || 'Clan'}
                  primary={team.primaryColor}
                  secondary={team.secondaryColor}
                />
                <div className="min-w-0">
                  <h3 className="font-display text-xl font-bold text-[#FFF8E8] truncate">
                    {team.name || 'Unnamed Clan'}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <span className="px-2 py-0.5 rounded-lg bg-[#091529] border border-white/10 text-[10px] font-mono font-bold text-[#FFD859] tabular-nums">
                      {team.memberCount ?? 1} Players
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                        team.isRecruiting
                          ? 'bg-[#1C7C54]/45 text-[#8CF5C4]'
                          : 'bg-white/10 text-[#A9BCD9]'
                      }`}
                    >
                      {team.isRecruiting ? 'Open' : 'Closed'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="pt-3 border-t-2 border-white/[0.08] flex items-center justify-between text-xs font-mono font-black tabular-nums">
                <span className="text-[#8CF5C4]">W {team.wins ?? 0}</span>
                <span className="text-[#FF9A9D]">L {team.losses ?? 0}</span>
                <span className="px-2.5 py-0.5 rounded-lg bg-[#FFD859]/15 border border-[#FFD859]/40 text-[#FFD859] font-sans text-[10px] uppercase tracking-wider">
                  Ready
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
