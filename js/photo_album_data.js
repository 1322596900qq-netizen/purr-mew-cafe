/**
 * 24 张（4×6）挂墙相册数据与墙面留言条与离线持久化存储（IndexedDB + 内存兜底）
 * - 支持直接将 47 张图片放入 DEFAULT_PHOTOS（填写本地相对路径如 "photos/01.jpg" 或 dataURL）
 * - 也支持在 App 内一键批量导入 1~24 张手机/电脑图片，以及在线编辑每张照片背面的手写文字
 */
window.PhotoAlbumData = (function () {
  'use strict';

  const TOTAL_PHOTOS = 24;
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
      title: '回忆 #' + num,
      date: '2026.' + String((i % 12) + 1).padStart(2, '0') + '.' + String(((i * 3) % 28) + 1).padStart(2, '0'),
      note: SAMPLE_NOTES[i % SAMPLE_NOTES.length] + '\n（点击右下角「写背面字」可随时修改这段话）',
      palette: PALETTES[i % PALETTES.length]
    });
  }

  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') { resolve(null); return; }
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function (e) {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'index' });
          }
        };
        req.onsuccess = function (e) { resolve(e.target.result); };
        req.onerror = function () { resolve(null); };
      } catch (e) {
        resolve(null);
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
    if (index < 0 || index >= TOTAL_PHOTOS) return null;
    Object.assign(statePhotos[index], patch, { index });
    const db = await openDB();
    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put({
            index,
            src: statePhotos[index].src || '',
            title: statePhotos[index].title || '',
            date: statePhotos[index].date || '',
            note: statePhotos[index].note || ''
          });
          tx.oncomplete = function () { resolve(); };
          tx.onerror = function () { resolve(); };
        } catch (e) {
          resolve();
        }
      });
    }
    return statePhotos[index];
  }

  function compressImageFile(file, maxSide, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('read_failed'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('decode_failed'));
        img.onload = () => {
          const limit = maxSide || 640;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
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
          ctx.drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', quality || 0.84));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function importFiles(fileList, startIndex, onEach) {
    const files = Array.from(fileList || []).filter((f) => f && /^image\//i.test(f.type || 'image/'));
    if (!files.length) return 0;
    let count = 0;
    const base = Math.max(0, Math.min(TOTAL_PHOTOS - 1, startIndex || 0));
    for (let i = 0; i < files.length; i++) {
      const targetIdx = (base + i) % TOTAL_PHOTOS;
      try {
        const dataUrl = await compressImageFile(files[i], 640, 0.84);
        const cleanName = (files[i].name || '').replace(/\.[^.]+$/, '').slice(0, 18);
        const patch = { src: dataUrl };
        if (cleanName && statePhotos[targetIdx].title.startsWith('回忆 #')) {
          patch.title = cleanName;
        }
        await savePhoto(targetIdx, patch);
        count++;
        if (typeof onEach === 'function') onEach(targetIdx, statePhotos[targetIdx], count, files.length);
      } catch (e) {}
    }
    return count;
  }

  function getPhotosSync() {
    return statePhotos;
  }

  function getPhoto(index) {
    return statePhotos[index] || null;
  }

  const WALL_NOTE_KEY = 'cat_house_photo_wall_note_v1';
  const DEFAULT_WALL_NOTE = {
    text: '欢迎来到四猫暖光小屋，点这里写下你的专属留言条～',
    author: '铲屎官'
  };

  function getWallMessage() {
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
    DEFAULT_PHOTOS,
    loadAll,
    savePhoto,
    importFiles,
    getPhotosSync,
    getPhoto,
    getWallMessage,
    saveWallMessage
  };
})();

