/**
 * v10.9.2 拍照相册（首页独立相册，与墙上回忆相册分离）
 * - 游戏内「📷 拍照」截图后可选保存
 * - 最多 100 张，IndexedDB 持久化（刷新仍在）
 * - 分手完成后可选择把这些照片贴到墙上空白相框
 */
window.SnapshotAlbum = (function () {
  'use strict';

  const DB_NAME = 'purr_mew_snapshot_album_v1';
  const STORE = 'shots';
  const MAX = 100;
  const metaKey = 'purr_mew_snapshot_album_meta_v1';

  let dbPromise = null;
  let cache = null; // [{id, src, title, date, createdAt}] newest-first optional

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve) {
      if (typeof indexedDB === 'undefined') { resolve(null); return; }
      let settled = false;
      const done = function (v) { if (!settled) { settled = true; resolve(v); } };
      const timer = setTimeout(function () { done(null); }, 1200);
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function (e) {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE)) {
            const os = db.createObjectStore(STORE, { keyPath: 'id' });
            os.createIndex('createdAt', 'createdAt', { unique: false });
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

  function uid() {
    return 's' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function readMeta() {
    try {
      const raw = localStorage.getItem(metaKey);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && Array.isArray(p.ids)) return p;
      }
    } catch (e) {}
    return { ids: [] };
  }

  function writeMeta(meta) {
    try { localStorage.setItem(metaKey, JSON.stringify(meta)); } catch (e) {}
  }

  async function loadAll() {
    if (cache) return cache;
    const db = await openDB();
    const meta = readMeta();
    const byId = {};
    if (db) {
      await new Promise(function (resolve) {
        try {
          const tx = db.transaction(STORE, 'readonly');
          const req = tx.objectStore(STORE).getAll();
          req.onsuccess = function () {
            (req.result || []).forEach(function (r) {
              if (r && r.id) byId[r.id] = r;
            });
            resolve();
          };
          req.onerror = function () { resolve(); };
        } catch (e) { resolve(); }
      });
    }
    const list = [];
    meta.ids.forEach(function (id) {
      if (byId[id] && byId[id].src) list.push(byId[id]);
    });
    // 兜底：meta 丢了但 DB 还有
    if (!list.length) {
      Object.keys(byId).forEach(function (id) {
        if (byId[id] && byId[id].src) list.push(byId[id]);
      });
      list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    }
    cache = list.slice(0, MAX);
    return cache;
  }

  async function persistRow(row) {
    const db = await openDB();
    if (!db) return false;
    return await new Promise(function (resolve) {
      let settled = false;
      const done = function (ok) { if (!settled) { settled = true; resolve(!!ok); } };
      const timer = setTimeout(function () { done(false); }, 1500);
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(row);
        tx.oncomplete = function () { clearTimeout(timer); done(true); };
        tx.onerror = function () { clearTimeout(timer); done(false); };
        tx.onabort = function () { clearTimeout(timer); done(false); };
      } catch (e) {
        clearTimeout(timer);
        done(false);
      }
    });
  }

  async function deleteRow(id) {
    const db = await openDB();
    if (!db) return;
    await new Promise(function (resolve) {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(id);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
      } catch (e) { resolve(); }
    });
  }

  async function add(dataUrl, meta) {
    if (!dataUrl || typeof dataUrl !== 'string' || dataUrl.length < 32) {
      return { ok: false, reason: 'empty' };
    }
    const list = await loadAll();
    if (list.length >= MAX) {
      return { ok: false, reason: 'full', count: list.length, max: MAX };
    }
    const now = Date.now();
    const row = {
      id: uid(),
      src: dataUrl,
      title: (meta && meta.title) || ('拍照 ' + (list.length + 1)),
      date: (meta && meta.date) || new Date(now).toLocaleString('zh-CN', { hour12: false }),
      note: (meta && meta.note) || '',
      room: (meta && meta.room) || (window.__ACTIVE_ROOM || ''),
      createdAt: now
    };
    const ok = await persistRow(row);
    if (!ok && dataUrl.length > 900000) {
      // 过大时仍保留内存缓存，但提示可能刷新生效不稳
    }
    list.unshift(row);
    cache = list.slice(0, MAX);
    writeMeta({ ids: cache.map(function (r) { return r.id; }) });
    return { ok: true, photo: row, count: cache.length, max: MAX };
  }

  async function remove(id) {
    const list = await loadAll();
    const next = list.filter(function (r) { return r.id !== id; });
    cache = next;
    writeMeta({ ids: next.map(function (r) { return r.id; }) });
    await deleteRow(id);
    return { ok: true, count: next.length };
  }

  async function clear() {
    const list = await loadAll();
    for (let i = 0; i < list.length; i++) await deleteRow(list[i].id);
    cache = [];
    writeMeta({ ids: [] });
    return true;
  }

  async function count() {
    const list = await loadAll();
    return list.length;
  }

  function getMax() { return MAX; }

  async function getAll() {
    return (await loadAll()).slice();
  }

  // 同步读取已载入内存的缓存（墙上相册、首页相册构建时用，不阻塞渲染）
  function getCached() {
    return cache ? cache.slice() : [];
  }

  function isLoaded() {
    return !!cache;
  }

  /**
   * 分手后：把拍照相册按时间顺序填进墙上空白相框。
   * 返回 { added, skipped, wallBlankLeft }
   */
  async function applyToWallAlbum(opts) {
    opts = opts || {};
    if (!window.PhotoAlbumData) return { added: 0, skipped: 0, reason: 'no_wall' };
    if (window.PhotoAlbumData.isMemoryMode && window.PhotoAlbumData.isMemoryMode()) {
      return { added: 0, skipped: 0, reason: 'memory_mode' };
    }
    const shots = await getAll();
    if (!shots.length) return { added: 0, skipped: 0, reason: 'empty' };

    await window.PhotoAlbumData.loadAll();
    const total = window.PhotoAlbumData.TOTAL_PHOTOS || 30;
    const wall = window.PhotoAlbumData.getPhotosSync ? window.PhotoAlbumData.getPhotosSync() : [];
    const blanks = [];
    for (let i = 0; i < total; i++) {
      const p = wall[i];
      const empty = !p || p.blank || !p.src;
      if (empty) blanks.push(i);
    }
    let added = 0;
    const limit = typeof opts.limit === 'number' ? opts.limit : blanks.length;
    const source = opts.newestFirst === false ? shots.slice().reverse() : shots.slice();
    for (let s = 0; s < source.length && added < limit && added < blanks.length; s++) {
      const shot = source[s];
      const idx = blanks[added];
      await window.PhotoAlbumData.savePhoto(idx, {
        src: shot.src,
        title: shot.title || ('拍照 ' + (added + 1)),
        date: shot.date || '',
        note: shot.note || '来自拍照相册',
        blank: false
      });
      added++;
    }
    try {
      if (window.PhotoWallSystem && window.PhotoWallSystem.refreshAllInstances) {
        window.PhotoWallSystem.refreshAllInstances();
      }
    } catch (e) {}
    return {
      added: added,
      skipped: Math.max(0, shots.length - added),
      wallBlankLeft: Math.max(0, blanks.length - added)
    };
  }

  return {
    MAX,
    add,
    remove,
    clear,
    count,
    getMax,
    getAll,
    getCached,
    isLoaded,
    loadAll,
    applyToWallAlbum
  };
})();
