import type { SnowballAbilityGroup } from './snowball.ts';

export type GameSlug =
  | 'snowball-fight-arena'
  | 'hidden-present-hunt'
  | 'christmas-mini-games'
  | 'christmas-puzzle-challenge'
  | 'african-christmas-runner';

export type GameCategory = 'action' | 'social' | 'party' | 'puzzle' | 'runner';

export type NetworkModel =
  | 'authoritative-ws-20hz'
  | 'authoritative-ws-events'
  | 'authoritative-ws-hybrid'
  | 'cloud-verified-async';

export interface GameModeDefinition {
  id: string;
  label: string;
  description: string;
  isTeamMode: boolean;
  minPlayers: number;
  maxPlayers: number;
}

export interface GameDefinition {
  slug: GameSlug;
  title: string;
  shortTitle: string;
  tagline: string;
  description: string;
  category: GameCategory;
  coverImageUrl: string | null;
  minPlayers: number;
  maxPlayers: number;
  supportsTeams: boolean;
  teamFormats: string[];
  estimatedMinutes: string;
  difficulty: 'Accessible' | 'Tactical' | 'Competitive';
  networkModel: NetworkModel;
  networkLabel: string;
  modes: GameModeDefinition[];
  rules: string[];
  rewardPreview: {
    winCoins: number;
    winXp: number;
    participationCoins: number;
    participationXp: number;
  };
  phaseStatus: 'Phase 3 Queue';
  accentColor: string;
  featured?: boolean;
}

export interface RoomPlayerState {
  uid: string;
  displayName: string;
  avatarKey: string;
  characterId?: string;
  abilityGroup?: SnowballAbilityGroup;
  teamSide: 'none' | 'a' | 'b';
  isReady: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  joinedAt: number;
}

export interface RoomSnapshot {
  roomId: string;
  roomCode: string;
  gameSlug: GameSlug;
  mode: string;
  visibility: 'private' | 'team_challenge';
  hostId: string;
  teamChallengeId: string | null;
  teamSize: number;
  maxPlayers: number;
  status: 'waiting' | 'starting' | 'in_game' | 'finished' | 'closed';
  countdownEndsAt: number | null;
  players: RoomPlayerState[];
  createdAt: number;
}

export type ClientWsEvent =
  | { type: 'auth:verify'; idToken: string; displayName: string; avatarKey?: string; characterId?: string; abilityGroup?: SnowballAbilityGroup; shieldOwned?: boolean; shieldCount?: number }
  | { type: 'room:create'; gameSlug: GameSlug; mode: string; maxPlayers: number; teamSize?: number; characterId?: string; abilityGroup?: SnowballAbilityGroup; shieldOwned?: boolean; shieldCount?: number }
  | { type: 'room:join'; roomCode: string; characterId?: string; abilityGroup?: SnowballAbilityGroup; shieldOwned?: boolean; shieldCount?: number }
  | { type: 'room:leave' }
  | { type: 'room:set_ready'; isReady: boolean; shieldOwned?: boolean; shieldCount?: number }
  | { type: 'room:set_team'; teamSide: 'none' | 'a' | 'b' }
  | { type: 'room:set_character'; characterId: string; shieldOwned?: boolean; shieldCount?: number }
  | { type: 'room:set_ability_group'; abilityGroup: SnowballAbilityGroup }
  | { type: 'room:start'; shieldOwned?: boolean; shieldCount?: number }
  | {
      type: 'game:snowball_input';
      moveX: number;
      moveY: number;
      aimAngle: number;
      throwBall?: boolean;
      reload?: boolean;
    }
  | { type: 'game:snowball_ability'; abilityId: string; targetX?: number; targetY?: number }
  | { type: 'game:snowball_shield' }
  | { type: 'game:party_cup_react' }
  | { type: 'game:party_cup_react_retry' }
  | { type: 'game:party_cup_dash'; side: 'L' | 'R' }
  | { type: 'game:party_cup_sequence'; color: 'RED' | 'GREEN' | 'GOLD' }
  | { type: 'ping'; clientTs: number };

export type ServerWsEvent =
  | { type: 'auth:ok'; uid: string; emailVerified: boolean; serverTs: number }
  | { type: 'auth:error'; message: string }
  | { type: 'room:state'; room: RoomSnapshot }
  | { type: 'room:closed'; reason: string }
  | { type: 'game:snowball_state'; state: unknown }
  | { type: 'game:snowball_tick'; tick: unknown }
  | { type: 'game:party_cup_state'; state: unknown }
  | { type: 'presence:online_count'; count: number }
  | { type: 'pong'; clientTs: number; serverTs: number }
  | { type: 'error'; code: string; message: string };

export interface LeaderboardRow {
  rank: number;
  entityId: string;
  displayName: string;
  scope: 'player' | 'team';
  points: number;
  wins: number;
  gamesPlayed: number;
}

export interface RewardPreviewItem {
  id: string;
  slug: string;
  name: string;
  category: 'Outfit' | 'Accessory' | 'Runner Character' | 'Banner' | 'Badge';
  coinCost: number;
  rarity: 'Classic' | 'Festive' | 'Rare' | 'Legendary';
  description: string;
  gameAffinity?: string;
}
