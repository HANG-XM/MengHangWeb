import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS_FILE = path.join(ROOT, 'src', 'styles', 'global.css');

/** 读取指定选择器块内的颜色变量（只取十六进制值，rgba 透明度另算） */
function readTokens(css, selectorPattern) {
  const matched = css.match(selectorPattern);
  assert.ok(matched, `未找到样式块：${selectorPattern}`);
  /** @type {Record<string, string>} */
  const tokens = {};
  for (const chunk of matched[1].split(';')) {
    const pair = chunk.match(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/);
    if (pair) tokens[`--${pair[1]}`] = pair[2];
  }
  return tokens;
}

function channelToLinear(value) {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const r = channelToLinear(parseInt(hex.slice(1, 3), 16));
  const g = channelToLinear(parseInt(hex.slice(3, 5), 16));
  const b = channelToLinear(parseInt(hex.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

const css = await readFile(CSS_FILE, 'utf8');
const themes = {
  dark: readTokens(css, /:root\s*\{([^}]*)\}/),
  light: readTokens(css, /:root\[data-theme="light"\]\s*\{([^}]*)\}/),
};
const surfaces = ['--bg', '--surface', '--surface-2', '--surface-3'];

for (const [theme, tokens] of Object.entries(themes)) {
  test(`${theme} 主题：--text-faint 在四层背景上均达到 4.5:1`, () => {
    for (const surface of surfaces) {
      const ratio = contrast(tokens['--text-faint'], tokens[surface]);
      assert.ok(
        ratio >= 4.5,
        `--text-faint 在 ${theme} 的 ${surface} 上对比度仅 ${ratio.toFixed(2)}:1`,
      );
    }
  });

  test(`${theme} 主题：--text-dim 与 --gold-text 仍达到 4.5:1`, () => {
    for (const surface of surfaces) {
      assert.ok(
        contrast(tokens['--text-dim'], tokens[surface]) >= 4.5,
        `--text-dim 在 ${surface} 上对比度不足`,
      );
      assert.ok(
        contrast(tokens['--gold-text'], tokens[surface]) >= 4.5,
        `--gold-text 在 ${surface} 上对比度不足`,
      );
    }
  });
}

test('--text-faint 比 --text-dim 更弱（层级未颠倒）', () => {
  for (const [theme, tokens] of Object.entries(themes)) {
    const faint = luminance(tokens['--text-faint']);
    const dim = luminance(tokens['--text-dim']);
    if (theme === 'dark') assert.ok(faint <= dim, '深色主题下 faint 应不亮于 dim');
    else assert.ok(faint >= dim, '浅色主题下 faint 应不深于 dim');
  }
});