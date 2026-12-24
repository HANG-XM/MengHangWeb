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

export function calcByDraws(
  draws: number,
  expectedPerDraw: number,
  hitPercent: number,
): { cost: number; expectedCoins: number; atLeastOncePct: number };
export function calcByTarget(
  target: number,
  expectedPerDraw: number,
): { draws: number; cost: number };
export function calcByBudget(
  budget: number,
  expectedPerDraw: number,
): { draws: number; remainder: number; expectedCoins: number };