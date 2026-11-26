/* 一起看 Watch · 无头黑盒测试
   运行：node watch/tests/watch.test.js
   零外部依赖：只用 Node 内置 fs / path / vm / assert；退出码 0=PASS，1=FAIL。

   覆盖：沙箱加载与只读探针、邀请码 CODE_RE 校验、漂移校正三分支、
        时长上下界夹取、8 人房间容量（含房主，第 9 人被拒）、关键常量静态断言。

   明确「不测」的边界（避免伪造通过）：
   - 不测真实 getUserMedia / WebRTC 语音 / 真浏览器解码：需要真设备、真网络、真解码器，
     本文件只用 FakePeer + video mock 驱动消息流与播放器状态机，不模拟设备能力。
   - 不测布局几何 / 截图 / 溢出：那属于真 Chrome 的活，vm 桩无法验收。
   - vm 沙箱里 setInterval / setTimeout 一律 no-op，防止心跳定时器挂住进程；
     FakePeer 用自己的 later() 队列驱动异步 open/connection，与沙箱定时器完全隔离。 */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');

const appPath=path.resolve(__dirname,'../app.js');
const app=fs.readFileSync(appPath,'utf8');

/* ---------- 可控时钟：app.js 里只有 Date.now()，用普通对象顶替即可 ---------- */
const clock={now:1700000000000};
const FakeDate={now:()=>clock.now};

/* ---------- FakePeer 的异步驱动队列（不进沙箱） ---------- */
let queue=[];
function later(fn){ queue.push(fn); return queue.length; }
function drain(){ let n=0; while(queue.length&&n++<4000) queue.shift()(); assert.ok(n<4000,'FakePeer 回调队列溢出'); }
async function tick(){ for(let i=0;i<20;i++){ await Promise.resolve(); drain(); } }

const network=new Map();   // peerId -> FakePeer
const created=[];          // 按创建顺序记录，便于取回某个页面的 peer 实例
let seq=0;

class Events{
  constructor(){ this.handlers={}; }
  on(k,fn){ (this.handlers[k]??=[]).push(fn); return this; }
  emit(k,arg){ for(const fn of this.handlers[k]??[]) fn(arg); }
}

class Conn extends Events{
  constructor(peer,self){
    super();
    this.peer=peer;        // 对端 id
    this.self=self;        // 本地 id
    this.open=false;
  }
  send(data){
    assert.ok(this.open,'连接未打开就 send');
    this.twin.emit('data',JSON.parse(JSON.stringify(data)));
  }
  close(){
    if(!this.open) return;
    this.open=false; this.emit('close');
    if(this.twin.open){ this.twin.open=false; this.twin.emit('close'); }
  }
}

class FakePeer extends Events{
  constructor(id){
    super();
    this.id=(typeof id==='string')?id:('guest-'+(++seq));
    this.open=false;
    this.destroyed=false;
    this.made=[];          // 本端主动 connect() 产生的连接
    this.incoming=[];      // 对端发来的连接
    network.set(this.id,this);
    created.push(this);
    later(()=>{ this.open=true; this.emit('open'); });
  }
  connect(id){
    const remote=network.get(id);
    const a=new Conn(id,this.id), b=new Conn(this.id,id);
    a.twin=b; b.twin=a;
    this.made.push(a);
    /* 邀请码校验类测试只关心 choose() 同步设置的 role/code，没有真实房主；
       这时保留一条挂起连接即可，不能 assert 失败去污染别的用例。 */
    if(!remote) return a;
    remote.incoming.push(b);
    later(()=>{
      remote.emit('connection',b);
      a.open=b.open=true;
      b.emit('open'); a.emit('open');
    });
    return a;
  }
  call(){ throw Error('语音需要真 WebRTC 设备，本文件不模拟'); }
  reconnect(){}
  destroy(){ this.destroyed=true; }
}

/* ---------- DOM 桩：所有 id 来自 watch/index.html ---------- */
function node(id){
  const classes=new Set(), handlers={};
  return {
    id, tagName:'DIV', value:'', textContent:'', innerHTML:'', disabled:false,
    style:{}, files:null, scrollTop:0, scrollHeight:0,
    classList:{
      add:k=>classes.add(k), remove:k=>classes.delete(k), contains:k=>classes.has(k),
      toggle:(k,f)=>{ if(f===true) classes.add(k); else if(f===false) classes.delete(k);
                      else if(classes.has(k)) classes.delete(k); else classes.add(k); }
    },
    addEventListener:(k,fn)=>{ handlers[k]=fn; },
    setAttribute(){}, appendChild(){}, removeChild(){}, focus(){},
    click(){ handlers.click?.({target:this}); },
    fire(k,arg){ handlers[k]?.(arg); }
  };
}

function makeVideo(){
  const handlers={};
  return {
    id:'video', tagName:'VIDEO',
    paused:true, currentTime:0, duration:0, playbackRate:1, src:'',
    load(){},
    play(){ this.paused=false; return Promise.resolve(); },
    pause(){ this.paused=true; },
    addEventListener(k,fn){ (handlers[k]??=[]).push(fn); },
    fire(k,arg){ for(const fn of handlers[k]??[]) fn(arg); }
  };
}

function makePage(search='',nickname='测试昵称'){
  const nodes=new Map();
  const video=makeVideo();
  const $=id=>{
    if(id==='video') return video;
    if(!nodes.has(id)) nodes.set(id,node(id));
    return nodes.get(id);
  };
  const url='https://test.local/C-games/watch/'+(search||'');
  const win={Peer:FakePeer,addEventListener(){},prompt:()=>{}};
  const loc={href:url,search:search||'',pathname:'/C-games/watch/'};
  win.location=loc;
  const hist={replaceState:(_a,_b,u)=>{
    const s=String(u), q=s.indexOf('?');
    loc.href=s; win.location.href=s; loc.search=q>=0?s.slice(q):'';
  }};
  const nav={clipboard:{writeText:async()=>{}},mediaDevices:{}};
  const doc={
    getElementById:$,body:node('body'),
    head:{appendChild(){},removeChild(){}},documentElement:node('html'),
    createElement:t=>node('created-'+t),createTextNode:s=>({textContent:s})
  };
  const peerIndex=created.length;
  let loadError=null;
  try{
    vm.runInNewContext(app,{
      window:win, document:doc, navigator:nav, history:hist, location:loc,
      setTimeout:()=>0, clearTimeout:()=>{}, setInterval:()=>0, clearInterval:()=>{},
      URL, URLSearchParams, Date:FakeDate, console
    },{filename:'watch/app.js'});
  }catch(e){ loadError=e; }
  $('nickname').value=nickname;
  return {
    win, $, video, loadError,
    get:()=>win.__watchDebug?win.__watchDebug.get():null,
    peer:()=>created[peerIndex],
    conn:()=>created[peerIndex]?.made[0]
  };
}

/* 建一对真实连通的房主/客人，并触发 loadedmetadata 让客人 localReady=true。 */
async function connectedPair(){
  const host=makePage('');
  if(host.loadError) throw host.loadError;
  host.$('createBtn').click();
  await tick();
  const code=host.get().code;
  assert.match(code,/^[A-Z2-9]{4}$/,'房主随机邀请码应合法');
  assert.equal(host.get().role,'host');
  assert.equal(host.get().members.length,1,'房主自己占一个席位');

  const guest=makePage('?room='+code);
  if(guest.loadError) throw guest.loadError;
  guest.$('joinBtn').click();
  await tick();
  assert.equal(guest.get().role,'guest');
  assert.equal(guest.get().code,code);
  assert.ok(guest.conn(),'客人应持有一条到房主的连接');
  assert.equal(host.get().members.length,2,'客人应出现在房主名册');

  guest.video.fire('loadedmetadata');   // 关键：localReady 只在这里置 true
  assert.equal(guest.get().ready,true);
  return {host,guest,conn:guest.conn()};
}
function inject(conn,packet){ conn.emit('data',packet); }

/* ---------- 测试 launcher：异步用例也能逐条记 PASS/FAIL ---------- */
const results=[];
async function t(name,fn){
  try{ await fn(); results.push({name,ok:true}); console.log('  ✓ '+name); }
  catch(e){
    results.push({name,ok:false,err:e&&e.message||String(e)});
    console.error('  ✗ '+name+' → '+(e&&e.message||e));
  }
}

(async()=>{
  console.log('Watch 无头黑盒测试（vm + FakePeer + video mock）');

  await t('1. 页面脚本在 vm 沙箱无异常加载，__watchDebug 存在且初始 role=welcome',()=>{
    const p=makePage();
    assert.equal(p.loadError,null,'脚本加载不应抛异常：'+(p.loadError&&p.loadError.message));
    assert.ok(p.win.__watchDebug&&typeof p.win.__watchDebug.get==='function','只读探针应存在');
    const s=p.get();
    assert.equal(s.role,'welcome');
    assert.equal(s.code,'');
    assert.equal(s.members.length,0);
    assert.equal(s.ready,false);
    assert.equal(s.t,0);
    assert.equal(s.src,'');
  });

  await t('2a. 邀请码：合法小写 a7k2 被接受并转大写',async()=>{
    const p=makePage('?room=a7k2');
    p.$('joinBtn').click(); await tick();
    assert.equal(p.get().role,'guest');
    assert.equal(p.get().code,'A7K2');
  });

  await t('2b. 邀请码：合法大写 A7K2 被接受',async()=>{
    const p=makePage('?room=A7K2');
    p.$('joinBtn').click(); await tick();
    assert.equal(p.get().role,'guest');
    assert.equal(p.get().code,'A7K2');
  });

  await t('2c. 邀请码：含数字 0 / 1 的码被拒绝',async()=>{
    for(const raw of ['ab1d','A0K2','A7K1']){
      const p=makePage('?room='+raw);
      assert.equal(p.$('joinCode').value,'','非法码不应被预填：'+raw);
      p.$('joinBtn').click(); await tick();
      assert.equal(p.get().role,'welcome','应拒绝：'+raw);
    }
  });

  await t('2d. 邀请码：长度不是 4 位被拒绝（3 位与 5 位）',async()=>{
    for(const raw of ['A7K','A7K22']){
      const p=makePage('?room='+raw);
      assert.equal(p.$('joinCode').value,'','非法长度不应被预填：'+raw);
      p.$('joinBtn').click(); await tick();
      assert.equal(p.get().role,'welcome','应拒绝长度：'+raw);
    }
  });

  await t('3a. 漂移校正：偏差 > 0.45s 直接 seek，倍速归 1',async()=>{
    const {guest,conn}=await connectedPair();
    clock.now=1700000000000;
    guest.video.currentTime=10; guest.video.paused=true; guest.video.playbackRate=1.06;
    inject(conn,{type:'state',paused:true,t:11,dur:60,ts:clock.now});
    assert.equal(guest.video.currentTime,11,'应直接跳到目标 11s');
    assert.equal(guest.video.playbackRate,1,'seek 后倍速应复位');
  });

  await t('3b. 漂移校正：正向偏差 0.2s（含 ts 补偿）→ 1.06 倍速，不 seek',async()=>{
    const {guest,conn}=await connectedPair();
    clock.now=1700000001000;
    guest.video.currentTime=10; guest.video.paused=true; guest.video.playbackRate=1;
    /* paused=false 时目标 = t + (now-ts)/1000 = 10 + 0.2 = 10.2，diff=+0.2 */
    inject(conn,{type:'state',paused:false,t:10,dur:60,ts:clock.now-200});
    assert.equal(guest.video.playbackRate,1.06);
    assert.equal(guest.video.currentTime,10,'微调分支不应改动 currentTime');
    assert.equal(guest.video.paused,false);
  });

  await t('3c. 漂移校正：负向偏差 -0.2s → 0.94 倍速，不 seek',async()=>{
    const {guest,conn}=await connectedPair();
    clock.now=1700000002000;
    guest.video.currentTime=10.4; guest.video.paused=false; guest.video.playbackRate=1;
    /* 目标 = 10 + 0.2 = 10.2，diff=-0.2 */
    inject(conn,{type:'state',paused:false,t:10,dur:60,ts:clock.now-200});
    assert.equal(guest.video.playbackRate,0.94);
    assert.equal(guest.video.currentTime,10.4);
  });

  await t('3d. 漂移校正：偏差 < 0.12s 保持 1 倍速（从 1.06 复位）',async()=>{
    const {guest,conn}=await connectedPair();
    clock.now=1700000003000;
    guest.video.currentTime=10.03; guest.video.paused=false; guest.video.playbackRate=1.06;
    /* ts=now 且 paused=false → 目标 10，diff=-0.03 */
    inject(conn,{type:'state',paused:false,t:10,dur:60,ts:clock.now});
    assert.equal(guest.video.playbackRate,1);
    assert.equal(guest.video.currentTime,10.03,'小偏差不应 seek');
  });

  await t('4. 时长夹取：t 超出 duration-0.05 夹到上界，负数夹到 0',async()=>{
    const {guest,conn}=await connectedPair();
    clock.now=1700000004000;
    guest.video.currentTime=10; guest.video.paused=true;
    inject(conn,{type:'state',paused:true,t:250,dur:200,ts:clock.now});
    assert.ok(Math.abs(guest.video.currentTime-199.95)<1e-9,
      '上界应为 duration-0.05=199.95，实际 '+guest.video.currentTime);
    guest.video.currentTime=10;
    inject(conn,{type:'state',paused:true,t:-5,dur:200,ts:clock.now});
    assert.equal(guest.video.currentTime,0,'下界应夹到 0');
  });

  await t('5. 8 人上限：房主 + 7 客人为满，第 9 人（第 8 位客人）被拒',async()=>{
    const host=makePage('');
    host.$('createBtn').click(); await tick();
    const code=host.get().code;
    for(let k=1;k<=7;k++){
      const g=makePage('?room='+code,'客人'+k);
      g.$('joinBtn').click(); await tick();
      assert.equal(host.get().members.length,k+1,'第 '+k+' 位客人应加入');
      assert.equal(g.get().members.length,k+1,'第 '+k+' 位客人应收到完整名册');
    }
    assert.equal(host.get().members.length,8,'满员应为 8 人（含房主）');
    const overflow=makePage('?room='+code,'TooMany');
    overflow.$('joinBtn').click(); await tick();
    assert.equal(host.get().members.length,8,'第 9 人被拒后房主仍是 8 人');
    assert.equal(overflow.get().members.length,0,'被拒者不应拿到房间名册');
  });

  await t('6. 静态源码断言：关键常量与容量判断未被改动',()=>{
    assert.ok(app.includes('const CODE_RE=/^[A-Z2-9]{4}$/'),'CODE_RE 应保持原值');
    assert.ok(app.includes('const DRIFT_SEEK=0.45'));
    assert.ok(app.includes('const DRIFT_NUDGE=0.12'));
    assert.ok(app.includes('members.length>=8'),'容量判断应保留');
    assert.ok(app.includes('window.__watchDebug={get:'),'只读探针应保留');
  });

  const pass=results.filter(r=>r.ok).length, fail=results.length-pass;
  console.log('\nWatch 无头测试: '+pass+' passed, '+fail+' failed');
  if(fail){
    console.error('失败用例：');
    for(const r of results.filter(x=>!x.ok)) console.error('  - '+r.name+' → '+r.err);
  }
  process.exit(fail?1:0);
})().catch(e=>{ console.error('测试框架自身异常：',e); process.exit(1); });
