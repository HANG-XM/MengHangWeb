/**
 * 道具卡升级消耗计算（纯函数，页面与 node:test 共用）。
 * 口径：只累计「当前等级之后、目标等级之前（含目标）」的等级行，
 * 当前等级自身的消耗不计入；1 级「新卡直购」没有数字消耗，自然不参与。
 */

/**
 * @param {{ levels: { level: number | null, universalShards: number | null, coins: number | null }[] }} kind
 * @param {number} currentLevel
 * @param {number} targetLevel
 * @returns {{ totalUniversalShards: number, totalCoins: number, steps: number, includedLevels: number[], missingLevels: number[], hasMissingCost: boolean, missingUniversalShards: boolean, missingCoins: boolean } | null}
 */
export function sumUpgradeCost(kind, currentLevel, targetLevel) {
  if (!kind || !Array.isArray(kind.levels)) return null;
  if (!Number.isInteger(currentLevel) || !Number.isInteger(targetLevel)) return null;
  if (currentLevel < 1) return null;
  if (targetLevel <= currentLevel) return null;

  const levels = kind.levels.filter((item) => typeof item.level === 'number' && Number.isFinite(item.level));
  if (levels.length === 0) return null;

  const maxLevel = Math.max(...levels.map((item) => item.level));
  if (targetLevel > maxLevel) return null;

  // 期望覆盖 currentLevel + 1 … targetLevel 的每一级；中间断档不能静默跳过
  const available = new Set(levels.map((item) => item.level));
  const missingLevels = [];
  for (let level = currentLevel + 1; level <= targetLevel; level += 1) {
    if (!available.has(level)) missingLevels.push(level);
  }

  const included = levels
    .filter((item) => item.level > currentLevel && item.level <= targetLevel)
    .sort((a, b) => a.level - b.level);

  let totalUniversalShards = 0;
  let totalCoins = 0;
  let missingUniversalShards = false;
  let missingCoins = false;

  for (const item of included) {
    if (typeof item.universalShards === 'number' && Number.isFinite(item.universalShards)) {
      totalUniversalShards += item.universalShards;
    } else {
      missingUniversalShards = true;
    }
    if (typeof item.coins === 'number' && Number.isFinite(item.coins)) {
      totalCoins += item.coins;
    } else {
      missingCoins = true;
    }
  }

  if (!Number.isFinite(totalUniversalShards) || !Number.isFinite(totalCoins)) return null;

  return {
    totalUniversalShards,
    totalCoins,
    steps: included.length,
    includedLevels: included.map((item) => item.level),
    missingLevels,
    hasMissingCost: missingUniversalShards || missingCoins || missingLevels.length > 0,
    missingUniversalShards,
    missingCoins,
  };
}