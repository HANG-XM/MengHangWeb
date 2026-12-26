export const VIDEO_WIDTH: number;
export const VIDEO_HEIGHT: number;
export const VIDEO_FPS: number;
export const VIDEO_MIME_CANDIDATES: string[];

/** 选出当前浏览器支持的 MIME；都不支持返回 null */
export function pickVideoMimeType(isSupported?: (mime: string) => boolean): string | null;

/** 实际尝试构造 MediaRecorder：按候选顺序 try/catch，全部失败返回 null */
export function createVideoRecorder(
  stream: MediaStream,
  options?: {
    MediaRecorderClass?: new (stream: MediaStream, options?: MediaRecorderOptions) => MediaRecorder;
    isTypeSupported?: (mime: string) => boolean;
  },
): { recorder: MediaRecorder; mime: string } | null;

/** 容器扩展名：mp4 → mp4，其余 → webm */
export function videoExtensionFor(mime: string): string;

/** 片头 0.8s + 每位 1.0s + 片尾 1.2s */
export function drawVideoDurationMs(winnerCount: number): number;

/** 逐位时间轴：每位 700ms 滚动 + 300ms 揭晓，outroStart 后停留 1.2s */
export function videoTimeline(winnerCount: number): {
  introEnd: number;
  perWinner: number;
  spinMs: number;
  revealAt: number[];
  outroStart: number;
  total: number;
};

/** mengHang-draw-YYYYMMDD-HHmmss.mp4 / .webm */
export function videoFileName(mime: string, date?: Date): string;

/** 滚动名单：长度 40，最后一项为首位中奖者 */
export function buildVideoSequence(participants: string[], firstWinner: string): string[];

export interface WinnerLayout {
  count: number;
  columns: number;
  rows: number;
  left: number;
  top: number;
  areaWidth: number;
  areaHeight: number;
  gapX: number;
  columnWidth: number;
  rowHeight: number;
  nameSize: number;
}

/** 片尾名单布局：1–4 人单列、5–10 人两列、更多人三列 */
export function computeWinnerLayout(
  winnerCount: number,
  width?: number,
  height?: number,
): WinnerLayout;

/** 每张中奖卡的矩形，与绘制共用同一套布局计算 */
export function winnerCardRects(
  winnerCount: number,
  width?: number,
  height?: number,
): { x: number; y: number; width: number; height: number }[];

/** 绘制视频某一帧（1280×720），按逐位时间轴重放 */
export function drawVideoFrame(
  ctx: CanvasRenderingContext2D,
  frame: { participants: string[]; winners: string[]; timeMs: number },
): void;