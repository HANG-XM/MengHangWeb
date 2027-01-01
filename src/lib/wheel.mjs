/**
 * 大转盘的纯计算逻辑：卡池、权重抽取、虚拟点券钱包、幸运币计算。
 * 用 .mjs + .d.ts 形式，页面（TypeScript）与 node:test 共用同一份实现。
 */

export const POOL_MIN = 200000;
export const POOL_MAX = 400000;

export const WHEEL_CONFIG = {
  initialPoints: 3000,
  claimAmount: 20000,
  claimCooldownMs: 60000,
  maxPoints: 1000000,
  singleCost: 300,
  tenCost: 3000,
};

/** 每日福利：每天 1 次免费单抽 + 1 次 150 点券优惠单抽，仅用于计算工具的理论花费 */
export const DAILY_BENEFITS = {
  freeDraws: 1,
  discountDraws: 1,
  discountCost: 150,
};

/** 活动持续天数上限：免费/优惠次数按「天数 × 每日福利」计入，最多 7 天 */
export const BENEFIT_MAX_DAYS = 7;

const round2 = (value) => Math.round(value * 100) / 100;

/** 模拟卡池：同一时间戳 + phase 恒定，结果始终落在 [POOL_MIN, POOL_MAX] */
export function poolValueAt(timestampMs, phase = 0) {
  const t = timestampMs / 1000;
  const wave =
    0.55 * Math.sin(t / 900 + phase) +
    0.25 * Math.sin(t / 300 + phase * 1.7 + 1.2) +
    0.2 * Math.sin(t / 4200 + phase * 0.3 + 2.4);
  const normalized = Math.max(-1, Math.min(1, wave));
  return Math.round(POOL_MIN + (POOL_MAX - POOL_MIN) * (0.5 + 0.5 * normalized));
}

/** 奖品名开头的百分比，如「20%奖池点券」→ 20；不是百分比奖品返回 null */
export function poolPercentOf(name) {
  const matched = String(name ?? '')
    .trim()
    .match(/^(\d+(?:\.\d+)?)%/);
  return matched ? Number(matched[1]) : null;
}

/** 百分比奖池奖品对应的点券金额；非百分比奖品返回 null */
export function prizePoints(name, poolValue) {
  const percent = poolPercentOf(name);
  if (percent === null) return null;
  return Math.round((poolValue * percent) / 100);
}

/** 归一化权重（合计 1）；概率合计为 0 时全部等权 */
export function normalizeWeights(items) {
  const total = items.reduce((sum, item) => sum + Math.max(0, item.probabilityPercent), 0);
  if (total <= 0) return items.map(() => 1 / Math.max(items.length, 1));
  return items.map((item) => Math.max(0, item.probabilityPercent) / total);
}

/** 按累计概率区间选中下标；randomValue 取 [0, 1) */
export function weightedPick(items, randomValue) {
  const weights = normalizeWeights(items);
  const target = Math.min(Math.max(randomValue, 0), 0.999999999);
  let acc = 0;
  for (let index = 0; index < weights.length; index += 1) {
    acc += weights[index];
    if (target < acc) return index;
  }
  return weights.length - 1;
}

/** 随机源：优先 crypto，不可用时回退 Math.random */
export function secureRandom() {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buffer = new Uint32Array(1);
    cryptoObj.getRandomValues(buffer);
    return buffer[0] / 4294967296;
  }
  return Math.random();
}

/* ------------------------------- 虚拟点券钱包 ------------------------------ */

export function createWallet() {
  return { balance: WHEEL_CONFIG.initialPoints, lastClaimAt: 0, spent: 0 };
}

/** 剩余冷却毫秒；0 表示可以领取 */
export function claimCooldownRemaining(wallet, now) {
  const elapsed = now - (wallet.lastClaimAt || 0);
  return Math.max(0, WHEEL_CONFIG.claimCooldownMs - elapsed);
}

export function claimPoints(wallet, now) {
  if (wallet.balance >= WHEEL_CONFIG.maxPoints) {
    return { wallet, ok: false, reason: 'cap' };
  }
  if (claimCooldownRemaining(wallet, now) > 0) {
    return { wallet, ok: false, reason: 'cooldown' };
  }
  return {
    wallet: {
      ...wallet,
      balance: Math.min(WHEEL_CONFIG.maxPoints, wallet.balance + WHEEL_CONFIG.claimAmount),
      lastClaimAt: now,
    },
    ok: true,
    reason: null,
  };
}

export function spendPoints(wallet, cost) {
  if (wallet.balance < cost) return { wallet, ok: false };
  return { wallet: { ...wallet, balance: wallet.balance - cost, spent: wallet.spent + cost }, ok: true };
}

/**
 * 中奖点券入账：返回新 wallet，余额完整累加（不截断到领取上限），spent 与 lastClaimAt 不变。
 * 金额非法时返回副本，不产生 NaN。
 */
export function creditPoints(wallet, amount) {
  if (!wallet || typeof wallet !== 'object') return wallet;
  if (typeof wallet.balance !== 'number' || !Number.isFinite(wallet.balance)) return { ...wallet };
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return { ...wallet };
  return { ...wallet, balance: wallet.balance + amount };
}

/* -------------------------------- 幸运币计算 ------------------------------- */

/**
 * 计算 N 抽的理论点券花费。includeBenefit 为 true 时，先扣「天数 × 每日免费（0 点券）」
 * 与「天数 × 每日优惠（150 点券）」，剩余抽数按单抽价 300 计算；为 false 时全部按单抽价计。
 * days 会被 clamp 到 [0, BENEFIT_MAX_DAYS]。仅用于计算工具，不影响模拟区的真实扣减。
 */
export function costForDraws(draws, includeBenefit = true, days = 1) {
  const n = Math.max(0, Math.floor(Number(draws) || 0));
  if (!includeBenefit) return n * WHEEL_CONFIG.singleCost;
  const d = Math.max(0, Math.min(BENEFIT_MAX_DAYS, Math.floor(Number(days) || 0)));
  const free = Math.min(n, DAILY_BENEFITS.freeDraws * d);
  const afterFree = n - free;
  const discounted = Math.min(afterFree, DAILY_BENEFITS.discountDraws * d);
  const regular = afterFree - discounted;
  return discounted * DAILY_BENEFITS.discountCost + regular * WHEEL_CONFIG.singleCost;
}

/** A. 按抽数计算 */
export function calcByDraws(draws, expectedPerDraw, hitPercent, includeBenefit = true, days = 1) {
  const n = Math.max(0, Math.floor(Number(draws) || 0));
  const p = Math.min(1, Math.max(0, hitPercent / 100));
  const missRatio = p >= 1 ? 0 : Math.exp(n * Math.log1p(-p));
  return {
    cost: costForDraws(n, includeBenefit, days),
    expectedCoins: round2(n * expectedPerDraw),
    atLeastOncePct: round2((1 - missRatio) * 100),
  };
}

/** B. 按目标幸运币反推（期望抽数可能为小数，花费按向上取整的实际抽数计） */
export function calcByTarget(target, expectedPerDraw, includeBenefit = true, days = 1) {
  const draws = expectedPerDraw > 0 ? target / expectedPerDraw : 0;
  return {
    draws: round2(draws),
    cost: costForDraws(Math.ceil(draws), includeBenefit, days),
  };
}

/** C. 按预算计算：includeBenefit 时优先消耗「天数 × 免费」与「天数 × 优惠」，再按单抽价折算 */
export function calcByBudget(budget, expectedPerDraw, includeBenefit = true, days = 1) {
  const safe = Math.max(0, Number(budget) || 0);
  const d = includeBenefit
    ? Math.max(0, Math.min(BENEFIT_MAX_DAYS, Math.floor(Number(days) || 0)))
    : 0;
  let draws = DAILY_BENEFITS.freeDraws * d;
  let remaining = safe;
  const discountCapacity = DAILY_BENEFITS.discountDraws * d;
  const discounted = Math.min(discountCapacity, Math.floor(remaining / DAILY_BENEFITS.discountCost));
  draws += discounted;
  remaining -= discounted * DAILY_BENEFITS.discountCost;
  const regular = Math.floor(remaining / WHEEL_CONFIG.singleCost);
  draws += regular;
  const remainder = remaining - regular * WHEEL_CONFIG.singleCost;
  return {
    draws,
    remainder,
    expectedCoins: round2(draws * expectedPerDraw),
  };
}