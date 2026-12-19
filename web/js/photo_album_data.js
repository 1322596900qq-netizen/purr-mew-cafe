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

  function getMemoryList(roomId) {
    const md = window.MEMORIES_DATA;
    const list = md && md.rooms && md.rooms[roomId || getRoomId()];
    return Array.isArray(list) ? list : [];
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
    if (isMemoryMode()) {
      if (index < 0 || index >= getTotal()) return null;
      return getMemoryPhoto(index);
    }
    return statePhotos[index] || null;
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
    getPhoto,
    getWallMessage,
    saveWallMessage
  };
})();

