import { useEffect, useState } from 'react';
import { Copy, Check, Users, LogOut, Play, Shield, Crown, CheckCircle2, Clock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { PlayerAvatarBadge } from './PlayerAvatarBadge.tsx';
import { CharacterPreview } from './CharacterPreview.tsx';
import { getSnowballCharacter } from '../../shared/snowballCharacters.ts';
import { sfx } from '../games/sfx.ts';
import type { GameDefinition, RoomSnapshot } from '../../shared/types.ts';

interface PrivateRoomLobbyProps {
  game: GameDefinition;
  selectedModeId: string;
  initialRoomCode?: string;
  connected: boolean;
  authenticated: boolean;
  onlineCount: number;
  room: RoomSnapshot | null;
  lastError: string | null;
  onClearError: () => void;
  onCreateRoom: (mode: string, maxPlayers: number, teamSize: number) => void;
  onJoinRoom: (roomCode: string) => void;
  onLeaveRoom: () => void;
  onSetReady: (isReady: boolean) => void;
  onSetTeamSide: (teamSide: 'none' | 'a' | 'b') => void;
  onStartMatch: () => void;
}

export function PrivateRoomLobby({
  game,
  selectedModeId,
  initialRoomCode = '',
  connected,
  authenticated,
  onlineCount,
  room,
  lastError,
  onClearError,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSetReady,
  onSetTeamSide,
  onStartMatch,
}: PrivateRoomLobbyProps) {
  const { user, openAuthModal } = useAuth();
  const [joinCode, setJoinCode] = useState(initialRoomCode.toUpperCase());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialRoomCode) {
      setJoinCode(initialRoomCode.toUpperCase());
    }
  }, [initialRoomCode]);

  const activeMode = game.modes.find((m) => m.id === selectedModeId) ?? game.modes[0];
  const minCap = Math.max(2, activeMode.minPlayers);
  const maxCap = Math.max(minCap, activeMode.maxPlayers);
  const [selectedMaxPlayers, setSelectedMaxPlayers] = useState<number>(Math.min(4, maxCap));

  useEffect(() => {
    setSelectedMaxPlayers((prev) => Math.max(minCap, Math.min(maxCap, prev)));
  }, [minCap, maxCap]);

  const isHost = Boolean(user && room && room.hostId === user.uid);
  const myRoomPlayer = user && room ? room.players.find((p) => p.uid === user.uid) : null;
  const roomMode = room ? game.modes.find((m) => m.id === room.mode) : activeMode;
  const isTeamMode = roomMode?.isTeamMode ?? false;
  const requiredToStart = Math.max(2, roomMode?.minPlayers ?? 2);
  const connectedCount = room ? room.players.filter((p) => p.connected).length : 0;
  const canHostStart = Boolean(room && connectedCount >= requiredToStart);

  const inviteUrl = room
    ? `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`
    : '';

  const copyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      sfx.coin();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (!user) {
    return (
      <div className="game-shell-card rounded-[28px] p-8 sm:p-11 text-center max-w-lg mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-b from-[#34d08c] to-[#13744a] border-2 border-[#B4F8DC] shadow-[0_5px_0_#0C3B26] flex items-center justify-center mx-auto mb-5">
          <Users className="w-8 h-8 text-white drop-shadow" />
        </div>
        <h3 className="font-display text-3xl font-bold text-[#FFF8E8] game-crest-heading mb-6">
          Multiplayer Lodge
        </h3>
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
    );
  }

  return (
    <div className="game-shell-card rounded-[28px] p-5 sm:p-8 space-y-6">
      {/* Compact Lobby Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b-2 border-white/[0.08]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[rgba(19,116,74,0.35)] border border-[#5CE4A7]/50 text-xs font-black uppercase tracking-wider text-[#8CF5C4]">
            <Shield className="w-3.5 h-3.5" />
            {authenticated
              ? 'Server Ready'
              : connected
                ? 'Syncing…'
                : 'Connecting…'}
          </span>
          {onlineCount > 0 && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[rgba(255,216,89,0.12)] border border-[#F2CE7E]/40 text-xs font-mono font-bold text-[#FFD859] tabular-nums">
              <Users className="w-3.5 h-3.5" />
              {onlineCount} Online
            </span>
          )}
        </div>

        {room && (
          <button
            type="button"
            onClick={() => {
              sfx.back();
              onLeaveRoom();
            }}
            className="game-btn-slate inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider text-[#FFE2E3] hover:border-[#FF7B7F] whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Leave
          </button>
        )}
      </div>

      {lastError && (
        <div className="p-3.5 rounded-2xl bg-[#4E161A]/90 border-2 border-[#FF7B7F]/60 flex items-center justify-between gap-3 text-xs font-bold text-[#FFD5D6]">
          <span>{lastError}</span>
          <button
            type="button"
            onClick={onClearError}
            className="text-white underline font-black uppercase tracking-wider whitespace-nowrap"
          >
            Close
          </button>
        </div>
      )}

      {!room ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Host Panel */}
          <div className="game-slot-card rounded-[24px] p-6 flex flex-col justify-between gap-5 border-[#5CE4A7]/40">
            <div className="space-y-3">
              <span className="inline-block text-[11px] font-black uppercase tracking-[0.18em] text-[#5CE4A7]">
                Host Match
              </span>
              <h3 className="font-display text-3xl font-bold text-[#FFF8E8] game-crest-heading">
                {activeMode.label}
              </h3>

              {/* Max Room Capacity Selector */}
              <div className="space-y-1.5 pt-1">
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#A9BCD9]">
                  Max Players
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: maxCap - minCap + 1 }, (_, idx) => minCap + idx).map((cap) => {
                    const active = selectedMaxPlayers === cap;
                    return (
                      <button
                        key={cap}
                        type="button"
                        onClick={() => {
                          sfx.click();
                          setSelectedMaxPlayers(cap);
                        }}
                        className={`w-10 h-9 rounded-xl text-xs font-mono font-black border-2 transition-colors ${
                          active
                            ? 'bg-[#1C7C54] border-[#9BF5CB] text-white'
                            : 'bg-[#091529] border-white/15 text-[#DCE7F7] hover:border-[#FFD859]/60'
                        }`}
                      >
                        {cap}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={!authenticated}
              onClick={() => {
                sfx.portal();
                onCreateRoom(
                  activeMode.id,
                  selectedMaxPlayers,
                  activeMode.isTeamMode ? Math.ceil(selectedMaxPlayers / 2) : 1
                );
              }}
              className="game-btn-evergreen w-full inline-flex items-center justify-center gap-2.5 px-5 py-4 rounded-2xl border-2 border-[#9BF5CB] text-sm font-black uppercase tracking-[0.08em] text-white party-stroke-text disabled:opacity-50"
            >
              <Users className="w-5 h-5" />
              CREATE ROOM ({selectedMaxPlayers}P)
            </button>
          </div>

          {/* Join Panel */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (joinCode.trim().length === 6) {
                sfx.portal();
                onJoinRoom(joinCode.trim().toUpperCase());
              }
            }}
            className="game-slot-card rounded-[24px] p-6 flex flex-col justify-between gap-5 border-[#F2CE7E]/45"
          >
            <div className="space-y-3">
              <label
                htmlFor="room-code-input"
                className="block text-[11px] font-black uppercase tracking-[0.18em] text-[#FFD859]"
              >
                Room Code
              </label>
              <input
                id="room-code-input"
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) =>
                  setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                placeholder="ABC123"
                className="game-input w-full px-4 py-4 rounded-2xl text-center text-3xl font-mono font-black tracking-[0.28em] text-[#FFD859] uppercase"
              />
            </div>

            <button
              type="submit"
              disabled={!authenticated || joinCode.trim().length !== 6}
              className="game-btn-blue w-full py-4 rounded-2xl text-sm font-black uppercase tracking-[0.08em] text-white party-stroke-text disabled:opacity-50"
            >
              JOIN ROOM
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Room Code Banner */}
          <div className="rounded-[24px] bg-gradient-to-b from-[#172B52] to-[#0D1A36] border-2 border-[#FFD859]/65 shadow-[0_6px_0_rgba(4,9,20,0.88)] p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.2em] text-[#FFD859]">
                {game.modes.find((m) => m.id === room.mode)?.label ?? room.mode}
              </p>
              <p className="font-mono text-4xl sm:text-5xl font-black tracking-[0.22em] text-[#FFF8E8] tabular-nums mt-1 game-crest-heading">
                {room.roomCode}
              </p>
            </div>
            <button
              type="button"
              onClick={copyInvite}
              className="game-btn-gold inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl border-2 border-[#FFF4C4] text-xs font-black uppercase tracking-wider whitespace-nowrap"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Copy Invite'}
            </button>
          </div>

          {/* Squad Avatar Pedestals */}
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[#DCE7F7] mb-3 tabular-nums">
              Squad {room.players.length}/{room.maxPlayers}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
              {room.players.map((p) => {
                const playerIsHost = p.uid === room.hostId;
                const accentBg =
                  p.teamSide === 'a'
                    ? 'linear-gradient(180deg, rgba(186,44,50,0.45) 0%, rgba(78,18,22,0.8) 100%)'
                    : p.teamSide === 'b'
                      ? 'linear-gradient(180deg, rgba(30,138,92,0.45) 0%, rgba(12,56,38,0.8) 100%)'
                      : 'linear-gradient(180deg, rgba(22,40,76,0.92) 0%, rgba(11,22,44,0.95) 100%)';
                return (
                  <div
                    key={p.uid}
                    className="relative rounded-2xl p-4 flex flex-col items-center text-center gap-2.5 border-2 shadow-[0_5px_0_rgba(4,9,20,0.85)]"
                    style={{
                      background: accentBg,
                      borderColor: p.isReady
                        ? 'rgba(92,228,167,0.82)'
                        : 'rgba(255,255,255,0.18)',
                    }}
                  >
                    {playerIsHost && (
                      <span
                        title="Room Host"
                        className="absolute top-2.5 right-2.5 text-[#FFD859]"
                      >
                        <Crown className="w-4 h-4 fill-[#FFD859]/30" />
                      </span>
                    )}
                    {p.characterId ? (
                      <CharacterPreview
                        character={getSnowballCharacter(p.characterId)}
                        size="md"
                        className="border-[#FFD859]/70 shadow"
                      />
                    ) : (
                      <PlayerAvatarBadge
                        name={p.displayName}
                        avatarKey={p.avatarKey}
                        size="lg"
                        teamAccent={p.teamSide}
                      />
                    )}
                    <div className="min-w-0 w-full">
                      <p className="text-sm font-black text-[#FFF8E8] truncate">{p.displayName}</p>
                      <p className="text-[11px] font-bold text-[#B8C7DD]">
                        {isTeamMode && p.teamSide !== 'none'
                          ? p.teamSide === 'a'
                            ? 'Crimson'
                            : 'Evergreen'
                          : playerIsHost
                            ? 'Host'
                            : 'Player'}
                      </p>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                        !p.connected
                          ? 'bg-[#D9A441]/25 text-[#FFD859]'
                          : p.isReady
                            ? 'bg-[#1C7C54]/45 text-[#8CF5C4]'
                            : 'bg-white/10 text-[#A9BCD9]'
                      }`}
                    >
                      {p.isReady ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      {!p.connected ? 'Syncing' : p.isReady ? 'Ready' : 'Waiting'}
                    </div>
                  </div>
                );
              })}

              {/* Empty invite slots */}
              {Array.from({ length: Math.max(0, Math.min(4, room.maxPlayers - room.players.length)) }).map(
                (_, i) => (
                  <button
                    key={`empty-${i}`}
                    type="button"
                    onClick={copyInvite}
                    className="rounded-2xl p-4 bg-[#071022]/60 border-2 border-dashed border-white/20 hover:border-[#FFD859]/70 flex flex-col items-center justify-center gap-2 text-[#8FA6C7] hover:text-[#FFD859] transition-colors min-h-[158px]"
                  >
                    <Users className="w-6 h-6 opacity-75" />
                    <span className="text-[11px] font-black uppercase tracking-wider">
                      Invite
                    </span>
                  </button>
                )
              )}
            </div>
          </div>

          {/* Waiting Room Bottom Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t-2 border-white/[0.08]">
            <div className="flex flex-wrap items-center gap-2.5">
              {myRoomPlayer && (
                <button
                  type="button"
                  onClick={() => {
                    sfx.click();
                    onSetReady(!myRoomPlayer.isReady);
                  }}
                  className={
                    myRoomPlayer.isReady
                      ? 'game-btn-evergreen px-5 py-3 rounded-xl border-2 border-[#9BF5CB] text-xs font-black uppercase tracking-wider text-white party-stroke-text'
                      : 'game-btn-slate px-5 py-3 rounded-xl text-xs font-black uppercase tracking-wider text-[#FFF8E8]'
                  }
                >
                  {myRoomPlayer.isReady ? 'Ready ✓' : 'Mark Ready'}
                </button>
              )}

              {isTeamMode && myRoomPlayer && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      sfx.click();
                      onSetTeamSide('a');
                    }}
                    className={`px-4 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                      myRoomPlayer.teamSide === 'a'
                        ? 'game-btn-primary border-2 border-[#FFD2B8] text-white party-stroke-text'
                        : 'game-tab-idle text-[#F7B8BA]'
                    }`}
                  >
                    Crimson
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sfx.click();
                      onSetTeamSide('b');
                    }}
                    className={`px-4 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                      myRoomPlayer.teamSide === 'b'
                        ? 'game-btn-evergreen border-2 border-[#9BF5CB] text-white party-stroke-text'
                        : 'game-tab-idle text-[#9CEBC7]'
                    }`}
                  >
                    Evergreen
                  </button>
                </>
              )}
            </div>

            {isHost ? (
              <div className="flex flex-col items-end gap-1">
                <button
                  type="button"
                  disabled={!canHostStart}
                  onClick={() => {
                    sfx.portal();
                    onStartMatch();
                  }}
                  className="game-btn-primary inline-flex items-center gap-2.5 px-8 py-3.5 rounded-2xl border-2 border-[#FFF3C7] font-display text-xl font-bold tracking-wider text-white party-stroke-text disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Play className="w-5 h-5 fill-current" />
                  START ({connectedCount}/{room.maxPlayers})
                </button>
                {!canHostStart && (
                  <span className="text-[10px] font-bold text-[#FFD859]">
                    Need at least {requiredToStart} connected players to start
                  </span>
                )}
              </div>
            ) : (
              <span className="px-4 py-2 rounded-xl bg-[#0A1730] border border-white/15 text-xs font-black uppercase tracking-wider text-[#FFD859]">
                Waiting for Host…
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
