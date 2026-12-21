#!/usr/bin/env node
/**
 * 抓取 Web 原版全部 11 房、封面、UI 面板的真实参考截图 + 精确三维相机/包围盒/光照/照片墙参数，
 * 保存至 unity/Preview/web_ref/ 供 Unity Windows 版逐图 1:1 比对校准。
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
const OUT_DIR = path.resolve(WEB_DIR, '..', 'unity', 'Preview', 'web_ref');
fs.mkdirSync(OUT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav'
};

function findChrome() {
  for (const p of [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean)) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge not found');
}

function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const rel = urlPath.replace(/^\/+/, '') || 'index.html';
      const abs = path.resolve(WEB_DIR, rel);
      if (!abs.startsWith(WEB_DIR) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        res.writeHead(404); res.end('404'); return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(abs).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ server: srv, port: srv.address().port }));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(wsUrl) { this.wsUrl = wsUrl; this.id = 1; this.pending = new Map(); }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
      this.ws.addEventListener('message', (ev) => {
        const m = JSON.parse(String(ev.data));
        if (m.id && this.pending.has(m.id)) {
          const p = this.pending.get(m.id);
          this.pending.delete(m.id);
          if (m.error) p.reject(new Error(m.error.message));
          else p.resolve(m.result);
        }
      });
    });
  }
  send(method, params = {}, timeoutMs = 45000) {
    return new Promise((resolve, reject) => {
      const id = this.id++;
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('timeout ' + method)); }, timeoutMs);
      this.pending.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  }
  async shot(filename) {
    await sleep(350);
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const out = path.join(OUT_DIR, filename);
    fs.writeFileSync(out, Buffer.from(res.data, 'base64'));
    console.log('  [shot]', filename);
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function openSession(url, w, h, mobile) {
  const chrome = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-ref-'));
  const port = 19500 + Math.floor(Math.random() * 8000);
  const proc = spawn(chrome, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    `--window-size=${w},${h}`,
    '--no-first-run', '--no-default-browser-check',
    '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required',
    'about:blank'
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(150);
  }
  if (!wsUrl) { proc.kill(); throw new Error('CDP failed'); }
  const cdp = new CDP(wsUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await cdp.send('Page.navigate', { url });

  return {
    cdp,
    cleanup: async () => {
      cdp.close();
      try { proc.kill(); } catch {}
      await sleep(250);
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    }
  };
}

const ROOMS = [
  'xmas_duplex', 'christmas', 'bruno', 'at', 'sakura',
  'sooah', 'ivan', 'apt_living', 'gpt6', 'apt_kitchen', 'anuj', 'fuji_station', 'fuji_shrine'
];

async function main() {
  const { server, port } = await startServer();
  const baseUrl = `http://127.0.0.1:${port}/index.html?quality=high&seed=2026`;
  const telemetry = { rooms: {} };

  // 1) Desktop 1280x720 session
  console.log('=== Capturing Web Desktop 1280x720 ===');
  const desk = await openSession(baseUrl, 1280, 720, false);
  try {
    const { cdp } = desk;
    // Wait for FarewellFlow + cover screen to paint
    for (let i = 0; i < 120; i++) {
      const ok = await cdp.eval(`!!(document.getElementById('fw-btn-enter') || (window.__V90_READY && document.getElementById('fw-boot-enter')))`);
      if (ok) break;
      await sleep(300);
    }
    await sleep(600);
    await cdp.shot('00_cover_land.png');

    // Click enter -> capture headphone tip -> click ok -> wait for game visible
    let hpShot = false;
    for (let i = 0; i < 140; i++) {
      const st = await cdp.eval(`(function(){
        const enter = document.getElementById('fw-btn-enter') || document.getElementById('fw-boot-enter');
        const hp = document.getElementById('fw-btn-hp-ok');
        const intro = document.querySelector('.room-intro.show');
        const coverVis = !!(document.getElementById('fw-boot') || document.querySelector('.fw-root:not(.hidden)'));
        const hpVis = !!(hp && hp.offsetParent !== null);
        const enterVis = !!(enter && enter.offsetParent !== null);
        const ready = !!(window._isRoomReady && window._isRoomReady() && window.__V90_READY);
        return { coverVis, hpVis, enterVis, introVis: !!intro, ready };
      })()`);
      if (st.hpVis) {
        if (!hpShot) {
          await sleep(500);
          await cdp.shot('00b_headphone_tip.png');
          hpShot = true;
        }
        await cdp.eval(`document.getElementById('fw-btn-hp-ok')?.click()`);
      } else if (st.enterVis) {
        await cdp.eval(`(document.getElementById('fw-btn-enter') || document.getElementById('fw-boot-enter'))?.click()`);
      } else if (st.introVis) {
        await cdp.eval(`document.querySelector('.room-intro.show')?.click()`);
      } else if (st.ready && !st.coverVis) {
        break;
      }
      await sleep(300);
    }
    await sleep(900);
    // Dismiss room intro if still showing
    await cdp.eval(`document.querySelector('.room-intro.show')?.click()`);
    await sleep(500);

    // Wait for room intro banner to settle or capture with it
    for (let idx = 0; idx < ROOMS.length; idx++) {
      const rid = ROOMS[idx];
      if (idx > 0) {
        await cdp.eval(`window._switchRoom(${JSON.stringify(rid)})`);
        for (let w = 0; w < 120; w++) {
          const ok = await cdp.eval(`!!(window._isRoomReady && window._isRoomReady() && window.__ACTIVE_ROOM === ${JSON.stringify(rid)})`);
          if (ok) break;
          await sleep(200);
        }
        await sleep(900);
      }
      // Pause auto-life slightly so screenshots are crisp & deterministic
      await cdp.eval(`document.querySelector('.room-intro.show')?.click(); window._setNightMode && window._setNightMode(false)`);
      await sleep(700);
      const num = String(idx + 1).padStart(2, '0');
      await cdp.shot(`${num}_room_${rid}.png`);

      // Collect exact telemetry for this room
      const info = await cdp.eval(`(function(){
        const r = window.__ACTIVE_ROOM;
        const bounds = window._getRoomBounds ? window._getRoomBounds() : null;
        const cats = window._getCatPositions ? window._getCatPositions() : null;
        const decor = window._getDecorInfo ? window._getDecorInfo() : null;
        const pw = window._photoWallDebug && window._photoWallDebug.getState ? window._photoWallDebug.getState() : null;
        const mpTitle = document.getElementById('mp-title')?.textContent || '';
        const mpSub = document.getElementById('mp-sub')?.textContent || '';
        const mpHidden = document.getElementById('music-player')?.classList.contains('hidden');
        return { id: r, bounds, cats, decorCount: decor ? decor.length : 0, pw, music: { title: mpTitle, sub: mpSub, hidden: mpHidden } };
      })()`);
      telemetry.rooms[rid] = info;

      // Also capture night shots for xmas_duplex, bruno, ivan
      if (rid === 'xmas_duplex' || rid === 'bruno' || rid === 'ivan') {
        await cdp.eval(`window._setNightMode && window._setNightMode(true)`);
        await sleep(800);
        await cdp.shot(`${num}b_room_${rid}_night.png`);
        await cdp.eval(`window._setNightMode && window._setNightMode(false)`);
        await sleep(400);
      }
    }

    // Return to xmas_duplex to capture UI panels
    await cdp.eval(`window._switchRoom('xmas_duplex')`);
    for (let w = 0; w < 80; w++) {
      if (await cdp.eval(`window.__ACTIVE_ROOM === 'xmas_duplex' && window._isRoomReady()`)) break;
      await sleep(200);
    }
    await sleep(800);

    // UI 12: Personality Panel
    await cdp.eval(`document.getElementById('mood-hud').click()`);
    await sleep(400);
    await cdp.shot('12_ui_personality.png');
    await cdp.eval(`document.getElementById('btn-pp-close').click()`);

    // UI 13: Outfit Panel
    await cdp.eval(`document.getElementById('btn-outfit').click()`);
    await sleep(400);
    await cdp.shot('13_ui_outfit.png');
    await cdp.eval(`document.getElementById('btn-outfit-close').click()`);

    // UI 14: Decor Mode
    await cdp.eval(`window._setDecorMode(true)`);
    await sleep(500);
    await cdp.shot('14_ui_decor.png');
    await cdp.eval(`window._setDecorMode(false)`);
    await sleep(300);

    // UI 15: Music Settings
    await cdp.eval(`document.getElementById('mp-settings')?.click()`);
    await sleep(300);
    await cdp.shot('15_ui_music_settings.png');
    await cdp.eval(`document.getElementById('ms-close')?.click()`);

    // UI 16: Photo Wall Mode + 17: Card Flip
    await cdp.eval(`window._photoWallDebug && window._photoWallDebug.enter && window._photoWallDebug.enter()`);
    await sleep(1100);
    await cdp.shot('16_ui_photo_wall.png');
    await cdp.eval(`document.getElementById('btn-pw-focus-first')?.click()`);
    await sleep(900);
    await cdp.eval(`document.getElementById('btn-pw-flip')?.click()`);
    await sleep(800);
    await cdp.shot('17_ui_photo_card_flip.png');
    await cdp.eval(`document.getElementById('btn-pw-exit')?.click()`);
    await sleep(600);

    // UI 18: Pet Mode
    await cdp.eval(`document.querySelector('[data-action="pet"]')?.click()`);
    await sleep(400);
    await cdp.shot('18_ui_pet_mode.png');
    await cdp.eval(`document.getElementById('btn-pet-exit')?.click()`);

    // UI 19: Scoop Mode
    await cdp.eval(`window._makeLitterDirty && window._makeLitterDirty()`);
    await cdp.eval(`document.querySelector('[data-action="scoop"]')?.click()`);
    await sleep(600);
    await cdp.shot('19_ui_scoop_mode.png');
    await cdp.eval(`document.getElementById('btn-scoop-exit')?.click()`);

    // UI 20: Pour Mode
    await cdp.eval(`document.querySelector('[data-action="pour_food"]')?.click()`);
    await sleep(600);
    await cdp.shot('20_ui_pour_mode.png');
    await cdp.eval(`document.getElementById('btn-pour-exit')?.click()`);
  } finally {
    await desk.cleanup();
  }

  // 2) Mobile 390x844 session (Cover + Main HUD)
  console.log('=== Capturing Web Mobile 390x844 ===');
  const mob = await openSession(baseUrl, 390, 844, true);
  try {
    const { cdp } = mob;
    for (let i = 0; i < 100; i++) {
      if (await cdp.eval(`!!document.getElementById('fw-btn-enter')`)) break;
      await sleep(300);
    }
    await sleep(500);
    await cdp.shot('00_cover_port.png');
    for (let i = 0; i < 140; i++) {
      const st = await cdp.eval(`(function(){
        const enter = document.getElementById('fw-btn-enter') || document.getElementById('fw-boot-enter');
        const hp = document.getElementById('fw-btn-hp-ok');
        const intro = document.querySelector('.room-intro.show');
        const coverVis = !!(document.getElementById('fw-boot') || document.querySelector('.fw-root:not(.hidden)'));
        if (hp && hp.offsetParent !== null) { hp.click(); return false; }
        if (enter && enter.offsetParent !== null) { enter.click(); return false; }
        if (intro) { intro.click(); return false; }
        return !!(window._isRoomReady && window._isRoomReady() && window.__V90_READY && !coverVis);
      })()`);
      if (st) break;
      await sleep(300);
    }
    await sleep(900);
    await cdp.eval(`document.querySelector('.room-intro.show')?.click()`);
    await sleep(400);
    await cdp.shot('22_mobile_main_port.png');
  } finally {
    await mob.cleanup();
  }

  fs.writeFileSync(path.join(OUT_DIR, 'web_ref_telemetry.json'), JSON.stringify(telemetry, null, 2), 'utf8');
  server.close();
  console.log('Done! Saved Web reference screenshots to:', OUT_DIR);
}

main().catch((e) => { console.error(e); process.exit(1); });
