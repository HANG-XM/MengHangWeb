import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';

import {
  MEMBER_KDF,
  buildMemberIndex,
  computeIdKey,
  findMonthlyForDate,
  findWeeklyForDate,
  findWeeklyForYearWeek,
  normalizeMemberId,
} from '../scripts/build-data.mjs';

/** 固定样本：日期覆盖、周次、月次都可用于精确匹配 */
const weekly = [
  { season: '2026下', week: 50, weekLabel: '第50周', startDate: '2026-12-14', endDate: '2026-12-20', rank: 38, reward: '2000白金币', dateRange: '12.14-12.20', sourceRow: 2, year: 2026 },
  { season: '2026下', week: 49, weekLabel: '第49周', startDate: '2026-12-07', endDate: '2026-12-13', rank: 41, reward: '2000白金币', dateRange: '12.07-12.13', sourceRow: 3, year: 2026 },
  { season: '2026下', week: 48, weekLabel: '第48周', startDate: null, endDate: null, rank: 30, reward: '—', dateRange: '待核对', sourceRow: 4, year: 2026 },
  { season: '2026上', week: 19, weekLabel: '第19周', startDate: '2026-05-04', endDate: '2026-05-10', rank: 45, reward: '2000白金币', dateRange: '05.04-05.10', sourceRow: 30, year: 2026 },
];

const monthly = [
  { year: 2026, month: 11, monthLabel: '11月', rank: 26, reward: '400点券', sourceRow: 5 },
  { year: 2026, month: 5, monthLabel: '5月', rank: 43, reward: '400点券', sourceRow: 31 },
];

/* --------------------------------- idKey -------------------------------- */

test('ID 规范化：NFKC、去空白、保留前导零', () => {
  assert.equal(normalizeMemberId('２０３６７８５７'), '20367857');
  assert.equal(normalizeMemberId('  20367857 '), '20367857');
  assert.equal(normalizeMemberId('0012'), '0012');
  assert.equal(normalizeMemberId('abc'), null);
  assert.equal(normalizeMemberId(''), null);
});

test('PBKDF2 输出与给定测试向量一致', () => {
  assert.equal(computeIdKey('20367857'), 'a98CXSMPpmF17uYKhJLYq2kkRqAv4yeATFGCGvFOHek');
  assert.equal(computeIdKey('107608242'), 'b4ovLv0Rwe2YHhfKqEK2dttK0Pn18bP5M0a-DXD6aAw');
});

test('WebCrypto 派生结果与 Node 端逐位一致', async () => {
  const encoder = new TextEncoder();
  const toBase64Url = (bytes) =>
    Buffer.from(bytes).toString('base64url');

  for (const id of ['20367857', '107608242']) {
    const key = await webcrypto.subtle.importKey('raw', encoder.encode(id), 'PBKDF2', false, [
      'deriveBits',
    ]);
    const bits = await webcrypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: encoder.encode(MEMBER_KDF.salt),
        iterations: MEMBER_KDF.iterations,
        hash: MEMBER_KDF.hash,
      },
      key,
      MEMBER_KDF.keyLengthBits,
    );
    assert.equal(toBase64Url(new Uint8Array(bits)), computeIdKey(id));
  }
});

/* ------------------------------ 排名精确匹配 ----------------------------- */

test('周排名按日期精确覆盖匹配，边界含首尾', () => {
  assert.equal(findWeeklyForDate(weekly, '2026-12-14').rank, 38);
  assert.equal(findWeeklyForDate(weekly, '2026-12-20').rank, 38);
  assert.equal(findWeeklyForDate(weekly, '2026-12-07').rank, 41);
});

test('周排名无覆盖日期时返回 null，不取邻近记录', () => {
  assert.equal(findWeeklyForDate(weekly, '2026-12-21'), null);
  assert.equal(findWeeklyForDate(weekly, '2026-11-30'), null);
  assert.equal(findWeeklyForDate(weekly, null), null);
});

test('月排名按年月精确匹配，不取相邻月份', () => {
  assert.equal(findMonthlyForDate(monthly, 2026, 11).rank, 26);
  assert.equal(findMonthlyForDate(monthly, 2026, 5).rank, 43);
  assert.equal(findMonthlyForDate(monthly, 2026, 12), null);
  assert.equal(findMonthlyForDate(monthly, 2025, 11), null);
});

test('活跃奖励按 year + week 匹配，优先有效日期记录', () => {
  assert.equal(findWeeklyForYearWeek(weekly, 2026, 49).rank, 41);
  assert.equal(findWeeklyForYearWeek(weekly, 2026, 47), null);
});

/* -------------------------------- 成员合并 ------------------------------- */

test('同一 ID 合并任职与奖励，按日期倒序，同日任职优先', () => {
  const facts = [
    { id: '107608242', kind: 'position', position: '副组长', name: '眙萝', status: '已卸任', isCurrent: false, startDate: '2026-05-10', endDate: '2026-12-10', tenureDays: 214, sourceRow: 12 },
    { id: '107608242', kind: 'reward', name: '眙萝', year: 2026, week: 49, weekLabel: '49周', reward: '快乐水*1', sourceRow: 40 },
  ];

  const index = buildMemberIndex(facts, weekly, monthly, '2026-12-21T00:00:00.000Z');
  assert.equal(index.members.length, 1);
  const member = index.members[0];

  assert.equal(member.idMasked, '107***242');
  assert.equal(member.summary.statusLabel, '曾任副组长');
  assert.equal(member.summary.positionTermCount, 1);
  assert.equal(member.summary.rewardCount, 1);
  assert.equal(member.summary.firstRecordDate, '2026-05-10');
  assert.equal(member.summary.lastRecordDate, '2026-12-10');

  assert.deepEqual(
    member.timeline.map((event) => event.type),
    ['position-end', 'reward', 'position-start'],
  );
  // 12-10 所在周与所在月
  assert.equal(member.timeline[0].familyWeekly.weekLabel, '第49周');
  assert.equal(member.timeline[0].familyWeekly.rank, 41);
  assert.equal(member.timeline[0].familyMonthly, null);
  // 05-10 所在周与所在月
  assert.equal(member.timeline[2].familyWeekly.rank, 45);
  assert.equal(member.timeline[2].familyMonthly.rank, 43);
});

test('曾任成员的开始事件详情不是「卸任」', () => {
  const facts = [
    { id: '188233985', kind: 'position', position: '副组长', name: 'Ax50啊风', status: '卸任', isCurrent: false, startDate: '2026-04-12', endDate: '2026-05-03', tenureDays: 21, sourceRow: 16 },
  ];
  const member = buildMemberIndex(facts, weekly, monthly).members[0];
  const start = member.timeline.find((event) => event.type === 'position-start');
  const end = member.timeline.find((event) => event.type === 'position-end');

  assert.equal(start.detail, '任职开始');
  assert.notEqual(start.detail, '卸任');
  assert.equal(end.detail, '任期 21 天');
});

test('同一天的事件：任职排在活跃奖励之前', () => {
  const facts = [
    { id: '20367857', kind: 'position', position: '副组长', name: 'TDZ阿蒙', status: '在任', isCurrent: true, startDate: '2026-12-14', endDate: null, tenureDays: null, sourceRow: 14 },
    { id: '20367857', kind: 'reward', name: 'TDZ阿蒙', year: 2026, week: 50, weekLabel: '50周', reward: '快乐水*1', sourceRow: 41 },
  ];

  const member = buildMemberIndex(facts, weekly, monthly).members[0];
  assert.deepEqual(
    member.timeline.map((event) => event.type),
    ['position-start', 'reward'],
  );
  assert.equal(member.timeline[0].detail, '在任');
  assert.equal(member.timeline[1].sortDate, '2026-12-14');
  assert.equal(member.timeline[1].familyWeekly.rank, 38);
});

test('无周次匹配的奖励排在最后且 sortDate 为 null', () => {
  const facts = [
    { id: '238429001', kind: 'reward', name: '浪王者', year: 2025, week: 3, weekLabel: '3周', reward: '快乐水*1', sourceRow: 44 },
    { id: '238429001', kind: 'reward', name: '浪王者', year: 2026, week: 49, weekLabel: '49周', reward: '快乐水*1', sourceRow: 45 },
  ];

  const member = buildMemberIndex(facts, weekly, monthly).members[0];
  assert.equal(member.timeline[0].sortDate, '2026-12-07');
  assert.equal(member.timeline[1].sortDate, null);
  assert.equal(member.timeline[1].familyWeekly, null);
});

test('同 ID 多昵称：主名取最近记录，其余进 aliases', () => {
  const facts = [
    { id: '162000823', kind: 'position', position: '副组长', name: '旧名', status: '已卸任', isCurrent: false, startDate: '2026-01-05', endDate: '2026-02-05', tenureDays: 31, sourceRow: 20 },
    { id: '162000823', kind: 'reward', name: '新名', year: 2026, week: 49, weekLabel: '49周', reward: '快乐水*1', sourceRow: 42 },
  ];

  const member = buildMemberIndex(facts, weekly, monthly).members[0];
  assert.equal(member.name, '新名');
  assert.deepEqual(member.aliases, ['旧名']);
});

test('仅有奖励或仅有任职的成员都能生成档案', () => {
  const index = buildMemberIndex(
    [
      { id: '238429001', kind: 'reward', name: '浪王者', year: 2026, week: 49, weekLabel: '49周', reward: '快乐水*1', sourceRow: 44 },
      { id: '197000725', kind: 'position', position: '副组长', name: '墨鸢', status: '在任', isCurrent: true, startDate: '2026-04-18', endDate: null, tenureDays: null, sourceRow: 15 },
    ],
    weekly,
    monthly,
  );

  const rewardOnly = index.members.find((item) => item.name === '浪王者');
  const positionOnly = index.members.find((item) => item.name === '墨鸢');
  assert.equal(rewardOnly.summary.statusLabel, '活跃成员');
  assert.equal(rewardOnly.summary.positionTermCount, 0);
  assert.equal(positionOnly.summary.statusLabel, '在任副组长');
  assert.equal(positionOnly.summary.rewardCount, 0);
});

test('成员索引不含完整 ID 或明文字段', () => {
  const facts = [
    { id: '20367857', kind: 'reward', name: 'TDZ阿蒙', year: 2026, week: 50, weekLabel: '50周', reward: '快乐水*1', sourceRow: 41 },
  ];
  const json = JSON.stringify(buildMemberIndex(facts, weekly, monthly));

  assert.ok(!json.includes('20367857'), '输出中出现了完整 ID');
  assert.ok(!/"(id|rawId|fullId)"/.test(json), '输出中存在明文字段');
  assert.ok(json.includes('"idKey"'));
});

/* -------------------------------- 职位区分 ------------------------------- */

test('职位事实缺少 position 时直接报错，不静默当成副组长', () => {
  const facts = [
    { id: '197000725', kind: 'position', name: '墨鸢', status: '在任', isCurrent: true, startDate: '2026-04-18', endDate: null, tenureDays: null, sourceRow: 15 },
  ];
  assert.throws(() => buildMemberIndex(facts, weekly, monthly), /缺少合法职位/);
});

test('在任组长：状态与时间线标题按职位生成', () => {
  const facts = [
    { id: '20367857', kind: 'position', position: '组长', name: 'TDZ阿蒙', status: '在任', isCurrent: true, startDate: null, endDate: null, tenureDays: null, sourceRow: 3 },
  ];
  const member = buildMemberIndex(facts, weekly, monthly).members[0];
  assert.equal(member.summary.statusLabel, '在任组长');
  assert.equal(member.summary.positionTermCount, 1);
  const start = member.timeline.find((event) => event.type === 'position-start');
  assert.equal(start.title, '担任组长');
  assert.equal(start.periodLabel, '日期待核对');
  assert.equal(start.detail, '在任');
});

test('曾任组长：卸任后状态与时间线都显示组长', () => {
  const facts = [
    { id: '188233985', kind: 'position', position: '组长', name: 'Ax50啊风', status: '卸任', isCurrent: false, startDate: '2026-04-12', endDate: '2026-05-03', tenureDays: 21, sourceRow: 16 },
  ];
  const member = buildMemberIndex(facts, weekly, monthly).members[0];
  assert.equal(member.summary.statusLabel, '曾任组长');
  const titles = member.timeline.map((event) => event.title);
  assert.ok(titles.includes('担任组长'));
  assert.ok(titles.includes('卸任组长'));
  assert.ok(!titles.some((title) => title.includes('副组长')));
});

test('同一 ID 既有活跃奖励又有在任组长时，状态仍为在任组长', () => {
  const facts = [
    { id: '20367857', kind: 'position', position: '组长', name: 'TDZ阿蒙', status: '在任', isCurrent: true, startDate: '2026-12-14', endDate: null, tenureDays: null, sourceRow: 3 },
    { id: '20367857', kind: 'reward', name: 'TDZ阿蒙', year: 2026, week: 50, weekLabel: '50周', reward: '快乐水*1', sourceRow: 41 },
  ];
  const member = buildMemberIndex(facts, weekly, monthly).members[0];
  assert.equal(member.summary.statusLabel, '在任组长');
  assert.equal(member.summary.rewardCount, 1);
  assert.notEqual(member.summary.statusLabel, '活跃成员');
});

test('历史副组长 + 现任组长：状态取在任组长', () => {
  const facts = [
    { id: '162000823', kind: 'position', position: '副组长', name: '旧任', status: '卸任', isCurrent: false, startDate: '2025-01-05', endDate: '2025-06-05', tenureDays: 151, sourceRow: 20 },
    { id: '162000823', kind: 'position', position: '组长', name: '现任', status: '在任', isCurrent: true, startDate: '2026-02-01', endDate: null, tenureDays: null, sourceRow: 3 },
  ];
  const member = buildMemberIndex(facts, weekly, monthly).members[0];
  assert.equal(member.summary.statusLabel, '在任组长');
  assert.equal(member.summary.positionTermCount, 2);
});

test('同时担任组长与副组长时用 / 连接，组长在前', () => {
  const facts = [
    { id: '107608242', kind: 'position', position: '副组长', name: '眙萝', status: '在任', isCurrent: true, startDate: '2026-01-01', endDate: null, tenureDays: null, sourceRow: 9 },
    { id: '107608242', kind: 'position', position: '组长', name: '眙萝', status: '在任', isCurrent: true, startDate: '2026-03-01', endDate: null, tenureDays: null, sourceRow: 3 },
  ];
  const member = buildMemberIndex(facts, weekly, monthly).members[0];
  assert.equal(member.summary.statusLabel, '在任组长/副组长');
});

test('只有历史职位时取最近一段职位，且不会出现「潜在成员」状态', () => {
  const facts = [
    { id: '162000823', kind: 'position', position: '组长', name: '甲', status: '卸任', isCurrent: false, startDate: '2025-01-05', endDate: '2025-06-05', tenureDays: 151, sourceRow: 4 },
    { id: '162000823', kind: 'position', position: '副组长', name: '甲', status: '卸任', isCurrent: false, startDate: '2026-01-05', endDate: '2026-02-05', tenureDays: 31, sourceRow: 12 },
    { id: '238429001', kind: 'reward', name: '乙', year: 2026, week: 49, weekLabel: '49周', reward: '快乐水*1', sourceRow: 44 },
  ];
  const index = buildMemberIndex(facts, weekly, monthly);
  const ranked = index.members.find((member) => member.idMasked === '162***823');
  assert.equal(ranked.summary.statusLabel, '曾任副组长');
  for (const member of index.members) {
    assert.notEqual(member.summary.statusLabel, '潜在成员');
  }
});