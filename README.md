# 梦杭家族 · 官网

「夜航档案」风格的静态官网：周排名、月排名、活跃奖励、副组长任职、道具卡升级与大转盘概率。
版面以结构而非皮肤区分：桌面端左侧固定导航栏 + 右侧数据版面，首页是 1px 网格拼成的数据马赛克（不是卡片流），副组长任期用横向时间轴表达，三种道具卡并列展开。整体只保留发丝分隔线、衬线大号数字与斜线填充趋势图，不使用圆角卡片与渐变光晕。
站点为纯静态输出（`dist/`），通过 GitHub Actions 自动发布到 GitHub Pages，无服务端、无数据库、无密钥；站内文案不展示数据文件名。

## ⚠️ 数据安全提醒

`Clan.xlsx` 含**完整成员 ID**，是构建输入，必须留在仓库根目录，但：

- 已在 `.gitignore` 中忽略，不入库、不随仓库或 `dist/` 发布；若不慎提交过，需重写历史后再推送；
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

`predev` 只在启动时构建一次数据，之后的表格改动不会自动同步：修改 `Clan.xlsx` 后请先执行 `npm run data:build`，再刷新页面（或重启 `npm run dev`）。

## 数据更新

1. 在 Excel 中修改 `Clan.xlsx` 并**保存**（公式需要已重算，构建会读取公式的缓存结果）；
2. 执行 `npm run data:build`，同时生成/更新 `src/data/clan.generated.json`（仅脱敏 ID）与 `src/data/member-index.generated.json`（仅 `idKey` + 脱敏 ID）；
3. 提交这两个 JSON 并推送，GitHub Actions 用它们构建并发布。

`Clan.xlsx` 只保留在本机，已在 `.gitignore` 中，不入库、不进 `dist/`；仓库与 CI 都不解析 xlsx。

数据管线规则：

- 只按**工作表名称**和**表头文字**定位数据，工作表顺序、列顺序变化不影响构建；
- 日期统一输出 `YYYY-MM-DD`，全部使用 UTC 分量，不受本地时区影响；
- 最新周排名期数按解析后的**结束日期**倒序确定，不按周号或行号；结束日期无效的记录排到最后，不会成为「最新一期」，也不进趋势图；
- 同年内终点早于起点（如 `12.20-12.14`）判为录入错误：结束日期留空并告警，只有「起始月 ≥ 11 且结束月 ≤ 2」才视为跨年周（如 `12.28-01.03`）；
- 卸任成员缺少结束时间会告警并把任期标记为待核对，在任成员若填了结束时间也会告警，均不虚构日期；
- 职位数据取自 `职位表`（表头：ID / 任职名称 / 任职 / 任职状态 / 开始时间 / 结束时间），`任职` 只接受 `组长` / `副组长`；为空或其它值时不猜职位、写入 `needsReview` 并告警，但不阻断构建。开始时间为 `0` 按空值处理（显示「日期待核对」），不虚构日期；
- `职位表` 的全部行都会进入成员索引，但 `clan.generated.json` 的 `leaders` 仍只输出 `任职 = 副组长` 的记录，因此 `/leaders`、导航与首页「在任副组长」保持不变；组长只出现在成员检索索引中。`LeaderRecord` 增加 `position` 字段，`meta.counts` 仍按副组长子集统计；
- 同一周号重复、日期分隔符混用、跨度过长、反向日期、年份区块不连续、公式无缓存结果、卡牌总计不一致等异常会在构建日志中告警，并计入该行 `needsReview`，但**不阻断构建**；
- 结构性错误（文件损坏、缺工作表、缺必需表头）会直接使构建失败并输出中文错误。
- 大转盘概率取自 `大转盘概率` 表（表头：转盘物品 / 概率 / 单位），按源表行顺序作为扇区顺序；概率合计不为 100% 时只告警，页面展示源概率，模拟按总概率归一化。
- 道具卡大全取自 `道具卡大全` 表：表头行按 `白卡` / `蓝卡` / `紫卡` 文字识别（不依赖固定行号），每个有表头的列按源表列顺序输出一组，列内纵向列出卡名并跳过空白单元格，输出到 `clan.generated.json` 顶层 `cardCatalog`（`{ name, cards }[]`）。缺工作表、缺表头或全表无有效卡牌时构建失败；某组为空只告警，不写入空名称。

## 道具卡升级

`/cards` 页按「三卡总计 → 01 升级计算工具 → 02 道具卡大全 → 03 逐级明细」排列：

- 升级计算工具：选择卡种、当前等级、目标等级后即时计算所需万能碎片与白金币，目标等级选项始终高于当前等级；
- 计算口径：只累计「当前等级之后、目标等级之前（含目标）」的等级行，当前等级自身的消耗不计入；从 1 级起算即 2～目标等级，1 级「新卡直购」没有数字消耗，不参与计算；
- 计算只输出万能碎片与白金币两项，不给本体碎片方案；等级行数值缺失或中间等级断档时标记待核对，不把不完整合计当作确定值，也不产生 `NaN`；
- 逻辑放在 `src/lib/card-upgrade.mjs`（`sumUpgradeCost`），页面内联数据与客户端脚本共用同一实现；
- 道具卡大全只做展示，不参与计算。

## 自定义抽奖

`/draw` 页把参与名单做成“签条机”抽签：

- 名单解析：换行、`,`、`，`、`;`、`；`、`、` 都作为分隔符，逐项 `trim`、丢弃空项、按首次出现顺序去重；昵称内部空格、符号、Emoji 与生僻字原样保留；有重复项时页面显示“已去重 X 个”；
- 抽取规则：Fisher–Yates 洗牌，一次抽出 N 位不重复中奖者，顺序即中奖顺序；人数非法（非整数、≤ 0、超过参与人数）时不执行；
- 动画：按中奖顺序逐位抽签——每位一次独立签条滚动（单人约 2.2 秒，多人每位约 1.1 秒），落定后只追加这一位的中奖卡，再间隔约 180ms 抽下一位；动画期间提供「跳过动画」，点击后立即补齐当前与剩余中奖卡（数量恒等于中奖人数，不重复不重抽）；`prefers-reduced-motion: reduce` 时不播滚动、直接给出全部结果；
- 名单与结果只存在于当前页面内存：不写 `localStorage` / `sessionStorage` / URL，不打印控制台，也不发起任何网络请求，刷新即清空；
- 逻辑放在 `src/lib/custom-draw.mjs`（`parseNicknames` / `drawUniqueWinners` / `buildReelSequence`），页面与测试共用同一实现。

### 抽奖过程视频

- 页面的「下载抽奖过程视频」按钮用最近一次抽奖结果逐位重放生成 1280×720 / 30fps / 无声的本地视频：片头 0.8s → 每位 1.0s（700ms 签条滚动 + 300ms 揭晓，已揭晓者累积显示）→ 片尾停留 1.2s，总时长 `2.0s + 1.0s × 中奖人数`；流程为 Canvas 2D 逐帧绘制 → `canvas.captureStream(30)` → `MediaRecorder` → 临时 `<a download>`；
- 格式按优先级先查 `MediaRecorder.isTypeSupported()`，再实际 `new MediaRecorder()` 逐一尝试 `video/mp4;codecs=avc1.42E01E` → `video/mp4` → `video/webm;codecs=vp9` → `video/webm;codecs=vp8` → `video/webm`，构造失败自动回退到下一个候选，全部失败才提示不支持；文件名 `mengHang-draw-YYYYMMDD-HHmmss.mp4` / `.webm` 与实际成功容器一致；
- 浏览器不支持 `captureStream` / `MediaRecorder` / 任一格式时提示「当前浏览器不支持视频导出，请使用 Chrome / Edge」，不抛未捕获异常；生成期间名单、人数、开始抽奖与下载按钮全部禁用并显示「视频生成中…」，结束（成功或失败）后在 `finally` 恢复；
- 视频全在浏览器本地生成并下载，不上传、不写服务器、不请求屏幕共享权限；绘制与时长逻辑在 `src/lib/draw-video.mjs`，页面只在点击下载时动态加载该模块，首屏不下载视频实现代码。

## 大转盘

`/wheel` 的点券钱包规则：

- 单抽 300、十连 3000 只计入 `spent`；抽中百分比奖池奖品（如 `20%奖池点券`）时，按该抽开始时显示的卡池值算出金额并立即入账 `balance`，记录与实际余额一致；
- 中奖入账不截断余额，`1,000,000` 仍是「领取点券」按钮的上限规则（达到上限后按钮禁用并显示「已达上限」）；
- 卡池不被中奖扣减；本次模拟记录里中奖入账条目带金色高亮与左侧强调线，普通奖品条目保持原样；
- 钱包逻辑在 `src/lib/wheel.mjs`（`creditPoints` / `spendPoints` / `claimPoints`）。

## 脚本

| 命令 | 说明 |
| --- | --- |
| `npm run data:build` | 解析 `Clan.xlsx`，一次生成 `clan.generated.json` 与 `member-index.generated.json` |
| `npm run dev` | 本地开发（先构建数据） |
| `npm run build` | 构建静态产物到 `dist/`（先构建数据） |
| `npm run preview` | 本地预览 `dist/` |
| `npm run check` | 构建数据 + Astro 类型检查 |
| `npm run build:ci` | 跳过数据构建，直接用已提交的 JSON 构建（CI 使用） |
| `npm test` | 运行 `node:test` 数据解析单测（不读写 `Clan.xlsx`） |

`src/data/clan.generated.json` 与 `src/data/member-index.generated.json` 都是构建产物，但**必须提交入库**：GitHub Actions 没有 `Clan.xlsx`，靠这两个 JSON 完成构建。前者只含脱敏 `idMasked`；后者只含不可逆 `idKey` 与 `idMasked`，不含任何完整 ID 或明文 ID 字段。构建末尾会对两份文件做完整 ID 泄漏校验。`.gitignore` 忽略的是 `Clan.xlsx`、`~$*`（Excel 锁文件）、`dist/`、`node_modules/` 等本机或临时产物。

## 成员检索

`/search` 页按**完整成员 ID** 检索，输入只在本机参与校验：

- 成员索引把「职位表」（组长 / 副组长）与「活跃奖励」按完整 ID 合并（不按昵称合并），同 ID 多昵称时主名取最近记录，其余进 `aliases`；职位事实统一用 `kind: 'position'`，时间线事件为 `position-start` / `position-end`，任职段数为 `summary.positionTermCount`；
- 状态标签由职位动态生成：在任时为「在任组长」「在任副组长」（同时兼任两个职位时用 `/` 连接、组长在前），只有历史职位时取最近一段显示「曾任组长」「曾任副组长」，只有活跃奖励时显示「活跃成员」；时间线标题对应「担任组长 / 卸任组长」「担任副组长 / 卸任副组长」；
- 索引以 `?url` 方式作为独立静态资源发布，页面初始 HTML 不含成员数据；只有提交检索时才 `fetch` 并缓存同一份索引；输入完整数字 ID、本机哈希校验通过但索引中没有该成员时提示「潜在成员」，格式非法时提示「请输入完整数字 ID」，未检索时为占位提示；
- ID 先做 NFKC 规范化，再用 **PBKDF2-HMAC-SHA256**（210000 次迭代，盐 `menghang-member-search-v1`，256 bit，无填充 base64url）派生 `idKey`，浏览器用 WebCrypto 计算同一结果后精确匹配；
- 输入不进入 URL、`localStorage`、`sessionStorage`、控制台或任何提示文案，页面只展示 `idMasked`；
- 静态站点的固有限制：哈希只能避免明文 ID 直接出现在页面与产物里，**无法抵抗拿到索引后的离线穷举**；若 ID 空间较小或需要严格保密，应改为后端鉴权检索。

## 部署到 GitHub Pages

- 站点地址：<https://hang-xm.github.io/MengHangWeb/>
- 触发方式：推送到 `main` 后由 [`.github/workflows/static.yml`](.github/workflows/static.yml) 自动构建并发布（Pages 源需为 GitHub Actions）；
- 流水线：`npm ci` → 校验两个生成 JSON 存在 → `npm run build:ci` → 上传 `dist/` → 部署；
- 项目页部署在子路径 `/MengHangWeb/` 下，`astro.config.mjs` 已设置 `base`，站内链接统一经 `src/lib/url.ts` 的 `withBase()` 加前缀；
- 手动发布：`npm run build` 后把 `dist/` 上传到任意静态托管（若托管在根域，把 `base` 改为 `/` 即可；本地 `npm run build` 需要仓库根目录存在 `Clan.xlsx`，CI 走 `npm run build:ci`）。
- `public/robots.txt` 会随产物发布到 `/MengHangWeb/robots.txt`：项目页位于子路径，搜索引擎可能不读取该文件，建议在搜索引擎后台手动提交 sitemap：`https://hang-xm.github.io/MengHangWeb/sitemap.xml`。

## 目录结构

```
Clan.xlsx                    唯一数据源（本机保留，已在 .gitignore 中忽略）
scripts/build-data.mjs       数据管线：xlsx → JSON + 告警（纯函数可被测试导入）
tests/build-data.test.mjs    数据解析单测（node:test，不读写真实表格）
tests/member-index.test.mjs  成员索引单测（idKey 向量、WebCrypto 等价、日期匹配、合并与排序）
tests/generated-data.test.mjs 生成产物校验（无完整 ID、无明文字段、时间线有序）
tests/contrast.test.mjs      主题对比度校验（WCAG AA）
tests/inline-json.test.mjs   内联 JSON 转义校验
tests/wheel.test.mjs         大转盘纯逻辑（卡池、权重、钱包、计算器）
tests/wheel-data.test.mjs    大转盘概率解析与生成数据校验
tests/card-upgrade.test.mjs  卡牌升级计算纯逻辑（区间口径、非法区间、缺失数值与缺失等级）
tests/custom-draw.test.mjs   自定义抽奖纯逻辑（名单解析、不放回抽取、签条序列）
tests/draw-video.test.mjs    抽奖视频纯逻辑（格式优先级、时长、文件名、滚动序列）
.github/workflows/static.yml GitHub Pages 构建与发布
src/data/site.config.ts      站点配置（站名、描述、siteUrl、页脚 QQ 群 qqGroup）
src/data/clan.generated.json 构建产物，需提交给 CI 使用
src/data/member-index.generated.json 成员检索索引（仅 idKey + idMasked），同样需提交
src/lib/                     类型、数据读取辅助、等级范围计算、withBase、内联 JSON 转义
src/components/              左栏导航、页脚、主题切换、趋势图
src/layouts/BaseLayout.astro 语义化骨架、主题首绘脚本、SEO
src/pages/                   首页 / rankings / rewards / leaders / cards / wheel / draw / search / 404
src/pages/search.astro       成员检索页（表单 + WebCrypto 校验 + 档案时间线）
src/pages/cards.astro        道具卡页（升级计算工具、道具卡大全、逐级明细）
src/pages/wheel.astro        大转盘页（SVG 转盘、点券钱包、幸运币计算器、概率表）
src/pages/draw.astro         自定义抽奖页（名单解析、签条滚动、逐个翻牌）
src/lib/wheel.mjs            大转盘纯逻辑（卡池、权重抽取、钱包、计算器）
src/lib/card-upgrade.mjs     卡牌升级纯逻辑（sumUpgradeCost，页面与测试共用）
src/lib/custom-draw.mjs      自定义抽奖纯逻辑（名单解析、Fisher–Yates 抽取、滚动序列）
src/lib/draw-video.mjs       抽奖视频纯逻辑（MIME 选择、时长与文件名、Canvas 逐帧绘制）
src/styles/global.css        设计 token（深色 + 浅色）与通用样式
public/                      favicon 与 robots.txt（robots 随产物发布到子路径）
```

## 页脚

- 全站页脚固定显示 QQ 群入口「梦杭家族群」，指向 <https://qm.qq.com/q/t0Hpg5rsDC>，新窗口打开并带 `rel="noopener noreferrer"`；
- 群名与链接统一来自 `src/data/site.config.ts` 的 `qqGroup`，组件内不写死。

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