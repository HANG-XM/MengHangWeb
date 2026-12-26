import type { CardKind } from './types';

export interface UpgradeCost {
  totalUniversalShards: number;
  totalCoins: number;
  steps: number;
  includedLevels: number[];
  /** 期望区间内缺失数据的等级（如源表缺 3 级） */
  missingLevels: number[];
  hasMissingCost: boolean;
  missingUniversalShards: boolean;
  missingCoins: boolean;
}

export function sumUpgradeCost(
  kind: CardKind,
  currentLevel: number,
  targetLevel: number,
): UpgradeCost | null;