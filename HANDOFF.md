# HANDOFF.md · 接手指南

## 1. 先读什么（按这个顺序，别从 README 开始）

1. `AGENTS.md`：命令白名单、先写会红断言、验收铁律、git 红线。
2. `STATUS.md`：四个模块现状、联机方式、已知未修项。
3. `DECISIONS.md`：关键决策「当时为什么」，尤其地铁规则、稳定通道、引擎位置。
4. `docs/architecture.md`：模块边界与扩展点。
5. 需要细节再读代码；`.workbuddy/memory/*.md` 是带日期的原始工作日志（重点：2026-10-11 = 地铁规则重做与撤销举例硬编码、2026-10-13 = 首页非法嵌套 `<a>` 与 Watch/固定房间落地、2026-11-05 = 稳定通道）。
6. `README.md` 正在 lead 并行修订，已知有旧地铁规则与「两个游戏」残留；**以代码 + 日志为准**。

## 2. 本地怎么跑

零依赖静态站点，仓库根目录执行：

```bash
python3 -m http.server 8080
# 首页 http://localhost:8080/
# Snake  http://localhost:8080/play.html?theme=beijing
# 晋级赛 http://localhost:8080/play.html?mode=ladder
# Bell   http://localhost:8080/bell/
# Turtle http://localhost:8080/turtle/
# Watch  http://localhost:8080/watch/
```

必须用 HTTP 服务而不是 `file://`：`?theme` / `?mode` 参数、`fetch`/SSE、PeerJS 语音都需要正常页面环境。Pages 是 HTTPS，语音麦克风要用户授权。

## 3. 测试矩阵

| 命令 | 覆盖 | 注意 |
| --- | --- | --- |
| `node smoke-test.js` | Snake 五主题逻辑：初始化/600 帧/横屏位图、分区密度、卡片、换乘闸门、成就大图、`METRO_GEO` 覆盖 | vm 打桩；改 `play.html` 必跑 |
| `node mp-smoke.js` | 联机叠加层只读探针（`cam()` / `playerHead()`） | 不验真实跨网联机 |
| `node ui-test.js` | 真 Chrome 无头：抽屉几何、FAB、收纳/归还、布局双向、画布位图=CSS×dpr | 需本机 Chrome；桌面/手机两档；几何类问题只能靠它 |
| `node measure_transfer.js` | 枢纽站占比实测调参 | 权重类指标会骗人，按站名测（2026-10-11 日志） |
| `node duel-smoke.js` | Bell 双人房 `SU77315` 座位/握手/对局/房间码校验 | 100 项（2026-11-05 日志后） |
| `node relay-smoke.js` | 稳定通道双 vm 客户端消息互投 | 43 项；**不连真实 ntfy**，真实 pub/sub 需另行实测 |
| `node bell/tests/core.test.js` 等 5 组 | Bell 规则/大厅/多人/房间昵称准备 | 与 CI 一致（见 `bell-tests.yml`） |
| `node turtle/tests/core.test.js` | 海龟汤规则 14 项 | 纯 `require('../core.js')` |
| `node turtle/tests/flow.test.js` | 房间流程 + 谜底脱敏 7 项 | 验谜底结束前不下发客人 |
| `node --check <文件.js>` | 语法 | CI 对 5 个 bell JS 做这项 |

CI `.github/workflows/bell-tests.yml`：push 到 `main` 且改动 `bell/**`（或工作流自身）、PR 同样路径，才触发；只跑 Bell 5 组测试 + 5 个 `--check`。Snake / Turtle / Watch / 根目录 smoke 测试都不在 CI——**本地跑不算CI 过，CI 过也不代表其他模块过**。

## 4. 已知坑（接手前必看）

1. **绝对路径 / 相对路径**：日志里出现过用户目录名少写字母导致 grep 全空（2026-10-11）；`bell/multi/app.js` 里 `./duel/` 解析成 `/bell/multi/duel/` 会 404，必须 `../duel/`（2026-11-02）。写跳转/路径断言时按**当前页面目录**解析。
2. **Edit 报成功 ≠ 落盘**：改完 grep 复核关键字（2026-10-11、10-13 日志各踩过）。
3. **先写会红的断言再改代码**：2026-11-05 自查就是这样抓出 6 条真问题；不要「看代码觉得没问题」。
4. **stub 不算验收**：vm 桩画不出东西；视觉/几何必须真 Chrome 截图或量 `getBoundingClientRect()`，量之前注入 `transition:none!important`，否则读到动画中间帧（2026-10-09、10-10 日志）。
5. **HTML 渲染 DOM ≠ 源码**：卡片内嵌 `<a>` 会被浏览器自动闭合外层，用 `span[data-go]` + JS 跳转 + `stopPropagation()`（2026-10-13）。
6. **存档共享**：`snake_achieve_<themeId>` / `bestKey` 被 `play.html` 与 `index.html` 共同读取，改结构必须两边同步（2026-10-10）。
7. **ICE 常量散在 5 个页面**（`bell/duel`、`bell/multi`、`bell/app`、`watch`、`turtle`），换配置要改 5 处；免费 TURN 已失效，跨网优先 Bell 稳定通道（2026-11-05）。
8. **数据生成脚本重跑顺序**（依赖前一步产物，别跳步）：
   ```bash
   node fetch_station_poi.js beijing   # 也可 nanjing；产出 station_poi_<city>.json / poi_cache/
   node build_station_cards.js beijing # 需要 station_poi_<city>.json → station_cards_<city>.json
   node gen_metro_geo.js               # 读 station_poi_<city>.json + play.html 的 lines → metro_geo.js
   node gen_preview.js                 # 读 station_cards_*.json → station-cards-preview.html（人工抽查）
   ```
   `metro_geo.js` 生成后还要**重新内联回 `play.html`**（旧内联缺 `stations` 字段会让卡片线路图取不到数据，2026-10-10 日志）；重跑后务必 `node smoke-test.js`。Overpass 限流严重，失败可单线从 `poi_cache/` 增量补跑。
9. **数据纪律**：只写有把握的站史/地标，不虚构店名与精确年份；内容型数据写完扫重复键（2026-09-29、10-09 日志）。站序仍需抽查的线路见 `STATUS.md` 第 5 条。
10. **别碰的东西**：本任务只授权写本批 AI-readiness 文档；不要顺手改 README、CI、源码，不要 git 操作或删除文件。删除候选只列清单交用户确认，不用 `git rm`，禁 rebase / `pull --rebase` / stash。
