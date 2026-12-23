# 梦杭家族 · 官网

「夜航档案」风格的静态官网：周排名、月排名、活跃奖励、副组长任职与道具卡升级。
版面以结构而非皮肤区分：桌面端左侧固定导航栏 + 右侧数据版面，首页是 1px 网格拼成的数据马赛克（不是卡片流），副组长任期用横向时间轴表达，三种道具卡并列展开。整体沿用发丝分隔线、缺角面板、衬线大号数字与斜线填充趋势图，不使用圆角卡片与渐变光晕。
站点为纯静态输出（`dist/`），通过 GitHub Actions 自动发布到 GitHub Pages，无服务端、无数据库、无密钥；站内文案不展示数据文件名。

## ⚠️ 数据安全提醒

`Clan.xlsx` 含**完整成员 ID**，是构建输入，必须留在仓库根目录，但：

- 不要把它复制进 `public/`、`dist/` 或任何会被发布的目录；
- **公开仓库会导致成员 ID 泄露**，请确认仓库可见性，或改用私有仓库 / 私有构建源；
- 页面与 `src/data/clan.generated.json` 只包含脱敏后的 `idMasked`。

脱敏规则：长度 ≥ 8 → 前 3 位 + `*` 补足 + 后 3 位；5–7 → 前 2 + `*` + 后 2；3–4 → 前 1 + `*` + 后 1；≤ 2 → 全 `*`。

## 环境要求

- Node 22（见 `.nvmrc`）
- npm

## 本地开发

```bash
npm install
npm run dev
```

`predev` 会自动执行数据构建，因此改完表格后直接刷新页面即可。

## 数据更新

1. 在 Excel 中修改 `Clan.xlsx` 并**保存**（公式需要已重算，构建会读取公式的缓存结果）；
2. 执行 `npm run data:build`，生成/更新 `src/data/clan.generated.json`（仅含脱敏 ID）；
3. 提交 `src/data/clan.generated.json` 并推送，GitHub Actions 用该 JSON 构建并发布。

`Clan.xlsx` 只保留在本机，已在 `.gitignore` 中，不入库、不进 `dist/`；仓库与 CI 都不解析 xlsx。

数据管线规则：

- 只按**工作表名称**和**表头文字**定位数据，工作表顺序、列顺序变化不影响构建；
- 日期统一输出 `YYYY-MM-DD`，全部使用 UTC 分量，不受本地时区影响；
- 最新周排名期数按解析后的**结束日期**倒序确定，不按周号或行号；
- 同一周号重复、日期分隔符混用、跨度过长、年份区块不连续、公式无缓存结果、卡牌总计不一致等异常会在构建日志中告警，但**不阻断构建**；
- 结构性错误（文件损坏、缺工作表、缺必需表头）会直接使构建失败并输出中文错误。

## 脚本

| 命令 | 说明 |
| --- | --- |
| `npm run data:build` | 解析 `Clan.xlsx`，生成 `src/data/clan.generated.json` |
| `npm run dev` | 本地开发（先构建数据） |
| `npm run build` | 构建静态产物到 `dist/`（先构建数据） |
| `npm run preview` | 本地预览 `dist/` |
| `npm run check` | 构建数据 + Astro 类型检查 |
| `npm run build:ci` | 跳过数据构建，直接用已提交的 JSON 构建（CI 使用） |

`src/data/clan.generated.json` 需要提交：CI 环境没有 `Clan.xlsx`，靠它完成构建。文件内只含脱敏 ID，构建时会做 ID 泄漏校验。

## 部署到 GitHub Pages

- 站点地址：<https://hang-xm.github.io/MengHangWeb/>
- 触发方式：推送到 `main` 后由 [`.github/workflows/static.yml`](.github/workflows/static.yml) 自动构建并发布（Pages 源需为 GitHub Actions）；
- 流水线：`npm ci` → 校验 `src/data/clan.generated.json` 存在 → `npm run build:ci` → 上传 `dist/` → 部署；
- 项目页部署在子路径 `/MengHangWeb/` 下，`astro.config.mjs` 已设置 `base`，站内链接统一经 `src/lib/url.ts` 的 `withBase()` 加前缀；
- 手动发布：`npm run build` 后把 `dist/` 上传到任意静态托管（若托管在根域，把 `base` 改为 `/` 即可）。

## 目录结构

```
Clan.xlsx                    唯一数据源（不参与打包）
scripts/build-data.mjs       数据管线：xlsx → JSON + 告警
src/data/site.config.ts      站点配置（站名、描述、可选 siteUrl）
src/data/clan.generated.json 构建产物（gitignore）
src/lib/                     类型与数据读取辅助
src/components/              左栏导航、页脚、主题切换、趋势图
src/layouts/BaseLayout.astro 语义化骨架、主题首绘脚本、SEO
src/pages/                   首页 / rankings / rewards / leaders / cards / 404
src/styles/global.css        设计 token（深色 + 浅色）与通用样式
public/_headers              安全响应头与 /_astro/* 长缓存
```

## 主题与可访问性

- 首次访问固定深色，`localStorage` 键 `mh-theme`（`dark` / `light`），非法值按深色处理；
- `<head>` 内极小内联脚本在首绘前写入 `data-theme`，避免闪烁；
- 颜色、边框、阴影、图表颜色全部走 CSS 变量，两套主题各自定义；
- 语义化 header/nav/main/section/footer、跳过导航链接、可见焦点、表格 `caption`/`th scope`；
- 导航在 ≥1025px 为左侧固定栏，窄屏折叠为顶栏 + 抽屉菜单（`aria-expanded` / `aria-controls`，Esc 关闭并回焦）；
- 趋势图纵轴反转（名次越小越靠上）并在图注中说明，完整数据由表格承载；
- 支持 `prefers-reduced-motion`，动效与颜色过渡在减少动态时关闭。

## 备注

`Clan.xlsx` 内嵌的 `xl/media/image1.png` 是游戏水印，内容不适合作为家族徽记，因此站内只使用文字字标「梦杭家族」，未造假 logo。