/**
 * 自定义抽奖的纯逻辑：名单解析、不放回抽取、签条滚动序列。
 * 页面与 node:test 共用同一份实现；不读写存储，不发起网络请求。
 */

const SEPARATORS = /[\n\r,，;；、]+/;

/** 仅切分并 trim、去空；不去重，用于统计被去掉的重复项数量 */
export function splitNicknames(text) {
  if (typeof text !== 'string' || text.length === 0) return [];
  return text
    .split(SEPARATORS)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0);
}

/** 按换行 / 逗号 / 中文逗号 / 分号 / 顿号切分，trim、去空、按首次出现顺序去重 */
export function parseNicknames(text) {
  const seen = new Set();
  const names = [];
  for (const name of splitNicknames(text)) {
    if (seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  return names;
}

function defaultRandom() {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buffer = new Uint32Array(1);
    cryptoObj.getRandomValues(buffer);
    return buffer[0] / 4294967296;
  }
  return Math.random();
}

/** 把随机源钳制到 [0, 1)，非法值按 0 处理 */
function normalizeRandom(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 0.999999999);
}

/**
 * Fisher–Yates 不放回抽取。
 * 先按首次出现顺序对 participants 去重（防止纯函数被直接传入重复数组时抽出同名中奖者），
 * 去重后人数不足或 count 非法时返回 null；不修改传入数组。
 */
export function drawUniqueWinners(participants, count, randomFn = defaultRandom) {
  if (!Array.isArray(participants)) return null;
  if (!Number.isInteger(count) || count <= 0) return null;

  const unique = [];
  const seen = new Set();
  for (const name of participants) {
    if (typeof name !== 'string' || name.length === 0 || seen.has(name)) continue;
    seen.add(name);
    unique.push(name);
  }
  if (unique.length === 0 || count > unique.length) return null;

  const pool = unique.slice();
  const winners = [];
  for (let i = 0; i < count; i += 1) {
    const remaining = pool.length - i;
    const j = i + Math.floor(normalizeRandom(randomFn()) * remaining);
    const picked = pool[j];
    pool[j] = pool[i];
    pool[i] = picked;
    winners.push(picked);
  }
  return winners;
}

/**
 * 生成垂直签条滚动序列：前 length-1 项循环取名单，最后一项固定为首位中奖者，
 * 动画滚动到底时首位中奖者正好落在中间指示位。
 */
export function buildReelSequence(participants, firstWinner, minLength = 32) {
  if (!Array.isArray(participants) || participants.length === 0) return [];
  if (typeof firstWinner !== 'string' || firstWinner.length === 0) return [];
  const length = Math.max(Number.isInteger(minLength) ? minLength : 32, 1);
  const sequence = [];
  for (let i = 0; i < length - 1; i += 1) {
    sequence.push(participants[i % participants.length]);
  }
  sequence.push(firstWinner);
  return sequence;
}