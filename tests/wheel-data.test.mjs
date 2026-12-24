import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { parseLuckyCoins, parseProbability, summarizeWheel } from '../scripts/build-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(await readFile(path.join(ROOT, 'src', 'data', 'clan.generated.json'), 'utf8'));

const items = [
  { name: '100%奖池点券', probabilityPercent: 0.0005 },
  { name: '20%奖池点券', probabilityPercent: 0.01 },
  { name: '10%奖池点券', probabilityPercent: 0.1 },
  { name: '幸运币×150', probabilityPercent: 5.5 },
  { name: '稀有涂鸦(3天)', probabilityPercent: 7 },
  { name: '道具卡皮肤(3天)', probabilityPercent: 6 },
  { name: '传说幸运卡×1', probabilityPercent: 8 },
  { name: '白金币×1000', probabilityPercent: 20 },
  { name: '幸运币×20', probabilityPercent: 22 },
  { name: '随机道具卡×20', probabilityPercent: 31.3895 },
];

test('幸运币数量解析兼容多种乘号写法', () => {
  assert.equal(parseLuckyCoins('幸运币×150'), 150);
  assert.equal(parseLuckyCoins('幸运币x20'), 20);
  assert.equal(parseLuckyCoins('幸运币X20'), 20);
  assert.equal(parseLuckyCoins('幸运币*20'), 20);
  assert.equal(parseLuckyCoins('幸运币 X 20'), 20);
  assert.equal(parseLuckyCoins('白金币×1000'), null);
});

test('概率解析同时兼容数值与带 % 的文本', () => {
  assert.equal(parseProbability(5.5), 5.5);
  assert.equal(parseProbability('5.5%'), 5.5);
  assert.equal(parseProbability('5.5％'), 5.5);
  assert.equal(parseProbability(' 20 % '), 20);
  assert.equal(parseProbability('0.0005%'), 0.0005);
  assert.equal(parseProbability('31.3895%'), 31.3895);
  assert.equal(Number.isNaN(parseProbability('—')), true);
  assert.equal(Number.isNaN(parseProbability(null)), true);
});

test('期望幸运币与命中率由概率表算出', () => {
  const summary = summarizeWheel(items);
  assert.equal(summary.totalProbabilityPercent, 100);
  assert.ok(Math.abs(summary.expectedLuckyCoinsPerDraw - 12.65) < 1e-9);
  assert.ok(Math.abs(summary.luckyCoinHitPercent - 27.5) < 1e-9);
});

test('概率合计不为 100 时按总概率缩放后仍可计算', () => {
  const summary = summarizeWheel([
    { name: '幸运币×10', probabilityPercent: 25 },
    { name: '白金币×1000', probabilityPercent: 25 },
  ]);
  assert.equal(summary.totalProbabilityPercent, 50);
  // 归一化后幸运币占 50%，期望值 10 × 50%
  assert.ok(Math.abs(summary.expectedLuckyCoinsPerDraw - 5) < 1e-9);
  assert.ok(Math.abs(summary.luckyCoinHitPercent - 50) < 1e-9);
});

test('生成的 wheel 数据完整', () => {
  assert.equal(data.wheel.sheet, '大转盘概率');
  assert.equal(data.wheel.items.length, 10);
  assert.equal(data.wheel.totalProbabilityPercent, 100);
  assert.ok(Math.abs(data.wheel.expectedLuckyCoinsPerDraw - 12.65) < 1e-9);
  assert.ok(Math.abs(data.wheel.luckyCoinHitPercent - 27.5) < 1e-9);
  assert.ok(
    data.wheel.items.some((item) => item.name.startsWith('10%')),
    '缺少 10% 奖池点券',
  );
});

test('wheel 数据不含完整成员 ID', () => {
  assert.equal((JSON.stringify(data.wheel).match(/\d{8,}/g) ?? []).length, 0);
});