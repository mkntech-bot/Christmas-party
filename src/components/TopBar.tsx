import { ArrowLeft, Coins, Music2, Volume2, VolumeX, Gift } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { PlayerAvatarBadge } from './PlayerAvatarBadge.tsx';
import { sfx } from '../games/sfx.ts';

export type AppRoute =
  | { page: 'home' }
  | { page: 'games' }
  | { page: 'multiplayer'; roomCode?: string; joinOnly?: boolean }
  | { page: 'game-detail'; slug: string; autoPlay?: boolean; roomCode?: string }
  | { page: 'teams' }
  | { page: 'leaderboards' }
  | { page: 'rewards' }
  | { page: 'profile' }
  | { page: 'settings' };

interface TopBarProps {
  route: AppRoute;
  onNavigate: (next: AppRoute) => void;
  muted: boolean;
  onToggleMute: () => void;
  musicOn: boolean;
  onToggleMusic: () => void;
}

const PAGE_LABELS: Record<AppRoute['page'], string> = {
  home: 'Main Menu',
  games: 'Game Worlds',
  multiplayer: 'Join Room',
  'game-detail': 'Game Stage',
  teams: 'Clan Hall',
  leaderboards: 'Champions',
  rewards: 'Holiday Vault',
  profile: 'Player Card',
  settings: 'Settings',
};

export function TopBar({
  route,
  onNavigate,
  muted,
  onToggleMute,
  musicOn,
  onToggleMusic,
}: TopBarProps) {
  const { user, profile, openAuthModal } = useAuth();
  const isHome = route.page === 'home';
  const isRewards = route.page === 'rewards';
  const isProfile = route.page === 'profile';
  const isSettings = route.page === 'settings';
  const showVaultBtn = !isHome && !isRewards;
  const showAudioBtns = !isSettings;
  const showProfileBtn = !isProfile;

  const go = (next: AppRoute) => {
    sfx.back();
    onNavigate(next);
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-40 pointer-events-none">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 h-[72px] flex items-center justify-between gap-3">
        {/* Left HUD Slot: Empty on Main Menu (keeps 3D village wide open), beveled Back button on sub-screens */}
        <div className="pointer-events-auto flex items-center gap-2.5 min-w-0">
          {!isHome && (
            <>
              <button
                type="button"
                onClick={() => go({ page: 'home' })}
                className="game-back-btn inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-[#FFF8E8] uppercase tracking-wider whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4 text-[#FFD859]" />
                <span>Main Menu</span>
              </button>
              <span className="hidden sm:inline-flex items-center px-3.5 py-1.5 rounded-xl game-screen-badge font-display text-sm font-bold text-[#FFD859] tracking-wide truncate">
                {PAGE_LABELS[route.page]}
              </span>
            </>
          )}
        </div>

        {/* Right HUD Slot: Screen-aware compact game controls + Player Crest */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {showVaultBtn && (
            <button
              type="button"
              onClick={() => {
                sfx.click();
                onNavigate({ page: 'rewards' });
              }}
              aria-label="Rewards Vault"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#FFDE6B] to-[#D98E12] border-2 border-[#FFF4C4] text-xs font-black uppercase tracking-wider text-[#4A2500] shadow-[0_4px_0_#6B3A04] hover:-translate-y-0.5 active:translate-y-[2px] transition-transform whitespace-nowrap"
            >
              <Gift className="w-3.5 h-3.5" />
              Vault
            </button>
          )}

          {showAudioBtns && (
            <>
              <button
                type="button"
                onClick={onToggleMusic}
                aria-label={musicOn ? 'Pause holiday music' : 'Play holiday music'}
                title={musicOn ? 'Pause Music' : 'Holiday Chimes'}
                className={`w-10 h-10 rounded-xl flex items-center justify-center border-2 transition-transform active:translate-y-[2px] ${
                  musicOn
                    ? 'bg-gradient-to-b from-[#2EB87C] to-[#176E48] border-[#9CF5CA] text-white shadow-[0_4px_0_#0C3B26]'
                    : 'bg-[rgba(13,25,48,0.9)] border-white/20 text-[#DCE7F7] shadow-[0_4px_0_rgba(4,9,20,0.85)] hover:border-[#F2CE7E]/70'
                }`}
              >
                <Music2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
                title={muted ? 'Unmute SFX' : 'Mute SFX'}
                className="w-10 h-10 rounded-xl flex items-center justify-center bg-[rgba(13,25,48,0.9)] border-2 border-white/20 text-[#DCE7F7] shadow-[0_4px_0_rgba(4,9,20,0.85)] hover:border-[#F2CE7E]/70 transition-transform active:translate-y-[2px]"
              >
                {muted ? <VolumeX className="w-4 h-4 text-[#FF8C90]" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </>
          )}

          {showProfileBtn &&
            (user ? (
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onNavigate({ page: 'profile' });
                }}
                className="flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-2xl bg-[rgba(13,25,48,0.92)] border-2 border-[rgba(242,206,126,0.42)] hover:border-[#FFD859] shadow-[0_4px_0_rgba(4,9,20,0.88)] transition-transform hover:-translate-y-0.5 active:translate-y-[2px] shrink-0"
              >
                <PlayerAvatarBadge
                  name={profile?.displayName || user.displayName || 'Player'}
                  avatarKey={profile?.avatarKey}
                  size="sm"
                />
                <div className="text-left leading-tight hidden sm:block max-w-[190px]">
                  <p className="text-xs font-bold text-[#FFF8E8] truncate">
                    {profile?.displayName || user.displayName || 'Player'}
                  </p>
                  <p className="text-[11px] font-mono text-[#FFD859] flex items-center gap-1 tabular-nums whitespace-nowrap">
                    <Coins className="w-3 h-3 shrink-0" />
                    {(profile?.coins ?? 0).toLocaleString()} · Lv {profile?.level ?? 1}
                  </p>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  openAuthModal('signin');
                }}
                className="game-btn-gold px-4 py-2 rounded-xl border-2 border-[#FFF4C4] text-xs font-black uppercase tracking-wider whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            ))}
        </div>
      </div>
    </header>
  );
}
