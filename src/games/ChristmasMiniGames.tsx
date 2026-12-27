import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Bell, Trophy, Star, Crown, Users, WifiOff, Clock, Sparkles } from 'lucide-react';
import { setSfxMuted, sfx } from './sfx.ts';
import { useGameInput } from '../hooks/useGameInput.ts';
import { MobileGameShell } from '../components/mobile/MobileGameShell.tsx';
import { CharacterPreview } from '../components/CharacterPreview.tsx';
import { getSnowballCharacter } from '../../shared/snowballCharacters.ts';
import {
  RIBBON_SEQUENCE,
  scoreDashRound,
  scoreReactionRound,
  scoreSequenceRound,
  type PartyCupMatchSnapshot,
  type PartyCupPlayerState,
  type RibbonColor,
} from '../../shared/partyCup.ts';

interface MiniGamesProps {
  onExit: () => void;
  /** When provided, runs in real server-authoritative multiplayer mode (no bots!). */
  onlineState?: PartyCupMatchSnapshot | null;
  onlineUid?: string | null;
  clockOffsetMs?: number;
  onReactTap?: () => void;
  onReactRetry?: () => void;
  onDashStep?: (side: 'L' | 'R') => void;
  onSequenceTap?: (color: RibbonColor) => void;
  onBackToRoom?: () => void;
}

type SoloRoundStage = 'intro' | 'reaction' | 'dash' | 'sequence' | 'summary';

const CONFETTI_PIECES = [
  { left: '8%', color: '#FFD859', delay: '0ms', size: 'w-2.5 h-2.5' },
  { left: '18%', color: '#FF5A5F', delay: '120ms', size: 'w-2 h-3' },
  { left: '28%', color: '#38BDF8', delay: '60ms', size: 'w-2.5 h-2.5' },
  { left: '38%', color: '#4ADE80', delay: '200ms', size: 'w-2 h-3' },
  { left: '50%', color: '#FFD859', delay: '90ms', size: 'w-3 h-3' },
  { left: '62%', color: '#C084FC', delay: '170ms', size: 'w-2 h-3' },
  { left: '72%', color: '#FF5A5F', delay: '40ms', size: 'w-2.5 h-2.5' },
  { left: '82%', color: '#4ADE80', delay: '220ms', size: 'w-2 h-3' },
  { left: '92%', color: '#38BDF8', delay: '140ms', size: 'w-2.5 h-2.5' },
];

const RANK_LABELS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

function formatRank(rank: number): string {
  return RANK_LABELS[rank - 1] ?? `${rank}th`;
}

function getLiveCompetitorRank(players: PartyCupPlayerState[], uid: string): number {
  const sorted = [...players].sort((a, b) => {
    if (a.connected !== b.connected) return a.connected ? -1 : 1;
    return b.totalScore - a.totalScore;
  });
  return Math.max(1, sorted.findIndex((p) => p.uid === uid) + 1);
}

/** Small celebratory confetti strip shown on round winner & podium screens */
function ConfettiBurst() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-32 overflow-hidden z-0">
      {CONFETTI_PIECES.map((c, idx) => (
        <span
          key={idx}
          className={`absolute top-2 rounded-sm animate-bounce opacity-90 ${c.size}`}
          style={{
            left: c.left,
            backgroundColor: c.color,
            animationDelay: c.delay,
            animationDuration: `${850 + (idx % 3) * 180}ms`,
          }}
        />
      ))}
    </div>
  );
}

export function ChristmasMiniGames({
  onExit,
  onlineState = null,
  onlineUid = null,
  clockOffsetMs = 0,
  onReactTap,
  onReactRetry,
  onDashStep,
  onSequenceTap,
  onBackToRoom,
}: MiniGamesProps) {
  const isOnline = Boolean(onlineState && onlineUid);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);

  // Synced ticker for live countdowns & round timers in multiplayer mode
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!isOnline) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 120);
    return () => window.clearInterval(t);
  }, [isOnline]);

  // ── SOLO MODE STATE (100% preserved local experience, zero internet needed) ──
  const [stage, setStage] = useState<SoloRoundStage>('intro');
  const [totalScore, setTotalScore] = useState(0);
  const [roundNotes, setRoundNotes] = useState<string[]>([]);

  const [reactState, setReactState] = useState<'wait' | 'go' | 'early' | 'done'>('wait');
  const reactStartRef = useRef(0);
  const [reactMs, setReactMs] = useState<number | null>(null);

  const [playerProgress, setPlayerProgress] = useState(0);
  const [botProgress, setBotProgress] = useState([0, 0, 0]);
  const [lastTap, setLastTap] = useState<'L' | 'R' | null>(null);

  const [seqTarget, setSeqTarget] = useState<string[]>([]);
  const [seqIdx, setSeqIdx] = useState(0);
  const [seqStart, setSeqStart] = useState(0);

  // Audio cues for server-driven multiplayer phase transitions
  const prevBellRef = useRef<'wait' | 'go' | null>(null);
  const prevPhaseRef = useRef<PartyCupMatchSnapshot['phase'] | null>(null);
  const prevRoundWinRef = useRef<number | null>(null);

  useEffect(() => {
    setSfxMuted(muted);
  }, [muted]);

  useEffect(() => {
    if (!onlineState) return;
    if (onlineState.phase === 'reaction' && onlineState.bellState === 'go' && prevBellRef.current !== 'go') {
      sfx.bell();
    }
    prevBellRef.current = onlineState.bellState;

    if (onlineState.phase === 'round_winner' && onlineState.lastRoundSummary) {
      if (prevRoundWinRef.current !== onlineState.lastRoundSummary.roundNumber) {
        prevRoundWinRef.current = onlineState.lastRoundSummary.roundNumber;
        sfx.win();
      }
    }
    if (onlineState.phase === 'summary' && prevPhaseRef.current !== 'summary') {
      sfx.win();
    }
    if (onlineState.phase === 'countdown' && prevPhaseRef.current !== 'countdown') {
      prevRoundWinRef.current = null;
      sfx.portal();
    }
    prevPhaseRef.current = onlineState.phase;
  }, [onlineState]);

  const togglePause = useCallback(() => {
    if (isOnline || stage === 'intro' || stage === 'summary') return;
    setPaused((p) => !p);
  }, [isOnline, stage]);

  const handleSoloDashStep = useCallback(
    (side: 'L' | 'R') => {
      if (paused || stage !== 'dash' || side === lastTap) return;
      setLastTap(side);
      sfx.flip();
      setPlayerProgress((p) => Math.min(100, p + 8.5));
    },
    [paused, stage, lastTap]
  );

  const handleOnlineDash = useCallback(
    (side: 'L' | 'R') => {
      if (!onlineState || onlineState.phase !== 'dash' || !onDashStep) return;
      const me = onlineState.players.find((p) => p.uid === onlineUid);
      if (!me || me.r2FinishMs !== null || me.r2LastTap === side) return;
      sfx.flip();
      onDashStep(side);
    },
    [onlineState, onlineUid, onDashStep]
  );

  useGameInput({
    enabled: isOnline
      ? onlineState?.phase === 'dash'
      : stage !== 'intro' && stage !== 'summary',
    onPauseToggle: togglePause,
    onActionKey: (action) => {
      if (isOnline) {
        if (onlineState?.phase === 'dash') {
          if (action === 'left') handleOnlineDash('L');
          else if (action === 'right') handleOnlineDash('R');
        }
      } else if (stage === 'dash') {
        if (action === 'left') handleSoloDashStep('L');
        else if (action === 'right') handleSoloDashStep('R');
      }
    },
  });

  // Solo Round 1 bell timer
  useEffect(() => {
    if (isOnline || paused || stage !== 'reaction' || reactState !== 'wait') return;
    const delay = 1500 + Math.random() * 2400;
    const timer = setTimeout(() => {
      reactStartRef.current = performance.now();
      setReactState('go');
      sfx.bell();
    }, delay);
    return () => clearTimeout(timer);
  }, [isOnline, stage, reactState, paused]);

  // Solo Round 2 AI bots timer (ONLY in solo mode!)
  useEffect(() => {
    if (isOnline || paused || stage !== 'dash') return;
    const timer = setInterval(() => {
      setBotProgress((prev) =>
        prev.map((p, i) => Math.min(100, p + 2.4 + Math.random() * (2.6 + i * 0.4)))
      );
    }, 140);
    return () => clearInterval(timer);
  }, [isOnline, stage, paused]);

  // Solo Round 2 finish transition
  useEffect(() => {
    if (isOnline) return;
    if (stage === 'dash' && playerProgress >= 100) {
      sfx.win();
      const beatCount = botProgress.filter((b) => b < 100).length;
      const pts = scoreDashRound(beatCount);
      setTotalScore((s) => s + pts);
      setRoundNotes((n) => [...n, `Reindeer Dash: beat ${beatCount}/3 (+${pts})`]);
      setSeqTarget([...RIBBON_SEQUENCE]);
      setSeqIdx(0);
      setSeqStart(performance.now());
      setStage('sequence');
    }
  }, [isOnline, stage, playerProgress, botProgress]);

  const handleSoloReactTap = () => {
    if (paused) return;
    if (reactState === 'wait') {
      sfx.error();
      setReactState('early');
      return;
    }
    if (reactState === 'go') {
      const ms = Math.round(performance.now() - reactStartRef.current);
      setReactMs(ms);
      setReactState('done');
      const pts = scoreReactionRound(ms);
      sfx.coin();
      setTotalScore((s) => s + pts);
      setRoundNotes((n) => [...n, `Bell Reaction: ${ms}ms (+${pts})`]);
    }
  };

  const handleSoloSeqTap = (color: string) => {
    if (paused) return;
    if (color === seqTarget[seqIdx]) {
      sfx.coin();
      if (seqIdx + 1 >= seqTarget.length) {
        const secs = ((performance.now() - seqStart) / 1000).toFixed(1);
        const pts = scoreSequenceRound(Number(secs));
        setTotalScore((s) => s + pts);
        setRoundNotes((n) => [...n, `Ribbon Sprint: ${secs}s (+${pts})`]);
        sfx.win();
        setStage('summary');
      } else {
        setSeqIdx((i) => i + 1);
      }
    } else {
      sfx.error();
      setSeqIdx(0);
    }
  };

  const restartSolo = () => {
    setPaused(false);
    setTotalScore(0);
    setRoundNotes([]);
    setReactState('wait');
    setReactMs(null);
    setPlayerProgress(0);
    setBotProgress([0, 0, 0]);
    setLastTap(null);
    setStage('reaction');
  };

  // Online computed values
  const myOnlinePlayer = useMemo(
    () => (onlineState && onlineUid ? onlineState.players.find((p) => p.uid === onlineUid) ?? null : null),
    [onlineState, onlineUid]
  );

  const serverNow = nowMs + clockOffsetMs;
  const remainingSec = onlineState?.phaseEndsAt
    ? Math.max(0, Math.ceil((onlineState.phaseEndsAt - serverNow) / 1000))
    : null;

  const activeRoundPlayers = useMemo(() => {
    if (!onlineState) return [];
    return [...onlineState.players].filter((p) => p.connected);
  }, [onlineState]);

  const disconnectedPlayers = useMemo(() => {
    if (!onlineState) return [];
    return onlineState.players.filter((p) => !p.connected);
  }, [onlineState]);

  // ── MULTIPLAYER RENDER ─────────────────────────────────────────────────────
  if (isOnline && onlineState) {
    const roundBadgeLabel =
      onlineState.phase === 'countdown'
        ? 'Starting'
        : onlineState.phase === 'reaction'
          ? '1 / 3'
          : onlineState.phase === 'dash'
            ? '2 / 3'
            : onlineState.phase === 'sequence'
              ? '3 / 3'
              : onlineState.phase === 'round_winner'
                ? `R${onlineState.lastRoundSummary?.roundNumber ?? 1} Done`
                : 'Final';

    return (
      <MobileGameShell
        title="Christmas Party Cup"
        subtitle={`Live Room ${onlineState.roomCode}`}
        exitLabel="Leave"
        floatingHud
        muted={muted}
        onToggleMute={() => setMuted((m) => !m)}
        onExit={onBackToRoom ?? onExit}
        topLeftHud={
          <div className="relative flex items-center gap-2 pl-9 pr-4 py-1 rounded-2xl party-hud-pill min-w-[92px]">
            <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-gradient-to-b from-[#4FC2FF] to-[#1272D9] border-[2.5px] border-[#092042] flex items-center justify-center shadow">
              <Star className="w-6 h-6 text-[#FFE46B] fill-[#FFE46B]" />
            </div>
            <span className="text-lg font-black text-[#FFE46B] party-stroke-text tabular-nums leading-none">
              {myOnlinePlayer?.totalScore ?? 0}
            </span>
          </div>
        }
        topRightHud={
          <div className="flex items-center gap-1.5">
            <div className="px-2.5 py-1.5 rounded-2xl party-hud-pill text-[11px] font-black text-[#8CF5C4] inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />
              {activeRoundPlayers.length}
            </div>
            <div className="px-3 py-1.5 rounded-2xl party-hud-pill text-xs font-black text-white party-stroke-text uppercase">
              {roundBadgeLabel}
            </div>
          </div>
        }
      >
        <div className="relative w-full h-full flex items-center justify-center p-3 sm:p-4 bg-gradient-to-b from-[#1EA5FF] via-[#5CD1FF] to-[#AEEAFF] overflow-y-auto">
          <div className="relative z-10 max-w-xl w-full p-4 sm:p-6 rounded-[30px] party-card space-y-4 overflow-hidden">
            {/* Compact Live Competitor Bar shown across active rounds */}
            {onlineState.phase !== 'summary' && onlineState.phase !== 'round_winner' && (
              <div className="bg-[#DCEEFF] border-2 border-[#163A6B]/20 rounded-2xl p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-[#1C66BD] px-1">
                  <span>Live Standings ({activeRoundPlayers.length} active)</span>
                  {remainingSec !== null && (
                    <span className="inline-flex items-center gap-1 font-mono text-[#0F2A52]">
                      <Clock className="w-3 h-3" />
                      {remainingSec}s
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[...activeRoundPlayers]
                    .sort((a, b) => b.totalScore - a.totalScore)
                    .map((p) => {
                      const isMe = p.uid === onlineUid;
                      const rank = getLiveCompetitorRank(onlineState.players, p.uid);
                      const statusText =
                        onlineState.phase === 'reaction'
                          ? p.r1Status === 'done'
                            ? `${p.r1ReactionMs}ms`
                            : p.r1Status === 'early'
                              ? 'Early!'
                              : p.r1Status === 'timeout'
                                ? 'Timeout'
                                : 'Ready…'
                          : onlineState.phase === 'dash'
                            ? p.r2FinishMs !== null
                              ? `${formatRank(p.r2Rank ?? 1)} ${(p.r2FinishMs / 1000).toFixed(1)}s`
                              : `${Math.round(p.r2Progress)}%`
                            : onlineState.phase === 'sequence'
                              ? p.r3FinishMs !== null
                                ? `${formatRank(p.r3Rank ?? 1)} ${(p.r3FinishMs / 1000).toFixed(1)}s`
                                : `${p.r3Step}/${onlineState.sequenceTarget.length}`
                              : formatRank(rank);
                      return (
                        <div
                          key={p.uid}
                          className={`rounded-xl p-1.5 border-2 flex items-center gap-1.5 ${
                            isMe
                              ? 'bg-[#FFF4C4] border-[#D98A00]'
                              : 'bg-white border-[#163A6B]/20'
                          }`}
                        >
                          <CharacterPreview
                            character={getSnowballCharacter(p.characterId)}
                            size="sm"
                            className="w-8 h-8 rounded-lg border shrink-0"
                          />
                          <div className="min-w-0 flex-1 leading-tight">
                            <p className="text-[10px] font-black text-[#102B54] truncate">
                              {isMe ? 'You' : p.displayName}
                            </p>
                            <p className="text-[9px] font-mono font-bold text-[#1C66BD] truncate">
                              {p.totalScore}pt · {statusText}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                </div>
                {disconnectedPlayers.length > 0 && (
                  <p className="text-[9px] font-bold text-[#64748B] flex items-center gap-1 px-1">
                    <WifiOff className="w-3 h-3" />
                    Disconnected: {disconnectedPlayers.map((p) => p.displayName).join(', ')} (not racing)
                  </p>
                )}
              </div>
            )}

            {/* Synchronized Countdown */}
            {onlineState.phase === 'countdown' && (
              <div className="text-center py-6 space-y-4">
                <p className="text-xs font-black uppercase tracking-[0.2em] text-[#1C66BD]">
                  Get Ready — Tournament Starting!
                </p>
                <div className="w-24 h-24 rounded-full bg-gradient-to-b from-[#FFE675] to-[#E58A00] border-[4px] border-[#6E3B00] flex items-center justify-center mx-auto shadow-[0_6px_0_#5C3000] animate-bounce">
                  <span className="font-display text-5xl font-bold text-[#4A2500] tabular-nums">
                    {Math.max(1, remainingSec ?? 3)}
                  </span>
                </div>
                <p className="text-xs font-bold text-[#2A4A7A]">
                  {activeRoundPlayers.length} players synced in Room {onlineState.roomCode}
                </p>
              </div>
            )}

            {/* ROUND 1 — SLEIGH BELL REACTION (MULTIPLAYER) */}
            {onlineState.phase === 'reaction' && myOnlinePlayer && (
              <div className="text-center space-y-4">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-[#1C66BD]">
                  Round 1 · Sleigh Bell Reaction
                </p>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    if (myOnlinePlayer.r1Status === 'waiting') {
                      if (onlineState.bellState === 'wait') sfx.error();
                      else sfx.coin();
                      onReactTap?.();
                    }
                  }}
                  disabled={myOnlinePlayer.r1Status === 'done' || myOnlinePlayer.r1Status === 'timeout'}
                  style={{ touchAction: 'none' }}
                  className={`w-full h-44 rounded-3xl border-[4px] text-2xl font-display font-bold flex flex-col items-center justify-center gap-2.5 transition-transform active:scale-95 ${
                    myOnlinePlayer.r1Status === 'done'
                      ? 'bg-[#40D185] border-[#0C4F2C] text-white shadow-[0_6px_0_#093B21]'
                      : myOnlinePlayer.r1Status === 'early'
                        ? 'bg-[#FF6E72] border-[#6E1216] text-white shadow-[0_6px_0_#4E0D10]'
                        : onlineState.bellState === 'go'
                          ? 'bg-gradient-to-b from-[#FFE675] to-[#F09A08] border-[#783E00] text-[#4A2500] shadow-[0_6px_0_#663400]'
                          : 'bg-[#1A63B8] border-[#0A2954] text-white shadow-[0_6px_0_#071E3E]'
                  }`}
                >
                  <Bell className="w-11 h-11" />
                  {myOnlinePlayer.r1Status === 'done'
                    ? `${myOnlinePlayer.r1ReactionMs}ms! (+${myOnlinePlayer.r1Score})`
                    : myOnlinePlayer.r1Status === 'early'
                      ? 'Too early!'
                      : onlineState.bellState === 'go'
                        ? 'TAP NOW!'
                        : 'Wait for GOLD…'}
                </button>
                {myOnlinePlayer.r1Status === 'early' && (
                  <button
                    type="button"
                    onClick={() => onReactRetry?.()}
                    className="game-btn-gold px-7 py-2.5 rounded-2xl border-[3px] border-[#6E3B00] text-xs font-black uppercase"
                  >
                    Retry
                  </button>
                )}
                {myOnlinePlayer.r1Status === 'done' && (
                  <p className="text-xs font-bold text-[#1C66BD]">
                    Waiting for other players to finish…
                  </p>
                )}
              </div>
            )}

            {/* ROUND 2 — REINDEER DASH (REAL CONNECTED PLAYERS!) */}
            {onlineState.phase === 'dash' && myOnlinePlayer && (
              <div className="space-y-4">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-[#1C66BD] text-center">
                  Round 2 · Reindeer Dash — Tap Left & Right!
                </p>
                <div className="space-y-2 bg-[#DCEEFF] border-2 border-[#163A6B]/25 rounded-2xl p-3">
                  {[...activeRoundPlayers]
                    .sort((a, b) => {
                      if (a.r2FinishMs !== null && b.r2FinishMs === null) return -1;
                      if (a.r2FinishMs === null && b.r2FinishMs !== null) return 1;
                      if (a.r2FinishMs !== null && b.r2FinishMs !== null) return a.r2FinishMs - b.r2FinishMs;
                      return b.r2Progress - a.r2Progress;
                    })
                    .map((p, idx) => {
                      const isMe = p.uid === onlineUid;
                      const barColor = isMe
                        ? '#FFB82E'
                        : ['#FF4D57', '#24B36B', '#2194F0', '#A855F7'][idx % 4];
                      return (
                        <div key={p.uid} className="flex items-center gap-2">
                          <span className="w-7 text-[10px] font-black text-[#102B54] shrink-0">
                            {formatRank(p.r2Rank ?? idx + 1)}
                          </span>
                          <CharacterPreview
                            character={getSnowballCharacter(p.characterId)}
                            size="sm"
                            className="w-8 h-8 rounded-lg border shrink-0"
                          />
                          <div className="flex-1 min-w-0 space-y-0.5">
                            <div className="flex justify-between text-[11px] font-black tabular-nums text-[#102B54]">
                              <span className="truncate">{isMe ? `${p.displayName} (You)` : p.displayName}</span>
                              <span className="shrink-0 ml-2">
                                {p.r2FinishMs !== null
                                  ? `DONE · ${(p.r2FinishMs / 1000).toFixed(2)}s`
                                  : `${Math.round(p.r2Progress)}%`}
                              </span>
                            </div>
                            <div className="h-3 rounded-full bg-white border-2 border-[#122D54] overflow-hidden">
                              <div
                                className="h-full transition-all duration-75"
                                style={{ width: `${p.r2Progress}%`, backgroundColor: barColor }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>

                {myOnlinePlayer.r2FinishMs === null ? (
                  <div className="grid grid-cols-2 gap-3.5">
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        handleOnlineDash('L');
                      }}
                      style={{ touchAction: 'none' }}
                      className={`py-6 rounded-3xl text-base font-black uppercase border-[3.5px] transition-transform active:scale-95 ${
                        myOnlinePlayer.r2LastTap === 'L'
                          ? 'bg-[#C4D9F2] border-[#6A8CB5] text-[#4C6B91]'
                          : 'bg-gradient-to-b from-[#4FC2FF] to-[#1268CC] border-[#0A3066] text-white party-stroke-text shadow-[0_5px_0_#08254F]'
                      }`}
                    >
                      Left
                    </button>
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        handleOnlineDash('R');
                      }}
                      style={{ touchAction: 'none' }}
                      className={`py-6 rounded-3xl text-base font-black uppercase border-[3.5px] transition-transform active:scale-95 ${
                        myOnlinePlayer.r2LastTap === 'R'
                          ? 'bg-[#C4D9F2] border-[#6A8CB5] text-[#4C6B91]'
                          : 'bg-gradient-to-b from-[#FFE675] to-[#E58A00] border-[#6E3B00] text-[#4A2500] shadow-[0_5px_0_#5E3100]'
                      }`}
                    >
                      Right
                    </button>
                  </div>
                ) : (
                  <p className="text-center text-sm font-black text-[#178752]">
                    Finished {formatRank(myOnlinePlayer.r2Rank ?? 1)} (+{myOnlinePlayer.r2Score} pts)! Waiting for remaining racers…
                  </p>
                )}
              </div>
            )}

            {/* ROUND 3 — GIFT RIBBON SPRINT (MULTIPLAYER) */}
            {onlineState.phase === 'sequence' && myOnlinePlayer && (
              <div className="space-y-4 text-center">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-[#1C66BD]">
                  Round 3 · Match the Ribbon Order!
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {onlineState.sequenceTarget.map((c, idx) => (
                    <span
                      key={idx}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black border-[2.5px] ${
                        idx < myOnlinePlayer.r3Step
                          ? 'bg-[#D6FBE5] border-[#1A7D4A] text-[#1A7D4A] line-through'
                          : idx === myOnlinePlayer.r3Step && myOnlinePlayer.r3FinishMs === null
                            ? 'bg-[#FFE46B] border-[#6E3B00] text-[#4A2500] scale-110 shadow'
                            : 'bg-white border-[#163A6B]/30 text-[#46638F]'
                      }`}
                    >
                      {c}
                    </span>
                  ))}
                </div>

                {myOnlinePlayer.r3FinishMs === null ? (
                  <div className="grid grid-cols-3 gap-3">
                    {([
                      { key: 'RED', cls: 'bg-gradient-to-b from-[#FF6E72] to-[#C8282D] border-[#5B0C10] text-white party-stroke-text shadow-[0_5px_0_#4A0A0D]' },
                      { key: 'GREEN', cls: 'bg-gradient-to-b from-[#48DE91] to-[#178752] border-[#083F24] text-white party-stroke-text shadow-[0_5px_0_#06301B]' },
                      { key: 'GOLD', cls: 'bg-gradient-to-b from-[#FFE675] to-[#E58A00] border-[#6E3B00] text-[#4A2500] shadow-[0_5px_0_#5C3000]' },
                    ] as const).map((btn) => (
                      <button
                        key={btn.key}
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          if (btn.key === onlineState.sequenceTarget[myOnlinePlayer.r3Step]) {
                            sfx.coin();
                          } else {
                            sfx.error();
                          }
                          onSequenceTap?.(btn.key);
                        }}
                        style={{ touchAction: 'none' }}
                        className={`py-7 rounded-3xl border-[3.5px] font-black text-sm tracking-wider active:scale-95 transition-transform ${btn.cls}`}
                      >
                        {btn.key}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm font-black text-[#178752] py-4">
                    Completed in {(myOnlinePlayer.r3FinishMs / 1000).toFixed(2)}s (+{myOnlinePlayer.r3Score} pts)! Waiting for remaining players…
                  </p>
                )}
              </div>
            )}

            {/* ROUND WINNER CELEBRATION (ALL PLAYERS SEE SAME WINNER!) */}
            {onlineState.phase === 'round_winner' && onlineState.lastRoundSummary && (
              <div className="relative text-center space-y-4 py-2">
                <ConfettiBurst />
                <div className="relative z-10 space-y-3">
                  <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#1C66BD] border-2 border-[#0B2852] text-[#FFE46B] text-[10px] font-black uppercase tracking-[0.18em]">
                    <Sparkles className="w-3.5 h-3.5" />
                    Round {onlineState.lastRoundSummary.roundNumber} Winner · {onlineState.lastRoundSummary.roundName}
                  </div>
                  <div className="flex flex-col items-center gap-2">
                    <div className="relative">
                      <CharacterPreview
                        character={getSnowballCharacter(onlineState.lastRoundSummary.winnerCharacterId)}
                        size="lg"
                        className="border-[#FFD859] shadow-[0_8px_22px_rgba(245,158,11,0.45)]"
                      />
                      <Crown className="w-7 h-7 text-[#FFD859] fill-[#FFD859] absolute -top-4 left-1/2 -translate-x-1/2 drop-shadow" />
                    </div>
                    <h3 className="font-display text-3xl font-bold text-[#102B54]">
                      {onlineState.lastRoundSummary.winnerName}
                    </h3>
                    <p className="text-xs font-black text-[#C86E00] uppercase tracking-wider">
                      1st Place · {onlineState.lastRoundSummary.winnerMetric} · +{onlineState.lastRoundSummary.winnerScore} pts
                    </p>
                  </div>

                  <div className="divide-y divide-[#163A6B]/12 text-xs font-bold tabular-nums text-left bg-[#DCEEFF] border-2 border-[#163A6B]/20 rounded-2xl px-3.5 py-1">
                    {onlineState.lastRoundSummary.rankings.map((row) => (
                      <div key={row.uid} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="text-[#102B54] flex items-center gap-2 min-w-0">
                          <span className="w-7 text-[#1C66BD] font-black shrink-0">{formatRank(row.rank)}</span>
                          <span className="truncate">{row.displayName}</span>
                          {!row.connected && (
                            <span className="text-[9px] text-slate-500 uppercase">(Offline)</span>
                          )}
                        </span>
                        <span className="text-[#C86E00] shrink-0">
                          {row.metric} · +{row.score}
                        </span>
                      </div>
                    ))}
                  </div>

                  <p className="text-[11px] font-black uppercase tracking-wider text-[#1C66BD]">
                    {onlineState.lastRoundSummary.nextPhase === 'summary'
                      ? `Final Podium in ${remainingSec ?? 1}s…`
                      : `Next Round in ${remainingSec ?? 1}s…`}
                  </p>
                </div>
              </div>
            )}

            {/* FINAL RESULTS & TROPHY PODIUM */}
            {onlineState.phase === 'summary' && (
              <div className="relative text-center space-y-4 py-1">
                <ConfettiBurst />
                <div className="relative z-10 space-y-4">
                  <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#1C66BD] border-2 border-[#0B2852] text-[#FFE46B] text-[11px] font-black uppercase tracking-[0.18em]">
                    <Trophy className="w-3.5 h-3.5" />
                    Final Results
                  </div>

                  {/* 1st / 2nd / 3rd Podium */}
                  <div className="flex items-end justify-center gap-2 sm:gap-3 pt-4">
                    {[onlineState.finalRankings[1], onlineState.finalRankings[0], onlineState.finalRankings[2]].map(
                      (entry, slotIdx) => {
                        if (!entry) return null;
                        const place = slotIdx === 1 ? 1 : slotIdx === 0 ? 2 : 3;
                        const pedestalHeight = place === 1 ? 'h-24 bg-[#FFD859] border-[#783E00]' : place === 2 ? 'h-16 bg-[#CBD5E1] border-[#334155]' : 'h-12 bg-[#FDBA74] border-[#7C2D12]';
                        return (
                          <div key={entry.uid} className="flex flex-col items-center w-24 sm:w-28">
                            <div className="relative mb-1.5">
                              <CharacterPreview
                                character={getSnowballCharacter(entry.characterId)}
                                size={place === 1 ? 'md' : 'sm'}
                                className={place === 1 ? 'border-[#FFD859] shadow-lg' : 'border-white/70'}
                              />
                              {place === 1 && (
                                <Crown className="w-6 h-6 text-[#FFD859] fill-[#FFD859] absolute -top-3.5 left-1/2 -translate-x-1/2 drop-shadow" />
                              )}
                            </div>
                            <p className="text-[11px] font-black text-[#102B54] truncate w-full">
                              {entry.displayName}
                            </p>
                            <p className="text-[10px] font-mono font-black text-[#C86E00]">
                              {entry.totalScore} pts
                            </p>
                            <div className={`w-full rounded-t-xl border-2 border-b-0 flex items-center justify-center font-display text-2xl font-bold text-[#102B54] mt-1 ${pedestalHeight}`}>
                              {place}
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>

                  {/* Full Leaderboard with Individual Round Scores */}
                  <div className="divide-y divide-[#163A6B]/12 text-[11px] font-bold tabular-nums text-left bg-[#DCEEFF] border-2 border-[#163A6B]/20 rounded-2xl px-3 py-1">
                    {onlineState.finalRankings.map((row) => (
                      <div key={row.uid} className="py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-7 font-black text-[#1C66BD] shrink-0">{formatRank(row.rank)}</span>
                          <CharacterPreview
                            character={getSnowballCharacter(row.characterId)}
                            size="sm"
                            className="w-7 h-7 rounded-md border shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-[#102B54] font-black truncate">{row.displayName}</p>
                            <p className="text-[9px] text-[#3B5984]">
                              R1: {row.r1Score} · R2: {row.r2Score} · R3: {row.r3Score}
                            </p>
                          </div>
                        </div>
                        <span className="text-[#C86E00] font-black shrink-0">{row.totalScore} pts</span>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => (onBackToRoom ?? onExit)()}
                    className="game-btn-gold w-full py-3.5 rounded-2xl border-[3px] border-[#6E3B00] inline-flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Back to Room
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </MobileGameShell>
    );
  }

  // ── SOLO MODE RENDER (100% PRESERVED ORIGINAL EXPERIENCE) ──────────────────
  const roundLabel =
    stage === 'intro'
      ? '3 Rounds'
      : stage === 'reaction'
        ? '1 / 3'
        : stage === 'dash'
          ? '2 / 3'
          : stage === 'sequence'
            ? '3 / 3'
            : 'Done';

  return (
    <MobileGameShell
      title="Christmas Party Cup"
      subtitle="3-Round Festival"
      exitLabel="Leave"
      floatingHud
      muted={muted}
      onToggleMute={() => setMuted((m) => !m)}
      paused={paused}
      onTogglePause={stage !== 'intro' && stage !== 'summary' ? togglePause : undefined}
      onRestart={stage !== 'intro' ? restartSolo : undefined}
      onExit={onExit}
      topLeftHud={
        <div className="relative flex items-center gap-2 pl-9 pr-4 py-1 rounded-2xl party-hud-pill min-w-[92px]">
          <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-gradient-to-b from-[#4FC2FF] to-[#1272D9] border-[2.5px] border-[#092042] flex items-center justify-center shadow">
            <Star className="w-6 h-6 text-[#FFE46B] fill-[#FFE46B]" />
          </div>
          <span className="text-lg font-black text-[#FFE46B] party-stroke-text tabular-nums leading-none">
            {totalScore}
          </span>
        </div>
      }
      topRightHud={
        <div className="px-3 py-1.5 rounded-2xl party-hud-pill text-xs font-black text-white party-stroke-text uppercase">
          Round {roundLabel}
        </div>
      }
    >
      <div className="relative w-full h-full flex items-center justify-center p-4 bg-gradient-to-b from-[#1EA5FF] via-[#5CD1FF] to-[#AEEAFF] overflow-hidden">
        <div className="relative z-10 max-w-lg w-full p-6 sm:p-7 rounded-[32px] party-card">
          {stage === 'intro' && (
            <div className="text-center space-y-5 py-2">
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#1C66BD] border-2 border-[#0B2852] text-[#FFE46B] text-[11px] font-black uppercase tracking-[0.18em]">
                Festival Gauntlet
              </div>
              <h3 className="font-display text-3xl sm:text-4xl font-bold text-[#102B54]">
                Christmas Party Cup
              </h3>
              <p className="text-sm text-[#2A4A7A] font-medium">
                Sleigh Bell Reaction, Reindeer Dash Race, and Gift Ribbon Sprint!
              </p>
              <button
                type="button"
                onClick={() => {
                  sfx.portal();
                  restartSolo();
                }}
                className="game-btn-gold w-full py-4 rounded-2xl border-[3px] border-[#6E3B00] font-display text-2xl font-bold tracking-wider"
              >
                PLAY CUP
              </button>
            </div>
          )}

          {stage === 'reaction' && (
            <div className="text-center space-y-5 py-1">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#1C66BD]">
                Round 1 · Sleigh Bell Reaction
              </p>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleSoloReactTap();
                }}
                disabled={reactState === 'done'}
                style={{ touchAction: 'none' }}
                className={`w-full h-48 rounded-3xl border-[4px] text-2xl font-display font-bold flex flex-col items-center justify-center gap-3 transition-transform active:scale-95 ${
                  reactState === 'go'
                    ? 'bg-gradient-to-b from-[#FFE675] to-[#F09A08] border-[#783E00] text-[#4A2500] shadow-[0_6px_0_#663400]'
                    : reactState === 'early'
                      ? 'bg-[#FF6E72] border-[#6E1216] text-white shadow-[0_6px_0_#4E0D10]'
                      : reactState === 'done'
                        ? 'bg-[#40D185] border-[#0C4F2C] text-white shadow-[0_6px_0_#093B21]'
                        : 'bg-[#1A63B8] border-[#0A2954] text-white shadow-[0_6px_0_#071E3E]'
                }`}
              >
                <Bell className="w-12 h-12" />
                {reactState === 'wait' && 'Wait for GOLD…'}
                {reactState === 'go' && 'TAP NOW!'}
                {reactState === 'early' && 'Too early!'}
                {reactState === 'done' && `${reactMs}ms!`}
              </button>

              {reactState === 'early' && (
                <button
                  type="button"
                  onClick={() => setReactState('wait')}
                  className="game-btn-gold px-7 py-3 rounded-2xl border-[3px] border-[#6E3B00] text-xs font-black uppercase"
                >
                  Retry
                </button>
              )}
              {reactState === 'done' && (
                <button
                  type="button"
                  onClick={() => setStage('dash')}
                  className="game-btn-evergreen w-full py-3.5 rounded-2xl border-[3px] border-[#083F24] text-white text-sm font-black uppercase tracking-wider party-stroke-text"
                >
                  Next: Reindeer Dash
                </button>
              )}
            </div>
          )}

          {stage === 'dash' && (
            <div className="space-y-5">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#1C66BD] text-center">
                Round 2 · Tap Left & Right Fast!
              </p>
              <div className="space-y-2.5 bg-[#DCEEFF] border-2 border-[#163A6B]/25 rounded-2xl p-3.5">
                {[
                  { name: 'You', pct: playerProgress, color: '#FFB82E' },
                  { name: 'Comet', pct: botProgress[0], color: '#FF4D57' },
                  { name: 'Dasher', pct: botProgress[1], color: '#24B36B' },
                  { name: 'Vixen', pct: botProgress[2], color: '#2194F0' },
                ].map((r) => (
                  <div key={r.name} className="space-y-0.5">
                    <div className="flex justify-between text-xs font-black tabular-nums text-[#102B54]">
                      <span>{r.name}</span>
                      <span>{Math.round(r.pct)}%</span>
                    </div>
                    <div className="h-3.5 rounded-full bg-white border-2 border-[#122D54] overflow-hidden">
                      <div
                        className="h-full transition-all duration-100"
                        style={{ width: `${r.pct}%`, backgroundColor: r.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleSoloDashStep('L');
                  }}
                  style={{ touchAction: 'none' }}
                  className={`py-7 rounded-3xl text-base font-black uppercase border-[3.5px] transition-transform active:scale-95 ${
                    lastTap === 'L'
                      ? 'bg-[#C4D9F2] border-[#6A8CB5] text-[#4C6B91]'
                      : 'bg-gradient-to-b from-[#4FC2FF] to-[#1268CC] border-[#0A3066] text-white party-stroke-text shadow-[0_5px_0_#08254F]'
                  }`}
                >
                  Left
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    handleSoloDashStep('R');
                  }}
                  style={{ touchAction: 'none' }}
                  className={`py-7 rounded-3xl text-base font-black uppercase border-[3.5px] transition-transform active:scale-95 ${
                    lastTap === 'R'
                      ? 'bg-[#C4D9F2] border-[#6A8CB5] text-[#4C6B91]'
                      : 'bg-gradient-to-b from-[#FFE675] to-[#E58A00] border-[#6E3B00] text-[#4A2500] shadow-[0_5px_0_#5E3100]'
                  }`}
                >
                  Right
                </button>
              </div>
            </div>
          )}

          {stage === 'sequence' && (
            <div className="space-y-5 text-center">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#1C66BD]">
                Round 3 · Match the Ribbon Order!
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {seqTarget.map((c, idx) => (
                  <span
                    key={idx}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border-[2.5px] ${
                      idx < seqIdx
                        ? 'bg-[#D6FBE5] border-[#1A7D4A] text-[#1A7D4A] line-through'
                        : idx === seqIdx
                          ? 'bg-[#FFE46B] border-[#6E3B00] text-[#4A2500] scale-110 shadow'
                          : 'bg-white border-[#163A6B]/30 text-[#46638F]'
                    }`}
                  >
                    {c}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { key: 'RED', cls: 'bg-gradient-to-b from-[#FF6E72] to-[#C8282D] border-[#5B0C10] text-white party-stroke-text shadow-[0_5px_0_#4A0A0D]' },
                  { key: 'GREEN', cls: 'bg-gradient-to-b from-[#48DE91] to-[#178752] border-[#083F24] text-white party-stroke-text shadow-[0_5px_0_#06301B]' },
                  { key: 'GOLD', cls: 'bg-gradient-to-b from-[#FFE675] to-[#E58A00] border-[#6E3B00] text-[#4A2500] shadow-[0_5px_0_#5C3000]' },
                ].map((btn) => (
                  <button
                    key={btn.key}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleSoloSeqTap(btn.key);
                    }}
                    style={{ touchAction: 'none' }}
                    className={`py-8 rounded-3xl border-[3.5px] font-black text-sm tracking-wider active:scale-95 transition-transform ${btn.cls}`}
                  >
                    {btn.key}
                  </button>
                ))}
              </div>
            </div>
          )}

          {stage === 'summary' && (
            <div className="text-center space-y-4 py-2">
              <div className="w-16 h-16 rounded-full bg-[#FFE46B] border-[3px] border-[#6E3B00] flex items-center justify-center mx-auto shadow">
                <Trophy className="w-9 h-9 text-[#5E3100]" />
              </div>
              <h3 className="font-display text-3xl sm:text-4xl font-bold text-[#102B54] tabular-nums">
                {totalScore} Points!
              </h3>
              <div className="space-y-1.5 text-xs font-bold text-[#2A4A7A] bg-[#DCEEFF] border-2 border-[#163A6B]/20 rounded-2xl p-3">
                {roundNotes.map((note, idx) => (
                  <p key={idx}>{note}</p>
                ))}
              </div>
              <button
                type="button"
                onClick={restartSolo}
                className="game-btn-gold w-full py-3.5 rounded-2xl border-[3px] border-[#6E3B00] inline-flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider"
              >
                <RotateCcw className="w-4 h-4" />
                Play Again
              </button>
            </div>
          )}
        </div>
      </div>
    </MobileGameShell>
  );
}
