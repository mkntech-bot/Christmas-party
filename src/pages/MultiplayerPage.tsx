import { useEffect, useState } from 'react';
import { ChevronLeft, Users, Play, KeyRound } from 'lucide-react';
import { getGameBySlug } from '../../shared/games/registry.ts';
import { GameArtwork } from '../components/GameArtwork.tsx';
import { PrivateRoomLobby } from '../components/PrivateRoomLobby.tsx';
import { SnowballFightArena } from '../games/SnowballFightArena.tsx';
import { ChristmasMiniGames } from '../games/ChristmasMiniGames.tsx';
import { useGameSocket } from '../hooks/useGameSocket.ts';
import { requestSnowballLandscapeNow, useLandscapeLock } from '../hooks/useLandscapeLock.ts';
import { RotateToLandscapePrompt } from '../components/mobile/RotateToLandscapePrompt.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { usePlayerProgress } from '../contexts/PlayerProgressContext.tsx';
import { sfx } from '../games/sfx.ts';
import type { AppRoute } from '../components/TopBar.tsx';
import type { GameSlug } from '../../shared/types.ts';
import {
  SNOWBALL_ABILITY_GROUP_STORAGE_KEY,
  sanitizeAbilityGroup,
  type SnowballAbilityGroup,
} from '../../shared/snowball.ts';

interface MultiplayerPageProps {
  initialRoomCode?: string;
  joinOnly?: boolean;
  onNavigate: (next: AppRoute) => void;
  onActiveGameChange?: (active: boolean) => void;
}

const MULTIPLAYER_GAMES: GameSlug[] = ['snowball-fight-arena', 'christmas-mini-games'];

export function MultiplayerPage({
  initialRoomCode = '',
  joinOnly = false,
  onNavigate,
  onActiveGameChange,
}: MultiplayerPageProps) {
  const { user, profile } = useAuth();
  const progress = usePlayerProgress();
  const [selectedAbilityGroup, setSelectedAbilityGroup] = useState<SnowballAbilityGroup>(() => {
    try {
      return sanitizeAbilityGroup(window.localStorage.getItem(SNOWBALL_ABILITY_GROUP_STORAGE_KEY));
    } catch {
      return 'all';
    }
  });
  const socket = useGameSocket(
    progress.selectedCharacterId,
    progress.snowballShieldOwned,
    progress.snowballShieldCount,
    selectedAbilityGroup
  );
  const handleSelectAbilityGroup = (group: SnowballAbilityGroup) => {
    const clean = sanitizeAbilityGroup(group);
    setSelectedAbilityGroup(clean);
    try {
      window.localStorage.setItem(SNOWBALL_ABILITY_GROUP_STORAGE_KEY, clean);
    } catch {
      // Ignore storage quota errors
    }
    socket.setAbilityGroup(clean);
  };
  const [selectedSlug, setSelectedSlug] = useState<GameSlug>('snowball-fight-arena');
  const [hasPickedGame, setHasPickedGame] = useState<boolean>(Boolean(initialRoomCode || joinOnly));

  useEffect(() => {
    if (initialRoomCode || joinOnly) {
      setHasPickedGame(true);
    }
  }, [initialRoomCode, joinOnly]);

  const activeGameSlug: GameSlug = socket.room?.gameSlug ?? selectedSlug;
  const activeGame = getGameBySlug(activeGameSlug)!;
  const [selectedModeId, setSelectedModeId] = useState(activeGame.modes[0].id);

  useEffect(() => {
    setSelectedModeId(activeGame.modes[0].id);
  }, [activeGame.slug, activeGame.modes]);

  const isInMatch = Boolean(socket.snowballState || socket.partyCupState);

  const inSnowballFlow = Boolean(
    socket.snowballState ||
      socket.room?.gameSlug === 'snowball-fight-arena' ||
      (hasPickedGame && selectedSlug === 'snowball-fight-arena' && !joinOnly) ||
      (joinOnly && !socket.room)
  );
  const landscape = useLandscapeLock(inSnowballFlow);

  useEffect(() => {
    onActiveGameChange?.(isInMatch);
    return () => onActiveGameChange?.(false);
  }, [isInMatch, onActiveGameChange]);

  const syncErrorBanner = progress.lastSyncError ? (
    <div className="mb-3 px-4 py-2.5 rounded-xl bg-[#4e161a]/95 border-2 border-[#FF7B7F]/70 text-xs font-bold text-[#FFD5D6] flex items-center justify-between gap-3">
      <span>{progress.lastSyncError}</span>
      <button
        type="button"
        onClick={progress.clearSyncError}
        className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg bg-[#7f1d1d] hover:bg-[#991b1b] text-white shrink-0"
      >
        Dismiss
      </button>
    </div>
  ) : null;

  if (socket.partyCupState) {
    return (
      <ChristmasMiniGames
        onlineState={socket.partyCupState}
        onlineUid={user?.uid ?? null}
        clockOffsetMs={socket.clockOffsetMs}
        onReactTap={socket.sendPartyCupReact}
        onReactRetry={socket.sendPartyCupReactRetry}
        onDashStep={socket.sendPartyCupDash}
        onSequenceTap={socket.sendPartyCupSequence}
        onBackToRoom={() => socket.clearPartyCupState()}
        onExit={() => socket.clearPartyCupState()}
      />
    );
  }

  // When a live Snowball Fight match begins, launch straight into Snowball Fight Arena
  if (socket.snowballState) {
    const roomModeId =
      socket.room?.mode === 'team-battle' || socket.room?.mode === 'last-standing'
        ? socket.room.mode
        : 'ffa';
    const isHost = Boolean(user && socket.room && socket.room.hostId === user.uid);
    const myMatchCharId =
      socket.snowballState.players.find((p) => p.uid === user?.uid)?.characterId ??
      progress.selectedCharacterId;
    const myMatchGroup = sanitizeAbilityGroup(
      socket.room?.players.find((p) => p.uid === user?.uid)?.abilityGroup ?? selectedAbilityGroup
    );
    return (
      <>
        <SnowballFightArena
          modeLabel={`Live Room ${socket.room?.roomCode ?? ''}`.trim()}
          modeId={roomModeId}
          localPlayerName={profile?.displayName || user?.displayName || 'You'}
          selectedCharacterId={myMatchCharId}
          initialAbilityGroup={myMatchGroup}
          shieldOwned={progress.snowballShieldOwned}
          shieldCount={progress.snowballShieldCount}
          onShieldConsumed={(remaining) => {
            void progress.consumeShield(remaining);
          }}
          onMatchEnd={(coins) => progress.awardCoins(coins)}
          onlineState={socket.snowballState}
          subscribeSnowballState={socket.subscribeSnowballState}
          onlineUid={user?.uid ?? null}
          isHost={isHost}
          onOnlineInput={socket.sendSnowballInput}
          onOnlineAbility={socket.sendSnowballAbility}
          onOnlineShield={socket.sendSnowballShield}
          onPlayAgain={() => {
            if (isHost) {
              socket.startMatch();
            } else {
              socket.setReady(true);
              socket.clearSnowballState();
            }
          }}
          onBackToLobby={() => socket.clearSnowballState()}
          onLeaveGame={() => {
            socket.leaveRoom();
            setHasPickedGame(false);
          }}
          onExit={() => socket.clearSnowballState()}
        />
      </>
    );
  }

  // Dedicated Join-Room-Only screen (no Create Room or game picker)
  if (joinOnly && !socket.room) {
    return (
      <div className="relative z-10 max-w-lg mx-auto px-4 sm:px-6 pt-[82px] pb-8 space-y-4 screen-enter">
        {syncErrorBanner}
        <PrivateRoomLobby
          game={activeGame}
          selectedModeId={selectedModeId}
          initialRoomCode={initialRoomCode}
          joinOnly
          onBack={() => {
            try {
              const url = new URL(window.location.href);
              if (url.searchParams.has('room')) {
                url.searchParams.delete('room');
                window.history.replaceState({}, '', url.pathname + url.search + url.hash);
              }
            } catch {
              // Ignore history errors in restricted frames
            }
            onNavigate({ page: 'home' });
          }}
          connected={socket.connected}
          authenticated={socket.authenticated}
          onlineCount={socket.onlineCount}
          room={socket.room}
          lastError={socket.lastError}
          selectedCharacterId={progress.selectedCharacterId}
          selectedAbilityGroup={selectedAbilityGroup}
          ownedCharacters={progress.ownedCharacters}
          coins={progress.coins}
          onSelectCharacter={(charId) => {
            progress.selectCharacter(charId);
            socket.setCharacter(charId);
          }}
          onSelectAbilityGroup={handleSelectAbilityGroup}
          onBuyCharacter={progress.buyCharacter}
          onClearError={socket.clearError}
          onCreateRoom={(mode, maxPlayers, teamSize) =>
            socket.createRoom(activeGame.slug, mode, maxPlayers, teamSize)
          }
          onJoinRoom={(code) => socket.joinRoom(code)}
          onLeaveRoom={socket.leaveRoom}
          onSetReady={socket.setReady}
          onSetTeamSide={socket.setTeamSide}
          onStartMatch={socket.startMatch}
        />
        <RotateToLandscapePrompt
          visible={landscape.isPortraitMobile}
          onBack={() => onNavigate({ page: 'home' })}
          backLabel="Back Home"
          lockStatus={landscape.lockStatus}
          lockMessage={landscape.lockMessage}
          isLocking={landscape.isLocking}
        />
      </div>
    );
  }

  // Step 1: Always pick a game before creating a room and inviting friends
  if (!socket.room && !hasPickedGame) {
    return (
      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-8 pt-[88px] pb-12 space-y-6 screen-enter">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#FFD859] title-logo-bottom">
            Select Game
          </h1>

          <button
            type="button"
            onClick={() => {
              sfx.click();
              onNavigate({ page: 'multiplayer', joinOnly: true });
            }}
            className="game-btn-blue inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl border-2 border-[#93c5fd] text-xs font-black uppercase tracking-wider text-white party-stroke-text whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4" />
            Join With Code
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {MULTIPLAYER_GAMES.map((slug) => {
            const g = getGameBySlug(slug)!;
            return (
              <button
                key={slug}
                type="button"
                onClick={() => {
                  sfx.portal();
                  if (slug === 'snowball-fight-arena') {
                    void requestSnowballLandscapeNow();
                  }
                  setSelectedSlug(slug);
                  setHasPickedGame(true);
                }}
                className="group relative rounded-[28px] overflow-hidden border-2 border-[#FFD859]/55 hover:border-[#FFD859] bg-[#091529] text-left shadow-[0_14px_36px_rgba(0,0,0,0.55)] transition-transform hover:-translate-y-1 active:translate-y-0 min-h-[250px] sm:min-h-[300px] flex flex-col justify-end"
              >
                <div className="absolute inset-0">
                  <GameArtwork game={g} className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" />
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(0deg, rgba(7,12,24,0.95) 0%, rgba(7,12,24,0.52) 48%, rgba(7,12,24,0.12) 100%)',
                    }}
                  />
                </div>

                <div className="relative z-10 p-5 sm:p-6 flex items-end justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#091529]/85 border border-white/15 text-[10px] font-mono font-black uppercase tracking-wider text-[#FFD859]">
                      <Users className="w-3 h-3" />
                      {Math.max(2, g.minPlayers)}–{g.maxPlayers} Players
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#FFF8E8] game-crest-heading truncate">
                      {g.shortTitle}
                    </h2>
                  </div>

                  <span className="game-btn-gold px-4 py-2.5 rounded-2xl border-2 border-[#FFF4C4] inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider shrink-0">
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Step 2: Create / Join Room & Invite Friends for the selected game
  return (
    <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-8 pt-[88px] pb-12 space-y-6 screen-enter">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {!socket.room && (
            <button
              type="button"
              onClick={() => {
                sfx.back();
                setHasPickedGame(false);
              }}
              aria-label="Change game"
              className="game-btn-slate px-3.5 py-2.5 rounded-2xl inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[#FFF8E8] whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
              Games
            </button>
          )}
          <h1 className="font-display text-3xl sm:text-5xl font-bold text-[#FFD859] title-logo-bottom truncate">
            {activeGame.shortTitle}
          </h1>
        </div>
      </div>

      {/* Mode Selector */}
      {!socket.room && (
        <div className="flex flex-wrap items-center gap-2">
          {activeGame.modes.map((mode) => {
            const active = selectedModeId === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  sfx.click();
                  setSelectedModeId(mode.id);
                }}
                className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider whitespace-nowrap ${
                  active
                    ? 'game-btn-primary border-2 border-[#FFD2B8] text-white party-stroke-text'
                    : 'game-tab-idle'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      )}

      {syncErrorBanner}
      <PrivateRoomLobby
        game={activeGame}
        selectedModeId={selectedModeId}
        initialRoomCode={initialRoomCode}
        connected={socket.connected}
        authenticated={socket.authenticated}
        onlineCount={socket.onlineCount}
        room={socket.room}
        lastError={socket.lastError}
        selectedCharacterId={progress.selectedCharacterId}
        selectedAbilityGroup={selectedAbilityGroup}
        ownedCharacters={progress.ownedCharacters}
        coins={progress.coins}
        onSelectCharacter={(charId) => {
          progress.selectCharacter(charId);
          socket.setCharacter(charId);
        }}
        onSelectAbilityGroup={handleSelectAbilityGroup}
        onBuyCharacter={progress.buyCharacter}
        onClearError={socket.clearError}
        onCreateRoom={(mode, maxPlayers, teamSize) =>
          socket.createRoom(activeGame.slug, mode, maxPlayers, teamSize)
        }
        onJoinRoom={(code) => socket.joinRoom(code)}
        onLeaveRoom={socket.leaveRoom}
        onSetReady={socket.setReady}
        onSetTeamSide={socket.setTeamSide}
        onStartMatch={socket.startMatch}
      />
      <RotateToLandscapePrompt
        visible={landscape.isPortraitMobile}
        onBack={() => {
          if (socket.room) socket.leaveRoom();
          setHasPickedGame(false);
        }}
        backLabel="Back"
        lockStatus={landscape.lockStatus}
        lockMessage={landscape.lockMessage}
        isLocking={landscape.isLocking}
      />
    </div>
  );
}
