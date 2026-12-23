// @ts-check
import { defineConfig } from 'astro/config';
import { writeFile } from 'node:fs/promises';
import { siteConfig } from './src/data/site.config.ts';

const siteUrl = siteConfig.siteUrl.replace(/\/+$/, '');
/** GitHub Pages 项目页部署在子路径下，sitemap 也需带上该前缀 */
const siteBase = '/MengHangWeb/';

/**
 * 仅在配置了 siteUrl 时输出 sitemap.xml，避免写入虚假域名。
 * @type {any}
 */
const sitemapIntegration = {
  name: 'mh-sitemap',
  hooks: {
    'astro:build:done': async ({ dir, pages }) => {
      if (!siteUrl) return;
      const urls = pages
        .map((page) => page.pathname)
        .filter((pathname) => !pathname.startsWith('404'))
        .map((pathname) => new URL(`${siteBase}${pathname.replace(/^\/+/, '')}`, `${siteUrl}/`).href);
      const body = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...urls.map((url) => `  <url><loc>${url}</loc></url>`),
        '</urlset>',
        '',
      ].join('\n');
      await writeFile(new URL('sitemap.xml', dir), body, 'utf8');
    },
  },
};

// 纯静态输出：GitHub Pages 项目页部署在 /MengHangWeb 子路径下
export default defineConfig({
  output: 'static',
  site: siteUrl || undefined,
  base: siteBase,
  integrations: siteUrl ? [sitemapIntegration] : [],
  build: {
    format: 'directory',
    inlineStylesheets: 'auto',
  },
  devToolbar: { enabled: false },
});