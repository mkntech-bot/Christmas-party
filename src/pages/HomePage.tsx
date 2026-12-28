import { Play, KeyRound, Users, Shield, Trophy, Settings, Gift, Star } from 'lucide-react';
import { sfx } from '../games/sfx.ts';
import type { AppRoute } from '../components/TopBar.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import type { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface HomePageProps {
  onNavigate: (next: AppRoute) => void;
  pwaInstall: ReturnType<typeof usePWAInstall>;
}

export function HomePage({ onNavigate, pwaInstall }: HomePageProps) {
  const go = (next: AppRoute, isPrimary = false) => {
    if (isPrimary) sfx.portal();
    else sfx.click();
    onNavigate(next);
  };

  const menuTiles: {
    label: string;
    icon: typeof Users;
    bgClass: string;
    target: AppRoute;
  }[] = [
    {
      label: 'MULTIPLAYER',
      icon: Users,
      bgClass: 'bg-gradient-to-b from-[#34d08c] via-[#1ea368] to-[#13744a]',
      target: { page: 'multiplayer' },
    },
    {
      label: 'TEAMS',
      icon: Shield,
      bgClass: 'bg-gradient-to-b from-[#a875ff] via-[#7c45e0] to-[#5628b0]',
      target: { page: 'teams' },
    },
    {
      label: 'LEADERBOARDS',
      icon: Trophy,
      bgClass: 'bg-gradient-to-b from-[#ffdd68] via-[#f0ad22] to-[#c97e08]',
      target: { page: 'leaderboards' },
    },
    {
      label: 'SETTINGS',
      icon: Settings,
      bgClass: 'bg-gradient-to-b from-[#8da3c2] via-[#5d7394] to-[#3e506b]',
      target: { page: 'settings' },
    },
  ];

  return (
    <div className="relative z-10 h-[100dvh] w-full overflow-hidden flex flex-col justify-between items-center px-5 pt-[64px] sm:pt-[76px] pb-[max(2.25rem,env(safe-area-inset-bottom))] sm:pb-[max(3rem,env(safe-area-inset-bottom))] safe-game-shell pointer-events-none">
      {/* Top Game Logo Emblem — floats cleanly over the open 3D snowy Christmas village */}
      <div className="flex flex-col items-center text-center mt-2 sm:mt-4 lg:mt-6 animate-float select-none">
        <div className="flex items-center gap-2 mb-1">
          <Star className="w-4 h-4 text-[#FFE46B] fill-[#FFE46B] drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]" />
          <Star className="w-6 h-6 text-[#FFF1A6] fill-[#FFE46B] drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)] -mt-1.5" />
          <Star className="w-4 h-4 text-[#FFE46B] fill-[#FFE46B] drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]" />
        </div>

        <h1 className="font-display font-bold tracking-tight leading-[0.88] select-none">
          <span className="block text-[2.95rem] sm:text-6xl lg:text-7xl text-[#FFF9EC] title-logo-top">
            Christmas
          </span>
          <span className="block text-[3.35rem] sm:text-[4.25rem] lg:text-[5rem] text-[#FFD859] title-logo-bottom">
            Party
          </span>
        </h1>
      </div>

      {/* Bottom Thumb-Friendly Mobile Game Button Cluster — Titles ONLY */}
      <div className="w-full max-w-[360px] sm:max-w-[400px] lg:max-w-[430px] flex flex-col items-center gap-3 pointer-events-auto screen-enter">
        {/* Hero Primary PLAY Button */}
        <button
          type="button"
          onMouseEnter={() => sfx.hover()}
          onClick={() => go({ page: 'games' }, true)}
          className="title-btn-play relative w-full h-[64px] sm:h-[70px] rounded-[24px] flex items-center justify-center gap-3 text-white overflow-hidden group"
        >
          <span className="pointer-events-none absolute top-[4px] left-[8%] right-[8%] h-[34%] rounded-full bg-white/25" />
          <Play className="relative z-10 w-7 h-7 fill-current drop-shadow-[0_2px_0_rgba(80,10,12,0.8)] group-hover:scale-110 transition-transform" />
          <span className="relative z-10 font-display text-3xl sm:text-[2rem] font-bold tracking-[0.06em] party-stroke-text">
            PLAY
          </span>
        </button>

        {/* Primary JOIN ROOM Button (replaces Games) */}
        <button
          type="button"
          onMouseEnter={() => sfx.hover()}
          onClick={() => go({ page: 'multiplayer', joinOnly: true }, true)}
          className="title-btn-join relative w-full h-[54px] sm:h-[58px] rounded-[22px] flex items-center justify-center gap-2.5 text-white overflow-hidden group"
        >
          <span className="pointer-events-none absolute top-[3px] left-[8%] right-[8%] h-[34%] rounded-full bg-white/25" />
          <KeyRound className="relative z-10 w-5 h-5 drop-shadow-[0_2px_0_rgba(8,36,78,0.8)] group-hover:rotate-[-8deg] transition-transform" />
          <span className="relative z-10 text-lg sm:text-xl font-black tracking-[0.08em] party-stroke-text">
            JOIN ROOM
          </span>
        </button>

        {/* Compact 2x2 Glossy Game Menu Tiles — Titles ONLY */}
        <nav aria-label="Main game menu" className="w-full grid grid-cols-2 gap-2.5 sm:gap-3 pt-1">
          {menuTiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.label}
                type="button"
                onMouseEnter={() => sfx.hover()}
                onClick={() => go(tile.target)}
                className={`title-tile relative h-[54px] sm:h-[60px] rounded-[18px] px-2.5 flex items-center justify-center gap-1.5 sm:gap-2 text-white overflow-hidden ${tile.bgClass}`}
              >
                <span className="pointer-events-none absolute top-[3px] left-[10%] right-[10%] h-[32%] rounded-full bg-white/25" />
                <Icon className="relative z-10 w-4 h-4 sm:w-5 sm:h-5 shrink-0 drop-shadow-[0_2px_0_rgba(0,0,0,0.5)]" />
                <span className="relative z-10 text-[10.5px] sm:text-xs font-black tracking-[0.04em] sm:tracking-[0.06em] whitespace-nowrap party-stroke-text">
                  {tile.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Direct Main-Menu Install App Button (auto-hides when already installed) */}
        <PWAInstallButton install={pwaInstall} />
      </div>

      {/* Subtle Floating Icon-Only Rewards Button (top-left opposite TopBar controls — never overlaps menu tiles) */}
      <button
        type="button"
        aria-label="Rewards"
        onMouseEnter={() => sfx.hover()}
        onClick={() => go({ page: 'rewards' })}
        className="pointer-events-auto fixed top-[14px] left-4 sm:top-[14px] sm:left-7 z-40 w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-b from-[#FFDE6B] to-[#DE8E10] border-[2.5px] border-[#FFF6CF] shadow-[0_4px_0_#6B3A04,0_8px_18px_rgba(0,0,0,0.42)] flex items-center justify-center text-[#5A2D00] hover:-translate-y-0.5 active:translate-y-[2px] transition-transform"
      >
        <Gift className="w-5 h-5" />
      </button>
    </div>
  );
}
