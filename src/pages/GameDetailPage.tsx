import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Coins,
  Shield,
  Users,
  Play,
  Info,
  Lock,
  Check,
  Sparkles,
  ShoppingBag,
  Wrench,
  RotateCw,
} from 'lucide-react';
import { getGameBySlug } from '../../shared/games/registry.ts';
import {
  SNOWBALL_CHARACTERS,
  SNOWBALL_SHIELD_BUNDLES,
  getSnowballCharacter,
  type SnowballShieldBundleDef,
} from '../../shared/snowballCharacters.ts';
import {
  SNOWBALL_ABILITY_GROUP_STORAGE_KEY,
  sanitizeAbilityGroup,
  type SnowballAbilityGroup,
} from '../../shared/snowball.ts';
import { RUNNER_TOOLS, getRunnerTool } from '../../shared/runnerTools.ts';
import { GameArtwork } from '../components/GameArtwork.tsx';
import { CharacterPreview } from '../components/CharacterPreview.tsx';
import { AbilityGroupSelector } from '../components/AbilityGroupSelector.tsx';
import { AboutGameModal } from '../components/AboutGameModal.tsx';
import { PrivateRoomLobby } from '../components/PrivateRoomLobby.tsx';
import { RotateToLandscapePrompt } from '../components/mobile/RotateToLandscapePrompt.tsx';
import { SnowballLoadingScreen } from '../components/mobile/SnowballLoadingScreen.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { usePlayerProgress } from '../contexts/PlayerProgressContext.tsx';
import { useGameSocket } from '../hooks/useGameSocket.ts';
import { requestSnowballLandscapeNow, useLandscapeLock } from '../hooks/useLandscapeLock.ts';
import { SnowballFightArena } from '../games/SnowballFightArena.tsx';
import { AfricanChristmasRunner } from '../games/AfricanChristmasRunner.tsx';
import { ChristmasPuzzleChallenge } from '../games/ChristmasPuzzleChallenge.tsx';
import { HiddenPresentHunt } from '../games/HiddenPresentHunt.tsx';
import { ChristmasMiniGames } from '../games/ChristmasMiniGames.tsx';
import { sfx } from '../games/sfx.ts';
import type { AppRoute } from '../components/TopBar.tsx';

interface GameDetailPageProps {
  slug: string;
  autoPlay?: boolean;
  initialRoomCode?: string;
  onNavigate: (next: AppRoute) => void;
  onActiveGameChange?: (active: boolean) => void;
}

export function GameDetailPage({
  slug,
  autoPlay = false,
  initialRoomCode = '',
  onNavigate,
  onActiveGameChange,
}: GameDetailPageProps) {
  const game = getGameBySlug(slug);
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

  const [playingSolo, setPlayingSolo] = useState(Boolean(autoPlay && !initialRoomCode));
  const [enteringSnowball, setEnteringSnowball] = useState(false);
  const [selectedModeId, setSelectedModeId] = useState(game?.modes[0]?.id ?? 'ffa');
  const [aboutOpen, setAboutOpen] = useState(false);
  const [showRoomPanel, setShowRoomPanel] = useState(Boolean(initialRoomCode));
  const [previewCharId, setPreviewCharId] = useState(progress.selectedCharacterId);
  const [shopNotice, setShopNotice] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    setPlayingSolo(Boolean(autoPlay && !initialRoomCode));
    setEnteringSnowball(false);
    setSelectedModeId(game?.modes[0]?.id ?? 'ffa');
    setShowRoomPanel(Boolean(initialRoomCode));
    setAboutOpen(false);
    setShopNotice(null);
  }, [slug, autoPlay, initialRoomCode, game?.modes]);

  useEffect(() => {
    setPreviewCharId(progress.selectedCharacterId);
  }, [progress.selectedCharacterId]);

  useEffect(() => {
    if (!shopNotice) return;
    const t = window.setTimeout(() => setShopNotice(null), 2600);
    return () => window.clearTimeout(t);
  }, [shopNotice]);

  const isSnowball = game?.slug === 'snowball-fight-arena';
  const isPartyCup = game?.slug === 'christmas-mini-games';
  const isRunner = game?.slug === 'african-christmas-runner';
  const showLiveSnowball = Boolean(isSnowball && socket.snowballState);
  const showLivePartyCup = Boolean(isPartyCup && socket.partyCupState);
  const isInActiveGame = Boolean(
    game && (showLiveSnowball || showLivePartyCup || playingSolo || enteringSnowball)
  );
  const landscape = useLandscapeLock(Boolean(isSnowball));

  useEffect(() => {
    if (!enteringSnowball || playingSolo) return;
    let fired = false;
    let innerTimer: number | null = null;
    const launch = () => {
      if (fired) return;
      fired = true;
      setPlayingSolo(true);
    };
    const fallbackTimer = window.setTimeout(launch, 60);
    const rafId = requestAnimationFrame(() => {
      innerTimer = window.setTimeout(() => {
        window.clearTimeout(fallbackTimer);
        launch();
      }, 0);
    });
    return () => {
      fired = true;
      window.clearTimeout(fallbackTimer);
      if (innerTimer !== null) window.clearTimeout(innerTimer);
      cancelAnimationFrame(rafId);
    };
  }, [enteringSnowball, playingSolo]);

  useEffect(() => {
    if (showLiveSnowball && enteringSnowball) {
      setEnteringSnowball(false);
    }
  }, [showLiveSnowball, enteringSnowball]);

  useEffect(() => {
    onActiveGameChange?.(isInActiveGame);
    return () => onActiveGameChange?.(false);
  }, [isInActiveGame, onActiveGameChange]);

  if (!game) {
    return (
      <div className="relative z-10 max-w-2xl mx-auto px-5 pt-[120px] text-center">
        <div className="game-shell-card rounded-[28px] p-10">
          <h1 className="font-display text-3xl font-bold text-[#FFD859] game-crest-heading mb-5">
            World Not Found
          </h1>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'games' })}
            className="game-btn-primary px-7 py-3 rounded-2xl border-2 border-[#FFD2B8] text-white text-sm font-black uppercase tracking-wider party-stroke-text"
          >
            Back to Worlds
          </button>
        </div>
      </div>
    );
  }

  const snowballModeId = (
    selectedModeId === 'team-battle' || selectedModeId === 'last-standing'
      ? selectedModeId
      : 'ffa'
  ) as 'ffa' | 'team-battle' | 'last-standing';

  if (showLiveSnowball && socket.snowballState) {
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
            setShowRoomPanel(false);
          }}
          onExit={() => socket.clearSnowballState()}
        />
      </>
    );
  }

  if (showLivePartyCup && socket.partyCupState) {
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

  if (playingSolo) {
    const exit = () => {
      sfx.back();
      setEnteringSnowball(false);
      setPlayingSolo(false);
    };
    const localName = profile?.displayName || user?.displayName || 'You';
    const modeLabel = game.modes.find((m) => m.id === selectedModeId)?.label ?? 'Practice Mode';

    return (
      <>
        {game.slug === 'snowball-fight-arena' && (
          <>
            <SnowballFightArena
              modeLabel={`${modeLabel}`}
              modeId={snowballModeId}
              localPlayerName={localName}
              selectedCharacterId={progress.selectedCharacterId}
              initialAbilityGroup={selectedAbilityGroup}
              shieldOwned={progress.snowballShieldOwned}
              shieldCount={progress.snowballShieldCount}
              onShieldConsumed={(remaining) => {
                void progress.consumeShield(remaining);
              }}
              onMatchEnd={(coins) => progress.awardCoins(coins)}
              onExit={exit}
            />
          </>
        )}
        {game.slug === 'african-christmas-runner' && (
          <AfricanChristmasRunner
            selectedToolId={progress.selectedRunnerToolId}
            onMatchEnd={(coins) => progress.awardCoins(coins)}
            onExit={exit}
          />
        )}
        {game.slug === 'christmas-puzzle-challenge' && (
          <ChristmasPuzzleChallenge
            onMatchEnd={(coins) => progress.awardCoins(coins)}
            onExit={exit}
          />
        )}
        {game.slug === 'hidden-present-hunt' && <HiddenPresentHunt onExit={exit} />}
        {game.slug === 'christmas-mini-games' && <ChristmasMiniGames onExit={exit} />}
      </>
    );
  }

  const previewChar = getSnowballCharacter(previewCharId);
  const previewOwned = progress.ownedCharacters.includes(previewChar.id);
  const previewSelected = progress.selectedCharacterId === previewChar.id;
  const equippedTool = getRunnerTool(progress.selectedRunnerToolId);

  const handleBuyOrSelectChar = (charId: string) => {
    const isOwned = progress.ownedCharacters.includes(charId);
    if (isOwned) {
      progress.selectCharacter(charId);
      socket.setCharacter(charId);
      sfx.click();
      setShopNotice({ text: `${getSnowballCharacter(charId).name} selected!`, ok: true });
      return;
    }
    const res = progress.buyCharacter(charId);
    if (res.ok) {
      socket.setCharacter(charId);
      sfx.bell();
      setShopNotice({ text: `Unlocked ${getSnowballCharacter(charId).name}!`, ok: true });
    } else {
      sfx.back();
      setShopNotice({ text: res.reason || 'Cannot purchase.', ok: false });
    }
  };

  const handleBuyShieldBundle = (bundle: SnowballShieldBundleDef) => {
    const res = progress.buyShieldBundle(bundle.id);
    if (res.ok) {
      sfx.bell();
      setShopNotice({
        text: `Added +${bundle.count} Frost Shield${bundle.count > 1 ? 's' : ''}!`,
        ok: true,
      });
    } else {
      sfx.back();
      setShopNotice({ text: res.reason || 'Cannot purchase.', ok: false });
    }
  };

  const handleRunnerToolAction = (toolId: (typeof RUNNER_TOOLS)[number]['id']) => {
    if (progress.ownedRunnerTools.includes(toolId)) {
      progress.selectRunnerTool(toolId);
      sfx.click();
      setShopNotice({ text: `${getRunnerTool(toolId).name} equipped!`, ok: true });
      return;
    }
    const res = progress.buyRunnerTool(toolId);
    if (res.ok) {
      sfx.bell();
      setShopNotice({ text: `Unlocked ${getRunnerTool(toolId).name}!`, ok: true });
    } else {
      sfx.back();
      setShopNotice({ text: res.reason || 'Cannot purchase.', ok: false });
    }
  };

  return (
    <div className="relative z-10 max-w-5xl mx-auto px-3 sm:px-6 pt-[80px] pb-8 space-y-3.5 screen-enter">
      {/* Compact Header Strip */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            sfx.back();
            onNavigate({ page: 'games' });
          }}
          className="game-back-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider text-[#FFF8E8]"
        >
          <ArrowLeft className="w-4 h-4 text-[#FFD859]" />
          Worlds
        </button>

        <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#091529]/92 border-2 border-[#FFD859]/60 shadow-[0_3px_0_#040914]">
          <Coins className="w-4 h-4 text-[#FFD859]" />
          <span className="font-mono text-sm font-black text-[#FFD859] tabular-nums">
            {progress.coins.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Compact Game Menu Hero */}
      <div
        className="relative rounded-[24px] overflow-hidden border-2"
        style={{
          borderColor: `${game.accentColor}b0`,
          boxShadow: '0 14px 36px rgba(0,0,0,0.55)',
        }}
      >
        <div className="absolute inset-0">
          <GameArtwork game={game} className="w-full h-full" />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(95deg, rgba(6,12,24,0.94) 0%, rgba(6,12,24,0.74) 55%, rgba(6,12,24,0.38) 100%)',
            }}
          />
        </div>

        <div className="relative z-10 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#FFF8E8] game-title-shadow leading-none">
              {game.title}
            </h1>
            {game.modes.length > 1 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {game.modes.map((mode) => {
                  const active = selectedModeId === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        sfx.click();
                        setSelectedModeId(mode.id);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border-2 transition-colors ${
                        active
                          ? 'bg-[#C8373B] border-[#FFD2B8] text-white'
                          : 'bg-[#091529]/85 border-white/15 text-[#DCE7F7]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                sfx.click();
                setAboutOpen(true);
              }}
              className="game-btn-slate px-4 py-3 rounded-2xl inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[#FFF8E8]"
            >
              <Info className="w-4 h-4 text-[#FFD859]" />
              About Game
            </button>

            {(isSnowball || isPartyCup) && (
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  if (isSnowball) {
                    void requestSnowballLandscapeNow();
                  }
                  setShowRoomPanel((v) => !v);
                }}
                className="game-btn-evergreen px-4 py-3 rounded-2xl inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-white"
              >
                <Users className="w-4 h-4" />
                {showRoomPanel ? 'Hide Room' : 'Room'}
              </button>
            )}

            <button
              type="button"
              disabled={enteringSnowball}
              onClick={() => {
                if (isSnowball) {
                  setEnteringSnowball(true);
                  void requestSnowballLandscapeNow();
                  sfx.portal();
                  return;
                }
                sfx.portal();
                setPlayingSolo(true);
              }}
              className="game-btn-primary px-6 py-3 rounded-2xl inline-flex items-center gap-2 text-white font-display text-xl font-bold tracking-wider disabled:opacity-80"
            >
              <Play className="w-5 h-5 fill-current" />
              START
            </button>
          </div>
        </div>
      </div>

      {isSnowball && (
        <div className="flex items-center justify-center gap-2 py-1.5 px-3 rounded-xl bg-[#091529]/85 border border-[#7dd3fc]/30 text-[10px] font-black uppercase tracking-wider text-[#bfe7ff] sm:hidden">
          <RotateCw className="w-3.5 h-3.5 text-[#7dd3fc]" />
          Snowball Fight plays in landscape on phones
        </div>
      )}

      {progress.lastSyncError && (
        <div className="px-4 py-2 rounded-xl text-xs font-bold bg-[#4e161a]/95 border-2 border-[#FF7B7F]/70 text-[#FFD5D6] flex items-center justify-between gap-2">
          <span>{progress.lastSyncError}</span>
          <button
            type="button"
            onClick={progress.clearSyncError}
            className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-[#7f1d1d] text-white shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {shopNotice && (
        <div
          className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider text-center border-2 ${
            shopNotice.ok
              ? 'bg-[#0f3d2a] border-[#5CE4A7]/70 text-[#A7F3D0]'
              : 'bg-[#4e161a] border-[#FF7B7F]/70 text-[#FFD5D6]'
          }`}
        >
          {shopNotice.text}
        </div>
      )}

      {/* Optional Room Lobby for Snowball Fight & Christmas Party Cup */}
      {(isSnowball || isPartyCup) && showRoomPanel && (
        <PrivateRoomLobby
          game={game}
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
            socket.createRoom(game.slug, mode, maxPlayers, teamSize)
          }
          onJoinRoom={(code) => socket.joinRoom(code)}
          onLeaveRoom={socket.leaveRoom}
          onSetReady={socket.setReady}
          onSetTeamSide={socket.setTeamSide}
          onStartMatch={socket.startMatch}
        />
      )}

      {/* SNOWBALL FIGHT: Character Shop, Preview & Shield Loadout */}
      {isSnowball && (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
          {/* Selected / Previewed Hero Showcase Card */}
          <div className="sm:col-span-5 game-shell-card rounded-[24px] p-3.5 sm:p-4 flex flex-col gap-3">
            <div className="flex flex-col items-center gap-2.5 text-center [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:items-start [@media(max-height:500px)]:text-left">
              <CharacterPreview
                character={previewChar}
                size="portrait"
                className="shrink-0 shadow-[0_10px_24px_rgba(0,0,0,0.45)] [@media(max-height:500px)]:max-w-[96px]"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-center [@media(max-height:500px)]:justify-start gap-1.5 flex-wrap">
                  <h2 className="font-display text-2xl [@media(max-height:500px)]:text-xl font-bold text-[#FFF8E8] leading-tight">
                    {previewChar.name}
                  </h2>
                  {previewChar.tier === 'signature' && (
                    <Sparkles className="w-4 h-4 text-[#fb923c]" />
                  )}
                </div>
                <p className="text-[11px] font-bold text-[#F2CE7E]">{previewChar.tagline}</p>
                <div className="flex items-center justify-center [@media(max-height:500px)]:justify-start gap-1.5 text-[10px] font-mono font-bold text-[#C7D2E2]">
                  <span className="px-2 py-0.5 rounded-md bg-[#091529] border border-white/10">
                    HP {previewChar.maxHp}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-[#091529] border border-white/10">
                    {previewChar.abilities.length} Abilities
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-1">
              {previewChar.abilities.map((ab, idx) => (
                <div
                  key={ab.id}
                  className="game-slot-card rounded-xl px-3 py-2 flex items-start gap-2.5"
                >
                  <span
                    className="w-5 h-5 rounded-md text-[10px] font-black flex items-center justify-center shrink-0 text-[#091529] mt-0.5"
                    style={{ background: ab.color }}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-black text-[#FFF8E8] truncate">{ab.name}</p>
                      <span className="text-[9px] font-mono font-bold text-[#A9BCD9] shrink-0">
                        {ab.configurable ? 'TBD' : `${Math.round(ab.cooldownMs / 1000)}s`}
                      </span>
                    </div>
                    <p className="text-[10px] text-[#A9BCD9] leading-snug">{ab.description}</p>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleBuyOrSelectChar(previewChar.id)}
              disabled={previewSelected}
              className={`w-full py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 border-2 ${
                previewSelected
                  ? 'bg-[#0f3d2a] border-[#5CE4A7]/70 text-[#A7F3D0] cursor-default'
                  : previewOwned
                    ? 'game-btn-blue border-[#93c5fd] text-white'
                    : 'game-btn-gold border-[#FFF4C4]'
              }`}
            >
              {previewSelected ? (
                <>
                  <Check className="w-4 h-4" />
                  Selected
                </>
              ) : previewOwned ? (
                'Equip Character'
              ) : (
                <>
                  <Coins className="w-4 h-4" />
                  Unlock · {previewChar.price.toLocaleString()}
                </>
              )}
            </button>

            {/* Starting Ability Group Selector */}
            <div className="game-slot-card rounded-xl px-3 py-2.5 border border-[#facc15]/30">
              <AbilityGroupSelector
                value={selectedAbilityGroup}
                onChange={handleSelectAbilityGroup}
                character={getSnowballCharacter(progress.selectedCharacterId)}
                compact
              />
            </div>

            {/* Consumable Frost Shield Bundles */}
            <div className="game-slot-card rounded-xl px-3 py-2.5 space-y-2 border border-[#38bdf8]/40">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#0c4a6e] border border-[#38bdf8] flex items-center justify-center shrink-0">
                    <Shield className="w-4 h-4 text-[#7dd3fc]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-[#FFF8E8] truncate">Frost Shields</p>
                    <p className="text-[10px] text-[#A9BCD9] truncate">
                      Consumable · 1 used per activation
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-black shrink-0 border ${
                    progress.snowballShieldCount > 0
                      ? 'bg-[#0f3d2a] border-[#5CE4A7]/60 text-[#A7F3D0]'
                      : 'bg-[#1e293b] border-white/15 text-[#94a3b8]'
                  }`}
                >
                  x{progress.snowballShieldCount}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {SNOWBALL_SHIELD_BUNDLES.map((bundle) => {
                  const canAfford = progress.coins >= bundle.price;
                  return (
                    <button
                      key={bundle.id}
                      type="button"
                      onClick={() => handleBuyShieldBundle(bundle)}
                      disabled={!canAfford}
                      className={`px-2 py-1.5 rounded-xl text-[10px] font-black uppercase border flex flex-col items-center gap-0.5 transition-opacity ${
                        canAfford
                          ? 'game-btn-gold border-[#FFF4C4]'
                          : 'bg-[#0f172a] border-white/15 text-[#64748b] opacity-70 cursor-not-allowed'
                      }`}
                    >
                      <span>+{bundle.count}</span>
                      <span className="inline-flex items-center gap-0.5 font-mono text-[9px]">
                        <Coins className="w-2.5 h-2.5" />
                        {bundle.price}
                      </span>
                      {bundle.badge && (
                        <span className="text-[7.5px] font-black tracking-tight text-[#065f46]">
                          {bundle.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 12-Character Roster Shop Grid */}
          <div className="sm:col-span-7 game-shell-card rounded-[24px] p-3.5 sm:p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.16em] text-[#FFD859]">
                <ShoppingBag className="w-4 h-4" />
                Characters ({progress.ownedCharacters.length}/{SNOWBALL_CHARACTERS.length})
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#A9BCD9]">
                Tap to preview
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {SNOWBALL_CHARACTERS.map((char) => {
                const owned = progress.ownedCharacters.includes(char.id);
                const selected = progress.selectedCharacterId === char.id;
                const previewing = previewCharId === char.id;
                return (
                  <button
                    key={char.id}
                    type="button"
                    onClick={() => {
                      sfx.click();
                      setPreviewCharId(char.id);
                    }}
                    className={`rounded-2xl p-2 flex flex-col items-center gap-1.5 border-2 transition-all text-center ${
                      previewing
                        ? 'bg-[#1a335c] border-[#FFD859] shadow-[0_0_12px_rgba(255,216,89,0.28)]'
                        : selected
                          ? 'bg-[#10303f] border-[#5CE4A7]/80'
                          : 'bg-[#091529]/80 border-white/12 hover:border-[#F2CE7E]/60'
                    }`}
                  >
                    <div className="relative">
                      <CharacterPreview character={char} size="sm" />
                      {!owned && (
                        <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#0b1629] border border-[#FFD859]/70 flex items-center justify-center">
                          <Lock className="w-2.5 h-2.5 text-[#FFD859]" />
                        </span>
                      )}
                      {selected && (
                        <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#16a34a] border border-white flex items-center justify-center">
                          <Check className="w-3 h-3 text-white" />
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-black text-[#FFF8E8] leading-tight truncate w-full">
                      {char.name}
                    </p>
                    <span
                      className={`text-[9px] font-mono font-black uppercase px-1.5 py-0.5 rounded-md ${
                        selected
                          ? 'bg-[#0f3d2a] text-[#5CE4A7]'
                          : owned
                            ? 'bg-[#132b4f] text-[#93c5fd]'
                            : 'bg-[#3d2608] text-[#FFD859]'
                      }`}
                    >
                      {selected ? 'Active' : owned ? 'Free/Owned' : `${char.price}c`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* AFRICAN RUNNER: Tool Shop & Equipped Preview */}
      {isRunner && (
        <div className="game-shell-card rounded-[24px] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.16em] text-[#FFD859]">
              <Wrench className="w-4 h-4" />
              Runner Tools
            </div>
            <span className="text-[11px] font-bold text-[#5CE4A7]">
              Equipped: {equippedTool.name}
              {equippedTool.coinBonusPct > 0 ? ` (+${equippedTool.coinBonusPct}% Coins)` : ''}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {RUNNER_TOOLS.map((tool) => {
              const owned = progress.ownedRunnerTools.includes(tool.id);
              const selected = progress.selectedRunnerToolId === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => handleRunnerToolAction(tool.id)}
                  className={`rounded-2xl p-3 flex flex-col items-center gap-2 border-2 text-center transition-all ${
                    selected
                      ? 'bg-[#0f3d2a] border-[#5CE4A7]'
                      : owned
                        ? 'bg-[#102645] border-[#60a5fa]/60 hover:border-[#FFD859]'
                        : 'bg-[#091529]/85 border-white/15 hover:border-[#FFD859]'
                  }`}
                >
                  <div
                    className="w-11 h-11 rounded-xl border-2 flex items-center justify-center shadow-inner"
                    style={{
                      background: `linear-gradient(145deg, ${tool.primaryColor}, #0b1830)`,
                      borderColor: tool.accentColor,
                    }}
                  >
                    <Wrench className="w-5 h-5 text-white drop-shadow" />
                  </div>
                  <div className="min-w-0 w-full">
                    <p className="text-xs font-black text-[#FFF8E8] truncate">{tool.name}</p>
                    <p className="text-[9px] text-[#A9BCD9] truncate">
                      {tool.coinBonusPct > 0 ? `+${tool.coinBonusPct}% coins` : tool.tagline}
                    </p>
                  </div>
                  <span
                    className={`w-full py-1 rounded-lg text-[10px] font-black uppercase ${
                      selected
                        ? 'bg-[#16a34a] text-white'
                        : owned
                          ? 'bg-[#1e3a8a] text-[#dbeafe]'
                          : 'bg-[#c97e08] text-[#2c1500]'
                    }`}
                  >
                    {selected ? 'Equipped' : owned ? 'Equip' : `${tool.price}c`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <AboutGameModal game={game} open={aboutOpen} onClose={() => setAboutOpen(false)} />
      {isSnowball && enteringSnowball && !playingSolo && (
        <SnowballLoadingScreen
          progress={4}
          stageLabel="Preparing the battlefield..."
          ready={false}
          modeLabel={game.modes.find((m) => m.id === selectedModeId)?.label ?? 'Practice Mode'}
        />
      )}
      <RotateToLandscapePrompt
        visible={landscape.isPortraitMobile}
        onBack={() => onNavigate({ page: 'games' })}
        backLabel="Back to Worlds"
        lockStatus={landscape.lockStatus}
        lockMessage={landscape.lockMessage}
        isLocking={landscape.isLocking}
      />
    </div>
  );
}
