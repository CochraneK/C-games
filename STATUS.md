# STATUS.md · C-games 当前真实状态

> 状态快照时间：2026-11-26。事实以实际代码 + `.workbuddy/memory/` 工作日志为准；`README.md` 正在并行修订，其旧地铁规则段落不可作为现状依据。首页实际 4 张卡见 `index.html:77-147`。

## 1. 四个一级模块

| 模块 | 入口 / 文件 | 已实现 | 测试状态 |
| --- | --- | --- | --- |
| **Snake** | `index.html` → `snake/index.html`；引擎在仓库根 `play.html`（4887 行单文件） | 苏络 `?theme=su`、77 `?theme=77`（旧 `?theme=cc` 兼容指向 77）、北京地铁、南京地铁；地铁版现行规则见下；`?mode=ladder` 晋级赛；PeerJS 联机叠加层 + 可选网状语音；存档/成就/卡片/大图/托管 | `smoke-test.js` 五主题逻辑；`mp-smoke.js` 只读探针；`ui-test.js` 真 Chrome 几何；**不在 CI** |
| **Bell** | `bell/`（德国心脏病 + 潘神心脏病）；`bell/multi/`（2–8 人）；`bell/duel/`（双人直连 + `relay.html` 稳定通道） | 单人练习、双人固定房 `SU77315`、2–8 人房、可选 WebRTC 网状语音；稳定通道为纯 HTTPS 中继、无语音 | `bell/tests/*` 3 组 + `bell/multi/tests/*` 2 组（CI 全跑）；`duel-smoke.js`、`relay-smoke.js` 本地跑 |
| **Turtle Soup（海龟汤）** | `turtle/`：`core.js` 规则 + `app.js` 界面 + `index.html`/`style.css` | 2–8 人 PeerJS 房间；房主出题，提问 / 判定「是/不是/与此无关」/ 猜底 / 翻牌；谜底在结束前从客人视图脱敏 | `turtle/tests/core.test.js` 14 项、`turtle/tests/flow.test.js` 7 项；**不在 CI** |
| **Watch（一起看）** | `watch/`：`app.js` + `index.html` + `style.css` | 2–8 人硬同步房间：房主每秒心跳、漂移校正、讨论区、可选网状语音；视频源为同一 mp4/webm 直链或各自选同一本地文件 | **无测试**；只做过 `node --check` 与 DOM id 交叉核验（2026-10-13 日志） |

## 2. Snake 地铁现行规则（以 `play.html` 为准）

- 可吃豆只来自**当前站相邻两站**：`FOOD_TARGET_METRO=24`（`play.html:518`）；`pickStation()` 不再回退到全站池。吃掉后 `retuneFood()` 把越界的旧豆子改名回相邻站（2026-10-12 日志修的实质 bug）。
- 环境站 `AMBIENT_TARGET=150`（`play.html:519`）：全城其他线路 / 本线非相邻站可见但吃不到，玩家自己找。
- 换乘闸门：`lineComplete(sn)` 本线站点全部吃完才 `trArmed=true` 弹全城换乘面板；换线后 `trArmed=false`，新线吃完前不得再换（`play.html:840-851, 2846, 2876`）。面板 `TRANSFER_MS=5000`，弹面板即暂停，关闭恢复进入前状态（`play.html:2400`）。
- 在场蛇封顶 `ACTIVE_CAP=12`（`play.html:561`）：当班制，不是每条线都有一条蛇；开局线路随机分配（2026-10-11 已撤销「开局固定 2 号线积水潭」的硬编码，那只是用户举例）。
- `?mode=ladder`：8 赛区晋级赛框架，城市→省→全区→全国→洲→全球；**只有北京、南京可玩**，其余城市锁定；晋级按成就存档覆盖度判定（2026-10-10 日志）。
- 联机叠加层在 `play.html` 末尾独立 `<script>`，只读 `window.__SNAKE__`（`cam()` / `playerHead()` / `cardPaused()` 等）画影子蛇与名字标签，**不写引擎状态**；读卡暂停时天然避免远程相撞（2026-10-11 日志）。

## 3. 联机方式

| 场景 | 通道 | 语音 | 备注 |
| --- | --- | --- | --- |
| Snake 2–8 人 | PeerJS / WebRTC 星型数据 | 可选网状 | 房主授权房间，随机分线；只读叠加层 |
| Bell 2–8 人 | PeerJS / WebRTC DataChannel | 可选网状 | 房主权威；≥4 人易受带宽/NAT 限制 |
| Bell 双人直连 `bell/duel/` | PeerJS / WebRTC 固定房 `SU77315` | 可选 | 房间页留「连不上？用稳定通道 ↗」 |
| Bell 稳定通道 `bell/duel/relay.html` | ntfy.sh 公共 HTTPS 中继（SSE + POST） | **无** | 座位 0=77 裁决、1=315；8s 订阅超时；消息经第三方 |
| Turtle Soup | PeerJS / WebRTC DataChannel | 可选网状 | 房主出题与判定 |
| Watch | PeerJS / WebRTC 硬同步 | 可选网状 | 同一视频源才同步；B 站等无公开接口，不能遥控 |

## 4. 已知未修 / 风险（如实留档）

1. **免费 TURN 已移除、自有 TURN 待配**：作废的 `openrelayproject` 凭据已从所有页面删除；ICE 现集中在根目录 `ice-config.js`（6 个页面引用，Snake 也补上了 config）。默认只保留国内可达 STUN，跨网对称 NAT 仍无可靠中继——要支持跨网语音，需在 `ice-config.js` 的自有 TURN 位填入自建 coturn 地址凭据。**不要拿 duel-smoke/relay-smoke 当真实 ICE 验收**（2026-11-05 日志 + 2026-11-27 审查）。
2. **稳定通道国内可达性未真机实测**：ntfy.sh 的 POST/SSE 在本机实测 200、CORS 允许，且公共实例不缓存历史；但国内手机流量能否连通尚未验证。页面已有 8s 订阅超时提示（2026-11-05 日志）。
3. **Watch 已有无头测试（2026-11-27）**：`watch/tests/watch.test.js` 12 项真动态断言（沙箱加载/邀请码校验/漂移三分支/时长夹取/8 人上限），已进 CI。仍不测真语音、真解码、布局几何（需真设备/真 Chrome）。
4. **CI 已扩展（2026-11-27）**：`.github/workflows/bell-tests.yml` 已改名为 Games checks，paths 覆盖 bell/turtle/watch/play.html/smoke/mp-smoke/ice-config/rtc-config，共 11 组测试 + 9 个语法检查（~5s），含 Watch 黑盒测试与 rtc-config 完整性测试。仍不含 ui-test（需真 Chrome）、duel/relay smoke（外部依赖）。
5. **数据待核**：手写站卡与历史沿革只覆盖部分站点；部分线路站序仍待抽查（北京昌平/房山/燕房/亦庄T1，南京 5/7/10/S4/S6/S8）（2026-10-08、10-09、10-10 日志）。**南京 6 号线已核实为正确**：项目 20 站 = 官方"19 站（不含南京南站）"+ 南京南站，与开通报道一致（2026-11-27 核实，勿再当 bug 改）。
6. **陈旧豆子/指示器回归风险**：改 `curStation` 或 `pickStation()` 时必须同步 `retuneFood()` 与前向邻站指示器，否则「只能吃相邻两站」会名存实亡（2026-10-12 日志）。
7. `bell/app.js` 故意不加 `pageshow persisted → reload`（会打断还能用的房间）；其余 4 个页面用 reload 解 bfcache 僵尸房间（2026-11-05 日志）。
