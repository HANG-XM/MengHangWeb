import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JSON_FILE = path.join(ROOT, 'src', 'data', 'clan.generated.json');
const MEMBER_FILE = path.join(ROOT, 'src', 'data', 'member-index.generated.json');

const raw = await readFile(JSON_FILE, 'utf8');
const data = JSON.parse(raw);
const memberRaw = await readFile(MEMBER_FILE, 'utf8');
const memberIndex = JSON.parse(memberRaw);

test('两个生成文件都不含完整成员 ID', () => {
  assert.equal((raw.match(/\d{8,}/g) ?? []).length, 0, 'clan.generated.json 出现 8 位以上数字串');
  assert.equal(
    (memberRaw.match(/\d{8,}/g) ?? []).length,
    0,
    'member-index.generated.json 出现 8 位以上数字串',
  );
});

test('成员索引只含 idKey 与 idMasked，无明文字段', () => {
  assert.ok(memberIndex.members.length > 0, '成员索引为空');
  assert.ok(!/"(id|rawId|fullId)"/.test(memberRaw), '成员索引中存在明文字段');
  for (const member of memberIndex.members) {
    assert.ok(typeof member.idKey === 'string' && member.idKey.length === 43, 'idKey 长度异常');
    assert.ok(member.idMasked === null || member.idMasked.includes('*'), `未脱敏：${member.idMasked}`);
  }
});

test('成员索引的时间线只包含三类事件且按日期倒序', () => {
  const allowed = new Set(['deputy-start', 'deputy-end', 'reward']);
  for (const member of memberIndex.members) {
    let previous = null;
    for (const event of member.timeline) {
      assert.ok(allowed.has(event.type), `未知事件类型：${event.type}`);
      assert.ok(!('year' in event) && !('week' in event), '时间线事件残留内部字段');
      if (previous?.sortDate && event.sortDate) {
        assert.ok(event.sortDate <= previous.sortDate, `${member.name} 的时间线未按日期倒序`);
      }
      if (previous?.sortDate && !event.sortDate) {
        // 无日期事件只能出现在有日期事件之后
        previous = { sortDate: null };
        continue;
      }
      if (previous && previous.sortDate === null && event.sortDate) {
        assert.fail(`${member.name} 的无日期事件排在了有日期事件之前`);
      }
      previous = event;
    }
  }
});

test('活跃奖励只保留脱敏 ID', () => {
  const members = data.rewardGroups.flatMap((group) => group.members);
  assert.ok(members.length > 0, '没有可校验的奖励成员');
  for (const member of members) {
    assert.ok(member.idMasked === null || member.idMasked.includes('*'), `未脱敏：${member.idMasked}`);
  }
});

test('副组长只保留脱敏 ID', () => {
  for (const leader of data.leaders.history) {
    assert.ok(leader.idMasked === null || leader.idMasked.includes('*'), `未脱敏：${leader.idMasked}`);
  }
});

test('周排名：最新一期必须来自有效结束日期', () => {
  const valid = data.weekly.filter((item) => Boolean(item.endDate));
  assert.ok(valid.length > 0, '没有任何带有效结束日期的记录');
  const latestDate = valid[0].endDate;
  for (const item of data.weekly) {
    if (item.endDate) assert.ok(item.endDate <= latestDate, '排序未按结束日期倒序');
  }
  // 无效结束日期的记录必须沉到最后，不能成为最新一期
  const firstInvalidIndex = data.weekly.findIndex((item) => !item.endDate);
  if (firstInvalidIndex !== -1) {
    assert.ok(
      data.weekly.slice(firstInvalidIndex).every((item) => !item.endDate),
      '无效结束日期的记录没有全部沉到末尾',
    );
  }
  assert.ok(data.weekly[0].endDate, '最新一期缺结束日期');
});

test('卡牌总计与等级范围仍由数据驱动', () => {
  for (const kind of data.cards) {
    assert.match(kind.countedLevelRange ?? '', /^\d+–\d+$/);
    const numericLevels = kind.levels.filter(
      (level) =>
        typeof level.shards === 'number' ||
        typeof level.universalShards === 'number' ||
        typeof level.coins === 'number',
    );
    const min = Math.min(...numericLevels.map((level) => level.level));
    const max = Math.max(...numericLevels.map((level) => level.level));
    assert.equal(kind.countedLevelRange, `${min}–${max}`);
  }
});