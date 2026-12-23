import generated from '../data/clan.generated.json';
import type {
  CardKind,
  ClanData,
  LeaderRecord,
  MonthlyRecord,
  RewardGroup,
  WeeklyRecord,
} from './types';

export const clan = generated as unknown as ClanData;

export const latestWeekly: WeeklyRecord | null = clan.weekly[0] ?? null;
export const latestMonthly: MonthlyRecord | null = clan.monthly[0] ?? null;
export const latestRewardGroup: RewardGroup | null = clan.rewardGroups[0] ?? null;
export const currentLeaders: LeaderRecord[] = clan.leaders.current;
export const cardKinds: CardKind[] = clan.cards;

const numberFormatter = new Intl.NumberFormat('zh-CN');

/** 数字格式化：null → 「—」 */
export function num(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? numberFormatter.format(value) : '—';
}

export function rankText(record: { rank: number | null; needsReview: boolean }): string {
  if (typeof record.rank === 'number') return num(record.rank);
  return '待核对';
}

export function rewardText(record: {
  reward: string | null;
  rewardPending: boolean;
}): string {
  if (record.rewardPending) return '待核算';
  return record.reward && record.reward.trim() ? record.reward : '待核对';
}

/** 周排名日期范围：优先用解析后的日期，原始字符串保留在 title 中。 */
export function weeklyRangeLabel(record: WeeklyRecord): string {
  if (record.startDate && record.endDate) {
    return `${record.startDate.slice(5).replace('-', '.')} – ${record.endDate.slice(5).replace('-', '.')}`;
  }
  return record.dateRange || '待核对';
}

export function seasonLabel(record: WeeklyRecord): string {
  if (record.year === null) return '赛季待核对';
  return record.half ? `${record.year} ${record.half}` : String(record.year);
}

/** 趋势图数据：仅取日期与名次都有效的记录，按时间正序返回。 */
export function weeklyTrend(limit = 12): WeeklyRecord[] {
  return clan.weekly
    .filter((item) => item.startDate && item.endDate && typeof item.rank === 'number')
    .slice(0, limit)
    .reverse();
}

export function monthlyTrend(): MonthlyRecord[] {
  return clan.monthly.filter((item) => typeof item.rank === 'number').slice().reverse();
}

/** 周排名筛选：按赛季/年份分组，保留表内出现顺序（已是倒序）。 */
export function weeklyFilters(): { value: string; label: string }[] {
  const seen = new Set<string>();
  const list: { value: string; label: string }[] = [];
  for (const item of clan.weekly) {
    if (!item.season || seen.has(item.season)) continue;
    seen.add(item.season);
    list.push({ value: item.season, label: item.season });
  }
  return list;
}

/** 周次文案：有数值时统一为「第 N 周」，否则回退原始文本。 */
export function weekText(record: { week: number | null; weekLabel: string }): string {
  if (typeof record.week === 'number') return `第${record.week}周`;
  return record.weekLabel || '周次待核对';
}

export function groupTitle(group: RewardGroup): string {
  const year = group.year === null ? '年份待核对' : `${group.year}年`;
  const week = group.week === null ? '周次待核对' : `第${group.week}周`;
  return `${year} · ${week} · ${group.members.length}人`;
}

export function leaderTenure(record: LeaderRecord): string {
  if (record.tenureDays === null) return '—';
  return `${num(record.tenureDays)} 天`;
}

export const meta = clan.meta;