#!/usr/bin/env node
/**
 * 将 Web 版的全部真实 3D 房间资产、音频、188 张回忆相册与留言数据无损导出至 Unity 工程
 *
 * 原则：
 * - 零内容修改：原封不动保留全部 188 张回忆、memory_notes 覆盖（含留白 ""）、音频、中文文案
 * - 零重复：Sakura 庭院沿用已有的 Assets/PurrMew/Sakura/Models/*.glb
 * - 单文件体积校验：确保导出的任何文件均严格 < 10 MB
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const WEB_DIR = path.join(REPO_ROOT, 'web');
const UNITY_ASSETS = path.join(REPO_ROOT, 'unity', 'Assets');

const MAX_BYTES = 10 * 1024 * 1024;
let exportedFiles = 0;
let totalBytes = 0;
let maxFile = { path: '', bytes: 0 };

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeBin(outPath, buf) {
  ensureDir(path.dirname(outPath));
  if (buf.length >= MAX_BYTES) {
    throw new Error(`导出文件超过 10MB 限制: ${outPath} (${(buf.length / 1048576).toFixed(2)} MB)`);
  }
  fs.writeFileSync(outPath, buf);
  exportedFiles++;
  totalBytes += buf.length;
  if (buf.length > maxFile.bytes) maxFile = { path: outPath, bytes: buf.length };
}

function writeText(outPath, str) {
  writeBin(outPath, Buffer.from(str, 'utf8'));
}

function copyFileChecked(src, dst) {
  const buf = fs.readFileSync(src);
  writeBin(dst, buf);
}

function gunzipBase64(b64) {
  const raw = Buffer.from(b64, 'base64');
  // 检测 gzip magic (1f 8b)
  if (raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b) {
    return zlib.gunzipSync(raw);
  }
  return raw;
}

// 若解压后 >= 8MB，直接写为 .glbgz（由 PurrMewGlbImporter 原生 GZipStream 透明导入，确保单文件严格 < 10MB）
function writeGlbAuto(basePathNoExt, b64) {
  const raw = Buffer.from(b64, 'base64');
  const isGz = raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b;
  const uncomp = isGz ? zlib.gunzipSync(raw) : raw;
  if (uncomp.length >= 8 * 1024 * 1024) {
    const gz = isGz ? raw : zlib.gzipSync(uncomp);
    writeBin(`${basePathNoExt}.glbgz`, gz);
    return `${path.basename(basePathNoExt)}.glbgz`;
  }
  writeBin(`${basePathNoExt}.glb`, uncomp);
  return `${path.basename(basePathNoExt)}.glb`;
}

function saveDataUrlTexture(dataUrl, basePathNoExt) {
  const m = String(dataUrl).match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!m) throw new Error(`无效 DataURL 贴图: ${basePathNoExt}`);
  let ext = m[1].toLowerCase();
  if (ext === 'jpeg') ext = 'jpg';
  const buf = Buffer.from(m[2], 'base64');
  const full = `${basePathNoExt}.${ext}`;
  writeBin(full, buf);
  return path.basename(full);
}

function evalWebJs(relPath) {
  const sb = { window: {} };
  const code = fs.readFileSync(path.join(WEB_DIR, relPath), 'utf8');
  vm.runInNewContext(code, sb);
  return sb.window;
}

// =========================================================================
// 1. 导出其余 10 个房间（Sakura 沿用 Assets/PurrMew/Sakura）
// =========================================================================
function exportRooms() {
  const ROOMS_DIR = path.join(UNITY_ASSETS, 'PurrMew', 'Rooms');
  console.log('=== 1. 导出 11 个房间 3D GLB 与贴图 ===');

  // 1) xmas_duplex (91 GLBs + layout.json)
  {
    const pack = evalWebJs('js/assets/pack_xmas_duplex.js').PACK_XMAS_DUPLEX;
    const dir = path.join(ROOMS_DIR, 'xmas_duplex');
    for (const [id, b64] of Object.entries(pack.glb)) {
      writeGlbAuto(path.join(dir, 'Models', id), b64);
    }
    writeText(path.join(dir, 'layout.json'), JSON.stringify(pack.layout, null, 2));
    console.log(`  xmas_duplex: ${Object.keys(pack.glb).length} GLBs + layout.json`);
  }

  // 2) christmas (73 GLBs + layout.json)
  {
    const pack = evalWebJs('js/assets/pack_christmas_loft.js').PACK_CHRISTMAS_LOFT;
    const dir = path.join(ROOMS_DIR, 'christmas');
    for (const [id, b64] of Object.entries(pack.glb)) {
      writeGlbAuto(path.join(dir, 'Models', id), b64);
    }
    writeText(path.join(dir, 'layout.json'), JSON.stringify(pack.layout, null, 2));
    console.log(`  christmas: ${Object.keys(pack.glb).length} GLBs + layout.json`);
  }

  // 3) bruno (8 GLBs + 4 textures)
  {
    const pack = evalWebJs('js/assets/pack_bruno.js').PACK_BRUNO;
    const dir = path.join(ROOMS_DIR, 'bruno');
    for (const [id, b64] of Object.entries(pack.glbs)) {
      writeGlbAuto(path.join(dir, 'Models', id), b64);
    }
    for (const [k, url] of Object.entries(pack.tex)) {
      if (url) saveDataUrlTexture(url, path.join(dir, 'Textures', k));
    }
    console.log(`  bruno: ${Object.keys(pack.glbs).length} GLBs + ${Object.keys(pack.tex).length} textures`);
  }

  // 4) at (2 GLBs + 3 textures)
  {
    const pack = evalWebJs('js/assets/pack_at.js').PACK_AT;
    const dir = path.join(ROOMS_DIR, 'at');
    for (const [id, b64] of Object.entries(pack.glbs)) {
      writeGlbAuto(path.join(dir, 'Models', id), b64);
    }
    for (const [k, url] of Object.entries(pack.tex)) {
      if (url) saveDataUrlTexture(url, path.join(dir, 'Textures', k));
    }
    console.log(`  at: ${Object.keys(pack.glbs).length} GLBs + ${Object.keys(pack.tex).length} textures`);
  }

  // 5) sakura (已存在 Assets/PurrMew/Sakura)
  console.log('  sakura: 沿用已有 Assets/PurrMew/Sakura (63 GLBs + sakura_layout.json)');

  // 6) sooah (1 GLB + 8 day/night baked textures)
  {
    const pack = evalWebJs('js/assets/pack_sooah.js').PACK_SOOAH;
    const dir = path.join(ROOMS_DIR, 'sooah');
    writeGlbAuto(path.join(dir, 'Models', 'room'), pack.glb);
    for (const [k, url] of Object.entries(pack.tex)) {
      if (url) saveDataUrlTexture(url, path.join(dir, 'Textures', k));
    }
    console.log(`  sooah: 1 GLB + ${Object.keys(pack.tex).length} textures`);
  }

  // 7) ivan (7 GLBs + color/lightmap/dana textures)
  {
    const pack = evalWebJs('js/assets/pack_ivan.js').PACK_IVAN;
    const dir = path.join(ROOMS_DIR, 'ivan');
    for (const [id, b64] of Object.entries(pack.glb)) {
      writeGlbAuto(path.join(dir, 'Models', id), b64);
    }
    for (const [p, url] of Object.entries(pack.tex.color || {})) {
      if (url) saveDataUrlTexture(url, path.join(dir, 'Textures', `color_${p}`));
    }
    for (const [p, url] of Object.entries(pack.tex.lightmap || {})) {
      if (url) saveDataUrlTexture(url, path.join(dir, 'Textures', `lightmap_${p}`));
    }
    if (pack.tex.dana) saveDataUrlTexture(pack.tex.dana, path.join(dir, 'Textures', 'dana'));
    console.log(`  ivan: ${Object.keys(pack.glb).length} GLBs + 15 textures`);
  }

  // 8) apt_living & 9) apt_kitchen
  {
    const pack = evalWebJs('js/assets/pack_apt.js').PACK_APT;
    writeGlbAuto(path.join(ROOMS_DIR, 'apt_living', 'Models', 'room'), pack.living);
    writeGlbAuto(path.join(ROOMS_DIR, 'apt_kitchen', 'Models', 'room'), pack.kitchen);
    console.log('  apt_living & apt_kitchen: 各 1 GLB');
  }

  // 10) gpt6
  {
    const pack = evalWebJs('js/assets/pack_gpt6.js').PACK_GPT6;
    writeGlbAuto(path.join(ROOMS_DIR, 'gpt6', 'Models', 'room'), pack.glb);
    console.log('  gpt6: 1 GLB');
  }

  // 11) anuj (1 GLB + 8 textures)
  {
    const pack = evalWebJs('js/assets/pack_anuj.js').PACK_ANUJ;
    const dir = path.join(ROOMS_DIR, 'anuj');
    writeGlbAuto(path.join(dir, 'Models', 'room'), pack.glb.room);
    for (const [k, url] of Object.entries(pack.tex)) {
      if (url) saveDataUrlTexture(url, path.join(dir, 'Textures', k));
    }
    console.log(`  anuj: 1 GLB + ${Object.keys(pack.tex).length} textures`);
  }
}

// =========================================================================
// 2. 导出音频（5 猫叫 WAV + 9 BGM MP3）
// =========================================================================
function exportAudio() {
  console.log('\n=== 2. 导出真实音频资产 ===');
  const meowSrc = path.join(WEB_DIR, 'audio', 'meows');
  const meowDst = path.join(UNITY_ASSETS, 'Resources', 'Audio', 'Meows');
  for (const f of fs.readdirSync(meowSrc)) {
    if (f.endsWith('.wav')) copyFileChecked(path.join(meowSrc, f), path.join(meowDst, f));
  }
  const bgmSrc = path.join(WEB_DIR, 'audio');
  const bgmDst = path.join(UNITY_ASSETS, 'Resources', 'Audio', 'Bgm');
  let bgmCnt = 0;
  for (const f of fs.readdirSync(bgmSrc)) {
    if (f.endsWith('.mp3')) {
      copyFileChecked(path.join(bgmSrc, f), path.join(bgmDst, f));
      bgmCnt++;
    }
  }
  console.log(`  Meows: 5 WAVs | Bgm: ${bgmCnt} MP3s`);
}

// =========================================================================
// 3. 导出 UI 图标与告别图
// =========================================================================
function exportUiArt() {
  console.log('\n=== 3. 导出 UI 头像与告别行李箱图 ===');
  const uiDir = path.join(UNITY_ASSETS, 'Resources', 'UI');
  const suitcaseSrc = path.join(WEB_DIR, 'assets', 'farewell_suitcase.png');
  if (fs.existsSync(suitcaseSrc)) {
    copyFileChecked(suitcaseSrc, path.join(uiDir, 'farewell_suitcase.png'));
  }
  const avatars = evalWebJs('js/assets/cat_avatars.js').CAT_AVATARS || {};
  for (const [k, url] of Object.entries(avatars)) {
    if (url && typeof url === 'string' && url.startsWith('data:image/')) {
      saveDataUrlTexture(url, path.join(uiDir, `avatar_${k}`));
    }
  }
  console.log(`  farewell_suitcase.png + ${Object.keys(avatars).length} cat avatars`);
}

// =========================================================================
// 4. 导出全部 188 张回忆照片至 StreamingAssets/Memories + verbatim manifest JSON
// =========================================================================
function exportMemories() {
  console.log('\n=== 4. 导出 188 张回忆照片与留言覆盖表（零改字） ===');
  const memSrcDir = path.join(WEB_DIR, 'memories');
  const memDstDir = path.join(UNITY_ASSETS, 'StreamingAssets', 'Memories');

  let jpgCount = 0;
  for (const roomDir of fs.readdirSync(memSrcDir)) {
    const srcSub = path.join(memSrcDir, roomDir);
    if (!fs.statSync(srcSub).isDirectory()) continue;
    for (const f of fs.readdirSync(srcSub)) {
      if (/\.(jpe?g|png|webp)$/i.test(f)) {
        copyFileChecked(path.join(srcSub, f), path.join(memDstDir, roomDir, f));
        jpgCount++;
      }
    }
  }

  // 完全按 photo_album_data.js 的 globalAssignment + applyMemoryNoteOverrides 算法生成只读清单
  const md = evalWebJs('js/memories_data.js').MEMORIES_DATA;
  const notes = evalWebJs('js/memory_notes.js').MEMORY_NOTES || {};

  const ROOM_ORDER = [
    'xmas_duplex', 'christmas', 'bruno', 'at', 'sakura',
    'sooah', 'ivan', 'apt_living', 'gpt6', 'apt_kitchen', 'anuj'
  ];
  const dataRooms = Object.keys(md.rooms || {});
  const order = ROOM_ORDER.filter((id) => dataRooms.includes(id));
  for (const id of dataRooms) if (!order.includes(id)) order.push(id);

  const caps = order.map((rid) => Array.isArray(md.rooms[rid]) ? md.rooms[rid].length : 0);
  const seen = new Set();
  const flat = [];
  for (const rid of order) {
    for (const p of (md.rooms[rid] || [])) {
      if (!p || !p.src || seen.has(p.src)) continue;
      seen.add(p.src);
      flat.push(Object.assign({}, p));
    }
  }
  const srcNum = (s) => {
    const m = String(s || '').match(/(\d+)\.(?:jpe?g|png|webp)$/i);
    return m ? parseInt(m[1], 10) : 0;
  };
  flat.sort((a, b) => {
    const da = String(a.date || ''), db = String(b.date || '');
    if (da !== db) return da < db ? -1 : 1;
    return srcNum(a.src) - srcNum(b.src);
  });

  const entries = [];
  const roomStarts = [];
  let cur = 0;
  for (let i = 0; i < order.length; i++) {
    const rid = order[i];
    const cap = caps[i];
    if (cap > 0) {
      roomStarts.push({ roomId: rid, startIndex: cur, count: cap });
      const slice = flat.slice(cur, cur + cap);
      for (let j = 0; j < slice.length; j++) {
        const globalIdx = cur + j;
        const m = slice[j];
        const override = notes[globalIdx + 1];
        // 空字符串 "" 是用户故意留白，原样保留；仅未定义时使用原始 note
        const finalNote = (typeof override === 'string') ? override : (m.note || '');
        const relFile = String(m.src || '').replace(/^memories\//, '');
        entries.push({
          index: globalIdx,
          roomId: rid,
          file: relFile,
          title: m.title || ('回忆 #' + String(globalIdx + 1).padStart(2, '0')),
          date: m.date || '',
          note: finalNote
        });
      }
      cur += cap;
    }
  }

  const manifest = {
    version: md.version || 2,
    perPage: md.perPage || 10,
    totalCount: entries.length,
    defaultWallNoteText: (md.defaultWallNote && md.defaultWallNote.text) || '',
    defaultWallNoteAuthor: (md.defaultWallNote && md.defaultWallNote.author) || '',
    roomStarts,
    entries
  };

  writeText(path.join(UNITY_ASSETS, 'Resources', 'Data', 'memories_manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`  复制照片: ${jpgCount} 张 | 清单条目: ${entries.length} 条 | 覆盖留言: ${Object.keys(notes).length} 条`);
}

exportRooms();
exportAudio();
exportUiArt();
exportMemories();

console.log(`\n全部导出完成！总文件数: ${exportedFiles} | 总大小: ${(totalBytes / 1048576).toFixed(2)} MB | 最大单文件: ${path.basename(maxFile.path)} (${(maxFile.bytes / 1048576).toFixed(2)} MB)`);
