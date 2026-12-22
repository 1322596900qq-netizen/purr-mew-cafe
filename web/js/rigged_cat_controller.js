/**
 * 混元3D 长毛金渐层 v2 · 18骨骼真关节 + 高清五官UV投射 + 5层动态绒毛壳层 (Plan C / Plan A 一键切换)
 * - 100% 原生 Three.js MeshStandardMaterial (skinning: true)，零自定义GLSL，安卓手机端满帧稳定运行
 */
window.RiggedCatController = (function () {
  'use strict';

  function decodeBase64ToBytes(b64) {
    const binStr = atob(b64);
    const len = binStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return bytes;
  }

  function damp(cur, target, lambda, dt) {
    return cur + (target - cur) * (1 - Math.exp(-lambda * dt));
  }

  function dampAngle(cur, target, lambda, dt) {
    let diff = ((target - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return cur + diff * (1 - Math.exp(-lambda * dt));
  }

  // 程序生成 256x256 无缝细密毛丝 Alpha 噪点贴图（供 Shell Fur 壳层使用）
  function createFurAlphaTexture() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    let seed = 2026;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }

    // 极细密顺滑绒毛丝（无粗糙圆块，手机上呈现柔光丝绒蓬松边）
    for (let i = 0; i < 18000; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const r = 0.55 + rand() * 0.95;
      const val = Math.floor(120 + rand() * 135);
      ctx.fillStyle = 'rgb(' + val + ',' + val + ',' + val + ')';
      ctx.fillRect(cx, cy, r, r * 1.4);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  // 轻量 WebAudio 单例总线 + 预解码 BufferSource 池（彻底消除 HTMLAudioElement 解码卡顿与 ReferenceError 假死）
  let audioCtx = null;
  let audioUnlocked = false;
  function unlockAudio() {
    audioUnlocked = true;
    if (audioCtx && audioCtx.state === 'suspended') {
      try { audioCtx.resume().catch(function () {}); } catch (e) {}
    }
    preloadAllMeows();
  }
  if (typeof window !== 'undefined') {
    ['pointerdown', 'touchstart', 'keydown', 'click'].forEach(function (ev) {
      window.addEventListener(ev, unlockAudio, { once: true, passive: true, capture: true });
    });
  }

  function isAudioMutedFor(kind) {
    const mm = window.__muteMode || '';
    if (mm === 'all') return true;
    if (kind === 'meow' && mm === 'meow') return true;
    return false;
  }

  function getAudioCtx(allowCreate) {
    if (window._stressMuteRender || isAudioMutedFor('meow')) return null;
    try {
      if (!audioCtx && allowCreate !== false) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) audioCtx = new AC();
      }
      if (!audioCtx) return null;
      if (audioCtx.state === 'suspended') {
        if (audioUnlocked) {
          try { audioCtx.resume().catch(function () {}); } catch (e) {}
        } else {
          return null;
        }
      }
      return audioCtx.state === 'running' ? audioCtx : null;
    } catch (e) {
      return null;
    }
  }

  // v10.10.0：所有猫叫 / 呼噜 / 咀嚼 / 抓挠统一走一个音量总线，便于音量设置与静音
  let catBusNode = null;
  let catVolume = 1;
  let catMuted = false;
  function catOutput(ctx) {
    if (!catBusNode && ctx) {
      catBusNode = ctx.createGain();
      catBusNode.gain.value = catMuted ? 0 : catVolume;
      catBusNode.connect(ctx.destination);
    }
    return catBusNode;
  }
  function applyCatGain() {
    if (!catBusNode || !audioCtx) return;
    try {
      catBusNode.gain.setTargetAtTime(catMuted ? 0 : catVolume, audioCtx.currentTime, 0.03);
    } catch (e) {
      catBusNode.gain.value = catMuted ? 0 : catVolume;
    }
  }

  // 并发策略与预解码池：同一只猫不叠加，全局猫叫并发上限 2，全局合成 SFX 上限 4
  const MAX_CONCURRENT_MEOWS = 2;
  const MAX_CONCURRENT_SFX = 4;
  let activeMeowCount = 0;
  let activeSfxCount = 0;

  // v11.7：真实猫叫采样。coco 只用自己那一条，其余三只共用四条轮询
  const MEOW_COMMON = [
    'audio/meows/meow1.wav',
    'audio/meows/meow2.wav',
    'audio/meows/meow3.wav',
    'audio/meows/meow4.wav'
  ];
  const MEOW_COCO = ['audio/meows/meow3.wav'];
  const meowBusy = Object.create(null);
  const meowBusyTimer = Object.create(null);
  const meowBuffers = Object.create(null);
  const meowLoading = Object.create(null);
  let meowCursor = 0;
  let scratchNoiseBuffer = null;

  function dataUrlToArrayBuffer(dataUrl) {
    const comma = dataUrl.indexOf(',');
    if (comma < 0) return null;
    const bin = atob(dataUrl.slice(comma + 1));
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer;
  }

  function decodeMeowSrc(src) {
    if (!src) return Promise.resolve(null);
    if (meowBuffers[src]) return Promise.resolve(meowBuffers[src]);
    if (meowLoading[src]) return meowLoading[src];
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.resolve(null);
    if (!audioCtx) {
      try { audioCtx = new AC(); } catch (e) { return Promise.resolve(null); }
    }
    const ctx = audioCtx;
    const loadArrBuf = function () {
      if (src.indexOf('data:') === 0) {
        return Promise.resolve(dataUrlToArrayBuffer(src));
      }
      return fetch(src).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      });
    };
    meowLoading[src] = loadArrBuf()
      .then(function (ab) {
        if (!ab) return null;
        return new Promise(function (resolve, reject) {
          const p = ctx.decodeAudioData(ab, resolve, reject);
          if (p && typeof p.then === 'function') p.then(resolve, reject);
        });
      })
      .then(function (audioBuf) {
        if (audioBuf) meowBuffers[src] = audioBuf;
        delete meowLoading[src];
        return audioBuf || null;
      })
      .catch(function () {
        delete meowLoading[src];
        return null;
      });
    return meowLoading[src];
  }

  let preloadedMeows = false;
  function preloadAllMeows() {
    if (preloadedMeows || isAudioMutedFor('meow')) return;
    preloadedMeows = true;
    const all = MEOW_COCO.concat(MEOW_COMMON);
    all.forEach(function (src, i) {
      setTimeout(function () { decodeMeowSrc(src); }, 60 + i * 80);
    });
  }
  if (typeof window !== 'undefined') {
    setTimeout(preloadAllMeows, 400);
  }

  function releaseMeowLock(key) {
    if (meowBusyTimer[key]) {
      clearTimeout(meowBusyTimer[key]);
      delete meowBusyTimer[key];
    }
    if (meowBusy[key]) {
      meowBusy[key] = false;
      activeMeowCount = Math.max(0, activeMeowCount - 1);
      if (window.__PerfMonitor && window.__PerfMonitor.audioStats) {
        window.__PerfMonitor.audioStats.concurrentWebAudioPlaying = Math.max(0, activeMeowCount + activeSfxCount);
      }
    }
  }

  function playMeowSynth() {
    const ctx = getAudioCtx();
    if (!ctx || activeSfxCount >= MAX_CONCURRENT_SFX) return false;
    activeSfxCount++;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(600, now + 0.36);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.Q.value = 2.2;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(catOutput(ctx));
    osc.onended = function () {
      activeSfxCount = Math.max(0, activeSfxCount - 1);
      try { osc.disconnect(); filter.disconnect(); gain.disconnect(); } catch (e) {}
    };
    osc.start(now);
    osc.stop(now + 0.44);
    return true;
  }

  window.CatAudio = {
    setVolume: function (v) {
      catVolume = Math.max(0, Math.min(1, typeof v === 'number' ? v : 1));
      applyCatGain();
    },
    getVolume: function () { return catVolume; },
    setMuted: function (m) {
      catMuted = !!m;
      applyCatGain();
    },
    isMuted: function () { return catMuted; },
    getAudioContext: function () { return audioCtx; },
    preloadMeows: preloadAllMeows,
    getStats: function () {
      return {
        decodedCount: Object.keys(meowBuffers).length,
        activeMeowCount: activeMeowCount,
        activeSfxCount: activeSfxCount,
        maxConcurrentMeows: MAX_CONCURRENT_MEOWS,
        maxConcurrentSfx: MAX_CONCURRENT_SFX
      };
    },
    playMeow: function (catKey) {
      const pmAudio = window.__PerfMonitor && window.__PerfMonitor.audioStats;
      if (pmAudio) pmAudio.meowCalls++;
      if (catMuted || catVolume <= 0 || isAudioMutedFor('meow') || window._stressMuteRender) {
        if (pmAudio) pmAudio.meowDropped++;
        return false;
      }
      const key = catKey || 'common';
      if (meowBusy[key] || activeMeowCount >= MAX_CONCURRENT_MEOWS) {
        if (pmAudio) pmAudio.meowDropped++;
        return false;
      }
      const isCoco = (key === 'coco');
      const pool = isCoco ? MEOW_COCO : MEOW_COMMON;
      let src;
      if (isCoco) {
        src = pool[0];
      } else {
        src = pool[meowCursor % pool.length];
        meowCursor = (meowCursor + 1) % pool.length;
      }

      const ctx = getAudioCtx();
      if (!ctx) {
        decodeMeowSrc(src);
        if (pmAudio) pmAudio.meowDropped++;
        return false;
      }

      const buf = meowBuffers[src];
      if (!buf) {
        decodeMeowSrc(src);
        return playMeowSynth();
      }

      try {
        const source = ctx.createBufferSource();
        source.buffer = buf;
        const gain = ctx.createGain();
        gain.gain.value = 0.95;
        source.connect(gain);
        gain.connect(catOutput(ctx));

        meowBusy[key] = true;
        activeMeowCount++;
        if (pmAudio) {
          pmAudio.webAudioSourcesStarted++;
          pmAudio.concurrentWebAudioPlaying = activeMeowCount + activeSfxCount;
          if (pmAudio.concurrentWebAudioPlaying > pmAudio.maxConcurrentWebAudioPlaying) {
            pmAudio.maxConcurrentWebAudioPlaying = pmAudio.concurrentWebAudioPlaying;
          }
        }
        const durMs = Math.max(400, Math.min(4000, Math.ceil((buf.duration || 0.8) * 1000) + 180));
        let released = false;
        const done = function () {
          if (released) return;
          released = true;
          releaseMeowLock(key);
          try { source.disconnect(); gain.disconnect(); } catch (e) {}
        };
        source.onended = done;
        meowBusyTimer[key] = setTimeout(done, durMs);
        source.start(0);
        return true;
      } catch (e) {
        releaseMeowLock(key);
        if (pmAudio) pmAudio.meowErrors++;
        return false;
      }
    }
  };

  function playPurr() {
    const ctx = getAudioCtx();
    if (!ctx || catMuted || catVolume <= 0 || activeSfxCount >= MAX_CONCURRENT_SFX) return;
    activeSfxCount++;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(28, now);
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(24, now);
    lfoGain.gain.setValueAtTime(0.04, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.07, now + 0.15);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.75);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    osc.connect(gain);
    gain.connect(catOutput(ctx));
    osc.onended = function () {
      activeSfxCount = Math.max(0, activeSfxCount - 1);
      try { osc.disconnect(); lfo.disconnect(); lfoGain.disconnect(); gain.disconnect(); } catch (e) {}
    };
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 1.08);
    lfo.stop(now + 1.08);
  }

  function playBurpSound() {
    const ctx = getAudioCtx();
    if (!ctx || catMuted || catVolume <= 0 || activeSfxCount >= MAX_CONCURRENT_SFX) return;
    activeSfxCount++;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now + 0.02);
    osc.frequency.exponentialRampToValueAtTime(490, now + 0.13);
    osc.frequency.exponentialRampToValueAtTime(350, now + 0.22);
    gain.gain.setValueAtTime(0.001, now + 0.02);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(catOutput(ctx));
    osc.onended = function () {
      activeSfxCount = Math.max(0, activeSfxCount - 1);
      try { osc.disconnect(); gain.disconnect(); } catch (e) {}
    };
    osc.start(now + 0.02);
    osc.stop(now + 0.26);
  }

  function playMunch() {
    const ctx = getAudioCtx();
    if (!ctx || catMuted || catVolume <= 0 || activeSfxCount >= MAX_CONCURRENT_SFX) return;
    activeSfxCount++;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.06);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(catOutput(ctx));
    osc.onended = function () {
      activeSfxCount = Math.max(0, activeSfxCount - 1);
      try { osc.disconnect(); gain.disconnect(); } catch (e) {}
    };
    osc.start(now);
    osc.stop(now + 0.08);
  }

  function playScratchSound() {
    const ctx = getAudioCtx();
    if (!ctx || catMuted || catVolume <= 0 || activeSfxCount >= MAX_CONCURRENT_SFX) return;
    activeSfxCount++;
    const now = ctx.currentTime;
    if (!scratchNoiseBuffer || scratchNoiseBuffer.sampleRate !== ctx.sampleRate) {
      const bufSize = Math.floor(ctx.sampleRate * 0.07);
      scratchNoiseBuffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const ch = scratchNoiseBuffer.getChannelData(0);
      let s = 202604;
      for (let i = 0; i < bufSize; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        ch[i] = ((s / 4294967296) * 2 - 1) * (1 - i / bufSize);
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = scratchNoiseBuffer;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(1600, now);
    flt.Q.value = 1.5;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    src.connect(flt);
    flt.connect(gain);
    gain.connect(catOutput(ctx));
    src.onended = function () {
      activeSfxCount = Math.max(0, activeSfxCount - 1);
      try { src.disconnect(); flt.disconnect(); gain.disconnect(); } catch (e) {}
    };
    src.start(now);
  }

  // 共享爱心 / Zzz 贴图（避免每次粒子生成创建新 Canvas 与 GPU 纹理）
  let sharedHeartTex = null;
  let sharedZzzTex = null;
  function getSharedHeartTex() {
    if (!sharedHeartTex) {
      const canvas = document.createElement('canvas');
      canvas.width = 64; canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.font = '46px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🧡', 32, 34);
      sharedHeartTex = new THREE.CanvasTexture(canvas);
      sharedHeartTex.userData = { shared: true };
    }
    return sharedHeartTex;
  }
  function getSharedZzzTex() {
    if (!sharedZzzTex) {
      const canvas = document.createElement('canvas');
      canvas.width = 96; canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.font = 'bold 38px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#7ba6e8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeText('Zzz', 48, 34);
      ctx.fillText('Zzz', 48, 34);
      sharedZzzTex = new THREE.CanvasTexture(canvas);
      sharedZzzTex.userData = { shared: true };
    }
    return sharedZzzTex;
  }

  function createRiggedCat(scene, opts) {
    opts = opts || {};
    const catName = opts.name || '七七';
    const meowKey = opts.key || '';
    function playMeow() {
      if (window.CatAudio && typeof window.CatAudio.playMeow === 'function') {
        window.CatAudio.playMeow(meowKey);
        return;
      }
      playMeowSynth();
    }
    const skin = opts.skin || null;
    const data = opts.meshData || window.RIGGED_CAT_DATA;
    if (!data) throw new Error('RIGGED_CAT_DATA / opts.meshData 未加载');

    const V = data.verts;
    const T = data.tris;
    const posScale = data.posScale;
    const maxFurLen = data.maxFurLen || 0.022;
    const bytes = decodeBase64ToBytes(data.rawB64);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    let off = 0;
    const positions = new Float32Array(V * 3);
    for (let i = 0; i < V * 3; i++) {
      positions[i] = dv.getInt16(off, true) / posScale;
      off += 2;
    }

    const normals = new Float32Array(V * 3);
    for (let i = 0; i < V * 3; i++) {
      normals[i] = dv.getInt8(off) / 127.0;
      off += 1;
    }

    const colors = new Float32Array(V * 3);
    const skinBodyBytes = (skin && skin.bodyRgbB64) ? decodeBase64ToBytes(skin.bodyRgbB64) : null;
    for (let i = 0; i < V * 3; i++) {
      const rawB = bytes[off++];
      const srgb = (skinBodyBytes ? skinBodyBytes[i] : rawB) / 255.0;
      colors[i] = Math.pow(srgb, 2.2);
    }

    const uvs = new Float32Array(V * 2);
    for (let i = 0; i < V * 2; i++) {
      uvs[i] = dv.getUint16(off, true) / 65535.0;
      off += 2;
    }

    const furLens = new Float32Array(V);
    for (let i = 0; i < V; i++) {
      furLens[i] = (bytes[off++] / 255.0) * maxFurLen;
    }

    const skinIndices = new Uint16Array(V * 4);
    for (let i = 0; i < V * 4; i++) {
      skinIndices[i] = bytes[off++];
    }

    const skinWeights = new Float32Array(V * 4);
    for (let i = 0; i < V * 4; i++) {
      skinWeights[i] = bytes[off++] / 255.0;
    }

    const indices = new Uint16Array(T * 3);
    for (let i = 0; i < T * 3; i++) {
      indices[i] = dv.getUint16(off, true);
      off += 2;
    }

    // 1. 主网格 Geometry（双材质组：Group 0 = 高清五官正脸 UV，Group 1 = Taubin平滑身体）
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.addGroup(0, data.hdFaceTris * 3, 0);
    geo.addGroup(data.hdFaceTris * 3, data.bodyTris * 3, 1);
    geo.computeBoundingSphere();

    // 1b. 加载 3 组姿态空间修正形态键 (Pose-Space Corrective Blendshapes: sleep / groom / scratch)
    if (data.morphB64 && data.morphCount > 0) {
      const mBytes = decodeBase64ToBytes(data.morphB64);
      const mDv = new DataView(mBytes.buffer, mBytes.byteOffset, mBytes.byteLength);
      const mAttrs = [];
      let mo = 0;
      for (let m = 0; m < data.morphCount; m++) {
        const arr = new Float32Array(V * 3);
        for (let i = 0; i < V * 3; i++) {
          arr[i] = mDv.getInt16(mo, true) / posScale;
          mo += 2;
        }
        mAttrs.push(new THREE.BufferAttribute(arr, 3));
      }
      geo.morphTargetsRelative = true;
      geo.morphAttributes.position = mAttrs;
    }

    // v12.3：面部贴图优先级 —— 单猫皮肤自带 > 网格数据自带（>3000 字符才认为是真图集）
    // 都没有时（例如贴图集碎片化会发黑的旧扫描）整只猫退回顶点色。
    const isValidAtlas = function (url) { return !!url && url.length > 3000; };
    const skinFaceUrl = (skin && skin.faceAtlasDataUrl) || (isValidAtlas(data.faceAtlasDataUrl) ? data.faceAtlasDataUrl : null);
    const useFaceAtlas = !!skinFaceUrl;
    let currentEyeState = 'open';
    const faceTex = useFaceAtlas ? new THREE.TextureLoader().load(skinFaceUrl) : null;
    if (faceTex) {
      faceTex.encoding = THREE.sRGBEncoding;
      faceTex.anisotropy = 4;
    }
    const closedFaceUrl = (skin && skin.faceClosedDataUrl)
      || (isValidAtlas(data.faceClosedDataUrl) ? data.faceClosedDataUrl : null);
    const faceTexClosed = (useFaceAtlas && closedFaceUrl)
      ? new THREE.TextureLoader().load(closedFaceUrl)
      : faceTex;

    const matFace = new THREE.MeshStandardMaterial(useFaceAtlas ? {
      map: faceTex,
      skinning: true,
      morphTargets: true,
      roughness: 0.72,
      metalness: 0.03
    } : {
      vertexColors: true,
      skinning: true,
      morphTargets: true,
      roughness: 0.90,
      metalness: 0.02
    });

    function setEyeState(mode) {
      if (mode === currentEyeState) return;
      currentEyeState = mode;
      if (!useFaceAtlas) return;
      if ((mode === 'happy' || mode === 'sleep') && faceTexClosed) matFace.map = faceTexClosed;
      else matFace.map = faceTex;
      matFace.needsUpdate = true;
    }

    const matBody = new THREE.MeshStandardMaterial({
      vertexColors: true,
      skinning: true,
      morphTargets: true,
      roughness: 0.90,
      metalness: 0.02
    });

    const catRoot = new THREE.Group();
    catRoot.position.set(0, 0.008, 0.35);
    const catScale = (typeof opts.scale === 'number') ? opts.scale : 1.25;
    const scaleRatio = catScale / 1.25;
    catRoot.scale.setScalar(catScale);
    catRoot.position.set((opts.startPos && opts.startPos.x) || 0, 0.008, (opts.startPos && opts.startPos.z) || 0.35);
    catRoot.rotation.y = (typeof opts.startYaw === 'number') ? opts.startYaw : 0.24;
    scene.add(catRoot);

    const mesh = new THREE.SkinnedMesh(geo, [matFace, matBody]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    catRoot.add(mesh);

    // 2. 构建 18 根解剖骨骼层级
    const bones = [];
    const boneMap = {};
    const restLocalPos = [];
    const jointSpheres = [];

    const jointGeo = new THREE.SphereGeometry(0.015, 10, 10);
    const jointMatCore = new THREE.MeshBasicMaterial({ color: 0xff3b5c, depthTest: false, transparent: true, opacity: 0.95 });
    const jointMatLimb = new THREE.MeshBasicMaterial({ color: 0x22e5ff, depthTest: false, transparent: true, opacity: 0.95 });

    for (let i = 0; i < data.bones.length; i++) {
      const bMeta = data.bones[i];
      const bone = new THREE.Bone();
      bone.name = bMeta.name;
      if (bMeta.parent === -1) {
        bone.position.set(bMeta.pos[0], bMeta.pos[1], bMeta.pos[2]);
      } else {
        const pp = data.bones[bMeta.parent].pos;
        bone.position.set(
          bMeta.pos[0] - pp[0],
          bMeta.pos[1] - pp[1],
          bMeta.pos[2] - pp[2]
        );
        bones[bMeta.parent].add(bone);
      }
      restLocalPos.push(bone.position.clone());
      bones.push(bone);
      boneMap[bMeta.name] = bone;

      const sp = new THREE.Mesh(jointGeo, i <= 4 ? jointMatCore : jointMatLimb);
      sp.renderOrder = 999;
      sp.visible = false;
      bone.add(sp);
      jointSpheres.push(sp);
    }

    mesh.add(bones[0]);
    catRoot.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones);
    mesh.bind(skeleton);

    // v12.1: 永久关闭刺猬状实体绒毛壳层（Web 与 Unity 均取消不可选，手机运行更流畅平滑）
    const furShells = [];
    if (false && window.CAT_FUR_DATA && window.CAT_FUR_DATA.count > 0) {
      const fd = window.CAT_FUR_DATA;
      const NF = fd.count;
      const fScale = fd.scale;
      const fBytes = decodeBase64ToBytes(fd.rawB64);
      const fDv = new DataView(fBytes.buffer, fBytes.byteOffset, fBytes.byteLength);
      let fo = 0;

      const rPos = new Float32Array(NF * 3);
      for (let i = 0; i < NF * 3; i++) { rPos[i] = fDv.getInt16(fo, true) / fScale; fo += 2; }
      const tPos = new Float32Array(NF * 3);
      for (let i = 0; i < NF * 3; i++) { tPos[i] = fDv.getInt16(fo, true) / fScale; fo += 2; }
      const fNrm = new Float32Array(NF * 3);
      for (let i = 0; i < NF * 3; i++) { fNrm[i] = fDv.getInt8(fo) / 127.0; fo += 1; }
      const skinFurRoot = (skin && skin.furRootB64) ? decodeBase64ToBytes(skin.furRootB64) : null;
      const skinFurTip  = (skin && skin.furTipB64)  ? decodeBase64ToBytes(skin.furTipB64)  : null;
      const cRoot = new Float32Array(NF * 3);
      for (let i = 0; i < NF * 3; i++) {
        const rb = fBytes[fo++];
        cRoot[i] = Math.pow((skinFurRoot ? skinFurRoot[i] : rb) / 255.0, 2.2) * 0.88;
      }
      const cTip = new Float32Array(NF * 3);
      for (let i = 0; i < NF * 3; i++) {
        const tb = fBytes[fo++];
        cTip[i] = Math.pow((skinFurTip ? skinFurTip[i] : tb) / 255.0, 2.2) * 1.04;
      }
      const fBidx = new Uint8Array(NF * 4);
      for (let i = 0; i < NF * 4; i++) { fBidx[i] = fBytes[fo++]; }
      const fBw = new Float32Array(NF * 4);
      for (let i = 0; i < NF * 4; i++) { fBw[i] = fBytes[fo++] / 255.0; }

      // Each solid velvet tuft = 1 tapered blade triangle (2 base vertices + 1 tip vertex)
      const bladePos = new Float32Array(NF * 9);
      const bladeNrm = new Float32Array(NF * 9);
      const bladeCol = new Float32Array(NF * 9);
      const bladeIdx = new Uint16Array(NF * 12);
      const bladeWgt = new Float32Array(NF * 12);

      // 确定性 Fisher-Yates 洗牌绒毛簇顺序，使 setDrawRange(0, active*3) 能在任意 LOD 档位呈现全身均匀绒毛密度！
      const furOrder = new Uint16Array(NF);
      for (let i = 0; i < NF; i++) furOrder[i] = i;
      let furSeed = 133791;
      for (let i = NF - 1; i > 0; i--) {
        furSeed = (furSeed * 1664525 + 1013904223) >>> 0;
        const j = furSeed % (i + 1);
        const tmp = furOrder[i]; furOrder[i] = furOrder[j]; furOrder[j] = tmp;
      }

      const HALF_W = 0.0020; // Sleek fine plush strand half-width (2.0mm, zero chunky flakes)
      for (let outIdx = 0; outIdx < NF; outIdx++) {
        const i = furOrder[outIdx];
        const i3 = i * 3, i4 = i * 4, i9 = outIdx * 9, i12 = outIdx * 12;
        const rx = rPos[i3], ry = rPos[i3 + 1], rz = rPos[i3 + 2];
        const nx = fNrm[i3], ny = fNrm[i3 + 1], nz = fNrm[i3 + 2];

        // Y-aware head-only exclusion + full lush chest/ruff fur:
        // - Head & face (Y > 0.285 & Z > 0.20) smoothly feather to 0 (keeps HD face 100% crisp)
        // - Front chest & ruff (Y <= 0.285, Z all the way to 0.38) keep 100% full soft plush fur!
        // - Lower legs smoothly feather into clean bare paws (Y: 0.155 -> 0.088)
        let fHead = 1.0;
        if (rz > 0.18 && ry > 0.245) {
          const hy = Math.max(0.0, Math.min(1.0, (0.310 - ry) / 0.065));
          const hz = Math.max(0.0, Math.min(1.0, (0.255 - rz) / 0.075));
          fHead = Math.max(hy, hz);
        }
        const fLeg = Math.max(0.0, Math.min(1.0, (ry - 0.088) / 0.068));
        const feather = fHead * fHead * (3.0 - 2.0 * fHead) * fLeg * fLeg * (3.0 - 2.0 * fLeg);

        const dx = (tPos[i3] - rx) * feather;
        const dy = (tPos[i3 + 1] - ry) * feather;
        const dz = (tPos[i3 + 2] - rz) * feather;
        const tx = rx + dx, ty = ry + dy, tz = rz + dz;

        // Build perpendicular tangent for blade width
        const hw = HALF_W * (0.45 + 0.55 * feather);
        let sx = dy * nz - dz * ny;
        let sy = dz * nx - dx * nz;
        let sz = dx * ny - dy * nx;
        const sl = Math.hypot(sx, sy, sz);
        if (sl > 1e-5) { sx = (sx / sl) * hw; sy = (sy / sl) * hw; sz = (sz / sl) * hw; }
        else { sx = hw; sy = 0; sz = 0; }

        // Vertex 0: root - side
        bladePos[i9]     = rx - sx; bladePos[i9 + 1] = ry - sy; bladePos[i9 + 2] = rz - sz;
        // Vertex 1: root + side
        bladePos[i9 + 3] = rx + sx; bladePos[i9 + 4] = ry + sy; bladePos[i9 + 5] = rz + sz;
        // Vertex 2: tip
        bladePos[i9 + 6] = tx;      bladePos[i9 + 7] = ty;      bladePos[i9 + 8] = tz;

        for (let v = 0; v < 3; v++) {
          bladeNrm[i9 + v * 3]     = nx;
          bladeNrm[i9 + v * 3 + 1] = ny;
          bladeNrm[i9 + v * 3 + 2] = nz;
          const isTip = (v === 2);
          bladeCol[i9 + v * 3]     = isTip ? cTip[i3]     : cRoot[i3];
          bladeCol[i9 + v * 3 + 1] = isTip ? cTip[i3 + 1] : cRoot[i3 + 1];
          bladeCol[i9 + v * 3 + 2] = isTip ? cTip[i3 + 2] : cRoot[i3 + 2];
          for (let k = 0; k < 4; k++) {
            bladeIdx[i12 + v * 4 + k] = fBidx[i4 + k];
            bladeWgt[i12 + v * 4 + k] = fBw[i4 + k];
          }
        }
      }

      const furGeo = new THREE.BufferGeometry();
      furGeo.setAttribute('position', new THREE.BufferAttribute(bladePos, 3));
      furGeo.setAttribute('normal', new THREE.BufferAttribute(bladeNrm, 3));
      furGeo.setAttribute('color', new THREE.BufferAttribute(bladeCol, 3));
      furGeo.setAttribute('skinIndex', new THREE.BufferAttribute(bladeIdx, 4));
      furGeo.setAttribute('skinWeight', new THREE.BufferAttribute(bladeWgt, 4));
      furGeo.computeBoundingSphere();

      if (fd.morphB64 && fd.morphCount > 0) {
        const fmBytes = decodeBase64ToBytes(fd.morphB64);
        const fmDv = new DataView(fmBytes.buffer, fmBytes.byteOffset, fmBytes.byteLength);
        const fmAttrs = [];
        let fmo = 0;
        for (let m = 0; m < fd.morphCount; m++) {
          const rawDx = new Float32Array(NF);
          const rawDy = new Float32Array(NF);
          const rawDz = new Float32Array(NF);
          for (let i = 0; i < NF; i++) {
            rawDx[i] = fmDv.getInt16(fmo, true) / fScale; fmo += 2;
            rawDy[i] = fmDv.getInt16(fmo, true) / fScale; fmo += 2;
            rawDz[i] = fmDv.getInt16(fmo, true) / fScale; fmo += 2;
          }
          const bArr = new Float32Array(NF * 9);
          for (let outIdx = 0; outIdx < NF; outIdx++) {
            const srcI = furOrder[outIdx];
            const dx = rawDx[srcI], dy = rawDy[srcI], dz = rawDz[srcI];
            const i9 = outIdx * 9;
            bArr[i9] = dx; bArr[i9+1] = dy; bArr[i9+2] = dz;
            bArr[i9+3] = dx; bArr[i9+4] = dy; bArr[i9+5] = dz;
            bArr[i9+6] = dx; bArr[i9+7] = dy; bArr[i9+8] = dz;
          }
          fmAttrs.push(new THREE.BufferAttribute(bArr, 3));
        }
        furGeo.morphTargetsRelative = true;
        furGeo.morphAttributes.position = fmAttrs;
      }

      const furMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        skinning: true,
        morphTargets: true,
        roughness: 0.92,
        metalness: 0.0,
        side: THREE.DoubleSide
      });
      const furMesh = new THREE.SkinnedMesh(furGeo, furMat);
      furMesh.frustumCulled = false;
      furMesh.castShadow = false;
      furMesh.receiveShadow = true;
      furMesh.userData.totalFurVerts = NF * 3;
      furMesh.bind(skeleton, mesh.bindMatrix);
      catRoot.add(furMesh);
      furShells.push(furMesh);
    }

    // 骨骼连线可视化
    const skelHelper = new THREE.SkeletonHelper(bones[0]);
    skelHelper.material.linewidth = 2;
    skelHelper.material.depthTest = false;
    skelHelper.material.transparent = true;
    skelHelper.material.opacity = 0.92;
    skelHelper.renderOrder = 998;
    skelHelper.visible = false;
    scene.add(skelHelper);

    // 爱心漂浮粒子（复用共享 CanvasTexture，零纹理分配抖动）
    const heartGroup = new THREE.Group();
    scene.add(heartGroup);
    const hearts = [];
    const _headTmp = new THREE.Vector3();
    function spawnHeart() {
      if (window._stressMuteRender || hearts.length >= 6) return;
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: getSharedHeartTex(), transparent: true, depthWrite: false }));
      boneMap.head.getWorldPosition(_headTmp);
      spr.position.set(
        _headTmp.x + (Math.random() - 0.5) * 0.22,
        _headTmp.y + 0.14,
        _headTmp.z + (Math.random() - 0.5) * 0.18
      );
      spr.scale.setScalar(0.16);
      heartGroup.add(spr);
      hearts.push({ spr, age: 0, vx: (Math.random() - 0.5) * 0.12 });
    }

    function spawnZzz() {
      if (window._stressMuteRender || hearts.length >= 6) return;
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: getSharedZzzTex(), transparent: true, depthWrite: false }));
      boneMap.head.getWorldPosition(_headTmp);
      spr.position.set(
        _headTmp.x + (Math.random() - 0.5) * 0.14,
        _headTmp.y + 0.16,
        _headTmp.z + (Math.random() - 0.5) * 0.14
      );
      spr.scale.set(0.22, 0.15, 1);
      heartGroup.add(spr);
      hearts.push({ spr, age: 0, vx: (Math.random() - 0.5) * 0.08 });
    }

    // === 3D 互动道具 1：印有 dodo 字样的黄色陶瓷猫碗 + 可消耗猫粮 ===
    const eatBowlGroup = new THREE.Group();
    eatBowlGroup.visible = false;
    eatBowlGroup.scale.setScalar(0.5 + 0.5 * scaleRatio);
    scene.add(eatBowlGroup);

    const bowlCanvas = document.createElement('canvas');
    bowlCanvas.width = 512; bowlCanvas.height = 128;
    const bctx = bowlCanvas.getContext('2d');
    bctx.fillStyle = '#f2c448';
    bctx.fillRect(0, 0, 512, 128);
    bctx.fillStyle = '#e4b234';
    bctx.fillRect(0, 0, 512, 16);
    bctx.fillRect(0, 112, 512, 16);
    bctx.fillStyle = '#5c3b1e';
    bctx.font = 'bold 46px sans-serif';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText(opts.bowlLabel || catName, 256, 66);
    bctx.fillText('🐾', 120, 66);
    bctx.fillText('🐾', 392, 66);
    const bowlSideTex = new THREE.CanvasTexture(bowlCanvas);
    bowlSideTex.encoding = THREE.sRGBEncoding;

    const bowlOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.142, 0.125, 0.088, 28, 1, true),
      new THREE.MeshStandardMaterial({ map: bowlSideTex, roughness: 0.35, metalness: 0.05, side: THREE.DoubleSide })
    );
    // 护颈原木高脚碗架 (垫高 7.2cm，让猫碗口高度贴合猫科护颈进食高度，四爪稳踩地毯零穿模)
    const standH = 0.116;
    const bowlWoodMat = new THREE.MeshStandardMaterial({ color: 0xc89e6e, roughness: 0.68, metalness: 0.02 });
    const standRing = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.013, 10, 28), bowlWoodMat);
    standRing.rotation.x = Math.PI * 0.5;
    standRing.position.y = standH + 0.012;
    standRing.castShadow = true;
    eatBowlGroup.add(standRing);
    for (let li = 0; li < 4; li++) {
      const ang = (li * Math.PI * 0.5) + Math.PI * 0.25;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, standH + 0.014, 10), bowlWoodMat);
      leg.position.set(Math.cos(ang) * 0.132, (standH + 0.014) * 0.5, Math.sin(ang) * 0.132);
      leg.castShadow = true;
      leg.receiveShadow = true;
      eatBowlGroup.add(leg);
    }

    bowlOuter.position.y = standH + 0.044;
    bowlOuter.castShadow = true;
    bowlOuter.receiveShadow = true;
    eatBowlGroup.add(bowlOuter);

    const bowlRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.140, 0.011, 10, 28),
      new THREE.MeshStandardMaterial({ color: 0xf7d466, roughness: 0.32, metalness: 0.05 })
    );
    bowlRim.rotation.x = Math.PI * 0.5;
    bowlRim.position.y = standH + 0.088;
    eatBowlGroup.add(bowlRim);

    const bowlFloor = new THREE.Mesh(
      new THREE.CircleGeometry(0.126, 24),
      new THREE.MeshStandardMaterial({ color: 0xe9be4c, roughness: 0.45 })
    );
    bowlFloor.rotation.x = -Math.PI * 0.5;
    bowlFloor.position.y = standH + 0.025;
    eatBowlGroup.add(bowlFloor);

    // 猫粮堆 + 颗粒
    const kibbleGroup = new THREE.Group();
    const kibbleMound = new THREE.Mesh(
      new THREE.SphereGeometry(0.118, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
      new THREE.MeshStandardMaterial({ color: 0x8f5932, roughness: 0.92 })
    );
    kibbleMound.scale.set(1.0, 0.42, 1.0);
    kibbleMound.position.y = 0.032;
    kibbleGroup.add(kibbleMound);

    const pelletGeo = new THREE.DodecahedronGeometry(0.013, 0);
    const pelletMat = new THREE.MeshStandardMaterial({ color: 0x734423, roughness: 0.88 });
    for (let pi = 0; pi < 22; pi++) {
      const ang = pi * 2.39996;
      const rad = 0.018 + Math.sqrt(pi / 22) * 0.090;
      const pMesh = new THREE.Mesh(pelletGeo, pelletMat);
      pMesh.position.set(Math.cos(ang) * rad, 0.072 - rad * 0.25, Math.sin(ang) * rad);
      pMesh.rotation.set(pi, pi * 0.7, 0);
      kibbleGroup.add(pMesh);
    }
    kibbleGroup.position.y = standH;
    eatBowlGroup.add(kibbleGroup);

    // === 3D 互动道具 2：三角木架剑麻猫抓球 ===
    const scratchToyGroup = new THREE.Group();
    scratchToyGroup.visible = false;
    scratchToyGroup.scale.setScalar(0.5 + 0.5 * scaleRatio);
    scene.add(scratchToyGroup);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0xdeb066, roughness: 0.65 });
    const legGeo = new THREE.BoxGeometry(0.024, 0.30, 0.024);
    const legPositions = [
      [-0.145, 0.135, -0.055,  0.22, 0, 0.12],
      [-0.145, 0.135,  0.055, -0.22, 0, 0.12],
      [ 0.145, 0.135, -0.055,  0.22, 0, -0.12],
      [ 0.145, 0.135,  0.055, -0.22, 0, -0.12]
    ];
    for (let li = 0; li < legPositions.length; li++) {
      const lp = legPositions[li];
      const leg = new THREE.Mesh(legGeo, woodMat);
      leg.position.set(lp[0], lp[1], lp[2]);
      leg.rotation.set(lp[3], lp[4], lp[5]);
      leg.castShadow = true;
      scratchToyGroup.add(leg);
    }
    const baseBarL = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 0.24), woodMat);
    baseBarL.position.set(-0.155, 0.012, 0);
    scratchToyGroup.add(baseBarL);
    const baseBarR = baseBarL.clone();
    baseBarR.position.x = 0.155;
    scratchToyGroup.add(baseBarR);

    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.31, 12), woodMat);
    axle.rotation.z = Math.PI * 0.5;
    axle.position.y = 0.205;
    scratchToyGroup.add(axle);

    // 剑麻缠绕纹路贴图
    const sisalCanvas = document.createElement('canvas');
    sisalCanvas.width = 256; sisalCanvas.height = 256;
    const sctx = sisalCanvas.getContext('2d');
    sctx.fillStyle = '#d4b483';
    sctx.fillRect(0, 0, 256, 256);
    for (let sy = 0; sy < 256; sy += 6) {
      sctx.strokeStyle = sy % 12 === 0 ? '#b9935f' : '#e2c79a';
      sctx.lineWidth = 3;
      sctx.beginPath();
      sctx.moveTo(0, sy);
      sctx.lineTo(256, sy);
      sctx.stroke();
    }
    const sisalTex = new THREE.CanvasTexture(sisalCanvas);
    sisalTex.encoding = THREE.sRGBEncoding;
    const sisalBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.125, 24, 18),
      new THREE.MeshStandardMaterial({ map: sisalTex, roughness: 0.94 })
    );
    sisalBall.position.y = 0.205;
    sisalBall.castShadow = true;
    sisalBall.receiveShadow = true;
    scratchToyGroup.add(sisalBall);


    const state = {
      catKey: opts.key || '',
      mode: 'idle',
      modeTimer: 0,
      walkPhase: 0,
      mood: (typeof opts.initMood === 'number') ? opts.initMood : 58,
      craving: (typeof opts.initCraving === 'number') ? opts.initCraving : 35,
      cravingRate: (typeof opts.cravingRate === 'number') ? opts.cravingRate : 1.0,
      toilet: (typeof opts.initToilet === 'number') ? opts.initToilet : 25,
      toiletRate: (typeof opts.toiletRate === 'number') ? opts.toiletRate : 1.0,
      sleepy: (typeof opts.initSleepy === 'number') ? opts.initSleepy : 35,
      sleepyRate: (typeof opts.sleepyRate === 'number') ? opts.sleepyRate : 1.0,
      play: (typeof opts.initPlay === 'number') ? opts.initPlay : 42,
      playRate: (typeof opts.playRate === 'number') ? opts.playRate : 1.0,
      targetPos: new THREE.Vector3(
        (opts.startPos && typeof opts.startPos.x === 'number') ? opts.startPos.x : 0,
        0.008,
        (opts.startPos && typeof opts.startPos.z === 'number') ? opts.startPos.z : 0.35
      ),
      facingYaw: (typeof opts.startYaw === 'number') ? opts.startYaw : 0.24,
      skeletonVisible: false,
      furEnabled: false,
      heartCooldown: 0,
      zzzCooldown: 0,
      munchCooldown: 0,
      scratchCooldown: 0,
      propSubState: 'none',
      propTimer: 0,
      propPos: new THREE.Vector3(),
      earTwitchTimer: 2.0,
      earTwitchSide: 1,
      isMoving: false,
      stuckTimer: 0
    };
    catRoot.rotation.y = state.facingYaw;

    function applyVisualFlags() {
      const showFur = state.furEnabled && !state.skeletonVisible;
      for (let i = 0; i < furShells.length; i++) {
        furShells[i].visible = showFur;
      }
      matFace.transparent = state.skeletonVisible;
      matFace.opacity = state.skeletonVisible ? 0.62 : 1.0;
      matFace.needsUpdate = true;
      matBody.transparent = state.skeletonVisible;
      matBody.opacity = state.skeletonVisible ? 0.62 : 1.0;
      matBody.needsUpdate = true;
    }

    function setFurEnabled(enabled) {
      state.furEnabled = false;
      applyVisualFlags();
    }

    function setSkeletonVisible(visible) {
      state.skeletonVisible = !!visible;
      skelHelper.visible = state.skeletonVisible;
      for (let i = 0; i < jointSpheres.length; i++) {
        jointSpheres[i].visible = state.skeletonVisible;
      }
      applyVisualFlags();
    }

    function pickWalkWaypoint(obstacles, bounds) {
      const minX = (bounds && typeof bounds.minX === 'number') ? bounds.minX + 0.75 : -2.2;
      const maxX = (bounds && typeof bounds.maxX === 'number') ? bounds.maxX - 0.75 :  2.2;
      const minZ = (bounds && typeof bounds.minZ === 'number') ? bounds.minZ + 0.75 : -1.2;
      const maxZ = (bounds && typeof bounds.maxZ === 'number') ? bounds.maxZ - 0.75 :  2.2;
      const spanX = Math.max(1.0, maxX - minX);
      const spanZ = Math.max(1.0, maxZ - minZ);
      for (let attempt = 0; attempt < 30; attempt++) {
        const tx = minX + Math.random() * spanX;
        const tz = minZ + Math.random() * spanZ;
        let ok = true;
        for (let i = 0; i < obstacles.length; i++) {
          const o = obstacles[i];
          if (o.type === 'box' && typeof o.minX === 'number') {
            if (tx > o.minX - 0.45 && tx < o.maxX + 0.45 && tz > o.minZ - 0.45 && tz < o.maxZ + 0.45) {
              ok = false; break;
            }
          } else {
            const dx = tx - o.x, dz = tz - o.z;
            if (dx * dx + dz * dz < (o.r + 0.45) * (o.r + 0.45)) {
              ok = false; break;
            }
          }
        }
        if (ok && Math.hypot(tx - catRoot.position.x, tz - catRoot.position.z) > 1.0) {
          return new THREE.Vector3(tx, 0.008, tz);
        }
      }
      return new THREE.Vector3((minX + maxX) * 0.5, 0.008, (minZ + maxZ) * 0.5);
    }

    function addMood(delta) {
      state.mood = Math.max(15, Math.min(100, state.mood + delta));
    }

    function addCraving(delta) {
      state.craving = Math.max(0, Math.min(100, state.craving + delta));
    }

    function addToilet(delta) {
      state.toilet = Math.max(0, Math.min(100, state.toilet + delta));
    }

    function addSleepy(delta) {
      state.sleepy = Math.max(0, Math.min(100, state.sleepy + delta));
    }

    function addPlay(delta) {
      state.play = Math.max(0, Math.min(100, state.play + delta));
    }

    function getCravingInfo() {
      if (window.CatPersonality && window.CatPersonality.getCravingInfo) {
        return window.CatPersonality.getCravingInfo(state.craving);
      }
      return { value: Math.round(state.craving), satiety: 100 - Math.round(state.craving), label: '肚子还行' };
    }

    function getMoodInfo() {
      const v = Math.round(state.mood);
      if (v >= 85) return { value: v, level: 'ecstatic', emoji: '🥰', label: '超级开心·竖尾微颤' };
      if (v >= 70) return { value: v, level: 'happy',    emoji: '😍', label: '开心·尾巴竖起来' };
      if (v >= 40) return { value: v, level: 'calm',     emoji: '😊', label: '放松惬意' };
      return             { value: v, level: 'bored',     emoji: '🥺', label: '有点无聊·求摸摸' };
    }

    // Real feline tail biomechanics driven by mood (0..100):
    // - Mood < 40: low drooping tail
    // - Mood 40..69: relaxed mid-level tail
    // - Mood 70..100: STRAIGHT VERTICAL FLAGPOLE TAIL (1.65..1.85 rad) with question-mark tip & excited quiver >= 85!
    function applyMoodTail(targetRot, t, walkP, isMoving) {
      const m = state.mood;
      let t1, t2, t3;
      if (m < 40) {
        const k = Math.max(0, (m - 15) / 25);
        t1 = -0.68 + 0.32 * k;
        t2 = -0.34 + 0.16 * k;
        t3 = -0.10 + 0.06 * k;
      } else if (m < 70) {
        const k = (m - 40) / 30;
        const ke = k * k * (3 - 2 * k);
        t1 = -0.36 + 0.72 * ke;
        t2 = -0.18 + 0.42 * ke;
        t3 = -0.04 + 0.18 * ke;
      } else {
        const k = (m - 70) / 30;
        t1 = 0.36 + 0.08 * k;
        t2 = 0.24 + 0.04 * k;
        t3 = 0.14 + 0.02 * k;
      }

      const swayPhase = isMoving ? walkP : t * 1.65;
      if (m >= 70) {
        // v10.2.1: 开心问号尾 —— 尾根高高竖起，尾巴尖端先向左卷曲轻晃、再向右卷曲轻晃（经典猫科愉悦问号钩尾）
        const k = Math.min(1.0, (m - 70) / 30);
        const curlWave = Math.sin(t * 2.35);
        const tipCurl = Math.sign(curlWave) * Math.pow(Math.abs(curlWave), 0.72) * (0.48 + 0.14 * k);
        const quiver = m >= 84 ? Math.sin(t * 16.0) * 0.055 * ((m - 84) / 16) : 0.0;
        targetRot.tail_1[0] = 0.44 + 0.08 * k + (isMoving ? Math.sin(walkP) * 0.03 : Math.sin(t * 1.3) * 0.02);
        targetRot.tail_1[1] = Math.sin(t * 2.35 - 0.25) * 0.08;
        targetRot.tail_2[0] = 0.28 + 0.06 * k + Math.abs(curlWave) * 0.08;
        targetRot.tail_2[1] = tipCurl * 0.56;
        targetRot.tail_2[2] = tipCurl * 0.24;
        targetRot.tail_3[0] = 0.26 + Math.abs(curlWave) * 0.22;
        targetRot.tail_3[1] = tipCurl * 1.42 + quiver;
        targetRot.tail_3[2] = tipCurl * 0.46;
      } else {
        const swayAmp = 0.14;
        targetRot.tail_1[0] = t1 + (isMoving ? Math.sin(walkP) * 0.035 : Math.sin(t * 1.25) * 0.025);
        targetRot.tail_1[1] = Math.sin(swayPhase - 0.3) * swayAmp;
        targetRot.tail_2[0] = t2 + (isMoving ? Math.sin(walkP - 0.5) * 0.03 : 0.0);
        targetRot.tail_2[1] = Math.sin(swayPhase - 0.9) * (swayAmp * 1.25);
        targetRot.tail_3[0] = t3;
        targetRot.tail_3[1] = Math.sin(swayPhase - 1.5) * (swayAmp * 1.45);
      }
    }

    function placePropInFront(dist, propRadius, modeOpts) {
      if (window.CatCollision && modeOpts) {
        return window.CatCollision.findFreePropPosition(
          { name: catName, root: catRoot, state: state, scaleRatio: scaleRatio },
          dist,
          propRadius || 0.165,
          modeOpts.allCats || null,
          modeOpts.obstacles || [],
          modeOpts.bounds || null
        );
      }
      const fx = Math.sin(state.facingYaw);
      const fz = Math.cos(state.facingYaw);
      const px = THREE.MathUtils.clamp(catRoot.position.x + fx * dist, -1.75, 1.75);
      const pz = THREE.MathUtils.clamp(catRoot.position.z + fz * dist, -0.65, 1.85);
      return new THREE.Vector3(px, 0.008, pz);
    }

    function setMode(newMode, opts) {
      state.mode = newMode;
      state.modeTimer = 0;
      state.propTimer = 0;
      state.propSubState = 'none';
      if (newMode !== 'eat') eatBowlGroup.visible = false;
      if (newMode !== 'scratch') scratchToyGroup.visible = false;

      if (newMode === 'pet')     addMood(18);
      if (newMode === 'eat')     addMood(22);
      if (newMode === 'scratch') addMood(14);
      if (newMode === 'groom')   addMood(8);
      if (newMode === 'call')    addMood(10);
      if (newMode === 'tease')   addMood(8);

      state.modeDuration = (opts && typeof opts.duration === 'number') ? opts.duration : 0;
      state.mischiefMode = !!(opts && opts.mischief);
      if (newMode === 'eat') {
        if (opts && opts.externalPropPos) {
          eatBowlGroup.visible = false;
          state.propPos.copy(opts.externalPropPos);
          state.targetPos = catRoot.position.clone();
          state.propSubState = 'eating';
        } else {
          playMeow();
          const bowlPos = placePropInFront(0.95, 0.165, opts);
          eatBowlGroup.position.set(bowlPos.x, 0.008, bowlPos.z);
          eatBowlGroup.rotation.y = state.facingYaw + Math.PI;
          eatBowlGroup.visible = true;
          kibbleGroup.scale.set(1, 1, 1);
          kibbleGroup.position.y = standH;
          state.propPos.copy(bowlPos);
          const dir = new THREE.Vector3(bowlPos.x - catRoot.position.x, 0, bowlPos.z - catRoot.position.z);
          const len = dir.length();
          const eatStop = 0.46 * scaleRatio;
          if (len > eatStop + 0.03) {
            dir.normalize();
            state.targetPos = new THREE.Vector3(bowlPos.x - dir.x * eatStop, 0.008, bowlPos.z - dir.z * eatStop);
            state.propSubState = 'approach';
          } else {
            state.targetPos = catRoot.position.clone();
            state.propSubState = 'eating';
          }
        }
      } else if (newMode === 'scratch') {
        if (opts && opts.externalPropPos) {
          scratchToyGroup.visible = false;
          state.propPos.copy(opts.externalPropPos);
          state.targetPos = catRoot.position.clone();
          state.propSubState = 'scratching';
        } else {
          playMeow();
          const toyPos = placePropInFront(0.95, 0.175, opts);
          scratchToyGroup.position.set(toyPos.x, 0.008, toyPos.z);
          scratchToyGroup.rotation.y = state.facingYaw;
          scratchToyGroup.visible = true;
          state.propPos.copy(toyPos);
          const dir = new THREE.Vector3(toyPos.x - catRoot.position.x, 0, toyPos.z - catRoot.position.z);
          const len = dir.length();
          const scrStop = 0.50 * scaleRatio;
          if (len > scrStop + 0.04) {
            dir.normalize();
            state.targetPos = new THREE.Vector3(toyPos.x - dir.x * scrStop, 0.008, toyPos.z - dir.z * scrStop);
            state.propSubState = 'approach';
          } else {
            state.targetPos = catRoot.position.clone();
            state.propSubState = 'scratching';
          }
        }
      } else if (newMode === 'scratch_post' || newMode === 'scratch_low' || newMode === 'scratch_flat') {
        if (opts && opts.externalPropPos) state.propPos.copy(opts.externalPropPos);
        else state.propPos.set(catRoot.position.x + Math.sin(state.facingYaw) * 0.6, 0, catRoot.position.z + Math.cos(state.facingYaw) * 0.6);
        state.propSubState = 'scratching';
        state.scratchCooldown = 0.1;
      } else if (newMode === 'sleep') {
        playPurr();
        state.zzzCooldown = 0.2;
      } else if (newMode === 'groom') {
        playPurr();
      } else if (newMode === 'loaf') {
        playPurr();
      } else if (newMode === 'burp') {
        playBurpSound();
      } else if (newMode === 'pet') {
        state.rubHandMode = !!(opts && opts.rubHand);
        if (opts && opts.cameraPos) {
          const toCam = Math.atan2(opts.cameraPos.x - catRoot.position.x, opts.cameraPos.z - catRoot.position.z);
          state.petTargetYaw = toCam + 0.35;
        } else {
          state.petTargetYaw = state.facingYaw;
        }
        playPurr();
        spawnHeart();
      } else if (newMode === 'walk') {
        state.targetPos = pickWalkWaypoint((opts && opts.obstacles) || [], opts && opts.bounds);
      } else if (newMode === 'call') {
        playMeow();
        if (opts && opts.callTargetPos) {
          state.targetPos = opts.callTargetPos.clone();
        } else if (opts && opts.cameraPos) {
          const dir = new THREE.Vector3(opts.cameraPos.x - catRoot.position.x, 0, opts.cameraPos.z - catRoot.position.z);
          if (dir.length() > 1.45) {
            dir.normalize();
            const rawX = THREE.MathUtils.clamp(opts.cameraPos.x - dir.x * 1.35, -2.0, 2.0);
            const rawZ = THREE.MathUtils.clamp(opts.cameraPos.z - dir.z * 1.35, -0.8, 2.0);
            if (window.CatCollision) {
              state.targetPos = window.CatCollision.findFreeTargetPosition(
                rawX, rawZ, { name: catName, root: catRoot, state: state, scaleRatio: scaleRatio },
                opts.allCats || null, opts.obstacles || [], opts.bounds || null
              );
            } else {
              state.targetPos = new THREE.Vector3(rawX, 0.008, rawZ);
            }
          } else {
            state.targetPos = catRoot.position.clone();
          }
        }
      } else if (newMode === 'tease') {
        playMeow();
      } else if (newMode === 'stretch') {
        playPurr();
      } else if (newMode === 'held') {
        playMeow();
      }
    }

    const targetRot = {};
    for (let i = 0; i < data.bones.length; i++) {
      targetRot[data.bones[i].name] = [0, 0, 0];
    }

    function resetTargets() {
      for (let i = 0; i < data.bones.length; i++) {
        const r = targetRot[data.bones[i].name];
        r[0] = 0; r[1] = 0; r[2] = 0;
      }
    }

    function update(dt, t, obstacles, cameraPos, allCats, bounds) {
      const safeDt = Math.min(dt, 0.05);
      // 记录上一帧真实位移：只要身体挪动了，就必须迈腿，禁止平移滑行
      const lastAX = state._animX, lastAZ = state._animZ;
      const movedD = (typeof lastAX === 'number')
        ? Math.hypot(catRoot.position.x - lastAX, catRoot.position.z - lastAZ) : 0;
      state._animX = catRoot.position.x;
      state._animZ = catRoot.position.z;
      state.modeTimer += safeDt;
      if (state.mode === 'pet') {
        addMood(safeDt * 6.5);
      } else {
        addMood(-safeDt * 0.75);
      }
      if (state.mode === 'eat' && state.propSubState === 'eating') {
        addCraving(-safeDt * 12.5);
      } else {
        const actFactor = (state.mode === 'walk' || state.mode === 'scratch' || state.mode === 'scratch_post' || state.mode === 'scratch_low' || state.mode === 'scratch_flat') ? 1.15 : (state.mode === 'sleep' ? 0.55 : 0.80);
        addCraving(safeDt * 0.72 * (state.cravingRate || 1.0) * actFactor);
      }
      // v10.6: 想上厕所度自然缓慢增长
      const toiletAct = (state.mode === 'sleep' || state.mode === 'loaf') ? 0.65 : 1.0;
      addToilet(safeDt * 0.36 * (state.toiletRate || 1.0) * toiletAct);
      // v10.8: 困困（睡觉需求）与想玩（玩耍需求）自然演化
      if (state.mode === 'sleep') {
        addSleepy(-safeDt * 4.5);
        addPlay(safeDt * 0.16 * (state.playRate || 1.0));
      } else if (state.mode === 'loaf') {
        addSleepy(-safeDt * 1.1);
        addPlay(safeDt * 0.30 * (state.playRate || 1.0));
      } else if (state.mode === 'scratch' || state.mode === 'scratch_post' || state.mode === 'scratch_flat' || state.mode === 'scratch_low') {
        addPlay(-safeDt * 4.8);
        addSleepy(safeDt * 0.85 * (state.sleepyRate || 1.0));
      } else {
        const sleepyAct = (state.mode === 'walk') ? 1.25 : 0.85;
        addSleepy(safeDt * 0.42 * (state.sleepyRate || 1.0) * sleepyAct);
        addPlay(safeDt * 0.48 * (state.playRate || 1.0));
      }
      resetTargets();

      state.earTwitchTimer -= safeDt;
      let earTwitchL = 0, earTwitchR = 0;
      if (state.earTwitchTimer <= 0) {
        if (state.earTwitchTimer > -0.22) {
          const tw = Math.sin((-state.earTwitchTimer / 0.22) * Math.PI) * 0.24;
          if (state.earTwitchSide > 0) earTwitchL = -tw; else earTwitchR = tw;
        } else {
          state.earTwitchTimer = 2.4 + Math.random() * 3.5;
          state.earTwitchSide = Math.random() > 0.5 ? 1 : -1;
        }
      }

      let isMoving = false;
      let rootYOffset = 0;
      let rootZOffset = 0;

      // v10.7.0: call 模式碰撞后滑动窗口防卡死（0.70s 队列，>=0.65s 净位移 < 0.28*liveRatio 则原地抬头）
      if (state.mode !== 'call') {
        state._callHist = null;
        state._callStopped = false;
      } else {
        if (!state._callHist) state._callHist = [];
        state._callHist.push({ t: state.modeTimer, x: catRoot.position.x, z: catRoot.position.z });
        while (state._callHist.length > 1 && (state.modeTimer - state._callHist[0].t) > 0.70) {
          state._callHist.shift();
        }
        if (!state._callStopped && state._callHist.length >= 2) {
          const oldest = state._callHist[0];
          if ((state.modeTimer - oldest.t) >= 0.65) {
            const liveR = Math.max(0.7, catRoot.scale.x / 1.25);
            if (Math.hypot(catRoot.position.x - oldest.x, catRoot.position.z - oldest.z) < 0.28 * liveR) {
              state._callStopped = true;
            }
          }
        }
      }

      const glideMoving = movedD > 0.012 && state.mode !== 'sleep' && state.mode !== 'held' && state.mode !== 'jump';
      if (state.externalWalk && state.mode === 'walk') {
        isMoving = true;
        state.walkPhase += safeDt * 1.18;
      } else if (state.mode === 'walk') {
        // v10.7.0: 禁用无 HPA* 的直线盲走兜底，绝不绕过 HPA* 盲目撞墙
        isMoving = glideMoving;
        if (isMoving) state.walkPhase += safeDt * Math.min(2.4, 0.9 + movedD * 40);
      } else if (glideMoving) {
        // 兜底步态：任何外部逻辑挪动了猫（任务位移、绕圈、进场等）都强制迈腿
        isMoving = true;
        state.walkPhase += safeDt * Math.min(2.4, 0.9 + movedD * 40);
      } else if (state.mode === 'call' || ((state.mode === 'eat' || state.mode === 'scratch') && state.propSubState === 'approach')) {
        const dx = state.targetPos.x - catRoot.position.x;
        const dz = state.targetPos.z - catRoot.position.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 0.14 && !(state.mode === 'call' && state._callStopped)) {
          isMoving = true;
          let steerX = dx, steerZ = dz;
          if (window.CatCollision) {
            const st = window.CatCollision.computeSteeringDirection(
              { name: catName, root: catRoot, state: state, scaleRatio: scaleRatio },
              dx, dz, allCats || null, obstacles || []
            );
            steerX = st.x;
            steerZ = st.z;
          }
          const desiredYaw = Math.atan2(steerX, steerZ);
          state.facingYaw = dampAngle(state.facingYaw, desiredYaw, state.mode === 'call' ? 9.0 : 8.0, safeDt);
          catRoot.rotation.y = state.facingYaw;

          let yawErr = Math.abs(((desiredYaw - state.facingYaw + Math.PI) % (Math.PI * 2)) - Math.PI);
          if (yawErr > Math.PI) yawErr = Math.PI * 2 - yawErr;
          // 先原地转向对准目标方向，再向前迈步（杜绝侧向平移或倒退走路）
          const turnFactor = yawErr > 0.78 ? 0.0 : Math.cos(yawErr);
          const liveRatio = Math.max(0.7, catRoot.scale.x / 1.25);
          const moveSpeed = (state.mode === 'call' ? 0.86 : 0.52) * liveRatio * turnFactor;
          const step = Math.min(moveSpeed * safeDt, dist);
          const prevX = catRoot.position.x, prevZ = catRoot.position.z;
          catRoot.position.x += Math.sin(state.facingYaw) * step;
          catRoot.position.z += Math.cos(state.facingYaw) * step;
          state.walkPhase += safeDt * (state.mode === 'call' ? 1.55 : 1.05) * (0.35 + 0.65 * turnFactor);
          if (Math.hypot(catRoot.position.x - prevX, catRoot.position.z - prevZ) < 0.002) {
            state.stuckTimer += safeDt;
          } else {
            state.stuckTimer = Math.max(0, state.stuckTimer - safeDt * 2.0);
          }
          if (state.stuckTimer > 0.9) {
            state.stuckTimer = 0;
            if (state.mode === 'walk') {
              state.targetPos = pickWalkWaypoint(obstacles || [], bounds);
            } else if (state.mode === 'eat' && state.propSubState === 'approach') {
              state.propSubState = 'eating';
              state.propTimer = 0;
            } else if (state.mode === 'scratch' && state.propSubState === 'approach') {
              state.propSubState = 'scratching';
              state.propTimer = 0;
            }
          }
        } else {
          if (state.mode === 'walk') {
            if (state.modeTimer > 1.5) {
              state.targetPos = pickWalkWaypoint(obstacles || [], bounds);
              state.modeTimer = 0;
            }
          } else if (state.mode === 'call') {
            if (cameraPos) {
              const lookYaw = Math.atan2(cameraPos.x - catRoot.position.x, cameraPos.z - catRoot.position.z);
              state.facingYaw = dampAngle(state.facingYaw, lookYaw, 5.5, safeDt);
              catRoot.rotation.y = state.facingYaw;
            }
            targetRot.neck[0] = -0.18;
            targetRot.head[0] = -0.16;
            targetRot.head[2] = Math.sin(t * 2.2) * 0.08;
            applyMoodTail(targetRot, t, t * 2.2, false);
            if (state.modeTimer > 6.5) state.mode = 'idle';
          } else if (state.mode === 'eat' && state.propSubState === 'approach') {
            state.propSubState = 'eating';
            state.propTimer = 0;
          } else if (state.mode === 'scratch' && state.propSubState === 'approach') {
            state.propSubState = 'scratching';
            state.propTimer = 0;
          }
        }
      }

      state.isMoving = isMoving;
      if (isMoving) {
        // 图一 (v5) 直立自然四拍侧序步态 (BL 0.00 -> FL 0.25 -> BR 0.50 -> FR 0.75) + 捕食者零晃头
        const u = state.walkPhase % 1.0;
        const p = u * Math.PI * 2.0;
        const ampScale = state.mode === 'call' ? 1.16 : 1.0;

        function felineLegAngles(uRaw, isFront) {
          const uu = ((uRaw % 1.0) + 1.0) % 1.0;
          const DUTY = 0.70;
          let upper = 0, lower = 0;
          if (uu < DUTY) {
            const s = uu / DUTY;
            const sSmooth = s + 0.04 * Math.sin(Math.PI * 2.0 * s);
            if (isFront) {
              // Larger natural stride (-0.40 -> +0.40 rad) while staying upright & sturdy!
              upper = (-0.40 + 0.80 * sSmooth) * ampScale;
              lower = 0.06 + 0.11 * Math.sin(Math.PI * s);
            } else {
              upper = (-0.38 + 0.78 * sSmooth) * ampScale;
              lower = 0.08 - 0.16 * sSmooth;
            }
          } else {
            const sw = (uu - DUTY) / (1.0 - DUTY);
            const swEase = sw * sw * (3.0 - 2.0 * sw);
            const liftBell = Math.sin(Math.PI * sw);
            if (isFront) {
              upper = (0.40 - 0.80 * swEase - 0.08 * liftBell) * ampScale;
              lower = 0.06 + 0.64 * Math.pow(Math.max(0, liftBell), 0.85);
            } else {
              upper = (0.40 - 0.78 * swEase - 0.09 * liftBell) * ampScale;
              lower = -0.06 + 0.54 * Math.pow(Math.max(0, liftBell), 0.85);
            }
          }
          return [upper, lower];
        }

        const bl = felineLegAngles(u + 0.00, false);
        const fl = felineLegAngles(u + 0.25, true);
        const br = felineLegAngles(u + 0.50, false);
        const fr = felineLegAngles(u + 0.75, true);

        targetRot.BL_upper[0] = bl[0]; targetRot.BL_lower[0] = bl[1];
        targetRot.FL_upper[0] = fl[0]; targetRot.FL_lower[0] = fl[1];
        targetRot.BR_upper[0] = br[0]; targetRot.BR_lower[0] = br[1];
        targetRot.FR_upper[0] = fr[0]; targetRot.FR_lower[0] = fr[1];

        // 保持自然直立身姿（零刻意压腿下蹲）与微幅重心流动
        rootYOffset = Math.sin(p * 2.0) * 0.0025;
        const pelvisRoll = Math.sin(p) * 0.026;
        const pelvisYaw  = Math.cos(p) * 0.030;
        const spineYaw   = -Math.cos(p) * 0.026;
        const chestYaw   = -Math.cos(p) * 0.022;
        const chestRoll  = -Math.sin(p) * 0.020;

        targetRot.root_pelvis[1] = pelvisYaw;
        targetRot.root_pelvis[2] = pelvisRoll;
        targetRot.spine_mid[1]   = spineYaw;
        targetRot.spine_chest[1] = chestYaw;
        targetRot.spine_chest[2] = chestRoll;

        // 捕食者头部稳定：颈部与头部主动反向抵消躯干偏航/侧倾，走路零晃头
        const totalYaw  = pelvisYaw + spineYaw + chestYaw;
        const totalRoll = pelvisRoll + chestRoll;
        targetRot.neck[0] = 0.0;
        targetRot.neck[1] = -totalYaw * 0.65;
        targetRot.neck[2] = -totalRoll * 0.65;
        targetRot.head[0] = 0.0;
        targetRot.head[1] = -totalYaw * 0.35;
        targetRot.head[2] = -totalRoll * 0.35;

        applyMoodTail(targetRot, t, p, true);
      } else if (state.mode === 'eat') {
        state.propTimer += safeDt;
        const lookYaw = Math.atan2(state.propPos.x - catRoot.position.x, state.propPos.z - catRoot.position.z);
        state.facingYaw = dampAngle(state.facingYaw, lookYaw, 6.5, safeDt);
        catRoot.rotation.y = state.facingYaw;

        if (state.propSubState === 'eating') {
          const eatDur = state.modeDuration > 0 ? state.modeDuration : 4.6;
          const eu = Math.min(1.0, state.propTimer / eatDur);
          const chew = Math.sin(t * 11.0);
          rootYOffset = -0.015;
          rootZOffset = 0.0;
          targetRot.root_pelvis[0] = 0.10;
          targetRot.spine_mid[0]   = 0.14;
          targetRot.spine_chest[0] = 0.18;
          // 脖子自然向前下方探进猫碗（不收双下巴），嘴巴直接贴合猫粮堆！
          targetRot.neck[0]        = 0.42 + chew * 0.055;
          targetRot.head[0]        = 0.18 + chew * 0.075;
          targetRot.head[1]        = Math.sin(t * 2.5) * 0.05;
          // 前腿屈肘俯身 + 后腿微屈膝，四爪稳踩地毯零穿模
          targetRot.FL_upper[0]    =  0.58; targetRot.FL_upper[2] =  0.06;
          targetRot.FL_lower[0]    = -1.12; targetRot.FL_paw[0]   =  0.22;
          targetRot.FR_upper[0]    =  0.58; targetRot.FR_upper[2] = -0.06;
          targetRot.FR_lower[0]    = -1.12; targetRot.FR_paw[0]   =  0.22;
          targetRot.BL_upper[0]    = -0.42; targetRot.BL_upper[2] =  0.05;
          targetRot.BL_lower[0]    =  0.56; targetRot.BL_paw[0]   = -0.18;
          targetRot.BR_upper[0]    = -0.42; targetRot.BR_upper[2] = -0.05;
          targetRot.BR_lower[0]    =  0.56; targetRot.BR_paw[0]   = -0.18;
          applyMoodTail(targetRot, t, t * 2.2, false);

          // 猫粮随进食逐渐减少
          const rem = Math.max(0.12, 1.0 - eu * 0.88);
          kibbleGroup.scale.set(0.55 + 0.45 * rem, rem, 0.55 + 0.45 * rem);
          kibbleGroup.position.y = standH - 0.025 * (1.0 - rem);

          state.munchCooldown -= safeDt;
          if (state.munchCooldown <= 0) {
            playMunch();
            state.munchCooldown = 0.36;
          }
          if (state.propTimer >= eatDur) {
            state.propSubState = 'lookaround';
            state.propTimer = 0;
            spawnHeart();
          }
        } else if (state.propSubState === 'lookaround') {
          // 吃完抬头左右张望
          const lu = Math.min(1.0, state.propTimer / 2.8);
          const look = Math.sin(lu * Math.PI * 2.0) * 0.44;
          targetRot.neck[0] = -0.10;
          targetRot.neck[1] = look * 0.45;
          targetRot.head[0] = -0.08;
          targetRot.head[1] = look * 0.55;
          targetRot.head[2] = look * 0.14;
          applyMoodTail(targetRot, t, t * 2.4, false);
          if (state.propTimer >= 2.8) {
            state.mode = 'idle';
          }
        }
      } else if (state.mode === 'sleep') {
        const br = Math.sin(t * 1.8);
        rootYOffset = -0.142;
        targetRot.root_pelvis[0] = 0.02;
        targetRot.spine_mid[0]   = 0.05 + br * 0.022;
        targetRot.spine_chest[0] = 0.06 - br * 0.018;
        targetRot.neck[0]        = 0.20;
        targetRot.neck[1]        = 0.08;
        targetRot.neck[2]        = 0.02;
        targetRot.head[0]        = 0.12 + br * 0.014;
        targetRot.head[1]        = 0.10;
        targetRot.head[2]        = 0.06;
        targetRot.ear_L[2]       = -0.12;
        targetRot.ear_R[2]       = 0.12;
        // 经典猫科揣手手 (Cat Loaf)：双前臂向后弯折并内收进胸毛下方
        targetRot.FL_upper[0]    =  0.58; targetRot.FL_upper[1] =  0.16; targetRot.FL_upper[2] = -0.18;
        targetRot.FL_lower[0]    =  1.05; targetRot.FL_lower[1] =  0.20; targetRot.FL_lower[2] = -0.46;
        targetRot.FL_paw[0]      =  0.42; targetRot.FL_paw[2]   = -0.22;
        targetRot.FR_upper[0]    =  0.58; targetRot.FR_upper[1] = -0.16; targetRot.FR_upper[2] =  0.18;
        targetRot.FR_lower[0]    =  1.05; targetRot.FR_lower[1] = -0.20; targetRot.FR_lower[2] =  0.46;
        targetRot.FR_paw[0]      =  0.42; targetRot.FR_paw[2]   =  0.22;
        // 后腿收拢紧贴身体两侧
        targetRot.BL_upper[0]    = -1.12; targetRot.BL_upper[2] = -0.04;
        targetRot.BL_lower[0]    =  1.62; targetRot.BL_paw[0]   = -0.36;
        targetRot.BR_upper[0]    = -1.12; targetRot.BR_upper[2] =  0.04;
        targetRot.BR_lower[0]    =  1.62; targetRot.BR_paw[0]   = -0.36;
        targetRot.tail_1[0]      = -0.56; targetRot.tail_1[1] = 0.52;
        targetRot.tail_2[0]      = -0.16; targetRot.tail_2[1] = 0.66;
        targetRot.tail_3[0]      = -0.04; targetRot.tail_3[1] = 0.54 + br * 0.04;

        state.zzzCooldown -= safeDt;
        if (state.zzzCooldown <= 0) {
          spawnZzz();
          state.zzzCooldown = 1.25;
        }
      } else if (state.mode === 'scratch') {
        state.propTimer += safeDt;
        const lookYaw = Math.atan2(state.propPos.x - catRoot.position.x, state.propPos.z - catRoot.position.z);
        state.facingYaw = dampAngle(state.facingYaw, lookYaw, 6.5, safeDt);
        catRoot.rotation.y = state.facingYaw;

        const swL = Math.sin(t * 9.5);
        const swR = Math.sin(t * 9.5 + Math.PI);
        // v10.2.4: 坐姿微仰前胸、双前爪抬起向前伸出，精准搭在剑麻球球面上交替拍打滚动（不再低头挖地）
        rootYOffset = -0.015;
        rootZOffset =  0.045;
        targetRot.root_pelvis[0] = -0.22;
        targetRot.spine_mid[0]   = -0.10;
        targetRot.spine_chest[0] = -0.08;
        targetRot.spine_chest[1] = Math.sin(t * 4.75) * 0.06;
        targetRot.neck[0]        =  0.22;
        targetRot.head[0]        =  0.24;
        targetRot.head[1]        = Math.sin(t * 4.75) * 0.07;
        targetRot.FL_upper[0]    = -1.12 + swL * 0.24; targetRot.FL_upper[2] = -0.05;
        targetRot.FL_lower[0]    =  0.34 + Math.max(0, swL) * 0.26; targetRot.FL_paw[0] = 0.42;
        targetRot.FR_upper[0]    = -1.12 + swR * 0.24; targetRot.FR_upper[2] =  0.05;
        targetRot.FR_lower[0]    =  0.34 + Math.max(0, swR) * 0.26; targetRot.FR_paw[0] = 0.42;
        targetRot.BL_upper[0]    =  0.18; targetRot.BL_upper[2] =  0.05;
        targetRot.BL_lower[0]    = -0.14; targetRot.BL_paw[0]   =  0.04;
        targetRot.BR_upper[0]    =  0.18; targetRot.BR_upper[2] = -0.05;
        targetRot.BR_lower[0]    = -0.14; targetRot.BR_paw[0]   =  0.04;
        applyMoodTail(targetRot, t, t * 3.5, false);

        // 剑麻球随双爪交替抓挠实时旋转
        sisalBall.rotation.x -= safeDt * (4.2 + Math.abs(swL) * 3.5);
        state.scratchCooldown -= safeDt;
        if (state.scratchCooldown <= 0) {
          playScratchSound();
          state.scratchCooldown = 0.32;
        }
        if (state.propTimer >= (state.modeDuration > 0 ? state.modeDuration : 5.5)) {
          spawnHeart();
          state.mode = 'idle';
        }
      } else if (state.mode === 'scratch_post') {
        // v10.2.1: 立式抓猫爬架柱子 / 沙发侧面 —— 后腿撑地站起、脊柱向上充分伸展、双前爪高举交替下抓
        state.propTimer += safeDt;
        const lookYaw = Math.atan2(state.propPos.x - catRoot.position.x, state.propPos.z - catRoot.position.z);
        state.facingYaw = dampAngle(state.facingYaw, lookYaw, 7.0, safeDt);
        catRoot.rotation.y = state.facingYaw;

        const swL = Math.sin(t * 8.4);
        const swR = Math.sin(t * 8.4 + Math.PI);
        const pullL = Math.max(0, -swL);
        const pullR = Math.max(0, -swR);
        rootYOffset = 0.055 + Math.sin(t * 4.2) * 0.012;
        rootZOffset = 0.065;
        // 骨盆与脊柱大幅上仰，呈现出真实的猫科立姿扒柱伸展
        targetRot.root_pelvis[0] = -0.74;
        targetRot.spine_mid[0]   = -0.24;
        targetRot.spine_chest[0] = -0.20;
        targetRot.spine_chest[1] = swL * 0.07;
        targetRot.neck[0]        =  0.22;
        targetRot.head[0]        =  0.24 + Math.sin(t * 4.2) * 0.04;
        targetRot.head[1]        = swL * 0.06;
        // 双前爪高举贴住柱面交替用力向下抓挠
        targetRot.FL_upper[0]    = -1.24 + swL * 0.34; targetRot.FL_upper[2] = -0.08;
        targetRot.FL_lower[0]    =  0.34 + pullL * 0.42; targetRot.FL_paw[0] = 0.36 + pullL * 0.24;
        targetRot.FR_upper[0]    = -1.24 + swR * 0.34; targetRot.FR_upper[2] =  0.08;
        targetRot.FR_lower[0]    =  0.34 + pullR * 0.42; targetRot.FR_paw[0] = 0.36 + pullR * 0.24;
        // 后腿稳稳蹬地支撑体重
        targetRot.BL_upper[0]    =  0.64; targetRot.BL_upper[2] =  0.06;
        targetRot.BL_lower[0]    = -0.38; targetRot.BL_paw[0]   =  0.12;
        targetRot.BR_upper[0]    =  0.64; targetRot.BR_upper[2] = -0.06;
        targetRot.BR_lower[0]    = -0.38; targetRot.BR_paw[0]   =  0.12;
        applyMoodTail(targetRot, t, t * 2.8, false);

        state.scratchCooldown -= safeDt;
        if (state.scratchCooldown <= 0) {
          playScratchSound();
          state.scratchCooldown = 0.29;
        }
        if (state.modeDuration > 0 && state.propTimer >= state.modeDuration) {
          state.mode = 'idle';
        }
      } else if (state.mode === 'scratch_low') {
        // v10.5.2: 低矮薄垫子/软垫微起身轻抓 —— 前胸只微微抬起一点、前爪斜向前下方轻抓垫面，不会高高立起抓空气
        state.propTimer += safeDt;
        const lookYaw = Math.atan2(state.propPos.x - catRoot.position.x, state.propPos.z - catRoot.position.z);
        state.facingYaw = dampAngle(state.facingYaw, lookYaw, 7.0, safeDt);
        catRoot.rotation.y = state.facingYaw;

        const swL = Math.sin(t * 8.8);
        const swR = Math.sin(t * 8.8 + Math.PI);
        const pullL = Math.max(0, swL);
        const pullR = Math.max(0, swR);
        rootYOffset = -0.012;
        rootZOffset = 0.02;
        targetRot.root_pelvis[0] = -0.20;
        targetRot.spine_mid[0]   = -0.05;
        targetRot.spine_chest[0] = -0.02;
        targetRot.spine_chest[1] = swL * 0.05;
        targetRot.neck[0]        =  0.26;
        targetRot.head[0]        =  0.22 + Math.sin(t * 4.4) * 0.035;
        targetRot.head[1]        = swL * 0.05;
        // 前爪斜向前下方搭在薄垫子上交替抓挠
        targetRot.FL_upper[0]    = -0.84 + swL * 0.24; targetRot.FL_upper[2] = -0.06;
        targetRot.FL_lower[0]    =  0.26 + pullL * 0.34; targetRot.FL_paw[0] = 0.34 + pullL * 0.22;
        targetRot.FR_upper[0]    = -0.84 + swR * 0.24; targetRot.FR_upper[2] =  0.06;
        targetRot.FR_lower[0]    =  0.26 + pullR * 0.34; targetRot.FR_paw[0] = 0.34 + pullR * 0.22;
        targetRot.BL_upper[0]    =  0.14; targetRot.BL_upper[2] =  0.05;
        targetRot.BL_lower[0]    = -0.10; targetRot.BL_paw[0]   =  0.04;
        targetRot.BR_upper[0]    =  0.14; targetRot.BR_upper[2] = -0.05;
        targetRot.BR_lower[0]    = -0.10; targetRot.BR_paw[0]   =  0.04;
        applyMoodTail(targetRot, t, t * 2.8, false);

        state.scratchCooldown -= safeDt;
        if (state.scratchCooldown <= 0) {
          playScratchSound();
          state.scratchCooldown = 0.29;
        }
        if (state.modeDuration > 0 && state.propTimer >= state.modeDuration) {
          state.mode = 'idle';
        }
      } else if (state.mode === 'scratch_flat') {
        // v10.2.1: 卧式抓猫抓板 / 抓床 / 抓键盘 —— 前胸压低、臀部微翘、双前爪向前伸展交替向后用力抓挠
        state.propTimer += safeDt;
        const lookYaw = Math.atan2(state.propPos.x - catRoot.position.x, state.propPos.z - catRoot.position.z);
        state.facingYaw = dampAngle(state.facingYaw, lookYaw, 7.0, safeDt);
        catRoot.rotation.y = state.facingYaw;

        const swL = Math.sin(t * 9.2);
        const swR = Math.sin(t * 9.2 + Math.PI);
        const pullL = Math.max(0, swL);
        const pullR = Math.max(0, swR);
        rootYOffset = -0.052;
        rootZOffset = 0.015;
        targetRot.root_pelvis[0] =  0.20;
        targetRot.spine_mid[0]   =  0.12;
        targetRot.spine_chest[0] =  0.18;
        targetRot.spine_chest[1] = swL * 0.05;
        targetRot.neck[0]        =  0.34;
        targetRot.head[0]        =  0.22 + Math.sin(t * 4.6) * 0.04;
        targetRot.head[1]        = swL * 0.06;
        // 双前爪前探交替向后抓挠瓦楞板 / 床单 / 键盘
        targetRot.FL_upper[0]    = -0.96 + swL * 0.30; targetRot.FL_upper[2] = -0.07;
        targetRot.FL_lower[0]    =  0.18 + pullL * 0.44; targetRot.FL_paw[0] = 0.36 + pullL * 0.26;
        targetRot.FR_upper[0]    = -0.96 + swR * 0.30; targetRot.FR_upper[2] =  0.07;
        targetRot.FR_lower[0]    =  0.18 + pullR * 0.44; targetRot.FR_paw[0] = 0.36 + pullR * 0.26;
        // 后腿微蹲蹬稳
        targetRot.BL_upper[0]    = -0.54; targetRot.BL_upper[2] =  0.06;
        targetRot.BL_lower[0]    =  0.80; targetRot.BL_paw[0]   = -0.10;
        targetRot.BR_upper[0]    = -0.54; targetRot.BR_upper[2] = -0.06;
        targetRot.BR_lower[0]    =  0.80; targetRot.BR_paw[0]   = -0.10;
        applyMoodTail(targetRot, t, t * 3.0, false);

        state.scratchCooldown -= safeDt;
        if (state.scratchCooldown <= 0) {
          playScratchSound();
          state.scratchCooldown = 0.27;
        }
        if (state.modeDuration > 0 && state.propTimer >= state.modeDuration) {
          state.mode = 'idle';
        }
      } else if (state.mode === 'groom') {
        const cyc = Math.sin(t * 4.2);
        const wipe = Math.sin(t * 4.2 - 0.8);
        rootYOffset = -0.068;
        rootZOffset = -0.02;
        targetRot.root_pelvis[0] = -0.24;
        targetRot.spine_mid[0]   = -0.06;
        targetRot.spine_chest[0] =  0.04;
        targetRot.spine_chest[1] = -0.06;
        targetRot.neck[0]        =  0.58 + cyc * 0.06;
        targetRot.neck[1]        = -0.18;
        targetRot.neck[2]        = -0.06;
        targetRot.head[0]        =  0.46 + wipe * 0.09;
        targetRot.head[1]        = -0.18;
        targetRot.head[2]        = -0.10 + cyc * 0.05;
        targetRot.FL_upper[0]    =  0.16; targetRot.FL_upper[2] = 0.04;
        targetRot.FL_lower[0]    =  0.04; targetRot.FL_paw[0]   = 0.06;
        targetRot.FR_upper[0]    = -0.98 + cyc * 0.10; targetRot.FR_upper[1] = 0.18; targetRot.FR_upper[2] = 0.24;
        targetRot.FR_lower[0]    = -0.52 + wipe * 0.14; targetRot.FR_lower[1] = 0.12; targetRot.FR_lower[2] = 0.16;
        targetRot.FR_paw[0]      = -0.26 + wipe * 0.08; targetRot.FR_paw[2]   = 0.08;
        targetRot.BL_upper[0]    = -0.52; targetRot.BL_upper[2] = 0.08;
        targetRot.BL_lower[0]    =  0.84; targetRot.BL_paw[0]   = -0.08;
        targetRot.BR_upper[0]    = -0.52; targetRot.BR_upper[2] = -0.08;
        targetRot.BR_lower[0]    =  0.84; targetRot.BR_paw[0]   = -0.08;
        targetRot.tail_1[0]      = -0.32; targetRot.tail_1[1] = 0.36;
        targetRot.tail_2[0]      = -0.12; targetRot.tail_2[1] = 0.44;
        targetRot.tail_3[0]      = -0.04; targetRot.tail_3[1] = 0.38 + Math.sin(t * 2.0) * 0.08;
        if (state.modeTimer >= (state.modeDuration > 0 ? state.modeDuration : 6.0)) {
          state.mode = 'idle';
        }
      } else if (state.mode === 'pet') {
        // v10.5.1: 区分【主动蹭手手】(七七100% / 其他猫30%) 与【乖乖眯眼享受】(其他猫70%)
        if (typeof state.petTargetYaw === 'number') {
          state.facingYaw = dampAngle(state.facingYaw, state.petTargetYaw, 3.0, safeDt);
          catRoot.rotation.y = state.facingYaw;
        }
        const stroke = Math.sin(state.modeTimer * 2.85);
        const press  = 0.5 + 0.5 * Math.sin(state.modeTimer * 2.85 - 0.6);
        if (state.rubHandMode) {
          // 主动抬头蹭手手 + 微拱脊背
          rootYOffset = 0.008 * press;
          targetRot.root_pelvis[0] = -0.04 * press;
          targetRot.spine_mid[0]   = -0.08 - 0.05 * press;
          targetRot.spine_chest[0] = -0.11 - 0.06 * press;
          targetRot.spine_chest[1] = stroke * 0.08;
          targetRot.spine_chest[2] = stroke * 0.10;
          targetRot.neck[0]        = -0.24 - 0.10 * press;
          targetRot.neck[1]        = stroke * 0.20;
          targetRot.neck[2]        = stroke * 0.12;
          targetRot.head[0]        = -0.20 - 0.14 * press;
          targetRot.head[1]        = stroke * 0.26;
          targetRot.head[2]        = stroke * 0.34;
          targetRot.ear_L[2]       = -0.28 - 0.06 * press;
          targetRot.ear_R[2]       =  0.28 + 0.06 * press;
        } else {
          // 乖乖原地眯眼享受轻抚（不主动大幅蹭手）
          const calm = Math.sin(state.modeTimer * 2.2);
          targetRot.spine_chest[0] = -0.03 + calm * 0.012;
          targetRot.neck[0]        = -0.06 + calm * 0.025;
          targetRot.neck[1]        = calm * 0.04;
          targetRot.head[0]        = -0.05 + calm * 0.035;
          targetRot.head[2]        = calm * 0.07;
          targetRot.ear_L[2]       = -0.16;
          targetRot.ear_R[2]       =  0.16;
        }
        applyMoodTail(targetRot, t, t * 2.4, false);

        state.heartCooldown -= safeDt;
        if (state.heartCooldown <= 0) {
          spawnHeart();
          state.heartCooldown = 0.65;
        }
        const petDur = state.modeDuration > 0 ? state.modeDuration : 4.5;
        if (state.modeTimer >= petDur) state.mode = 'idle';
      } else if (state.mode === 'burp') {
        // v10.5.1: 吃完饭轻轻打一个小饱嗝，与头顶「嗝」气泡同步弹出（幅度克制温柔）
        const bt = state.modeTimer;
        if (bt < 0.36) {
          const p = bt / 0.36;
          const pop = Math.sin(p * Math.PI);
          const tinyTilt = Math.sin(p * Math.PI * 2.0) * (1.0 - p);
          rootYOffset = 0.008 * pop;
          targetRot.root_pelvis[0] = -0.015 * pop;
          targetRot.spine_mid[0]   = -0.042 * pop;
          targetRot.spine_chest[0] = -0.062 * pop;
          targetRot.neck[0]        = -0.075 * pop;
          targetRot.head[0]        = -0.055 * pop;
          targetRot.head[2]        = tinyTilt * 0.035;
          targetRot.ear_L[2]       = -0.06 * pop;
          targetRot.ear_R[2]       =  0.06 * pop;
        }
        applyMoodTail(targetRot, t, t * 2.0, false);
        const burpDur = state.modeDuration > 0 ? state.modeDuration : 1.0;
        if (state.modeTimer >= burpDur) state.mode = 'idle';
      } else if (state.mode === 'loaf') {
        // v10.5: 揣手手姿态 (Cat Loaf) —— 双前爪工整对称内折收进胸口下方，后腿紧收，清醒睁眼（偶尔温柔慢眨眼），圆滚滚像小面包
        const br = Math.sin(t * 1.9);
        rootYOffset = -0.148;
        targetRot.root_pelvis[0] = 0.03;
        targetRot.spine_mid[0]   = 0.07 + br * 0.018;
        targetRot.spine_chest[0] = 0.08 - br * 0.015;
        // 脑袋端正微抬（区别于睡觉低头），偶尔好奇看镜头
        let loafHeadYaw = Math.sin(t * 0.35) * 0.12;
        if (cameraPos) {
          const toCam = Math.atan2(cameraPos.x - catRoot.position.x, cameraPos.z - catRoot.position.z);
          let rel = ((toCam - state.facingYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (rel < -Math.PI) rel += Math.PI * 2;
          if (Math.abs(rel) < 1.25) {
            loafHeadYaw = THREE.MathUtils.clamp(rel * 0.42, -0.34, 0.34);
          }
        }
        targetRot.neck[0]        = 0.04;
        targetRot.neck[1]        = loafHeadYaw * 0.40;
        targetRot.neck[2]        = 0.0;
        targetRot.head[0]        = 0.02 + br * 0.012;
        targetRot.head[1]        = loafHeadYaw * 0.60;
        targetRot.head[2]        = Math.sin(t * 0.5) * 0.035;
        targetRot.ear_L[2]       = -0.04;
        targetRot.ear_R[2]       =  0.04;
        // 双前爪深折并对称揣进胸毛正下方（经典揣手手）
        targetRot.FL_upper[0]    =  0.68; targetRot.FL_upper[1] =  0.24; targetRot.FL_upper[2] = -0.26;
        targetRot.FL_lower[0]    =  1.22; targetRot.FL_lower[1] =  0.26; targetRot.FL_lower[2] = -0.58;
        targetRot.FL_paw[0]      =  0.54; targetRot.FL_paw[1]   =  0.12; targetRot.FL_paw[2]   = -0.28;
        targetRot.FR_upper[0]    =  0.68; targetRot.FR_upper[1] = -0.24; targetRot.FR_upper[2] =  0.26;
        targetRot.FR_lower[0]    =  1.22; targetRot.FR_lower[1] = -0.26; targetRot.FR_lower[2] =  0.58;
        targetRot.FR_paw[0]      =  0.54; targetRot.FR_paw[1]   = -0.12; targetRot.FR_paw[2]   =  0.28;
        // 后腿紧收贴合身体两侧
        targetRot.BL_upper[0]    = -1.18; targetRot.BL_upper[2] = -0.04;
        targetRot.BL_lower[0]    =  1.68; targetRot.BL_paw[0]   = -0.40;
        targetRot.BR_upper[0]    = -1.18; targetRot.BR_upper[2] =  0.04;
        targetRot.BR_lower[0]    =  1.68; targetRot.BR_paw[0]   = -0.40;
        // 尾巴乖巧盘在身侧，尖端偶尔轻晃
        targetRot.tail_1[0]      = -0.52; targetRot.tail_1[1] = 0.58;
        targetRot.tail_2[0]      = -0.14; targetRot.tail_2[1] = 0.72;
        targetRot.tail_3[0]      = -0.04; targetRot.tail_3[1] = 0.58 + br * 0.035;
        if (state.modeDuration > 0 && state.modeTimer >= state.modeDuration) {
          state.mode = 'idle';
        }
      } else if (state.mode === 'tease') {
        const side = Math.sin(state.modeTimer * 1.4) >= 0 ? 1 : -1;
        const whip = Math.sin(t * 8.2);
        targetRot.spine_mid[1] = side * 0.16;
        targetRot.spine_chest[1] = side * 0.18;
        targetRot.neck[1] = side * 0.30;
        targetRot.head[1] = side * 0.36;
        targetRot.head[0] = 0.10;
        targetRot.head[2] = -side * 0.12;
        targetRot.tail_1[0] = 0.35 + Math.cos(t * 4.1) * 0.14;
        targetRot.tail_1[1] = whip * 0.42;
        targetRot.tail_2[0] = 0.26;
        targetRot.tail_2[1] = Math.sin(t * 8.2 - 0.75) * 0.55;
        targetRot.tail_3[0] = 0.20;
        targetRot.tail_3[1] = Math.sin(t * 8.2 - 1.5) * 0.65;
        if (state.modeTimer > 4.5) state.mode = 'idle';
      } else if (state.mode === 'stretch') {
        const env = Math.sin(Math.min(state.modeTimer / 3.2, 1.0) * Math.PI);
        const hold = Math.min(1.0, env * 1.55);
        rootYOffset = -0.025 * hold;
        rootZOffset = -0.02 * hold;
        targetRot.root_pelvis[0] = -0.16 * hold;
        targetRot.spine_mid[0] = 0.22 * hold;
        targetRot.spine_chest[0] = 0.26 * hold;
        targetRot.neck[0] = -0.28 * hold;
        targetRot.head[0] = -0.22 * hold;
        targetRot.FL_upper[0] = -0.52 * hold;
        targetRot.FL_lower[0] = 0.22 * hold;
        targetRot.FR_upper[0] = -0.52 * hold;
        targetRot.FR_lower[0] = 0.22 * hold;
        targetRot.BL_upper[0] = 0.20 * hold;
        targetRot.BR_upper[0] = 0.20 * hold;
        targetRot.tail_1[0] = 0.56 * hold;
        targetRot.tail_2[0] = 0.46 * hold;
        targetRot.tail_3[0] = 0.38 * hold;
        targetRot.tail_3[1] = Math.sin(t * 3.5) * 0.18 * hold;
        if (state.modeTimer > 3.2) state.mode = 'idle';
      } else if (state.mode === 'held') {
        // v9.5: 被主人长按提起时的悬空摇晃四爪下垂可爱姿态
        const sway = Math.sin(t * 4.2) * 0.085;
        const padL = Math.sin(t * 6.5) * 0.14;
        const padR = Math.sin(t * 6.5 + Math.PI) * 0.14;
        targetRot.root_pelvis[0] = 0.08;
        targetRot.root_pelvis[2] = sway;
        targetRot.spine_mid[0]   = 0.05;
        targetRot.spine_mid[2]   = sway * 0.7;
        targetRot.spine_chest[2] = -sway * 0.4;
        targetRot.neck[0]        = -0.14;
        targetRot.head[0]        = 0.12;
        targetRot.head[1]        = Math.sin(t * 2.2) * 0.22;
        targetRot.head[2]        = -sway * 0.5;
        targetRot.ear_L[2]       = -0.10;
        targetRot.ear_R[2]       =  0.10;
        // 四肢自然下垂并微微蹬腿
        targetRot.FL_upper[0]    = 0.42 + padL; targetRot.FL_lower[0] = 0.22;
        targetRot.FR_upper[0]    = 0.42 + padR; targetRot.FR_lower[0] = 0.22;
        targetRot.BL_upper[0]    = 0.48 + padR * 0.8; targetRot.BL_lower[0] = 0.16;
        targetRot.BR_upper[0]    = 0.48 + padL * 0.8; targetRot.BR_lower[0] = 0.16;
        targetRot.tail_1[0]      = -0.35; targetRot.tail_1[1] = sway * 2.4;
        targetRot.tail_2[0]      = -0.25; targetRot.tail_2[1] = sway * 2.8;
        targetRot.tail_3[0]      = -0.15; targetRot.tail_3[1] = sway * 3.0;
      } else if (state.mode === 'jump') {
        // v9.8 真实猫科三态生物力学跳跃骨骼动画：
        // 1) jump_down: walk_edge(走至边缘) -> peer_down(头前倾朝下看地) -> push_off(后脚蹬发力) -> air_down(前倾俯冲+前脚张开迎地) -> land_front(前爪先着陆缓冲)
        // 2) jump_level: walk_edge -> crouch_level -> air_level -> land_front
        // 3) jump_up: crouch_up(仰头深蹲蓄力) -> air_up(高仰角爆发上跃) -> land_front
        const jp = state.jumpPhase || 'air_level';
        const pr = Math.max(0, Math.min(1, state.jumpProgress || 0));

        if (jp === 'walk_edge') {
          const w = Math.sin(t * 11.5);
          targetRot.root_pelvis[0] =  0.08;
          targetRot.neck[0]        =  0.18;
          targetRot.head[0]        =  0.14;
          targetRot.FL_upper[0]    =  w * 0.34; targetRot.FL_lower[0] = Math.max(0, -w) * 0.25;
          targetRot.FR_upper[0]    = -w * 0.34; targetRot.FR_lower[0] = Math.max(0,  w) * 0.25;
          targetRot.BL_upper[0]    = -w * 0.32; targetRot.BL_lower[0] = Math.max(0,  w) * 0.25;
          targetRot.BR_upper[0]    =  w * 0.32; targetRot.BR_lower[0] = Math.max(0, -w) * 0.25;
          targetRot.tail_1[0]      =  0.18;     targetRot.tail_2[1]   = Math.sin(t * 5.0) * 0.16;
        } else if (jp === 'peer_down') {
          // 走到台面边缘后：身体微前倾、头明显朝下看地面测距、后腿微蹲蓄力
          const ease = Math.sin(pr * Math.PI * 0.5);
          targetRot.root_pelvis[0] =  0.22 * ease;
          targetRot.spine_mid[0]   =  0.12 * ease;
          targetRot.spine_chest[0] =  0.14 * ease;
          targetRot.neck[0]        =  0.46 * ease;
          targetRot.head[0]        =  0.42 * ease;
          targetRot.ear_L[0]       =  0.16 * ease;
          targetRot.ear_R[0]       =  0.16 * ease;
          targetRot.FL_upper[0]    = -0.18 * ease; targetRot.FL_lower[0] =  0.22 * ease;
          targetRot.FR_upper[0]    = -0.18 * ease; targetRot.FR_lower[0] =  0.22 * ease;
          targetRot.BL_upper[0]    = -0.42 * ease; targetRot.BL_lower[0] =  0.68 * ease;
          targetRot.BR_upper[0]    = -0.42 * ease; targetRot.BR_lower[0] =  0.68 * ease;
          targetRot.tail_1[0]      =  0.26 * ease;
          targetRot.tail_2[0]      =  0.18 * ease;
          targetRot.tail_3[1]      =  Math.sin(t * 10.0) * 0.22;
        } else if (jp === 'push_off') {
          // 后脚猛蹬台面发力，前躯顺势向下探出，前脚开始向前下方张开
          const e = Math.sin(pr * Math.PI * 0.5);
          targetRot.root_pelvis[0] =  0.34 + 0.18 * e;
          targetRot.spine_mid[0]   =  0.12 * e;
          targetRot.neck[0]        =  0.32;
          targetRot.head[0]        =  0.24;
          targetRot.FL_upper[0]    = -0.58 - 0.24 * e; targetRot.FL_lower[0] = 0.08;
          targetRot.FR_upper[0]    = -0.58 - 0.24 * e; targetRot.FR_lower[0] = 0.08;
          targetRot.FL_upper[2]    =  0.15 * e;
          targetRot.FR_upper[2]    = -0.15 * e;
          targetRot.BL_upper[0]    =  0.58 * e; targetRot.BL_lower[0] = -0.18 * e;
          targetRot.BR_upper[0]    =  0.58 * e; targetRot.BR_lower[0] = -0.18 * e;
          targetRot.tail_1[0]      = -0.22;     targetRot.tail_2[0]   = -0.12;
        } else if (jp === 'air_down') {
          // 俯冲下落：躯干前倾朝下，前脚笔直向前下方张开准备先着陆，后腿收在后上方
          const pitchDown = 0.46 - pr * 0.16;
          targetRot.root_pelvis[0] =  pitchDown;
          targetRot.spine_mid[0]   =  0.08;
          targetRot.spine_chest[0] =  0.06;
          targetRot.neck[0]        =  0.18 - pr * 0.12;
          targetRot.head[0]        =  0.18;
          targetRot.FL_upper[0]    = -0.82 - pr * 0.08; targetRot.FL_lower[0] = 0.06;
          targetRot.FR_upper[0]    = -0.82 - pr * 0.08; targetRot.FR_lower[0] = 0.06;
          targetRot.FL_upper[2]    =  0.18;
          targetRot.FR_upper[2]    = -0.18;
          targetRot.BL_upper[0]    =  0.48 - pr * 0.65; targetRot.BL_lower[0] = 0.18 * pr;
          targetRot.BR_upper[0]    =  0.48 - pr * 0.65; targetRot.BR_lower[0] = 0.18 * pr;
          targetRot.tail_1[0]      = -0.32;
          targetRot.tail_2[0]      = -0.22;
          targetRot.tail_3[0]      = -0.12;
        } else if (jp === 'crouch_up') {
          // 向上高跳蓄力：明显抬头盯准上方台面，后臀压低、后腿深蹲折叠
          const c = Math.sin(pr * Math.PI * 0.5);
          targetRot.root_pelvis[0] = -0.18 * c;
          targetRot.spine_mid[0]   = -0.22 * c;
          targetRot.spine_chest[0] = -0.14 * c;
          targetRot.neck[0]        = -0.38 * c;
          targetRot.head[0]        = -0.28 * c;
          targetRot.FL_upper[0]    = -0.32 * c; targetRot.FL_lower[0] = 0.58 * c;
          targetRot.FR_upper[0]    = -0.32 * c; targetRot.FR_lower[0] = 0.58 * c;
          targetRot.BL_upper[0]    = -0.62 * c; targetRot.BL_lower[0] = 0.92 * c;
          targetRot.BR_upper[0]    = -0.62 * c; targetRot.BR_lower[0] = 0.92 * c;
          targetRot.tail_1[0]      = -0.20;     targetRot.tail_3[1]   = Math.sin(t * 14.0) * 0.24;
        } else if (jp === 'air_up') {
          // 向上爆发跃起：前半程大仰角拉升、前爪高伸探台面、后腿全力蹬直，过顶点后放平落地
          const pitchUp = (0.58 - pr * 0.72);
          const stretch = Math.sin(pr * Math.PI);
          targetRot.root_pelvis[0] = -pitchUp;
          targetRot.spine_mid[0]   =  0.18 * stretch;
          targetRot.neck[0]        = -0.24 * (1 - pr);
          targetRot.head[0]        =  0.10;
          targetRot.FL_upper[0]    = -0.84 + pr * 0.14; targetRot.FL_lower[0] = 0.14;
          targetRot.FR_upper[0]    = -0.84 + pr * 0.14; targetRot.FR_lower[0] = 0.14;
          targetRot.BL_upper[0]    =  0.72 * (1 - pr * 0.65); targetRot.BL_lower[0] = -0.24 * (1 - pr);
          targetRot.BR_upper[0]    =  0.72 * (1 - pr * 0.65); targetRot.BR_lower[0] = -0.24 * (1 - pr);
          targetRot.tail_1[0]      = -0.36;
          targetRot.tail_2[0]      = -0.22;
        } else if (jp === 'crouch_level') {
          // 同高度水平跳蓄力：平视对面台面，低蹲后腿发力准备
          const c = Math.sin(pr * Math.PI * 0.5);
          targetRot.root_pelvis[0] =  0.12 * c;
          targetRot.spine_mid[0]   = -0.18 * c;
          targetRot.neck[0]        = -0.12 * c;
          targetRot.head[0]        =  0.04;
          targetRot.FL_upper[0]    = -0.34 * c; targetRot.FL_lower[0] = 0.60 * c;
          targetRot.FR_upper[0]    = -0.34 * c; targetRot.FR_lower[0] = 0.60 * c;
          targetRot.BL_upper[0]    = -0.54 * c; targetRot.BL_lower[0] = 0.84 * c;
          targetRot.BR_upper[0]    = -0.54 * c; targetRot.BR_lower[0] = 0.84 * c;
          targetRot.tail_1[0]      = -0.10;     targetRot.tail_3[1]   = Math.sin(t * 13.0) * 0.22;
        } else if (jp === 'air_level') {
          // 同高度水平跨越：流畅低平抛物线，前爪前伸、后腿后展
          const pitch = (0.45 - pr) * 0.52;
          const stretch = Math.sin(pr * Math.PI);
          targetRot.root_pelvis[0] = -pitch;
          targetRot.spine_mid[0]   =  0.14 * stretch;
          targetRot.neck[0]        = -0.08;
          targetRot.head[0]        =  0.10;
          targetRot.FL_upper[0]    = -0.76; targetRot.FL_lower[0] = 0.12;
          targetRot.FR_upper[0]    = -0.76; targetRot.FR_lower[0] = 0.12;
          targetRot.BL_upper[0]    =  0.64 * stretch + 0.08; targetRot.BL_lower[0] = -0.20 * stretch;
          targetRot.BR_upper[0]    =  0.64 * stretch + 0.08; targetRot.BR_lower[0] = -0.20 * stretch;
          targetRot.tail_1[0]      = -0.22;
          targetRot.tail_2[0]      = -0.14;
        } else {
          // land_front: 前脚先触地吸能缓冲 -> 后脚顺势落地站稳
          const frontAbsorb = Math.sin(Math.min(1, pr / 0.6) * Math.PI);
          const hindAbsorb  = pr > 0.35 ? Math.sin(Math.min(1, (pr - 0.35) / 0.65) * Math.PI) : 0;
          targetRot.root_pelvis[0] =  0.22 * frontAbsorb - 0.08 * hindAbsorb;
          targetRot.spine_mid[0]   = -0.16 * frontAbsorb;
          targetRot.FL_upper[0]    = -0.34 * frontAbsorb; targetRot.FL_lower[0] = 0.68 * frontAbsorb;
          targetRot.FR_upper[0]    = -0.34 * frontAbsorb; targetRot.FR_lower[0] = 0.68 * frontAbsorb;
          targetRot.BL_upper[0]    = -0.24 * hindAbsorb;  targetRot.BL_lower[0] = 0.52 * hindAbsorb;
          targetRot.BR_upper[0]    = -0.24 * hindAbsorb;  targetRot.BR_lower[0] = 0.52 * hindAbsorb;
          targetRot.tail_1[0]      =  0.32 * frontAbsorb;
          targetRot.tail_2[0]      =  0.20 * frontAbsorb;
        }
      } else if (state.mode === 'idle') {
        const breath = Math.sin(t * 2.1);
        targetRot.spine_mid[0] = breath * 0.018;
        targetRot.spine_chest[0] = -breath * 0.016;

        let desiredHeadYaw = Math.sin(t * 0.45) * 0.16;
        if (cameraPos) {
          const toCam = Math.atan2(cameraPos.x - catRoot.position.x, cameraPos.z - catRoot.position.z);
          let rel = ((toCam - state.facingYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (rel < -Math.PI) rel += Math.PI * 2;
          if (Math.abs(rel) < 1.15) {
            desiredHeadYaw = THREE.MathUtils.clamp(rel * 0.45, -0.35, 0.35);
          }
        }
        targetRot.neck[1] = desiredHeadYaw * 0.42;
        targetRot.head[1] = desiredHeadYaw * 0.58;
        targetRot.head[0] = Math.sin(t * 0.8) * 0.04;
        targetRot.head[2] = Math.sin(t * 0.62) * 0.05;

        if (state.mood >= 70) {
          applyMoodTail(targetRot, t, t * 1.6, false);
        } else {
          // 发呆间隔时轻轻摇晃尾巴
          targetRot.tail_1[0] = 0.08 + Math.sin(t * 0.9) * 0.04;
          targetRot.tail_1[1] = Math.sin(t * 1.15) * 0.15;
          targetRot.tail_2[0] = 0.08;
          targetRot.tail_2[1] = Math.sin(t * 1.15 - 0.65) * 0.22;
          targetRot.tail_3[0] = 0.06;
          targetRot.tail_3[1] = Math.sin(t * 1.15 - 1.30) * 0.26;
        }
      }

      targetRot.ear_L[2] += earTwitchL;
      targetRot.ear_R[2] += earTwitchR;

      if (!window._stressMuteRender) {
        if (state.mode === 'sleep') setEyeState('sleep');
        else if (state.mode === 'pet') setEyeState('happy');
        else if (state.mode === 'loaf') setEyeState(((t % 4.6) > 4.18) ? 'happy' : 'open');
        else setEyeState('open');

        const smoothRate = (isMoving || state.mode === 'jump' || state.mode === 'burp') ? 15.0 : 7.5;
        for (let i = 0; i < bones.length; i++) {
          const b = bones[i];
          const tr = targetRot[b.name];
          b.rotation.x = damp(b.rotation.x, tr[0], smoothRate, safeDt);
          b.rotation.y = damp(b.rotation.y, tr[1], smoothRate, safeDt);
          b.rotation.z = damp(b.rotation.z, tr[2], smoothRate, safeDt);
        }

        bones[0].position.y = damp(bones[0].position.y, restLocalPos[0].y + rootYOffset, 10.0, safeDt);
        bones[0].position.z = damp(bones[0].position.z, restLocalPos[0].z + rootZOffset, 10.0, safeDt);

        // 实时驱动 4 组原生 PSD 姿态修正形态键 (0=sleep, 1=groom, 2=scratch, 3=eat)
        if (mesh.morphTargetInfluences && mesh.morphTargetInfluences.length >= 4) {
          const tM0 = (state.mode === 'sleep') ? 1.0 : (state.mode === 'loaf' ? 0.85 : 0.0);
          const tM1 = (state.mode === 'groom') ? 1.0 : 0.0;
          const tM2 = ((state.mode === 'scratch' || state.mode === 'scratch_flat') && state.propSubState === 'scratching') ? 1.0 : (state.mode === 'scratch_post' ? 0.45 : (state.mode === 'scratch_low' ? 0.55 : 0.0));
          const tM3 = (state.mode === 'eat' && state.propSubState === 'eating') ? 1.0 : 0.0;
          const targets = [tM0, tM1, tM2, tM3];
          for (let m = 0; m < 4; m++) {
            const val = damp(mesh.morphTargetInfluences[m], targets[m], 7.5, safeDt);
            mesh.morphTargetInfluences[m] = val;
            for (let fi = 0; fi < furShells.length; fi++) {
              if (furShells[fi].morphTargetInfluences && furShells[fi].morphTargetInfluences.length > m) {
                furShells[fi].morphTargetInfluences[m] = val;
              }
            }
          }
        }

        // 绒毛距离 + 画质档位动态 LOD（近 100% / 中 60% / 远 25%，低画质近 30% / 远隐藏）
        if (furShells.length && state.furEnabled && !state.skeletonVisible) {
          const tier = window.__qualityTier || 'high';
          const camD = cameraPos ? cameraPos.distanceTo(catRoot.position) : 8;
          let ratio = 1.0;
          if (tier === 'low') {
            ratio = camD < 6 ? 0.30 : (camD < 12 ? 0.15 : 0.0);
          } else if (tier === 'medium') {
            ratio = camD < 6 ? 0.60 : (camD < 13 ? 0.35 : 0.15);
          } else {
            ratio = camD < 7 ? 1.0 : (camD < 15 ? 0.60 : 0.25);
          }
          for (let fi = 0; fi < furShells.length; fi++) {
            const fm = furShells[fi];
            const totalV = (fm.userData && fm.userData.totalFurVerts) || 0;
            if (ratio <= 0.01) {
              fm.visible = false;
            } else {
              fm.visible = true;
              if (totalV > 0 && fm.geometry) {
                const count = Math.floor((totalV / 3) * ratio) * 3;
                fm.geometry.setDrawRange(0, count);
              }
            }
          }
        }

        for (let i = hearts.length - 1; i >= 0; i--) {
          const h = hearts[i];
          h.age += safeDt;
          h.spr.position.y += safeDt * 0.36;
          h.spr.position.x += h.vx * safeDt;
          h.spr.material.opacity = Math.max(0, 1.0 - h.age / 1.35);
          if (h.age >= 1.35) {
            heartGroup.remove(h.spr);
            h.spr.material.dispose();
            hearts.splice(i, 1);
          }
        }
      }
    }

    const _focusPt = new THREE.Vector3();
    const _headPt = new THREE.Vector3();
    function getFocusPoint() {
      boneMap.spine_chest.getWorldPosition(_focusPt);
      return _focusPt;
    }

    function getHeadPoint() {
      boneMap.head.getWorldPosition(_headPt);
      return _headPt;
    }

    function getActivePropCollider() {
      if (eatBowlGroup.visible) {
        return { type: 'circle', kind: 'bowl', owner: catName, x: eatBowlGroup.position.x, z: eatBowlGroup.position.z, r: 0.165 };
      }
      if (scratchToyGroup.visible) {
        return { type: 'circle', kind: 'scratch', owner: catName, x: scratchToyGroup.position.x, z: scratchToyGroup.position.z, r: 0.175 };
      }
      return null;
    }

    function isMovingNow() {
      return !!state.isMoving;
    }

    return {
      name: catName, key: opts.key || '', scale: catScale, scaleRatio: scaleRatio, root: catRoot, catRoot, mesh, bones, boneMap, skeleton, state,
      setMode, setFurEnabled, setSkeletonVisible, update, getFocusPoint, getHeadPoint,
      playMeow, playPurr, addMood, getMoodInfo, addCraving, getCravingInfo, getActivePropCollider, isMovingNow
    };
  }

  return { createRiggedCat };
})();
