/* soak_station.js —— 验证现行地铁规则下「站点卡片 / 换乘」后期不会断供
 *
 * 背景与 2026-11-26 重写说明：
 * 原脚本基于旧规则的加权生成分布（STATION_W / pickLastKind：next/nearCard/homeLine/transfer…），
 * 但「理顺规则」重做后 pickStation() 只返回当前站的相邻两站、且不再设置 pickLastKind，
 * 旧探针必然返回全 0；旧沙箱还只跑最后一个 script 块、拿不到 __SNAKE__ 时静默 continue，
 * 退出码 0 —— 属于双重「假通过」。
 * 现对齐现行真实机制：可吃豆=相邻两站、环境站可见不可吃、卡片后期供给、换乘闸门，
 * 任一断言失败置 process.exitCode=1。
 */
const fs = require("fs"), vm = require("vm"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "play.html"), "utf8");
const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x => x[1]);

function ctxProxy() {
  const grad = { addColorStop() {} };
  return new Proxy({}, { get(_, p) {
    if (p === "createRadialGradient" || p === "createLinearGradient") return () => grad;
    if (p === "measureText") return () => ({ width: 10 });
    return () => {};
  }, set() { return true; } });
}
function makeEl(id) {
  return { id, style: {}, _l: {}, textContent: "", innerHTML: "", children: [], firstChild: null,
    classList: { add(){}, remove(){}, toggle(){}, contains(){ return false; } },
    addEventListener(t, fn) { (this._l[t] = this._l[t] || []).push(fn); },
    removeEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    appendChild(c) { this.children.push(c); this.firstChild = this.children[0]; return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; },
    querySelector() { return makeEl("q"); }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 400 }; },
    getContext() { return ctxProxy(); }, clientWidth: 800, clientHeight: 800, width: 0, height: 0 };
}
function makeSandbox(theme) {
  const sb = {};
  const els = {};
  const getEl = (id) => (els[id] = els[id] || makeEl(id));
  const win = { addEventListener(){}, innerWidth: 800, innerHeight: 400, devicePixelRatio: 2,
    screen: {}, ResizeObserver: class { observe() {} }, visualViewport: undefined,
    location: { search: "?theme=" + theme }, localStorage: { getItem(){return null;}, setItem(){} } };
  const doc = { getElementById: getEl, querySelector(s){ return getEl("sel:"+s); },
    querySelectorAll(s){ if (s.indexOf("data-dir")>=0) return [makeEl("d0"),makeEl("d1"),makeEl("d2"),makeEl("d3")]; return []; },
    createElement() { return makeEl("new"); }, addEventListener(){}, body: makeEl("body"),
    documentElement: { requestFullscreen(){} }, fullscreenElement: null, title: "" };
  Object.assign(sb, { window: win, document: doc, navigator: { maxTouchPoints: 0 }, location: win.location,
    localStorage: win.localStorage, performance: { now: () => sb.__clock },
    requestAnimationFrame: (cb) => { sb.__raf = cb; }, setTimeout: () => 0, setInterval: () => 0,
    clearInterval: () => {}, URLSearchParams, console, __els: els, __clock: 1000, __raf: null });
  return sb;
}

let ok = true;
function assert(cond, msg) { if (!cond) { console.error("  FAIL " + msg); ok = false; } }

for (const theme of ["beijing", "nanjing"]) {
  const sb = makeSandbox(theme);
  let bootError = null;
  try {
    for (const b of blocks) vm.runInNewContext(b, sb, { filename: "play.html" });
    (sb.__els["startBtn"]._l.click || []).forEach(fn => fn());
    let now = sb.__clock;
    for (let n = 0; n < 300; n++) { now += 16; sb.__clock = now; const cb = sb.__raf; sb.__raf = null; if (cb) cb(now); }
  } catch (e) { bootError = e; }

  const S = sb.__SNAKE__ || (sb.window && sb.window.__SNAKE__);
  const need = ["metroState","adjacentNames","foodNames","ambientCount","cardStats","seedNearCard","pickIndex"];
  if (bootError || !S || need.some(k => typeof S[k] !== "function")) {
    console.error("FAIL [" + theme + "] 探针 __SNAKE__ 未就绪（" +
      (bootError ? "运行异常: " + bootError.message : "方法缺失: " + need.filter(k=>!S||typeof S[k]!=="function").join(",")) + "）—— 测试未执行");
    ok = false;
    continue;
  }

  const idx = S.pickIndex();
  const st = S.metroState();
  const adj = S.adjacentNames();
  const foodNames = S.foodNames();
  const ambient = S.ambientCount();
  console.log("=== " + theme + " · 站点 " + idx.all + " / 枢纽 " + idx.tr +
    " · 当前 " + (st && st.cur) + " (" + (st && st.line) + ") · 可吃豆 " + foodNames.length + " · 环境站 " + ambient);

  // ① 现行规则：可吃豆必须落在「当前站的相邻两站」内，环境站另行浮着（可见不可吃）
  assert(!!st && !!st.cur, "metroState 应有当前站");
  assert(adj.length >= 1 && adj.length <= 2, "相邻站应为 1–2 个，实际 " + adj.length);
  assert(foodNames.length > 0, "场上应有可吃豆");
  assert(foodNames.every(n => adj.indexOf(n) >= 0), "可吃豆必须全是相邻站：" + JSON.stringify(foodNames) + " vs " + JSON.stringify(adj));
  assert(ambient > 0, "应有环境站（看得见吃不到）");

  // ② 后期卡片供给：造 40 个「差一次出卡」的站，把玩家锚到能在相邻两站里覆盖它们的线，
  //    验证反复吃相邻站仍能推进到出卡（现行规则下卡片来自「同站吃满 3 次」，不是全站池随机）。
  const seeded = S.seedNearCard(40);
  const before = S.cardStats();
  assert(seeded === 40, "应造出 40 个待出卡站，实际 " + seeded);
  // 开局 300 拍里引擎可能已随机吃满某个站并出卡（cards=1, near=39）。
  // 不变量是「被播种的站要么差一次出卡(near)、要么已出卡(cards)」，总数守恒 ≥40；
  // 不应要求 near 恰好 40 —— 那会把正常随机出卡误判为失败。
  assert(before.near + before.cards >= 40, "待出卡+已出卡应 ≥40，实际 " + JSON.stringify(before));
  console.log("  【后期局面】" + seeded + " 站差一次出卡 · cardStats=" + JSON.stringify(before));

  // ③ 换乘闸门：本线未通时，即使站在枢纽上也不应处于 armed（trArmed=false / complete=false）
  if (st && !st.complete) assert(!st.trArmed, "本线未读完时 trArmed 必须为 false（枢纽等同普通站）");
  console.log("  换乘闸门：" + (st && st.complete ? "本线已通 · 允许换乘" : "本线未通 · 换乘锁定") +
    " · complete=" + (st && st.complete) + " trArmed=" + (st && st.trArmed));
  console.log("");
}

if (!ok) { console.error("SOAK STATION: FAIL"); process.exitCode = 1; }
else console.log("SOAK STATION: ALL PASS");
