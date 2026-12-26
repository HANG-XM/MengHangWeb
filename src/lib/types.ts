export interface DataWarning {
  code: string;
  message: string;
  sheet?: string;
  row?: number;
}

export interface WeeklyRecord {
  season: string;
  year: number | null;
  half: string | null;
  week: number | null;
  weekLabel: string;
  dateRange: string;
  startDate: string | null;
  endDate: string | null;
  rank: number | null;
  type: string | null;
  reward: string | null;
  rewardPending: boolean;
  needsReview: boolean;
  issues: string[];
  sourceRow: number;
}

export interface MonthlyRecord {
  year: number | null;
  month: number | null;
  monthLabel: string;
  rank: number | null;
  type: string | null;
  reward: string | null;
  rewardPending: boolean;
  needsReview: boolean;
  issues: string[];
  sourceRow: number;
}

export interface RewardMember {
  name: string;
  idMasked: string | null;
  reward: string | null;
  needsReview: boolean;
  sourceRow: number;
}

export interface RewardGroup {
  key: string;
  year: number | null;
  week: number | null;
  weekLabel: string;
  needsReview: boolean;
  members: RewardMember[];
}

export interface LeaderRecord {
  position: string;
  name: string;
  idMasked: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  tenureDays: number | null;
  isCurrent: boolean;
  needsReview: boolean;
  issues: string[];
  sourceRow: number;
}

export interface CardLevel {
  level: number | null;
  levelLabel: string;
  shards: number | null;
  shardsText: string | null;
  universalShards: number | null;
  universalShardsText: string | null;
  coins: number | null;
  coinsText: string | null;
  pending: boolean;
}

export interface CardTotals {
  shards: number | null;
  universalShards: number | null;
  coins: number | null;
}

export interface CardKind {
  key: string;
  name: string;
  levels: CardLevel[];
  totals: CardTotals;
  totalsComputed: CardTotals;
  totalsSource: 'sheet' | 'computed';
  totalsMismatch: boolean;
  countedLevelRange: string | null;
  note: string | null;
}

export interface CardCatalogGroup {
  name: string;
  cards: string[];
}

export interface ClanMeta {
  sourceFile: string;
  generatedAt: string;
  counts: {
    weekly: number;
    monthly: number;
    rewardGroups: number;
    rewardMembers: number;
    leadersCurrent: number;
    leadersHistory: number;
    cardKinds: number;
    cardLevels: number;
    cardCatalogCards: number;
    wheelItems: number;
  };
  warnings: DataWarning[];
}

export interface WheelItem {
  name: string;
  probabilityPercent: number;
}

export interface WheelData {
  sheet: string;
  items: WheelItem[];
  totalProbabilityPercent: number;
  expectedLuckyCoinsPerDraw: number;
  luckyCoinHitPercent: number;
}

export interface ClanData {
  meta: ClanMeta;
  weekly: WeeklyRecord[];
  monthly: MonthlyRecord[];
  rewardGroups: RewardGroup[];
  leaders: {
    current: LeaderRecord[];
    history: LeaderRecord[];
  };
  cards: CardKind[];
  cardCatalog: CardCatalogGroup[];
  wheel: WheelData;
}