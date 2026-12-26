import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { sumUpgradeCost } from '../src/lib/card-upgrade.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(await readFile(path.join(ROOT, 'src', 'data', 'clan.generated.json'), 'utf8'));

const kindOf = (key) => data.cards.find((kind) => kind.key === key);

const cost = (key, currentLevel, targetLevel) => {
  const result = sumUpgradeCost(kindOf(key), currentLevel, targetLevel);
  assert.ok(result, `${key} ${currentLevel}→${targetLevel} 不应返回 null`);
  return result;
};

test('蓝卡 2 → 4 只累计 3、4 级', () => {
  const result = cost('kind-2', 2, 4);
  assert.equal(result.totalUniversalShards, 800);
  assert.equal(result.totalCoins, 2600);
  assert.deepEqual(result.includedLevels, [3, 4]);
  assert.equal(result.steps, 2);
  assert.equal(result.hasMissingCost, false);
});

test('蓝卡从 1 级起算包含 2～目标等级', () => {
  const upTo4 = cost('kind-2', 1, 4);
  assert.equal(upTo4.totalUniversalShards, 880);
  assert.equal(upTo4.totalCoins, 2900);
  assert.deepEqual(upTo4.includedLevels, [2, 3, 4]);

  const upTo2 = cost('kind-2', 1, 2);
  assert.equal(upTo2.totalUniversalShards, 80);
  assert.equal(upTo2.totalCoins, 300);
  assert.deepEqual(upTo2.includedLevels, [2]);
  assert.equal(upTo2.steps, 1);
});

test('白卡与紫卡 2 → 4 的消耗', () => {
  const white = cost('kind-1', 2, 4);
  assert.equal(white.totalUniversalShards, 240);
  assert.equal(white.totalCoins, 600);

  const purple = cost('kind-3', 2, 4);
  assert.equal(purple.totalUniversalShards, 960);
  assert.equal(purple.totalCoins, 2400);
});

test('1 → 最高等级与页面总计一致', () => {
  for (const kind of data.cards) {
    const maxLevel = Math.max(...kind.levels.map((level) => level.level));
    const result = cost(kind.key, 1, maxLevel);
    assert.equal(result.totalUniversalShards, kind.totals.universalShards, `${kind.name} 万能碎片不一致`);
    assert.equal(result.totalCoins, kind.totals.coins, `${kind.name} 白金币不一致`);
    assert.equal(result.includedLevels[0], 2, `${kind.name} 不应包含 1 级新卡直购`);
  }
});

test('非法区间返回 null', () => {
  assert.equal(sumUpgradeCost(kindOf('kind-2'), 4, 2), null);
  assert.equal(sumUpgradeCost(kindOf('kind-2'), 2, 2), null);
  assert.equal(sumUpgradeCost(kindOf('kind-2'), 1, 99), null);
  assert.equal(sumUpgradeCost(kindOf('kind-2'), 1.5, 4), null);
  assert.equal(sumUpgradeCost(kindOf('kind-2'), 1, 4.5), null);
  assert.equal(sumUpgradeCost(null, 1, 2), null);
  assert.equal(sumUpgradeCost({ levels: [] }, 1, 2), null);
  // 当前等级不能低于 1 级
  assert.equal(sumUpgradeCost(kindOf('kind-2'), 0, 2), null);
  assert.equal(sumUpgradeCost(kindOf('kind-2'), -1, 2), null);
});

test('中间等级缺失时标记 missingLevels，不用断档掩盖合计', () => {
  const kind = {
    levels: [
      { level: 1, universalShards: null, coins: null },
      { level: 2, universalShards: 100, coins: 200 },
      { level: 4, universalShards: 400, coins: 800 },
    ],
  };
  const result = sumUpgradeCost(kind, 1, 4);
  assert.ok(result);
  assert.deepEqual(result.missingLevels, [3]);
  assert.equal(result.hasMissingCost, true);
  assert.deepEqual(result.includedLevels, [2, 4]);
  // 已有等级仍可计算，且不出现 NaN
  assert.equal(result.totalUniversalShards, 500);
  assert.equal(result.totalCoins, 1000);
  assert.ok(Number.isFinite(result.totalUniversalShards));
  assert.ok(Number.isFinite(result.totalCoins));
});

test('等级完整时 missingLevels 为空', () => {
  const kind = {
    levels: [
      { level: 1, universalShards: null, coins: null },
      { level: 2, universalShards: 80, coins: 300 },
      { level: 3, universalShards: 160, coins: 600 },
      { level: 4, universalShards: 640, coins: 2000 },
    ],
  };
  const result = sumUpgradeCost(kind, 2, 4);
  assert.ok(result);
  assert.deepEqual(result.missingLevels, []);
  assert.equal(result.hasMissingCost, false);

  for (const kindOfData of data.cards) {
    const maxLevel = Math.max(...kindOfData.levels.map((level) => level.level));
    const full = sumUpgradeCost(kindOfData, 1, maxLevel);
    assert.ok(full);
    assert.deepEqual(full.missingLevels, [], `${kindOfData.name} 存在缺失等级`);
  }
});

test('缺失数值不产生 NaN，只标记待核对', () => {
  const kind = {
    levels: [
      { level: 1, universalShards: null, coins: null },
      { level: 2, universalShards: 100, coins: 200 },
      { level: 3, universalShards: null, coins: 400 },
      { level: 4, universalShards: 300, coins: null },
    ],
  };
  const result = sumUpgradeCost(kind, 1, 4);
  assert.ok(result);
  assert.equal(result.hasMissingCost, true);
  assert.equal(result.missingUniversalShards, true);
  assert.equal(result.missingCoins, true);
  assert.equal(result.totalUniversalShards, 400);
  assert.equal(result.totalCoins, 600);
  assert.ok(Number.isFinite(result.totalUniversalShards));
  assert.ok(Number.isFinite(result.totalCoins));
  assert.equal(Number.isNaN(result.totalUniversalShards), false);
  assert.equal(Number.isNaN(result.totalCoins), false);
});

test('只有单项缺失时只标记对应指标', () => {
  const kind = {
    levels: [
      { level: 1, universalShards: 0, coins: 0 },
      { level: 2, universalShards: 120, coins: null },
    ],
  };
  const result = sumUpgradeCost(kind, 1, 2);
  assert.ok(result);
  assert.equal(result.hasMissingCost, true);
  assert.equal(result.missingUniversalShards, false);
  assert.equal(result.missingCoins, true);
  assert.equal(result.totalUniversalShards, 120);
  assert.equal(result.totalCoins, 0);
});

test('全部缺失时合计为 0 而不是 NaN', () => {
  const kind = {
    levels: [
      { level: 1, universalShards: 0, coins: 0 },
      { level: 2, universalShards: null, coins: null },
    ],
  };
  const result = sumUpgradeCost(kind, 1, 2);
  assert.ok(result);
  assert.equal(result.hasMissingCost, true);
  assert.equal(result.totalUniversalShards, 0);
  assert.equal(result.totalCoins, 0);
});

