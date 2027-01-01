export interface WheelItemLike {
  name: string;
  probabilityPercent: number;
}

export interface WheelWallet {
  balance: number;
  lastClaimAt: number;
  spent: number;
}

export type ClaimReason = 'cooldown' | 'cap' | null;

export const POOL_MIN: number;
export const POOL_MAX: number;

export const WHEEL_CONFIG: {
  readonly initialPoints: number;
  readonly claimAmount: number;
  readonly claimCooldownMs: number;
  readonly maxPoints: number;
  readonly singleCost: number;
  readonly tenCost: number;
};

export function poolValueAt(timestampMs: number, phase?: number): number;
export function poolPercentOf(name: string): number | null;
export function prizePoints(name: string, poolValue: number): number | null;
export function normalizeWeights(items: WheelItemLike[]): number[];
export function weightedPick(items: WheelItemLike[], randomValue: number): number;
export function secureRandom(): number;

export function createWallet(): WheelWallet;
export function claimCooldownRemaining(wallet: WheelWallet, now: number): number;
export function claimPoints(
  wallet: WheelWallet,
  now: number,
): { wallet: WheelWallet; ok: boolean; reason: ClaimReason };
export function spendPoints(wallet: WheelWallet, cost: number): { wallet: WheelWallet; ok: boolean };
/** 中奖入账：余额完整累加、spent 不变；金额非法时返回原值副本 */
export function creditPoints(wallet: WheelWallet, amount: number): WheelWallet;

export const DAILY_BENEFITS: {
  readonly freeDraws: number;
  readonly discountDraws: number;
  readonly discountCost: number;
};
export const BENEFIT_MAX_DAYS: number;
export function costForDraws(draws: number, includeBenefit?: boolean, days?: number): number;
export function calcByDraws(
  draws: number,
  expectedPerDraw: number,
  hitPercent: number,
  includeBenefit?: boolean,
  days?: number,
): { cost: number; expectedCoins: number; atLeastOncePct: number };
export function calcByTarget(
  target: number,
  expectedPerDraw: number,
  includeBenefit?: boolean,
  days?: number,
): { draws: number; cost: number };
export function calcByBudget(
  budget: number,
  expectedPerDraw: number,
  includeBenefit?: boolean,
  days?: number,
): { draws: number; remainder: number; expectedCoins: number };