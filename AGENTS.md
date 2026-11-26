# AGENTS.md · C-games 协作约定

本文件给在本仓库工作的 AI / 人类协作者。目标是让改动**可验证、可回滚、不破坏既有分享链接**。

## 0. 事实优先级（最先读）

1. **实际代码 + `.workbuddy/memory/*.md` 工作日志**为准。
2. `README.md` 已于 2026-11-26 系统审查后修订：现行地铁规则（相邻两站/环境站/整线解锁换乘/12 蛇上限）、四模块范围、联机通道、校验矩阵均已对齐代码。若仍有细节落后，以实际代码 + 工作日志为准。
3. 首页实际是 4 张卡：`index.html` 第 77–147 行 = Snake / Bell / Turtle Soup（海龟汤）/ Watch 一起看。

带日期的结论须注明来源日志日期（例如「2026-11-05 日志」）。

## 1. 命令白名单

在仓库根目录执行；只用下列命令，不引入新的构建步骤（仓库是零构建、静态 Pages 站点）：

```bash
python3 -m http.server 8080          # 本地起服务，访问 http://localhost:8080

# Snake 引擎（play.html，单文件）
node smoke-test.js                   # 五主题逻辑冒烟：su/77/cc/beijing/nanjing
node mp-smoke.js                     # 联机叠加层只读探针自检
node ui-test.js                      # 真 Chrome 无头 UI/几何断言（需本机 Chrome）
node measure_transfer.js             # 换乘站/枢纽占比调参实测

# Bell
node duel-smoke.js                   # 双人固定房间 SU77315（直连版）流程
node relay-smoke.js                  # 稳定通道（ntfy.sh HTTPS 中继）双客户端模拟
node bell/tests/core.test.js
node bell/tests/pan-core.test.js
node bell/tests/lobby.test.js
node bell/multi/tests/core.test.js
node bell/multi/tests/room.test.js

# Turtle Soup
node turtle/tests/core.test.js       # 14 项规则断言
node turtle/tests/flow.test.js       # 7 项房间流程/谜底脱敏断言

# 语法检查
node --check <文件.js>
```

`watch/` 目前**没有测试**；不要声称 watch 被自动验收过。CI 见 `.github/workflows/bell-tests.yml`，只监听 `bell/**`，跑 5 组 bell 测试 + 5 个 `node --check`，不覆盖 Snake / Turtle / Watch。

## 2. 改代码前：先写会红的断言

- 对于任何行为改动，**先在对应测试里加一条针对该行为的断言，跑一次看到它真的红，再改代码**。
- 探针要走真实路径：`window.__SNAKE__`（Snake）、`window.__relayDebug`（Bell 稳定通道）是只读观测口，测试要读它们，不要靠重写内部状态制造「绿」。
- stub 不算验收：vm 打桩只验逻辑与 DOM 结构；抽屉几何、画布位图、卡片溢出、布局坍缩必须在真 Chrome 里截图/`getBoundingClientRect()` 验（2026-10-09、2026-10-10 日志）。
- 生成型细节（站序、坐标、POI、卡片内容）**逐项核实**，不靠「看起来对」；内容纪律是只写有把握的事实，不虚构店名与精确年份（2026-09-29、2026-10-09 日志）。
- **Edit 工具报 "Successfully edited" 不等于落盘**：改完用 grep 复核关键字真在磁盘上（2026-10-11、2026-10-13 日志踩过 3 次）。
- 用户说「比方 / 比如 / 例如」时，后面跟的具体名词是说明性例子，不是硬编码需求（2026-10-11 日志：积水潭开局示例被误当硬需求，已撤销）。
- 用户贴来的 DOM 片段是**浏览器修正后的渲染结果**，源码里搜不到不等于不是本仓库（2026-10-13 日志：嵌套 `<a>`）。

## 3. Git 红线

- **禁止 `git rebase`、`git pull --rebase`、`git stash`**。
- 历史分叉时用 `git merge FETCH_HEAD` 保住双方提交，**不 force push**；冲突按实际情况人工裁决（2026-10-11 日志中 `play.html` 用 `git checkout --ours`，因为我们一方是严格超集）。
- **删除候选只列清单交用户逐项确认**，不自行删除；**不用 `git rm`**；优先可逆操作（`.bak` / 归档）。
- 只改本任务被授权的文件。接受子任务时，授权范围之外的文件（含 README、CI、源码）一律不动。
- 远端核验用 `git ls-remote` / `gh api`；本机沙箱可能不写远端追踪 ref，`git status` 显示 `[gone]` 不代表推送失败（2026-09-29 日志）。

## 4. 联机与数据的硬约束

- 跨网（一边 WiFi 一边手机流量）+ 无可用 TURN 时 WebRTC 打不通；免费 `openrelayproject` 静态凭据已作废、DNS 被黑洞（2026-11-05 日志）。优先 Bell 稳定通道，不要继续在 PeerJS 层堆重连。
- 相对路径按**当前页面所在目录**解析：`bell/multi/app.js` 里回双人房必须写 `../duel/`，写 `./duel/` 会 404（2026-11-02 日志）。
- 存档格式跨页面共享：`snake_achieve_<themeId>` 与各主题 `bestKey` 由 `play.html` 与 `index.html` 共同读取，改结构必须两边同步（2026-10-10 日志）。
- 数据生成脚本按序跑（见 `HANDOFF.md`），`metro_geo.js` 生成后必须重新内联进 `play.html`；`smoke-test.js` 按出现顺序执行页面内所有 `<script>` 块。
