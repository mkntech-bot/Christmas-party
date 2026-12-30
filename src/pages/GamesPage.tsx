import { useState } from 'react';
import { ChevronLeft, ChevronRight, Play, Users, Shield, Coins, Clock } from 'lucide-react';
import { GAMES_REGISTRY } from '../../shared/games/registry.ts';
import { GameArtwork } from '../components/GameArtwork.tsx';
import { sfx } from '../games/sfx.ts';
import { requestSnowballLandscapeNow } from '../hooks/useLandscapeLock.ts';
import type { AppRoute } from '../components/TopBar.tsx';

interface GamesPageProps {
  onNavigate: (next: AppRoute) => void;
}

export function GamesPage({ onNavigate }: GamesPageProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const game = GAMES_REGISTRY[activeIdx];
  const isSnowball = game.slug === 'snowball-fight-arena';

  const selectIndex = (idx: number) => {
    const next = (idx + GAMES_REGISTRY.length) % GAMES_REGISTRY.length;
    setActiveIdx(next);
    sfx.hover();
  };

  return (
    <div className="relative z-10 min-h-screen flex flex-col justify-between pt-[84px] pb-6 px-4 sm:px-8 max-w-[1440px] mx-auto screen-enter">
      {/* Cinematic Active Game World Portal Stage */}
      <div className="flex-1 flex items-center my-4">
        <div
          className="relative w-full rounded-[28px] overflow-hidden border-2 transition-colors duration-500 min-h-[430px] sm:min-h-[490px] flex flex-col justify-end"
          style={{
            borderColor: `${game.accentColor}99`,
            boxShadow: `0 24px 60px rgba(0,0,0,0.65), 0 0 40px ${game.accentColor}28`,
          }}
        >
          {/* Full-bleed World Illustration */}
          <div className="absolute inset-0">
            <GameArtwork game={game} className="w-full h-full" />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(90deg, rgba(7,12,24,0.92) 0%, rgba(7,12,24,0.72) 44%, rgba(7,12,24,0.18) 100%), linear-gradient(0deg, rgba(7,12,24,0.92) 0%, rgba(7,12,24,0.15) 55%, rgba(7,12,24,0.28) 100%)',
              }}
            />
          </div>

          {/* Left / Right Portal Cycle Arrows */}
          <button
            type="button"
            aria-label="Previous game world"
            onClick={() => selectIndex(activeIdx - 1)}
            className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-[rgba(9,16,32,0.82)] border border-white/20 hover:border-[#F2CE7E] text-white flex items-center justify-center transition-transform hover:scale-105"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            aria-label="Next game world"
            onClick={() => selectIndex(activeIdx + 1)}
            className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-[rgba(9,16,32,0.82)] border border-white/20 hover:border-[#F2CE7E] text-white flex items-center justify-center transition-transform hover:scale-105"
          >
            <ChevronRight className="w-6 h-6" />
          </button>

          {/* World Identity & Launch Controls */}
          <div className="relative z-10 p-6 sm:p-10 lg:p-12 max-w-2xl">
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold uppercase tracking-[0.16em] mb-3">
              <span style={{ color: game.accentColor }}>
                World 0{activeIdx + 1} / 0{GAMES_REGISTRY.length}
              </span>
              <span className="text-white/40">·</span>
              <span className="text-[#F2CE7E]">{game.category}</span>
              <span className="text-white/40">·</span>
              <span className={isSnowball ? 'text-[#5CE4A7]' : 'text-[#DCE7F7]'}>
                {isSnowball ? 'Live Online + Practice' : 'Playable Now (Solo)'}
              </span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#FFF8E8] game-title-shadow mb-3">
              {game.title}
            </h1>

            <p className="text-sm sm:text-base text-[#DCE7F7] leading-relaxed mb-6 max-w-xl">
              {game.description}
            </p>

            {/* Quick Game Specs Strip */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-semibold text-[#C7D2E2] mb-7 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#F2CE7E]" />
                {game.minPlayers}–{game.maxPlayers} Players
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#F2CE7E]" />
                {game.estimatedMinutes}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-[#5CE4A7]" />
                {game.networkLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#F2CE7E]">
                <Coins className="w-4 h-4" />
                +{game.rewardPreview.winCoins} Win Coins
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => {
                  sfx.portal();
                  if (isSnowball) {
                    void requestSnowballLandscapeNow();
                  }
                  onNavigate({ page: 'game-detail', slug: game.slug, autoPlay: false });
                }}
                className="game-btn-primary px-8 py-3.5 rounded-2xl inline-flex items-center gap-3 text-white font-display text-xl font-bold tracking-wider"
              >
                <Play className="w-5 h-5 fill-current" />
                PLAY
              </button>

              {isSnowball ? (
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    void requestSnowballLandscapeNow();
                    onNavigate({ page: 'multiplayer' });
                  }}
                  className="game-btn-evergreen px-6 py-3.5 rounded-2xl inline-flex items-center gap-2 text-white text-sm font-bold uppercase tracking-wider"
                >
                  <Users className="w-4 h-4" />
                  Multiplayer Room
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    onNavigate({ page: 'game-detail', slug: game.slug, autoPlay: false });
                  }}
                  className="px-5 py-3.5 rounded-2xl bg-[rgba(11,20,38,0.85)] border border-white/20 hover:border-[#F2CE7E] text-sm font-semibold text-[#F4F7FB] transition-colors"
                >
                  Rules & Modes
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Horizontal 6-Portal World Selector Dock */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {GAMES_REGISTRY.map((item, idx) => {
          const active = idx === activeIdx;
          return (
            <button
              key={item.slug}
              type="button"
              onClick={() => selectIndex(idx)}
              className="group relative rounded-2xl overflow-hidden text-left transition-all duration-200 aspect-[16/10]"
              style={{
                border: active ? `2.5px solid #F2CE7E` : '1.5px solid rgba(255,255,255,0.14)',
                transform: active ? 'translateY(-6px)' : 'none',
                boxShadow: active
                  ? '0 10px 24px rgba(242,206,126,0.28), 0 4px 0 #7a5010'
                  : '0 6px 14px rgba(0,0,0,0.45)',
              }}
            >
              <GameArtwork game={item} className="w-full h-full" />
              <div
                className="absolute inset-0"
                style={{
                  background: active
                    ? 'linear-gradient(0deg, rgba(8,14,28,0.92) 0%, rgba(8,14,28,0.15) 70%)'
                    : 'linear-gradient(0deg, rgba(8,14,28,0.92) 0%, rgba(8,14,28,0.52) 100%)',
                }}
              />
              <div className="absolute bottom-2 left-2.5 right-2.5">
                <p
                  className={`text-xs font-bold leading-tight truncate ${
                    active ? 'text-[#F2CE7E]' : 'text-[#F4F7FB]'
                  }`}
                >
                  {item.shortTitle}
                </p>
                <p className="text-[10px] text-[#C7D2E2]/80 tabular-nums mt-0.5">
                  {item.minPlayers}–{item.maxPlayers} players
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
