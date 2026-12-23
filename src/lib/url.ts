/**
 * 站内链接前缀。
 * GitHub Pages 项目页的部署路径为 /MengHangWeb，Astro 会把 base 写入 BASE_URL；
 * 本地开发与根域部署时 BASE_URL 为 /，此时等价于原路径。
 */
const base = import.meta.env.BASE_URL.replace(/\/+$/, '');

export function withBase(path: string): string {
  if (!path.startsWith('/')) return path;
  if (path === '/') return `${base}/`;
  return `${base}${path}`;
}