/**
 * v10.9.0 相册数据层：两种模式
 *   1) 回忆模式（默认）：只读展示 js/memories_data.js 里写死的「与小陈的回忆」，按房间分组，每页 10 张
 *   2) 普通模式（告别流程完成后）：空白相框，可自己导入照片 / 写背面字 / 写留言条（IndexedDB 持久化）
 * 旧注释：24 张（4×6）挂墙相册数据与墙面留言条与离线持久化存储（IndexedDB + 内存兜底）
 * - 支持直接将 47 张图片放入 DEFAULT_PHOTOS（填写本地相对路径如 "photos/01.jpg" 或 dataURL）
 * - 也支持在 App 内一键批量导入 1~24 张手机/电脑图片，以及在线编辑每张照片背面的手写文字
 */
window.PhotoAlbumData = (function () {
  'use strict';

  // v10.9.0：普通模式 3 页 × 每页 10 张大照片
  const PER_PAGE = 10;
  const TOTAL_PHOTOS = 30;
  const FAREWELL_KEY = 'purr_mew_farewell_v1';
  const DB_NAME = 'cat_house_photo_album_v1';
  const STORE_NAME = 'photos';

  const SAMPLE_NOTES = [
    '那天的阳光刚好落在窗台，微风把窗帘吹起了一角。',
    '一起走过的街角，记得买了一杯温热的拿铁。',
    '傍晚的云像融化的草莓冰淇淋，舍不得回家。',
    '猫猫蜷在膝盖上打呼噜，时间好像慢了下来。',
    '雨停后的空气里全是青草和泥土的味道。',
    '第一次把这张挂上墙，每次路过都会笑一下。',
    '小小的房间里亮着暖黄灯，装满了安心的日常。',
    '拍下这一刻的时候，心里想着以后一定要再来看看。'
  ];

  const PALETTES = [
    ['#f6d5c4', '#e8a88a', '#7c4d3a'],
    ['#d7e5dc', '#99bca6', '#3d5a47'],
    ['#e9dcf4', '#b99fd8', '#564173'],
    ['#f5e4be', '#dfbc74', '#70582c'],
    ['#d6e4f2', '#95b6d8', '#3c5674'],
    ['#f3d6de', '#dc9fb0', '#703d4d']
  ];

  const DEFAULT_PHOTOS = [];
  for (let i = 0; i < TOTAL_PHOTOS; i++) {
    const num = String(i + 1).padStart(2, '0');
    DEFAULT_PHOTOS.push({
      index: i,
      // 如需随代码打包固定图片，可在此填入相对路径（如 'photos/01.jpg'）或 data:image/jpeg;base64,...
      src: '',
      title: '空白相框 #' + num,
      date: '',
      note: '',
      blank: true,
      palette: PALETTES[i % PALETTES.length]
    });
  }

  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') { resolve(null); return; }
      let settled = false;
      const done = (val) => { if (!settled) { settled = true; resolve(val); } };
      const timer = setTimeout(() => done(null), 1000);
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function (e) {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'index' });
          }
        };
        req.onsuccess = function (e) { clearTimeout(timer); done(e.target.result); };
        req.onerror = function () { clearTimeout(timer); done(null); };
        req.onblocked = function () { clearTimeout(timer); done(null); };
      } catch (e) {
        clearTimeout(timer);
        done(null);
      }
    });
    return dbPromise;
  }

  const statePhotos = DEFAULT_PHOTOS.map((p) => Object.assign({}, p));
  let loaded = false;

  async function loadAll() {
    if (loaded) return statePhotos;
    const db = await openDB();
    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          const req = store.getAll();
          req.onsuccess = function () {
            const rows = req.result || [];
            rows.forEach((r) => {
              if (r && typeof r.index === 'number' && r.index >= 0 && r.index < TOTAL_PHOTOS) {
                Object.assign(statePhotos[r.index], r);
              }
            });
            resolve();
          };
          req.onerror = function () { resolve(); };
        } catch (e) {
          resolve();
        }
      });
    }
    loaded = true;
    if (window.SnapshotAlbum && typeof window.SnapshotAlbum.loadAll === 'function') {
      try { await window.SnapshotAlbum.loadAll(); } catch (e) {}
    }
    return statePhotos;
  }

  async function savePhoto(index, patch) {
    if (isMemoryMode()) return null; // 回忆模式只读
    if (index < 0 || index >= TOTAL_PHOTOS) return null;
    Object.assign(statePhotos[index], patch, { index });
    const db = await openDB();
    if (db) {
      await new Promise((resolve) => {
        let settled = false;
        const done = () => { if (!settled) { settled = true; resolve(); } };
        const timer = setTimeout(done, 1200);
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put({
            index,
            src: statePhotos[index].src || '',
            title: statePhotos[index].title || '',
            date: statePhotos[index].date || '',
            note: statePhotos[index].note || ''
          });
          tx.oncomplete = function () { clearTimeout(timer); done(); };
          tx.onerror = function () { clearTimeout(timer); done(); };
          tx.onabort = function () { clearTimeout(timer); done(); };
        } catch (e) {
          clearTimeout(timer);
          done();
        }
      });
    }
    return statePhotos[index];
  }

  function drawBitmapOrImgToDataUrl(source, srcW, srcH, maxSide, quality) {
    const limit = maxSide || 640;
    let w = srcW || 640;
    let h = srcH || 640;
    if (w > limit || h > limit) {
      const s = limit / Math.max(w, h);
      w = Math.max(1, Math.round(w * s));
      h = Math.max(1, Math.round(h * s));
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    return c.toDataURL('image/jpeg', quality || 0.84);
  }

  function loadImgAndCompress(url, maxSide, quality) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const out = drawBitmapOrImgToDataUrl(img, img.naturalWidth || img.width, img.naturalHeight || img.height, maxSide, quality);
          resolve(out);
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('decode_failed'));
      img.src = url;
    });
  }

  async function compressImageFile(file, maxSide, quality) {
    const limit = maxSide || 640;
    const q = quality || 0.84;

    // 1) 首选 createImageBitmap（Android 大图最省内存、直接硬件缩放不卡死）
    if (typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(file);
        try {
          const out = drawBitmapOrImgToDataUrl(bmp, bmp.width, bmp.height, limit, q);
          return out;
        } finally {
          if (typeof bmp.close === 'function') bmp.close();
        }
      } catch (e) {}
    }

    // 2) 降级 ObjectURL（避免 FileReader 生成超大 Base64 字符串导致手机内存溢出）
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      let objUrl = '';
      try {
        objUrl = URL.createObjectURL(file);
        return await loadImgAndCompress(objUrl, limit, q);
      } catch (e) {
      } finally {
        if (objUrl && typeof URL.revokeObjectURL === 'function') {
          try { URL.revokeObjectURL(objUrl); } catch (e) {}
        }
      }
    }

    // 3) 最终兜底 FileReader.readAsDataURL
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('read_failed'));
      reader.onload = async () => {
        try {
          const out = await loadImgAndCompress(reader.result, limit, q);
          resolve(out);
        } catch (err) {
          if (typeof reader.result === 'string' && reader.result.startsWith('data:image/') && reader.result.length < 1800000) {
            resolve(reader.result);
          } else {
            reject(err);
          }
        }
      };
      reader.readAsDataURL(file);
    });
  }

  function isLikelyImageFile(f) {
    if (!f) return false;
    const t = (f.type || '').toLowerCase();
    if (t.startsWith('image/')) return true;
    // Android content:// 相册经常返回空 type 或 application/octet-stream
    if (!t || t === 'application/octet-stream') {
      const name = (f.name || '').toLowerCase();
      if (!name || /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/.test(name)) return true;
      return f.size > 0;
    }
    return false;
  }

  async function importFiles(fileList, startIndex, onEach) {
    if (isMemoryMode()) return 0; // 回忆模式只读
    const files = Array.from(fileList || []).filter(isLikelyImageFile);
    if (!files.length) return 0;
    let count = 0;
    const base = Math.max(0, Math.min(TOTAL_PHOTOS - 1, startIndex || 0));
    for (let i = 0; i < files.length; i++) {
      const targetIdx = (base + i) % TOTAL_PHOTOS;
      try {
        const dataUrl = await compressImageFile(files[i], 640, 0.84);
        const cleanName = (files[i].name || '').replace(/\.[^.]+$/, '').slice(0, 18);
        const patch = { src: dataUrl, blank: false };
        if (cleanName && /^(回忆|空白相框) #/.test(statePhotos[targetIdx].title || '')) {
          patch.title = cleanName;
        }
        await savePhoto(targetIdx, patch);
        count++;
        if (typeof onEach === 'function') onEach(targetIdx, statePhotos[targetIdx], count, files.length);
      } catch (e) {
        console.warn('[PhotoAlbumData] importFiles failed for', files[i] && files[i].name, e);
      }
    }
    return count;
  }

  // ===================== v10.9.1 告别状态 & 回忆模式 =====================
  // 统一委托给 FarewellFlow（测试版不读不写 localStorage；正式版走 localStorage；最终 Unity 版改为 Application.persistentDataPath 存档）
  function getFarewellState() {
    if (window.FarewellFlow && typeof window.FarewellFlow.getState === 'function') {
      return window.FarewellFlow.getState();
    }
    if (window.__PURR_MEW_TEST_BUILD__ === true) {
      return { done: false, deleteMochi: false, branch: null, testMode: true };
    }
    try {
      const raw = localStorage.getItem(FAREWELL_KEY);
      if (raw) {
        const st = JSON.parse(raw);
        if (st && st.done) return st;
      }
    } catch (e) {}
    return { done: false, deleteMochi: false, branch: null };
  }

  function setFarewellState(st) {
    if (window.__PURR_MEW_TEST_BUILD__ === true || (window.FarewellFlow && window.FarewellFlow.isTestBuild && window.FarewellFlow.isTestBuild())) {
      return false;
    }
    try { localStorage.setItem(FAREWELL_KEY, JSON.stringify(st)); return true; } catch (e) { return false; }
  }

  function isMemoryMode() {
    return !getFarewellState().done;
  }

  function getRoomId() {
    return window.__ACTIVE_ROOM || 'bruno';
  }

  // 房间顺序：优先用房间标签的顺序，保证「按房间顺序」和界面一致
  function roomOrderList() {
    const md = window.MEMORIES_DATA || {};
    const dataRooms = Object.keys(md.rooms || {});
    const catalog = (window.RoomManager && window.RoomManager.ROOM_CATALOG) || [];
    const ids = catalog.map((r) => r.id).filter((id) => dataRooms.indexOf(id) >= 0);
    dataRooms.forEach((id) => { if (ids.indexOf(id) < 0) ids.push(id); });
    return ids;
  }

  function srcNum(src) {
    const m = String(src || '').match(/(\d+)\.(?:jpe?g|png|webp)$/i);
    return m ? parseInt(m[1], 10) : 0;
  }

  // 时间升序 → 同一时间按房间顺序 → 再按文件编号（缺日期的照片跟本房间最晚日期走，避免排到最前面）
  function roomFallbackDate(rid, list) {
    let best = '';
    for (let i = 0; i < list.length; i++) {
      const d = String(list[i].date || '');
      if (d && d > best) best = d;
    }
    return best || '9999.99.99';
  }

  function comparePhoto(a, b) {
    const da = String(a.date || '');
    const db = String(b.date || '');
    if (da !== db) return da < db ? -1 : 1;
    if (a.roomIdx !== b.roomIdx) return a.roomIdx - b.roomIdx;
    return srcNum(a.photo.src) - srcNum(b.photo.src);
  }

  // 全局 188 张先按时间排序，再按房间顺序依次分配到各房间（房间容量保持原样）
  let _globalAssign = null;
  function globalAssignment() {
    const md = window.MEMORIES_DATA;
    if (!md || !md.rooms) return null;
    if (_globalAssign && _globalAssign.stamp === md) return _globalAssign.map;
    const order = roomOrderList();
    const caps = order.map(function (rid) {
      return Array.isArray(md.rooms[rid]) ? md.rooms[rid].length : 0;
    });
    const seen = Object.create(null);
    const flat = [];
    order.forEach(function (rid) {
      const list = md.rooms[rid];
      if (!Array.isArray(list)) return;
      list.forEach(function (p) {
        if (!p || !p.src || seen[p.src]) return;
        seen[p.src] = 1;
        flat.push(p);
      });
    });
    flat.sort(function (a, b) {
      const da = String(a.date || '');
      const db = String(b.date || '');
      if (da !== db) return da < db ? -1 : 1;
      return srcNum(a.src) - srcNum(b.src);
    });
    const map = {};
    let cur = 0;
    order.forEach(function (rid, i) {
      const cap = caps[i];
      if (cap > 0) map[rid] = flat.slice(cur, cur + cap);
      cur += cap;
    });
    _globalAssign = { stamp: md, map: map };
    return map;
  }

  const sortedRoomCache = {};
  function getMemoryList(roomId) {
    const rid = roomId || getRoomId();
    const map = globalAssignment();
    const out = (map && map[rid]) || [];
    if (sortedRoomCache[rid] && sortedRoomCache[rid].src === out) return sortedRoomCache[rid].out;
    sortedRoomCache[rid] = { src: out, out: out };
    return out;
  }

  // 全站 188 张照片的统一时间轴（大图查看器翻页用）
  let _globalCache = null;
  function getAllMemoryPhotos() {
    const map = globalAssignment();
    if (!map) return [];
    if (_globalCache && _globalCache.stamp === map) return _globalCache.out;
    const order = roomOrderList();
    const out = [];
    order.forEach((rid) => {
      const list = map[rid];
      if (!Array.isArray(list)) return;
      list.forEach((m) => {
        out.push({
          index: out.length,
          src: m.src || '',
          title: m.title || '',
          date: m.date || '',
          note: m.note || '',
          roomId: rid,
          memory: true
        });
      });
    });
    _globalCache = { stamp: map, out: out };
    return out;
  }

  // 全站相册：回忆照片拉通后，尾部接上游戏内拍的照片
  // 188 张回忆之后空 2 格（第 19 页保持留白，不追加），从第 20 页开始按拍照时间从旧到新依次往后放
  const SNAP_PAD_SLOTS = 2;

  function snapshotShots() {
    const SA = window.SnapshotAlbum;
    if (!SA || typeof SA.getCached !== 'function') return [];
    // getCached 是「新拍的在前」，相册尾部要「新拍的在后」，所以反过来
    return SA.getCached().reverse();
  }

  function shotToPhoto(shot, index) {
    return {
      index: index,
      src: shot.src || '',
      title: shot.title || ('拍照 #' + String(index + 1).padStart(2, '0')),
      date: shot.date || '',
      note: shot.note || '',
      snapshot: true,
      roomId: shot.room || ''
    };
  }

  // 全站相册：总数 / 按全局序号取照片 / 每间房的起始指针
  function getAlbumTotal() {
    const shots = snapshotShots().length;
    if (!isMemoryMode()) return TOTAL_PHOTOS + shots;
    const mem = getAllMemoryPhotos();
    // 对外分支相册为空时不再保留第 19 页的留白格
    const pad = mem.length ? SNAP_PAD_SLOTS : 0;
    return mem.length + pad + shots;
  }

  function getAlbumPhoto(i) {
    if (i < 0) return null;
    const shots = snapshotShots();
    if (!isMemoryMode()) {
      // 告别完成后：我们俩的回忆照片全部删掉，只剩自己放的照片 + 游戏内拍的照片
      if (i < TOTAL_PHOTOS) {
        const p = statePhotos[i];
        return p ? Object.assign({}, p, { index: i }) : null;
      }
      const shot = shots[i - TOTAL_PHOTOS];
      return shot ? shotToPhoto(shot, i) : null;
    }
    const mem = getAllMemoryPhotos();
    if (i < mem.length) return mem[i];
    const pad = mem.length ? SNAP_PAD_SLOTS : 0;
    if (i < mem.length + pad) return getMemoryPhoto(i); // 第 19 页的留白
    const shot = shots[i - mem.length - pad];
    return shot ? shotToPhoto(shot, i) : null;
  }

  // 按全局顺序导出整本相册（大图查看器翻页用）；withSrcOnly 只保留真的有图的那几张
  function getAlbumSequence(opts) {
    const onlyWithSrc = !!(opts && opts.withSrcOnly);
    const out = [];
    const total = getAlbumTotal();
    for (let i = 0; i < total; i++) {
      const p = getAlbumPhoto(i);
      if (!p) continue;
      if (onlyWithSrc && !p.src) continue;
      out.push(p);
    }
    return out;
  }

  function getRoomStartIndex(roomId) {
    if (!isMemoryMode()) return 0;
    const map = globalAssignment();
    if (!map) return 0;
    const order = roomOrderList();
    let cur = 0;
    for (let i = 0; i < order.length; i++) {
      if (order[i] === roomId) return cur;
      cur += (map[order[i]] && map[order[i]].length) || 0;
    }
    return 0;
  }

  // v12.1: 整本相册统一为一个全局 list，房间 k (1-based) 的默认起始页数组索引 = (k - 1) * 2
  // 房间1 -> 0(第1页), 房间2 -> 2(第3页), 房间3 -> 4(第5页)... 且可自由往回翻看前面所有页！
  function getRoomStartPage(roomId) {
    if (!isMemoryMode()) return 0;
    const order = roomOrderList();
    const idx = order.indexOf(roomId);
    if (idx <= 0) return 0;
    const totalPages = Math.max(1, Math.ceil(getAlbumTotal() / PER_PAGE));
    return Math.min(idx * 2, totalPages - 1);
  }

  // 当前模式下的照片总格数（始终是 PER_PAGE 的整数倍）
  function getTotal() {
    if (!isMemoryMode()) return TOTAL_PHOTOS;
    const n = getMemoryList().length;
    return Math.max(PER_PAGE, Math.ceil(n / PER_PAGE) * PER_PAGE);
  }

  function getPageCount() {
    return Math.max(1, Math.ceil(getTotal() / PER_PAGE));
  }

  // 真实照片张数（不含为凑满每页 10 格而补的空白位）
  function getShownTotal() {
    if (!isMemoryMode()) return TOTAL_PHOTOS;
    return Math.max(1, getMemoryList().length);
  }

  function getMemoryPhoto(index) {
    const list = getMemoryList();
    const m = list[index];
    if (m) {
      return {
        index,
        src: m.src || '',
        title: m.title || ('回忆 #' + String(index + 1).padStart(2, '0')),
        date: m.date || '',
        note: m.note || '',
        memory: true,
        palette: m.palette || PALETTES[index % PALETTES.length]
      };
    }
    return {
      index,
      src: '',
      title: '这一页的留白',
      date: '',
      note: '这一页留了一点空白，把回忆慢慢放进来。',
      memory: true,
      placeholder: true,
      palette: ['#f7e3d3', '#efc3a8', '#7c4d3a']
    };
  }

  function getPhotosSync() {
    if (isMemoryMode()) {
      const out = [];
      const total = getTotal();
      for (let i = 0; i < total; i++) out.push(getMemoryPhoto(i));
      return out;
    }
    return statePhotos;
  }

  function getPhoto(index) {
    if (index < 0 || index >= getAlbumTotal()) return null;
    return getAlbumPhoto(index);
  }

  // 告别完成后：清空普通相册里任何旧内容（IndexedDB + 留言条），换成全新的空白相框
  async function clearUserAlbum() {
    for (let i = 0; i < TOTAL_PHOTOS; i++) {
      statePhotos[i] = Object.assign({}, DEFAULT_PHOTOS[i]);
    }
    try { localStorage.removeItem(WALL_NOTE_KEY); } catch (e) {}
    const db = await openDB();
    if (db) {
      await new Promise((resolve) => {
        let settled = false;
        const done = () => { if (!settled) { settled = true; resolve(); } };
        const timer = setTimeout(done, 1500);
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).clear();
          tx.oncomplete = function () { clearTimeout(timer); done(); };
          tx.onerror = function () { clearTimeout(timer); done(); };
          tx.onabort = function () { clearTimeout(timer); done(); };
        } catch (e) { clearTimeout(timer); done(); }
      });
    }
    loaded = true;
    return true;
  }

  const WALL_NOTE_KEY = 'cat_house_photo_wall_note_v1';
  const DEFAULT_WALL_NOTE = {
    text: '这是一面新的相册墙，点这里写下你想写的话～',
    author: ''
  };

  function getWallMessage() {
    if (isMemoryMode()) {
      const md = window.MEMORIES_DATA || {};
      const rn = md.wallNotes && md.wallNotes[getRoomId()];
      const def = md.defaultWallNote || { text: '', author: '' };
      const w = rn || def;
      return { text: w.text || '', author: w.author || '', readOnly: true };
    }
    try {
      const raw = localStorage.getItem(WALL_NOTE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.text === 'string') {
          return {
            text: parsed.text || DEFAULT_WALL_NOTE.text,
            author: typeof parsed.author === 'string' ? parsed.author : ''
          };
        }
      }
    } catch (e) {}
    return { text: DEFAULT_WALL_NOTE.text, author: DEFAULT_WALL_NOTE.author };
  }

  function saveWallMessage(text, author) {
    if (isMemoryMode()) return null; // 回忆模式只读
    const cleanText = String(text || '').trim() || DEFAULT_WALL_NOTE.text;
    const cleanAuthor = String(author || '').trim().slice(0, 18);
    const rec = { text: cleanText.slice(0, 120), author: cleanAuthor };
    try {
      localStorage.setItem(WALL_NOTE_KEY, JSON.stringify(rec));
    } catch (e) {}
    return rec;
  }

  // v11.10：188 张回忆的留言覆盖表（memory_notes.js 按相册全局序号 1..188 给出）
  // 用户留空的序号不覆盖，保留照片原本的留言；照片墙只显示前几行，点开大图看全文
  function applyMemoryNoteOverrides() {
    const notes = window.MEMORY_NOTES;
    if (!notes) return;
    const map = globalAssignment();
    if (!map) return;
    roomOrderList().forEach((rid) => {
      const list = map[rid];
      if (!Array.isArray(list)) return;
      const start = getRoomStartIndex(rid);
      list.forEach((m, j) => {
        const t = notes[start + j + 1];
        // 空字符串是用户故意留白，也要覆盖（不写任何字），只跳过未给出的序号
        if (typeof t === 'string') m.note = t;
      });
    });
    _globalCache = null;
  }
  applyMemoryNoteOverrides();

  return {
    TOTAL_PHOTOS,
    PER_PAGE,
    FAREWELL_KEY,
    DEFAULT_PHOTOS,
    getTotal,
    getShownTotal,
    getPageCount,
    isMemoryMode,
    getFarewellState,
    setFarewellState,
    getMemoryList,
    clearUserAlbum,
    loadAll,
    savePhoto,
    importFiles,
    getPhotosSync,
    getAllMemoryPhotos,
    getAlbumTotal,
    getAlbumPhoto,
    getAlbumSequence,
    getRoomStartIndex,
    getRoomStartPage,
    getPhoto,
    getWallMessage,
    saveWallMessage
  };
})();

