/** 仅切分、trim、去空，不去重（用于统计重复项数量） */
export function splitNicknames(text: string): string[];

/** 名单解析：换行 / 逗号 / 中文逗号 / 分号 / 顿号分隔，trim、去空、按首次出现顺序去重 */
export function parseNicknames(text: string): string[];

/** Fisher–Yates 不放回抽取；非法人数或名单为空返回 null，不修改传入数组 */
export function drawUniqueWinners(
  participants: string[],
  count: number,
  randomFn?: () => number,
): string[] | null;

/** 签条滚动序列：最后一项固定为首位中奖者 */
export function buildReelSequence(
  participants: string[],
  firstWinner: string,
  minLength?: number,
): string[];