import assert from 'node:assert/strict';
import test from 'node:test';

import {
  findSensitiveIdInJson,
  groupRewards,
  levelRangeOf,
  maskId,
  parseDateRange,
} from '../scripts/build-data.mjs';

/* ------------------------------- ID 脱敏 ------------------------------- */

test('ID 脱敏按长度规则处理', () => {
  assert.equal(maskId('1'), '*');
  assert.equal(maskId('12'), '**');
  assert.equal(maskId('123'), '1*3');
  assert.equal(maskId('1234'), '1**4');
  assert.equal(maskId('12345'), '12*45');
  assert.equal(maskId('1234567'), '12***67');
  assert.equal(maskId('12345678'), '123**678');
  assert.equal(maskId('12345678901'), '123*****901');
});

test('脱敏结果不包含完整 ID', () => {
  const full = '203123857';
  const masked = maskId(full);
  assert.notEqual(masked, full);
  assert.ok(masked.includes('*'));
});

/* ------------------------------- 周日期范围 ------------------------------ */

test('正常一周：解析出起止日期且无告警', () => {
  const result = parseDateRange('12.14-12.20', 2026);
  assert.equal(result.startDate, '2026-12-14');
  assert.equal(result.endDate, '2026-12-20');
  assert.equal(result.spanDays, 6);
  assert.deepEqual(result.issues, []);
});

test('跨年周 12.28-01.03 滚到次年', () => {
  const result = parseDateRange('12.28-01.03', 2026);
  assert.equal(result.startDate, '2026-12-28');
  assert.equal(result.endDate, '2027-01-03');
  assert.equal(result.issues.filter((item) => item.code === 'DATE_RANGE_REVERSED').length, 0);
});

test('同年内反向日期 12.20-12.14 不产生跨年 endDate', () => {
  const result = parseDateRange('12.20-12.14', 2026);
  assert.equal(result.startDate, '2026-12-20');
  assert.equal(result.endDate, null);
  assert.notEqual(result.endDate, '2027-12-14');
  assert.ok(result.issues.some((item) => item.code === 'DATE_RANGE_REVERSED'));
});

test('跨度过长触发 DATE_SPAN_UNUSUAL', () => {
  const result = parseDateRange('01.01-01.20', 2026);
  assert.equal(result.endDate, '2026-01-20');
  assert.equal(result.spanDays, 19);
  assert.ok(result.issues.some((item) => item.code === 'DATE_SPAN_UNUSUAL'));
});

test('无法解析的日期范围返回空日期与 DATE_INVALID', () => {
  const result = parseDateRange('待定', 2026);
  assert.equal(result.startDate, null);
  assert.equal(result.endDate, null);
  assert.ok(result.issues.some((item) => item.code === 'DATE_INVALID'));
});

/* ------------------------------- 活跃奖励分组 ----------------------------- */

test('活跃奖励按年份 + 周号分组并倒序', () => {
  const rows = [
    { year: 2025, week: 50, weekLabel: '50周', name: '旧', idMasked: '1*1', reward: 'x', needsReview: false, sourceRow: 12 },
    { year: 2026, week: 49, weekLabel: '49周', name: 'B', idMasked: '2*2', reward: 'y', needsReview: false, sourceRow: 6 },
    { year: 2026, week: 50, weekLabel: '50周', name: 'A', idMasked: '3*3', reward: 'z', needsReview: false, sourceRow: 2 },
    { year: 2026, week: 50, weekLabel: '50周', name: 'C', idMasked: '4*4', reward: 'z', needsReview: false, sourceRow: 3 },
  ];

  const groups = groupRewards(rows);
  assert.deepEqual(
    groups.map((group) => `${group.year}-${group.week}`),
    ['2026-50', '2026-49', '2025-50'],
  );
  assert.equal(groups[0].members.length, 2);
  assert.deepEqual(
    groups[0].members.map((member) => member.name),
    ['A', 'C'],
  );
});

test('年份或周号缺失时归入 unknown 组并标记待核对', () => {
  const groups = groupRewards([
    { year: null, week: 50, weekLabel: '50周', name: 'X', idMasked: null, reward: null, needsReview: true, sourceRow: 5 },
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].needsReview, true);
  assert.equal(groups[0].members.length, 1);
});

/* ------------------------------- 卡牌等级范围 ----------------------------- */

test('等级范围完全由数据计算', () => {
  assert.deepEqual(levelRangeOf([1, 2, 13]), { min: 1, max: 13, label: '1–13' });
  assert.deepEqual(levelRangeOf([2, 3, 12, 13]), { min: 2, max: 13, label: '2–13' });
  assert.deepEqual(levelRangeOf([1, 14, 'x', null]), { min: 1, max: 14, label: '1–14' });
  assert.equal(levelRangeOf([]).label, null);
});

/* ---------------------------- 完整 ID 安全校验 ---------------------------- */

test('泄漏校验：脱敏 JSON 不误报，完整 ID 一定命中', () => {
  const ids = new Set(['203123857', '238000001']);

  assert.equal(findSensitiveIdInJson('{"idMasked":"203**857"}', ids), null);
  assert.equal(findSensitiveIdInJson('{"idMasked":"203123857"}', ids), '203123857');
  // 短 ID 不做校验，避免与普通数字误撞
  assert.equal(findSensitiveIdInJson('{"rank":123}', new Set(['123'])), null);
});