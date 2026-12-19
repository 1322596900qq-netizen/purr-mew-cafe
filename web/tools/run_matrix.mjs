#!/usr/bin/env node
/**
 * Purr Mew Cafe 自动化性能与卡死复现矩阵（零外部依赖，Node 22 + Chrome CDP）
 *
 * 用法：
 *   node web/tools/run_matrix.mjs --label=baseline --mobile
 *   node web/tools/run_matrix.mjs --label=after_high --mobile --quality=high
 *   node web/tools/run_matrix.mjs --label=after_low --mobile --quality=low
 *   node web/tools/run_matrix.mjs --label=standalone --file=index_standalone.html --mobile
 *   node web/tools/run_matrix.mjs --scenarios=A,B,C,D,E,F,AUDIO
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
const RESULTS_DIR = path.join(__dirname, 'results');
fs.mkdirSync(RESULTS_DIR, { recursive: true });

// ------------------------------------------------------------------
// CLI args
// ------------------------------------------------------------------
const args = Object.create(null);
for (const a of process.argv.slice(2)) {
  if (a.startsWith('--')) {
    const eq = a.indexOf('=');
    if (eq > 0) args[a.slice(2, eq)] = a.slice(eq + 1);
    else args[a.slice(2)] = true;
  }
}

const LABEL = String(args.label || 'run');
const IS_MOBILE = args.desktop ? false : true;
const TARGET_FILE = String(args.file || 'index.html');
const QUALITY = args.quality ? String(args.quality) : '';
const MUTE = args.mute ? String(args.mute) : '';
const SEED = args.seed ? String(args.seed) : '2026';
const SCENARIOS = String(args.scenarios || 'A,B,C,D,E,F,AUDIO')
  .split(',')
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);
const USE_SWIFTSHADER = Boolean(args.swiftshader);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.glb': 'model/gltf-binary',
  '.ico': 'image/x-icon'
};

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('未找到 Chrome / Edge 可执行文件');
}

function startStaticServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let rel = urlPath.replace(/^\/+/, '');
      if (!rel) rel = 'index.html';
      const abs = path.resolve(WEB_DIR, rel);
      if (!abs.startsWith(WEB_DIR) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(abs).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      fs.createReadStream(abs).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, port: addr.port });
    });
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ------------------------------------------------------------------
// Minimal Chrome DevTools Protocol client (Node 22 native WebSocket)
// ------------------------------------------------------------------
class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.events = new Map();
  }
  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (e) => reject(e));
      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id) {
          const p = this.pending.get(msg.id);
          if (p) {
            this.pending.delete(msg.id);
            if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
            else p.resolve(msg.result);
          }
        } else if (msg.method) {
          const list = this.events.get(msg.method);
          if (list) list.forEach((fn) => fn(msg.params));
        }
      });
    });
  }
  on(method, fn) {
    if (!this.events.has(method)) this.events.set(method, []);
    this.events.get(method).push(fn);
  }
  send(method, params = {}, timeoutMs = 45000) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout on ${method} (${timeoutMs}ms)`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); }
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr, awaitPromise = true, timeoutMs = 45000) {
    const res = await this.send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise
    }, timeoutMs);
    if (res.exceptionDetails) {
      const txt = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval exception';
      throw new Error(txt);
    }
    return res.result ? res.result.value : undefined;
  }
  close() {
    try { this.ws && this.ws.close(); } catch (e) {}
  }
}

async function launchBrowserSession(url, extraInitScript = '') {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-chrome-'));
  const debugPort = 19200 + Math.floor(Math.random() * 10000);
  const w = IS_MOBILE ? 390 : 1280;
  const h = IS_MOBILE ? 844 : 720;

  const chromeArgs = [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    `--window-size=${w},${h}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required',
    '--enable-precise-memory-info',
    '--js-flags=--expose-gc'
  ];
  if (USE_SWIFTSHADER) {
    chromeArgs.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  } else {
    chromeArgs.push('--ignore-gpu-blocklist');
  }
  chromeArgs.push('about:blank');

  const proc = spawn(chromePath, chromeArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderrTail = '';
  proc.stderr.on('data', (d) => { stderrTail = (stderrTail + d.toString()).slice(-2000); });

  let targets = null;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { targets = page; break; }
    } catch (e) {}
    await sleep(150);
  }
  if (!targets) {
    try { proc.kill(); } catch (e) {}
    throw new Error('无法连接 Chrome DevTools: ' + stderrTail);
  }

  const cdp = new CDPClient(targets.webSocketDebuggerUrl);
  await cdp.connect();

  const consoleErrors = [];
  const pageExceptions = [];
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') {
      const text = (p.args || []).map((a) => a.value || a.description || '').join(' ');
      consoleErrors.push({ t: Date.now(), text });
    }
  });
  cdp.on('Runtime.exceptionThrown', (p) => {
    const desc = p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception';
    pageExceptions.push({ t: Date.now(), desc });
  });

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: w,
    height: h,
    deviceScaleFactor: IS_MOBILE ? 2 : 1,
    mobile: IS_MOBILE
  });

  // Always inject perf_monitor.js BEFORE any page scripts so baseline & post-fix share identical instrumentation
  const monitorSrc = fs.readFileSync(path.join(__dirname, 'perf_monitor.js'), 'utf8');
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: monitorSrc + '\n' + (extraInitScript || '')
  });

  await cdp.send('Page.navigate', { url });

  async function waitGameReady(timeoutMs = 90000) {
    const t0 = Date.now();
    let clickedEnter = false;
    let clickedHp = false;
    while (Date.now() - t0 < timeoutMs) {
      const st = await cdp.eval(`(function(){
        const enter = document.getElementById('fw-boot-enter') || document.getElementById('fw-btn-enter');
        const hp = document.getElementById('fw-btn-hp-ok');
        const boot = document.getElementById('fw-boot');
        const bootVis = boot && boot.style.display !== 'none' && !boot.classList.contains('hidden');
        const hpVis = hp && hp.offsetParent !== null;
        const ready = !!(window._isRoomReady && window._isRoomReady() && window.__V90_READY);
        const room = window.__ACTIVE_ROOM || '';
        return { hasEnter: !!enter, bootVis, hpVis, ready, room };
      })()`);
      if (st && st.ready) return st;
      if (st && st.hpVis && !clickedHp) {
        await cdp.eval(`(function(){ const b = document.getElementById('fw-btn-hp-ok'); if (b) b.click(); })()`);
        clickedHp = true;
      } else if (st && st.hasEnter && st.bootVis && !clickedEnter) {
        await cdp.eval(`(function(){ const b = document.getElementById('fw-boot-enter') || document.getElementById('fw-btn-enter'); if (b) b.click(); })()`);
        clickedEnter = true;
      }
      await sleep(300);
    }
    throw new Error('等待游戏就绪超时');
  }

  async function waitRoomReady(roomId, timeoutMs = 45000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const ok = await cdp.eval(`!!(window._isRoomReady && window._isRoomReady() && window.__ACTIVE_ROOM === ${JSON.stringify(roomId)})`);
      if (ok) return true;
      await sleep(200);
    }
    throw new Error(`等待房间 ${roomId} 超时`);
  }

  async function cleanup() {
    cdp.close();
    try { proc.kill(); } catch (e) {}
    await sleep(250);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }

  return { cdp, waitGameReady, waitRoomReady, consoleErrors, pageExceptions, cleanup };
}

function buildUrl(port, extraParams = {}) {
  const q = new URLSearchParams();
  if (QUALITY) q.set('quality', QUALITY);
  if (MUTE) q.set('mute', MUTE);
  if (SEED) q.set('seed', SEED);
  for (const [k, v] of Object.entries(extraParams)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  }
  const qs = q.toString();
  return `http://127.0.0.1:${port}/${TARGET_FILE}${qs ? '?' + qs : ''}`;
}

async function runScenario(port, code) {
  console.log(`\n========== Scenario ${code} (${LABEL}) ==========`);
  const tStart = Date.now();
  let extraParams = {};
  if (code === 'A') extraParams = { speed: 20 };
  else if (code === 'B') extraParams = { speed: 10 };
  else if (code === 'C') extraParams = { speed: 5 };
  else if (code === 'AUDIO') extraParams = { speed: 1 };

  const url = buildUrl(port, extraParams);
  const sess = await launchBrowserSession(url);
  const { cdp, waitGameReady, waitRoomReady, consoleErrors, pageExceptions } = sess;
  let scenarioMeta = {};

  try {
    await waitGameReady();
    // 清理启动期统计，专注本场景窗口
    await sleep(600);
    await cdp.eval(`window.__PerfMonitor && window.__PerfMonitor.resetWindow();`);

    if (code === 'A') {
      // 场景 A：静止空跑 10 分钟（20x 倍速 → 现实 30s = 游戏内 600s = 10 分钟）
      // 对未改造基线也同步兼容 window._qaFastSteps
      await cdp.eval(`
        window.__PerfMonitor.mark('scenario_A_start');
        window.__timeScale = 20;
        if (window._qaFastSteps === undefined) window._qaFastSteps = 10;
      `);
      for (let i = 0; i < 6; i++) {
        await sleep(5000);
        await cdp.eval(`window.__PerfMonitor.sampleMetrics();`);
      }
      scenarioMeta = { simulatedMinutes: 10, realSec: 30, speed: 20 };
    } else if (code === 'B') {
      // 场景 B：四猫 + 玩具球 + 追球高频交互 5 分钟（10x 倍速 → 现实 30s = 游戏内 300s）
      await cdp.eval(`
        window.__PerfMonitor.mark('scenario_B_start');
        window.__timeScale = 10;
        if (window._qaFastSteps === undefined) window._qaFastSteps = 10;
      `);
      let kicks = 0;
      let meows = 0;
      for (let i = 0; i < 10; i++) {
        await cdp.eval(`(function(){
          if (window.ToyBallSystem && window.ToyBallSystem.giveImpulse) {
            const a = ${i} * 1.1;
            window.ToyBallSystem.giveImpulse(Math.cos(a) * 4.5, 1.2, Math.sin(a) * 4.5);
          }
          if (window.CatAudio && window.CatAudio.playMeow) {
            ['qiqi','naiyou','coco','mashu'].forEach((k) => { try { window.CatAudio.playMeow(k); } catch(e){} });
          }
        })()`);
        kicks++;
        meows += 4;
        await sleep(3000);
        await cdp.eval(`window.__PerfMonitor.sampleMetrics();`);
      }
      scenarioMeta = { simulatedMinutes: 5, realSec: 30, ballKicks: kicks, triggeredMeows: meows };
    } else if (code === 'C') {
      // 场景 C：连续切 11 个房间（每房间运行 ~3s 现实时间 × 5x = 15s~30s 游戏内时间）
      const rooms = [
        'xmas_duplex', 'christmas', 'bruno', 'at', 'sakura',
        'sooah', 'ivan', 'apt_living', 'gpt6', 'apt_kitchen', 'anuj'
      ];
      const perRoom = [];
      for (const rid of rooms) {
        await cdp.eval(`window.__PerfMonitor.mark('switch_${rid}');`);
        const t0 = Date.now();
        await cdp.eval(`window._switchRoom(${JSON.stringify(rid)})`, true, 45000);
        await waitRoomReady(rid, 45000);
        const switchMs = Date.now() - t0;
        await sleep(2200);
        const snap = await cdp.eval(`window.__PerfMonitor.sampleMetrics()`);
        perRoom.push({ room: rid, switchMs, gpu: snap.gpu, mem: snap.mem });
      }
      scenarioMeta = { roomCount: rooms.length, perRoom };
    } else if (code === 'D') {
      // 场景 D：相册墙连续翻 20 页 + 打开 30 张大图 + 拍照存 10 张
      await cdp.eval(`window._switchRoom('bruno')`, true, 45000);
      await waitRoomReady('bruno', 45000);
      await sleep(800);
      await cdp.eval(`window.__PerfMonitor.resetWindow(); window.__PerfMonitor.mark('scenario_D_start');`);
      const dRes = await cdp.eval(`(async function(){
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        let pagesFlipped = 0, lightboxOpened = 0, snapsSaved = 0;

        // 1) 进入 3D 相册墙并连续翻 20 页（覆盖 3D 拍立得纹理重绘 + LRU 淘汰）
        let pwEntered = false;
        if (window._photoWallDebug && window._photoWallDebug.enter) {
          try { pwEntered = !!window._photoWallDebug.enter(); } catch (e) {}
          await sleep(400);
        }
        const pwNext = document.getElementById('btn-pw-page-next');
        for (let p = 0; p < 20; p++) {
          if (pwNext && !pwNext.disabled) {
            pwNext.click();
          }
          if (window._testPhotoWallFlipPage) {
            window._testPhotoWallFlipPage(p);
          }
          pagesFlipped++;
          await sleep(160);
        }
        window.__PerfMonitor.sampleMetrics();
        if (pwEntered && window._photoWallDebug && window._photoWallDebug.exit) {
          try { window._photoWallDebug.exit(); } catch (e) {}
          await sleep(200);
        }

        // 2) 打开 30 张大图（通过首页相册 / 灯箱 / PhotoWall 聚焦）
        if (window._testOpenLightboxSeq) {
          lightboxOpened = await window._testOpenLightboxSeq(30);
        } else if (window.__openSnapAlbumModal) {
          await window.__openSnapAlbumModal();
          await sleep(400);
          const cells = document.querySelectorAll('#snap-album-grid .snap-album-cell');
          const n = Math.min(30, cells.length);
          for (let i = 0; i < n; i++) {
            cells[i].click();
            lightboxOpened++;
            await sleep(80);
            const cl = document.getElementById('btn-snap-detail-close');
            if (cl) cl.click();
            await sleep(30);
          }
          const ac = document.getElementById('btn-snap-album-close');
          if (ac) ac.click();
        }
        window.__PerfMonitor.sampleMetrics();

        // 3) 拍照并保存 10 张
        for (let s = 0; s < 10; s++) {
          if (window._triggerAction) window._triggerAction('photo');
          await sleep(180);
          const saveBtn = document.getElementById('btn-snap-save');
          if (saveBtn) {
            saveBtn.click();
            snapsSaved++;
          }
          await sleep(220);
        }
        window.__PerfMonitor.sampleMetrics();
        return { pagesFlipped, lightboxOpened, snapsSaved };
      })()`, true, 90000);
      scenarioMeta = dRes || {};
    } else if (code === 'E') {
      // 场景 E：装修抽屉反复添加/删除 9 件新家具与植物（各 20 次 = 180 增 + 180 删）
      await cdp.eval(`window._switchRoom('bruno')`, true, 45000);
      await waitRoomReady('bruno', 45000);
      await sleep(600);
      await cdp.eval(`window.__PerfMonitor.resetWindow(); window.__PerfMonitor.mark('scenario_E_start');`);
      const eRes = await cdp.eval(`(async function(){
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const items9 = [
          'sofa_cream', 'coffee_walnut', 'bookshelf_oak',
          'plant_monstera', 'plant_pothos', 'plant_succulent',
          'plant_osmanthus', 'plant_narcissus', 'plant_stand'
        ];
        const decorBtn = document.getElementById('btn-decor');
        if (decorBtn) decorBtn.click();
        await sleep(300);
        let added = 0, deleted = 0;
        const delBtn = document.getElementById('float-del');
        const beforeSnap = window.__PerfMonitor.sampleMetrics();
        for (let round = 0; round < 20; round++) {
          for (let i = 0; i < items9.length; i++) {
            const id = items9[i];
            const card = document.querySelector('#decor-cards [data-id="' + id + '"]');
            if (card) {
              card.click();
              added++;
            } else if (window._addDecorItem) {
              window._addDecorItem(id, (i % 3) - 1, Math.floor(i / 3) - 1);
              added++;
            }
            await sleep(15);
            if (delBtn && !delBtn.closest('.hidden')) {
              delBtn.click();
              deleted++;
            }
            await sleep(10);
          }
          if (round % 5 === 4) {
            window.__PerfMonitor.sampleMetrics();
            await sleep(40);
          }
        }
        if (decorBtn) decorBtn.click();
        await sleep(250);
        const afterSnap = window.__PerfMonitor.sampleMetrics();
        return { added, deleted, beforeGpu: beforeSnap.gpu, afterGpu: afterSnap.gpu };
      })()`, true, 90000);
      scenarioMeta = eRes || {};
    } else if (code === 'F') {
      // 场景 F：分手流程全流程 + 音乐切换
      await cdp.eval(`window.__PerfMonitor.mark('scenario_F_start');`);
      const fRes = await cdp.eval(`(async function(){
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const steps = [];
        if (window.MusicManager) {
          try { window.MusicManager.startCafe(); steps.push('music_cafe'); } catch(e){}
          await sleep(500);
          try { window.MusicManager.next(); steps.push('music_next'); } catch(e){}
          await sleep(500);
          try { window.MusicManager.enterAlbum(); steps.push('music_album'); } catch(e){}
          await sleep(500);
          try { window.MusicManager.leaveAlbum(); steps.push('music_leave_album'); } catch(e){}
          await sleep(400);
          try { window.MusicManager.setRoom('christmas'); steps.push('music_xmas'); } catch(e){}
          await sleep(500);
          try { window.MusicManager.setRoom('bruno'); steps.push('music_back_cafe'); } catch(e){}
        }
        // 启动分手流程并走完关键状态（不阻塞永久动画）
        if (window.FarewellFlow && window.FarewellFlow.start) {
          window.FarewellFlow.start();
          steps.push('farewell_started');
          await sleep(800);
          // 触发音乐进入告别歌单 + 测试取消退出与重新启动
          const cancelBtn = document.querySelector('#fw-root .fw-btn, #fw-root button');
          if (cancelBtn) { cancelBtn.click(); steps.push('farewell_step_clicked'); }
          await sleep(700);
          // 再切一次音乐状态并重置记忆不污染持久化
          if (window.FarewellFlow.debugReset) {
            await window.FarewellFlow.debugReset(true);
            steps.push('farewell_reset');
          }
        }
        window.__PerfMonitor.sampleMetrics();
        return { steps };
      })()`, true, 60000);
      scenarioMeta = fRes || {};
    } else if (code === 'AUDIO') {
      // 音频专项：连续高频触发猫叫（coco + 其余三猫轮询），实测是否阻塞/抛异常
      await cdp.eval(`window.__PerfMonitor.mark('scenario_AUDIO_start');`);
      const aRes = await cdp.eval(`(async function(){
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const keys = ['qiqi', 'naiyou', 'coco', 'mashu'];
        let okCount = 0, dropCount = 0, errCount = 0;
        const t0 = performance.now();
        for (let round = 0; round < 10; round++) {
          for (const k of keys) {
            try {
              const r = window.CatAudio && window.CatAudio.playMeow ? window.CatAudio.playMeow(k) : false;
              if (r) okCount++; else dropCount++;
            } catch (e) {
              errCount++;
            }
          }
          await sleep(250);
        }
        // 也测试 cat.playMeow()（之前暴露 ReferenceError: meowKey is not defined 的路径）
        let catPlayMeowErr = null;
        try {
          if (window._behaviorDebug && window._behaviorDebug.triggerMeowTest) {
            window._behaviorDebug.triggerMeowTest();
          } else if (window._triggerJumpUp) {
            window._triggerJumpUp('mashu');
          }
        } catch (e) {
          catPlayMeowErr = String(e && e.message || e);
        }
        await sleep(2500);
        return { okCount, dropCount, errCount, catPlayMeowErr, elapsedMs: +(performance.now() - t0).toFixed(1) };
      })()`, true, 45000);
      scenarioMeta = aRes || {};
    }

    const report = await cdp.eval(`window.__PerfMonitor.getReport()`);
    const result = {
      scenario: code,
      label: LABEL,
      mobile: IS_MOBILE,
      file: TARGET_FILE,
      wallSec: +((Date.now() - tStart) / 1000).toFixed(2),
      meta: scenarioMeta,
      report,
      consoleErrorCount: consoleErrors.length,
      consoleErrors: consoleErrors.slice(0, 15),
      pageExceptionCount: pageExceptions.length,
      pageExceptions: pageExceptions.slice(0, 15)
    };
    const gpu = report.gpu.current || {};
    console.log(
      `[${code}] HANG=${report.hangCount} | FPS=${report.fpsAvg} | P50=${report.frameMs.p50}ms P95=${report.frameMs.p95}ms P99=${report.frameMs.p99}ms | ` +
      `RenP95=${report.renderMs.p95}ms | PeakMem=${report.memory.peakMB}MB | ` +
      `DC=${gpu.calls || 0}(max ${report.gpu.maxCalls}) Tex=${gpu.textures || 0}(max ${report.gpu.maxTextures}) Geo=${gpu.geometries || 0}(max ${report.gpu.maxGeometries}) | ` +
      `LongTask=${report.longTaskCount}(max ${report.longTaskMaxMs}ms) | PageExc=${pageExceptions.length}`
    );
    if (pageExceptions.length) {
      console.log(`  First Exception: ${pageExceptions[0].desc.split('\n')[0]}`);
    }
    return result;
  } finally {
    await sess.cleanup();
  }
}

async function main() {
  const { server, port } = await startStaticServer();
  console.log(`Static server on http://127.0.0.1:${port} | label=${LABEL} | mobile=${IS_MOBILE} | file=${TARGET_FILE} | quality=${QUALITY || 'default'} | mute=${MUTE || 'none'}`);
  const all = {
    label: LABEL,
    timestamp: new Date().toISOString(),
    mobile: IS_MOBILE,
    file: TARGET_FILE,
    quality: QUALITY || 'default',
    mute: MUTE || 'none',
    scenarios: {}
  };
  try {
    for (const sc of SCENARIOS) {
      all.scenarios[sc] = await runScenario(port, sc);
    }
  } finally {
    server.close();
  }
  const outPath = path.join(RESULTS_DIR, `${LABEL}.json`);
  fs.writeFileSync(outPath, JSON.stringify(all, null, 2), 'utf8');
  console.log(`\nSaved matrix results -> ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
