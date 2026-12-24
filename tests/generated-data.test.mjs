import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JSON_FILE = path.join(ROOT, 'src', 'data', 'clan.generated.json');

const raw = await readFile(JSON_FILE, 'utf8');
const data = JSON.parse(raw);

test('生成数据中不含完整成员 ID', () => {
  assert.equal((raw.match(/\d{9,}/g) ?? []).length, 0, '生成数据里出现了 9 位以上数字串');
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