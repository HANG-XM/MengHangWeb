import assert from 'node:assert/strict';
import test from 'node:test';

import {
  POOL_MAX,
  POOL_MIN,
  WHEEL_CONFIG,
  calcByBudget,
  calcByDraws,
  calcByTarget,
  costForDraws,
  claimCooldownRemaining,
  claimPoints,
  createWallet,
  creditPoints,
  normalizeWeights,
  poolPercentOf,
  poolValueAt,
  prizePoints,
  spendPoints,
  weightedPick,
} from '../src/lib/wheel.mjs';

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

test('卡池值始终落在 200000–400000', () => {
  const stamps = [0, 1, 1000, 60_000, 1_700_000_000_000, -5000];
  const phases = [0, 1.2, -3.7, Math.PI * 2, 12.5];
  for (const stamp of stamps) {
    for (const phase of phases) {
      const value = poolValueAt(stamp, phase);
      assert.ok(value >= POOL_MIN && value <= POOL_MAX, `${stamp}/${phase} → ${value}`);
      assert.equal(Number.isInteger(value), true);
    }
  }
});

test('百分比奖品金额按抽卡瞬间卡池计算', () => {
  assert.equal(prizePoints('20%奖池点券', 300000), 60000);
  assert.equal(prizePoints('100%奖池点券', 300000), 300000);
  assert.equal(prizePoints('10%奖池点券', 336851), 33685);
  assert.equal(prizePoints('白金币×1000', 300000), null);
});

test('百分比识别不依赖写死的奖品名', () => {
  assert.equal(poolPercentOf('35.5%奖池点券'), 35.5);
  assert.equal(poolPercentOf('幸运币×20'), null);
});

test('权重按概率归一化，固定随机值命中预期奖品', () => {
  const weights = normalizeWeights(items);
  assert.ok(Math.abs(weights.reduce((sum, w) => sum + w, 0) - 1) < 1e-9);

  // 0.0005% 对应区间极小，取 0 必中第一项
  assert.equal(weightedPick(items, 0), 0);
  // 最后一项占 31.3895%，权重最大区间 0.686105..1
  assert.equal(weightedPick(items, 0.9999), 9);
  // 累计到「白金币×1000」结束处为 46.6105%，此值落在「幸运币×20」区间
  assert.equal(weightedPick(items, 0.686104), 8);
  assert.equal(weightedPick(items, 0.4), 7);
});

test('概率合计不为 100 时仍可按总概率归一化', () => {
  const uneven = [
    { name: 'A', probabilityPercent: 50 },
    { name: 'B', probabilityPercent: 25 },
  ];
  assert.deepEqual(normalizeWeights(uneven), [2 / 3, 1 / 3]);
  assert.equal(weightedPick(uneven, 0.1), 0);
  assert.equal(weightedPick(uneven, 0.9), 1);
});

test('期望幸运币与命中率由概率表推出', () => {
  const expected = items.reduce((sum, item) => {
    const matched = item.name.match(/幸运币\s*[×xX*]\s*(\d+(?:\.\d+)?)/);
    return sum + (matched ? Number(matched[1]) * (item.probabilityPercent / 100) : 0);
  }, 0);
  const hit = items.reduce(
    (sum, item) => sum + (item.name.includes('幸运币') ? item.probabilityPercent : 0),
    0,
  );
  assert.ok(Math.abs(expected - 12.65) < 1e-9);
  assert.ok(Math.abs(hit - 27.5) < 1e-9);
});

/* ---------------------------------- 钱包 --------------------------------- */

test('钱包：初始、领取、冷却、上限', () => {
  let wallet = createWallet();
  assert.equal(wallet.balance, 3000);

  const first = claimPoints(wallet, 10_000_000);
  assert.equal(first.ok, true);
  assert.equal(first.wallet.balance, 23000);
  wallet = first.wallet;

  const during = claimPoints(wallet, 10_000_000 + 30_000);
  assert.equal(during.ok, false);
  assert.equal(during.reason, 'cooldown');
  assert.equal(claimCooldownRemaining(wallet, 10_000_000 + 30_000), 30_000);

  const after = claimPoints(wallet, 10_000_000 + WHEEL_CONFIG.claimCooldownMs);
  assert.equal(after.ok, true);
  assert.equal(after.wallet.balance, 43000);

  const capped = claimPoints({ balance: 990000, lastClaimAt: 0, spent: 0 }, 10_000_000);
  assert.equal(capped.ok, true);
  assert.equal(capped.wallet.balance, WHEEL_CONFIG.maxPoints);

  const atCap = claimPoints({ balance: WHEEL_CONFIG.maxPoints, lastClaimAt: 0, spent: 0 }, 10_000_000);
  assert.equal(atCap.ok, false);
  assert.equal(atCap.reason, 'cap');
});

test('钱包：单抽扣 300、十连扣 3000，余额不足不扣', () => {
  let wallet = createWallet();

  const single = spendPoints(wallet, WHEEL_CONFIG.singleCost);
  assert.equal(single.ok, true);
  assert.equal(single.wallet.balance, 2700);
  assert.equal(single.wallet.spent, 300);
  wallet = single.wallet;

  const ten = spendPoints(wallet, WHEEL_CONFIG.tenCost);
  assert.equal(ten.ok, false, '2700 点券不足以十连');
  assert.equal(ten.wallet.balance, 2700);

  const enough = spendPoints({ balance: 3000, lastClaimAt: 0, spent: 0 }, WHEEL_CONFIG.tenCost);
  assert.equal(enough.ok, true);
  assert.equal(enough.wallet.balance, 0);
  assert.equal(enough.wallet.spent, 3000);
});

test('钱包：中奖点券完整入账，不改变 spent 与冷却起点', () => {
  const wallet = { balance: 3000, lastClaimAt: 1234, spent: 600 };
  const credited = creditPoints(wallet, 60000);
  assert.equal(credited.balance, 63000);
  assert.equal(credited.spent, 600);
  assert.equal(credited.lastClaimAt, 1234);
  // 不修改传入对象
  assert.equal(wallet.balance, 3000);

  // 多次累加正常
  let runningWallet = createWallet();
  runningWallet = creditPoints(runningWallet, 1000);
  runningWallet = creditPoints(runningWallet, 2500);
  assert.equal(runningWallet.balance, 6500);
  assert.equal(runningWallet.spent, 0);

  // 中奖入账不受领取上限截断
  const overCap = creditPoints({ balance: 990000, lastClaimAt: 0, spent: 0 }, 60000);
  assert.equal(overCap.balance, 1050000);
  assert.equal(claimPoints(overCap, 10_000_000).reason, 'cap');
});

test('钱包：非法入账金额不产生 NaN', () => {
  const wallet = { balance: 3000, lastClaimAt: 0, spent: 300 };
  for (const amount of [Number.NaN, Infinity, -100, null, undefined, '600']) {
    const next = creditPoints(wallet, amount);
    assert.equal(next.balance, 3000, `金额 ${String(amount)} 不应改变余额`);
    assert.equal(Number.isFinite(next.balance), true);
    assert.equal(next.spent, 300);
  }
  assert.equal(creditPoints(null, 100), null);
});

/* --------------------------------- 计算器 -------------------------------- */

test('A. 按抽数：10 抽花费 2550（含每日免费+优惠），期望 126.5，至少一次约 95.99%', () => {
  const result = calcByDraws(10, 12.65, 27.5);
  assert.equal(result.cost, 2550);
  assert.equal(result.expectedCoins, 126.5);
  assert.equal(result.atLeastOncePct, 95.99);
});

test('B. 目标 1265 幸运币 → 约 100 抽 / 29550 点券（含每日免费+优惠）', () => {
  const result = calcByTarget(1265, 12.65);
  assert.equal(result.draws, 100);
  assert.equal(result.cost, 29550);
});

test('C. 预算 30000 → 101 抽、余额 150、期望 1277.65（先扣每日免费+优惠）', () => {
  const result = calcByBudget(30000, 12.65);
  assert.equal(result.draws, 101);
  assert.equal(result.remainder, 150);
  assert.equal(result.expectedCoins, 1277.65);
});

test('每日福利花费：免费 / 优惠 / 常规分段计费', () => {
  assert.equal(costForDraws(0), 0);
  assert.equal(costForDraws(1), 0); // 1 次免费
  assert.equal(costForDraws(2), 150); // 免费 + 1 次优惠
  assert.equal(costForDraws(3), 450); // 免费 + 优惠 + 1 次常规
  assert.equal(costForDraws(10), 2550); // 0 + 150 + 8×300
  assert.equal(costForDraws(100), 29550); // 0 + 150 + 98×300
});

test('预算不足优惠价时仍有 1 次免费抽', () => {
  assert.equal(calcByBudget(0, 12.65).draws, 1);
  assert.equal(calcByBudget(0, 12.65).remainder, 0);
  assert.equal(calcByBudget(149, 12.65).draws, 1); // 不足以优惠
  assert.equal(calcByBudget(150, 12.65).draws, 2); // 刚好优惠
});

test('非法输入不产生 Infinity / NaN', () => {
  assert.equal(Number.isFinite(calcByDraws(0, 12.65, 27.5).atLeastOncePct), true);
  assert.equal(calcByTarget(100, 0).draws, 0);
  // 负预算按 0 处理，仍可获得 1 次每日免费抽
  assert.equal(calcByBudget(-100, 12.65).draws, 1);
});

test('关闭每日福利：全部按单抽 300 计费', () => {
  assert.equal(costForDraws(10, false), 3000);
  assert.equal(costForDraws(0, false), 0);
  assert.equal(calcByDraws(10, 12.65, 27.5, false).cost, 3000);
  assert.equal(calcByTarget(1265, 12.65, false).cost, 30000); // 100 抽 × 300
  const budget = calcByBudget(30000, 12.65, false);
  assert.equal(budget.draws, 100);
  assert.equal(budget.remainder, 0);
  assert.equal(budget.expectedCoins, 1265);
});

test('每日福利随天数放大：7 天 = 7 次免费 + 7 次优惠', () => {
  assert.equal(costForDraws(5, true, 7), 0); // 全部免费
  assert.equal(costForDraws(10, true, 7), 450); // 7 免费 + 3 优惠
  assert.equal(costForDraws(14, true, 7), 1050); // 7 免费 + 7 优惠
  assert.equal(costForDraws(20, true, 7), 2850); // 7 免费 + 7 优惠 + 6 常规
  assert.equal(costForDraws(10, true, 1), 2550); // 默认单日口径不变
});

test('天数越界 clamp 到 [0, 7]', () => {
  assert.equal(costForDraws(20, true, 99), 2850); // 超过 7 按 7 计
  assert.equal(costForDraws(20, true, -3), 6000); // 负数天数 = 无福利
  assert.equal(costForDraws(20, true, 0), 6000);
});

test('预算按天数折算：优惠次数受预算与天数双重限制', () => {
  // 7 天：预算 450 = 7 免费 + 3 优惠 = 10 抽，余 0
  assert.equal(calcByBudget(450, 12.65, true, 7).draws, 10);
  assert.equal(calcByBudget(450, 12.65, true, 7).remainder, 0);
  // 预算 100：仅 7 次免费，余 100
  assert.equal(calcByBudget(100, 12.65, true, 7).draws, 7);
  assert.equal(calcByBudget(100, 12.65, true, 7).remainder, 100);
});