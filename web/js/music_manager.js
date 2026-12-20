/**
 * v10.10.0 音乐系统（MusicManager）
 * ------------------------------------------------------------------
 * - 猫咖歌单（日常循环）与分手歌单（回忆相册 / 告别流程循环）双轨播放
 * - 每首歌开头 2s 淡入、结尾 2s 淡出；自然切歌中间留 1.5s 空白；
 *   手动切下一首 = 1.5s 淡出 + 1.5s 淡入
 * - 进入回忆相册：3s 双声道交叉淡化（猫咖音乐渐弱到 0 并暂停，分手音乐渐强）
 * - 退出回忆相册：3s 反向交叉淡化，分手音乐渐弱到 0 并暂停
 * - 进入「清除小陈的记忆」：停掉猫叫 / 冻结猫猫动作，分手歌单持续循环，
 *   回到标题时用 4.5s 渐弱并暂停
 * - 播放器：播放 / 暂停 / 下一首 + 三路音量（总音量 / 音乐 / 猫叫）
 */
window.MusicManager = (function () {
  'use strict';

  const CAFE_TRACKS = [
    { src: 'audio/cat_cafe.mp3', title: '猫咖音乐' },
    { src: 'audio/sunlight_windowsill.mp3', title: 'Sunlight on the Windowsill' },
    { src: 'audio/yidiandian.mp3', title: '一点点' },
    { src: 'audio/cat_dance.mp3', title: '猫的舞步' }
  ];
  const FAREWELL_TRACKS = [
    { src: 'audio/the_fact_you_left.mp3', title: '你离开的事实' },
    { src: 'audio/however_far.mp3', title: '多远都要在一起' }
  ];
  // 圣诞房间专用歌单：单轨播放，三首轮循，不和猫咖/分手歌单交叉
  const CHRISTMAS_TRACKS = [
    { src: 'audio/all_i_want_for_christmas.mp3', title: 'All I Want for Christmas Is You' },
    { src: 'audio/first_snow.mp3', title: '初雪' },
    { src: 'audio/last_christmas.mp3', title: 'Last Christmas' }
  ];

  const STORE_KEY = 'purr_mew_audio_settings_v1';
  const FADE_IN_MS = 2000;
  const FADE_OUT_MS = 2000;
  const TRACK_GAP_MS = 1500;
  const MANUAL_FADE_MS = 1500;
  const CROSSFADE_MS = 3000;
  const TITLE_FADE_MS = 4500;
  const PAUSE_FADE_MS = 600;
  const RESUME_FADE_MS = 800;

  const state = {
    ctx: null,
    musicBus: null,
    cafe: null,
    farewell: null,
    christmas: null,
    mode: 'boot',          // boot | cafe | album | farewell | xmas | title
    albumOpen: false,
    cafePausedOnEnter: false,
    initialized: false,
    simpleMode: false,
    retryBound: false,
    timers: new Set(),
    settings: { master: 80, music: 80, cat: 80 }
  };

  // ---------- 小工具 ----------
  function later(fn, ms) {
    const id = setTimeout(function () {
      state.timers.delete(id);
      fn();
    }, ms);
    state.timers.add(id);
    return id;
  }
  function clearTimer(id) {
    if (id) {
      clearTimeout(id);
      state.timers.delete(id);
    }
  }
  function clearAllTimers() {
    state.timers.forEach((id) => clearTimeout(id));
    state.timers.clear();
    if (state.cafe) clearDeckTimer(state.cafe);
    if (state.farewell) clearDeckTimer(state.farewell);
  }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function nowSec() { return state.ctx ? state.ctx.currentTime : 0; }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      ['master', 'music', 'cat'].forEach(function (k) {
        if (s && typeof s[k] === 'number' && isFinite(s[k])) {
          state.settings[k] = Math.max(0, Math.min(100, Math.round(s[k])));
        }
      });
    } catch (e) {}
  }
  function saveSettings() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state.settings)); } catch (e) {}
  }

  function musicGainValue() {
    return (state.settings.master / 100) * (state.settings.music / 100);
  }
  function catGainValue() {
    return (state.settings.master / 100) * (state.settings.cat / 100);
  }

  function easeLevel(from, target, p) {
    p = Math.max(0, Math.min(1, p));
    if (Math.abs(target - from) < 0.0001) return target;
    // 等功率曲线：淡出用 cos、淡入用 sin，听感上才是均匀的 3 秒过渡
    const v = from * Math.cos(p * Math.PI * 0.5) + target * Math.sin(p * Math.PI * 0.5);
    return Math.max(0, Math.min(1, v));
  }

  function rampGain(node, target, ms) {
    if (!node || !state.ctx) return;
    const t = nowSec();
    const g = node.gain;
    const from = g.value;
    try {
      g.cancelScheduledValues(t);
      g.setValueAtTime(from, t);
      if (ms <= 0) {
        g.setValueAtTime(target, t);
        return;
      }
      const N = 64;
      const curve = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        curve[i] = easeLevel(from, target, i / (N - 1));
      }
      if (typeof g.setValueCurveAtTime === 'function') {
        g.setValueCurveAtTime(curve, t, ms / 1000);
      } else {
        g.linearRampToValueAtTime(target, t + ms / 1000);
      }
    } catch (e) {
      try { g.value = target; } catch (e2) {}
    }
  }

  function applyVolumes() {
    if (state.musicBus && state.ctx) {
      const t = nowSec();
      try {
        state.musicBus.gain.cancelScheduledValues(t);
        state.musicBus.gain.setTargetAtTime(musicGainValue(), t, 0.06);
      } catch (e) {
        state.musicBus.gain.value = musicGainValue();
      }
    }
    if (state.simpleMode) {
      applyDeckVolume(state.cafe);
      applyDeckVolume(state.farewell);
      applyDeckVolume(state.christmas);
    }
    if (window.CatAudio && typeof window.CatAudio.setVolume === 'function') {
      try { window.CatAudio.setVolume(catGainValue()); } catch (e) {}
    }
  }

  // 原生音量模式：file:// 下 WebAudio 的 MediaElementSource 会被 CORS 静音，
  // 这里直接用 audio.volume 做淡入淡出 / 双轨交叉淡化，保证双击 HTML 也能听到。
  function applyDeckVolume(deck) {
    if (!deck || !deck.el || !state.simpleMode) return;
    const lvl = (typeof deck.level === 'number') ? deck.level : 0;
    deck.el.volume = clamp01(lvl * musicGainValue());
  }

  function setDeckLevel(deck, target, ms) {
    if (!deck) return;
    target = clamp01(target);
    const from = (typeof deck.level === 'number') ? deck.level : 0;
    if (deck.levelTimer) {
      clearInterval(deck.levelTimer);
      deck.levelTimer = null;
    }
    if (state.ctx && deck.gain) {
      deck.level = target;
      rampGain(deck.gain, target, ms);
      return;
    }
    const dur = Math.max(0, ms || 0);
    if (dur <= 0) {
      deck.level = target;
      applyDeckVolume(deck);
      return;
    }
    const start = Date.now();
    deck.levelTimer = setInterval(function () {
      const p = Math.min(1, (Date.now() - start) / dur);
      deck.level = easeLevel(from, target, p);
      applyDeckVolume(deck);
      if (p >= 1) {
        clearInterval(deck.levelTimer);
        deck.levelTimer = null;
        deck.level = target;
        applyDeckVolume(deck);
      }
    }, 40);
  }

  // ---------- AudioContext / 双轨 ----------
  function createDeck(kind) {
    const el = document.createElement('audio');
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
    const deck = {
      kind: kind,
      el: el,
      source: null,
      gain: null,
      index: 0,
      track: null,
      playing: false,
      fadingOut: false,
      gapTimer: null
    };
    el.addEventListener('timeupdate', function () { onTimeUpdate(deck); });
    el.addEventListener('ended', function () { onEnded(deck); });
    el.addEventListener('error', function () {
      // 某首歌解码失败时，静默跳过，不影响其它音乐
      if (!deck.playing) return;
      deck.playing = false;
      const next = deck.index + 1;
      later(function () {
        if (isDeckNeeded(deck)) playTrack(deck, next, FADE_IN_MS);
      }, 400);
    });
    return deck;
  }

  function initSimpleDecks() {
    state.simpleMode = true;
    state.ctx = null;
    state.musicBus = null;
    state.cafe = createDeck('cafe');
    state.farewell = createDeck('farewell');
    state.christmas = createDeck('christmas');
    state.cafe.level = 0;
    state.farewell.level = 0;
    state.christmas.level = 0;
    state.initialized = true;
    applyVolumes();
  }

  function ensureAudio() {
    if (state.initialized) return true;
    const mm = window.__muteMode || '';
    if (mm === 'bgm' || mm === 'all') {
      initSimpleDecks();
      return true;
    }
    // 双击 HTML（file://）时 mp3 走 WebAudio 会被浏览器当成跨域，输出 0 音量，
    // 直接退回原生 volume 播放，保证 PC 本地打开能听到声音。
    if (location.protocol === 'file:') {
      initSimpleDecks();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      initSimpleDecks();
      return true;
    }
    try {
      // 尽量复用 CatAudio 已创建的唯一 AudioContext，避免多实例媒体管线争抢
      const sharedCtx = (window.CatAudio && typeof window.CatAudio.getAudioContext === 'function')
        ? window.CatAudio.getAudioContext() : null;
      state.ctx = sharedCtx || new AC();
      state.musicBus = state.ctx.createGain();
      state.musicBus.gain.value = musicGainValue();
      state.musicBus.connect(state.ctx.destination);
      state.cafe = createDeck('cafe');
      state.farewell = createDeck('farewell');
      state.christmas = createDeck('christmas');
      [state.cafe, state.farewell, state.christmas].forEach(function (deck) {
        deck.source = state.ctx.createMediaElementSource(deck.el);
        deck.gain = state.ctx.createGain();
        deck.gain.gain.value = 0;
        deck.source.connect(deck.gain);
        deck.gain.connect(state.musicBus);
      });
      state.initialized = true;
      applyVolumes();
      return true;
    } catch (e) {
      state.ctx = null;
      state.musicBus = null;
      state.cafe = null;
      state.farewell = null;
      state.christmas = null;
      initSimpleDecks();
      return true;
    }
  }

  function unlock() {
    if (!ensureAudio()) return false;
    if (state.ctx && state.ctx.state === 'suspended') {
      try { state.ctx.resume(); } catch (e) {}
    }
    bindRetryGesture();
    return true;
  }

  // 浏览器自动播放策略：首次手势被拒时，下一次点击再尝试
  function bindRetryGesture() {
    if (state.retryBound) return;
    state.retryBound = true;
    function retry() {
      if (!state.initialized) return;
      if (state.ctx && state.ctx.state === 'suspended') { try { state.ctx.resume(); } catch (e) {} }
      if (state.mode === 'cafe' && state.cafe) wakeDeck(state.cafe);
      if ((state.mode === 'album' || state.mode === 'farewell') && state.farewell) wakeDeck(state.farewell);
      if (state.mode === 'xmas' && state.christmas) wakeDeck(state.christmas);
    }
    document.addEventListener('pointerdown', retry, { passive: true });
    document.addEventListener('touchstart', retry, { passive: true });
  }

  // 手势补播：只负责把"被浏览器自动播放策略拦下"的播放救回来。
  // 已经在播 / 正在排队自动切下一首（gapTimer）/ 用户主动暂停的，一律不插手，
  // 否则点猫猫、点按钮时会取消自动切歌并把当前这首从头重播（听起来就是"播完不换歌"）。
  function wakeDeck(deck) {
    if (!deck || !state.initialized) return;
    if (deck.playing || deck.gapTimer || deck.pausedByUser) return;
    const el = deck.el;
    if (el.ended) {
      playTrack(deck, deck.index + 1, RESUME_FADE_MS);
      return;
    }
    if (el.paused && el.src) {
      resumeDeck(deck, RESUME_FADE_MS);
      return;
    }
    if (!el.src) playTrack(deck, deck.index, RESUME_FADE_MS);
  }

  function deckList(deck) {
    if (deck && deck.kind === 'farewell') return FAREWELL_TRACKS;
    if (deck && deck.kind === 'christmas') return CHRISTMAS_TRACKS;
    return CAFE_TRACKS;
  }
  function isDeckNeeded(deck) {
    if (!deck) return false;
    if (deck.kind === 'cafe') return state.mode === 'cafe';
    if (deck.kind === 'christmas') return state.mode === 'xmas';
    return state.mode === 'album' || state.mode === 'farewell';
  }
  function clearDeckTimer(deck) {
    if (deck && deck.gapTimer) {
      clearTimeout(deck.gapTimer);
      state.timers.delete(deck.gapTimer);
      deck.gapTimer = null;
    }
  }
  function stopDeck(deck) {
    if (!deck) return;
    clearDeckTimer(deck);
    deck.playing = false;
    deck.fadingOut = false;
    try { deck.el.pause(); } catch (e) {}
    setDeckLevel(deck, 0, 120);
  }

  function playTrack(deck, index, fadeInMs) {
    if (!deck || !state.initialized) return;
    if (state.ctx && state.ctx.state === 'suspended') { try { state.ctx.resume(); } catch (e) {} }
    const list = deckList(deck);
    deck.index = ((index % list.length) + list.length) % list.length;
    deck.track = list[deck.index];
    deck.fadingOut = false;
    clearDeckTimer(deck);
    try {
      deck.el.src = deck.track.src;
      deck.el.load();
    } catch (e) {}
    const playPromise = deck.el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(function () {
        deck.playing = false;
        updateUI();
      });
    }
    deck.playing = true;
    setDeckLevel(deck, 0, 0);
    setDeckLevel(deck, 1, fadeInMs == null ? FADE_IN_MS : fadeInMs);
    updateUI();
  }

  function resumeDeck(deck, fadeInMs) {
    if (!deck || !state.initialized || !deck.el.src) return;
    if (state.ctx && state.ctx.state === 'suspended') { try { state.ctx.resume(); } catch (e) {} }
    clearDeckTimer(deck);
    // 如果在相册里暂停时这首歌刚好已经播完，退出相册要直接接下一首，不能停在结尾
    const dur = deck.el.duration;
    if (deck.el.ended || (isFinite(dur) && dur > 0 && deck.el.currentTime >= dur - 0.15)) {
      playTrack(deck, deck.index + 1, fadeInMs == null ? FADE_IN_MS : fadeInMs);
      return;
    }
    deck.fadingOut = false;
    const p = deck.el.play();
    if (p && typeof p.catch === 'function') p.catch(function () {});
    deck.playing = true;
    setDeckLevel(deck, 1, fadeInMs == null ? RESUME_FADE_MS : fadeInMs);
    updateUI();
  }

  function onTimeUpdate(deck) {
    if (deck === activeDeck()) updateProgress(deck);
    if (!deck.playing || deck.fadingOut) return;
    const dur = deck.el.duration;
    if (!isFinite(dur) || dur <= 0) return;
    const remain = dur - deck.el.currentTime;
    if (remain <= FADE_OUT_MS / 1000 && remain > 0.05) {
      deck.fadingOut = true;
      setDeckLevel(deck, 0, Math.max(250, remain * 1000));
    }
  }

  function onEnded(deck) {
    deck.playing = false;
    setDeckLevel(deck, 0, 0);
    updateUI();
    if (!isDeckNeeded(deck)) return;
    clearDeckTimer(deck);
    deck.gapTimer = later(function () {
      deck.gapTimer = null;
      if (!isDeckNeeded(deck)) return;
      playTrack(deck, deck.index + 1, FADE_IN_MS);
    }, TRACK_GAP_MS);
  }

  function activeDeck() {
    if (state.mode === 'xmas') return state.christmas;
    if (state.mode === 'album' || state.mode === 'farewell' || state.mode === 'title') return state.farewell;
    return state.cafe;
  }

  function isLocked() {
    return state.mode === 'album' || state.mode === 'farewell' || state.mode === 'xmas' || state.mode === 'title';
  }

  // 「下一首」：圣诞 / 猫咖 / 分手三套歌单各自独立切自己的下一首（仅标题页锁定）
  function isNextLocked() {
    return state.mode === 'title';
  }

  // ---------- 对外：日常猫咖音乐 ----------
  function startCafe() {
    unlock();
    if (isChristmasRoomId(roomIdNow())) {
      enterChristmasRoom();
      return;
    }
    state.mode = 'cafe';
    state.albumOpen = false;
    stopDeck(state.farewell);
    if (window.CatAudio && typeof window.CatAudio.setMuted === 'function') window.CatAudio.setMuted(false);
    window.__PURR_CATS_PAUSED = false;
    showPlayer();
    if (state.cafe) {
      state.cafe.pausedByUser = false;
      if (state.cafe.el.src && state.cafe.el.paused) {
        resumeDeck(state.cafe, FADE_IN_MS);
      } else if (!state.cafe.playing) {
        playTrack(state.cafe, 0, FADE_IN_MS);
      }
    }
    updateUI();
  }

  function roomIdNow() {
    return window.__PENDING_ROOM || window.__ACTIVE_ROOM || '';
  }
  function isChristmasRoomId(id) {
    return id === 'christmas' || id === 'xmas_duplex';
  }

  // ---------- 对外：圣诞房间单声道 BGM ----------
  // 进入圣诞小屋 / 圣诞双层小屋时，原音乐淡出暂停，只留圣诞歌单单轨轮循
  function enterChristmasRoom() {
    unlock();
    if (state.mode === 'xmas') {
      showPlayer();
      updateUI();
      return;
    }
    state.mode = 'xmas';
    state.albumOpen = false;
    showPlayer();
    if (state.cafe) setDeckLevel(state.cafe, 0, PAUSE_FADE_MS);
    if (state.farewell) setDeckLevel(state.farewell, 0, PAUSE_FADE_MS);
    later(function () {
      if (state.mode !== 'xmas') return;
      if (state.cafe) {
        state.cafe.playing = false;
        try { state.cafe.el.pause(); } catch (e) {}
      }
      if (state.farewell) {
        state.farewell.playing = false;
        try { state.farewell.el.pause(); } catch (e) {}
      }
      if (!state.christmas) return;
      state.christmas.pausedByUser = false;
      if (state.christmas.el.src && state.christmas.el.currentTime > 0 && !state.christmas.el.ended) {
        resumeDeck(state.christmas, FADE_IN_MS);
      } else {
        playTrack(state.christmas, 0, FADE_IN_MS);
      }
    }, PAUSE_FADE_MS + 40);
    updateUI();
  }

  function leaveChristmasRoom() {
    if (state.mode !== 'xmas') return;
    state.mode = 'cafe';
    if (state.christmas) {
      setDeckLevel(state.christmas, 0, PAUSE_FADE_MS);
      later(function () {
        if (state.mode !== 'xmas' && state.christmas) {
          state.christmas.playing = false;
          try { state.christmas.el.pause(); } catch (e) {}
        }
      }, PAUSE_FADE_MS + 40);
    }
    if (state.cafe) {
      state.cafe.pausedByUser = false;
      if (state.cafe.el.src) resumeDeck(state.cafe, FADE_IN_MS);
      else playTrack(state.cafe, 0, FADE_IN_MS);
    }
    updateUI();
  }

  // 房间切换入口：switchToRoom 一开始就调用，避免加载期间原音乐继续响
  function setRoom(roomId) {
    window.__PENDING_ROOM = roomId;
    if (isChristmasRoomId(roomId)) enterChristmasRoom();
    else if (state.mode === 'xmas') leaveChristmasRoom();
  }

  function togglePlay() {
    if (isLocked()) return;
    const deck = state.cafe;
    if (!deck) return;
    if (deck.playing) {
      deck.playing = false;
      deck.pausedByUser = true;
      setDeckLevel(deck, 0, PAUSE_FADE_MS);
      later(function () {
        if (!deck.playing) { try { deck.el.pause(); } catch (e) {} }
      }, PAUSE_FADE_MS);
    } else {
      deck.pausedByUser = false;
      if (deck.el.src && deck.el.currentTime > 0 && deck.el.currentTime < (deck.el.duration || Infinity)) {
        resumeDeck(deck, RESUME_FADE_MS);
      } else {
        playTrack(deck, deck.index, RESUME_FADE_MS);
      }
    }
    updateUI();
  }

  function nextTrack() {
    if (isNextLocked()) return;
    // 每个歌单只切自己的下一首，互不影响
    const deck = activeDeck();
    if (!deck || !state.initialized) return;
    clearDeckTimer(deck);
    deck.playing = false;
    deck.fadingOut = true;
    setDeckLevel(deck, 0, MANUAL_FADE_MS);
    later(function () {
      try { deck.el.pause(); } catch (e) {}
      playTrack(deck, deck.index + 1, MANUAL_FADE_MS);
    }, MANUAL_FADE_MS);
  }

  // ---------- 对外：进入 / 退出回忆相册 ----------
  function enterAlbum() {
    unlock();
    state.albumOpen = true;
    window.__PURR_CATS_PAUSED = true;
    if (window.CatAudio && typeof window.CatAudio.setMuted === 'function') window.CatAudio.setMuted(true);
    showPlayer();
    const u = cacheUI();
    if (u.panel) u.panel.classList.add('hidden');
    // 分手已完成：相册里不再切换任何歌曲，保持当前房间歌单继续播放
    const farewellDone = !!(window.PhotoAlbumData && window.PhotoAlbumData.isMemoryMode
      && !window.PhotoAlbumData.isMemoryMode());
    if (farewellDone) { updateUI(); return; }
    // 已经在回忆 / 分手歌单里：直接续播分手歌单
    if (state.mode === 'album' || state.mode === 'farewell') {
      state.mode = 'album';
      if (state.farewell) {
        if (state.farewell.playing) setDeckLevel(state.farewell, 1, CROSSFADE_MS);
        else if (state.farewell.el.src) resumeDeck(state.farewell, CROSSFADE_MS);
        else playTrack(state.farewell, 0, CROSSFADE_MS);
      }
      updateUI();
      return;
    }
    // 打开相册就播放分手歌单（无论当前在猫咖还是圣诞房）
    const fromXmas = state.mode === 'xmas';
    state.albumFrom = fromXmas ? 'xmas' : 'cafe';
    state.mode = 'album';
    state.cafePausedOnEnter = !!(state.cafe && (state.cafe.el.paused || !state.cafe.playing));
    if (state.farewell) {
      if (state.farewell.playing) setDeckLevel(state.farewell, 1, CROSSFADE_MS);
      else if (state.farewell.el.src) resumeDeck(state.farewell, CROSSFADE_MS);
      else playTrack(state.farewell, 0, CROSSFADE_MS);
    }
    const fadeDeck = fromXmas ? state.christmas : state.cafe;
    if (fadeDeck) {
      setDeckLevel(fadeDeck, 0, CROSSFADE_MS);
      later(function () {
        if (state.mode === 'album' && fadeDeck) {
          fadeDeck.playing = false;
          try { fadeDeck.el.pause(); } catch (e) {}
        }
      }, CROSSFADE_MS + 60);
    }
    updateUI();
  }

  function exitAlbum() {
    state.albumOpen = false;
    window.__PURR_CATS_PAUSED = false;
    if (window.CatAudio && typeof window.CatAudio.setMuted === 'function') window.CatAudio.setMuted(false);
    // 分手已完成 / 未切换歌单：保持当前歌单，无需恢复
    if (state.mode !== 'album') { updateUI(); return; }
    const backXmas = state.albumFrom === 'xmas' || isChristmasRoomId(roomIdNow());
    state.mode = backXmas ? 'xmas' : 'cafe';
    if (state.farewell) {
      setDeckLevel(state.farewell, 0, CROSSFADE_MS);
      later(function () {
        if (state.mode !== 'album' && state.farewell) {
          state.farewell.playing = false;
          try { state.farewell.el.pause(); } catch (e) {}
        }
      }, CROSSFADE_MS + 60);
    }
    if (backXmas) {
      if (state.christmas) {
        state.christmas.pausedByUser = false;
        if (state.christmas.el.src && state.christmas.el.currentTime > 0 && !state.christmas.el.ended) {
          resumeDeck(state.christmas, CROSSFADE_MS);
        } else {
          playTrack(state.christmas, 0, CROSSFADE_MS);
        }
      }
    } else if (!state.cafePausedOnEnter) {
      if (state.cafe && state.cafe.el.src) resumeDeck(state.cafe, CROSSFADE_MS);
      else playTrack(state.cafe, 0, CROSSFADE_MS);
    }
    updateUI();
  }

  // ---------- 对外：告别流程 ----------
  function enterFarewell() {
    unlock();
    state.mode = 'farewell';
    state.cafePausedOnEnter = !!(state.cafe && (state.cafe.el.paused || !state.cafe.playing));
    if (window.CatAudio && typeof window.CatAudio.setMuted === 'function') window.CatAudio.setMuted(true);
    window.__PURR_CATS_PAUSED = true;
    if (state.farewell) {
      if (state.farewell.playing) setDeckLevel(state.farewell, 1, CROSSFADE_MS);
      else if (state.farewell.el.src) resumeDeck(state.farewell, CROSSFADE_MS);
      else playTrack(state.farewell, 0, CROSSFADE_MS);
    }
    // 圣诞房间进入分手：圣诞歌单也要暂停，不能继续响
    if (state.christmas) {
      setDeckLevel(state.christmas, 0, CROSSFADE_MS);
      later(function () {
        if (state.mode !== 'xmas' && state.christmas) {
          state.christmas.playing = false;
          try { state.christmas.el.pause(); } catch (e) {}
        }
      }, CROSSFADE_MS + 60);
    }
    if (state.cafe) {
      setDeckLevel(state.cafe, 0, CROSSFADE_MS);
      later(function () {
        if (state.mode !== 'cafe' && state.cafe) {
          state.cafe.playing = false;
          try { state.cafe.el.pause(); } catch (e) {}
        }
      }, CROSSFADE_MS + 60);
    }
    updateUI();
  }

  function cancelFarewell() {
    // 人还在回忆相册里点「取消」：只退出分手流程，相册仍开着，分手歌单继续播
    if (state.albumOpen) {
      window.__PURR_CATS_PAUSED = true;
      state.mode = 'album';
      if (state.farewell) {
        if (state.farewell.playing) setDeckLevel(state.farewell, 1, 600);
        else if (state.farewell.el.src) resumeDeck(state.farewell, 600);
        else playTrack(state.farewell, 0, 600);
      }
      if (window.CatAudio && typeof window.CatAudio.setMuted === 'function') window.CatAudio.setMuted(true);
      showPlayer();
      updateUI();
      return;
    }
    // 圣诞房间：取消分手后回到圣诞歌单，绝不切到猫咖音乐
    if (isChristmasRoomId(roomIdNow())) {
      window.__PURR_CATS_PAUSED = !!state.albumOpen;
      state.mode = 'xmas';
      if (state.farewell) {
        setDeckLevel(state.farewell, 0, 800);
        later(function () {
          if (state.mode === 'xmas' && state.farewell) {
            state.farewell.playing = false;
            try { state.farewell.el.pause(); } catch (e) {}
          }
        }, 860);
      }
      if (state.christmas) {
        state.christmas.pausedByUser = false;
        if (state.christmas.el.src && state.christmas.el.currentTime > 0 && !state.christmas.el.ended) {
          resumeDeck(state.christmas, 900);
        } else {
          playTrack(state.christmas, 0, 900);
        }
      }
      if (window.CatAudio && typeof window.CatAudio.setMuted === 'function') {
        window.CatAudio.setMuted(!!state.albumOpen);
      }
      showPlayer();
      updateUI();
      return;
    }
    window.__PURR_CATS_PAUSED = !!state.albumOpen;
    if (state.albumOpen) {
      // 从回忆相册里点进的告别流程被取消：回到相册，分手音乐继续
      state.mode = 'album';
      if (state.farewell) setDeckLevel(state.farewell, 1, 600);
      if (window.CatAudio && typeof window.CatAudio.setMuted === 'function') window.CatAudio.setMuted(true);
      showPlayer();
    } else {
      state.mode = 'cafe';
      if (state.farewell) {
        setDeckLevel(state.farewell, 0, 800);
        later(function () {
          if (state.mode === 'cafe' && state.farewell) {
            state.farewell.playing = false;
            try { state.farewell.el.pause(); } catch (e) {}
          }
        }, 860);
      }
      if (!state.cafePausedOnEnter) {
        if (state.cafe && state.cafe.el.src) resumeDeck(state.cafe, 900);
        else playTrack(state.cafe, 0, 900);
      }
      if (window.CatAudio && typeof window.CatAudio.setMuted === 'function') window.CatAudio.setMuted(false);
      showPlayer();
    }
    updateUI();
  }

  // 告别尾声：白屏回到最初的标题界面，分手音乐 4.5s 渐弱并暂停
  function fadeOutToTitle() {
    state.mode = 'title';
    state.albumOpen = false;
    if (state.farewell) {
      setDeckLevel(state.farewell, 0, TITLE_FADE_MS);
      later(function () {
        if (state.mode === 'title' && state.farewell) {
          state.farewell.playing = false;
          state.farewell.index = 0;
          try { state.farewell.el.pause(); } catch (e) {}
        }
      }, TITLE_FADE_MS + 80);
    }
    if (state.cafe) {
      state.cafe.playing = false;
      try { state.cafe.el.pause(); } catch (e) {}
    }
    if (state.christmas) {
      setDeckLevel(state.christmas, 0, TITLE_FADE_MS);
      later(function () {
        if (state.mode === 'title' && state.christmas) {
          state.christmas.playing = false;
          state.christmas.index = 0;
          try { state.christmas.el.pause(); } catch (e) {}
        }
      }, TITLE_FADE_MS + 80);
    }
    hidePlayer();
    updateUI();
  }

  // 分手完成后重新进入猫咖：解冻猫猫，开始日常歌单；圣诞房间则继续圣诞歌单
  function finishFarewellEnter() {
    const xmasRoom = isChristmasRoomId(roomIdNow());
    window.__PURR_CATS_PAUSED = false;
    state.albumOpen = false;
    state.mode = xmasRoom ? 'xmas' : 'cafe';
    stopDeck(state.farewell);
    if (window.CatAudio && typeof window.CatAudio.setMuted === 'function') window.CatAudio.setMuted(false);
    showPlayer();
    if (xmasRoom) {
      if (state.cafe) {
        state.cafe.playing = false;
        try { state.cafe.el.pause(); } catch (e) {}
      }
      if (state.christmas) {
        state.christmas.pausedByUser = false;
        if (state.christmas.el.src && state.christmas.el.currentTime > 0 && !state.christmas.el.ended) {
          resumeDeck(state.christmas, FADE_IN_MS);
        } else {
          playTrack(state.christmas, 0, FADE_IN_MS);
        }
      }
    } else if (state.cafe) {
      state.cafe.pausedByUser = false;
      if (state.cafe.el.src && state.cafe.el.paused && state.cafe.el.currentTime > 0 && !state.cafe.el.ended) {
        resumeDeck(state.cafe, FADE_IN_MS);
      } else {
        playTrack(state.cafe, 0, FADE_IN_MS);
      }
    }
    updateUI();
  }

  // 回到标题（未分手时的普通刷新/退出）时静音
  function stopAll() {
    state.mode = 'boot';
    stopDeck(state.cafe);
    stopDeck(state.farewell);
    stopDeck(state.christmas);
    hidePlayer();
    updateUI();
  }

  // ---------- UI ----------
  let ui = null;
  function cacheUI() {
    if (ui) return ui;
    ui = {
      player: document.getElementById('music-player'),
      title: document.getElementById('mp-title'),
      sub: document.getElementById('mp-sub'),
      toggle: document.getElementById('mp-toggle'),
      next: document.getElementById('mp-next'),
      settingsBtn: document.getElementById('mp-settings'),
      panel: document.getElementById('music-settings'),
      close: document.getElementById('ms-close'),
      master: document.getElementById('ms-master'),
      masterVal: document.getElementById('ms-master-val'),
      music: document.getElementById('ms-music'),
      musicVal: document.getElementById('ms-music-val'),
      cat: document.getElementById('ms-cat'),
      catVal: document.getElementById('ms-cat-val'),
      progress: document.getElementById('mp-progress-fill')
    };
    return ui;
  }

  function showPlayer() {
    const u = cacheUI();
    if (u.player) u.player.classList.remove('hidden');
  }
  function hidePlayer() {
    const u = cacheUI();
    if (u.player) u.player.classList.add('hidden');
    if (u.panel) u.panel.classList.add('hidden');
  }

  function updateUI() {
    applyVolumes();
    const u = cacheUI();
    const deck = activeDeck();
    if (!deck) return;
    const list = deckList(deck);
    const locked = isLocked();
    if (u.player) {
      u.player.classList.toggle('mp-locked', locked);
      u.player.classList.toggle('mp-album', state.mode === 'album' || state.mode === 'farewell');
    }
    if (u.toggle) {
      const playing = deck.playing && !deck.el.paused;
      u.toggle.textContent = playing ? '⏸' : '▶';
      u.toggle.disabled = locked;
      u.toggle.classList.toggle('is-playing', playing);
      u.toggle.setAttribute('aria-label', playing ? '暂停' : '播放');
    }
    if (u.next) u.next.disabled = isNextLocked();
    if (u.title) u.title.textContent = deck.track ? deck.track.title : (state.mode === 'album' ? '回忆' : '猫咖音乐');
    if (u.sub) {
      let label = '猫咖歌单';
      if (state.mode === 'album') label = '回忆歌单';
      else if (state.mode === 'farewell') label = '分手歌单 · 循环播放';
      else if (state.mode === 'xmas') label = '圣诞歌单';
      else if (state.mode === 'title') label = '已暂停';
      u.sub.textContent = label + ' · ' + (deck.index + 1) + '/' + list.length;
    }
    syncSettingsUI();
    updateProgress(deck);
  }

  function updateProgress(deck) {
    const u = cacheUI();
    if (!u.progress || !deck || !deck.el) return;
    const dur = deck.el.duration;
    const cur = deck.el.currentTime;
    const pct = (isFinite(dur) && dur > 0) ? Math.max(0, Math.min(100, (cur / dur) * 100)) : 0;
    u.progress.style.width = pct.toFixed(2) + '%';
  }

  function syncSettingsUI() {
    const u = cacheUI();
    const map = [
      [u.master, u.masterVal, 'master'],
      [u.music, u.musicVal, 'music'],
      [u.cat, u.catVal, 'cat']
    ];
    map.forEach(function (row) {
      const input = row[0];
      const label = row[1];
      const key = row[2];
      if (input) input.value = String(state.settings[key]);
      if (label) label.textContent = String(state.settings[key]);
    });
  }

  function bindUI() {
    const u = cacheUI();
    if (!u.player) return;
    if (u.toggle) u.toggle.addEventListener('click', function (e) { e.stopPropagation(); togglePlay(); });
    if (u.next) u.next.addEventListener('click', function (e) { e.stopPropagation(); nextTrack(); });
    if (u.settingsBtn) u.settingsBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (u.panel) {
        u.panel.classList.toggle('hidden');
        syncSettingsUI();
      }
    });
    if (u.close) u.close.addEventListener('click', function (e) {
      e.stopPropagation();
      if (u.panel) u.panel.classList.add('hidden');
    });
    [['master', u.master, u.masterVal], ['music', u.music, u.musicVal], ['cat', u.cat, u.catVal]].forEach(function (row) {
      const key = row[0];
      const input = row[1];
      const label = row[2];
      if (!input) return;
      input.addEventListener('input', function () {
        const v = Math.max(0, Math.min(100, parseInt(input.value, 10) || 0));
        state.settings[key] = v;
        if (label) label.textContent = String(v);
        applyVolumes();
        saveSettings();
      });
    });
    // 点击播放器自身不穿透到 3D 场景
    ['pointerdown', 'pointerup', 'touchstart', 'click'].forEach(function (ev) {
      u.player.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
    });
  }

  // ---------- 初始化 ----------
  loadSettings();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { cacheUI(); bindUI(); syncSettingsUI(); });
  } else {
    cacheUI();
    bindUI();
    syncSettingsUI();
  }
  applyVolumes();

  return {
    startCafe: startCafe,
    setRoom: setRoom,
    enterAlbum: enterAlbum,
    exitAlbum: exitAlbum,
    enterFarewell: enterFarewell,
    cancelFarewell: cancelFarewell,
    fadeOutToTitle: fadeOutToTitle,
    finishFarewellEnter: finishFarewellEnter,
    stopAll: stopAll,
    togglePlay: togglePlay,
    nextTrack: nextTrack,
    setVolume: function (key, value) {
      if (key !== 'master' && key !== 'music' && key !== 'cat') return;
      state.settings[key] = Math.max(0, Math.min(100, Math.round(value)));
      applyVolumes();
      saveSettings();
      syncSettingsUI();
    },
    getSettings: function () { return Object.assign({}, state.settings); },
    getMode: function () { return state.mode; }
  };
})();
