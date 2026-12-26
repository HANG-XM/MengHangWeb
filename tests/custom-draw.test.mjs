import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildReelSequence,
  drawUniqueWinners,
  parseNicknames,
  splitNicknames,
} from '../src/lib/custom-draw.mjs';

const fixed = (values) => {
  let cursor = 0;
  return () => values[cursor++ % values.length];
};

test('parseNicknames：换行、逗号、中文逗号、分号、顿号都能切分', () => {
  assert.deepEqual(parseNicknames('甲\n乙，丙;丁、戊'), ['甲', '乙', '丙', '丁', '戊']);
  assert.deepEqual(parseNicknames('甲,乙；丙\r\n丁'), ['甲', '乙', '丙', '丁']);
});

test('parseNicknames：trim、过滤空白、按首次出现顺序去重', () => {
  assert.deepEqual(parseNicknames('甲\n乙，丙;丁、甲'), ['甲', '乙', '丙', '丁']);
  assert.deepEqual(parseNicknames('  甲  \n\n 甲 \n 乙  '), ['甲', '乙']);
  assert.deepEqual(parseNicknames('，,;\n；、'), []);
  assert.deepEqual(parseNicknames(''), []);
  assert.deepEqual(parseNicknames(null), []);
});

test('parseNicknames：保留内部空格、符号、Emoji 与生僻字', () => {
  const names = parseNicknames('Night Owl🎮\nA B C\n龘靐齉\n@小-明 #1');
  assert.deepEqual(names, ['Night Owl🎮', 'A B C', '龘靐齉', '@小-明 #1']);
});

test('splitNicknames：只切分不去重，用于统计重复项', () => {
  assert.deepEqual(splitNicknames('甲，甲，乙'), ['甲', '甲', '乙']);
  assert.deepEqual(splitNicknames('甲\n\n乙'), ['甲', '乙']);
  assert.deepEqual(splitNicknames(''), []);
});

test('drawUniqueWinners：数量正确、不重复、都来自名单、不修改原数组', () => {
  const participants = ['甲', '乙', '丙', '丁', '戊'];
  const snapshot = [...participants];
  const winners = drawUniqueWinners(participants, 3);
  assert.ok(winners);
  assert.equal(winners.length, 3);
  assert.equal(new Set(winners).size, 3);
  for (const winner of winners) assert.ok(participants.includes(winner));
  assert.deepEqual(participants, snapshot);
});

test('drawUniqueWinners：注入确定性随机可复现', () => {
  const participants = ['甲', '乙', '丙', '丁', '戊'];
  const first = drawUniqueWinners(participants, 3, fixed([0.5, 0.1, 0.9]));
  const second = drawUniqueWinners(participants, 3, fixed([0.5, 0.1, 0.9]));
  assert.deepEqual(first, second);
  assert.equal(first.length, 3);
  assert.equal(new Set(first).size, 3);

  // 随机值恒为 0 时按原顺序取前 count 位
  assert.deepEqual(drawUniqueWinners(participants, 2, () => 0), ['甲', '乙']);
});

test('drawUniqueWinners：非法人数返回 null', () => {
  const participants = ['甲', '乙'];
  assert.equal(drawUniqueWinners(participants, 3), null);
  assert.equal(drawUniqueWinners(participants, 0), null);
  assert.equal(drawUniqueWinners(participants, -1), null);
  assert.equal(drawUniqueWinners(participants, 1.5), null);
  assert.equal(drawUniqueWinners([], 1), null);
  assert.equal(drawUniqueWinners(null, 1), null);
});

test('drawUniqueWinners：直接传入重复名单也不会抽出重复中奖者', () => {
  const duplicated = ['甲', '甲', '乙', '乙', '丙', '甲'];
  const winners = drawUniqueWinners(duplicated, 3);
  assert.ok(winners);
  assert.equal(new Set(winners).size, 3);
  assert.deepEqual([...winners].sort(), ['丙', '乙', '甲'].sort());
  // 去重后人数不足时返回 null
  assert.equal(drawUniqueWinners(['甲', '甲'], 2), null);
  assert.deepEqual(drawUniqueWinners(['甲', '甲'], 1, () => 0), ['甲']);
  // 传入数组不被修改
  assert.deepEqual(duplicated, ['甲', '甲', '乙', '乙', '丙', '甲']);
});

test('drawUniqueWinners：全部抽出时等于名单本身（顺序可变但不重复）', () => {
  const participants = ['甲', '乙', '丙', '丁'];
  const winners = drawUniqueWinners(participants, 4, fixed([0.2, 0.7, 0.4, 0.9]));
  assert.ok(winners);
  assert.deepEqual([...winners].sort(), [...participants].sort());
});

test('buildReelSequence：最后一项为首位中奖者，长度与来源正确', () => {
  const participants = ['甲', '乙', '丙', '丁'];
  const sequence = buildReelSequence(participants, '丙');
  assert.equal(sequence.length, 32);
  assert.equal(sequence[sequence.length - 1], '丙');
  for (const item of sequence) assert.ok(participants.includes(item));

  const short = buildReelSequence(participants, '乙', 6);
  assert.equal(short.length, 6);
  assert.equal(short[short.length - 1], '乙');
});

test('buildReelSequence：空名单或空中奖者返回空数组', () => {
  assert.deepEqual(buildReelSequence([], '甲'), []);
  assert.deepEqual(buildReelSequence(['甲'], ''), []);
});