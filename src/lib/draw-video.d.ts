export const VIDEO_WIDTH: number;
export const VIDEO_HEIGHT: number;
export const VIDEO_FPS: number;
export const VIDEO_MIME_CANDIDATES: string[];

/** 选出当前浏览器支持的 MIME；都不支持返回 null */
export function pickVideoMimeType(isSupported?: (mime: string) => boolean): string | null;

/** 容器扩展名：mp4 → mp4，其余 → webm */
export function videoExtensionFor(mime: string): string;

/** 片头 0.8s + 滚动至 3.2s + 每位 0.4s + 片尾 1.2s */
export function drawVideoDurationMs(winnerCount: number): number;

/** mengHang-draw-YYYYMMDD-HHmmss.mp4 / .webm */
export function videoFileName(mime: string, date?: Date): string;

/** 滚动名单：长度 40，最后一项为首位中奖者 */
export function buildVideoSequence(participants: string[], firstWinner: string): string[];

/** 绘制视频某一帧（1280×720） */
export function drawVideoFrame(
  ctx: CanvasRenderingContext2D,
  frame: {
    sequence: string[];
    winnerIndex: number;
    participantCount: number;
    winners: string[];
    timeMs: number;
  },
): void;