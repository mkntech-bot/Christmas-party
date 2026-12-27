import crypto from 'node:crypto';
import type { RoomSnapshot } from '../../shared/types.ts';
import {
  RIBBON_SEQUENCE,
  scoreDashRound,
  scoreReactionRound,
  scoreSequenceRound,
  type PartyCupFinalRankingRow,
  type PartyCupMatchSnapshot,
  type PartyCupNextPhase,
  type PartyCupPlayerState,
  type PartyCupRoundRankingRow,
  type PartyCupRoundSummary,
  type RibbonColor,
} from '../../shared/partyCup.ts';

const COUNTDOWN_MS = 3_000;
const ROUND_CELEBRATION_MS = 4_800;
const REACTION_TIMEOUT_AFTER_BELL_MS = 12_000;
const DASH_TIMEOUT_MS = 24_000;
const SEQUENCE_TIMEOUT_MS = 28_000;
const MIN_HUMAN_REACTION_MS = 50;
const MIN_DASH_INTERVAL_MS = 35;

export class PartyCupEngine {
  private matchId = crypto.randomUUID();
  private roomCode: string;
  private mode: string;
  private players = new Map<string, PartyCupPlayerState>();
  private lastDashAt = new Map<string, number>();

  private phase: PartyCupMatchSnapshot['phase'] = 'countdown';
  private phaseEndsAt: number | null = null;
  private roundStartedAt: number | null = null;
  private bellState: 'wait' | 'go' = 'wait';
  private bellActivatedAt: number | null = null;
  private lastRoundSummary: PartyCupRoundSummary | null = null;
  private finalRankings: PartyCupFinalRankingRow[] = [];

  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private bellTimer: ReturnType<typeof setTimeout> | null = null;
  private dashBroadcastThrottle: ReturnType<typeof setTimeout> | null = null;
  private dashFinishOrder: string[] = [];
  private sequenceFinishOrder: string[] = [];
  private stopped = false;

  private onState: (snapshot: PartyCupMatchSnapshot) => void;
  private onFinished: (snapshot: PartyCupMatchSnapshot) => void;

  constructor(
    room: RoomSnapshot,
    onState: (snapshot: PartyCupMatchSnapshot) => void,
    onFinished: (snapshot: PartyCupMatchSnapshot) => void
  ) {
    this.roomCode = room.roomCode;
    this.mode = room.mode;
    this.onState = onState;
    this.onFinished = onFinished;

    for (const p of room.players) {
      if (!p.connected) continue;
      this.players.set(p.uid, {
        uid: p.uid,
        displayName: p.displayName,
        avatarKey: p.avatarKey,
        characterId: p.characterId || 'lia',
        teamSide: p.teamSide,
        connected: true,
        totalScore: 0,
        r1Status: 'waiting',
        r1ReactionMs: null,
        r1Score: 0,
        r2Progress: 0,
        r2LastTap: null,
        r2FinishMs: null,
        r2Rank: null,
        r2Score: 0,
        r3Step: 0,
        r3FinishMs: null,
        r3Rank: null,
        r3Score: 0,
        roundWins: 0,
      });
    }

    this.startCountdown();
  }

  private clearTimers() {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    if (this.bellTimer) {
      clearTimeout(this.bellTimer);
      this.bellTimer = null;
    }
    if (this.dashBroadcastThrottle) {
      clearTimeout(this.dashBroadcastThrottle);
      this.dashBroadcastThrottle = null;
    }
  }

  private activePlayers(): PartyCupPlayerState[] {
    return [...this.players.values()].filter((p) => p.connected);
  }

  private emit() {
    if (this.stopped) return;
    this.onState(this.getSnapshot());
  }

  private scheduleDashEmit() {
    if (this.dashBroadcastThrottle || this.stopped) return;
    this.dashBroadcastThrottle = setTimeout(() => {
      this.dashBroadcastThrottle = null;
      this.emit();
    }, 65);
  }

  private startCountdown() {
    this.clearTimers();
    const now = Date.now();
    this.phase = 'countdown';
    this.phaseEndsAt = now + COUNTDOWN_MS;
    this.bellState = 'wait';
    this.bellActivatedAt = null;
    this.emit();

    this.phaseTimer = setTimeout(() => {
      this.startRound1();
    }, COUNTDOWN_MS);
  }

  private startRound1() {
    this.clearTimers();
    const now = Date.now();
    this.phase = 'reaction';
    this.roundStartedAt = now;
    this.bellState = 'wait';
    this.bellActivatedAt = null;
    const delayMs = 1500 + crypto.randomInt(0, 2400);
    // Max possible timeout includes bell wait delay + reaction window
    this.phaseEndsAt = now + delayMs + REACTION_TIMEOUT_AFTER_BELL_MS;

    for (const p of this.players.values()) {
      p.r1Status = 'waiting';
      p.r1ReactionMs = null;
      p.r1Score = 0;
    }
    this.emit();

    this.bellTimer = setTimeout(() => {
      if (this.stopped || this.phase !== 'reaction') return;
      this.bellState = 'go';
      this.bellActivatedAt = Date.now();
      this.phaseEndsAt = this.bellActivatedAt + REACTION_TIMEOUT_AFTER_BELL_MS;
      this.emit();

      this.phaseTimer = setTimeout(() => {
        this.finishRound1();
      }, REACTION_TIMEOUT_AFTER_BELL_MS);
    }, delayMs);
  }

  private finishRound1() {
    if (this.stopped || this.phase !== 'reaction') return;
    this.clearTimers();

    for (const p of this.players.values()) {
      if (p.r1Status !== 'done') {
        p.r1Status = 'timeout';
      }
    }

    const sorted = [...this.players.values()].sort((a, b) => {
      if (a.r1Status === 'done' && b.r1Status !== 'done') return -1;
      if (a.r1Status !== 'done' && b.r1Status === 'done') return 1;
      if (a.r1Score !== b.r1Score) return b.r1Score - a.r1Score;
      return (a.r1ReactionMs ?? Number.MAX_SAFE_INTEGER) - (b.r1ReactionMs ?? Number.MAX_SAFE_INTEGER);
    });

    const winner = sorted.find((p) => p.r1Status === 'done') ?? null;
    if (winner) winner.roundWins += 1;

    const rankings: PartyCupRoundRankingRow[] = sorted.map((p, idx) => ({
      rank: idx + 1,
      uid: p.uid,
      displayName: p.displayName,
      characterId: p.characterId,
      avatarKey: p.avatarKey,
      score: p.r1Score,
      metric: p.r1ReactionMs !== null ? `${p.r1ReactionMs}ms` : 'No tap',
      connected: p.connected,
    }));

    this.enterCelebration(
      1,
      'Sleigh Bell Reaction',
      winner,
      winner?.r1ReactionMs !== null && winner?.r1ReactionMs !== undefined ? `${winner.r1ReactionMs}ms` : '—',
      winner?.r1Score ?? 0,
      rankings,
      'dash'
    );
  }

  private startRound2() {
    this.clearTimers();
    const now = Date.now();
    this.phase = 'dash';
    this.roundStartedAt = now;
    this.phaseEndsAt = now + DASH_TIMEOUT_MS;
    this.dashFinishOrder = [];
    this.lastDashAt.clear();

    for (const p of this.players.values()) {
      p.r2Progress = 0;
      p.r2LastTap = null;
      p.r2FinishMs = null;
      p.r2Rank = null;
      p.r2Score = 0;
    }
    this.emit();

    this.phaseTimer = setTimeout(() => {
      this.finishRound2();
    }, DASH_TIMEOUT_MS);
  }

  private finishRound2() {
    if (this.stopped || this.phase !== 'dash') return;
    this.clearTimers();

    // Award partial completion order if someone timed out (0 pts if unfinished)
    const sorted = [...this.players.values()].sort((a, b) => {
      if (a.r2FinishMs !== null && b.r2FinishMs === null) return -1;
      if (a.r2FinishMs === null && b.r2FinishMs !== null) return 1;
      if (a.r2FinishMs !== null && b.r2FinishMs !== null) return a.r2FinishMs - b.r2FinishMs;
      return b.r2Progress - a.r2Progress;
    });

    const winner = sorted.find((p) => p.r2FinishMs !== null) ?? null;
    if (winner) winner.roundWins += 1;

    const rankings: PartyCupRoundRankingRow[] = sorted.map((p, idx) => ({
      rank: idx + 1,
      uid: p.uid,
      displayName: p.displayName,
      characterId: p.characterId,
      avatarKey: p.avatarKey,
      score: p.r2Score,
      metric: p.r2FinishMs !== null ? `${(p.r2FinishMs / 1000).toFixed(2)}s` : `${Math.round(p.r2Progress)}%`,
      connected: p.connected,
    }));

    this.enterCelebration(
      2,
      'Reindeer Dash',
      winner,
      winner?.r2FinishMs !== null && winner?.r2FinishMs !== undefined
        ? `${(winner.r2FinishMs / 1000).toFixed(2)}s`
        : '—',
      winner?.r2Score ?? 0,
      rankings,
      'sequence'
    );
  }

  private startRound3() {
    this.clearTimers();
    const now = Date.now();
    this.phase = 'sequence';
    this.roundStartedAt = now;
    this.phaseEndsAt = now + SEQUENCE_TIMEOUT_MS;
    this.sequenceFinishOrder = [];

    for (const p of this.players.values()) {
      p.r3Step = 0;
      p.r3FinishMs = null;
      p.r3Rank = null;
      p.r3Score = 0;
    }
    this.emit();

    this.phaseTimer = setTimeout(() => {
      this.finishRound3();
    }, SEQUENCE_TIMEOUT_MS);
  }

  private finishRound3() {
    if (this.stopped || this.phase !== 'sequence') return;
    this.clearTimers();

    const sorted = [...this.players.values()].sort((a, b) => {
      if (a.r3FinishMs !== null && b.r3FinishMs === null) return -1;
      if (a.r3FinishMs === null && b.r3FinishMs !== null) return 1;
      if (a.r3FinishMs !== null && b.r3FinishMs !== null) return a.r3FinishMs - b.r3FinishMs;
      return b.r3Step - a.r3Step;
    });

    const winner = sorted.find((p) => p.r3FinishMs !== null) ?? null;
    if (winner) winner.roundWins += 1;

    const rankings: PartyCupRoundRankingRow[] = sorted.map((p, idx) => ({
      rank: idx + 1,
      uid: p.uid,
      displayName: p.displayName,
      characterId: p.characterId,
      avatarKey: p.avatarKey,
      score: p.r3Score,
      metric:
        p.r3FinishMs !== null
          ? `${(p.r3FinishMs / 1000).toFixed(2)}s`
          : `${p.r3Step}/${RIBBON_SEQUENCE.length}`,
      connected: p.connected,
    }));

    this.enterCelebration(
      3,
      'Gift Ribbon Sprint',
      winner,
      winner?.r3FinishMs !== null && winner?.r3FinishMs !== undefined
        ? `${(winner.r3FinishMs / 1000).toFixed(2)}s`
        : '—',
      winner?.r3Score ?? 0,
      rankings,
      'summary'
    );
  }

  private enterCelebration(
    roundNumber: 1 | 2 | 3,
    roundName: PartyCupRoundSummary['roundName'],
    winner: PartyCupPlayerState | null,
    winnerMetric: string,
    winnerScore: number,
    rankings: PartyCupRoundRankingRow[],
    nextPhase: PartyCupNextPhase
  ) {
    const endsAt = Date.now() + ROUND_CELEBRATION_MS;
    this.phase = 'round_winner';
    this.phaseEndsAt = endsAt;
    this.lastRoundSummary = {
      roundNumber,
      roundName,
      winnerUid: winner?.uid ?? null,
      winnerName: winner?.displayName ?? 'No Winner',
      winnerCharacterId: winner?.characterId ?? 'lia',
      winnerAvatarKey: winner?.avatarKey ?? 'snowflake',
      winnerMetric,
      winnerScore,
      rankings,
      nextPhase,
      endsAt,
    };
    this.emit();

    this.phaseTimer = setTimeout(() => {
      if (this.stopped) return;
      if (nextPhase === 'dash') this.startRound2();
      else if (nextPhase === 'sequence') this.startRound3();
      else this.finishMatch();
    }, ROUND_CELEBRATION_MS);
  }

  private finishMatch() {
    this.clearTimers();
    this.phase = 'summary';
    this.phaseEndsAt = null;

    // Deterministic tie-breaking:
    // 1) Total combined score (desc)
    // 2) Round wins (desc)
    // 3) Combined finish time across completed rounds (asc)
    // 4) Individual round times (R1, R2, R3 asc)
    const sorted = [...this.players.values()].sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.roundWins !== a.roundWins) return b.roundWins - a.roundWins;
      const sumTime = (p: PartyCupPlayerState) =>
        (p.r1ReactionMs ?? 99_999) + (p.r2FinishMs ?? 99_999) + (p.r3FinishMs ?? 99_999);
      const timeDiff = sumTime(a) - sumTime(b);
      if (timeDiff !== 0) return timeDiff;
      return (a.r1ReactionMs ?? 99_999) - (b.r1ReactionMs ?? 99_999);
    });

    this.finalRankings = sorted.map((p, idx) => ({
      rank: idx + 1,
      uid: p.uid,
      displayName: p.displayName,
      characterId: p.characterId,
      avatarKey: p.avatarKey,
      r1Score: p.r1Score,
      r2Score: p.r2Score,
      r3Score: p.r3Score,
      totalScore: p.totalScore,
      r1Ms: p.r1ReactionMs,
      r2Ms: p.r2FinishMs,
      r3Ms: p.r3FinishMs,
      roundWins: p.roundWins,
      connected: p.connected,
    }));

    const snap = this.getSnapshot();
    this.stopped = true;
    this.onFinished(snap);
  }

  // ── Client Action Handlers (100% server-validated & idempotent) ───────────

  public handleReactionTap(uid: string) {
    if (this.stopped || this.phase !== 'reaction') return;
    const p = this.players.get(uid);
    if (!p || !p.connected || p.r1Status === 'done' || p.r1Status === 'timeout') return;

    if (this.bellState === 'wait' || !this.bellActivatedAt) {
      p.r1Status = 'early';
      this.emit();
      return;
    }

    const ms = Math.round(Date.now() - this.bellActivatedAt);
    if (ms < MIN_HUMAN_REACTION_MS) {
      // Ignore impossible sub-50ms spam submissions
      return;
    }

    const pts = scoreReactionRound(ms);
    p.r1Status = 'done';
    p.r1ReactionMs = ms;
    p.r1Score = pts;
    p.totalScore += pts;
    this.emit();

    const remaining = this.activePlayers().filter((ap) => ap.r1Status !== 'done' && ap.r1Status !== 'timeout');
    if (remaining.length === 0) {
      this.finishRound1();
    }
  }

  public handleReactionRetry(uid: string) {
    if (this.stopped || this.phase !== 'reaction') return;
    const p = this.players.get(uid);
    if (!p || !p.connected || p.r1Status !== 'early') return;
    p.r1Status = 'waiting';
    this.emit();
  }

  public handleDashStep(uid: string, side: 'L' | 'R') {
    if (this.stopped || this.phase !== 'dash' || !this.roundStartedAt) return;
    const p = this.players.get(uid);
    if (!p || !p.connected || p.r2FinishMs !== null) return;
    if (side === p.r2LastTap) return;

    const now = Date.now();
    const prevTapAt = this.lastDashAt.get(uid) ?? 0;
    if (now - prevTapAt < MIN_DASH_INTERVAL_MS) return;
    this.lastDashAt.set(uid, now);

    p.r2LastTap = side;
    p.r2Progress = Math.min(100, Number((p.r2Progress + 8.5).toFixed(2)));

    if (p.r2Progress >= 100) {
      const finishMs = Math.max(100, now - this.roundStartedAt);
      p.r2FinishMs = finishMs;
      this.dashFinishOrder.push(uid);
      p.r2Rank = this.dashFinishOrder.length;
      const beatCount = this.activePlayers().filter((other) => other.uid !== uid && other.r2FinishMs === null).length;
      const pts = scoreDashRound(beatCount);
      p.r2Score = pts;
      p.totalScore += pts;
      this.emit();

      const unfinished = this.activePlayers().filter((ap) => ap.r2FinishMs === null);
      if (unfinished.length === 0) {
        this.finishRound2();
      }
      return;
    }

    this.scheduleDashEmit();
  }

  public handleSequenceTap(uid: string, color: RibbonColor) {
    if (this.stopped || this.phase !== 'sequence' || !this.roundStartedAt) return;
    const p = this.players.get(uid);
    if (!p || !p.connected || p.r3FinishMs !== null) return;

    if (color === RIBBON_SEQUENCE[p.r3Step]) {
      p.r3Step += 1;
      if (p.r3Step >= RIBBON_SEQUENCE.length) {
        const finishMs = Math.max(100, Date.now() - this.roundStartedAt);
        p.r3FinishMs = finishMs;
        this.sequenceFinishOrder.push(uid);
        p.r3Rank = this.sequenceFinishOrder.length;
        const pts = scoreSequenceRound(finishMs / 1000);
        p.r3Score = pts;
        p.totalScore += pts;
        this.emit();

        const unfinished = this.activePlayers().filter((ap) => ap.r3FinishMs === null);
        if (unfinished.length === 0) {
          this.finishRound3();
        }
        return;
      }
    } else {
      p.r3Step = 0;
    }
    this.emit();
  }

  public setPlayerConnection(uid: string, connected: boolean) {
    const p = this.players.get(uid);
    if (!p) return;
    p.connected = connected;
    if (this.stopped) return;
    this.emit();

    // Never stall a round waiting for disconnected players!
    const actives = this.activePlayers();
    if (actives.length === 0) return;

    if (this.phase === 'reaction') {
      if (actives.every((ap) => ap.r1Status === 'done' || ap.r1Status === 'timeout')) {
        this.finishRound1();
      }
    } else if (this.phase === 'dash') {
      if (actives.every((ap) => ap.r2FinishMs !== null)) {
        this.finishRound2();
      }
    } else if (this.phase === 'sequence') {
      if (actives.every((ap) => ap.r3FinishMs !== null)) {
        this.finishRound3();
      }
    }
  }

  public removePlayer(uid: string) {
    this.setPlayerConnection(uid, false);
    this.players.delete(uid);
    if (this.players.size === 0) {
      this.stop();
    } else {
      this.emit();
    }
  }

  public updatePlayerCharacter(uid: string, characterId: string) {
    const p = this.players.get(uid);
    if (!p) return;
    p.characterId = characterId;
    this.emit();
  }

  public getSnapshot(): PartyCupMatchSnapshot {
    return {
      matchId: this.matchId,
      roomCode: this.roomCode,
      mode: this.mode,
      phase: this.phase,
      serverTs: Date.now(),
      phaseEndsAt: this.phaseEndsAt,
      roundStartedAt: this.roundStartedAt,
      bellState: this.bellState,
      bellActivatedAt: this.bellActivatedAt,
      sequenceTarget: [...RIBBON_SEQUENCE],
      players: [...this.players.values()].map((p) => ({ ...p })),
      lastRoundSummary: this.lastRoundSummary
        ? {
            ...this.lastRoundSummary,
            rankings: this.lastRoundSummary.rankings.map((r) => ({ ...r })),
          }
        : null,
      finalRankings: this.finalRankings.map((r) => ({ ...r })),
    };
  }

  public stop() {
    this.stopped = true;
    this.clearTimers();
  }
}
