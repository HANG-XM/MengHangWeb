#!/usr/bin/env node
/**
 * 从仓库根目录的 Clan.xlsx 生成 src/data/clan.generated.json。
 *
 * 原则：
 * - 只按「工作表名称」和「表头文字」定位数据，不依赖 sheet 顺序与列号。
 * - 完整成员 ID 仅在本脚本内部用于校验与脱敏，输出只包含 idMasked。
 * - 结构性错误（文件损坏、缺表、缺表头）直接失败；单行异常保留原始值并告警。
 */
import ExcelJS from 'exceljs';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 默认读取仓库根目录的 Clan.xlsx；可选参数仅用于本地校验（如打乱工作表顺序后的副本）。
const SOURCE_ARG = process.argv[2] ? path.resolve(process.argv[2]) : null;
const SOURCE_FILE = SOURCE_ARG ? path.basename(SOURCE_ARG) : 'Clan.xlsx';
const SOURCE = SOURCE_ARG ?? path.join(ROOT, SOURCE_FILE);
const OUT_DIR = path.join(ROOT, 'src', 'data');
const OUT_FILE = path.join(OUT_DIR, 'clan.generated.json');

/** @type {Array<{code: string, message: string, sheet?: string, row?: number}>} */
const warnings = [];
const sensitiveIds = new Set();

function warn(code, message, extra = {}) {
  warnings.push({ code, message, ...extra });
}

function fail(message) {
  console.error(`\n✖ 数据构建失败：${message}\n`);
  process.exit(1);
}

/* ---------------------------------- 通用工具 --------------------------------- */

const EMPTY = Symbol('empty');

function isDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

/** 读取单元格，公式取工作簿缓存结果。合并区域内的从属单元格视为空，值统一取主单元格。 */
function readCell(cell) {
  if (!cell) return { value: EMPTY, formula: false, cached: false };
  if (cell.master && cell.master.address !== cell.address) {
    return { value: EMPTY, formula: false, cached: false };
  }
  let value = cell.value;
  if (value === null || value === undefined) return { value: EMPTY, formula: false, cached: false };
  if (typeof value === 'object' && !isDate(value)) {
    if ('richText' in value) {
      return { value: value.richText.map((part) => part.text).join(''), formula: false, cached: false };
    }
    if ('formula' in value || 'sharedFormula' in value) {
      const result = value.result;
      if (result === null || result === undefined) return { value: EMPTY, formula: true, cached: false };
      if (typeof result === 'object') {
        if ('richText' in result) {
          return { value: result.richText.map((part) => part.text).join(''), formula: true, cached: true };
        }
        if ('error' in result) return { value: EMPTY, formula: true, cached: false };
      }
      return { value: result, formula: true, cached: true };
    }
    if ('error' in value) return { value: EMPTY, formula: false, cached: false };
    if ('text' in value) return { value: value.text, formula: false, cached: false };
  }
  return { value, formula: false, cached: false };
}

function textOf(cell) {
  const { value } = readCell(cell);
  if (value === EMPTY) return '';
  if (isDate(value)) return formatDate(value);
  return String(value).replace(/\u00a0/g, ' ').trim();
}

function normalizeHeader(text) {
  return String(text)
    .replace(/[\u00a0\s]/g, '')
    .replace(/[:：]$/, '')
    .replace(/^\ufeff/, '');
}

function toInteger(value) {
  if (value === EMPTY || value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.trunc(value) : null;
  }
  const text = String(value).replace(/[,，\s]/g, '');
  const matched = text.match(/^-?\d+(?:\.\d+)?$/);
  if (!matched) return null;
  const num = Number(text);
  return Number.isFinite(num) ? Math.trunc(num) : null;
}

/** 统一日期输出为 YYYY-MM-DD，全部使用 UTC 分量，避免本地时区偏移。 */
function formatDate(date) {
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

function serialToDate(serial) {
  if (!Number.isFinite(serial) || serial <= 0) return null;
  const ms = EXCEL_EPOCH + Math.round(serial) * 86400000;
  return new Date(ms);
}

function daysBetween(startIso, endIso) {
  if (!startIso || !endIso) return null;
  return Math.round((Date.parse(`${endIso}T00:00:00Z`) - Date.parse(`${startIso}T00:00:00Z`)) / 86400000);
}

/** Excel 日期 / 序列号 / 文本 → YYYY-MM-DD */
function toIsoDate(value, ctx) {
  if (value === EMPTY || value === null || value === undefined || value === '') return { iso: null, empty: true };
  if (isDate(value)) return { iso: formatDate(value), empty: false };
  if (typeof value === 'number') {
    const date = serialToDate(value);
    if (!date) return { iso: null, empty: true };
    return { iso: formatDate(date), empty: false };
  }
  const text = String(value).trim();
  if (!text) return { iso: null, empty: true };
  const matched = text.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/);
  if (matched) {
    const [, y, m, d] = matched;
    const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
    if (date.getUTCMonth() === Number(m) - 1 && date.getUTCDate() === Number(d)) {
      return { iso: formatDate(date), empty: false };
    }
  }
  warn('DATE_INVALID', `无法解析日期「${text}」`, ctx);
  return { iso: null, empty: false };
}

/** 长度规则见 README：>=8 前3后3，5-7 前2后2，3-4 前1后1，<=2 全星。 */
function maskId(id) {
  const text = String(id);
  const len = text.length;
  if (len >= 8) return `${text.slice(0, 3)}${'*'.repeat(len - 6)}${text.slice(-3)}`;
  if (len >= 5) return `${text.slice(0, 2)}${'*'.repeat(len - 4)}${text.slice(-2)}`;
  if (len >= 3) return `${text.slice(0, 1)}${'*'.repeat(len - 2)}${text.slice(-1)}`;
  return '*'.repeat(len);
}

function normalizeId(value, ctx) {
  if (value === EMPTY || value === null || value === undefined) {
    warn('ID_MISSING', '成员 ID 缺失', ctx);
    return null;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      warn('ID_INVALID', `成员 ID 非法：${String(value)}`, ctx);
      return null;
    }
    const id = BigInt(Math.trunc(value)).toString();
    sensitiveIds.add(id);
    return id;
  }
  const text = String(value).normalize('NFKC').trim();
  if (/^\d+$/.test(text)) {
    sensitiveIds.add(text);
    return text;
  }
  if (/^\d+(?:\.\d+)?e[+-]?\d+$/i.test(text)) {
    const id = BigInt(Math.round(Number(text))).toString();
    warn('ID_SCIENTIFIC', `成员 ID「${text}」为科学计数法，已转为十进制字符串`, ctx);
    sensitiveIds.add(id);
    return id;
  }
  warn('ID_INVALID', `成员 ID 非数字：「${text}」`, ctx);
  return null;
}

function requireSheet(workbook, name) {
  const sheet = workbook.getWorksheet(name);
  if (!sheet) {
    const available = workbook.worksheets.map((item) => `「${item.name}」`).join('、');
    fail(`缺少必需工作表「${name}」。当前工作簿包含：${available || '（无工作表）'}`);
  }
  return sheet;
}

/** 扫描前若干行，按表头文字命中全部必需列。 */
function findHeaderRow(sheet, required, label) {
  const requiredNormalized = required.map(normalizeHeader);
  const limit = Math.min(sheet.rowCount, 40);
  for (let r = 1; r <= limit; r += 1) {
    const row = sheet.getRow(r);
    /** @type {Map<string, number[]>} */
    const byName = new Map();
    row.eachCell({ includeEmpty: false }, (cell, col) => {
      const text = normalizeHeader(textOf(cell));
      if (!text) return;
      if (!byName.has(text)) byName.set(text, []);
      byName.get(text).push(col);
    });
    if (requiredNormalized.every((name) => byName.has(name))) {
      return { rowNumber: r, byName };
    }
  }
  fail(`工作表「${sheet.name}」缺少必需表头：${required.join('、')}（${label}）`);
  return null;
}

function columnOf(header, name) {
  const cols = header.byName.get(normalizeHeader(name));
  if (!cols || cols.length === 0) fail(`工作表缺少表头「${name}」`);
  return cols[0];
}

function allColumnsOf(header, name) {
  return header.byName.get(normalizeHeader(name)) ?? [];
}

function isBlankRow(row, columns) {
  return columns.every((col) => {
    const { value } = readCell(row.getCell(col));
    return value === EMPTY;
  });
}

/* ----------------------------------- 周排名 ---------------------------------- */

const DATE_RANGE_RE = /^(\d{1,2})([.\-/])(\d{1,2})\s*[-~—–－]\s*(\d{1,2})([.\-/])(\d{1,2})$/;

function buildWeekly(sheet) {
  const header = findHeaderRow(sheet, ['年份', '日期', '周', '名次', '类型', '奖励'], '周排名');
  const cols = {
    year: columnOf(header, '年份'),
    date: columnOf(header, '日期'),
    week: columnOf(header, '周'),
    rank: columnOf(header, '名次'),
    type: columnOf(header, '类型'),
    reward: columnOf(header, '奖励'),
  };
  const records = [];
  const seenWeeks = new Map();
  /** 记录原始行顺序上的年份，用于检测年份区块断层 */
  const yearSequence = [];

  for (let r = header.rowNumber + 1; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    if (isBlankRow(row, Object.values(cols))) continue;

    const ctx = { sheet: sheet.name, row: r };
    const issues = [];
    const rawSeason = textOf(row.getCell(cols.year));
    const seasonMatch = rawSeason.match(/^(\d{4})\s*([上下])?$/);
    const year = seasonMatch ? Number(seasonMatch[1]) : null;
    const half = seasonMatch && seasonMatch[2] ? seasonMatch[2] : null;
    if (year === null) {
      issues.push('YEAR_INVALID');
      warn('YEAR_INVALID', `年份无法解析：「${rawSeason}」`, ctx);
    } else {
      yearSequence.push({ row: r, year });
    }

    const weekText = textOf(row.getCell(cols.week));
    const weekMatched = weekText.match(/(\d{1,2})\s*周/);
    const week = weekMatched ? Number(weekMatched[1]) : null;
    if (week === null) {
      issues.push('WEEK_INVALID');
      warn('WEEK_INVALID', `周次无法解析：「${weekText}」`, ctx);
    }

    const rawRange = textOf(row.getCell(cols.date));
    let startDate = null;
    let endDate = null;
    const rangeMatch = rawRange.replace(/\u2014/g, '-').match(DATE_RANGE_RE);
    if (!rangeMatch) {
      issues.push('DATE_INVALID');
      warn('DATE_INVALID', `日期范围无法解析：「${rawRange}」`, ctx);
    } else {
      const [, sm, sepA, sd, em, sepB, ed] = rangeMatch;
      if (sepA !== '.' || sepB !== '.') {
        issues.push('DATE_SEPARATOR_MIXED');
        warn('DATE_SEPARATOR_MIXED', `日期分隔符混用：「${rawRange}」`, ctx);
      }
      const startMonth = Number(sm);
      const startDay = Number(sd);
      const endMonth = Number(em);
      const endDay = Number(ed);
      const baseYear = year ?? 1970;
      let start = new Date(Date.UTC(baseYear, startMonth - 1, startDay));
      let end = new Date(Date.UTC(baseYear, endMonth - 1, endDay));
      if (end.getTime() < start.getTime()) {
        end = new Date(Date.UTC(baseYear + 1, endMonth - 1, endDay));
      }
      const validStart =
        start.getUTCMonth() === startMonth - 1 && start.getUTCDate() === startDay;
      const validEnd = end.getUTCMonth() === endMonth - 1 && end.getUTCDate() === endDay;
      if (!validStart || !validEnd) {
        issues.push('DATE_INVALID');
        warn('DATE_INVALID', `日期数值越界：「${rawRange}」`, ctx);
      } else {
        startDate = formatDate(start);
        endDate = formatDate(end);
        const span = daysBetween(startDate, endDate);
        // 赛季首尾周会被截断（不足 7 天）属正常；只有超长跨度才是异常。
        if (span !== null && span > 6) {
          issues.push('DATE_SPAN_UNUSUAL');
          warn(
            'DATE_SPAN_UNUSUAL',
            `日期范围跨度异常：「${rawRange}」跨 ${span + 1} 天（通常 7 天）`,
            ctx,
          );
        }
      }
    }

    const rank = toInteger(readCell(row.getCell(cols.rank)).value);
    if (rank === null) {
      issues.push('RANK_INVALID');
      warn('RANK_INVALID', `名次无法解析：第 ${r} 行`, ctx);
    }

    const rewardCell = readCell(row.getCell(cols.reward));
    let reward = null;
    let rewardPending = false;
    if (rewardCell.value === EMPTY) {
      rewardPending = true;
      issues.push('REWARD_MISSING');
      warn('REWARD_MISSING', '奖励为空', ctx);
    } else if (rewardCell.formula && !rewardCell.cached) {
      rewardPending = true;
      issues.push('FORMULA_NO_CACHE');
      warn('FORMULA_NO_CACHE', '奖励为公式单元格但工作簿无缓存结果，请在 Excel 中重新计算后保存', ctx);
    } else {
      reward = String(rewardCell.value).trim();
    }

    if (year !== null && week !== null) {
      const key = `${year}-${half ?? ''}-${week}`;
      if (seenWeeks.has(key)) {
        issues.push('DUPLICATE_WEEK');
        warn(
          'DUPLICATE_WEEK',
          `${year}${half ?? ''} 第 ${week} 周重复出现（第 ${seenWeeks.get(key)} 行与第 ${r} 行），保留两条记录`,
          ctx,
        );
      } else {
        seenWeeks.set(key, r);
      }
    }

    records.push({
      season: rawSeason,
      year,
      half,
      week,
      weekLabel: weekText,
      dateRange: rawRange,
      startDate,
      endDate,
      rank,
      type: textOf(row.getCell(cols.type)) || null,
      reward,
      rewardPending,
      needsReview: issues.some((code) => code !== 'DATE_SPAN_UNUSUAL'),
      issues,
      sourceRow: r,
    });
  }

  // 年排名表按「最新在前」维护；若某个年份区块跳过了中间年份（例如 2021 紧跟在 2025 之后），
  // 说明记录被追加到了错误的位置，需要提示但不阻断。
  const yearBlocks = [];
  for (const item of yearSequence) {
    const lastBlock = yearBlocks[yearBlocks.length - 1];
    if (lastBlock && lastBlock.year === item.year) lastBlock.endRow = item.row;
    else yearBlocks.push({ year: item.year, startRow: item.row, endRow: item.row });
  }
  for (let i = 1; i < yearBlocks.length; i += 1) {
    const prev = yearBlocks[i - 1];
    const block = yearBlocks[i];
    if (block.year < prev.year - 1) {
      warn(
        'YEAR_SEQUENCE_GAP',
        `第 ${block.startRow}–${block.endRow} 行的 ${block.year} 年记录排在第 ${prev.startRow}–${prev.endRow} 行的 ${prev.year} 年记录之后，年份不连续`,
        { sheet: sheet.name, row: block.startRow },
      );
    }
  }

  records.sort((a, b) => {
    if (a.endDate && b.endDate && a.endDate !== b.endDate) return a.endDate < b.endDate ? 1 : -1;
    if (a.endDate && !b.endDate) return -1;
    if (!a.endDate && b.endDate) return 1;
    if (a.startDate && b.startDate && a.startDate !== b.startDate) return a.startDate < b.startDate ? 1 : -1;
    return a.sourceRow - b.sourceRow;
  });

  return records;
}

/* ----------------------------------- 月排名 ---------------------------------- */

function buildMonthly(sheet) {
  const header = findHeaderRow(sheet, ['年份', '月份', '名次', '类型', '奖励'], '月排名');
  const cols = {
    year: columnOf(header, '年份'),
    month: columnOf(header, '月份'),
    rank: columnOf(header, '名次'),
    type: columnOf(header, '类型'),
    reward: columnOf(header, '奖励'),
  };
  const records = [];
  const seenMonths = new Map();

  for (let r = header.rowNumber + 1; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    if (isBlankRow(row, Object.values(cols))) continue;
    const ctx = { sheet: sheet.name, row: r };
    const issues = [];

    const year = toInteger(readCell(row.getCell(cols.year)).value);
    if (year === null) {
      issues.push('YEAR_INVALID');
      warn('YEAR_INVALID', `年份无法解析：第 ${r} 行`, ctx);
    }

    const monthText = textOf(row.getCell(cols.month));
    const monthMatched = monthText.match(/(\d{1,2})\s*月/);
    let month = monthMatched ? Number(monthMatched[1]) : null;
    if (month === null || month < 1 || month > 12) {
      month = null;
      issues.push('MONTH_INVALID');
      warn('MONTH_INVALID', `月份无法解析：「${monthText}」`, ctx);
    }

    const rank = toInteger(readCell(row.getCell(cols.rank)).value);
    if (rank === null) {
      issues.push('RANK_INVALID');
      warn('RANK_INVALID', `名次无法解析：第 ${r} 行`, ctx);
    }

    const rewardCell = readCell(row.getCell(cols.reward));
    let reward = null;
    let rewardPending = false;
    if (rewardCell.value === EMPTY) {
      rewardPending = true;
      issues.push('REWARD_MISSING');
      warn('REWARD_MISSING', '奖励为空', ctx);
    } else if (rewardCell.formula && !rewardCell.cached) {
      rewardPending = true;
      issues.push('FORMULA_NO_CACHE');
      warn('FORMULA_NO_CACHE', '奖励为公式单元格但工作簿无缓存结果，请在 Excel 中重新计算后保存', ctx);
    } else {
      reward = String(rewardCell.value).trim();
    }

    if (year !== null && month !== null) {
      const key = `${year}-${month}`;
      if (seenMonths.has(key)) {
        issues.push('DUPLICATE_MONTH');
        warn('DUPLICATE_MONTH', `${year} 年 ${month} 月重复出现，保留两条记录`, ctx);
      } else {
        seenMonths.set(key, r);
      }
    }

    records.push({
      year,
      month,
      monthLabel: monthText,
      rank,
      type: textOf(row.getCell(cols.type)) || null,
      reward,
      rewardPending,
      needsReview: issues.length > 0,
      issues,
      sourceRow: r,
    });
  }

  records.sort((a, b) => {
    if (a.year !== null && b.year !== null && a.year !== b.year) return b.year - a.year;
    if (a.year !== null && b.year === null) return -1;
    if (a.year === null && b.year !== null) return 1;
    if (a.month !== null && b.month !== null && a.month !== b.month) return b.month - a.month;
    if (a.month !== null && b.month === null) return -1;
    if (a.month === null && b.month !== null) return 1;
    return a.sourceRow - b.sourceRow;
  });

  return records;
}

/* ---------------------------------- 活跃奖励 --------------------------------- */

function buildRewards(sheet) {
  const header = findHeaderRow(sheet, ['年份', '昵称', 'ID', '奖励', '周'], '活跃奖励');
  const cols = {
    year: columnOf(header, '年份'),
    name: columnOf(header, '昵称'),
    id: columnOf(header, 'ID'),
    reward: columnOf(header, '奖励'),
    week: columnOf(header, '周'),
  };
  /** @type {Map<string, {key: string, year: number|null, week: number|null, weekLabel: string, needsReview: boolean, members: any[]}>} */
  const groups = new Map();
  const groupOrder = [];

  for (let r = header.rowNumber + 1; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    if (isBlankRow(row, Object.values(cols))) continue;
    const ctx = { sheet: sheet.name, row: r };
    const issues = [];

    const year = toInteger(readCell(row.getCell(cols.year)).value);
    if (year === null) {
      issues.push('YEAR_INVALID');
      warn('YEAR_INVALID', `年份无法解析：第 ${r} 行`, ctx);
    }

    const weekLabel = textOf(row.getCell(cols.week));
    const weekMatched = weekLabel.match(/(\d{1,2})\s*周/);
    const week = weekMatched ? Number(weekMatched[1]) : null;
    if (week === null) {
      issues.push('WEEK_INVALID');
      warn('WEEK_INVALID', `周次无法解析：「${weekLabel}」`, ctx);
    }

    const name = textOf(row.getCell(cols.name));
    if (!name) {
      issues.push('NAME_MISSING');
      warn('NAME_MISSING', '昵称为空', ctx);
    }

    const id = normalizeId(readCell(row.getCell(cols.id)).value, ctx);
    if (id === null) issues.push('ID_INVALID');

    const rewardCell = readCell(row.getCell(cols.reward));
    let reward = null;
    if (rewardCell.value === EMPTY) {
      issues.push('REWARD_MISSING');
      warn('REWARD_MISSING', '奖励为空', ctx);
    } else if (rewardCell.formula && !rewardCell.cached) {
      issues.push('FORMULA_NO_CACHE');
      warn('FORMULA_NO_CACHE', '奖励为公式单元格但工作簿无缓存结果', ctx);
    } else {
      reward = String(rewardCell.value).trim();
    }

    const key = `${year ?? 'unknown'}-${week ?? 'unknown'}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        year,
        week,
        weekLabel: weekLabel || '周次待核对',
        needsReview: year === null || week === null,
        members: [],
      });
      groupOrder.push(key);
    }
    const group = groups.get(key);
    if (year === null || week === null) group.needsReview = true;
    group.members.push({
      name: name || '昵称待核对',
      idMasked: id === null ? null : maskId(id),
      reward,
      needsReview: issues.length > 0,
      sourceRow: r,
    });
  }

  const list = groupOrder.map((key) => groups.get(key));

  list.sort((a, b) => {
    const ay = a.year ?? -Infinity;
    const by = b.year ?? -Infinity;
    if (ay !== by) return by - ay;
    const aw = a.week ?? -Infinity;
    const bw = b.week ?? -Infinity;
    if (aw !== bw) return bw - aw;
    return 0;
  });

  return list;
}

/* ----------------------------------- 副组长 ---------------------------------- */

function buildLeaders(sheet) {
  const header = findHeaderRow(
    sheet,
    ['ID', '任职名称', '任职状态', '开始时间', '结束时间'],
    '副组长',
  );
  const cols = {
    name: columnOf(header, '任职名称'),
    id: columnOf(header, 'ID'),
    status: columnOf(header, '任职状态'),
    start: columnOf(header, '开始时间'),
    end: columnOf(header, '结束时间'),
  };

  const records = [];
  for (let r = header.rowNumber + 1; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    if (isBlankRow(row, Object.values(cols))) continue;
    const ctx = { sheet: sheet.name, row: r };
    const issues = [];

    const name = textOf(row.getCell(cols.name));
    if (!name) {
      issues.push('NAME_MISSING');
      warn('NAME_MISSING', '任职名称为空', ctx);
    }
    const id = normalizeId(readCell(row.getCell(cols.id)).value, ctx);
    if (id === null) issues.push('ID_INVALID');

    const status = textOf(row.getCell(cols.status));
    const startRaw = readCell(row.getCell(cols.start)).value;
    const endRaw = readCell(row.getCell(cols.end)).value;
    const start = toIsoDate(startRaw, ctx);
    const end = toIsoDate(endRaw, ctx);

    if (!start.iso && !start.empty) issues.push('START_INVALID');
    if (start.empty) {
      issues.push('START_MISSING');
      warn('START_MISSING', '开始时间为空', ctx);
    }

    const onDuty = status.includes('在任');
    const endDate = onDuty ? null : end.iso;
    const tenureDays = endDate ? daysBetween(start.iso, endDate) : null;

    records.push({
      name: name || '名称待核对',
      idMasked: id === null ? null : maskId(id),
      status: status || (onDuty ? '在任' : '状态待核对'),
      startDate: start.iso,
      endDate,
      tenureDays,
      isCurrent: onDuty,
      needsReview: issues.length > 0,
      issues,
      sourceRow: r,
    });
  }

  const byStartDesc = (a, b) => {
    if (a.startDate && b.startDate && a.startDate !== b.startDate) return a.startDate < b.startDate ? 1 : -1;
    if (a.startDate && !b.startDate) return -1;
    if (!a.startDate && b.startDate) return 1;
    return a.sourceRow - b.sourceRow;
  };

  const current = records.filter((item) => item.isCurrent).sort(byStartDesc);
  const history = [...records].sort(byStartDesc);

  if (current.length === 0) warn('LEADERS_EMPTY', '副组长表中没有「在任」成员');

  return { current, history };
}

/* --------------------------------- 道具卡升级 -------------------------------- */

const CARD_HEADERS = ['等级', '碎片', '万能碎片', '白金币'];

function buildCards(sheet) {
  // 1. 定位表头行：包含「等级 / 碎片 / 万能碎片 / 白金币」四个字段
  let headerRowNumber = null;
  let headerTexts = new Map();
  for (let r = 1; r <= Math.min(sheet.rowCount, 40); r += 1) {
    const row = sheet.getRow(r);
    const texts = new Map();
    row.eachCell({ includeEmpty: false }, (cell, col) => {
      const text = normalizeHeader(textOf(cell));
      if (text) texts.set(col, text);
    });
    const values = [...texts.values()];
    if (CARD_HEADERS.every((name) => values.includes(normalizeHeader(name)))) {
      headerRowNumber = r;
      headerTexts = texts;
      break;
    }
  }

  if (headerRowNumber === null) {
    fail(`工作表「${sheet.name}」缺少「等级 / 碎片 / 万能碎片 / 白金币」表头行`);
  }

  const fieldKeys = new Map([
    [normalizeHeader('等级'), 'level'],
    [normalizeHeader('碎片'), 'shards'],
    [normalizeHeader('万能碎片'), 'universalShards'],
    [normalizeHeader('白金币'), 'coins'],
  ]);

  // 2. 取出表头行中属于卡牌字段的列，按列号排序后切分列块。
  const relevantColumns = [...headerTexts.entries()]
    .filter(([, text]) => CARD_HEADERS.some((name) => normalizeHeader(name) === text))
    .map(([col]) => col)
    .sort((a, b) => a - b);

  // 按出现顺序累积列块：某个字段重复出现即视为进入下一个列块。
  // 这样列块顺序、块内列顺序变化都成立，且不依赖固定列号。
  const blocks = [];
  let currentBlock = null;
  for (const col of relevantColumns) {
    const key = fieldKeys.get(headerTexts.get(col));
    if (!key) continue;
    if (!currentBlock || currentBlock.keys.has(key)) {
      currentBlock = { keys: new Set(), columns: [] };
      blocks.push(currentBlock);
    }
    currentBlock.keys.add(key);
    currentBlock.columns.push(col);
    currentBlock[key] = col;
  }

  blocks.forEach((columns, index) => {
    const missing = ['level', 'shards', 'universalShards', 'coins'].filter(
      (key) => typeof columns[key] !== 'number',
    );
    if (missing.length > 0) {
      fail(
        `工作表「${sheet.name}」第 ${index + 1} 个卡牌列块缺少必需表头（等级 / 碎片 / 万能碎片 / 白金币）`,
      );
    }
  });

  // 3. 卡种名称：表头上方最近的非空单元格（标题行，通常为合并单元格）
  const names = blocks.map((columns, index) => {
    for (let r = headerRowNumber - 1; r >= 1; r -= 1) {
      for (const col of columns.columns) {
        const text = textOf(sheet.getRow(r).getCell(col));
        if (text) return text;
      }
    }
    warn('CARD_NAME_MISSING', `第 ${index + 1} 个卡种缺少标题，暂命名为「卡种${index + 1}」`, {
      sheet: sheet.name,
    });
    return `卡种${index + 1}`;
  });

  // 4. 数据行 + 总计行
  const kinds = blocks.map((columns, index) => {
    const levels = [];
    let totalsFromSheet = null;
    let totalsRowNumber = null;

    for (let r = headerRowNumber + 1; r <= sheet.rowCount; r += 1) {
      const row = sheet.getRow(r);
      const levelText = textOf(row.getCell(columns.level));
      const others = ['shards', 'universalShards', 'coins'].map((key) => readCell(row.getCell(columns[key])).value);
      const blank = !levelText && others.every((value) => value === EMPTY);
      if (blank) continue;

      if (/总计/.test(levelText)) {
        totalsRowNumber = r;
        totalsFromSheet = {
          shards: toInteger(readCell(row.getCell(columns.shards)).value),
          universalShards: toInteger(readCell(row.getCell(columns.universalShards)).value),
          coins: toInteger(readCell(row.getCell(columns.coins)).value),
        };
        break;
      }

      const levelMatched = levelText.match(/(\d{1,2})\s*级/);
      const level = levelMatched ? Number(levelMatched[1]) : null;
      if (level === null) {
        warn('CARD_LEVEL_INVALID', `等级无法解析：「${levelText}」`, {
          sheet: sheet.name,
          row: r,
        });
      }

      const readField = (key, fieldLabel) => {
        const cellValue = readCell(row.getCell(columns[key]));
        const text = cellValue.value === EMPTY ? '' : String(cellValue.value).trim();
        if (cellValue.value === EMPTY) return { number: null, text: null, pending: false };
        if (cellValue.formula && !cellValue.cached) {
          warn('FORMULA_NO_CACHE', `${names[index]} ${levelText} 的「${fieldLabel}」公式无缓存结果`, {
            sheet: sheet.name,
            row: r,
          });
          return { number: null, text: null, pending: true };
        }
        const number = toInteger(cellValue.value);
        if (number === null) return { number: null, text: text || null, pending: false };
        return { number, text: null, pending: false };
      };

      const shards = readField('shards', '碎片');
      const universalShards = readField('universalShards', '万能碎片');
      const coins = readField('coins', '白金币');

      levels.push({
        level,
        levelLabel: levelText,
        shards: shards.number,
        shardsText: shards.text,
        universalShards: universalShards.number,
        universalShardsText: universalShards.text,
        coins: coins.number,
        coinsText: coins.text,
        pending: shards.pending || universalShards.pending || coins.pending,
      });
    }

    if (totalsRowNumber === null) {
      warn('CARD_TOTAL_ROW_MISSING', `${names[index]} 缺少总计行，总计改为按数据行求和`, {
        sheet: sheet.name,
      });
    }

    const counted = levels.filter((item) => item.level !== null);
    const sumOf = (key) => counted.reduce((sum, item) => sum + (typeof item[key] === 'number' ? item[key] : 0), 0);
    const computed = {
      shards: sumOf('shards'),
      universalShards: sumOf('universalShards'),
      coins: sumOf('coins'),
    };

    const totals = totalsFromSheet ?? computed;
    const mismatch =
      totalsFromSheet !== null &&
      ['shards', 'universalShards', 'coins'].some((key) => totalsFromSheet[key] !== computed[key]);

    if (mismatch) {
      warn(
        'CARD_TOTAL_MISMATCH',
        `${names[index]} 总计行与数据行求和不一致（总计 ${JSON.stringify(totalsFromSheet)} / 求和 ${JSON.stringify(computed)}），页面展示源数据`,
        { sheet: sheet.name, row: totalsRowNumber ?? undefined },
      );
    }

    const numericLevels = counted
      .filter((item) => typeof item.shards === 'number' || typeof item.universalShards === 'number' || typeof item.coins === 'number')
      .map((item) => item.level);
    const minLevel = numericLevels.length ? Math.min(...numericLevels) : null;
    const maxLevel = numericLevels.length ? Math.max(...numericLevels) : null;

    return {
      key: `kind-${index + 1}`,
      name: names[index],
      levels,
      totals,
      totalsComputed: computed,
      totalsSource: totalsFromSheet === null ? 'computed' : 'sheet',
      totalsMismatch: mismatch,
      countedLevelRange: minLevel !== null && maxLevel !== null ? `${minLevel}–${maxLevel}` : null,
      note:
        minLevel !== null && maxLevel !== null
          ? `总计为 ${minLevel}–${maxLevel} 级数值合计，${Math.min(...counted.map((item) => item.level))} 级「新卡直购」未计入`
          : null,
    };
  });

  return kinds;
}

/* ------------------------------------ 主流程 ---------------------------------- */

async function main() {
  let workbook;
  try {
    workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(SOURCE);
  } catch (error) {
    fail(
      `无法读取 ${SOURCE_FILE}：${error && error.message ? error.message : String(error)}。请确认文件存在、未被其他程序独占且未损坏。`,
    );
  }

  if (!workbook.worksheets || workbook.worksheets.length === 0) {
    fail(`${SOURCE_FILE} 中没有可读取的工作表`);
  }

  const weekly = buildWeekly(requireSheet(workbook, '周排名'));
  const monthly = buildMonthly(requireSheet(workbook, '月排名'));
  const rewardGroups = buildRewards(requireSheet(workbook, '活跃奖励'));
  const leaders = buildLeaders(requireSheet(workbook, '副组长'));
  const cards = buildCards(requireSheet(workbook, '道具卡升级'));

  if (weekly.length === 0) warn('WEEKLY_EMPTY', '周排名没有任何数据行');
  if (monthly.length === 0) warn('MONTHLY_EMPTY', '月排名没有任何数据行');
  if (rewardGroups.length === 0) warn('REWARDS_EMPTY', '活跃奖励没有任何数据行');
  if (cards.length === 0) warn('CARDS_EMPTY', '道具卡升级没有任何卡种');

  const output = {
    meta: {
      sourceFile: SOURCE_FILE,
      generatedAt: new Date().toISOString(),
      counts: {
        weekly: weekly.length,
        monthly: monthly.length,
        rewardGroups: rewardGroups.length,
        rewardMembers: rewardGroups.reduce((sum, group) => sum + group.members.length, 0),
        leadersCurrent: leaders.current.length,
        leadersHistory: leaders.history.length,
        cardKinds: cards.length,
        cardLevels: cards.reduce((sum, kind) => sum + kind.levels.length, 0),
      },
      warnings,
    },
    weekly,
    monthly,
    rewardGroups,
    leaders,
    cards,
  };

  const json = `${JSON.stringify(output, null, 2)}\n`;

  // 安全网：确保完整 ID 没有被写进公开 JSON。
  for (const id of sensitiveIds) {
    if (id.length >= 6 && json.includes(id)) {
      fail(`完整成员 ID（${id.slice(0, 3)}***）出现在输出 JSON 中，已中断构建`);
    }
  }

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(OUT_FILE, json, 'utf8');

  const latestWeekly = weekly[0];
  const latestMonthly = monthly[0];
  const latestGroup = rewardGroups[0];

  console.log(`◆ 数据构建完成：${SOURCE_FILE} → ${path.relative(ROOT, OUT_FILE)}`);
  console.log(
    `  周排名 ${weekly.length} 条` +
      (latestWeekly
        ? `（最新 ${latestWeekly.season} ${latestWeekly.weekLabel} · 名次 ${latestWeekly.rank ?? '待核对'}）`
        : ''),
  );
  console.log(
    `  月排名 ${monthly.length} 条` +
      (latestMonthly
        ? `（最新 ${latestMonthly.year ?? '?'} 年 ${latestMonthly.monthLabel} · 名次 ${latestMonthly.rank ?? '待核对'}）`
        : ''),
  );
  console.log(
    `  活跃奖励 ${rewardGroups.length} 组 / ${output.meta.counts.rewardMembers} 人` +
      (latestGroup ? `（最新 ${latestGroup.year ?? '?'} 年 ${latestGroup.weekLabel} · ${latestGroup.members.length} 人）` : ''),
  );
  console.log(
    `  副组长 ${leaders.current.length} 人在任 / 共 ${leaders.history.length} 条任职记录`,
  );
  console.log(`  道具卡 ${cards.length} 个卡种 / 共 ${output.meta.counts.cardLevels} 级`);

  if (warnings.length > 0) {
    console.log(`\n  ⚠ 数据告警 ${warnings.length} 条（不阻断构建）：`);
    for (const item of warnings) {
      const where = item.sheet ? `[${item.sheet}${item.row ? ` 第${item.row}行` : ''}] ` : '';
      console.log(`   - ${item.code}: ${where}${item.message}`);
    }
  } else {
    console.log('\n  无数据告警。');
  }
  console.log('');
}

main().catch((error) => {
  fail(error && error.stack ? error.stack : String(error));
});