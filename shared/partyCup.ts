export const RIBBON_SEQUENCE = ['RED', 'GREEN', 'GOLD', 'RED', 'GOLD', 'GREEN'] as const;
export type RibbonColor = (typeof RIBBON_SEQUENCE)[number];

export type PartyCupPhase =
  | 'countdown'
  | 'reaction'
  | 'round_winner'
  | 'dash'
  | 'sequence'
  | 'summary';

export type PartyCupNextPhase = 'dash' | 'sequence' | 'summary';

export function scoreReactionRound(ms: number): number {
  return Math.max(40, Math.round(350 - ms * 0.45));
}

export function scoreDashRound(beatCount: number): number {
  return 100 + Math.max(0, beatCount) * 40;
}

export function scoreSequenceRound(seconds: number): number {
  return Math.max(80, Math.round(280 - seconds * 18));
}

export interface PartyCupPlayerState {
  uid: string;
  displayName: string;
  avatarKey: string;
  characterId: string;
  teamSide: 'none' | 'a' | 'b';
  connected: boolean;
  totalScore: number;
  // Round 1 — Sleigh Bell Reaction
  r1Status: 'waiting' | 'early' | 'done' | 'timeout';
  r1ReactionMs: number | null;
  r1Score: number;
  // Round 2 — Reindeer Dash
  r2Progress: number;
  r2LastTap: 'L' | 'R' | null;
  r2FinishMs: number | null;
  r2Rank: number | null;
  r2Score: number;
  // Round 3 — Gift Ribbon Sprint
  r3Step: number;
  r3FinishMs: number | null;
  r3Rank: number | null;
  r3Score: number;
  // Tie-breaker tracking
  roundWins: number;
}

export interface PartyCupRoundRankingRow {
  rank: number;
  uid: string;
  displayName: string;
  characterId: string;
  avatarKey: string;
  score: number;
  metric: string;
  connected: boolean;
}

export interface PartyCupRoundSummary {
  roundNumber: 1 | 2 | 3;
  roundName: 'Sleigh Bell Reaction' | 'Reindeer Dash' | 'Gift Ribbon Sprint';
  winnerUid: string | null;
  winnerName: string;
  winnerCharacterId: string;
  winnerAvatarKey: string;
  winnerMetric: string;
  winnerScore: number;
  rankings: PartyCupRoundRankingRow[];
  nextPhase: PartyCupNextPhase;
  endsAt: number;
}

export interface PartyCupFinalRankingRow {
  rank: number;
  uid: string;
  displayName: string;
  characterId: string;
  avatarKey: string;
  r1Score: number;
  r2Score: number;
  r3Score: number;
  totalScore: number;
  r1Ms: number | null;
  r2Ms: number | null;
  r3Ms: number | null;
  roundWins: number;
  connected: boolean;
}

export interface PartyCupMatchSnapshot {
  matchId: string;
  roomCode: string;
  mode: string;
  phase: PartyCupPhase;
  serverTs: number;
  phaseEndsAt: number | null;
  roundStartedAt: number | null;
  bellState: 'wait' | 'go';
  bellActivatedAt: number | null;
  sequenceTarget: RibbonColor[];
  players: PartyCupPlayerState[];
  lastRoundSummary: PartyCupRoundSummary | null;
  finalRankings: PartyCupFinalRankingRow[];
}
