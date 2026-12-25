import type { CardKind } from './types';

export interface UpgradeCost {
  totalUniversalShards: number;
  totalCoins: number;
  steps: number;
  includedLevels: number[];
  hasMissingCost: boolean;
  missingUniversalShards: boolean;
  missingCoins: boolean;
}

export function sumUpgradeCost(
  kind: CardKind,
  currentLevel: number,
  targetLevel: number,
): UpgradeCost | null;