import assert from 'node:assert/strict';
import test from 'node:test';

import {
  VIDEO_HEIGHT,
  VIDEO_MIME_CANDIDATES,
  VIDEO_WIDTH,
  buildVideoSequence,
  computeWinnerLayout,
  createVideoRecorder,
  drawVideoDurationMs,
  pickVideoMimeType,
  videoExtensionFor,
  videoFileName,
  videoTimeline,
  winnerCardRects,
} from '../src/lib/draw-video.mjs';

test('pickVideoMimeType：按优先级选择，MP4 优先', () => {
  assert.equal(pickVideoMimeType(() => true), VIDEO_MIME_CANDIDATES[0]);
  assert.equal(
    pickVideoMimeType((mime) => mime === 'video/webm;codecs=vp9'),
    'video/webm;codecs=vp9',
  );
  assert.equal(pickVideoMimeType((mime) => mime === 'video/webm'), 'video/webm');
});

test('pickVideoMimeType：全部不支持或探测抛错时返回 null', () => {
  assert.equal(pickVideoMimeType(() => false), null);
  assert.equal(
    pickVideoMimeType(() => {
      throw new Error('unsupported');
    }),
    null,
  );
});

test('createVideoRecorder：构造失败时回退到下一个候选', () => {
  class FakeRecorder {
    constructor(stream, options) {
      if (options.mimeType.startsWith('video/mp4')) throw new Error('mp4 not supported');
      this.mimeType = options.mimeType;
      this.state = 'inactive';
    }
  }
  const created = createVideoRecorder({}, { MediaRecorderClass: FakeRecorder, isTypeSupported: () => true });
  assert.ok(created);
  assert.equal(created.mime, 'video/webm;codecs=vp9');
  assert.equal(created.recorder.mimeType, 'video/webm;codecs=vp9');
});

test('createVideoRecorder：全部构造失败或没有 MediaRecorder 时返回 null', () => {
  class BrokenRecorder {
    constructor() {
      throw new Error('no codec');
    }
  }
  assert.equal(
    createVideoRecorder({}, { MediaRecorderClass: BrokenRecorder, isTypeSupported: () => true }),
    null,
  );
  assert.equal(createVideoRecorder({}, { MediaRecorderClass: undefined }), null);
});

test('videoExtensionFor：扩展名与容器一致', () => {
  assert.equal(videoExtensionFor('video/mp4;codecs=avc1.42E01E'), 'mp4');
  assert.equal(videoExtensionFor('video/mp4'), 'mp4');
  assert.equal(videoExtensionFor('video/webm;codecs=vp9'), 'webm');
  assert.equal(videoExtensionFor(''), 'webm');
});

test('drawVideoDurationMs：2.0s + 1.0s × 人数', () => {
  assert.equal(drawVideoDurationMs(1), 3000);
  assert.equal(drawVideoDurationMs(3), 5000);
  assert.equal(drawVideoDurationMs(10), 12000);
  assert.equal(drawVideoDurationMs(0), 3000);
});

test('videoTimeline：每位 700ms 滚动 + 300ms 揭晓，片尾停 1.2s', () => {
  const timeline = videoTimeline(3);
  assert.equal(timeline.introEnd, 800);
  assert.equal(timeline.perWinner, 1000);
  assert.equal(timeline.spinMs, 700);
  assert.deepEqual(timeline.revealAt, [1500, 2500, 3500]);
  assert.equal(timeline.outroStart, 3800);
  assert.equal(timeline.total, 5000);
  assert.equal(timeline.total, drawVideoDurationMs(3));
});

test('videoFileName：时间戳与容器后缀', () => {
  const date = new Date(2026, 11, 26, 15, 30, 45);
  assert.equal(videoFileName('video/mp4', date), 'mengHang-draw-20261226-153045.mp4');
  assert.equal(videoFileName('video/webm;codecs=vp9', date), 'mengHang-draw-20261226-153045.webm');
});

test('buildVideoSequence：长度 40，末项为首位中奖者，全部来自名单', () => {
  const participants = ['甲', '乙', '丙'];
  const sequence = buildVideoSequence(participants, '乙');
  assert.equal(sequence.length, 40);
  assert.equal(sequence[sequence.length - 1], '乙');
  for (const item of sequence) assert.ok(participants.includes(item));
});

test('computeWinnerLayout：列数随人数变化，字号不失控', () => {
  assert.equal(computeWinnerLayout(1).columns, 1);
  assert.equal(computeWinnerLayout(3).columns, 1);
  assert.equal(computeWinnerLayout(10).columns, 2);
  assert.equal(computeWinnerLayout(20).columns, 3);
  for (const count of [1, 3, 10, 20]) {
    const layout = computeWinnerLayout(count);
    assert.equal(layout.count, count);
    assert.ok(layout.nameSize >= 16, `${count} 人字号过小：${layout.nameSize}`);
    assert.ok(layout.rowHeight > 0);
    assert.ok(layout.columnWidth > 0);
  }
});

test('winnerCardRects：1 / 3 / 10 / 20 位都在画面内且互不重叠', () => {
  for (const count of [1, 3, 10, 20]) {
    const rects = winnerCardRects(count);
    assert.equal(rects.length, count);

    for (const rect of rects) {
      assert.ok(rect.x >= 0, `${count} 人：x=${rect.x} 越界`);
      assert.ok(rect.y >= 0, `${count} 人：y=${rect.y} 越界`);
      assert.ok(rect.x + rect.width <= VIDEO_WIDTH, `${count} 人：右边越界`);
      assert.ok(rect.y + rect.height <= VIDEO_HEIGHT, `${count} 人：底部越界`);
    }

    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        assert.ok(overlapX <= 0 || overlapY <= 0, `${count} 人：第 ${i + 1} / ${j + 1} 张卡重叠`);
      }
    }
  }
});