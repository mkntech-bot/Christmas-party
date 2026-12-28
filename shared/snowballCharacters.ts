export type CharacterTier = 'free' | 'paid' | 'signature';

export type AbilityTargetType = 'instant' | 'direction' | 'portal' | 'nearest_enemy' | 'self' | 'configurable';

export interface SnowballAbilityDef {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  cooldownMs: number;
  /** If true, ability auto-charges from match start (or after use) and cannot fire until 100% charged. */
  chargeBased?: boolean;
  /** Optional active duration in milliseconds (buffs, zones, freeze, etc.). */
  durationMs?: number;
  /** Visual accent color for button ring & FX. */
  color: string;
  /** Icon key rendered inside ActionButton and preview cards. */
  icon:
    | 'wings'
    | 'crystal'
    | 'blizzard'
    | 'crown'
    | 'dash'
    | 'triple'
    | 'quake'
    | 'barrage'
    | 'storm'
    | 'double'
    | 'trap'
    | 'shield'
    | 'freeze'
    | 'crush'
    | 'portal'
    | 'visibility'
    | 'clone'
    | 'slide'
    | 'heal'
    | 'curse'
    | 'flame-storm'
    | 'fire-dash'
    | 'inferno'
    | 'lightning'
    | 'target-dash'
    | 'blast';
  targetType: AbilityTargetType;
  /** Reserved for future user-defined abilities (e.g., Jossy Ability 2). */
  configurable?: boolean;
}

export const SHARED_SPECIAL_ABILITIES: Record<'lightning' | 'targetDash' | 'shootingBlast', SnowballAbilityDef> = {
  lightning: {
    id: 'lightning-strike',
    name: 'Lightning Strike',
    shortLabel: 'BOLT',
    description: 'Call down a crackling lightning bolt on the nearest rival, dealing heavy damage and a brief stun.',
    cooldownMs: 11000,
    durationMs: 1400,
    color: '#facc15',
    icon: 'lightning',
    targetType: 'nearest_enemy',
  },
  targetDash: {
    id: 'target-dash',
    name: 'Target Dash',
    shortLabel: 'RUSH',
    description: 'Lock onto the nearest rival and rocket directly toward them with impact knockback.',
    cooldownMs: 9500,
    durationMs: 750,
    color: '#38bdf8',
    icon: 'target-dash',
    targetType: 'nearest_enemy',
  },
  shootingBlast: {
    id: 'shooting-blast',
    name: 'Shooting Blast',
    shortLabel: 'BLAST',
    description: 'Fire a massive energy blast beam that explodes on impact with knockback and splash damage.',
    cooldownMs: 8500,
    color: '#fb7185',
    icon: 'blast',
    targetType: 'direction',
  },
};

export interface CharacterVisualSpec {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  skinTone: string;
  hairColor: string;
  outlineColor: string;
  auraColor?: string;
  presentation?: 'female' | 'male';
  outfitStyle:
    | 'wings'
    | 'princess'
    | 'bee'
    | 'rocker'
    | 'frost-girl'
    | 'winter-scout'
    | 'aketi-base'
    | 'explorer'
    | 'ninja-ice'
    | 'royal-baby'
    | 'devil'
    | 'blazing-hero';
  /** Custom character artwork path (served from /public). */
  customImageUrl?: string;
  customImageFit?: 'cover' | 'contain' | 'aketi-sheet';
  customImagePosition?: string;
  customImageNote?: string;
  hatColor?: string;
  backpackColor?: string;
  hasHorns?: boolean;
  hasCape?: boolean;
  hasWings?: boolean;
  hasCrown?: boolean;
  hasFieryAura?: boolean;
  explorerGear?: boolean;
}

export interface SnowballCharacterDef {
  id: string;
  name: string;
  price: number;
  tier: CharacterTier;
  /** Display ordering: free roster first, then exact paid progression sequence. */
  progressionOrder: number;
  maxHp: number;
  speedMultiplier: number;
  ammoMax: number;
  tagline: string;
  abilities: SnowballAbilityDef[];
  visual: CharacterVisualSpec;
}

export interface SnowballShopItemDef {
  id: 'shield';
  name: string;
  price: number;
  description: string;
  cooldownMs: number;
  durationMs: number;
  accentColor: string;
}

export const SNOWBALL_SHOP_ITEMS: SnowballShopItemDef[] = [
  {
    id: 'shield',
    name: 'Frost Shield',
    price: 150,
    description: 'Consumable energy barrier that blocks incoming snowballs for 3.5s (1 shield per activation).',
    cooldownMs: 14000,
    durationMs: 3500,
    accentColor: '#38bdf8',
  },
];

export interface SnowballShieldBundleDef {
  id: 'shield-1' | 'shield-3' | 'shield-6';
  count: number;
  price: number;
  label: string;
  badge?: string;
}

export const SNOWBALL_SHIELD_BUNDLES: SnowballShieldBundleDef[] = [
  { id: 'shield-1', count: 1, price: 150, label: '1 Shield' },
  { id: 'shield-3', count: 3, price: 400, label: '3 Shields', badge: 'Save 50' },
  { id: 'shield-6', count: 6, price: 750, label: '6 Shields', badge: 'Save 150' },
];

export const SNOWBALL_SHIELD_BUNDLE_BY_ID: Record<string, SnowballShieldBundleDef> =
  Object.fromEntries(SNOWBALL_SHIELD_BUNDLES.map((b) => [b.id, b]));

export const FREE_SNOWBALL_CHARACTER_IDS = ['lia', 'princess-frost', 'girly-bee'] as const;

export const SNOWBALL_CHARACTERS: SnowballCharacterDef[] = [
  // ── 3 FREE STARTER CHARACTERS ──────────────────────────────────────────
  {
    id: 'lia',
    name: 'Lia',
    price: 0,
    tier: 'free',
    progressionOrder: 1,
    maxHp: 100,
    speedMultiplier: 1.04,
    ammoMax: 6,
    tagline: 'Winged frost glider',
    abilities: [
      {
        id: 'frost-wings',
        name: 'Frost Wings',
        shortLabel: 'WINGS',
        description: 'Glide swiftly above the snow with a burst of aerial speed.',
        cooldownMs: 10000,
        durationMs: 3200,
        color: '#38bdf8',
        icon: 'wings',
        targetType: 'self',
      },
      {
        id: 'crystal-burst',
        name: 'Crystal Burst',
        shortLabel: 'BURST',
        description: 'Detonate icy crystals that slow and chill nearby foes.',
        cooldownMs: 12000,
        durationMs: 2800,
        color: '#818cf8',
        icon: 'crystal',
        targetType: 'instant',
      },
    ],
    visual: {
      primaryColor: '#38bdf8',
      secondaryColor: '#e0f2fe',
      accentColor: '#a78bfa',
      skinTone: '#f5d0b5',
      hairColor: '#1e3a8a',
      outlineColor: '#0c4a6e',
      auraColor: '#7dd3fc',
      presentation: 'female',
      outfitStyle: 'wings',
      hasWings: true,
    },
  },
  {
    id: 'princess-frost',
    name: 'Princess Frost',
    price: 0,
    tier: 'free',
    progressionOrder: 2,
    maxHp: 100,
    speedMultiplier: 1.0,
    ammoMax: 6,
    tagline: 'Royal ice caster',
    abilities: [
      {
        id: 'blizzard',
        name: 'Blizzard',
        shortLabel: 'BLIZZ',
        description: 'Summon a swirling snowstorm zone that slows opponents inside.',
        cooldownMs: 13000,
        durationMs: 4200,
        color: '#60a5fa',
        icon: 'blizzard',
        targetType: 'instant',
      },
      {
        id: 'ice-crown',
        name: 'Ice Crown',
        shortLabel: 'CROWN',
        description: 'Raise a shimmering ice barrier that absorbs snowball hits.',
        cooldownMs: 14000,
        durationMs: 3600,
        color: '#67e8f9',
        icon: 'crown',
        targetType: 'self',
      },
    ],
    visual: {
      primaryColor: '#2563eb',
      secondaryColor: '#bae6fd',
      accentColor: '#fde047',
      skinTone: '#fde2cf',
      hairColor: '#e0f2fe',
      outlineColor: '#1e3a8a',
      auraColor: '#bae6fd',
      presentation: 'female',
      outfitStyle: 'princess',
      hasCrown: true,
    },
  },
  {
    id: 'girly-bee',
    name: 'Girly Bee',
    price: 0,
    tier: 'free',
    progressionOrder: 3,
    maxHp: 100,
    speedMultiplier: 1.06,
    ammoMax: 6,
    tagline: 'Swift triple-shot ace',
    abilities: [
      {
        id: 'bee-dash',
        name: 'Bee Dash',
        shortLabel: 'DASH',
        description: 'Zip rapidly in your movement direction to dodge incoming fire.',
        cooldownMs: 7500,
        durationMs: 360,
        color: '#facc15',
        icon: 'dash',
        targetType: 'direction',
      },
      {
        id: 'triple-snowball',
        name: 'Triple Snowball',
        shortLabel: 'TRIPLE',
        description: 'Launch a fan spread of three snowballs at once.',
        cooldownMs: 9500,
        color: '#fb923c',
        icon: 'triple',
        targetType: 'direction',
      },
    ],
    visual: {
      primaryColor: '#facc15',
      secondaryColor: '#1c1917',
      accentColor: '#fef08a',
      skinTone: '#c68642',
      hairColor: '#1f2937',
      outlineColor: '#422006',
      auraColor: '#fde047',
      presentation: 'female',
      outfitStyle: 'bee',
      hasWings: true,
    },
  },

  // ── 9 PAID CHARACTERS (EXACT PRICING & PROGRESSION) ────────────────────
  {
    id: 'eddie',
    name: 'Eddie',
    price: 500,
    tier: 'paid',
    progressionOrder: 4,
    maxHp: 105,
    speedMultiplier: 0.98,
    ammoMax: 7,
    tagline: 'Snowquake brawler',
    abilities: [
      {
        id: 'snowquake',
        name: 'Snowquake',
        shortLabel: 'QUAKE',
        description: 'Slam the snow to knock back nearby rivals with a shockwave.',
        cooldownMs: 11000,
        durationMs: 500,
        color: '#34d399',
        icon: 'quake',
        targetType: 'instant',
      },
      {
        id: 'ice-barrage',
        name: 'Ice Barrage',
        shortLabel: 'BARRAGE',
        description: 'Fire a rapid burst sequence of four crisp snowballs.',
        cooldownMs: 12000,
        color: '#2dd4bf',
        icon: 'barrage',
        targetType: 'direction',
      },
    ],
    visual: {
      primaryColor: '#16a34a',
      secondaryColor: '#14532d',
      accentColor: '#f59e0b',
      skinTone: '#b07846',
      hairColor: '#111827',
      outlineColor: '#052e16',
      presentation: 'male',
      outfitStyle: 'rocker',
      hatColor: '#15803d',
    },
  },
  {
    id: 'eva',
    name: 'Eva',
    price: 800,
    tier: 'paid',
    progressionOrder: 5,
    maxHp: 100,
    speedMultiplier: 1.03,
    ammoMax: 6,
    tagline: 'Quick frost striker',
    abilities: [
      {
        id: 'snowstorm',
        name: 'Snowstorm',
        shortLabel: 'STORM',
        description: 'Whip up a focused storm around you that slows nearby foes.',
        cooldownMs: 12000,
        durationMs: 3600,
        color: '#38bdf8',
        icon: 'storm',
        targetType: 'instant',
      },
      {
        id: 'double-strike',
        name: 'Double Strike',
        shortLabel: 'DOUBLE',
        description: 'Hurl two high-velocity snowballs back-to-back.',
        cooldownMs: 7000,
        color: '#f472b6',
        icon: 'double',
        targetType: 'direction',
      },
    ],
    visual: {
      primaryColor: '#ec4899',
      secondaryColor: '#fce7f3',
      accentColor: '#38bdf8',
      skinTone: '#d49a6a',
      hairColor: '#3b0764',
      outlineColor: '#831843',
      auraColor: '#f9a8d4',
      presentation: 'female',
      outfitStyle: 'frost-girl',
    },
  },
  {
    id: 'lani',
    name: 'Lani',
    price: 1000,
    tier: 'paid',
    progressionOrder: 6,
    maxHp: 105,
    speedMultiplier: 1.01,
    ammoMax: 6,
    tagline: 'Snow trap tactician',
    abilities: [
      {
        id: 'snow-trap',
        name: 'Snow Trap',
        shortLabel: 'TRAP',
        description: 'Drop a hidden frost trap that springs and slows rivals.',
        cooldownMs: 11000,
        durationMs: 9000,
        color: '#2dd4bf',
        icon: 'trap',
        targetType: 'instant',
      },
      {
        id: 'frost-shield',
        name: 'Frost Shield',
        shortLabel: 'WARD',
        description: 'Wrap yourself in dense frost to reduce incoming damage.',
        cooldownMs: 13000,
        durationMs: 4000,
        color: '#60a5fa',
        icon: 'shield',
        targetType: 'self',
      },
    ],
    visual: {
      primaryColor: '#0d9488',
      secondaryColor: '#ccfbf1',
      accentColor: '#fbbf24',
      skinTone: '#a5673f',
      hairColor: '#1f2937',
      outlineColor: '#134e4a',
      presentation: 'female',
      outfitStyle: 'winter-scout',
      hatColor: '#0f766e',
    },
  },
  {
    id: 'aketi',
    name: 'Aketi',
    price: 1500,
    tier: 'paid',
    progressionOrder: 7,
    maxHp: 108,
    speedMultiplier: 1.05,
    ammoMax: 6,
    tagline: 'Glacier freeze charger',
    abilities: [
      {
        id: 'frost-freeze',
        name: 'Frost Freeze',
        shortLabel: 'FREEZE',
        description: '20s auto-charge. Fires a glacial bolt that freezes a foe solid for 3s.',
        cooldownMs: 20000,
        chargeBased: true,
        durationMs: 3000,
        color: '#06b6d4',
        icon: 'freeze',
        targetType: 'direction',
      },
      {
        id: 'speed-crush',
        name: 'Speed Crush',
        shortLabel: 'CRUSH',
        description: 'Rocket forward at top speed, knocking back rivals on collision.',
        cooldownMs: 11500,
        durationMs: 1100,
        color: '#f97316',
        icon: 'crush',
        targetType: 'direction',
      },
    ],
    visual: {
      primaryColor: '#edf4fc',
      secondaryColor: '#6d9cd2',
      accentColor: '#93c5fd',
      skinTone: '#fceae0',
      hairColor: '#dbeafe',
      outlineColor: '#334e68',
      auraColor: '#bae6fd',
      hatColor: '#334e68',
      presentation: 'female',
      outfitStyle: 'aketi-base',
      customImageUrl: '/assets/aistudio/IMG-20261226-WA0094_ddf8a8a7.jpg',
      customImageFit: 'aketi-sheet',
    },
  },
  {
    id: 'jossy',
    name: 'Jossy',
    price: 2000,
    tier: 'paid',
    progressionOrder: 8,
    maxHp: 105,
    speedMultiplier: 1.04,
    ammoMax: 6,
    tagline: 'Braided explorer',
    abilities: [
      {
        id: 'portal-blast',
        name: 'Portal Blast',
        shortLabel: 'PORTAL',
        description: 'Pick any open spot on the arena to teleport and trigger a landing blast.',
        cooldownMs: 14000,
        durationMs: 600,
        color: '#a855f7',
        icon: 'portal',
        targetType: 'portal',
      },
      {
        id: 'jossy-visibility',
        name: 'Visibility (TBD)',
        shortLabel: 'SOON',
        description: 'Reserved slot for Jossy’s configurable visibility ability.',
        cooldownMs: 12000,
        color: '#94a3b8',
        icon: 'visibility',
        targetType: 'configurable',
        configurable: true,
      },
    ],
    visual: {
      primaryColor: '#dc2626',
      secondaryColor: '#d6b47c',
      accentColor: '#eab308',
      skinTone: '#9e6237',
      hairColor: '#1f1612',
      outlineColor: '#451a03',
      auraColor: '#c084fc',
      presentation: 'female',
      outfitStyle: 'explorer',
      hatColor: '#6b4226',
      backpackColor: '#7c4d2b',
      explorerGear: true,
      customImageUrl: '/assets/aistudio/IMG-20261226-WA0142_036bc9a9.jpg',
      customImageFit: 'contain',
      customImagePosition: '50% 14%',
    },
  },
  {
    id: 'sandy',
    name: 'Sandy',
    price: 2500,
    tier: 'paid',
    progressionOrder: 9,
    maxHp: 102,
    speedMultiplier: 1.07,
    ammoMax: 6,
    tagline: 'Illusion ice slider',
    abilities: [
      {
        id: 'snow-clone',
        name: 'Snow Clone',
        shortLabel: 'CLONE',
        description: 'Summon a temporary decoy clone that draws rival fire away.',
        cooldownMs: 14500,
        durationMs: 5500,
        color: '#c084fc',
        icon: 'clone',
        targetType: 'instant',
      },
      {
        id: 'ice-slide',
        name: 'Ice Slide',
        shortLabel: 'SLIDE',
        description: 'Glide swiftly along a low-friction ice trail to dodge hits.',
        cooldownMs: 8000,
        durationMs: 900,
        color: '#7dd3fc',
        icon: 'slide',
        targetType: 'direction',
      },
    ],
    visual: {
      primaryColor: '#d97706',
      secondaryColor: '#fef3c7',
      accentColor: '#38bdf8',
      skinTone: '#c68642',
      hairColor: '#78350f',
      outlineColor: '#451a03',
      auraColor: '#fde68a',
      presentation: 'female',
      outfitStyle: 'ninja-ice',
    },
  },
  {
    id: 'adepa-baby',
    name: 'Adepa Baby',
    price: 3000,
    tier: 'paid',
    progressionOrder: 10,
    maxHp: 130,
    speedMultiplier: 0.99,
    ammoMax: 6,
    tagline: 'Sturdy healing star',
    abilities: [
      {
        id: 'ice-shield',
        name: 'Ice Shield',
        shortLabel: 'SHIELD',
        description: 'Conjure a protective frost dome against incoming snowballs.',
        cooldownMs: 13000,
        durationMs: 4000,
        color: '#38bdf8',
        icon: 'shield',
        targetType: 'self',
      },
      {
        id: 'healing-snow',
        name: 'Healing Snow',
        shortLabel: 'HEAL',
        description: 'Shower yourself in warm sparkling snow that restores health gradually.',
        cooldownMs: 16000,
        durationMs: 4000,
        color: '#4ade80',
        icon: 'heal',
        targetType: 'self',
      },
      SHARED_SPECIAL_ABILITIES.lightning,
      SHARED_SPECIAL_ABILITIES.shootingBlast,
    ],
    visual: {
      primaryColor: '#eab308',
      secondaryColor: '#1f2937',
      accentColor: '#fde047',
      skinTone: '#b06d3c',
      hairColor: '#1f1612',
      outlineColor: '#422006',
      auraColor: '#fde047',
      presentation: 'female',
      outfitStyle: 'royal-baby',
      hasCrown: true,
      customImageUrl: '/assets/aistudio/Winking_Winter_Queen_in_the_Snow_10088f58.png',
      customImageFit: 'contain',
      customImagePosition: '50% 22%',
    },
  },
  {
    id: 'kweku-bonsam',
    name: 'Kweku Bonsam',
    price: 4000,
    tier: 'paid',
    progressionOrder: 11,
    maxHp: 115,
    speedMultiplier: 1.04,
    ammoMax: 6,
    tagline: 'Shadow portal trickster',
    abilities: [
      {
        id: 'dark-portal',
        name: 'Dark Portal',
        shortLabel: 'PORTAL',
        description: 'Choose any open spot to vanish and emerge from a dark rift.',
        cooldownMs: 14000,
        durationMs: 500,
        color: '#9333ea',
        icon: 'portal',
        targetType: 'portal',
      },
      {
        id: 'devils-curse',
        name: "Devil's Curse",
        shortLabel: 'CURSE',
        description: 'Mark the nearest rival with a curse that slows their movement.',
        cooldownMs: 12000,
        durationMs: 4200,
        color: '#ef4444',
        icon: 'curse',
        targetType: 'nearest_enemy',
      },
      SHARED_SPECIAL_ABILITIES.lightning,
      SHARED_SPECIAL_ABILITIES.targetDash,
    ],
    visual: {
      primaryColor: '#31103f',
      secondaryColor: '#7f1d1d',
      accentColor: '#f97316',
      skinTone: '#5a3123',
      hairColor: '#09090b',
      outlineColor: '#09090b',
      auraColor: '#ef4444',
      presentation: 'male',
      outfitStyle: 'devil',
      hasHorns: true,
      hasCape: true,
    },
  },
  {
    id: 'chris-force',
    name: 'Chris Force',
    price: 5000,
    tier: 'signature',
    progressionOrder: 12,
    maxHp: 125,
    speedMultiplier: 1.08,
    ammoMax: 7,
    tagline: 'Blazing arena legend',
    abilities: [
      {
        id: 'blazing-storm',
        name: 'Blazing Storm',
        shortLabel: 'STORM',
        description: 'Unleash a fiery snowstorm ring that damages and knocks back nearby foes.',
        cooldownMs: 15000,
        durationMs: 2800,
        color: '#f97316',
        icon: 'flame-storm',
        targetType: 'instant',
      },
      {
        id: 'fire-dash',
        name: 'Fire Dash',
        shortLabel: 'F-DASH',
        description: 'Burst forward at blazing speed leaving a sizzling flame trail.',
        cooldownMs: 9000,
        durationMs: 650,
        color: '#fbbf24',
        icon: 'fire-dash',
        targetType: 'direction',
      },
      {
        id: 'inferno-snowball',
        name: 'Inferno Snowball',
        shortLabel: 'INFERNO',
        description: 'Hurl a superheated snowball that explodes on impact.',
        cooldownMs: 10500,
        color: '#ef4444',
        icon: 'inferno',
        targetType: 'direction',
      },
      SHARED_SPECIAL_ABILITIES.lightning,
      SHARED_SPECIAL_ABILITIES.targetDash,
      SHARED_SPECIAL_ABILITIES.shootingBlast,
    ],
    visual: {
      primaryColor: '#dc2626',
      secondaryColor: '#111827',
      accentColor: '#fde047',
      skinTone: '#8d5524',
      hairColor: '#111827',
      outlineColor: '#431407',
      auraColor: '#fb923c',
      presentation: 'male',
      outfitStyle: 'blazing-hero',
      hasCape: true,
      hasFieryAura: true,
      customImageUrl: '/assets/aistudio/Flamebound_Chris_Force_Hero_7314941a.png',
      customImageFit: 'contain',
      customImagePosition: '50% 20%',
    },
  },
];

// Build unique ability lookup map so every character references canonical definitions without duplication
const ABILITY_POOL: Record<string, SnowballAbilityDef> = {
  [SHARED_SPECIAL_ABILITIES.lightning.id]: SHARED_SPECIAL_ABILITIES.lightning,
  [SHARED_SPECIAL_ABILITIES.targetDash.id]: SHARED_SPECIAL_ABILITIES.targetDash,
  [SHARED_SPECIAL_ABILITIES.shootingBlast.id]: SHARED_SPECIAL_ABILITIES.shootingBlast,
};
for (const ch of SNOWBALL_CHARACTERS) {
  for (const ab of ch.abilities) {
    if (!ABILITY_POOL[ab.id]) ABILITY_POOL[ab.id] = ab;
  }
}

const assignAdditionalAbilities = (characterId: string, extraAbilityIds: string[]) => {
  const ch = SNOWBALL_CHARACTERS.find((c) => c.id === characterId);
  if (!ch) return;
  const seen = new Set(ch.abilities.map((a) => a.id));
  for (const id of extraAbilityIds) {
    const ab = ABILITY_POOL[id];
    if (!ab || seen.has(id)) continue;
    seen.add(id);
    ch.abilities.push(ab);
  }
};

// Requested exact ability counts (originals preserved first):
// Eddie: 4 (snowquake, ice-barrage + 2)
assignAdditionalAbilities('eddie', ['target-dash', 'shooting-blast']);
// Eva: 5 (snowstorm, double-strike + 3)
assignAdditionalAbilities('eva', ['triple-snowball', 'ice-slide', 'shooting-blast']);
// Lani: 5 (snow-trap, frost-shield + 3)
assignAdditionalAbilities('lani', ['healing-snow', 'crystal-burst', 'lightning-strike']);
// Aketi: 7 (frost-freeze, speed-crush + 5)
assignAdditionalAbilities('aketi', ['blizzard', 'ice-crown', 'frost-wings', 'ice-slide', 'shooting-blast']);
// Jossy: 7 (portal-blast, jossy-visibility + 5)
assignAdditionalAbilities('jossy', ['target-dash', 'lightning-strike', 'snow-trap', 'crystal-burst', 'shooting-blast']);
// Sandy: 8 (snow-clone, ice-slide + 6)
assignAdditionalAbilities('sandy', ['bee-dash', 'triple-snowball', 'double-strike', 'target-dash', 'shooting-blast', 'frost-wings']);
// Adepa Baby: 8 (ice-shield, healing-snow, lightning-strike, shooting-blast + 4)
assignAdditionalAbilities('adepa-baby', ['blizzard', 'ice-crown', 'crystal-burst', 'target-dash']);
// Kweku Bonsam: 9 (dark-portal, devils-curse, lightning-strike, target-dash + 5)
assignAdditionalAbilities('kweku-bonsam', ['blazing-storm', 'fire-dash', 'inferno-snowball', 'shooting-blast', 'snow-clone']);

// Grant Chris Force EVERY unique playable skill in the game!
const chrisForce = SNOWBALL_CHARACTERS.find((c) => c.id === 'chris-force');
if (chrisForce) {
  const seen = new Set<string>(chrisForce.abilities.map((a) => a.id));
  const combined: SnowballAbilityDef[] = [...chrisForce.abilities];
  for (const ch of SNOWBALL_CHARACTERS) {
    if (ch.id === 'chris-force') continue;
    for (const ab of ch.abilities) {
      if (ab.configurable || seen.has(ab.id)) continue;
      seen.add(ab.id);
      combined.push(ab);
    }
  }
  chrisForce.abilities = combined;
}

export const SNOWBALL_CHARACTER_BY_ID: Record<string, SnowballCharacterDef> = Object.fromEntries(
  SNOWBALL_CHARACTERS.map((char) => [char.id, char])
);

export const VALID_SNOWBALL_CHARACTER_IDS = new Set(SNOWBALL_CHARACTERS.map((c) => c.id));

export function getSnowballCharacter(id?: string | null): SnowballCharacterDef {
  if (id && SNOWBALL_CHARACTER_BY_ID[id]) return SNOWBALL_CHARACTER_BY_ID[id];
  return SNOWBALL_CHARACTERS[0];
}
