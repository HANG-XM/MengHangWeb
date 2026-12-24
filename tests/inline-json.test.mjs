import assert from 'node:assert/strict';
import test from 'node:test';

import { toInlineJson } from '../src/lib/inline-json.mjs';

test('内联 JSON 转义 < 与行分隔符，且 JSON.parse 后数据不变', () => {
  const payload = {
    members: [
      { name: '</script><img src=x onerror=alert(1)>', reward: '快乐水*1' },
      { name: '分隔符\u2028\u2029测试' },
    ],
  };

  const text = toInlineJson(payload);

  assert.ok(!text.includes('</script>'), '输出中仍存在原始 </script>');
  assert.ok(!text.includes('<'), '输出中仍存在未转义的小于号');
  assert.ok(!text.includes('\u2028') && !text.includes('\u2029'), '输出中仍存在行分隔符');
  assert.deepEqual(JSON.parse(text), payload);
});

test('普通数据保持原样可解析', () => {
  const text = toInlineJson({ kdf: { iterations: 210000 }, members: [] });
  assert.deepEqual(JSON.parse(text), { kdf: { iterations: 210000 }, members: [] });
});