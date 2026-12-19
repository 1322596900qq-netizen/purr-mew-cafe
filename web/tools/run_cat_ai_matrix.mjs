#!/usr/bin/env node
/**
 * Purr Mew Cafe 猫咪 AI 专项冲突矩阵（7 项必测）+ 20× 加速 30 分钟长跑回归脚本
 *
 * 用法：
 *   node web/tools/run_cat_ai_matrix.mjs --label=cat_ai_before --seed=123
 *   node web/tools/run_cat_ai_matrix.mjs --label=cat_ai_after  --seed=123
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIR = path.resolve(__dirname, '..');
const RESULTS_DIR = path.resolve(__dirname, 'results');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true];
  })
);

const LABEL = String(args.label || 'cat_ai_run');
const SEED = String(args.seed || '123');
const SKIP_LONG = Boolean(args.skipLong);
const LONG_WALL_SEC = Number(args.longWallSec || 90); // 90s real × 20x = 1800s (30 min sim)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png':  'image/png',
  '.mp3':  'audio/mpeg',
  '.wav':  'audio/wav',
  '.glb':  'model/gltf-binary'
};

function findChrome() {
  const cands = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);
  for (const p of cands) if (fs.existsSync(p)) return p;
  throw new Error('未找到 Chrome/Edge');
}

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const full = path.resolve(rootDir, rel);
      if (!full.startsWith(rootDir) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404); res.end('Not Found'); return;
      }
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(full).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ server: srv, port: srv.address().port }));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression, awaitPromise = true, timeoutMs = 45000) {
    const p = this.send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise
    });
    const r = await Promise.race([
      p,
      sleep(timeoutMs).then(() => { throw new Error(`CDP eval 超时(${timeoutMs}ms)`); })
    ]);
    if (r && r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'eval error');
    }
    return r && r.result ? r.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch (e) {} }
}

async function launchSession(url) {
  const chrome = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'purr-cat-ai-'));
  const port = 9400 + Math.floor(Math.random() * 400);
  const proc = spawn(chrome, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required',
    '--enable-webgl', '--ignore-gpu-blocklist',
    '--window-size=420,860',
    'about:blank'
  ], { stdio: 'ignore' });

  let targets = null;
  for (let i = 0; i < 60; i++) {
    try {
      const list = await fetchJson(`http://127.0.0.1:${port}/json/list`);
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { targets = page; break; }
    } catch (e) {}
    await sleep(200);
  }
  if (!targets) { try { proc.kill(); } catch (e) {} throw new Error('Chrome 启动失败'); }

  const cdp = new CDPClient(targets.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  const pageExceptions = [];
  cdp.on('Runtime.exceptionThrown', (p) => {
    pageExceptions.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception');
  });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await cdp.send('Page.navigate', { url });

  async function waitReady(timeoutMs = 90000) {
    const t0 = Date.now();
    let clickedEnter = false, clickedHp = false;
    while (Date.now() - t0 < timeoutMs) {
      const st = await cdp.eval(`(function(){
        const enter = document.getElementById('fw-boot-enter') || document.getElementById('fw-btn-enter');
        const hp = document.getElementById('fw-btn-hp-ok');
        const boot = document.getElementById('fw-boot');
        const bootVis = boot && boot.style.display !== 'none' && !boot.classList.contains('hidden');
        const hpVis = hp && hp.offsetParent !== null;
        const ready = !!(window._isRoomReady && window._isRoomReady() && window.__V90_READY);
        return { hasEnter: !!enter, bootVis, hpVis, ready };
      })()`);
      if (st && st.ready) return;
      if (st && st.hpVis && !clickedHp) {
        await cdp.eval(`document.getElementById('fw-btn-hp-ok')?.click()`);
        clickedHp = true;
      } else if (st && st.hasEnter && st.bootVis && !clickedEnter) {
        await cdp.eval(`(document.getElementById('fw-boot-enter') || document.getElementById('fw-btn-enter'))?.click()`);
        clickedEnter = true;
      }
      await sleep(300);
    }
    throw new Error('等待就绪超时');
  }

  async function waitRoom(roomId, timeoutMs = 45000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const ok = await cdp.eval(`!!(window._isRoomReady && window._isRoomReady() && window.__ACTIVE_ROOM === ${JSON.stringify(roomId)})`);
      if (ok) return;
      await sleep(200);
    }
    throw new Error(`等待房间 ${roomId} 超时`);
  }

  async function stepSim(simSec, dt = 0.05) {
    return cdp.eval(`(function(){
      const steps = Math.ceil(${simSec} / ${dt});
      for (let i = 0; i < steps; i++) {
        window._stressStep(${dt});
        if (window.ToyBallSystem) window.ToyBallSystem.update(${dt});
      }
      return window.__CatAIDebug ? window.__CatAIDebug.getSummary() : null;
    })()`, true, 60000);
  }

  async function cleanup() {
    cdp.close();
    try { proc.kill(); } catch (e) {}
    await sleep(250);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }

  return { cdp, waitReady, waitRoom, stepSim, pageExceptions, cleanup };
}

async function runConflictTests(port) {
  const url = `http://127.0.0.1:${port}/index.html?quality=low&mute=all&seed=${SEED}`;
  const sess = await launchSession(url);
  const { cdp, waitReady, waitRoom, stepSim, pageExceptions } = sess;
  const cases = {};

  try {
    await waitReady();
    // 切换到开阔的 bruno 作为冲突基准房
    await cdp.eval(`window._switchRoom('bruno')`, true, 45000);
    await waitRoom('bruno');
    await cdp.eval(`window._stressMuteRender = true;`);

    // ---------------------------------------------------------
    // 冲突 1：多猫争同一目标（4 猫高饥饿抢 1 碗 + 4 猫高如厕抢 1 砂盆）
    // ---------------------------------------------------------
    console.log('\n[C1] 多猫争同一设施（群众上访/死锁检测）...');
    await cdp.eval(`(function(){
      window.__CatAIDebug.reset();
      window._qaPauseAutoLife = false;
      const d = window._behaviorDebug.decor();
      const bowl = d.findFoodBowl && d.findFoodBowl(false);
      if (bowl && bowl.foodCtrl) bowl.foodCtrl.pourFood();
      const box = d.findLitterBox && d.findLitterBox();
      if (d.scoopAllLitter) d.scoopAllLitter();
      for (let i = 0; i < 4; i++) {
        window._behaviorDebug.setCatNeeds(i, { craving: 88, toilet: 15, sleepy: 20, play: 20, mood: 80 });
      }
    })()`);
    // 跑 60s 吃饭争抢（期间保证碗里有粮）
    for (let r = 0; r < 4; r++) {
      await cdp.eval(`(function(){ const d = window._behaviorDebug.decor(); const b = d.findFoodBowl && d.findFoodBowl(false); if (b && b.foodCtrl && b.foodCtrl.foodLevel < 0.4) b.foodCtrl.pourFood(); })()`);
      await stepSim(15);
    }
    const c1Eat = await cdp.eval(`(function(){
      const cats = window._behaviorDebug.cats();
      return {
        fedCats: cats.filter((c) => (c.state.craving || 0) < 55).length,
        cravings: cats.map((c) => Math.round(c.state.craving || 0)),
        summary: window.__CatAIDebug.getSummary()
      };
    })()`);
    // 接着测试 4 猫抢 1 个猫砂盆
    await cdp.eval(`(function(){
      for (let i = 0; i < 4; i++) {
        window._behaviorDebug.setCatNeeds(i, { craving: 10, toilet: 92, sleepy: 20, play: 20 });
      }
    })()`);
    for (let r = 0; r < 4; r++) {
      await cdp.eval(`(function(){ const d = window._behaviorDebug.decor(); const b = d.findLitterBox && d.findLitterBox(); if (b && b.litterCtrl && b.litterCtrl.getRemainingCount() >= 2 && d.scoopAllLitter) d.scoopAllLitter(); })()`);
      await stepSim(18);
    }
    const c1Litter = await cdp.eval(`(function(){
      const cats = window._behaviorDebug.cats();
      return {
        relievedCats: cats.filter((c) => (c.state.toilet || 0) < 50).length,
        toilets: cats.map((c) => Math.round(c.state.toilet || 0)),
        summary: window.__CatAIDebug.getSummary()
      };
    })()`);
    const c1Asserts = c1Litter.summary.assertionCounts;
    cases.C1_multi_cat_same_target = {
      pass: c1Eat.fedCats >= 3 && c1Litter.relievedCats >= 3 && c1Asserts.jitter_flicker === 0 && c1Asserts.permanent_pending === 0,
      fedCats: c1Eat.fedCats,
      relievedCats: c1Litter.relievedCats,
      eatCompleted: c1Litter.summary.tasksCompleted.eat,
      litterCompleted: c1Litter.summary.tasksCompleted.litter,
      assertions: c1Asserts
    };
    console.log('  C1:', JSON.stringify(cases.C1_multi_cat_same_target));

    // ---------------------------------------------------------
    // 冲突 2：猫 vs 玩具球（进食/如厕不被球劫持 + 球在不可走角落追球不死卡）
    // ---------------------------------------------------------
    console.log('[C2] 猫 vs 玩具球冲突（任务防劫持 + 不可达球角超时）...');
    await cdp.eval(`(function(){
      window.__CatAIDebug.reset();
      const d = window._behaviorDebug.decor();
      if (d.scoopAllLitter) d.scoopAllLitter();
      const bowl = d.findFoodBowl && d.findFoodBowl(false);
      if (bowl && bowl.foodCtrl) bowl.foodCtrl.pourFood();
      // 仅让 0 号猫（七七）饿，立刻触发吃粮任务；把球移到它旁边并给冲量
      window._behaviorDebug.setCatNeeds(0, { craving: 95, toilet: 10, sleepy: 10, play: 10 });
      for (let i = 1; i < 4; i++) window._behaviorDebug.setCatNeeds(i, { craving: 10, toilet: 10, sleepy: 10, play: 10 });
      // 等待七七确实进入 eat 任务
      for (let w = 0; w < 120; w++) {
        window._stressStep(0.05);
        if (window.ToyBallSystem) window.ToyBallSystem.update(0.05);
        const tk = window._catAITest.getTaskDetail('qiqi');
        if (tk && tk.kind === 'eat') break;
      }
    })()`);
    const c2Hijack = await cdp.eval(`(function(){
      const cats = window._behaviorDebug.cats();
      const c0 = cats[0];
      const beforeTask = window._catAITest.getTaskDetail('qiqi');
      const ball = window.ToyBallSystem && window.ToyBallSystem.getBall();
      if (ball) {
        ball.group.position.set(c0.root.position.x + 0.6, ball.group.position.y, c0.root.position.z + 0.3);
        window.ToyBallSystem.giveImpulse(2.0, 0.5, 1.0);
      }
      let hijacked = false;
      for (let s = 0; s < 40; s++) {
        window._stressStep(0.05);
        if (window.ToyBallSystem) window.ToyBallSystem.update(0.05);
        const bb = window._catAITest.getBallBusy();
        const curT = window._catAITest.getTaskDetail('qiqi');
        if (beforeTask && bb.includes('qiqi')) { hijacked = true; break; }
        if (beforeTask && curT && bb.includes('qiqi')) { hijacked = true; break; }
      }
      return { beforeTask, hijacked, ballBusy: window._catAITest.getBallBusy() };
    })()`);
    // 2b: 把球塞到墙角障碍物边缘，踢一下让麻薯追 20s，检查不卡死/不越距抖动
    await cdp.eval(`(function(){
      window.__CatAIDebug.reset();
      const ball = window.ToyBallSystem && window.ToyBallSystem.getBall();
      const bnd = window._getRoomBounds();
      if (ball && bnd) {
        ball.group.position.set(bnd.minX + 0.25, ball.r, bnd.minZ + 0.25);
        ball.vel.set(0, 0, 0);
        window.ToyBallSystem.giveImpulse(-1.2, 0.2, -1.2);
      }
    })()`);
    const c2CornerSum = await stepSim(22);
    cases.C2_cat_vs_toy_ball = {
      pass: !c2Hijack.hijacked && c2CornerSum.assertionCounts.jitter_flicker === 0 && c2CornerSum.assertionCounts.permanent_pending === 0,
      beforeTask: c2Hijack.beforeTask,
      hijackedEatingCat: c2Hijack.hijacked,
      cornerAssertions: c2CornerSum.assertionCounts
    };
    console.log('  C2:', JSON.stringify(cases.C2_cat_vs_toy_ball));

    // ---------------------------------------------------------
    // 冲突 3：猫 vs 家具碰撞体（窄缝/动态新增障碍物防穿模与防抖动）
    // ---------------------------------------------------------
    console.log('[C3] 猫 vs 家具碰撞体（新增家具阻挡 + 窄道通行）...');
    await cdp.eval(`(function(){
      window.__CatAIDebug.reset();
      window._addDecorItem('sofa_cream', 0.0, 0.0);
      window._addDecorItem('coffee_walnut', 1.4, 0.4);
      window._addDecorItem('bookshelf_oak', -1.4, -0.4);
      for (let i = 0; i < 4; i++) {
        window._behaviorDebug.setCatNeeds(i, { craving: 80, toilet: 30, sleepy: 20, play: 80 });
      }
    })()`);
    const c3Sum = await stepSim(35);
    cases.C3_cat_vs_furniture_colliders = {
      pass: c3Sum.assertionCounts.jitter_flicker === 0 && c3Sum.assertionCounts.invalid_target === 0 && c3Sum.assertionCounts.permanent_pending === 0,
      assertions: c3Sum.assertionCounts,
      tasksCompleted: c3Sum.tasksCompleted
    };
    console.log('  C3:', JSON.stringify(cases.C3_cat_vs_furniture_colliders));

    // ---------------------------------------------------------
    // 冲突 4：猫 vs 地毯/高低台阶（双层小屋 + 樱花庭院跨台阶连续行走）
    // ---------------------------------------------------------
    console.log('[C4] 猫 vs 地毯/高低台阶（跨高度面无闪烁/悬空）...');
    await cdp.eval(`window._switchRoom('sakura')`, true, 45000);
    await waitRoom('sakura');
    await cdp.eval(`window.__CatAIDebug.reset();`);
    const c4Sum = await stepSim(28);
    cases.C4_cat_vs_rugs_and_steps = {
      pass: c4Sum.assertionCounts.invalid_target === 0 && c4Sum.assertionCounts.jitter_flicker === 0,
      assertions: c4Sum.assertionCounts
    };
    console.log('  C4:', JSON.stringify(cases.C4_cat_vs_rugs_and_steps));

    // ---------------------------------------------------------
    // 冲突 5：玩家拖猫到二层阁楼 / 高台并触发急需上厕所（验证自动跳下处理需求不僵死）
    // ---------------------------------------------------------
    console.log('[C5] 玩家拖猫到二层阁楼/高台 + 急需如厕安全落地...');
    await cdp.eval(`window._switchRoom('xmas_duplex')`, true, 45000);
    await waitRoom('xmas_duplex');
    const c5Prep = await cdp.eval(`(function(){
      window.__CatAIDebug.reset();
      const spot = window._findPerchSpot();
      if (!spot) return { ok: false };
      window._placeCatOnPerch('qiqi', spot.x, spot.y, spot.z);
      window._behaviorDebug.setCatNeeds(0, { craving: 30, toilet: 95, sleepy: 10, play: 10 });
      for (let i = 1; i < 4; i++) window._behaviorDebug.setCatNeeds(i, { craving: 10, toilet: 10, sleepy: 10, play: 10 });
      return { ok: true, spot };
    })()`);
    const c5Sum = await stepSim(28);
    const c5After = await cdp.eval(`(function(){
      const st = window._getCatV96State('qiqi');
      const c0 = window._behaviorDebug.cats()[0];
      return { state: st, toilet: Math.round(c0.state.toilet || 0) };
    })()`);
    cases.C5_drag_to_loft_and_urgent_need = {
      pass: c5Prep.ok && !c5After.state.perched && c5After.toilet < 55 && c5Sum.assertionCounts.invalid_target === 0 && c5Sum.assertionCounts.need_ignored === 0,
      spot: c5Prep.spot,
      afterState: c5After.state,
      toiletAfter: c5After.toilet,
      assertions: c5Sum.assertionCounts,
      assertionSample: c5Sum.assertions
    };
    console.log('  C5:', JSON.stringify(cases.C5_drag_to_loft_and_urgent_need));

    // ---------------------------------------------------------
    // 冲突 6：提猫过程中切房（检查 holdState / controls / task / ballBusy 彻底重置）
    // ---------------------------------------------------------
    console.log('[C6] 提猫过程中切房（状态彻底复位验证）...');
    await cdp.eval(`(function(){
      window._catAITest.startHold('qiqi');
    })()`);
    await cdp.eval(`window._switchRoom('bruno')`, true, 45000);
    await waitRoom('bruno');
    await cdp.eval(`window.__CatAIDebug.reset();`);
    const c6State = await cdp.eval(`(function(){
      const hs = window._catAITest.getHoldState();
      const tasks = window._catAITest.getAllTasks();
      const bb = window._catAITest.getBallBusy();
      const weaj = window._catAITest.getWantEatAfterJump();
      const snap = window._getCatAISnapshot();
      const qiqi = snap.cats.find((x) => x.key === 'qiqi');
      return { holdState: hs, tasksCount: tasks.length, ballBusyCount: bb.length, wantEatCount: weaj.length, qiqiMode: qiqi && qiqi.mode, qiqiHeld: qiqi && qiqi.held };
    })()`);
    await stepSim(5);
    const c6After = await cdp.eval(`window.__CatAIDebug.getSummary()`);
    cases.C6_room_switch_while_held = {
      pass: !c6State.holdState.lifted && !c6State.holdState.active && c6State.holdState.controlsEnabled &&
            c6State.tasksCount === 0 && c6State.ballBusyCount === 0 && c6State.wantEatCount === 0 &&
            c6State.qiqiMode !== 'held' && c6After.assertionCounts.invalid_target === 0,
      stateAfterSwitch: c6State,
      assertions: c6After.assertionCounts
    };
    console.log('  C6:', JSON.stringify(cases.C6_room_switch_while_held));

    // ---------------------------------------------------------
    // 冲突 7：告别暂停/恢复打断 + 悬空跳跃任务超时自愈
    // ---------------------------------------------------------
    console.log('[C7] 告别暂停/恢复打断 + jumping_to_bed 永久挂起自愈...');
    await cdp.eval(`(function(){
      window.__CatAIDebug.reset();
      for (let i = 0; i < 4; i++) window._behaviorDebug.setCatNeeds(i, { craving: 5, toilet: 5, sleepy: 10, play: 10 });
      const ball = window.ToyBallSystem && window.ToyBallSystem.getBall();
      if (ball) { ball.group.position.set(12, ball.r, 12); ball.vel.set(0, 0, 0); }
      window._catAITest.forceJumpToBedStuck('naiyou');
      window._catAITest.setPaused(true);
    })()`);
    await stepSim(2.0);
    await cdp.eval(`window._catAITest.setPaused(false);`);
    const c7Sum = await stepSim(12.0);
    const c7NaiyouTask = await cdp.eval(`window._catAITest.getTaskDetail('naiyou')`);
    cases.C7_farewell_pause_and_pending_timeout = {
      pass: (!c7NaiyouTask || c7NaiyouTask.phase !== 'jumping_to_bed') && c7Sum.assertionCounts.permanent_pending === 0,
      naiyouTaskAfter12s: c7NaiyouTask,
      assertions: c7Sum.assertionCounts
    };
    console.log('  C7:', JSON.stringify(cases.C7_farewell_pause_and_pending_timeout));

    return { cases, pageExceptions };
  } finally {
    await sess.cleanup();
  }
}

async function runLongRegression(port) {
  console.log(`\n[LONG] 20× 加速 30 分钟回归（目标模拟 1800s，seed=${SEED}）...`);
  const url = `http://127.0.0.1:${port}/index.html?quality=low&mute=all&speed=20&seed=${SEED}`;
  const sess = await launchSession(url);
  const { cdp, waitReady, waitRoom, pageExceptions } = sess;
  try {
    await waitReady();
    await cdp.eval(`window._switchRoom('bruno')`, true, 45000);
    await waitRoom('bruno');
    await cdp.eval(`window.__CatAIDebug.reset(); window._stressMuteRender = true;`);

    // 1800s 模拟时间 = 30 分钟，分 18 段每段 100s，期间模拟真实玩家定期倒粮/铲屎/踢球
    let lastSummary = null;
    for (let seg = 0; seg < 18; seg++) {
      await cdp.eval(`(function(){
        const d = window._behaviorDebug.decor();
        const bowl = d.findFoodBowl && d.findFoodBowl(false);
        if (bowl && bowl.foodCtrl && bowl.foodCtrl.foodLevel < 0.25) bowl.foodCtrl.pourFood();
        const box = d.findLitterBox && d.findLitterBox();
        if (box && box.litterCtrl && box.litterCtrl.getRemainingCount() >= 2 && d.scoopAllLitter) {
          d.scoopAllLitter();
        }
        if (${seg} % 3 === 1 && window.ToyBallSystem && window.ToyBallSystem.giveImpulse) {
          window.ToyBallSystem.giveImpulse(Math.cos(${seg}) * 3.5, 0.9, Math.sin(${seg}) * 3.5);
        }
      })()`);
      lastSummary = await sess.stepSim(100, 0.05);
      if ((seg + 1) % 6 === 0) {
        console.log(`  sim ${(seg + 1) * 100}s / 1800s | asserts=${JSON.stringify(lastSummary.assertionCounts)} | completed=${JSON.stringify(lastSummary.tasksCompleted)}`);
      }
    }
    const sampleJsonl = await cdp.eval(`window.__CatAIDebug.getJSONL(30)`);
    return {
      simSeconds: 1800,
      seed: Number(SEED),
      pass: lastSummary.assertionCounts.total === 0 && pageExceptions.length === 0,
      summary: lastSummary,
      pageExceptionCount: pageExceptions.length,
      sampleJsonl: String(sampleJsonl || '').split('\n').filter(Boolean)
    };
  } finally {
    await sess.cleanup();
  }
}

async function main() {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const { server, port } = await startStaticServer(WEB_DIR);
  try {
    const conflicts = await runConflictTests(port);
    const longRun = SKIP_LONG ? null : await runLongRegression(port);
    const passCount = Object.values(conflicts.cases).filter((c) => c.pass).length;
    const totalCount = Object.keys(conflicts.cases).length;
    const out = {
      label: LABEL,
      timestamp: new Date().toISOString(),
      seed: Number(SEED),
      conflictSummary: { passed: passCount, total: totalCount },
      conflicts: conflicts.cases,
      conflictPageExceptions: conflicts.pageExceptions,
      longRun30Min: longRun
    };
    const outFile = path.join(RESULTS_DIR, `${LABEL}.json`);
    fs.writeFileSync(outFile, JSON.stringify(out, null, 2), 'utf8');
    console.log(`\n========================================`);
    console.log(`[${LABEL}] 冲突用例通过: ${passCount}/${totalCount} | 30min 长跑: ${longRun ? (longRun.pass ? 'PASS' : 'FAIL (' + JSON.stringify(longRun.summary.assertionCounts) + ')') : 'SKIPPED'}`);
    console.log(`Saved -> ${outFile}`);
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
