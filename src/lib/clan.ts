import generated from '../data/clan.generated.json';
import type {
  CardCatalogGroup,
  CardKind,
  ClanData,
  LeaderRecord,
  MonthlyRecord,
  RewardGroup,
  WeeklyRecord,
} from './types';

export const clan = generated as unknown as ClanData;

/** 最新一期只认结束日期有效的记录，避免误填数据被当成最新 */
export const latestWeekly: WeeklyRecord | null =
  clan.weekly.find((item) => Boolean(item.endDate)) ?? null;
export const latestMonthly: MonthlyRecord | null = clan.monthly[0] ?? null;
export const latestRewardGroup: RewardGroup | null = clan.rewardGroups[0] ?? null;
export const currentLeaders: LeaderRecord[] = clan.leaders.current;
export const cardKinds: CardKind[] = clan.cards;
export const cardCatalog: CardCatalogGroup[] = clan.cardCatalog;

const numberFormatter = new Intl.NumberFormat('zh-CN');

/* --------------------------------- 卡牌等级范围 -------------------------------- */

export interface LevelRange {
  min: number | null;
  max: number | null;
  label: string | null;
}

/** 由等级数据计算范围（如 1–13），完全数据驱动，源表新增等级时自动变化。 */
export function levelRangeOf(levels: CardKind['levels']): LevelRange {
  const numbers = levels
    .map((item) => item.level)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (numbers.length === 0) return { min: null, max: null, label: null };
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  return { min, max, label: `${min}–${max}` };
}

/** 已计入总计的等级范围：只统计有数值资源的等级（1 级「新卡直购」为文字说明）。 */
export function countedRangeOf(kind: CardKind): LevelRange {
  const counted = kind.levels.filter(
    (item) =>
      typeof item.shards === 'number' ||
      typeof item.universalShards === 'number' ||
      typeof item.coins === 'number',
  );
  return levelRangeOf(counted);
}

function mergeRangeLabels(ranges: LevelRange[]): string | null {
  const labels = [...new Set(ranges.map((item) => item.label).filter((v): v is string => Boolean(v)))];
  return labels.length > 0 ? labels.join(' / ') : null;
}

/** 全部卡种的完整等级范围；各卡种不一致时用「/」并列。 */
export const allLevelRangeLabel = mergeRangeLabels(cardKinds.map((kind) => levelRangeOf(kind.levels)));

/** 全部卡种已计入总计的等级范围。 */
export const countedLevelRangeLabel = mergeRangeLabels(cardKinds.map(countedRangeOf));

/** 未计入总计的等级（如 1 级「新卡直购」），用于生成口径说明。 */
const excludedLevels = [
  ...new Set(
    cardKinds
      .map((kind) => {
        const all = levelRangeOf(kind.levels);
        const counted = countedRangeOf(kind);
        if (all.min === null || counted.min === null || counted.min <= all.min) return null;
        return all.min;
      })
      .filter((value): value is number => value !== null),
  ),
];

/** 卡牌总计口径的一句话说明，首页与卡牌页共用。 */
export const cardTotalsNote = countedLevelRangeLabel
  ? `总计为 ${countedLevelRangeLabel} 级数值合计${
      excludedLevels.length > 0 ? `，${excludedLevels.join('、')} 级「新卡直购」未计入` : ''
    }`
  : '总计以源表合计行为准';

/** 数字格式化：null → 「—」 */
export function num(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? numberFormatter.format(value) : '—';
}

/** 年份文案：null 时输出「年份待核对」，避免出现「null年」。 */
export function yearText(year: number | null | undefined): string {
  return typeof year === 'number' && Number.isFinite(year) ? `${year}年` : '年份待核对';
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

export const meta = clan.meta;
export const wheel = clan.wheel;