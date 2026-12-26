/**
 * 自定义抽奖过程视频：本地用 Canvas 2D + MediaRecorder 生成，不上传、不依赖第三方库。
 * 本文件只负责“选格式、算时长、画帧”，录制与下载由页面完成；纯函数部分可被 node:test 直接导入。
 */
import { buildReelSequence } from './custom-draw.mjs';

export const VIDEO_WIDTH = 1280;
export const VIDEO_HEIGHT = 720;
export const VIDEO_FPS = 30;

/** 按优先级尝试的容器/编码，MP4 优先，WebM 回退 */
export const VIDEO_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

/** 选出当前浏览器支持的 MIME；都不支持返回 null */
export function pickVideoMimeType(isSupported) {
  const check =
    typeof isSupported === 'function'
      ? isSupported
      : (mime) => {
          const recorder = globalThis.MediaRecorder;
          return Boolean(
            recorder &&
              typeof recorder.isTypeSupported === 'function' &&
              recorder.isTypeSupported(mime),
          );
        };
  for (const mime of VIDEO_MIME_CANDIDATES) {
    try {
      if (check(mime)) return mime;
    } catch {
      /* 单个格式探测失败不影响其它候选 */
    }
  }
  return null;
}

/**
 * 按候选顺序实际尝试构造 MediaRecorder：先查 isTypeSupported，再 try/catch 构造，失败换下一个。
 * 返回 { recorder, mime }，全部失败返回 null。
 */
export function createVideoRecorder(stream, options = {}) {
  const Recorder = options.MediaRecorderClass ?? globalThis.MediaRecorder;
  if (typeof Recorder !== 'function') return null;

  const isSupported =
    options.isTypeSupported ??
    ((mime) => {
      try {
        return typeof Recorder.isTypeSupported === 'function' ? Boolean(Recorder.isTypeSupported(mime)) : true;
      } catch {
        return false;
      }
    });

  for (const mime of VIDEO_MIME_CANDIDATES) {
    try {
      if (!isSupported(mime)) continue;
      const recorder = new Recorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 });
      return { recorder, mime };
    } catch {
      /* 构造失败：继续尝试下一个候选 */
    }
  }
  return null;
}

export function videoExtensionFor(mime) {
  return typeof mime === 'string' && mime.includes('mp4') ? 'mp4' : 'webm';
}

const INTRO_MS = 800;
const PER_WINNER_MS = 1000;
const SPIN_MS = 700;
const OUTRO_MS = 1200;

/** 片头 0.8s + 每位 1.0s + 片尾停留 1.2s */
export function drawVideoDurationMs(winnerCount) {
  const count = Number.isInteger(winnerCount) && winnerCount > 0 ? winnerCount : 1;
  return INTRO_MS + PER_WINNER_MS * count + OUTRO_MS;
}

/** 逐位时间轴：每位 700ms 滚动 + 300ms 揭晓，片尾 1.2s 停留 */
export function videoTimeline(winnerCount) {
  const count = Number.isInteger(winnerCount) && winnerCount > 0 ? winnerCount : 1;
  return {
    introEnd: INTRO_MS,
    perWinner: PER_WINNER_MS,
    spinMs: SPIN_MS,
    revealAt: Array.from({ length: count }, (_, index) => INTRO_MS + index * PER_WINNER_MS + SPIN_MS),
    outroStart: INTRO_MS + PER_WINNER_MS * count,
    total: INTRO_MS + PER_WINNER_MS * count + OUTRO_MS,
  };
}

export function videoFileName(mime, date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  const stamp =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `mengHang-draw-${stamp}.${videoExtensionFor(mime)}`;
}

export function buildVideoSequence(participants, firstWinner) {
  return buildReelSequence(participants, firstWinner, 40);
}

/* --------------------------------- 片尾布局 -------------------------------- */

const LAYOUT_MARGIN_X = 80;
const LAYOUT_TOP = 190;
const LAYOUT_BOTTOM_GAP = 110;

/**
 * 片尾中奖名单布局：1–4 人单列、5–10 人两列、更多人三列；
 * 行高与字号随人数收缩，保证 1280×720 内不越界、不重叠。
 */
export function computeWinnerLayout(winnerCount, width = VIDEO_WIDTH, height = VIDEO_HEIGHT) {
  const count = Number.isInteger(winnerCount) && winnerCount > 0 ? winnerCount : 1;
  const areaWidth = width - LAYOUT_MARGIN_X * 2;
  const areaHeight = height - LAYOUT_TOP - LAYOUT_BOTTOM_GAP;
  const columns = count <= 4 ? 1 : count <= 10 ? 2 : 3;
  const rows = Math.ceil(count / columns);
  const gapX = columns === 1 ? 0 : 48;
  const columnWidth = (areaWidth - gapX * (columns - 1)) / columns;
  const rowHeight = areaHeight / rows;
  const nameSize = Math.max(
    16,
    Math.min(columns === 1 ? 34 : 28, Math.floor(Math.min(rowHeight * 0.44, columnWidth * 0.16))),
  );
  return {
    count,
    columns,
    rows,
    left: LAYOUT_MARGIN_X,
    top: LAYOUT_TOP,
    areaWidth,
    areaHeight,
    gapX,
    columnWidth,
    rowHeight,
    nameSize,
  };
}

/** 中奖卡矩形：供绘制与测试共用，保证布局计算只有一份 */
export function winnerCardRects(winnerCount, width = VIDEO_WIDTH, height = VIDEO_HEIGHT) {
  const layout = computeWinnerLayout(winnerCount, width, height);
  const rects = [];
  for (let index = 0; index < layout.count; index += 1) {
    const column = index % layout.columns;
    const row = Math.floor(index / layout.columns);
    rects.push({
      x: layout.left + column * (layout.columnWidth + layout.gapX),
      y: layout.top + row * layout.rowHeight,
      width: layout.columnWidth,
      height: layout.rowHeight,
    });
  }
  return rects;
}

/* --------------------------------- 绘制常量 -------------------------------- */

const SERIF = '"Songti SC","STSong","SimSun","Source Han Serif SC","Noto Serif CJK SC",Georgia,serif';
const SANS = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';
const MONO = 'ui-monospace,"SFMono-Regular","Cascadia Mono","Segoe UI Mono",monospace';

const COLOR = {
  bg: '#070b14',
  surface: '#0e1626',
  surfaceSoft: 'rgba(242,181,68,0.06)',
  border: 'rgba(148,163,184,0.18)',
  borderStrong: 'rgba(148,163,184,0.34)',
  text: '#f4f7fb',
  dim: '#94a3b8',
  faint: '#8a98b2',
  gold: '#f2b544',
};

const REEL_ROWS = 5;
const REEL_ROW_H = 72;
const WINDOW_TOP = 176;
const WINDOW_LEFT = 240;
const WINDOW_WIDTH = VIDEO_WIDTH - WINDOW_LEFT * 2;

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const easeOutCubic = (value) => 1 - (1 - clamp01(value)) ** 3;

function setFont(ctx, size, family, weight = '400') {
  ctx.font = `${weight} ${size}px ${family}`;
}

/** 超宽文本截断为「…」，避免长昵称越界 */
function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = [...text];
  let cut = chars.length;
  while (cut > 1 && ctx.measureText(`${chars.slice(0, cut).join('')}…`).width > maxWidth) {
    cut -= 1;
  }
  return `${chars.slice(0, cut).join('')}…`;
}

function paintBackground(ctx) {
  ctx.fillStyle = COLOR.bg;
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  ctx.strokeStyle = 'rgba(148,163,184,0.055)';
  ctx.lineWidth = 1;
  for (let x = 80; x < VIDEO_WIDTH; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, VIDEO_HEIGHT);
    ctx.stroke();
  }
  for (let y = 80; y < VIDEO_HEIGHT; y += 80) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(VIDEO_WIDTH, y + 0.5);
    ctx.stroke();
  }
}

function paintHeader(ctx, participantCount, winnerCount) {
  ctx.textAlign = 'left';
  ctx.fillStyle = COLOR.text;
  setFont(ctx, 26, SERIF, '400');
  ctx.fillText('梦杭家族 · 自定义抽奖', LAYOUT_MARGIN_X, 74);

  ctx.textAlign = 'right';
  ctx.fillStyle = COLOR.faint;
  setFont(ctx, 20, SANS, '400');
  ctx.fillText(`参与 ${participantCount} 人 · 抽取 ${winnerCount} 位`, VIDEO_WIDTH - LAYOUT_MARGIN_X, 74);

  ctx.strokeStyle = COLOR.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(LAYOUT_MARGIN_X, 100.5);
  ctx.lineTo(VIDEO_WIDTH - LAYOUT_MARGIN_X, 100.5);
  ctx.stroke();
}

function paintIntro(ctx, participantCount, winnerCount) {
  ctx.textAlign = 'center';

  ctx.fillStyle = COLOR.text;
  setFont(ctx, 66, SERIF, '400');
  ctx.fillText('梦杭家族', VIDEO_WIDTH / 2, 318);

  ctx.fillStyle = COLOR.gold;
  setFont(ctx, 24, SANS, '400');
  ctx.fillText('自 定 义 抽 奖', VIDEO_WIDTH / 2, 372);

  ctx.fillStyle = COLOR.dim;
  setFont(ctx, 22, SANS, '400');
  ctx.fillText(`参与 ${participantCount} 人 · 抽取 ${winnerCount} 位`, VIDEO_WIDTH / 2, 424);

  ctx.strokeStyle = COLOR.borderStrong;
  ctx.beginPath();
  ctx.moveTo(VIDEO_WIDTH / 2 - 120, 456.5);
  ctx.lineTo(VIDEO_WIDTH / 2 + 120, 456.5);
  ctx.stroke();
}

function paintReel(ctx, sequence, winnerIndex, progress) {
  const offset = easeOutCubic(progress) * winnerIndex * REEL_ROW_H;

  ctx.fillStyle = COLOR.surface;
  ctx.fillRect(WINDOW_LEFT, WINDOW_TOP, WINDOW_WIDTH, REEL_ROWS * REEL_ROW_H);

  ctx.fillStyle = COLOR.surfaceSoft;
  ctx.fillRect(WINDOW_LEFT, WINDOW_TOP + 2 * REEL_ROW_H, WINDOW_WIDTH, REEL_ROW_H);

  ctx.save();
  ctx.beginPath();
  ctx.rect(WINDOW_LEFT, WINDOW_TOP, WINDOW_WIDTH, REEL_ROWS * REEL_ROW_H);
  ctx.clip();

  ctx.textAlign = 'center';
  setFont(ctx, 30, SERIF, '400');
  const base = Math.floor(offset / REEL_ROW_H);
  const frac = offset - base * REEL_ROW_H;
  for (let slot = 0; slot < REEL_ROWS; slot += 1) {
    const index = base - 2 + slot;
    if (index < 0 || index >= sequence.length) continue;
    const top = WINDOW_TOP + slot * REEL_ROW_H - frac;
    ctx.fillStyle = slot === 2 ? COLOR.text : COLOR.dim;
    ctx.fillText(
      fitText(ctx, sequence[index], WINDOW_WIDTH - 80),
      WINDOW_LEFT + WINDOW_WIDTH / 2,
      top + REEL_ROW_H / 2 + 11,
    );
  }
  ctx.restore();

  ctx.strokeStyle = COLOR.border;
  ctx.lineWidth = 1;
  for (let row = 0; row <= REEL_ROWS; row += 1) {
    const y = WINDOW_TOP + row * REEL_ROW_H + 0.5;
    ctx.beginPath();
    ctx.moveTo(WINDOW_LEFT, y);
    ctx.lineTo(WINDOW_LEFT + WINDOW_WIDTH, y);
    ctx.stroke();
  }

  ctx.strokeStyle = COLOR.gold;
  for (const row of [2, 3]) {
    const y = WINDOW_TOP + row * REEL_ROW_H + 0.5;
    ctx.beginPath();
    ctx.moveTo(WINDOW_LEFT, y);
    ctx.lineTo(WINDOW_LEFT + WINDOW_WIDTH, y);
    ctx.stroke();
  }
}

/** 滚动期间已揭晓的中奖者，以签条标签累加显示在窗口下方 */
function paintRevealedChips(ctx, winners, revealed) {
  const top = WINDOW_TOP + REEL_ROWS * REEL_ROW_H + 46;
  const maxRight = VIDEO_WIDTH - LAYOUT_MARGIN_X;
  let x = LAYOUT_MARGIN_X;
  let y = top;

  ctx.textAlign = 'left';
  for (let index = 0; index < revealed; index += 1) {
    const order = String(index + 1).padStart(2, '0');
    const name = winners[index];
    setFont(ctx, 18, MONO, '400');
    const orderWidth = ctx.measureText(order).width;
    setFont(ctx, 20, SERIF, '400');
    const nameWidth = Math.min(ctx.measureText(name).width, 220);
    const chipWidth = orderWidth + nameWidth + 44;

    if (x + chipWidth > maxRight) {
      x = LAYOUT_MARGIN_X;
      y += 48;
    }

    ctx.strokeStyle = COLOR.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y - 26.5, chipWidth, 38);

    ctx.fillStyle = COLOR.gold;
    setFont(ctx, 18, MONO, '400');
    ctx.fillText(order, x + 14, y);

    ctx.fillStyle = COLOR.text;
    setFont(ctx, 20, SERIF, '400');
    ctx.fillText(fitText(ctx, name, 220), x + 14 + orderWidth + 16, y);

    x += chipWidth + 16;
  }
}

function paintPhaseLabel(ctx, index, total, name) {
  ctx.textAlign = 'center';
  if (name) {
    ctx.fillStyle = COLOR.gold;
    setFont(ctx, 20, SANS, '400');
    ctx.fillText(`第 ${index + 1} / ${total} 位：${name}`, VIDEO_WIDTH / 2, VIDEO_HEIGHT - 62);
  } else {
    ctx.fillStyle = COLOR.dim;
    setFont(ctx, 20, SANS, '400');
    ctx.fillText(`抽取第 ${index + 1} / ${total} 位…`, VIDEO_WIDTH / 2, VIDEO_HEIGHT - 62);
  }
}

function paintFinalWinners(ctx, winners, elapsed) {
  const layout = computeWinnerLayout(winners.length);
  const rects = winnerCardRects(winners.length);
  const opacity = clamp01(elapsed / 240);

  ctx.save();
  ctx.globalAlpha = opacity;
  for (let index = 0; index < rects.length; index += 1) {
    const rect = rects[index];
    const baseline = rect.y + rect.height / 2;

    ctx.textAlign = 'left';
    ctx.fillStyle = COLOR.gold;
    setFont(ctx, Math.max(16, Math.round(layout.nameSize * 0.62)), MONO, '400');
    ctx.fillText(String(index + 1).padStart(2, '0'), rect.x, baseline);

    ctx.fillStyle = COLOR.text;
    setFont(ctx, layout.nameSize, SERIF, '400');
    const nameX = rect.x + Math.max(46, layout.nameSize * 1.6);
    const maxNameWidth = Math.max(40, rect.x + rect.width - nameX - 8);
    ctx.fillText(fitText(ctx, winners[index], maxNameWidth), nameX, baseline + layout.nameSize * 0.3);

    ctx.strokeStyle = COLOR.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rect.x, rect.y + rect.height - 0.5);
    ctx.lineTo(rect.x + rect.width, rect.y + rect.height - 0.5);
    ctx.stroke();
  }
  ctx.restore();

  ctx.textAlign = 'right';
  ctx.fillStyle = COLOR.faint;
  setFont(ctx, 18, SANS, '400');
  ctx.fillText('梦杭家族 · 自定义抽奖', VIDEO_WIDTH - LAYOUT_MARGIN_X, VIDEO_HEIGHT - 54);
}

/**
 * 绘制视频的某一帧。
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ participants: string[], winners: string[], timeMs: number }} frame
 */
export function drawVideoFrame(ctx, frame) {
  const { participants, winners, timeMs } = frame;
  const count = winners.length;
  const timeline = videoTimeline(count);
  paintBackground(ctx);

  if (timeMs < timeline.introEnd) {
    paintIntro(ctx, participants.length, count);
    return;
  }

  if (timeMs >= timeline.outroStart) {
    paintHeader(ctx, participants.length, count);
    paintFinalWinners(ctx, winners, timeMs - timeline.outroStart);
    return;
  }

  const index = Math.min(count - 1, Math.floor((timeMs - timeline.introEnd) / timeline.perWinner));
  const phase = timeMs - timeline.introEnd - index * timeline.perWinner;
  const progress = clamp01(phase / timeline.spinMs);
  const settled = phase >= timeline.spinMs;

  const sequence = buildVideoSequence(participants, winners[index]);
  const filler = participants.filter((name) => name !== winners[index]).slice(0, 2);
  const rows = [...sequence, ...(filler.length > 0 ? filler : [winners[index], winners[index]])];

  paintHeader(ctx, participants.length, count);
  paintReel(ctx, rows, sequence.length - 1, progress);
  paintRevealedChips(ctx, winners, settled ? index + 1 : index);
  paintPhaseLabel(ctx, index, count, settled ? winners[index] : null);
}