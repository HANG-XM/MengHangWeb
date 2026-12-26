import assert from 'node:assert/strict';
import test from 'node:test';

import {
  VIDEO_MIME_CANDIDATES,
  buildVideoSequence,
  drawVideoDurationMs,
  pickVideoMimeType,
  videoExtensionFor,
  videoFileName,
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

test('videoExtensionFor：扩展名与容器一致', () => {
  assert.equal(videoExtensionFor('video/mp4;codecs=avc1.42E01E'), 'mp4');
  assert.equal(videoExtensionFor('video/mp4'), 'mp4');
  assert.equal(videoExtensionFor('video/webm;codecs=vp9'), 'webm');
  assert.equal(videoExtensionFor(''), 'webm');
});

test('drawVideoDurationMs：3.2s + 0.4s × 人数 + 1.2s', () => {
  assert.equal(drawVideoDurationMs(1), 4800);
  assert.equal(drawVideoDurationMs(3), 5600);
  assert.equal(drawVideoDurationMs(0), 4800);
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