# C-games 架构说明

> 依据当前代码与工作日志，不是 README 旧版描述。仓库是零构建的 GitHub Pages 静态站点：没有打包器、没有后端；联机依赖公共 PeerJS 信令 / WebRTC，Bell 稳定通道另走 ntfy.sh 公共 HTTPS 中继。

## 1. 顶层地图

```text
index.html              首页：4 张一级卡（Snake / Bell / Turtle / Watch），第 77–147 行
play.html               Snake 引擎（单文件 4887 行）+ 联机叠加层（末尾独立 <script>）
snake/index.html        Snake 落地页（旧直链兼容；引擎不在此目录）
bell/                   Bell 德国心脏病 + 潘神心脏病（双玩法）
  game-core.js / pan-core.js     两套牌局规则核心
  app.js / index.html / style.css 单人练习 + 大厅
  multi/               2–8 人房（core.js / app.js / index.html / style.css / tests/）
  duel/                双人固定房 SU77315（app.js / index.html）+ 稳定通道（relay.js / relay.html）
  tests/               3 组规则/大厅测试
turtle/                海龟汤（core.js 规则 + app.js 界面 + tests/）
watch/                 一起看（app.js / index.html / style.css，无测试）
*.js                   数据生成脚本 + 无头冒烟测试（见 HANDOFF.md）
.github/workflows/     bell-tests.yml：只覆盖 bell/**
```

## 2. Snake：单文件引擎 + 扩展点

### 2.1 数据与引擎边界

`play.html` 内部按出现顺序有 3 类脚本块：数据块（线路站序、卡片数据、`metro_geo.js` 内联的 `METRO_GEO`）、主逻辑 IIFE、末尾联机叠加层 IIFE。`smoke-test.js` 必须按出现顺序把全部 `<script>` 注入同一个 sandbox，否则主逻辑取不到数据（2026-10-10 日志）。

主逻辑 IIFE 顶层 `var` 不挂全局，无头测试读不到内部变量；观测靠 `window.__SNAKE__`（`play.html:4261`）与 DOM 产物（例如 `rankEl.textContent` 的「名次/总数」）（2026-10-08 日志）。

### 2.2 扩展点：`THEMES` 与 `MODES`

- `THEMES`（`play.html:611`）：每个玩法一个配置对象。`kind:"text"` 用 `chars/foodChars`；`kind:"metro"` 用 `lines:[{name,color,stations:[...]}]`。`THEMES.cc=THEMES["77"]`（`play.html:703`）兼容旧链接。新增版本只加配置 + `index.html` 的卡片，引擎零改动。
- `MODES`（`play.html:767`）：`text` 与 `metro` 两个模块实现同一套钩子：`init / lineBased / botCount / playerDef / botDef / homeLineFor / mkFood / onTick / onEat / drawFood / drawBody / drawHeadLabel / drawOverlay / updateHud / buildPanel`。引擎只在 `MODE=MODES[THEME.kind]` 处判断一次 kind（2026-10-08 日志：从 23 处降到 1 处）。第三种玩法只需加模块对象 + 一个 `THEME.kind`。
- `LADDER`（`play.html:4058`）：晋级赛数据树与判定（8 赛区，北京/南京可玩），入口 `?mode=ladder`，游戏内返回 `?from=ladder`。
- 只读探针 `window.__SNAKE__` 暴露例如 `cam()`、`playerHead()`、`cardPaused()`、`metroState()`、`adjacentNames()`、`foodNames()`、`ambientCount()`、`transferState()`、`ladderRegions()` 等 getter；用于无头自检与叠加层，**不提供写接口**。

### 2.3 地铁现行规则的关键常量

`FOOD_TARGET_METRO=24`（可吃，仅当前站相邻两站）、`AMBIENT_TARGET=150`（全城环境站，可见不可吃）、`ACTIVE_CAP=12`（在场蛇含玩家封顶）、`TRANSFER_MS=5000`（换乘面板倒计时）。闸门 `lineComplete(sn)` 通过才置 `trArmed=true`；换线后 `trArmed=false` 锁定到新线吃完。改这几处必须同步 `retuneFood()`、前向邻站指示器、`ensureNextStation()`，并跑 `node smoke-test.js`（2026-10-11、10-12 日志）。

### 2.4 联机叠加层

`play.html` 末尾第三个 `<script>`：PeerJS 房主授权房间（星型数据 + 网状语音，2–8 人），每 40ms 只读 `window.__SNAKE__` 的相机变换画远端「影子蛇」（白圈 + 名字标签，与 AI 蛇区分），每 120ms 广播位置。所有状态留在叠加层，`paused` 停 tick 时远程重叠不产生碰撞。自检 `mp-smoke.js` 断言探针返回有限数值、相机中心映射正确。

## 3. Bell：双通道 + 共享规则核心

```text
规则核心  game-core.js（德国心脏病 56 张水果牌、恰好 5 颗抢铃）
          pan-core.js（潘神心脏病 54 张扑克、7/J/Q/K/王或数字和 7 的倍数）
          multi/core.js（MultiBellCore UMD，被 duel/ 与 relay.js 复用）

通道 A  直连 WebRTC：PeerJS 固定 id 房间 / bell/multi/ 房主权威 DataChannel（可选网状语音）
通道 B  稳定通道：bell/duel/relay.js → ntfy.sh HTTPS POST + SSE，无 WebRTC、无语音
```

- 直连双人房 `SU77315`：座位 77/315 与「谁当房主」解耦，固定 id `cgames-bell-duel-v1-su77315-host` 抢到即裁决端；6s 加入超时、`?seat=77|315` 直达、房间码校验在通用 8–12 位正则之前（2026-10-13、10-17 日志）。
- 稳定通道：座位 0=77 固定裁决、1=315 客人；客人必须收到 77 的 `state` 回执且 `seats[1].cid` 匹配才算入座；topic 常量 `cgames-r2-su77315-7f3c9a1b`（不用房间码本身），不订阅 `since=all`，用 SSE `outer.id` 与 `rev` 去重挡旧；8s 订阅超时；只读调试口 `window.__relayDebug`。
- 两种通道并存：大厅/多人页输入 `SU77315` 默认走 B；A 保留并在房间栏留「连不上？用稳定通道 ↗」。
- 无头测试用替身 Peer 类模拟双浏览器消息流 (`duel-smoke.js`) 与房间昵称/准备流程 (`bell/multi/tests/room.test.js`)；2026-11-05 日志确认的规则是：只发给已登记座位的连接、`welcome` 才算入座、bfcache 用 reload 或 `hardReconnect()` 解僵尸房。

## 4. Turtle Soup：规则与界面分离

`turtle/core.js` 是纯规则模块（`create / validatePuzzle / addMessage / answerQuestion / markSolved / reveal / progress / guessMatch / copy` 等），返回 `{ok, state/errors}`；`turtle/app.js` 负责 PeerJS 房间（房主出题、客人提问）、渲染与语音。安全边界在 `sanitize()`：**谜底只在 `phase==='solved'||'revealed'` 时下发客人**，`flow.test.js` 专门验这条（2026-10-13 日志建立的模块）。两文件无构建步骤，浏览器直接 `<script>` 加载。

## 5. Watch：硬同步房间

`watch/app.js` + `index.html` + `style.css`，复用 Turtle 的 PeerJS 房主授权模式。协议：房主是真值源，每秒广播 `{paused,t,ts}`；接收端 `target = paused ? t : t+(now-ts)/1000`；偏差 >0.45s 直接 seek，0.12–0.45s 用 `playbackRate` 微调；成员 `{type:'ctl'}` 操作经房主 apply 后广播，`syncing=true` 120ms 抑制回环；新成员加入补发 `src` + `state`。源必须是同一 mp4/webm 直链或各自选同一本地文件；B 站等无公开 IFrame Player API 的站点不能硬同步（2026-10-13 日志）。无测试。

## 6. 模块边界原则

1. **Snake 引擎不动**：联机、晋级赛等以叠加层 / 独立脚本块方式接入；跨页面共享存档格式（`snake_achieve_<id>`、`bestKey`）改动必须同步 `index.html`。
2. **Bell 新旧隔离**：`multi/` 与 `duel/` 各自独立文件，共用 `multi/core.js` 规则核心；稳定通道是 `duel/` 内新增页面，不替换旧直连版。
3. **Turtle 规则可单测**：`core.js` 不碰 DOM / 网络，测试直接 `require('../core.js')`。
4. **Watch 自包含**：不依赖 Snake / Bell 的脚本，只有三个文件。

## 7. 数据与生成脚本（不进运行时）

`fetch_station_poi.js`（OSM Overpass + Wikidata 文保 → `station_poi_<city>.json` + `poi_cache/`）、`build_station_cards.js`（合并 → `station_cards_<city>.json`）、`gen_metro_geo.js`（→ `metro_geo.js`，需重新内联回 `play.html`）、`gen_preview.js`（→ `station-cards-preview.html` 人工抽查页）。高德/百度 POI 条款禁止离线存储与再分发，所以只烘焙 OSM(ODbL)/Wikidata(CC0) 可分发数据（2026-10-10 日志）。
