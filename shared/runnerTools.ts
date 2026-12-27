export type RunnerToolId =
  | 'bare-hands'
  | 'wooden-spoon'
  | 'calabash'
  | 'kente-fan'
  | 'golden-drumstick'
  | 'festive-spear';

export interface RunnerToolDef {
  id: RunnerToolId;
  name: string;
  price: number;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  /** Subtle gameplay perk shown in shop & respected cleanly during runs. */
  coinBonusPct: number;
}

export const RUNNER_TOOLS: RunnerToolDef[] = [
  {
    id: 'bare-hands',
    name: 'Quick Hands',
    price: 0,
    tagline: 'Light starter stride',
    primaryColor: '#e2e8f0',
    accentColor: '#38bdf8',
    coinBonusPct: 0,
  },
  {
    id: 'wooden-spoon',
    name: 'Banku Ladle',
    price: 150,
    tagline: 'Festive wooden spoon',
    primaryColor: '#92400e',
    accentColor: '#f59e0b',
    coinBonusPct: 5,
  },
  {
    id: 'calabash',
    name: 'Holiday Calabash',
    price: 300,
    tagline: 'Painted gourd shaker',
    primaryColor: '#c2410c',
    accentColor: '#fde047',
    coinBonusPct: 10,
  },
  {
    id: 'kente-fan',
    name: 'Kente Fan',
    price: 500,
    tagline: 'Royal woven breeze fan',
    primaryColor: '#16a34a',
    accentColor: '#eab308',
    coinBonusPct: 15,
  },
  {
    id: 'golden-drumstick',
    name: 'Golden Drumstick',
    price: 750,
    tagline: 'Shining feast beater',
    primaryColor: '#f59e0b',
    accentColor: '#fef08a',
    coinBonusPct: 20,
  },
  {
    id: 'festive-spear',
    name: 'Starlight Staff',
    price: 1100,
    tagline: 'Coastal celebration staff',
    primaryColor: '#2563eb',
    accentColor: '#fbbf24',
    coinBonusPct: 25,
  },
];

export const RUNNER_TOOL_BY_ID: Record<string, RunnerToolDef> = Object.fromEntries(
  RUNNER_TOOLS.map((tool) => [tool.id, tool])
);

export const VALID_RUNNER_TOOL_IDS = new Set(RUNNER_TOOLS.map((t) => t.id));

export function getRunnerTool(id?: string | null): RunnerToolDef {
  if (id && RUNNER_TOOL_BY_ID[id]) return RUNNER_TOOL_BY_ID[id];
  return RUNNER_TOOLS[0];
}
