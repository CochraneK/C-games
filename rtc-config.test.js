/* rtc-config.test.js —— 守护「联机配置集中化」改动的回归测试
 *
 * 背景（2026-11-27 审查）：作废的 openrelay TURN 曾散在 5 个页面；Snake 联机
 * 更是完全没把 config 传给 PeerJS，跨网语音必失败。现集中到根 ice-config.js。
 * 本测试用 vm 真正执行配置脚本（验运行时产物，而非 grep 注释），并静态核对各页面引用。
 *
 * 不测：真实 ICE 连通性 / TURN 中继是否可达 —— 那需要真机 + 自建 coturn，属真实验收。
 */
const fs = require("fs"), vm = require("vm"), path = require("path"), assert = require("assert");
const ROOT = __dirname;
let ok = true;
function check(cond, msg) { if (cond) console.log("  PASS " + msg); else { console.error("  FAIL " + msg); ok = false; } }

// —— 1. 真正执行 ice-config.js，验证运行时产物 ——
console.log("[1] ice-config.js 运行时产物");
const cfgSrc = fs.readFileSync(path.join(ROOT, "ice-config.js"), "utf8");
const win = {};
vm.runInNewContext(cfgSrc, { window: win });
const cfg = win.CGAMES_RTC_CONFIG;
check(!!cfg && Array.isArray(cfg.iceServers), "window.CGAMES_RTC_CONFIG.iceServers 是数组");
check(cfg && cfg.iceCandidatePoolSize === 2, "iceCandidatePoolSize = 2");
check(cfg && cfg.iceServers.some(s => String(s.urls).indexOf("stun:") >= 0), "至少含一个 STUN");
const hasOpenrelay = cfg.iceServers.some(s => /openrelay|openrelayproject|192\.0\.2\.1/.test(JSON.stringify(s)));
check(!hasOpenrelay, "活动配置里没有作废的 openrelay TURN");
check(win.CGAMES_PEER_SIGNALING === null, "自建 PeerServer 默认关闭（null）");

// —— 2. 六个页面都引用了 ice-config.js，且相对路径能解析到文件 ——
console.log("[2] 页面引用与相对路径");
const pages = {
  "play.html": "./ice-config.js",
  "bell/index.html": "../ice-config.js",
  "bell/duel/index.html": "../../ice-config.js",
  "bell/multi/index.html": "../../ice-config.js",
  "turtle/index.html": "../ice-config.js",
  "watch/index.html": "../ice-config.js"
};
for (const [rel, ref] of Object.entries(pages)) {
  const html = fs.readFileSync(path.join(ROOT, rel), "utf8");
  check(html.indexOf("ice-config.js") >= 0, rel + " 引用了 ice-config.js");
  const target = path.resolve(path.dirname(path.join(ROOT, rel)), ref);
  check(fs.existsSync(target), rel + " 的相对路径 " + ref + " 指向真实文件");
}

// —— 3. Snake 联机把 config 传给了 PeerJS（此前完全没传）——
console.log("[3] Snake 联机 Peer 构造");
const play = fs.readFileSync(path.join(ROOT, "play.html"), "utf8");
check(/new window\.Peer\(id,\{debug:0,config:ICE\}\)/.test(play), "房主 new Peer 传了 config:ICE");
check(/new window\.Peer\(\{debug:0,config:ICE\}\)/.test(play), "客人 new Peer 传了 config:ICE");
check(/var ICE=\(window\.CGAMES_RTC_CONFIG\)\|\|/.test(play), "Snake 的 ICE 优先取共享配置、有兜底");

// —— 4. 5 个文件都是「共享优先 + 内联兜底」，且活动代码无作废凭据 ——
console.log("[4] 各页面 ICE 写法");
const jsFiles = ["bell/app.js", "bell/duel/app.js", "bell/multi/app.js", "turtle/app.js", "watch/app.js"];
for (const rel of jsFiles) {
  const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
  check(/window\.CGAMES_RTC_CONFIG/.test(src), rel + " 引用共享配置");
  // 去掉注释后再查作废凭据，避免把历史说明当违规
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  check(!/openrelay|openrelayproject|192\.0\.2\.1/.test(code), rel + " 活动代码无作废 TURN 凭据");
}

console.log(ok ? "\nRTC CONFIG TEST: PASS" : "\nRTC CONFIG TEST: FAIL");
process.exit(ok ? 0 : 1);
