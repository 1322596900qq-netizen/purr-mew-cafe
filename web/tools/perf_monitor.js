/**
 * Purr Mew Cafe 性能诊断、卡死探测器、时间加速与音频监测工具
 * 用法：
 *   URL 参数：
 *     ?speed=1|5|20|100          时间加速倍率（同步设置 window.__timeScale）
 *     ?mute=meow|bgm|all         音频屏蔽开关（用于音频专项隔离验证）
 *     ?quality=low|medium|high   画质档位
 *     ?seed=123                  可播种确定性 PRNG
 *     ?debug=cat                 猫咪 AI 状态机浮层与 JSONL 日志
 *     ?perf=1                    显示实时性能迷你 HUD
 */
(function () {
  'use strict';
  if (window.__PerfMonitor) return;

  const params = new URLSearchParams(location.search || '');
  const rawSpeed = parseFloat(params.get('speed') || '1');
  const initialSpeed = (isFinite(rawSpeed) && rawSpeed > 0) ? Math.min(100, rawSpeed) : 1;
  const muteMode = (params.get('mute') || '').toLowerCase(); // '' | 'meow' | 'bgm' | 'all'
  const qualityParam = (params.get('quality') || '').toLowerCase();
  const seedParam = params.get('seed');
  const debugCatParam = (params.get('debug') || '').toLowerCase().includes('cat');
  const showPerfHud = params.get('perf') === '1';

  // ------------------------------------------------------------------
  // 1. 可播种确定性 PRNG（?seed=123）
  // ------------------------------------------------------------------
  const origRandom = Math.random;
  let prngState = 0;
  let prngSeed = null;
  function setSeed(seed) {
    if (seed === null || seed === undefined || seed === '') {
      prngSeed = null;
      Math.random = origRandom;
      return;
    }
    let s = (typeof seed === 'number') ? (seed | 0) : 0;
    if (typeof seed === 'string') {
      const n = Number(seed);
      if (isFinite(n)) s = n | 0;
      else {
        for (let i = 0; i < seed.length; i++) s = ((s * 31) + seed.charCodeAt(i)) | 0;
      }
    }
    prngSeed = s >>> 0;
    prngState = prngSeed || 0x9e3779b9;
    // Mulberry32: fast, high-quality 32-bit PRNG
    Math.random = function () {
      let t = (prngState += 0x6D2B79F5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  if (seedParam !== null && seedParam !== '') setSeed(seedParam);

  // ------------------------------------------------------------------
  // 2. 全局时间加速 & 静音开关
  // ------------------------------------------------------------------
  window.__timeScale = initialSpeed;
  window.__muteMode = muteMode;
  if (qualityParam === 'low' || qualityParam === 'medium' || qualityParam === 'high') {
    window.__qualityTier = qualityParam;
  }
  window.__debugCat = debugCatParam;

  // ------------------------------------------------------------------
  // 3. 埋点环形缓冲 & 异常记录
  // ------------------------------------------------------------------
  const MARK_RING_MAX = 64;
  const markRing = [];
  let currentPhase = 'boot';
  function mark(name, detail) {
    currentPhase = name;
    markRing.push({
      t: +(performance.now()).toFixed(1),
      name: String(name),
      detail: detail || ''
    });
    if (markRing.length > MARK_RING_MAX) markRing.shift();
    try { performance.mark('pm:' + name); } catch (e) {}
  }

  const errors = [];
  window.addEventListener('error', function (ev) {
    errors.push({
      t: +performance.now().toFixed(1),
      type: 'error',
      message: ev.message || String(ev.error || 'unknown'),
      file: ev.filename || '',
      line: ev.lineno || 0,
      col: ev.colno || 0,
      phase: currentPhase
    });
    if (errors.length > 200) errors.shift();
  });
  window.addEventListener('unhandledrejection', function (ev) {
    const r = ev.reason;
    errors.push({
      t: +performance.now().toFixed(1),
      type: 'rejection',
      message: (r && r.message) ? r.message : String(r),
      phase: currentPhase
    });
    if (errors.length > 200) errors.shift();
  });

  // ------------------------------------------------------------------
  // 4. 音频专项埋点（new Audio / AudioContext / 并发播放 / 解码耗时）
  // ------------------------------------------------------------------
  const audioStats = {
    audioElementsCreated: 0,
    audioContextsCreated: 0,
    audioPlayAttempts: 0,
    audioPlayBlocked: 0,
    concurrentHtmlPlaying: 0,
    maxConcurrentHtmlPlaying: 0,
    webAudioSourcesStarted: 0,
    concurrentWebAudioPlaying: 0,
    maxConcurrentWebAudioPlaying: 0,
    decodeCalls: 0,
    decodeTotalMs: 0,
    decodeMaxMs: 0,
    decodeSamples: [],
    meowCalls: 0,
    meowDropped: 0,
    meowErrors: 0
  };

  const activeHtmlEls = new WeakSet();
  function trackHtmlEl(el) {
    if (!el || activeHtmlEls.has(el)) return;
    activeHtmlEls.add(el);
    let counting = false;
    const dec = function () {
      if (counting) {
        counting = false;
        audioStats.concurrentHtmlPlaying = Math.max(0, audioStats.concurrentHtmlPlaying - 1);
      }
    };
    el.addEventListener('playing', function () {
      if (!counting) {
        counting = true;
        audioStats.concurrentHtmlPlaying++;
        if (audioStats.concurrentHtmlPlaying > audioStats.maxConcurrentHtmlPlaying) {
          audioStats.maxConcurrentHtmlPlaying = audioStats.concurrentHtmlPlaying;
        }
      }
    });
    el.addEventListener('ended', dec);
    el.addEventListener('pause', dec);
    el.addEventListener('error', dec);
  }

  if (typeof window.Audio === 'function') {
    const OrigAudio = window.Audio;
    window.Audio = function (src) {
      audioStats.audioElementsCreated++;
      const el = new OrigAudio(src);
      trackHtmlEl(el);
      return el;
    };
    window.Audio.prototype = OrigAudio.prototype;
  }

  if (typeof HTMLMediaElement !== 'undefined' && HTMLMediaElement.prototype && HTMLMediaElement.prototype.play) {
    const origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      audioStats.audioPlayAttempts++;
      trackHtmlEl(this);
      const srcStr = String(this.src || '');
      const isMeow = /meow|coco1|audio\/wav/i.test(srcStr);
      const isBgm = /audio\/mpeg|\.mp3/i.test(srcStr) || (!isMeow && this.tagName === 'AUDIO');
      if (window.__muteMode === 'all' ||
         (window.__muteMode === 'meow' && isMeow) ||
         (window.__muteMode === 'bgm' && isBgm)) {
        audioStats.audioPlayBlocked++;
        return Promise.resolve();
      }
      return origPlay.apply(this, arguments);
    };
  }

  const OrigAC = window.AudioContext || window.webkitAudioContext;
  if (typeof OrigAC === 'function') {
    const WrappedAC = function () {
      audioStats.audioContextsCreated++;
      const ctx = new OrigAC();
      if (typeof ctx.decodeAudioData === 'function') {
        const origDecode = ctx.decodeAudioData.bind(ctx);
        ctx.decodeAudioData = function (buf, ok, err) {
          const t0 = performance.now();
          audioStats.decodeCalls++;
          const finish = function () {
            const dt = performance.now() - t0;
            audioStats.decodeTotalMs += dt;
            if (dt > audioStats.decodeMaxMs) audioStats.decodeMaxMs = dt;
            if (audioStats.decodeSamples.length < 64) audioStats.decodeSamples.push(+dt.toFixed(2));
          };
          const res = origDecode(buf,
            function (decoded) { finish(); if (ok) ok(decoded); },
            function (e) { finish(); if (err) err(e); }
          );
          if (res && typeof res.then === 'function') {
            return res.then(function (d) { finish(); return d; }, function (e) { finish(); throw e; });
          }
          return res;
        };
      }
      return ctx;
    };
    WrappedAC.prototype = OrigAC.prototype;
    window.AudioContext = WrappedAC;
    if (window.webkitAudioContext) window.webkitAudioContext = WrappedAC;
  }

  // ------------------------------------------------------------------
  // 5. 帧耗时分布、JS vs Render 时间、心跳看门狗、LongTask、内存与 renderer.info
  // ------------------------------------------------------------------
  const frameTimes = [];
  const jsTimes = [];
  const renderTimes = [];
  const FRAME_BUF_MAX = 3600;
  let lastRafTs = performance.now();
  let lastCompletedFrameTs = performance.now();
  let totalFrames = 0;
  let renderedFrames = 0;
  let lastRenderedFrameCount = 0;
  let lastRenderWatchTs = performance.now();
  let rendererRef = null;

  const hangs = [];
  const longTasks = [];
  const timeline = []; // every 5s snapshots

  // LongTask Observer (> 50ms)
  if (typeof PerformanceObserver === 'function') {
    try {
      const po = new PerformanceObserver(function (list) {
        const entries = list.getEntries();
        for (let i = 0; i < entries.length; i++) {
          const e = entries[i];
          if (e.duration >= 50) {
            longTasks.push({
              start: +e.startTime.toFixed(1),
              duration: +e.duration.toFixed(1),
              name: e.name || 'self',
              phase: currentPhase
            });
            if (longTasks.length > 300) longTasks.shift();
          }
        }
      });
      po.observe({ entryTypes: ['longtask'] });
    } catch (e) {}
  }

  // 监控 rAF 心跳 + 真实渲染完成心跳
  const origRAF = window.requestAnimationFrame.bind(window);
  let rafInFlight = false;
  function monitorRafTick(now) {
    const dt = now - lastRafTs;
    lastRafTs = now;
    if (totalFrames > 0 && dt > 0 && dt < 60000) {
      frameTimes.push(dt);
      if (frameTimes.length > FRAME_BUF_MAX) frameTimes.shift();
    }
    totalFrames++;
    lastCompletedFrameTs = now;
    if (dt >= 2000 && totalFrames > 3) {
      hangs.push({
        t: +now.toFixed(1),
        kind: 'raf_gap',
        gapMs: +dt.toFixed(1),
        phase: currentPhase,
        recentMarks: markRing.slice(-8),
        recentErrors: errors.slice(-5)
      });
    }
    origRAF(monitorRafTick);
  }
  origRAF(monitorRafTick);

  // 心跳看门狗（每 500ms 检查 rAF 与渲染是否停摆 > 2000ms）
  let watchdogHangActive = false;
  let renderStallActive = false;
  setInterval(function () {
    const now = performance.now();
    const rafGap = now - lastCompletedFrameTs;
    if (rafGap > 2000 && !watchdogHangActive) {
      watchdogHangActive = true;
      hangs.push({
        t: +now.toFixed(1),
        kind: 'watchdog_raf_stall',
        gapMs: +rafGap.toFixed(1),
        phase: currentPhase,
        recentMarks: markRing.slice(-8),
        recentErrors: errors.slice(-5)
      });
    } else if (rafGap <= 1000) {
      watchdogHangActive = false;
    }

    // 同时检测“rAF 还在跑，但因主循环抛异常导致 renderer.render 连续 >2s 零渲染”的假死！
    if (window.__V90_READY && !window._stressMuteRender && rendererRef) {
      if (renderedFrames === lastRenderedFrameCount) {
        const rg = now - lastRenderWatchTs;
        if (rg > 2000 && !renderStallActive) {
          renderStallActive = true;
          hangs.push({
            t: +now.toFixed(1),
            kind: 'render_loop_frozen',
            gapMs: +rg.toFixed(1),
            phase: currentPhase,
            recentMarks: markRing.slice(-8),
            recentErrors: errors.slice(-5)
          });
        }
      } else {
        lastRenderedFrameCount = renderedFrames;
        lastRenderWatchTs = now;
        renderStallActive = false;
      }
    } else {
      lastRenderWatchTs = now;
      lastRenderedFrameCount = renderedFrames;
    }
  }, 500);

  function sampleMetrics() {
    const mem = (performance && performance.memory) ? {
      usedMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(2),
      totalMB: +(performance.memory.totalJSHeapSize / 1048576).toFixed(2),
      limitMB: +(performance.memory.jsHeapSizeLimit / 1048576).toFixed(2)
    } : null;
    let info = null;
    if (rendererRef && rendererRef.info) {
      const ri = rendererRef.info;
      info = {
        calls: ri.render ? ri.render.calls : 0,
        triangles: ri.render ? ri.render.triangles : 0,
        geometries: ri.memory ? ri.memory.geometries : 0,
        textures: ri.memory ? ri.memory.textures : 0,
        programs: Array.isArray(ri.programs) ? ri.programs.length : 0
      };
    }
    const snap = {
      t: +(performance.now() / 1000).toFixed(2),
      room: window.__ACTIVE_ROOM || '',
      frames: totalFrames,
      renderedFrames: renderedFrames,
      mem: mem,
      gpu: info,
      hangs: hangs.length,
      errors: errors.length
    };
    timeline.push(snap);
    if (timeline.length > 600) timeline.shift();
    return snap;
  }
  setInterval(sampleMetrics, 5000);

  // 自动挂钩 THREE.WebGLRenderer 构造函数与实例 render 方法（Three.js r128 的 render 为实例属性而非 prototype）
  function wrapRendererInstance(inst) {
    if (!inst || inst.__pmWrapped) return;
    inst.__pmWrapped = true;
    rendererRef = inst;
    if (typeof inst.render === 'function') {
      const origRender = inst.render.bind(inst);
      inst.render = function () {
        rendererRef = inst;
        const t0 = performance.now();
        const res = origRender.apply(inst, arguments);
        const dt = performance.now() - t0;
        renderTimes.push(dt);
        if (renderTimes.length > FRAME_BUF_MAX) renderTimes.shift();
        renderedFrames++;
        return res;
      };
    }
  }

  function wrapWRClass(OrigWR) {
    if (!OrigWR || OrigWR.__pmWrappedClass) return OrigWR;
    const WrappedWR = function () {
      const inst = new (Function.prototype.bind.apply(OrigWR, [null].concat(Array.prototype.slice.call(arguments))))();
      wrapRendererInstance(inst);
      return inst;
    };
    WrappedWR.prototype = OrigWR.prototype;
    WrappedWR.__pmWrappedClass = true;
    try { Object.setPrototypeOf(WrappedWR, OrigWR); } catch (e) {}
    return WrappedWR;
  }

  function hookThreeRenderer() {
    if (!window.THREE) return;
    if (window.THREE.WebGLRenderer && !window.THREE.WebGLRenderer.__pmWrappedClass) {
      window.THREE.WebGLRenderer = wrapWRClass(window.THREE.WebGLRenderer);
      return;
    }
    if (!window.THREE.__pmWRPropHooked) {
      window.THREE.__pmWRPropHooked = true;
      let _wrVal = window.THREE.WebGLRenderer;
      try {
        Object.defineProperty(window.THREE, 'WebGLRenderer', {
          configurable: true,
          enumerable: true,
          get: function () { return _wrVal; },
          set: function (v) { _wrVal = wrapWRClass(v); }
        });
      } catch (e) {}
    }
  }

  // 通过 Object.defineProperty 拦截 window.THREE 赋值，并在内部拦截 WebGLRenderer 属性定义
  let _threeVal = window.THREE;
  if (_threeVal) {
    hookThreeRenderer();
  } else {
    try {
      Object.defineProperty(window, 'THREE', {
        configurable: true,
        enumerable: true,
        get: function () { return _threeVal; },
        set: function (v) {
          _threeVal = v;
          if (v && typeof v === 'object') hookThreeRenderer();
        }
      });
    } catch (e) {}
  }
  // 兜底定时器（若某些打包形式跳过 setter）
  const _pmThreePoll = setInterval(function () {
    if (window.THREE && window.THREE.WebGLRenderer) {
      hookThreeRenderer();
      if (window.THREE.WebGLRenderer.__pmWrappedClass) clearInterval(_pmThreePoll);
    }
  }, 15);
  setTimeout(function () { clearInterval(_pmThreePoll); }, 15000);

  function percentile(arr, p) {
    if (!arr.length) return 0;
    const copy = arr.slice().sort(function (a, b) { return a - b; });
    const idx = Math.min(copy.length - 1, Math.max(0, Math.floor((p / 100) * copy.length)));
    return +copy[idx].toFixed(2);
  }
  function mean(arr) {
    if (!arr.length) return 0;
    let s = 0;
    for (let i = 0; i < arr.length; i++) s += arr[i];
    return +(s / arr.length).toFixed(2);
  }

  function recordJsTime(ms) {
    jsTimes.push(ms);
    if (jsTimes.length > FRAME_BUF_MAX) jsTimes.shift();
  }

  function resetWindow() {
    frameTimes.length = 0;
    jsTimes.length = 0;
    renderTimes.length = 0;
    hangs.length = 0;
    longTasks.length = 0;
    timeline.length = 0;
    errors.length = 0;
    lastRenderedFrameCount = renderedFrames;
    lastRenderWatchTs = performance.now();
    renderStallActive = false;
    watchdogHangActive = false;
    sampleMetrics();
  }

  function getReport() {
    const snap = sampleMetrics();
    const peakMem = timeline.reduce(function (mx, s) {
      return (s.mem && s.mem.usedMB > mx) ? s.mem.usedMB : mx;
    }, snap.mem ? snap.mem.usedMB : 0);
    const maxCalls = timeline.reduce(function (mx, s) {
      return (s.gpu && s.gpu.calls > mx) ? s.gpu.calls : mx;
    }, snap.gpu ? snap.gpu.calls : 0);
    const maxTex = timeline.reduce(function (mx, s) {
      return (s.gpu && s.gpu.textures > mx) ? s.gpu.textures : mx;
    }, snap.gpu ? snap.gpu.textures : 0);
    const maxGeo = timeline.reduce(function (mx, s) {
      return (s.gpu && s.gpu.geometries > mx) ? s.gpu.geometries : mx;
    }, snap.gpu ? snap.gpu.geometries : 0);
    const avgFrame = mean(frameTimes);
    return {
      timeScale: window.__timeScale,
      muteMode: window.__muteMode,
      qualityTier: window.__qualityTier || 'default',
      seed: prngSeed,
      frames: frameTimes.length,
      renderedFrames: renderedFrames,
      fpsAvg: avgFrame > 0 ? +(1000 / avgFrame).toFixed(1) : 0,
      frameMs: {
        avg: avgFrame,
        p50: percentile(frameTimes, 50),
        p95: percentile(frameTimes, 95),
        p99: percentile(frameTimes, 99),
        max: frameTimes.length ? +Math.max.apply(null, frameTimes).toFixed(2) : 0
      },
      jsMs: {
        avg: mean(jsTimes),
        p95: percentile(jsTimes, 95)
      },
      renderMs: {
        avg: mean(renderTimes),
        p50: percentile(renderTimes, 50),
        p95: percentile(renderTimes, 95),
        p99: percentile(renderTimes, 99)
      },
      memory: {
        currentMB: snap.mem ? snap.mem.usedMB : 0,
        peakMB: +peakMem.toFixed(2)
      },
      gpu: {
        current: snap.gpu,
        maxCalls: maxCalls,
        maxTextures: maxTex,
        maxGeometries: maxGeo
      },
      hangCount: hangs.length,
      hangs: hangs.slice(0, 20),
      longTaskCount: longTasks.length,
      longTaskMaxMs: longTasks.length ? Math.max.apply(null, longTasks.map(function (l) { return l.duration; })) : 0,
      longTasksTop: longTasks.slice().sort(function (a, b) { return b.duration - a.duration; }).slice(0, 10),
      errorCount: errors.length,
      errors: errors.slice(0, 20),
      audio: Object.assign({}, audioStats),
      timeline: timeline.slice()
    };
  }

  // 可选实时性能 HUD (?perf=1)
  if (showPerfHud) {
    window.addEventListener('DOMContentLoaded', function () {
      const box = document.createElement('div');
      box.id = 'pm-perf-hud';
      box.style.cssText = 'position:fixed;left:6px;bottom:82px;z-index:99999;background:rgba(12,12,18,0.82);color:#9ef8b5;font:11px/1.4 monospace;padding:6px 8px;border-radius:8px;pointer-events:none;white-space:pre;border:1px solid rgba(158,248,181,0.35);';
      document.body.appendChild(box);
      setInterval(function () {
        const r = getReport();
        const g = r.gpu.current || {};
        box.textContent =
          'FPS ' + r.fpsAvg + ' | P95 ' + r.frameMs.p95 + 'ms (ren ' + r.renderMs.p95 + 'ms)\n' +
          'DC ' + (g.calls || 0) + ' | Tri ' + (g.triangles || 0) + ' | Tex ' + (g.textures || 0) + ' | Geo ' + (g.geometries || 0) + '\n' +
          'Mem ' + r.memory.currentMB + 'MB | Hang ' + r.hangCount + ' | Err ' + r.errorCount + ' | x' + r.timeScale;
      }, 600);
    });
  }

  window.__PerfMonitor = {
    mark: mark,
    recordJsTime: recordJsTime,
    sampleMetrics: sampleMetrics,
    resetWindow: resetWindow,
    getReport: getReport,
    audioStats: audioStats,
    setSeed: setSeed,
    getErrors: function () { return errors.slice(); },
    setTimeScale: function (s) {
      const n = Number(s);
      if (isFinite(n) && n > 0) window.__timeScale = Math.min(100, n);
    },
    attachRenderer: function (r) { wrapRendererInstance(r); }
  };
})();
