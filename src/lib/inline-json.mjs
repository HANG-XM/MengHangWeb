/**
 * 把数据序列化为可安全嵌入 <script type="application/json"> 的字符串。
 * 转义 `<` 与 U+2028/U+2029，避免昵称等数据提前闭合 script 标签。
 */
export function toInlineJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}