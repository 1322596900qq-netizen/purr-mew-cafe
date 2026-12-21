/**
 * 四猫多场景互动小屋 · 手机竖屏主控 v9.5
 * - 全量集成 6 大真实开源 3D 场景（全部 1.3x 扩容 + 向下取整间距）
 * - 抗闪烁渲染配置（near=0.35, shadow bias/normalBias, 单一地面高度源）
 * - HPA* 分层寻路 + 真实 3D 射线地毯高度图 + 悬空防穿模放置 + 设施槽位并发上限 + 猫间 PBD 硬分离
 * - 长按 0.65s 转圈进度环提起猫咪并拖拽换位
 * - 手动点击猫砂结块 + 3D 猫砂铲交互清理
 */
(function () {
  'use strict';

  const container     = document.getElementById('canvas-container');
  const loadOverlay   = document.getElementById('loading-overlay');
  const loadSub       = document.getElementById('load-sub');
  const loadTitle     = document.getElementById('load-title');
  const loadFill      = document.getElementById('load-progress-fill');
  const loadPct       = document.getElementById('load-pct');
  const bubblesLayer  = document.getElementById('cat-bubbles-layer');
  const catBubbles    = new Map(); // cat -> { type, emoji, timer, el }
  const BUBBLE_META = {
    dizzy:    { emoji: '😵',   cls: 'bubble-dizzy' },
    happy:    { emoji: '😊',   cls: 'bubble-happy' },
    melt:     { emoji: '😻',   cls: 'bubble-happy' },
    sad:      { emoji: '🥺',   cls: 'bubble-sad' },
    hungry:   { emoji: '🐟',   cls: 'bubble-hungry' },
    yummy:    { emoji: '😋',   cls: 'bubble-happy' },
    mischief: { emoji: '😏',   cls: 'bubble-happy' },
    scratch:  { emoji: '🐾',   cls: 'bubble-happy' },
    curious:  { emoji: '👀',   cls: 'bubble-happy' },
    sleepy:   { emoji: '😴',   cls: 'bubble-happy' },
    lifted:   { emoji: '😳',   cls: 'bubble-dizzy' },
    toilet:   { emoji: '🚽',   cls: 'bubble-hungry' },
    burp:     { emoji: '嗝',   cls: 'bubble-burp', isCuteText: true },
    peek:     { emoji: '👀',   cls: 'bubble-peek' }
  };
  function clearAllBubbles() {
    catBubbles.forEach((b) => { if (b.el && b.el.parentNode) b.el.parentNode.removeChild(b.el); });
    catBubbles.clear();
  }
  function showCatBubble(c, type, durSec) {
    if (!c || !bubblesLayer) return;
    const meta = BUBBLE_META[type] || BUBBLE_META.happy;
    const prev = catBubbles.get(c);
    if (prev && prev.el && prev.el.parentNode) prev.el.parentNode.removeChild(prev.el);
    const el = document.createElement('div');
    el.className = 'cat-bubble ' + meta.cls;
    const em = document.createElement('span');
    em.className = meta.isCuteText ? 'cat-bubble-text-burp' : 'cat-bubble-emoji';
    em.textContent = meta.emoji;
    el.appendChild(em);
    bubblesLayer.appendChild(el);
    catBubbles.set(c, { type, emoji: meta.emoji, timer: durSec || 2.8, el });
  }
  const _bubbleProjV = new THREE.Vector3();
  let _cachedViewW = window.innerWidth, _cachedViewH = window.innerHeight;
  function updateCatBubbles(dt) {
    if (!bubblesLayer || !catBubbles.size) return;
    const rect = { left: 0, top: 0, width: _cachedViewW, height: _cachedViewH };
    catBubbles.forEach((b, c) => {
      b.timer -= dt;
      if (b.timer <= 0) {
        if (b.el && b.el.parentNode) b.el.parentNode.removeChild(b.el);
        catBubbles.delete(c);
        return;
      }
      const sr = c.scaleRatio || 1.0;
      const fp = c.getFocusPoint ? c.getFocusPoint() : c.root.position;
      _bubbleProjV.set(fp.x, fp.y + 0.38 * sr, fp.z);
      _bubbleProjV.project(camera);
      if (_bubbleProjV.z > 1) {
        if (b.vis !== false) { b.el.style.display = 'none'; b.vis = false; }
        return;
      }
      if (b.vis !== true) {
        b.el.style.display = 'inline-flex';
        b.el.style.left = '0px';
        b.el.style.top = '0px';
        b.vis = true;
      }
      const sx = rect.left + (_bubbleProjV.x * 0.5 + 0.5) * rect.width;
      const sy = Math.max(54, rect.top + (-_bubbleProjV.y * 0.5 + 0.5) * rect.height);
      if (b.lx === undefined || Math.abs(sx - b.lx) >= 0.5 || Math.abs(sy - b.ly) >= 0.5) {
        b.lx = sx; b.ly = sy;
        b.el.style.transform = 'translate3d(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px,0) translate(-50%,-100%)';
      }
    });
  }

  let curLoadProgress = 0;
  function showLoadOverlay(titleText, subText, pct) {
    curLoadProgress = Math.max(0, Math.min(100, Math.round(pct || 0)));
    if (loadOverlay) {
      loadOverlay.style.display = 'flex';
      loadOverlay.classList.remove('fade-out');
      loadOverlay.classList.add('room-switching');
    }
    if (loadTitle && titleText) loadTitle.textContent = titleText;
    if (loadSub && subText) loadSub.textContent = subText;
    if (loadFill) loadFill.style.width = curLoadProgress + '%';
    if (loadPct) loadPct.textContent = curLoadProgress + '%';
  }
  function updateLoadProgress(pct, subText) {
    curLoadProgress = Math.max(0, Math.min(100, Math.round(pct || 0)));
    if (loadSub && subText) loadSub.textContent = subText;
    if (loadFill) loadFill.style.width = curLoadProgress + '%';
    if (loadPct) loadPct.textContent = curLoadProgress + '%';
  }
  function hideLoadOverlay() {
    updateLoadProgress(100, '加载完成，欢迎回家～');
    if (loadOverlay) {
      loadOverlay.classList.add('fade-out');
      setTimeout(() => {
        if (loadOverlay && loadOverlay.classList.contains('fade-out')) {
          loadOverlay.style.display = 'none';
        }
      }, 300);
    }
  }
  function spawnPetHearts(clientX, clientY) {
    const emojis = ['💗', '💖', '✨'];
    for (let i = 0; i < 3; i++) {
      const el = document.createElement('div');
      el.className = 'pet-heart-float';
      el.textContent = emojis[i % emojis.length];
      el.style.left = (clientX + (i - 1) * 18) + 'px';
      el.style.top = (clientY - 10 - i * 8) + 'px';
      el.style.animationDelay = (i * 0.08) + 's';
      document.body.appendChild(el);
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 1100);
    }
  }
  const statusEl      = document.getElementById('status-text');
  const decorBtn      = document.getElementById('btn-decor');
  const furBtn        = document.getElementById('btn-fur');
  const colliderBtn   = document.getElementById('btn-collider');
  const dayNightBtn   = document.getElementById('btn-daynight');
  const playDock      = document.getElementById('play-dock');
  const decorDrawer   = document.getElementById('decor-drawer');
  const decorSide     = document.getElementById('decor-side-rail');
  const floatBar      = document.getElementById('item-float-bar');
  const decorCards    = document.getElementById('decor-cards');
  const holdOverlay   = document.getElementById('hold-ring-overlay');
  const holdRingFg    = document.getElementById('hold-ring-fg');
  const scoopBanner    = document.getElementById('scoop-banner');
  const scoopText      = document.getElementById('scoop-banner-text');
  const scoopExitBtn   = document.getElementById('btn-scoop-exit');
  const petBanner      = document.getElementById('pet-banner');
  const petExitBtn     = document.getElementById('btn-pet-exit');
  const petHandOverlay = document.getElementById('pet-hand-overlay');
  const pourBanner     = document.getElementById('pour-banner');
  const pourBannerText = document.getElementById('pour-banner-text');
  const pourExitBtn    = document.getElementById('btn-pour-exit');
  const snapSaveModal  = document.getElementById('snap-save-modal');
  const snapSavePreview = document.getElementById('snap-save-preview');
  const btnSnapSave    = document.getElementById('btn-snap-save');
  const btnSnapDiscard = document.getElementById('btn-snap-discard');
  const snapAlbumModal = document.getElementById('snap-album-modal');
  const snapAlbumGrid  = document.getElementById('snap-album-grid');
  const snapAlbumCount = document.getElementById('snap-album-count');
  const snapAlbumEmpty = document.getElementById('snap-album-empty');
  const snapAlbumFoot  = document.getElementById('snap-album-foot');
  const btnSnapAlbumClose = document.getElementById('btn-snap-album-close');
  const btnSnapToWall  = document.getElementById('btn-snap-to-wall');
  const petHandSvg     = petHandOverlay ? petHandOverlay.querySelector('.pet-hand-svg') : null;
  const followBanner     = document.getElementById('follow-banner');
  const followBannerText = document.getElementById('follow-banner-text');
  const followExitBtn    = document.getElementById('btn-follow-exit');
  const actionButtons = document.querySelectorAll('[data-action]');
  const catTabs       = document.querySelectorAll('.cat-tab');
  const roomTabs      = document.querySelectorAll('.room-tab');

  function setStatus(msg) { if (statusEl) statusEl.textContent = msg; }

  // v12.0 画质档位系统（low / medium / high）：按设备自动分档，可随时切换
  const QUALITY_STORE_KEY = 'purr_mew_quality_v1';
  const QUALITY_PRESETS = {
    low:    { label: '低', maxDpr: 1.0,  shadows: false, shadowInterval: 0, furScale: 0.30 },
    medium: { label: '中', maxDpr: 1.25, shadows: true,  shadowInterval: 4, furScale: 0.60 },
    high:   { label: '高', maxDpr: 1.5,  shadows: true,  shadowInterval: 2, furScale: 1.00 }
  };
  function detectInitialQuality() {
    if (window.__qualityTier && QUALITY_PRESETS[window.__qualityTier]) return window.__qualityTier;
    try {
      const saved = localStorage.getItem(QUALITY_STORE_KEY);
      if (saved && QUALITY_PRESETS[saved]) return saved;
    } catch (e) {}
    const isMobileScreen = Math.min(window.innerWidth || 800, window.innerHeight || 800) <= 480;
    return isMobileScreen ? 'medium' : 'high';
  }
  let currentQuality = detectInitialQuality();
  window.__qualityTier = currentQuality;
  let _shadowFrameCounter = 0;
  let _shadowForceDirty = true;

  // v12.0 关闭 preserveDrawingBuffer，消除移动端每帧全屏拷贝；拍照时 takeSnapshotPhoto 同步 render 后立刻 toDataURL
  const renderer = new THREE.WebGLRenderer({
    antialias: currentQuality !== 'low',
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY_PRESETS[currentQuality].maxDpr));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = QUALITY_PRESETS[currentQuality].shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  container.appendChild(renderer.domElement);
  if (window.__PerfMonitor && window.__PerfMonitor.attachRenderer) {
    window.__PerfMonitor.attachRenderer(renderer);
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#8cc4f2');

  // v12.2: 全局 11 间房统一大气天空穹顶（白天蓝天白云太阳 / 黄昏过渡 / 夜晚繁星弯月）
  const globalSkyUniforms = {
    uNightMix: { value: 0.0 },
    uTime: { value: 0.0 },
    uDim: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(-0.62, 0.44, -0.65).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.65, 0.44, -0.62).normalize() }
  };
  const globalSkyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: globalSkyUniforms,
    vertexShader: `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uNightMix;
      uniform float uTime;
      uniform float uDim;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      varying vec3 vLocalDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0, amp = 0.5;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += amp * noise2(p);
          p = rot * p * 2.04 + vec2(17.1, 31.7);
          amp *= 0.5;
        }
        return v;
      }
      void main() {
        vec3 rawDir = normalize(vLocalDir);
        vec3 dir = normalize(vec3(rawDir.x, rawDir.y + 0.68, rawDir.z));
        float h = clamp(dir.y * 1.15, 0.0, 1.0);
        float nm = clamp(uNightMix, 0.0, 1.0);
        float sunset = sin(nm * 3.14159265);

        vec3 daySky = mix(vec3(0.66, 0.85, 0.99), vec3(0.34, 0.68, 0.97), smoothstep(0.0, 0.42, h));
        daySky = mix(daySky, vec3(0.16, 0.46, 0.88), smoothstep(0.35, 0.92, h));

        vec3 nightSky = mix(vec3(0.13, 0.17, 0.35), vec3(0.06, 0.10, 0.26), smoothstep(0.0, 0.40, h));
        nightSky = mix(nightSky, vec3(0.025, 0.04, 0.14), smoothstep(0.35, 0.95, h));

        vec3 sky = mix(daySky, nightSky, nm);

        float horizonBand = exp(-abs(dir.y - 0.14) * 5.0);
        vec3 sunsetCol = mix(vec3(0.99, 0.62, 0.42), vec3(0.84, 0.44, 0.62), smoothstep(0.08, 0.45, h));
        sky = mix(sky, sunsetCol, sunset * horizonBand * 0.68);

        vec3 sunDir = normalize(uSunDir);
        vec3 moonDir = normalize(uMoonDir);

        float sunVis = clamp(1.0 - nm * 1.45, 0.0, 1.0);
        if (sunVis > 0.001) {
          float sd = max(0.0, dot(dir, sunDir));
          float sunHalo = pow(sd, 7.0) * 0.42 + pow(sd, 42.0) * 0.62;
          float sunDisc = smoothstep(0.9950, 0.9984, sd);
          sky += vec3(1.0, 0.92, 0.72) * sunHalo * sunVis;
          sky = mix(sky, vec3(1.0, 0.99, 0.92), sunDisc * sunVis * 0.98);
        }

        float moonVis = smoothstep(0.32, 0.92, nm);
        if (moonVis > 0.001) {
          float md = max(0.0, dot(dir, moonDir));
          float moonGlow = pow(md, 14.0) * 0.30 + pow(md, 80.0) * 0.50;
          sky += vec3(0.72, 0.84, 1.0) * moonGlow * moonVis;
          float moonMask = smoothstep(0.9955, 0.9978, md);
          vec3 moonOff = normalize(moonDir + vec3(-0.036, 0.022, 0.0));
          float shadowMask = smoothstep(0.9952, 0.9976, dot(dir, moonOff));
          float crescent = clamp(moonMask - shadowMask * 0.90, 0.0, 1.0);
          sky = mix(sky, vec3(0.99, 0.97, 0.86), clamp(crescent + moonMask * 0.18, 0.0, 1.0) * moonVis);
        }

        if (moonVis > 0.01 && dir.y > 0.04) {
          vec2 starUV = vec2(atan(dir.z, dir.x), asin(clamp(dir.y, -1.0, 1.0)));
          vec2 cell = floor(starUV * 62.0);
          vec2 local = fract(starUV * 62.0) - 0.5;
          float rnd = hash21(cell);
          if (rnd > 0.935) {
            float dStar = length(local);
            float twinkle = 0.60 + 0.40 * sin(uTime * (1.8 + fract(rnd * 97.3) * 3.0) + rnd * 62.8);
            float starB = smoothstep(0.28, 0.02, dStar) * twinkle * smoothstep(0.04, 0.24, dir.y);
            vec3 starCol = mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.95, 0.80), fract(rnd * 19.7));
            sky += starCol * starB * moonVis * 1.15;
          }
        }

        if (dir.y > 0.01) {
          vec2 cloudUV = dir.xz / (dir.y + 0.36);
          vec2 drift1 = vec2(uTime * 0.014, uTime * 0.005);
          vec2 drift2 = vec2(-uTime * 0.008, uTime * 0.010);
          float c1 = fbm(cloudUV * 0.92 + drift1);
          float c2 = fbm(cloudUV * 2.05 + drift2 + vec2(4.2, 1.7));
          float cloudMask = smoothstep(0.43, 0.69, c1 * 0.70 + c2 * 0.30);
          cloudMask *= smoothstep(0.02, 0.20, dir.y) * smoothstep(0.98, 0.45, dir.y);
          float shade = smoothstep(0.35, 0.70, fbm(cloudUV * 0.92 + drift1 + vec2(0.09, -0.06)));
          vec3 dayCloud = mix(vec3(0.65, 0.79, 0.94), vec3(1.00, 0.99, 0.97), shade);
          dayCloud = mix(dayCloud, vec3(1.0, 0.80, 0.68), sunset * 0.68);
          vec3 nightCloud = mix(vec3(0.11, 0.15, 0.30), vec3(0.28, 0.35, 0.56), shade);
          sky = mix(sky, mix(dayCloud, nightCloud, nm), cloudMask * mix(0.92, 0.42, nm));
        }
        sky *= mix(0.08, 1.0, clamp(uDim, 0.0, 1.0));
        gl_FragColor = vec4(clamp(sky, 0.0, 1.0), 1.0);
      }
    `
  });
  const globalSkyDome = new THREE.Mesh(new THREE.SphereGeometry(68, 32, 20), globalSkyMat);
  globalSkyDome.name = 'GlobalAtmosphericSkyDome';
  globalSkyDome.renderOrder = -100;
  globalSkyDome.frustumCulled = false;
  globalSkyDome.userData._isHelper = true;
  globalSkyDome.userData.hpaIgnore = true;
  scene.add(globalSkyDome);
  let _globalSkyNightMix = 0.0;
  function updateGlobalSkySunMoon(camPos, tgtPos) {
    const fwd = new THREE.Vector3().subVectors(tgtPos, camPos);
    fwd.y = 0;
    if (fwd.lengthSq() < 0.001) fwd.set(-0.7, 0, -0.7);
    fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    globalSkyUniforms.uSunDir.value.set(
      fwd.x * 0.80 + right.x * 0.40,
      0.44,
      fwd.z * 0.80 + right.z * 0.40
    ).normalize();
    globalSkyUniforms.uMoonDir.value.set(
      fwd.x * 0.80 - right.x * 0.40,
      0.44,
      fwd.z * 0.80 - right.z * 0.40
    ).normalize();
  }

  // v9.5 抗闪烁：拉高 near 0.05 -> 0.35，far 160 -> 130，深度缓冲精度提升 7 倍，根治移动端 Z-fighting
  const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.35, 130);
  let DEFAULT_CAM = new THREE.Vector3(26.0, 19.5, 26.5);
  let DEFAULT_TGT = new THREE.Vector3(0.3, 1.8, -0.3);
  camera.position.copy(DEFAULT_CAM);

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 1.4;
  controls.maxDistance = 88.0;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minPolarAngle = 0.12;
  controls.target.copy(DEFAULT_TGT);
  controls.update();

  // 光照（配置防阴影粉刺 bias / normalBias 并扩大阴影视锥覆盖 1.3x 扩容房间）
  const hemiLight = new THREE.HemisphereLight(0xfff4ea, 0x7a6882, 0.78);
  scene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight(0xfff2e4, 0.92);
  sunLight.position.set(8.0, 14.0, 9.5);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 512;
  sunLight.shadow.mapSize.height = 512;
  sunLight.shadow.bias = -0.0008;
  sunLight.shadow.normalBias = 0.025;
  sunLight.shadow.camera.left = -12; sunLight.shadow.camera.right = 12;
  sunLight.shadow.camera.top = 12;   sunLight.shadow.camera.bottom = -12;
  sunLight.shadow.camera.near = 1.0; sunLight.shadow.camera.far = 42.0;
  scene.add(sunLight);
  const purpleFill = new THREE.PointLight(0xd48cff, 0.25, 22);
  purpleFill.position.set(-1.5, 3.8, -1.0);
  scene.add(purpleFill);
  const lights = { hemi: hemiLight, sun: sunLight, purple: purpleFill };

  function fitShadowCameraToRoom(r) {
    if (!sunLight || !sunLight.shadow || !r || !r.bounds) return;
    const b = r.bounds;
    const halfX = Math.max(6, Math.min(14, (b.maxX - b.minX) * 0.65));
    const halfZ = Math.max(6, Math.min(14, (b.maxZ - b.minZ) * 0.65));
    const span = Math.max(halfX, halfZ);
    sunLight.shadow.camera.left = -span;
    sunLight.shadow.camera.right = span;
    sunLight.shadow.camera.top = span;
    sunLight.shadow.camera.bottom = -span;
    sunLight.shadow.camera.updateProjectionMatrix();
    _shadowForceDirty = true;
  }

  function applyQualityTier(tier, persist) {
    if (!QUALITY_PRESETS[tier]) return;
    currentQuality = tier;
    window.__qualityTier = tier;
    const p = QUALITY_PRESETS[tier];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, p.maxDpr));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = p.shadows;
    sunLight.castShadow = p.shadows;
    renderer.shadowMap.autoUpdate = false;
    _shadowForceDirty = true;
    const qBtn = document.getElementById('btn-quality');
    if (qBtn) qBtn.textContent = '画质:' + p.label;
    if (persist) {
      try { localStorage.setItem(QUALITY_STORE_KEY, tier); } catch (e) {}
    }
  }
  window.PurrQuality = {
    getTier: function () { return currentQuality; },
    setTier: function (t) { applyQualityTier(t, true); },
    cycleTier: function () {
      const order = ['high', 'medium', 'low'];
      const next = order[(order.indexOf(currentQuality) + 1) % order.length];
      applyQualityTier(next, true);
      setStatus('🎛️ 已切换画质档位：' + QUALITY_PRESETS[next].label + '（像素比≤' + QUALITY_PRESETS[next].maxDpr + 'x）');
      return next;
    }
  };
  applyQualityTier(currentQuality, false);
  const qualityBtnEl = document.getElementById('btn-quality');
  if (qualityBtnEl) {
    qualityBtnEl.addEventListener('click', function () { window.PurrQuality.cycleTier(); });
  }

  // HPA* 分层寻路 + 真实 3D 射线地毯高度图引擎
  const hpa = window.HPAPathfinder.createEngine();

  // 多场景管理器
  const roomMgr = window.RoomManager.createManager(scene, lights);
  let room = {
    id: 'bruno',
    name: 'Bruno 暖光工作室',
    obstacles: [],
    staticObstacles: [],
    bounds: { minX: -5.2, maxX: 5.2, minZ: -5.2, maxZ: 5.2 },
    floorPlane: null,
    update: function () {},
    setDayNight: function () {}
  };

  const decor = window.DecorSystem.createDecorSystem(scene, null);

  // v11.6：球追球专用行走（复用 HPA 路径 + 步态动画，基于 _simTime 与倍速一致）
  const ballWalkPaths = new Map();
  function ballWalkTo(c, tx, tz, speed, dt) {
    if (!c || !c.root) return 999;
    let wp = ballWalkPaths.get(c);
    const nowSim = (typeof _simTime === 'number') ? _simTime : (performance.now() * 0.001);
    const needRepath = !wp || (nowSim - wp.t) > 0.7 || Math.hypot(tx - wp.gx, tz - wp.gz) > 0.9;
    if (needRepath) {
      const path = hpa.findPath(c.root.position.x, c.root.position.z, tx, tz, { goalSnapRings: 4 });
      if (!path || !path.length) {
        ballWalkPaths.delete(c);
        if (c.state) c.state.externalWalk = false;
        return 999;
      }
      wp = { path: path, wpIdx: 0, gx: tx, gz: tz, t: nowSim };
      ballWalkPaths.set(c, wp);
      if (!c.state || c.state.mode !== 'walk') {
        c.setMode('walk', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
      }
      if (c.state) c.state.externalWalk = true;
    }
    let guard = 0;
    while (wp.wpIdx < wp.path.length && guard++ < 8) {
      const res = stepAlongPath(c, wp.path, wp.wpIdx, speed, dt);
      if (!res.reachedWp) break;
      wp.wpIdx++;
    }
    const last = wp.path[wp.path.length - 1];
    if (!last) return 999;
    return Math.hypot(last.x - c.root.position.x, last.z - c.root.position.z);
  }
  function ballWalkStop(c) {
    if (!c) return;
    ballWalkPaths.delete(c);
    if (c.state) c.state.externalWalk = false;
  }

  // v11.4：猫猫玩具球（大皮球），房间切换时重建
  if (window.ToyBallSystem) {
    window.ToyBallSystem.init({
      scene: scene,
      camera: camera,
      renderer: renderer,
      hpa: hpa,
      getRoom: function () { return room; },
      getDecorObstacles: function () {
        const out = [];
        if (!decor || !Array.isArray(decor.items)) return out;
        for (let i = 0; i < decor.items.length; i++) {
          const it = decor.items[i];
          if (!it || !it.group) continue;
          const m = it.meta || {};
          if (m.walkableFloor || it.type === 'scratch_board' || it.type === 'rug') continue;
          const p = it.group.position;
          const sc = (it.group.scale && it.group.scale.x) ? it.group.scale.x : 1.0;
          const c = m.collider || {};
          const h = (c.h || m.h || 0.45) * sc;
          if (c.shape === 'circle' || m.r) {
            out.push({ type: 'circle', x: p.x, z: p.z, r: (c.r || m.r || 0.34) * sc, maxY: h, topY: h });
          } else {
            const hx = (c.hx || (c.w ? c.w * 0.5 : 0.34)) * sc;
            const hz = (c.hz || (c.d ? c.d * 0.5 : 0.28)) * sc;
            out.push({ type: 'box', minX: p.x - hx, maxX: p.x + hx, minZ: p.z - hz, maxZ: p.z + hz, maxY: h, topY: h });
          }
        }
        return out;
      },
      getCats: function () { return cats; },
      supportAt: function (x, z) { return sampleSupportAt(x, z).y; },
      isBlocked: function () {
        return isDecorMode || isScoopMode || isPhotoWallMode || (holdState && holdState.lifted);
      },
      isCatBusy: function (c) {
        if (!c) return true;
        if (holdState.lifted && holdState.cat === c) return true;
        if (activePetHand && activePetHand.cat === c) return true;
        if (catTasks.has(c) || activeJumps.has(c) || perchedCats.has(c)) return true;
        if (c._walkCooldown > 0) return true;
        if (c.state) {
          const m = c.state.mode;
          if (m === 'sleep' || m === 'eat' || m === 'pet' || m === 'held' || m === 'jump' || m === 'burp' || m === 'call' ||
              m === 'scratch' || m === 'scratch_post' || m === 'scratch_low' || m === 'scratch_flat') {
            return true;
          }
        }
        return false;
      },
      isCatFree: function (c) {
        if (!c || !c.state) return false;
        if (holdState.lifted && holdState.cat === c) return false;
        if (activePetHand && activePetHand.cat === c) return false;
        if (catTasks.has(c) || activeJumps.has(c) || perchedCats.has(c)) return false;
        if (c._walkCooldown > 0) return false;
        const m = c.state.mode;
        // 仅真正游离（idle / walk / loaf / groom / stretch 且无挂起任务）时才响应玩具球，绝不劫持进食/如厕/睡觉猫
        return m === 'idle' || m === 'walk' || m === 'loaf' || m === 'groom' || m === 'stretch';
      },
      clearCatTask: function (c) { clearCatTask(c); wanderPaths.delete(c); },
      walkTo: function (c, tx, tz, speed, dt) { return ballWalkTo(c, tx, tz, speed, dt); },
      walkStop: function (c) { ballWalkStop(c); },
      showBubble: function (c, type, dur) { showCatBubble(c, type, dur); },
      setControlsEnabled: function (on) { controls.enabled = !!on; },
      setStatus: function (msg) { setStatus(msg); }
    });
  }

  function getCatProf(k) {
    return (window.CatPersonality && window.CatPersonality.getProfile) ? window.CatPersonality.getProfile(k) : {};
  }

  // 四只独立小猫（保持原有 22 骨骼解剖拓扑与 21006 顶点零改动）
  const qiqi = window.RiggedCatController.createRiggedCat(scene, {
    key: 'qiqi', name: '七七', bowlLabel: '七七', scale: 1.25,
    initCraving: getCatProf('qiqi').initCraving, cravingRate: getCatProf('qiqi').cravingRate,
    initToilet: getCatProf('qiqi').initToilet, toiletRate: getCatProf('qiqi').toiletRate,
    initSleepy: getCatProf('qiqi').initSleepy, sleepyRate: getCatProf('qiqi').sleepyRate,
    initPlay: getCatProf('qiqi').initPlay, playRate: getCatProf('qiqi').playRate,
    startPos: { x: -0.6, z: -0.5 }, startYaw: 0.52
  });
  const naiyou = window.RiggedCatController.createRiggedCat(scene, {
    key: 'naiyou', name: '奶油', bowlLabel: '奶油', scale: 1.25,
    initCraving: getCatProf('naiyou').initCraving, cravingRate: getCatProf('naiyou').cravingRate,
    initToilet: getCatProf('naiyou').initToilet, toiletRate: getCatProf('naiyou').toiletRate,
    initSleepy: getCatProf('naiyou').initSleepy, sleepyRate: getCatProf('naiyou').sleepyRate,
    initPlay: getCatProf('naiyou').initPlay, playRate: getCatProf('naiyou').playRate,
    skin: window.NAIYOU_SKIN_DATA || null,
    startPos: { x:  1.1, z: -1.1 }, startYaw: 0.36
  });
  const coco = window.RiggedCatController.createRiggedCat(scene, {
    key: 'coco', name: 'coco', bowlLabel: 'coco', scale: 1.25,
    initCraving: getCatProf('coco').initCraving, cravingRate: getCatProf('coco').cravingRate,
    initToilet: getCatProf('coco').initToilet, toiletRate: getCatProf('coco').toiletRate,
    initSleepy: getCatProf('coco').initSleepy, sleepyRate: getCatProf('coco').sleepyRate,
    initPlay: getCatProf('coco').initPlay, playRate: getCatProf('coco').playRate,
    skin: window.COCO_SKIN_DATA || null,
    startPos: { x:  1.2, z:  1.2 }, startYaw: 0.25
  });
  // v10.9.0：告别流程选择「好的，分开吧...」或分支 B 后，麻薯被小陈带走 —— 永久不再创建
  const FAREWELL_STATE = (window.PhotoAlbumData && window.PhotoAlbumData.getFarewellState)
    ? window.PhotoAlbumData.getFarewellState() : { done: false, deleteMochi: false };
  const MOCHI_GONE = !!(FAREWELL_STATE.done && FAREWELL_STATE.deleteMochi);
  let mashu = MOCHI_GONE ? null : window.RiggedCatController.createRiggedCat(scene, {
    key: 'mashu', name: '麻薯', bowlLabel: '麻薯', scale: 0.95,
    initCraving: getCatProf('mashu').initCraving, cravingRate: getCatProf('mashu').cravingRate,
    initToilet: getCatProf('mashu').initToilet, toiletRate: getCatProf('mashu').toiletRate,
    initSleepy: getCatProf('mashu').initSleepy, sleepyRate: getCatProf('mashu').sleepyRate,
    initPlay: getCatProf('mashu').initPlay, playRate: getCatProf('mashu').playRate,
    skin: window.MASHU_SKIN_DATA || null,
    startPos: { x: -0.5, z:  1.4 }, startYaw: 0.45
  });

  const cats = mashu ? [qiqi, naiyou, coco, mashu] : [qiqi, naiyou, coco];
  const catByKey = mashu ? { qiqi, naiyou, coco, mashu } : { qiqi, naiyou, coco };
  if (!mashu) {
    const mashuTab = document.querySelector('.cat-tab[data-cat="mashu"]');
    if (mashuTab && mashuTab.parentNode) mashuTab.parentNode.removeChild(mashuTab);
    const allTab = document.querySelector('.cat-tab[data-cat="all"]');
    if (allTab) allTab.textContent = '🐾 三猫';
    const moodLabelEl0 = document.getElementById('mood-label');
    if (moodLabelEl0) moodLabelEl0.textContent = '七七';
  }
  let colliderDebug = null;

  let selectedTarget = 'all';
  let hudCat = mashu || qiqi;
  let camGlide = null;
  let isCloseup = false;
  let isDecorMode = false;
  let isScoopMode = false;
  let scoopTargetBox = null;
  let isNight = false;
  let furOn = true;
  let colliderOn = false;

  // 3D 放猫落点光环（绿色=可落脚，红色=被障碍阻挡）
  const dropRingGroup = new THREE.Group();
  const dropRingMat = new THREE.MeshBasicMaterial({ color: 0x3bf08a, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthTest: false });
  const dropPadMat  = new THREE.MeshBasicMaterial({ color: 0x3bf08a, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthTest: false });
  const dropRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 32), dropRingMat);
  dropRingMesh.rotation.x = -Math.PI / 2;
  const dropPadMesh = new THREE.Mesh(new THREE.CircleGeometry(0.32, 32), dropPadMat);
  dropPadMesh.rotation.x = -Math.PI / 2;
  dropRingGroup.add(dropPadMesh, dropRingMesh);
  dropRingGroup.visible = false;
  scene.add(dropRingGroup);

  function setDropRingColor(state) {
    const hex = state === 'perch' ? 0x38bdf8 : (state ? 0x3bf08a : 0xff4d5a);
    dropRingMat.color.setHex(hex);
    dropPadMat.color.setHex(hex);
  }

  function clampCamPos(pos) {
    return new THREE.Vector3(
      THREE.MathUtils.clamp(pos.x, -72.0, 72.0),
      THREE.MathUtils.clamp(pos.y, 0.45, 58.0),
      THREE.MathUtils.clamp(pos.z, -72.0, 72.0)
    );
  }
  function glideCameraTo(camPos, targetPos, duration) {
    camGlide = {
      startCam: camera.position.clone(), endCam: camPos.clone(),
      startTarget: controls.target.clone(), endTarget: targetPos.clone(),
      t: 0, dur: duration || 0.65
    };
  }
  controls.addEventListener('start', function () { camGlide = null; });

  function getActiveCats() { return catByKey[selectedTarget] ? [catByKey[selectedTarget]] : cats; }
  function getTargetLabel() { return catByKey[selectedTarget] ? catByKey[selectedTarget].name : (mashu ? '七七、奶油、coco 和麻薯' : '七七、奶油和 coco'); }

  function getOpenCornerDir() {
    const v = DEFAULT_CAM.clone().sub(DEFAULT_TGT);
    v.y = 0;
    if (v.lengthSq() < 0.01) v.set(1, 0, 1);
    return v.normalize();
  }

  function updateDefaultCameraForRoom(r) {
    const isPortrait = window.innerHeight >= window.innerWidth;
    DEFAULT_CAM = (isPortrait ? r.camPortrait : r.camLandscape)
      ? (isPortrait ? r.camPortrait.clone() : r.camLandscape.clone())
      : new THREE.Vector3(24.0, 18.0, 24.5);
    DEFAULT_TGT = r.target ? r.target.clone() : new THREE.Vector3(0.0, 1.5, 0.0);
  }

  // v11.2：按碰撞体 / 真实台面判定支撑高度，保证拖动与放下时猫永远踩在物体顶面之上
  function sampleColliderTopAt(wx, wz) {
    let best = null;
    const list = (room && room.obstacles) || [];
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o) continue;
      const top = (typeof o.topY === 'number') ? o.topY : o.maxY;
      if (typeof top !== 'number' || top < 0.12) continue;
      let inside = false;
      if (o.type === 'circle') inside = Math.hypot(wx - o.x, wz - o.z) <= (o.r || 0.5) * 0.96;
      else inside = wx >= o.minX && wx <= o.maxX && wz >= o.minZ && wz <= o.maxZ;
      if (!inside) continue;
      if (!best || top > best.y) best = { y: top, name: o.name || '' };
    }
    return best;
  }

  function sampleSupportAt(wx, wz) {
    const floorY = hpa.sampleHeight(wx, wz);
    const col = sampleColliderTopAt(wx, wz);
    const cands = [];
    if (col && col.y > floorY + 0.08) cands.push({ y: col.y, name: col.name || '' });
    // 向下打一条射线找真实台面（沙发坐垫、桌面、圣诞二层楼板等）
    if (hpa.samplePerchAt) {
      const p = hpa.samplePerchAt(wx, wz);
      if (p && typeof p.y === 'number' && p.y > floorY + 0.08) cands.push({ y: p.y, name: '' });
    }
    if (!cands.length) return { y: floorY, onTop: false, name: '', floorY: floorY };
    // 有真实台面就踩真实台面（避免踩在沙发靠背的碰撞体顶端悬空）
    let best = cands[0];
    for (let i = 1; i < cands.length; i++) if (cands[i].y < best.y) best = cands[i];
    return { y: best.y, onTop: true, name: best.name || cands[0].name, floorY: floorY };
  }

  function canDropCatAt(cat, wx, wz) {
    if (!hpa.isWalkable(wx, wz)) return false;
    const sr = cat.scaleRatio || 1.0;
    for (let i = 0; i < cats.length; i++) {
      const other = cats[i];
      if (other === cat) continue;
      const osr = other.scaleRatio || 1.0;
      if (Math.hypot(wx - other.root.position.x, wz - other.root.position.z) < 0.46 * (sr + osr) * 0.5) {
        return false;
      }
    }
    return true;
  }

  function placeCatsForRoom(r) {
    const scales = r.catScale || [1.25, 0.95];
    const spawns = r.spawns || [
      { x: -1.0, z: -0.8 }, { x: 1.5, z: -1.5 },
      { x:  1.6, z:  1.6 }, { x: -0.8, z:  2.0 }
    ];
    const yaws = [0.52, 0.36, 0.25, 0.45];
    const placed = [];
    cats.forEach((c, idx) => {
      const s = idx === 3 ? scales[1] : scales[0];
      const sp = spawns[idx] || spawns[0];
      c.scale = s;
      c.scaleRatio = s / 1.25;
      c.root.scale.setScalar(s);

      // 使用 HPA* 寻找最近的可通行且不与其他猫重叠的出生格
      let fx = sp.x, fz = sp.z;
      const cand = hpa.findNearestWalkable(sp.x, sp.z, 12);
      if (cand) { fx = cand.x; fz = cand.z; }
      for (let tries = 0; tries < 12; tries++) {
        const clash = placed.some((p) => Math.hypot(p.x - fx, p.z - fz) < 0.85 * c.scaleRatio);
        if (!clash) break;
        const rnd = hpa.getRandomWalkablePoint(fx, fz, 0.8);
        if (rnd) { fx = rnd.x; fz = rnd.z; }
      }
      placed.push({ x: fx, z: fz });

      const gy = hpa.sampleHeight(fx, fz) + 0.008;
      c.root.position.set(fx, gy, fz);
      c.root.rotation.y = yaws[idx];
      if (c.state) {
        c.state.externalWalk = false;
        if (c.state.pos && c.state.pos.set) c.state.pos.set(fx, gy, fz);
        c.state.facingYaw = yaws[idx];
        c.state.walkTarget = null;
      }
      c.setMode('walk', { obstacles: r.obstacles || [], bounds: r.bounds || null, cameraPos: camera.position, allCats: cats });
    });
  }

  function rebuildColliderDebug() {
    if (colliderDebug && colliderDebug.group) scene.remove(colliderDebug.group);
    colliderDebug = window.CatCollision.createDebugVisuals(scene, cats, room.obstacles || []);
    colliderDebug.setVisible(colliderOn);
  }

  function exitScoopMode(glideBack) {
    if (!isScoopMode) return;
    isScoopMode = false;
    if (scoopTargetBox && scoopTargetBox.litterCtrl) {
      scoopTargetBox.litterCtrl.setScoopHighlight(false);
    }
    scoopTargetBox = null;
    if (scoopBanner) scoopBanner.classList.add('hidden');
    if (glideBack) glideCameraTo(DEFAULT_CAM, DEFAULT_TGT, 0.65);
  }
  if (scoopExitBtn) scoopExitBtn.addEventListener('click', () => {
    exitScoopMode(true);
    setStatus('已退出手动铲屎模式');
  });

  // v10.5 两步式单猫手部抚摸模式 & 缓慢贴手撸猫浮层控制
  let isPetMode = false;
  let activePetHand = null; // { cat, timer, dur, heartCd }
  const _petHandProjV = new THREE.Vector3();

  function stopPetHand() {
    activePetHand = null;
    if (petHandOverlay) {
      petHandOverlay.classList.remove('active');
      petHandOverlay.classList.add('hidden');
    }
  }

  function enterPetMode() {
    if (isDecorMode) setDecorMode(false);
    exitScoopMode(false);
    exitPourMode(false);
    exitPetMode(false);
    stopFollowCat(false);
    isPetMode = true;
    if (petBanner) petBanner.classList.remove('hidden');
    setActiveBtn('pet');
    setStatus('🖐️ 已进入抚摸模式！轻点任意一只猫猫，伸手慢慢撸它（会蹭手手哦～）');
  }

  function exitPetMode(clearBtn) {
    isPetMode = false;
    stopPetHand();
    if (petBanner) petBanner.classList.add('hidden');
    if (clearBtn) setActiveBtn('');
  }

  if (petExitBtn) petExitBtn.addEventListener('click', () => {
    exitPetMode(true);
    setStatus('已退出抚摸模式');
  });

  // v10.9.2 倒猫粮模式（与铲屎/摸头一致：顶部提示条 + ✕ 退出，退出时镜头推回）
  let isPourMode = false;
  let pendingSnapDataUrl = null;

  function exitPourMode(glideBack) {
    if (!isPourMode) return;
    isPourMode = false;
    if (pourBanner) pourBanner.classList.add('hidden');
    if (glideBack) glideCameraTo(DEFAULT_CAM, DEFAULT_TGT, 0.65);
  }

  function enterPourMode() {
    if (isDecorMode) setDecorMode(false);
    exitScoopMode(false);
    exitPetMode(false);
    stopFollowCat(false);
    const bowls = (decor && decor.findItemsByType) ? decor.findItemsByType('food_bowl') : [];
    if (!bowls.length) {
      setStatus('🥣 房间里还没有猫粮盆哦！点右上角「🛋️ 装修 → 🐾 猫咪」摆一个再倒猫粮～');
      setActiveBtn('');
      return false;
    }
    isPourMode = true;
    setActiveBtn('pour_food');
    if (pourBannerText) pourBannerText.textContent = '🥣 倒猫粮模式：点击猫粮盆倒满粮（✕ 退出推回镜头）';
    if (pourBanner) pourBanner.classList.remove('hidden');
    const preferEmpty = bowls.find((b) => b.foodCtrl && b.foodCtrl.foodLevel <= 0.05) || bowls[0];
    const bx = preferEmpty.group.position.x, bz = preferEmpty.group.position.z;
    const sr = Math.max(1.0, (qiqi.root.scale.x || 1.25) / 1.25);
    const vd = getOpenCornerDir();
    glideCameraTo(clampCamPos(new THREE.Vector3(bx + vd.x * 2.9 * sr, 1.9 * sr, bz + vd.z * 2.9 * sr)), new THREE.Vector3(bx, 0.25, bz), 0.65);
    setStatus('🥣 已进入倒猫粮模式！点击猫粮盆倒满粮，点「✕ 退出」推回镜头～');
    return true;
  }

  function pourIntoBowl(bowl) {
    if (!bowl || !bowl.foodCtrl) return false;
    bowl.foodCtrl.pourFood();
    foodWaveActive = true;
    foodServeTimer = 2.6;
    const bx = bowl.group.position.x, bz = bowl.group.position.z;
    const sr = Math.max(1.0, (qiqi.root.scale.x || 1.25) / 1.25);
    const vd = getOpenCornerDir();
    glideCameraTo(clampCamPos(new THREE.Vector3(bx + vd.x * 2.9 * sr, 1.9 * sr, bz + vd.z * 2.9 * sr)), new THREE.Vector3(bx, 0.25, bz), 0.55);
    const sorted = getActiveCats()
      .filter((c) => c.state && (c.state.craving || 0) >= 10 && !(holdState.lifted && holdState.cat === c) && !activeJumps.has(c))
      .sort((a, b) => (b.state.craving || 0) - (a.state.craving || 0));
    const picked = [];
    for (let i = 0; i < sorted.length && picked.length < 1; i++) {
      const c = sorted[i];
      if (!isCatRoaming(c) && (c.state.craving || 0) < 50) continue;
      clearCatTask(c);
      wanderPaths.delete(c);
      const res = assignBestFacilityTask(c, 'eat', ['food_bowl'], (b) => b.foodCtrl && b.foodCtrl.foodLevel > 0.05, false);
      if (res.ok) {
        picked.push(c.name);
        showCatBubble(c, 'yummy', 2.5);
      }
    }
    setStatus(picked.length
      ? '🥣 倒满啦！「' + picked.join('、') + '」跑来干饭～ 再点其他盆可继续倒，或点「✕ 退出」'
      : '🥣 已倒满这个猫粮盆～ 再点其他盆可继续倒，或点「✕ 退出」推回镜头');
    return true;
  }

  if (pourExitBtn) pourExitBtn.addEventListener('click', () => {
    exitPourMode(true);
    setActiveBtn('');
    setStatus('已退出倒猫粮模式');
  });

  function hideSnapSaveModal() {
    pendingSnapDataUrl = null;
    if (snapSaveModal) snapSaveModal.classList.add('hidden');
  }

  function showSnapSaveModal(dataUrl) {
    pendingSnapDataUrl = dataUrl;
    if (snapSavePreview) snapSavePreview.src = dataUrl;
    if (snapSaveModal) snapSaveModal.classList.remove('hidden');
  }

  async function takeSnapshotPhoto() {
    try {
      renderer.render(scene, camera);
      const dataUrl = renderer.domElement.toDataURL('image/jpeg', 0.82);
      if (!dataUrl || dataUrl.length < 100) {
        setStatus('📷 拍照失败了，请再试一次～');
        return;
      }
      showSnapSaveModal(dataUrl);
      setStatus('📷 已拍好！可以选择保存到首页拍照相册');
    } catch (err) {
      setStatus('📷 拍照失败：' + (err && err.message ? err.message : 'unknown'));
    }
  }

  if (btnSnapDiscard) btnSnapDiscard.addEventListener('click', () => {
    hideSnapSaveModal();
    setActiveBtn('');
    setStatus('已取消保存这张拍照');
  });
  if (btnSnapSave) btnSnapSave.addEventListener('click', async () => {
    if (!pendingSnapDataUrl || !window.SnapshotAlbum) {
      hideSnapSaveModal();
      return;
    }
    const res = await window.SnapshotAlbum.add(pendingSnapDataUrl, {
      title: '小屋拍照',
      room: window.__ACTIVE_ROOM || ''
    });
    hideSnapSaveModal();
    setActiveBtn('');
    if (!res.ok && res.reason === 'full') {
      setStatus('📷 拍照相册已满 100 张，请先在首页相册里删几张再拍～');
    } else if (res.ok) {
      // 新拍的照片会接在相册第 20 页往后，墙上立刻能翻到
      try { if (window.PhotoWallSystem) window.PhotoWallSystem.refreshAllInstances(); } catch (e) {}
      setStatus('📷 已保存到相册第 20 页往后（' + res.count + '/' + res.max + '），点相册墙翻到第 20 页就能看到');
    } else {
      setStatus('📷 保存失败，请再试一次');
    }
  });

  // 首页相册：回忆合照 + 自己放的照片 + 游戏内拍照，全部放在一起
  // 分手完成后 PhotoAlbumData 已经不再返回回忆照片，这里自然只剩自己放的照片和游戏内拍的
  function buildHomeAlbumList(shots) {
    const api = window.PhotoAlbumData;
    const items = [];
    if (api && api.isMemoryMode && api.isMemoryMode()) {
      const mem = (api.getAllMemoryPhotos && api.getAllMemoryPhotos()) || [];
      mem.forEach((m) => {
        if (!m || !m.src) return;
        items.push({ kind: 'memory', src: m.src, title: m.title || '我们的回忆', date: m.date || '', note: m.note || '' });
      });
    } else if (api && api.getPhotosSync) {
      api.getPhotosSync().forEach((p) => {
        if (p && p.src && !p.blank) {
          items.push({ kind: 'upload', src: p.src, title: p.title || '照片', date: p.date || '', note: p.note || '' });
        }
      });
    }
    shots.forEach((s) => {
      items.push({ kind: 'shot', id: s.id, src: s.src, title: s.title || '小屋拍照', date: s.date || '', note: s.note || '' });
    });
    return items;
  }

  let _snapModalRenderGen = 0;
  async function refreshSnapAlbumModal() {
    if (!window.SnapshotAlbum) return;
    const shots = await window.SnapshotAlbum.getAll();
    const list = buildHomeAlbumList(shots);
    const max = window.SnapshotAlbum.getMax();
    if (snapAlbumCount) snapAlbumCount.textContent = list.length + ' 张 · 拍照 ' + shots.length + '/' + max;
    if (snapAlbumGrid) snapAlbumGrid.innerHTML = '';
    if (!list.length) {
      if (snapAlbumEmpty) snapAlbumEmpty.classList.remove('hidden');
      if (snapAlbumFoot) snapAlbumFoot.classList.add('hidden');
      return;
    }
    if (snapAlbumEmpty) snapAlbumEmpty.classList.add('hidden');
    const farewellDone = window.PhotoAlbumData && window.PhotoAlbumData.isMemoryMode
      ? !window.PhotoAlbumData.isMemoryMode()
      : !!(window.FarewellFlow && window.FarewellFlow.isDone && window.FarewellFlow.isDone());
    if (snapAlbumFoot) {
      if (farewellDone && shots.length) snapAlbumFoot.classList.remove('hidden');
      else snapAlbumFoot.classList.add('hidden');
    }
    const renderGen = ++_snapModalRenderGen;
    const BATCH = 18;
    function appendBatch(start) {
      if (!snapAlbumGrid || renderGen !== _snapModalRenderGen) return;
      const frag = document.createDocumentFragment();
      const end = Math.min(list.length, start + BATCH);
      for (let i = start; i < end; i++) {
        const item = list[i];
        const cell = document.createElement('div');
        cell.className = 'snap-album-cell';
        const img = document.createElement('img');
        img.decoding = 'async';
        img.loading = 'lazy';
        img.src = item.src;
        img.alt = item.title || '拍照';
        const meta = document.createElement('div');
        meta.className = 'snap-album-meta';
        const mt = document.createElement('div');
        mt.className = 'snap-album-meta-title';
        mt.textContent = item.title || '拍照';
        const mdate = document.createElement('div');
        mdate.className = 'snap-album-meta-date';
        mdate.textContent = item.date || '';
        meta.appendChild(mt);
        meta.appendChild(mdate);
        cell.addEventListener('click', () => openSnapDetail(item));
        cell.appendChild(img);
        cell.appendChild(meta);
        if (item.kind === 'shot') {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'snap-del';
          del.textContent = '✕';
          del.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            await window.SnapshotAlbum.remove(item.id);
            refreshSnapAlbumModal();
          });
          cell.appendChild(del);
        }
        frag.appendChild(cell);
      }
      snapAlbumGrid.appendChild(frag);
      if (end < list.length) {
        requestAnimationFrame(() => appendBatch(end));
      }
    }
    appendBatch(0);
  }

  async function openSnapAlbumModal() {
    if (snapAlbumModal) snapAlbumModal.classList.remove('hidden');
    await refreshSnapAlbumModal();
  }
  function closeSnapAlbumModal() {
    if (snapAlbumModal) snapAlbumModal.classList.add('hidden');
  }
  if (btnSnapAlbumClose) btnSnapAlbumClose.addEventListener('click', closeSnapAlbumModal);
  if (btnSnapToWall) btnSnapToWall.addEventListener('click', async () => {
    if (!window.SnapshotAlbum) return;
    if (window.PhotoAlbumData && window.PhotoAlbumData.isMemoryMode && window.PhotoAlbumData.isMemoryMode()) {
      setStatus('还在回忆模式里，分手完成后才可以把拍照贴到墙上～');
      return;
    }
    const res = await window.SnapshotAlbum.applyToWallAlbum({ newestFirst: true });
    if (res.reason === 'empty') setStatus('拍照相册是空的，先拍几张再贴墙～');
    else if (res.added > 0) setStatus('🖼️ 已把 ' + res.added + ' 张拍照贴到墙上空白相框' + (res.skipped ? '（还有 ' + res.skipped + ' 张墙位不够）' : ''));
    else setStatus('墙上暂时没有空相框可以贴了');
    closeSnapAlbumModal();
  });

  // v10.9.2 拍照详情
  const snapDetailModal = document.getElementById('snap-detail-modal');
  const snapDetailImg   = document.getElementById('snap-detail-img');
  const snapDetailTitle = document.getElementById('snap-detail-title');
  const snapDetailDate  = document.getElementById('snap-detail-date');
  const btnSnapDetailClose = document.getElementById('btn-snap-detail-close');
  const btnSnapDetailDel   = document.getElementById('btn-snap-detail-del');
  let detailShotId = null;
  function openSnapDetail(shot) {
    if (!snapDetailModal || !shot) return;
    // 只有游戏内拍的照片可以删；回忆合照与自己放的照片只读
    detailShotId = shot.kind === 'shot' ? shot.id : null;
    if (btnSnapDetailDel) btnSnapDetailDel.classList.toggle('hidden', !detailShotId);
    if (snapDetailImg) snapDetailImg.src = shot.src;
    if (snapDetailTitle) snapDetailTitle.textContent = shot.title || '拍照';
    if (snapDetailDate) snapDetailDate.textContent = shot.date || '';
    snapDetailModal.classList.remove('hidden');
  }
  function closeSnapDetail() {
    detailShotId = null;
    if (snapDetailModal) snapDetailModal.classList.add('hidden');
  }
  if (btnSnapDetailClose) btnSnapDetailClose.addEventListener('click', closeSnapDetail);
  if (snapDetailModal) snapDetailModal.addEventListener('click', (e) => { if (e.target === snapDetailModal) closeSnapDetail(); });
  if (btnSnapDetailDel) btnSnapDetailDel.addEventListener('click', async () => {
    if (detailShotId && window.SnapshotAlbum) await window.SnapshotAlbum.remove(detailShotId);
    closeSnapDetail();
    refreshSnapAlbumModal();
  });

  // 给首页 farewell 标题页调用
  window.__openSnapAlbumModal = openSnapAlbumModal;
  window.__applySnapshotsToWall = async function () {
    if (!window.SnapshotAlbum) return { added: 0, reason: 'missing' };
    return window.SnapshotAlbum.applyToWallAlbum({ newestFirst: true });
  };


  function startSingleCatHandPet(c) {
    if (!c || activeJumps.has(c) || (holdState.lifted && holdState.cat === c)) return false;
    clearCatTask(c);
    wanderPaths.delete(c);
    hudCat = c;
    const dur = 4.6;
    const isQiqiCat = (c === qiqi) || (c.state && c.state.catKey === 'qiqi');
    // v10.5.1: 蹭手手概率 —— 七七(INFJ 黏人争宠) 100% 蹭手手，其余普通猫猫 30% 概率蹭手手
    const willRubHand = isQiqiCat ? true : (Math.random() < 0.30);
    c.setMode('pet', { duration: dur, rubHand: willRubHand, cameraPos: camera.position });
    if (c.playPurr) c.playPurr();
    if (c.addMood) c.addMood(10);
    else if (c.state) c.state.mood = Math.min(100, (c.state.mood || 60) + 10);
    activePetHand = { cat: c, timer: 0, dur, heartCd: 0.55, rubHand: willRubHand };
    if (petHandOverlay) {
      petHandOverlay.classList.remove('hidden');
      petHandOverlay.classList.add('active');
    }
    showCatBubble(c, (c.state && c.state.mood >= 82) ? 'melt' : 'happy', 3.0);
    setStatus(willRubHand
      ? ('🖐️ 正伸手慢慢抚摸「' + c.name + '」，它主动凑上来蹭着你的手手呼噜呼噜～ (+10)')
      : ('🖐️ 正伸手慢慢抚摸「' + c.name + '」，它眯着眼睛乖乖享受你的轻抚～ (+10)'));
    // 七七（INFJ · 黏人争宠）：看到你摸别的猫时，78% 概率吃醋跑过来贴贴求关注（但手只撸当前这一只猫！）
    if (c !== qiqi && qiqi && !activeJumps.has(qiqi) && !(holdState.lifted && holdState.cat === qiqi)) {
      const qt = catTasks.get(qiqi);
      if ((!qt || qt.kind === 'play' || qt.kind === 'scratch_furniture') && !perchedCats.has(qiqi) && Math.random() < 0.78) {
        clearCatTask(qiqi);
        wanderPaths.delete(qiqi);
        qiqi.setMode('call', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
        showCatBubble(qiqi, 'curious', 2.8);
        setStatus('🖐️ 正在慢慢撸「' + c.name + '」～ 黏人的七七吃醋争宠，小跑过来求贴贴啦！');
      }
    }
    return true;
  }

  function updatePetHand(dt) {
    if (!activePetHand || !petHandOverlay) return;
    const c = activePetHand.cat;
    activePetHand.timer += dt;
    if (!c || !c.state || c.state.mode !== 'pet' || activePetHand.timer >= activePetHand.dur || (holdState.lifted && holdState.cat === c)) {
      stopPetHand();
      return;
    }
    const sr = c.scaleRatio || 1.0;
    const fp = c.getFocusPoint ? c.getFocusPoint() : c.root.position;
    _petHandProjV.set(fp.x, fp.y + 0.16 * sr, fp.z);
    _petHandProjV.project(camera);
    if (_petHandProjV.z > 1) {
      petHandOverlay.style.display = 'none';
      return;
    }
    petHandOverlay.style.display = 'block';
    petHandOverlay.style.left = '0px';
    petHandOverlay.style.top = '0px';
    const baseX = (_petHandProjV.x * 0.5 + 0.5) * _cachedViewW;
    const baseY = (-_petHandProjV.y * 0.5 + 0.5) * _cachedViewH;
    // 缓慢、温柔的抚摸轨迹（与猫猫 2.85 rad/s 蹭手手节奏同频）
    const ph = activePetHand.timer * 2.85;
    const strokeX = Math.sin(ph) * 18;
    const strokeY = -22 + Math.cos(ph) * 6;
    const tiltDeg = -8 + Math.sin(ph) * 12;
    const sx = baseX + strokeX - 24;
    const sy = Math.max(62, baseY + strokeY - 10);
    petHandOverlay.style.transform = 'translate3d(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px,0)';
    if (petHandSvg) {
      petHandSvg.style.transform = 'rotate(' + tiltDeg.toFixed(1) + 'deg) scale(' + (0.96 + 0.06 * Math.sin(ph - 0.6)).toFixed(3) + ')';
    }
    activePetHand.heartCd -= dt;
    if (activePetHand.heartCd <= 0) {
      activePetHand.heartCd = 1.05;
      spawnPetHearts(baseX, Math.max(70, baseY - 18));
    }
  }

  const perchedCats = new Map(); // cat -> { x, y, z, timer }
  const activeJumps = new Map(); // cat -> { sx, sy, sz, tx, ty, tz, apexY, phase, t, crouchDur, airDur, landDur }

  function isPointInRoomBounds(x, z, pad) {
    if (!room || !room.bounds) return true;
    const p = typeof pad === 'number' ? pad : 0.35;
    const b = room.bounds;
    return x >= b.minX + p && x <= b.maxX - p && z >= b.minZ + p && z <= b.maxZ - p;
  }

  // 统一猫 AI 状态复位入口：切房、告别暂停/恢复、重烘焙 HPA、模式切换共用，杜绝状态残留
  function resetAllCatAI(opts) {
    opts = opts || {};
    cancelHoldCat();
    controls.enabled = true;
    if (activePetHand) {
      activePetHand = null;
      if (petHandOverlay) {
        petHandOverlay.classList.remove('active');
        petHandOverlay.classList.add('hidden');
      }
    }
    catTasks.clear();
    wanderPaths.clear();
    ballWalkPaths.clear();
    wantEatAfterJump.clear();
    wantToiletAfterJump.clear();
    perchedCats.clear();
    activeJumps.clear();
    catAutoState.clear();
    if (window.ToyBallSystem && window.ToyBallSystem.resetState) {
      try { window.ToyBallSystem.resetState(); } catch (e) {}
    } else if (window.__BALL_BUSY_CATS) {
      window.__BALL_BUSY_CATS.clear();
    }
    for (let i = 0; i < cats.length; i++) {
      const c = cats[i];
      if (!c) continue;
      c._walkCooldown = 0;
      c._facilityBackoff = 0;
      if (c._walkWatch) c._walkWatch.length = 0;
      if (c.state) {
        c.state.externalWalk = false;
        c.state.isMoving = false;
      }
      if (!opts.keepMode && c.setMode) {
        c.setMode('idle');
      }
    }
    if (opts.clearBubbles) clearAllBubbles();
  }

  let isRoomBusy = false;
  async function switchToRoom(roomId, instantCam) {
    if (roomMgr.isSwitching()) return;
    isRoomBusy = true;
    // 一进房间就先切音乐：圣诞房间立刻暂停原音乐，只留圣诞歌单
    window.__PENDING_ROOM = roomId;
    if (window.MusicManager) {
      try { window.MusicManager.setRoom(roomId); } catch (e) {}
    }
    if (isDecorMode) setDecorMode(false);
    if (typeof exitPhotoWallMode === 'function') exitPhotoWallMode(true);
    exitScoopMode(false);
    resetAllCatAI({ clearBubbles: true });

    roomTabs.forEach((t) => t.classList.toggle('active', t.getAttribute('data-room') === roomId));
    showLoadOverlay('🐾 正在切换房间...', '准备离线解压 3D 场景模型...', 8);
    setStatus('⏳ 正在加载房间，请稍候...');

    await new Promise((r) => setTimeout(r, 16));

    try {
      updateLoadProgress(22, '正在离线解压并解析 3D 房间模型...');
      const built = await roomMgr.switchRoom(roomId, isNight);
      if (!built) {
        isRoomBusy = false;
      hideLoadOverlay();
        return;
      }
      room = built;
      if (window.RoomRenovation) {
        if (!window.__ALL_VISITED_ROOMS) window.__ALL_VISITED_ROOMS = [];
        if (window.__ALL_VISITED_ROOMS.indexOf(room) === -1) window.__ALL_VISITED_ROOMS.push(room);
        window.RoomRenovation.ensureRoomState(room, scene);
        window.RoomRenovation.hideInactiveShells(room, window.__ALL_VISITED_ROOMS);
        const savedReno = window.RoomRenovation.getSavedMode(room.id);
        window.RoomRenovation.setRoomShellActive(room, scene, savedReno === 'empty' || savedReno === 'decoupled');
      }

      updateDefaultCameraForRoom(room);
      fitShadowCameraToRoom(room);
      updateLoadProgress(40, '正在分片烘焙高度场与 HPA* 寻路图...');
      await new Promise((r) => setTimeout(r, 0));

      const avgRatio = (room.catScale && room.catScale[0]) ? (room.catScale[0] / 1.25) : 1.4;
      await hpa.bakeRoomAsync(room, Math.min(0.64, 0.27 * avgRatio), (frac) => {
        const p = 40 + frac * 48;
        updateLoadProgress(p, '正在烘焙寻路与家具高度场 (' + Math.round(frac * 100) + '%)...');
      });

      updateLoadProgress(92, '正在布置无穿模初始家具与四只小猫...');
      await new Promise((r) => setTimeout(r, 0));

      decor.switchRoom(room, room.id, room.defaultDecor, undefined, hpa);
      if (window.RoomRenovation && window.RoomRenovation.getSavedMode(room.id) === 'decoupled') {
        const PET_DEFAULT_SET = { food_bowl: 1, litter_box: 1, cat_bed: 1, scratch_ball: 1, cat_tree: 1, scratch_board: 1, photo_wall: 1 };
        const hasDecoupledFurn = (decor.items || []).some((it) => {
          if (!it || !it.type || PET_DEFAULT_SET[it.type]) return false;
          return true;
        });
        if (!hasDecoupledFurn) {
          window.RoomRenovation.setRoomShellActive(room, scene, false);
          window.RoomRenovation.saveMode(room.id, 'original');
          await hpa.bakeRoomAsync(room, Math.min(0.64, 0.27 * avgRatio));
        }
      }
      decor.setNightMode(isNight);

      placeCatsForRoom(room);
      if (window.ToyBallSystem) {
        try { window.ToyBallSystem.setRoom(room, scene); } catch (e) { console.warn('toy ball setRoom failed', e); }
      }
      if (colliderOn) rebuildColliderDebug();

      selectedTarget = 'all';
      isCloseup = false;
      catTabs.forEach((t) => t.classList.toggle('active', t.getAttribute('data-cat') === 'all'));

      if (instantCam) {
        camGlide = null;
        camera.position.copy(DEFAULT_CAM);
        controls.target.copy(DEFAULT_TGT);
        controls.update();
      } else {
        glideCameraTo(DEFAULT_CAM, DEFAULT_TGT, 0.72);
      }
      updateGlobalSkySunMoon(DEFAULT_CAM, DEFAULT_TGT);

      isRoomBusy = false;
      hideLoadOverlay();
      setStatus('🐾 已进入「' + (room.name || roomId) + '」· 轻点猫猫看面板 / 摸头伸手撸猫 / 长按提猫放高处！');
      window.__V90_READY = true;
      window.__V95_READY = true;
      window.__V96_READY = true;
      window.__ACTIVE_ROOM = room.id;
      window.__PENDING_ROOM = room.id;
      // v10.9.0：回忆相册按房间分组，切房间后刷新墙上照片
      if (window.PhotoWallSystem && window.PhotoWallSystem.refreshAllInstances) {
        try { window.PhotoWallSystem.refreshAllInstances(); } catch (e) {}
      }
      try { showRoomIntroTitle(room.id); } catch (e) {}
    } catch (err) {
      isRoomBusy = false;
      console.error('Switch room failed:', err);
      updateLoadProgress(100, '场景加载失败：' + (err && err.message ? err.message : err));
      setStatus('⚠️ 场景切换失败：' + (err && err.message ? err.message : err));
      setTimeout(hideLoadOverlay, 1200);
    }
  }

  roomTabs.forEach((tab) => {
    tab.addEventListener('click', function () {
      const rid = tab.getAttribute('data-room');
      if (rid && rid !== roomMgr.getActiveId()) switchToRoom(rid, false);
    });
  });

  // v10.5.2 点击猫猫标签持续镜头跟随（保留自由旋转缩放，底部展示 ❌ 取消跟随 xxx）
  let followCat = null;
  const _followLastFp = new THREE.Vector3();
  const _followCurFp  = new THREE.Vector3();
  const _followDelta  = new THREE.Vector3();
  let _followHasLast  = false;

  function startFollowCat(c) {
    if (!c) return;
    followCat = c;
    _followHasLast = false;
    if (followBannerText) followBannerText.textContent = '🎯 镜头跟随中：' + c.name;
    if (followExitBtn) followExitBtn.textContent = '❌ 取消跟随 ' + c.name;
    if (followBanner) followBanner.classList.remove('hidden');
  }

  function stopFollowCat(resetTab) {
    const prevName = followCat ? followCat.name : '';
    followCat = null;
    _followHasLast = false;
    if (followBanner) followBanner.classList.add('hidden');
    if (resetTab) {
      selectedTarget = 'all';
      catTabs.forEach((t) => t.classList.toggle('active', t.getAttribute('data-cat') === 'all'));
      if (prevName) setStatus('已取消镜头跟随「' + prevName + '」，可自由查看房间～');
    }
  }

  function updateFollowCamera(dt) {
    if (!followCat || isDecorMode || isPhotoWallMode) return;
    const fp = followCat.getFocusPoint ? followCat.getFocusPoint() : followCat.root.position;
    _followCurFp.copy(fp);
    if (camGlide) {
      camGlide.et.copy(_followCurFp);
      _followLastFp.copy(_followCurFp);
      _followHasLast = true;
      return;
    }
    if (!_followHasLast) {
      _followLastFp.copy(_followCurFp);
      _followHasLast = true;
      return;
    }
    _followDelta.subVectors(_followCurFp, _followLastFp);
    const alpha = Math.min(1, dt * 8.5);
    const stepX = _followDelta.x * alpha;
    const stepY = _followDelta.y * alpha;
    const stepZ = _followDelta.z * alpha;
    controls.target.x += stepX;
    controls.target.y += stepY;
    controls.target.z += stepZ;
    camera.position.x += stepX;
    camera.position.y += stepY;
    camera.position.z += stepZ;
    _followLastFp.x += stepX;
    _followLastFp.y += stepY;
    _followLastFp.z += stepZ;
  }

  if (followExitBtn) {
    followExitBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      stopFollowCat(true);
    });
  }

  function selectCatTarget(targetKey) {
    selectedTarget = targetKey;
    isCloseup = false;
    const closeupBtn = document.querySelector('[data-action="closeup"]');
    if (closeupBtn) closeupBtn.classList.remove('active');
    catTabs.forEach((t) => t.classList.toggle('active', t.getAttribute('data-cat') === targetKey));
    if (catByKey[targetKey]) {
      const c = catByKey[targetKey];
      hudCat = c;
      const fp = c.getFocusPoint();
      const sr = c.scaleRatio || 1.0;
      const yaw = (c.root && typeof c.root.rotation.y === 'number') ? c.root.rotation.y : c.state.facingYaw;
      const dist = 1.95 * sr;
      startFollowCat(c);
      glideCameraTo(clampCamPos(new THREE.Vector3(
        fp.x + Math.sin(yaw + 0.25) * dist,
        Math.max(0.62, fp.y + 0.45 * sr),
        fp.z + Math.cos(yaw + 0.25) * dist
      )), fp, 0.6);
      setStatus('🎯 已锁定镜头持续跟随「' + c.name + '」，点下方「❌ 取消跟随」可随时解除～');
    } else {
      stopFollowCat(false);
      glideCameraTo(DEFAULT_CAM, DEFAULT_TGT, 0.65);
      setStatus('🐾 已切回「' + (room.name || '全景视角') + '」');
    }
  }
  catTabs.forEach((tab) => {
    tab.addEventListener('click', function () {
      if (isDecorMode) setDecorMode(false);
      exitScoopMode(false);
      selectCatTarget(tab.getAttribute('data-cat'));
    });
  });

  function toggleDayNight() {
    isNight = !isNight;
    if (room && room.setDayNight) room.setDayNight(isNight);
    decor.setNightMode(isNight);
    if (dayNightBtn) dayNightBtn.textContent = isNight ? '🌙' : '☀️';
    setStatus(isNight ? '🌙 夜晚模式：氛围灯与夜景烘焙已点亮' : '☀️ 白天模式：温暖日光已开启');
  }
  if (dayNightBtn) dayNightBtn.addEventListener('click', toggleDayNight);

  if (furBtn) {
    furBtn.addEventListener('click', function () {
      furOn = !furOn;
      cats.forEach((c) => c.setFurEnabled(furOn));
      furBtn.classList.toggle('active', furOn);
      setStatus(furOn ? '✨ 已开启柔顺绒毛' : '已关闭绒毛');
    });
  }
  if (colliderBtn) {
    colliderBtn.addEventListener('click', function () {
      colliderOn = !colliderOn;
      rebuildColliderDebug();
      colliderBtn.classList.toggle('active', colliderOn);
      setStatus(colliderOn ? '🛡️ 已显示猫与家具碰撞体' : '已隐藏碰撞体');
    });
  }

  // === Cozy Room 竖屏装修模式 ===
  let currentDecorCat = 'all';
  function renderDecorCards() {
    if (!decorCards) return;
    decorCards.innerHTML = '';
    (decor.getAllPlaceableCatalog ? decor.getAllPlaceableCatalog() : decor.CATALOG).filter((it) => currentDecorCat === 'all' || it.cat === currentDecorCat).forEach((item) => {
      const btn = document.createElement('button');
      btn.className = 'decor-card';
      btn.dataset.id = item.id;
      btn.innerHTML = '<span class="dc-ico">' + item.icon + '</span><span class="dc-name">' + item.name + '</span>';
      btn.addEventListener('click', function () {
        const b = room.bounds || { minX: -3, maxX: 3, minZ: -3, maxZ: 3 };
        const cx = (b.minX + b.maxX) * 0.5 + (Math.random() - 0.5) * 1.8;
        const cz = (b.minZ + b.maxZ) * 0.5 + (Math.random() - 0.5) * 1.8;
        const added = decor.addItem(item.id, cx, cz, 0);
        decor.selectItem(added);
        decor.saveToStorage();
        if (colliderOn) rebuildColliderDebug();
        updateFloatBar();
        setStatus('🛋️ 已摆放「' + item.name + '」，单指拖拽即可自由布置当前房间～');
      });
      decorCards.appendChild(btn);
    });
  }
  document.querySelectorAll('.decor-cat-tab').forEach((tab) => {
    tab.addEventListener('click', function () {
      document.querySelectorAll('.decor-cat-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      currentDecorCat = tab.getAttribute('data-dcat') || 'all';
      renderDecorCards();
    });
  });

  function updateFloatBar() {
    if (!floatBar) return;
    if (!isDecorMode || !decor.getSelected()) { floatBar.classList.add('hidden'); return; }
    const sp = decor.getSelectedScreenPos(camera, window.innerWidth, window.innerHeight);
    if (!sp) { floatBar.classList.add('hidden'); return; }
    floatBar.classList.remove('hidden');
    floatBar.style.left = Math.max(78, Math.min(window.innerWidth - 78, sp.x)) + 'px';
    floatBar.style.top  = Math.max(138, Math.min(window.innerHeight - 230, sp.y - 24)) + 'px';
  }

  function setDecorMode(on) {
    isDecorMode = !!on;
    if (isDecorMode) { exitScoopMode(false); cancelHoldCat(); }
    if (decorBtn) decorBtn.classList.toggle('active', isDecorMode);
    if (playDock) playDock.classList.toggle('hidden', isDecorMode);
    if (decorDrawer) decorDrawer.classList.toggle('hidden', !isDecorMode);
    if (decorSide) decorSide.classList.toggle('hidden', !isDecorMode);
    // v11.0：已取消房间家具解耦，装修侧栏不再提供「解耦」入口
    const railDecoupleBtn = document.getElementById('rail-decouple');
    if (railDecoupleBtn) railDecoupleBtn.classList.add('hidden');
    decor.setGridVisible(isDecorMode);
    if (isDecorMode) {
      renderDecorCards();
      glideCameraTo(DEFAULT_CAM, DEFAULT_TGT, 0.55);
      setStatus('🛋️ 装修模式：点击卡片添加家具，单指拖拽即可布置当前房间');
    } else {
      decor.selectItem(null);
      updateFloatBar();
      decor.saveToStorage();
      if (colliderOn) rebuildColliderDebug();
      setStatus('✨ 装修已独立保存到「' + (room.name || '当前房间') + '」！');
    }
  }
  if (decorBtn) decorBtn.addEventListener('click', () => setDecorMode(!isDecorMode));
  const doneBtn = document.getElementById('btn-decor-done');
  if (doneBtn) doneBtn.addEventListener('click', () => setDecorMode(false));

  const floatOk = document.getElementById('float-ok');
  const floatRot = document.getElementById('float-rot');
  const floatDel = document.getElementById('float-del');
  if (floatOk) floatOk.addEventListener('click', () => { decor.selectItem(null); decor.saveToStorage(); updateFloatBar(); });
  if (floatRot) floatRot.addEventListener('click', () => { decor.rotateSelected(); if (colliderOn) rebuildColliderDebug(); });
  if (floatDel) floatDel.addEventListener('click', () => { decor.deleteSelected(); updateFloatBar(); if (colliderOn) rebuildColliderDebug(); });

  const railRot = document.getElementById('rail-rot');
  const railUndo = document.getElementById('rail-undo');
  const railNight = document.getElementById('rail-night');
  const railSave = document.getElementById('rail-save');
  if (railRot) railRot.addEventListener('click', () => { if (decor.getSelected()) decor.rotateSelected(); });
  if (railUndo) railUndo.addEventListener('click', () => { decor.undo(); updateFloatBar(); if (colliderOn) rebuildColliderDebug(); });
  if (railNight) railNight.addEventListener('click', toggleDayNight);
  if (railSave) railSave.addEventListener('click', () => { decor.saveToStorage(); setDecorMode(false); });

  // =========================================================================
  // 指针交互：1) 装修拖拽  2) 手动铲屎点击结块  3) 长按 0.65s 转圈提猫换位
  // =========================================================================
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let isDraggingItem = false;

  const HOLD_DURATION_MS = 650;
  const HOLD_RING_DELAY_MS = 140;
  const HOLD_RING_CIRCUM = 157.08;
  const holdState = {
    active: false,
    lifted: false,
    cat: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    startTime: 0,
    lastValidX: 0,
    lastValidZ: 0,
    dropMode: 'floor',
    perchX: 0,
    perchY: 0,
    perchZ: 0,
    perchName: ''
  };

  function cancelHoldCat() {
    if (holdState.lifted && holdState.cat) {
      const c = holdState.cat;
      const gy = hpa.sampleHeight(holdState.lastValidX, holdState.lastValidZ) + 0.008;
      c.root.position.set(holdState.lastValidX, gy, holdState.lastValidZ);
      c.setMode('idle');
      controls.enabled = true;
    }
    holdState.active = false;
    holdState.lifted = false;
    holdState.cat = null;
    if (holdOverlay) holdOverlay.classList.add('hidden');
    if (holdRingFg) holdRingFg.style.strokeDashoffset = String(HOLD_RING_CIRCUM);
    dropRingGroup.visible = false;
  }

  function findCatByHitMesh(obj) {
    for (let i = 0; i < cats.length; i++) {
      let cur = obj;
      while (cur) {
        if (cur === cats[i].root || cur === cats[i].mesh) return cats[i];
        cur = cur.parent;
      }
    }
    return null;
  }

  function getNDC(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    pointer.x = ((cx - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((cy - rect.top) / rect.height) * 2 + 1;
    return { cx, cy };
  }

  // =========================================================================
  // v9.9.1 挂墙 47 图相册集视角 & 照片 3D 翻转看背面字交互闭环
  // =========================================================================
  const pwHud           = document.getElementById('photo-wall-hud');
  const pwTitleEl       = document.getElementById('pw-title');
  const pwSubEl         = document.getElementById('pw-sub');
  const pwBarWall       = document.getElementById('pw-bar-wall');
  const pwBarCard       = document.getElementById('pw-bar-card');
  const btnPwExit       = document.getElementById('btn-pw-exit');
  const btnPwImportAll  = document.getElementById('btn-pw-import-all');
  const btnPwWallNote   = document.getElementById('btn-pw-wall-note');
  const btnPwFocusFirst = document.getElementById('btn-pw-focus-first');
  const btnPwResetFlips = document.getElementById('btn-pw-reset-flips');
  const btnPwPrev       = document.getElementById('btn-pw-prev');
  const btnPwFlip       = document.getElementById('btn-pw-flip');
  const btnPwEditNote   = document.getElementById('btn-pw-edit-note');
  const btnPwReplaceOne = document.getElementById('btn-pw-replace-one');
  const btnPwOverview   = document.getElementById('btn-pw-overview');
  const btnPwNext       = document.getElementById('btn-pw-next');
  const pwFileInput     = document.getElementById('photo-wall-file-input');
  const pwModal         = document.getElementById('photo-note-modal');
  const pwModalTitle    = document.getElementById('pw-modal-title');
  const pwInputTitle    = document.getElementById('pw-input-title');
  const pwInputDate     = document.getElementById('pw-input-date');
  const pwInputNote     = document.getElementById('pw-input-note');
  const btnPwModalClose = document.getElementById('btn-pw-modal-close');
  const btnPwModalCancel= document.getElementById('btn-pw-modal-cancel');
  const btnPwModalSave  = document.getElementById('btn-pw-modal-save');
  const topBarEl        = document.querySelector('.top-bar');
  const moodHudEl       = document.getElementById('mood-hud');
  const btnMoodHudClose = document.getElementById('btn-mood-hud-close');
  const btnMoodHudOpen  = document.getElementById('btn-mood-hud-open');
  let isMoodHudClosed   = false;
  function syncMoodHudVisibility() {
    if (isPhotoWallMode) {
      syncMoodHudVisibility();
      if (btnMoodHudOpen) btnMoodHudOpen.classList.add('hidden');
      return;
    }
    if (moodHudEl) moodHudEl.classList.toggle('hidden', isMoodHudClosed);
    if (btnMoodHudOpen) btnMoodHudOpen.classList.toggle('hidden', !isMoodHudClosed);
  }
  if (btnMoodHudClose) {
    btnMoodHudClose.addEventListener('click', function (e) {
      e.stopPropagation();
      isMoodHudClosed = true;
      if (typeof setPersonalityPanelOpen === 'function') setPersonalityPanelOpen(false);
      syncMoodHudVisibility();
    });
  }
  if (btnMoodHudOpen) {
    btnMoodHudOpen.addEventListener('click', function (e) {
      e.stopPropagation();
      isMoodHudClosed = false;
      syncMoodHudVisibility();
    });
  }
  const playDockEl      = document.getElementById('play-dock');

  let isPhotoWallMode = false;
  let activePhotoWallCtrl = null;
  let focusedPhotoIdx = -1;
  let photoWallPrevCam = null;
  let photoWallPrevTarget = null;
  let photoWallPrevMinDist = 5;
  let pwTapStart = null;
  let pwEntryTap = null;
  let pwImportStartIdx = 0;

  // v10.9.0：相册分页（每页 10 张）+ 回忆模式只读 + 告别入口
  const btnPwPagePrev   = document.getElementById('btn-pw-page-prev');
  const btnPwPageNext   = document.getElementById('btn-pw-page-next');
  const pwPagerEl       = document.getElementById('pw-pager');
  const pwPageLabelEl   = document.getElementById('pw-page-label');
  const btnFarewell     = document.getElementById('btn-farewell');
  function isAlbumReadOnly() {
    return !!(window.PhotoAlbumData && window.PhotoAlbumData.isMemoryMode && window.PhotoAlbumData.isMemoryMode());
  }
  function pwPerPage() { return (activePhotoWallCtrl && activePhotoWallCtrl.PER_PAGE) || 10; }
  function pwCurPage() { return (activePhotoWallCtrl && activePhotoWallCtrl.getPage) ? activePhotoWallCtrl.getPage() : 0; }
  function pwAlbumTotal() { return (activePhotoWallCtrl && activePhotoWallCtrl.getTotal) ? activePhotoWallCtrl.getTotal() : 10; }
  // 回忆模式：用于界面显示的“真实照片张数”（内部格子数仍按 10 的整数倍补齐）
  function pwAlbumShownTotal() {
    if (window.PhotoAlbumData && window.PhotoAlbumData.getAlbumTotal) {
      try {
        const n = window.PhotoAlbumData.getAlbumTotal();
        if (n > 0) return n;
      } catch (e) {}
    }
    return pwAlbumTotal();
  }
  // 当前聚焦卡片在整本全局相册（188 张）中的序号
  function pwGlobalIdx(slot) {
    const base = (activePhotoWallCtrl && activePhotoWallCtrl.getBaseIndex) ? activePhotoWallCtrl.getBaseIndex() : 0;
    return base + pwCurPage() * pwPerPage() + slot;
  }

  function syncPhotoWallHud() {
    if (!isPhotoWallMode || !activePhotoWallCtrl) return;
    const readOnly = isAlbumReadOnly();
    const total = pwAlbumTotal();
    const shownTotal = pwAlbumShownTotal();
    [btnPwImportAll, btnPwWallNote, btnPwEditNote, btnPwReplaceOne].forEach((b) => { if (b) b.classList.toggle('hidden', readOnly); });
    if (btnFarewell) btnFarewell.classList.toggle('hidden', !readOnly || !window.FarewellFlow || window.FarewellFlow.isDone());
    const pwEggEl = document.getElementById('pw-easter-egg');
    if (pwEggEl) pwEggEl.classList.toggle('hidden', !(window.FarewellFlow && window.FarewellFlow.isDone()));
    const pages = activePhotoWallCtrl.getPageCount ? activePhotoWallCtrl.getPageCount() : 1;
    if (pwPageLabelEl) pwPageLabelEl.textContent = (pwCurPage() + 1) + ' / ' + pages + ' 页';
    if (btnPwPagePrev) btnPwPagePrev.disabled = pages <= 1;
    if (btnPwPageNext) btnPwPageNext.disabled = pages <= 1;
    if (focusedPhotoIdx >= 0) {
      const gi = pwGlobalIdx(focusedPhotoIdx);
      const p = window.PhotoAlbumData ? window.PhotoAlbumData.getPhoto(gi) : null;
      const num = String(gi + 1).padStart(2, '0');
      if (pwTitleEl) pwTitleEl.textContent = '🖼️ 照片 #' + num + '/' + shownTotal + ' · ' + ((p && p.title) || ('回忆 #' + num));
      if (pwSubEl) pwSubEl.textContent = '当前：照片大图 · 留言就写在照片下方（点「🔍 看大图」按原比例看全图）';
      if (btnPwFlip) btnPwFlip.textContent = '🔍 看大图';
      if (pwBarWall) pwBarWall.classList.add('hidden');
      if (pwBarCard) pwBarCard.classList.remove('hidden');
    } else {
      if (pwTitleEl) pwTitleEl.textContent = readOnly ? ('🖼️ 我们的回忆（共 ' + shownTotal + ' 张 · 每页 10 张）') : ('🖼️ 我的相册（共 ' + total + ' 格 · 每页 10 张）');
      if (pwSubEl) pwSubEl.textContent = readOnly ? '轻点照片放大 · 再点一下或点「🔍 看大图」看原比例全图，留言在照片下方' : '轻点照片放大 · 再点一下看大图，可导入照片 / 给照片下方写留言';
      if (pwBarWall) pwBarWall.classList.remove('hidden');
      if (pwBarCard) pwBarCard.classList.add('hidden');
    }
  }

  function setPhotoWallPage(p) {
    if (!activePhotoWallCtrl || !activePhotoWallCtrl.setPage) return;
    activePhotoWallCtrl.setPage(p);
    focusedPhotoIdx = -1;
    syncPhotoWallHud();
  }
  if (btnPwPagePrev) btnPwPagePrev.addEventListener('click', function () { setPhotoWallPage(pwCurPage() - 1); });
  if (btnPwPageNext) btnPwPageNext.addEventListener('click', function () { setPhotoWallPage(pwCurPage() + 1); });
  if (btnFarewell) btnFarewell.addEventListener('click', function () {
    if (window.FarewellFlow) window.FarewellFlow.start();
  });

  // 告别流程：昏暗场景（平滑压暗灯光，配合 CSS 暗角遮罩）
  const _fwBaseLight = {};
  let _fwLightRaf = 0;
  let _fwLightCurK = 1.0;
  function dimSceneLights(targetK) {
    const keys = ['hemi', 'sun', 'purple'];
    keys.forEach((key) => {
      const L = lights[key];
      if (L && typeof _fwBaseLight[key] !== 'number') _fwBaseLight[key] = L.intensity;
    });
    if (_fwLightRaf) { cancelAnimationFrame(_fwLightRaf); _fwLightRaf = 0; }
    const startK = _fwLightCurK;
    const t0 = performance.now();
    const dur = 2200;
    function step(now) {
      const u = Math.min(1, (now - t0) / dur);
      const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      _fwLightCurK = startK + (targetK - startK) * ease;
      keys.forEach((key) => {
        const L = lights[key];
        if (L && typeof _fwBaseLight[key] === 'number') {
          L.intensity = _fwBaseLight[key] * _fwLightCurK;
        }
      });
      if (u < 1) {
        _fwLightRaf = requestAnimationFrame(step);
      } else {
        _fwLightRaf = 0;
        if (targetK >= 0.999) {
          keys.forEach((key) => { delete _fwBaseLight[key]; });
        }
      }
    }
    _fwLightRaf = requestAnimationFrame(step);
  }
  if (window.FarewellFlow) {
    window.FarewellFlow.init({
      dimScene: dimSceneLights,
      onStart: function () {
        if (pwModal) pwModal.classList.add('hidden');
        resetAllCatAI({ clearBubbles: false });
        if (window.MusicManager) {
          try { window.MusicManager.enterFarewell(); } catch (e) {}
        }
      },
      onCancel: function () {
        resetAllCatAI({ clearBubbles: false });
        if (window.MusicManager) {
          try { window.MusicManager.cancelFarewell(); } catch (e) {}
        }
      },
      onFinish: function (state) {
        resetAllCatAI({ clearBubbles: false });
        if (window.MusicManager) {
          try { window.MusicManager.finishFarewellEnter(); } catch (e) {}
        }
        // 真正离开并手动点击「进入呼噜喵语馆」后：就地生效清空相册、彩蛋与麻薯去留（无需硬刷新）
        if (state && state.deleteMochi && mashu) {
          try {
            if (mashu.group && mashu.group.parent) mashu.group.parent.remove(mashu.group);
            if (mashu.root && mashu.root.parent) mashu.root.parent.remove(mashu.root);
          } catch (e) {}
          const mi = cats.indexOf(mashu);
          if (mi >= 0) cats.splice(mi, 1);
          delete catByKey.mashu;
          const mashuTab = document.querySelector('.cat-tab[data-cat="mashu"]');
          if (mashuTab && mashuTab.parentNode) mashuTab.parentNode.removeChild(mashuTab);
          const allTab = document.querySelector('.cat-tab[data-cat="all"]');
          if (allTab) allTab.textContent = '🐾 三猫';
          const mixBtn = document.getElementById('btn-outfit-mix');
          if (mixBtn) mixBtn.textContent = '✨ 三猫混搭试穿';
          const outBadge = document.getElementById('outfit-target-badge');
          if (outBadge && selectedTarget === 'all') outBadge.textContent = '当前：三猫';
          if (hudCat === mashu) hudCat = qiqi;
          if (selectedTarget === 'mashu') selectedTarget = 'all';
          mashu = null;
          _lastHudKey = '';
          _lastPanelKey = '';
          if (typeof updateMoodHUD === 'function') updateMoodHUD();
          if (typeof updatePersonalityPanel === 'function') updatePersonalityPanel();
        }
        try {
          if (window.PhotoWallSystem && window.PhotoWallSystem.refreshAllInstances) {
            window.PhotoWallSystem.refreshAllInstances();
          }
        } catch (e) {}
        try { if (isPhotoWallMode) exitPhotoWallMode(false); } catch (e) {}
        dimSceneLights(1.0);
      }
    });
  }

  function enterPhotoWallMode(ctrl) {
    if (!ctrl) return;
    if (isScoopMode) exitScoopMode(false);
    exitPourMode(false);
    exitPetMode(false);
    isPhotoWallMode = true;
    activePhotoWallCtrl = ctrl;
    focusedPhotoIdx = -1;
    // v12.1: 整本相册统一为一个全局列表 (baseIndex 恒为 0)，房间 k 默认打开数组索引 (k-1)*2 页，且支持往回翻看前面的页！
    if (ctrl.setBaseIndex) ctrl.setBaseIndex(0);
    if (ctrl.setPage) {
      const startPage = (window.PhotoAlbumData && window.PhotoAlbumData.getRoomStartPage)
        ? window.PhotoAlbumData.getRoomStartPage(window.__ACTIVE_ROOM || '')
        : 0;
      ctrl.setPage(startPage);
    }
    ctrl.setFocusedCard(-1);
    photoWallPrevCam = camera.position.clone();
    photoWallPrevTarget = controls.target.clone();
    photoWallPrevMinDist = controls.minDistance;
    controls.minDistance = 0.45;
    if (topBarEl) topBarEl.classList.add('hidden');
    if (moodHudEl) moodHudEl.classList.add('hidden');
    if (typeof setPersonalityPanelOpen === 'function') setPersonalityPanelOpen(false);
    if (playDockEl) playDockEl.classList.add('hidden');
    if (pwHud) pwHud.classList.remove('hidden');
    syncPhotoWallHud();
    if (window.MusicManager && isAlbumReadOnly()) {
      try { window.MusicManager.enterAlbum(); } catch (e) {}
    }
    const view = ctrl.getWallCameraView(camera.fov, camera.aspect);
    glideCameraTo(view.camPos, view.targetPos, 0.72);
  }

  function showPhotoWallOverview() {
    if (!isPhotoWallMode || !activePhotoWallCtrl) return;
    focusedPhotoIdx = -1;
    activePhotoWallCtrl.setFocusedCard(-1);
    syncPhotoWallHud();
    const view = activePhotoWallCtrl.getWallCameraView(camera.fov, camera.aspect);
    glideCameraTo(view.camPos, view.targetPos, 0.55);
  }

  function focusPhotoCard(idx, shouldFlip) {
    if (!isPhotoWallMode || !activePhotoWallCtrl) return;
    // idx 为当前页内的卡片序号（0~9）；越界时自动翻到上一页 / 下一页
    const per = pwPerPage();
    if (idx < 0 || idx >= per) {
      const total = pwAlbumTotal();
      const gi = ((pwGlobalIdx(idx) % total) + total) % total;
      const targetPage = Math.floor(gi / per);
      if (targetPage !== pwCurPage() && activePhotoWallCtrl.setPage) activePhotoWallCtrl.setPage(targetPage);
      idx = gi - targetPage * per;
    }
    const safeIdx = Math.max(0, Math.min(per - 1, idx));
    focusedPhotoIdx = safeIdx;
    activePhotoWallCtrl.setFocusedCard(safeIdx);
    syncPhotoWallHud();
    const view = activePhotoWallCtrl.getCardCameraView(safeIdx, camera.fov, camera.aspect);
    glideCameraTo(view.camPos, view.targetPos, 0.52);
  }

  // v11.5：大图查看器 —— 按图片自身比例完整显示（长条图也不裁切），留言放在照片下方
  let pwlbEl = null, pwlbImg = null, pwlbTitle = null, pwlbNote = null, pwlbIdx = -1;

  function ensurePwLightbox() {
    if (pwlbEl) return;
    pwlbEl = document.createElement('div');
    pwlbEl.id = 'pw-lightbox';
    pwlbEl.className = 'pw-lightbox hidden';
    pwlbEl.innerHTML =
      '<button type="button" class="pwlb-close" aria-label="关闭">✕</button>' +
      '<button type="button" class="pwlb-nav pwlb-prev" aria-label="上一张">‹</button>' +
      '<figure class="pwlb-stage">' +
      '  <img class="pwlb-img" alt="">' +
      '  <figcaption class="pwlb-cap">' +
      '    <div class="pwlb-title"></div>' +
      '    <div class="pwlb-note"></div>' +
      '  </figcaption>' +
      '</figure>' +
      '<button type="button" class="pwlb-nav pwlb-next" aria-label="下一张">›</button>';
    document.body.appendChild(pwlbEl);
    pwlbImg = pwlbEl.querySelector('.pwlb-img');
    pwlbTitle = pwlbEl.querySelector('.pwlb-title');
    pwlbNote = pwlbEl.querySelector('.pwlb-note');
    pwlbEl.querySelector('.pwlb-close').addEventListener('click', function (e) {
      e.stopPropagation();
      pwlbEl.classList.add('hidden');
    });
    pwlbEl.querySelector('.pwlb-prev').addEventListener('click', function (e) {
      e.stopPropagation();
      stepPhotoLightbox(-1);
    });
    pwlbEl.querySelector('.pwlb-next').addEventListener('click', function (e) {
      e.stopPropagation();
      stepPhotoLightbox(1);
    });
    pwlbEl.addEventListener('click', function (e) {
      if (e.target.closest('.pwlb-close') || e.target.closest('.pwlb-nav')) return;
      // 已在最大图里：点画面任意处就是下一张
      stepPhotoLightbox(1);
    });
    window.addEventListener('keydown', function (e) {
      if (!pwlbEl || pwlbEl.classList.contains('hidden')) return;
      if (e.key === 'Escape') pwlbEl.classList.add('hidden');
      else if (e.key === 'ArrowLeft') stepPhotoLightbox(-1);
      else if (e.key === 'ArrowRight') stepPhotoLightbox(1);
    });
  }

  // 大图查看器翻的是整本相册（回忆 + 游戏内拍的照片），可以一路翻到别的房间
  function pwlbList() {
    const api = window.PhotoAlbumData;
    if (api && typeof api.getAlbumSequence === 'function') {
      const list = api.getAlbumSequence({ withSrcOnly: true });
      if (list && list.length) return list;
    }
    return null;
  }

  function renderPhotoLightbox() {
    if (pwlbIdx < 0) return;
    const all = pwlbList();
    let p = null, total = 0;
    if (all) {
      if (pwlbIdx >= all.length) pwlbIdx = all.length - 1;
      total = all.length;
      const m = all[pwlbIdx] || {};
      p = {
        index: typeof m.index === 'number' ? m.index : pwlbIdx,
        src: m.src || '',
        title: m.title || '',
        date: m.date || '',
        note: m.note || ''
      };
    } else if (window.PhotoAlbumData) {
      total = window.PhotoAlbumData.getTotal ? window.PhotoAlbumData.getTotal() : 0;
      p = window.PhotoAlbumData.getPhoto(pwlbIdx);
    }
    if (!p) return;
    const gIdx = typeof p.index === 'number' ? p.index : pwlbIdx;
    const num = String(gIdx + 1).padStart(2, '0');
    pwlbImg.src = p.src || '';
    pwlbTitle.textContent = '🖼️ ' + num + '/' + total + (p.date ? ' · ' + p.date : '') + ' · ' + (p.title || ('回忆 #' + num));
    pwlbNote.textContent = (p.note == null) ? '这一张还没写下留言。' : p.note;
  }

  function stepPhotoLightbox(delta) {
    const all = pwlbList();
    const total = all ? all.length
      : ((window.PhotoAlbumData && window.PhotoAlbumData.getTotal) ? window.PhotoAlbumData.getTotal() : 0);
    if (total <= 0) return;
    pwlbIdx = ((pwlbIdx + delta) % total + total) % total;
    renderPhotoLightbox();
  }

  function openPhotoLightbox(localIdx) {
    ensurePwLightbox();
    // localIdx 是当前页格子号，加页偏移与本房间起始指针后才是全局相册序号
    const gi = Math.max(0, pwGlobalIdx(localIdx));
    const all = pwlbList();
    if (all) {
      let pos = -1;
      for (let i = 0; i < all.length; i++) {
        if (all[i] && all[i].index === gi) { pos = i; break; }
      }
      if (pos < 0) return; // 空格子 / 这一页的留白，没有照片可看
      pwlbIdx = pos;
    } else {
      pwlbIdx = gi;
    }
    renderPhotoLightbox();
    pwlbEl.classList.remove('hidden');
  }

  function exitPhotoWallMode(skipGlide) {
    if (!isPhotoWallMode) return;
    isPhotoWallMode = false;
    if (window.MusicManager) {
      try { window.MusicManager.exitAlbum(); } catch (e) {}
    }
    if (activePhotoWallCtrl) activePhotoWallCtrl.setFocusedCard(-1);
    focusedPhotoIdx = -1;
    controls.minDistance = photoWallPrevMinDist || 5;
    if (pwModal) pwModal.classList.add('hidden');
    if (pwHud) pwHud.classList.add('hidden');
    if (topBarEl) topBarEl.classList.remove('hidden');
    syncMoodHudVisibility();
    if (playDockEl) playDockEl.classList.remove('hidden');
    if (!skipGlide && photoWallPrevCam && photoWallPrevTarget) {
      glideCameraTo(photoWallPrevCam, photoWallPrevTarget, 0.68);
    }
    activePhotoWallCtrl = null;
  }

  let pwModalMode = 'card';
  function setModalLabels(isWall) {
    if (!pwModal) return;
    const labels = pwModal.querySelectorAll('label');
    if (labels[0]) labels[0].textContent = isWall ? '署名（可选）' : '标题（显示在照片背面顶部）';
    if (labels[1]) labels[1].style.display = isWall ? 'none' : '';
    if (labels[2]) labels[2].textContent = isWall ? '留言内容（直接显示在相册底部留言条）' : '背面留言（翻转照片即可看到）';
    if (btnPwModalSave) btnPwModalSave.textContent = isWall ? '💾 保存留言条' : '💾 保存到背面';
  }

  function openPhotoNoteModal(idx) {
    if (!pwModal || !window.PhotoAlbumData || isAlbumReadOnly()) return;
    idx = pwGlobalIdx(idx);
    pwModalMode = 'card';
    setModalLabels(false);
    const p = window.PhotoAlbumData.getPhoto(idx);
    if (!p) return;
    if (p.snapshot) {
      if (pwSubEl) pwSubEl.textContent = '📷 这是游戏里拍的照片，接在相册第 20 页往后，不改背面留言～';
      return;
    }
    const num = String(idx + 1).padStart(2, '0');
    if (pwModalTitle) pwModalTitle.textContent = '✏️ 编辑照片 #' + num + ' 背面留言';
    if (pwInputTitle) { pwInputTitle.placeholder = '照片标题'; pwInputTitle.value = p.title || ''; }
    if (pwInputDate)  { pwInputDate.style.display = ''; pwInputDate.value = p.date || ''; }
    if (pwInputNote)  { pwInputNote.placeholder = '写下照片背面的留言...'; pwInputNote.value = p.note || ''; }
    pwModal.classList.remove('hidden');
  }

  function openWallNoteModal() {
    if (!pwModal || !window.PhotoAlbumData) return;
    if (isAlbumReadOnly()) {
      if (pwSubEl) pwSubEl.textContent = '💌 这是小陈留在相册上的话';
      return;
    }
    pwModalMode = 'wall';
    setModalLabels(true);
    const msg = window.PhotoAlbumData.getWallMessage ? window.PhotoAlbumData.getWallMessage() : { text: '', author: '' };
    if (pwModalTitle) pwModalTitle.textContent = '✍️ 编辑相册底部留言条';
    if (pwInputTitle) { pwInputTitle.placeholder = '署名（可选，例如：铲屎官）'; pwInputTitle.value = msg.author || ''; }
    if (pwInputDate)  { pwInputDate.style.display = 'none'; pwInputDate.value = ''; }
    if (pwInputNote)  { pwInputNote.placeholder = '写下一句暖心留言，将直接显示在相册底部留言条上～'; pwInputNote.value = msg.text || ''; }
    pwModal.classList.remove('hidden');
  }

  if (btnPwExit) btnPwExit.addEventListener('click', function () { exitPhotoWallMode(false); });
  if (btnPwOverview) btnPwOverview.addEventListener('click', showPhotoWallOverview);
  if (btnPwWallNote) btnPwWallNote.addEventListener('click', function () { openWallNoteModal(); });
  if (btnPwFocusFirst) btnPwFocusFirst.addEventListener('click', function () { focusPhotoCard(0, false); });
  if (btnPwResetFlips) btnPwResetFlips.addEventListener('click', function () {
    if (activePhotoWallCtrl) { activePhotoWallCtrl.resetAllFlips(); syncPhotoWallHud(); }
  });
  if (btnPwPrev) btnPwPrev.addEventListener('click', function () {
    focusPhotoCard(focusedPhotoIdx - 1, false);
  });
  if (btnPwNext) btnPwNext.addEventListener('click', function () {
    focusPhotoCard(focusedPhotoIdx + 1, false);
  });
  if (btnPwFlip) btnPwFlip.addEventListener('click', function () {
    if (focusedPhotoIdx >= 0) openPhotoLightbox(focusedPhotoIdx);
  });
  if (btnPwEditNote) btnPwEditNote.addEventListener('click', function () {
    if (focusedPhotoIdx >= 0) openPhotoNoteModal(focusedPhotoIdx);
  });
  let pwReplaceSingle = false;
  if (btnPwImportAll) btnPwImportAll.addEventListener('click', function () {
    if (isAlbumReadOnly()) return;
    pwImportStartIdx = pwCurPage() * pwPerPage();
    pwReplaceSingle = false;
    if (pwFileInput) {
      pwFileInput.accept = 'image/*';
      pwFileInput.multiple = true;
      pwFileInput.value = '';
      pwFileInput.click();
    }
  });
  if (btnPwReplaceOne) btnPwReplaceOne.addEventListener('click', function () {
    if (isAlbumReadOnly()) return;
    pwImportStartIdx = pwGlobalIdx(Math.max(0, focusedPhotoIdx));
    pwReplaceSingle = true;
    if (pwFileInput) {
      pwFileInput.accept = 'image/*';
      pwFileInput.multiple = false;
      pwFileInput.value = '';
      pwFileInput.click();
    }
  });
  if (pwFileInput) pwFileInput.addEventListener('change', async function () {
    const pickedFiles = Array.from(pwFileInput.files || []);
    try { pwFileInput.value = ''; } catch (e) {}
    if (!pickedFiles.length || !window.PhotoAlbumData || isAlbumReadOnly()) return;
    if (pwSubEl) pwSubEl.textContent = '⏳ 正在处理手机相册图片（共 ' + pickedFiles.length + ' 张）...';
    const imported = await window.PhotoAlbumData.importFiles(pickedFiles, pwImportStartIdx, function (idx, _photo, done, total) {
      if (window.PhotoWallSystem) window.PhotoWallSystem.refreshAllInstances(idx);
      if (pwSubEl) pwSubEl.textContent = '⏳ 正在贴上墙面：' + done + ' / ' + total + ' 张...';
    });
    if (imported > 0 && pwReplaceSingle && activePhotoWallCtrl && focusedPhotoIdx >= 0) {
      activePhotoWallCtrl.setCardFlipped(focusedPhotoIdx, false);
    }
    syncPhotoWallHud();
    if (pwSubEl) {
      pwSubEl.textContent = imported > 0
        ? ('✅ 已成功换上 ' + imported + ' 张照片！轻点照片可翻转看背面留言')
        : '⚠️ 换图失败：所选图片格式暂不支持或解码失败，请换一张 JPG/PNG/WebP 重试';
    }
  });
  if (btnPwModalClose) btnPwModalClose.addEventListener('click', function () { pwModal.classList.add('hidden'); });
  if (btnPwModalCancel) btnPwModalCancel.addEventListener('click', function () { pwModal.classList.add('hidden'); });
  if (btnPwModalSave) btnPwModalSave.addEventListener('click', async function () {
    if (!window.PhotoAlbumData) return;
    if (pwModalMode === 'wall') {
      if (window.PhotoAlbumData.saveWallMessage) {
        window.PhotoAlbumData.saveWallMessage(
          pwInputNote ? pwInputNote.value : '',
          pwInputTitle ? pwInputTitle.value : ''
        );
      }
      if (window.PhotoWallSystem) window.PhotoWallSystem.refreshAllInstances();
      pwModal.classList.add('hidden');
      if (pwSubEl) pwSubEl.textContent = '✅ 墙面留言条已更新！';
      return;
    }
    if (focusedPhotoIdx < 0 || isAlbumReadOnly()) return;
    const saveIdx = pwGlobalIdx(focusedPhotoIdx);
    await window.PhotoAlbumData.savePhoto(saveIdx, {
      title: (pwInputTitle && pwInputTitle.value.trim()) || ('照片 #' + String(saveIdx + 1).padStart(2, '0')),
      date: (pwInputDate && pwInputDate.value.trim()) || '',
      note: (pwInputNote && pwInputNote.value) || ''
    });
    if (window.PhotoWallSystem) window.PhotoWallSystem.refreshAllInstances(saveIdx);
    if (activePhotoWallCtrl) activePhotoWallCtrl.setCardFlipped(focusedPhotoIdx, false);
    pwModal.classList.add('hidden');
    syncPhotoWallHud();
  });

  renderer.domElement.addEventListener('pointerdown', function (e) {
    const pt = getNDC(e);
    raycaster.setFromCamera(pointer, camera);

    // 0) 墙壁 47 图相册集视角：记录点击起点（区分轻点照片翻转 vs 双指/单指拖动浏览）
    if (isPhotoWallMode) {
      pwTapStart = { x: pt.cx, y: pt.cy, time: performance.now() };
      return;
    }

    // A) 装修模式拖拽家具
    if (isDecorMode) {
      const hits = raycaster.intersectObjects(decor.getPickableMeshes(), false);
      if (hits.length) {
        const picked = decor.pickItemByMesh(hits[0].object);
        if (picked) { decor.selectItem(picked); isDraggingItem = true; controls.enabled = false; updateFloatBar(); }
      }
      return;
    }

    // B0) 倒猫粮模式：点击猫粮盆倒满
    if (isPourMode) {
      const hits = raycaster.intersectObjects(decor.getPickableMeshes(), false);
      if (hits.length) {
        const picked = decor.pickItemByMesh(hits[0].object);
        if (picked && picked.type === 'food_bowl') {
          pourIntoBowl(picked);
        } else {
          setStatus('🥣 请点击猫粮盆倒粮（或点「✕ 退出」推回镜头）');
        }
      }
      return;
    }

    // B) 手动铲屎模式：点击盆中结块触发 3D 猫砂铲清理
    if (isScoopMode && scoopTargetBox && scoopTargetBox.litterCtrl) {
      const hitMeshes = scoopTargetBox.litterCtrl.getClumpHitMeshes();
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length) {
        const cIdx = hits[0].object.userData.litterClumpIdx;
        if (typeof cIdx === 'number') {
          const started = scoopTargetBox.litterCtrl.scoopClump(cIdx, function (rem) {
            if (rem > 0) {
              if (scoopText) scoopText.textContent = '🧹 手动铲屎模式：继续点击盆里的猫砂结块（剩余 ' + rem + '/3）';
              setStatus('🧹 铲掉 1 块猫砂结块！还剩 ' + rem + ' 块～');
            } else {
              cats.forEach((c) => { c.state.mood = Math.min(100, c.state.mood + 12); showCatBubble(c, 'happy', 2.6); });
              exitScoopMode(true);
              setStatus('✨ 铲屎完成！所有猫砂结块已手动清理，四只小猫心情 +12～');
            }
          });
          if (started) setStatus('🧹 正在用猫砂铲铲起结块...');
        }
      }
      return;
    }

    // C) 互动模式：单触摸抚摸 / 长按提猫（带手机端手指 34px 容错拾取，轻点更灵敏）
    const catMeshes = cats.map((c) => c.mesh);
    const catHits = raycaster.intersectObjects(catMeshes, false);
    let hitCat = catHits.length ? findCatByHitMesh(catHits[0].object) : null;
    if (!hitCat) {
      const rect = renderer.domElement.getBoundingClientRect();
      let bestD = 34;
      const tmpV = new THREE.Vector3();
      for (let i = 0; i < cats.length; i++) {
        const c = cats[i];
        tmpV.copy(c.root.position);
        tmpV.y += 0.28 * (c.scaleRatio || 1.0);
        tmpV.project(camera);
        if (tmpV.z > 1) continue;
        const sx = rect.left + (tmpV.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-tmpV.y * 0.5 + 0.5) * rect.height;
        const d = Math.hypot(pt.cx - sx, pt.cy - sy);
        if (d < bestD) { bestD = d; hitCat = c; }
      }
    }
    if (hitCat) {
      {
        holdState.active = true;
        holdState.lifted = false;
        holdState.cat = hitCat;
        holdState.startX = pt.cx;
        holdState.startY = pt.cy;
        holdState.lastX = pt.cx;
        holdState.lastY = pt.cy;
        holdState.startTime = performance.now();
        holdState.lastValidX = hitCat.root.position.x;
        holdState.lastValidZ = hitCat.root.position.z;
        holdState.dropMode = 'floor';
        if (holdOverlay) {
          holdOverlay.style.left = pt.cx + 'px';
          holdOverlay.style.top = pt.cy + 'px';
          holdOverlay.classList.add('hidden');
        }
        if (holdRingFg) holdRingFg.style.strokeDashoffset = String(HOLD_RING_CIRCUM);
      }
    } else if (decor && decor.getPhotoWallHitMeshes) {
      const pwHits = raycaster.intersectObjects(decor.getPhotoWallHitMeshes(), false);
      if (pwHits.length && pwHits[0].object && pwHits[0].object.userData.photoWallCtrl) {
        pwEntryTap = {
          x: pt.cx,
          y: pt.cy,
          time: performance.now(),
          ctrl: pwHits[0].object.userData.photoWallCtrl
        };
      }
    }
  });

    // ==================== 摇晃猫咪三四下触发晕乎乎表情 ====================
  const shakeTrack = { cat: null, lastX: 0, lastDir: 0, swings: 0, lastSwingTime: 0, cooldown: 0 };
  function trackCatShake(cat, clientX) {
    if (!cat || !window.CatOutfits || !window.CatOutfits.triggerDizzy) return;
    const now = performance.now();
    if (now < shakeTrack.cooldown) return;
    if (shakeTrack.cat !== cat || (now - shakeTrack.lastSwingTime) > 1500) {
      shakeTrack.cat = cat;
      shakeTrack.lastX = clientX;
      shakeTrack.lastDir = 0;
      shakeTrack.swings = 0;
      shakeTrack.lastSwingTime = now;
      return;
    }
    const dx = clientX - shakeTrack.lastX;
    if (Math.abs(dx) >= 14) {
      const dir = dx > 0 ? 1 : -1;
      if (shakeTrack.lastDir !== 0 && dir !== shakeTrack.lastDir) {
        shakeTrack.swings++;
        shakeTrack.lastSwingTime = now;
        if (shakeTrack.swings >= 3) {
          window.CatOutfits.triggerDizzy(cat, 4.2);
          showCatBubble(cat, 'dizzy', 4.2);
          shakeTrack.swings = 0;
          shakeTrack.cooldown = now + 2200;
        }
      }
      shakeTrack.lastDir = dir;
      shakeTrack.lastX = clientX;
    }
  }


  window.addEventListener('pointermove', function (e) {
    const pt = getNDC(e);

    if (isDecorMode && isDraggingItem && decor.getSelected() && room.floorPlane) {
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObject(room.floorPlane, false);
      if (hit.length) { decor.moveSelectedTo(hit[0].point.x, hit[0].point.z); updateFloatBar(); }
      return;
    }

    if (e.buttons > 0 && !holdState.lifted && !isDecorMode) {
      if (typeof petState !== 'undefined' && petState.active && petState.cat) trackCatShake(petState.cat, pt.cx);
      else if (holdState.active && holdState.cat) trackCatShake(holdState.cat, pt.cx);
    }
    if (holdState.active && !holdState.lifted) {
      holdState.lastX = pt.cx;
      holdState.lastY = pt.cy;
      if (Math.hypot(pt.cx - holdState.startX, pt.cy - holdState.startY) > 12) {
        cancelHoldCat();
      }
      return;
    }

    if (holdState.active && holdState.lifted && holdState.cat && room.floorPlane) {
      trackCatShake(holdState.cat, pt.cx);
      raycaster.setFromCamera(pointer, camera);
      const c = holdState.cat;
      const sr = c.scaleRatio || 1.0;

      // 优先检测沙发、凳子、茶几、书桌、床等家具平坦高台面
      let perch = hpa.raycastPerchSurface ? hpa.raycastPerchSurface(raycaster) : null;
      // v11.3：阁楼二层头顶净空不足，严格判定会失败，改用宽松台面射线，最近的可见平面即可落猫
      if (!perch && hpa.raycastSurfaceLoose) perch = hpa.raycastSurfaceLoose(raycaster);
      let perchFree = !!perch;
      if (perch) {
        for (let i = 0; i < cats.length; i++) {
          if (cats[i] === c) continue;
          if (Math.hypot(perch.x - cats[i].root.position.x, perch.z - cats[i].root.position.z) < 0.42 * sr) {
            perchFree = false; break;
          }
        }
      }
      if (perch && perchFree) {
        holdState.dropMode = 'perch';
        holdState.perchX = perch.x;
        holdState.perchY = perch.y;
        holdState.perchZ = perch.z;
        holdState.perchName = perch.meshName || '家具台面';
        c.root.position.set(perch.x, perch.y + 0.56 * sr, perch.z);
        setDropRingColor('perch');
        dropRingGroup.position.set(perch.x, perch.y + 0.025, perch.z);
        dropRingGroup.scale.setScalar(sr * 0.92);
        return;
      }

      holdState.dropMode = 'floor';
      const hit = raycaster.intersectObject(room.floorPlane, false);
      if (hit.length) {
        const b = room.bounds || { minX: -5, maxX: 5, minZ: -5, maxZ: 5 };
        const wx = THREE.MathUtils.clamp(hit[0].point.x, b.minX + 0.35, b.maxX - 0.35);
        const wz = THREE.MathUtils.clamp(hit[0].point.z, b.minZ + 0.35, b.maxZ - 0.35);
        // v11.2：支撑面 = max(地面, 该点碰撞体顶面 / 真实台面)，悬停恒定为台面上方半米
        const sup = sampleSupportAt(wx, wz);
        c.root.position.set(wx, sup.y + 0.55 * sr, wz);

        const ok = sup.onTop ? true : canDropCatAt(c, wx, wz);
        setDropRingColor(sup.onTop ? 'perch' : ok);
        dropRingGroup.position.set(wx, sup.y + 0.025, wz);
        dropRingGroup.scale.setScalar(sr);
        if (ok) {
          holdState.lastValidX = wx;
          holdState.lastValidZ = wz;
        }
      }
    }
  });

  function finishPointerUp(e) {
    if (isPhotoWallMode && pwTapStart) {
      const endX = (e && typeof e.clientX === 'number') ? e.clientX : pwTapStart.x;
      const endY = (e && typeof e.clientY === 'number') ? e.clientY : pwTapStart.y;
      const dist = Math.hypot(endX - pwTapStart.x, endY - pwTapStart.y);
      const dtTap = performance.now() - pwTapStart.time;
      pwTapStart = null;
      if (dist <= 16 && dtTap < 480 && activePhotoWallCtrl && e && e.target === renderer.domElement) {
        getNDC(e);
        raycaster.setFromCamera(pointer, camera);
        const stripMeshes = activePhotoWallCtrl.noteStripMeshes || [];
        const stripHits = stripMeshes.length ? raycaster.intersectObjects(stripMeshes, false) : [];
        if (stripHits.length) {
          openWallNoteModal();
          return;
        }
        const cardHits = raycaster.intersectObjects(activePhotoWallCtrl.cardHitMeshes, false);
        if (cardHits.length && typeof cardHits[0].object.userData.photoIdx === 'number') {
          // 回忆相册：点一下直接到最大图；个人相册仍保留「先聚焦再写留言」的流程
          const hitIdx = cardHits[0].object.userData.photoIdx;
          if (isAlbumReadOnly() || focusedPhotoIdx === hitIdx) {
            openPhotoLightbox(hitIdx);
          } else {
            focusPhotoCard(hitIdx, false);
          }
        } else if (focusedPhotoIdx >= 0) {
          showPhotoWallOverview();
        }
      }
      return;
    }
    if (pwEntryTap) {
      const endX = (e && typeof e.clientX === 'number') ? e.clientX : pwEntryTap.x;
      const endY = (e && typeof e.clientY === 'number') ? e.clientY : pwEntryTap.y;
      const dist = Math.hypot(endX - pwEntryTap.x, endY - pwEntryTap.y);
      const dtTap = performance.now() - pwEntryTap.time;
      const targetCtrl = pwEntryTap.ctrl;
      pwEntryTap = null;
      if (dist <= 16 && dtTap < 460 && targetCtrl && !isDecorMode && !isScoopMode) {
        enterPhotoWallMode(targetCtrl);
        return;
      }
    }
    if (isDraggingItem) {
      isDraggingItem = false;
      controls.enabled = true;
      decor.commitDragSelected();
      decor.saveToStorage();
      if (colliderOn) rebuildColliderDebug();
    }
    if (holdState.active) {
      const elapsedTap = performance.now() - holdState.startTime;
      const moveDist = Math.hypot(holdState.lastX - holdState.startX, holdState.lastY - holdState.startY);
      if (!holdState.lifted && holdState.cat && elapsedTap < HOLD_DURATION_MS && moveDist <= 12) {
        const c = holdState.cat;
        if (isPetMode) {
          // v10.5: 只有在抚摸模式下轻点单个猫猫，才出现小手慢慢撸它并蹭手手！
          startSingleCatHandPet(c);
        } else {
          // v10.5: 取消直接点击抚摸 —— 轻点猫猫只弹出性格面板，并冒出 👀 好奇表情
          hudCat = c;
          setPersonalityPanelOpen(true);
          showCatBubble(c, 'peek', 2.6);
          setStatus('👀 你点了一下「' + c.name + '」，它好奇地看了你一眼～（已弹出性格面板，点底栏「🖐️ 摸头」可伸手撸猫）');
        }
      } else if (holdState.lifted && holdState.cat) {
        const c = holdState.cat;
        const rawDropX = (holdState.dropMode === 'perch') ? holdState.perchX : c.root.position.x;
        const rawDropZ = (holdState.dropMode === 'perch') ? holdState.perchZ : c.root.position.z;
        const nearDropTarget = findDroppedNearFacilityTarget(c, rawDropX, rawDropZ);
        if (holdState.dropMode === 'perch' && !nearDropTarget) {
          const py = holdState.perchY + 0.008;
          c.root.position.set(holdState.perchX, py, holdState.perchZ);
          if (c.state && c.state.pos) c.state.pos.set(holdState.perchX, py, holdState.perchZ);
          c.setMode('idle');
          if (c.playPurr) c.playPurr();
          const waitSec = 10 + Math.random() * 20;
          perchedCats.set(c, { x: holdState.perchX, y: holdState.perchY, z: holdState.perchZ, timer: waitSec });
          controls.enabled = true;
          dropRingGroup.visible = false;
          setStatus('🛋️ 已把「' + c.name + '」放到高处台面啦～它待会儿会自己决定跳下来还是继续躺着');
        } else {
          let dx = rawDropX, dz = rawDropZ;
          let support = sampleSupportAt(dx, dz);
          // 该点若有家具碰撞体 / 二层楼板台面，直接放到台面上，不再强行吸回地面
          if (!support.onTop && !canDropCatAt(c, dx, dz)) {
            const snap = hpa.findNearestWalkable(dx, dz, 14);
            if (snap && (canDropCatAt(c, snap.x, snap.z) || nearDropTarget)) {
              dx = snap.x; dz = snap.z;
            } else {
              dx = holdState.lastValidX; dz = holdState.lastValidZ;
            }
            support = sampleSupportAt(dx, dz);
          }
          const gy = support.y + 0.008;
          c.root.position.set(dx, gy, dz);
          if (c.state && c.state.pos) c.state.pos.set(dx, gy, dz);
          if (support.onTop) {
            // 停在家具 / 二层楼板顶面：记录台面高度，稍后它可以自己跳下来
            perchedCats.set(c, { x: dx, y: support.y, z: dz, timer: 10 + Math.random() * 20 });
          } else {
            perchedCats.delete(c);
          }
          c.setMode('idle');
          controls.enabled = true;
          dropRingGroup.visible = false;
          // v10.8.3: 必须先清除 holdState.lifted/cat 再调用 handleCatDroppedNearFurniture，
          // 否则内部 assignFacilityTask 会误判猫仍在被拎起状态而直接 return false！
          holdState.active = false;
          holdState.lifted = false;
          holdState.cat = null;
          if (!handleCatDroppedNearFurniture(c, rawDropX, rawDropZ)) {
            if (c.playPurr) c.playPurr();
            setStatus(support.onTop
              ? '🛋️ 已把「' + c.name + '」放到 ' + (support.name || '台面') + ' 上啦～它待会儿会自己跳下来'
              : '🐾 已把「' + c.name + '」轻轻放到新位置啦～');
          }
        }
      }
      holdState.active = false;
      holdState.lifted = false;
      holdState.cat = null;
      if (holdOverlay) holdOverlay.classList.add('hidden');
      if (holdRingFg) holdRingFg.style.strokeDashoffset = String(HOLD_RING_CIRCUM);
    }
  }
  window.addEventListener('pointerup', finishPointerUp);
  window.addEventListener('pointercancel', finishPointerUp);

  function updateHoldProgress() {
    if (!holdState.active || holdState.lifted || !holdState.cat) return;
    const elapsedMs = performance.now() - holdState.startTime;
    if (elapsedMs < HOLD_RING_DELAY_MS) return;
    if (holdOverlay && holdOverlay.classList.contains('hidden')) {
      holdOverlay.classList.remove('hidden');
    }
    const p = Math.min(1, (elapsedMs - HOLD_RING_DELAY_MS) / (HOLD_DURATION_MS - HOLD_RING_DELAY_MS));
    if (holdRingFg) holdRingFg.style.strokeDashoffset = String((HOLD_RING_CIRCUM * (1 - p)).toFixed(2));
    if (p >= 1) {
      holdState.lifted = true;
      if (holdOverlay) holdOverlay.classList.add('hidden');
      const c = holdState.cat;
      if (c && window.CatAudio && typeof window.CatAudio.playMeow === 'function') window.CatAudio.playMeow(c.key);
      showCatBubble(c, 'lifted', 2.4);
      const liftedTask = catTasks.get(c);
      const wasMischief = liftedTask && liftedTask.kind === 'scratch_furniture';
      const mischiefFurnName = (wasMischief && liftedTask.item && liftedTask.item.name) ? liftedTask.item.name : '家具';
      clearCatTask(c);
      wanderPaths.delete(c);
      perchedCats.delete(c);
      activeJumps.delete(c);
      controls.enabled = false;
      hudCat = c;
      c.setMode('held');
      const sr = c.scaleRatio || 1.0;
      const baseY = Math.max(hpa.sampleHeight(c.root.position.x, c.root.position.z), c.root.position.y - 0.1);
      c.root.position.y = baseY + 0.68 * sr;
      dropRingGroup.position.set(c.root.position.x, baseY + 0.025, c.root.position.z);
      dropRingGroup.scale.setScalar(sr);
      setDropRingColor(true);
      dropRingGroup.visible = true;
      setStatus('🖐️ 已提起「' + c.name + '」，可拖到地板或沙发/凳子/桌子上松手放下～');
    }
  }

  // =========================================================================
  // v9.8 真实猫科三态生物力学跳跃引擎（高处跳下 / 同高跨越 / 向上高跳）
  // - 高处跳下(down): 走到台面边缘 -> 低头前倾看地 -> 后脚蹬发力 -> 俯冲前脚张开 -> 前爪先着陆
  // - 同高跨越(level): 走到边缘 -> 平视蓄力 -> 低弧跨越到对面同高度家具（如沙发 <-> 茶几）
  // - 向上高跳(up): 严格受家猫日常舒适垂直跳跃上限（约 85cm / 3.2×肩高）约束 -> 仰头深蹲 -> 爆发上跃
  // =========================================================================
  function getCatMaxJumpUpH(c) {
    // 成年家猫肩高约 28cm，日常舒适原地起跳上家具约 80~95cm（约 3.2×肩高），幼猫麻薯按体型同比例更低
    const shoulderH = 0.54 * (c.scale || 1.25);
    return 3.2 * shoulderH;
  }

  function startCatJump(c, tx, ty, tz, explicitKind, opts) {
    if (!c) return false;
    opts = opts || {};
    if (!opts.bypassBoundsCheck && !isPointInRoomBounds(tx, tz, 0.30)) {
      return false;
    }
    const sx = c.root.position.x, sy = c.root.position.y, sz = c.root.position.z;
    const dy = (ty + 0.008) - sy;
    const kind = explicitKind || (dy < -0.32 ? 'down' : (dy > 0.32 ? 'up' : 'level'));

    if (kind === 'up' && !opts.bypassHeightCheck) {
      const maxH = getCatMaxJumpUpH(c);
      if (dy > maxH) {
        setStatus('🐾 目标太高啦（超过「' + c.name + '」舒适起跳高度上限），换个矮一点的台面吧～');
        return false;
      }
    }

    if (!opts.keepTask) clearCatTask(c);
    wanderPaths.delete(c);
    perchedCats.delete(c);
    if (window.ToyBallSystem && window.ToyBallSystem.releaseCat) window.ToyBallSystem.releaseCat(c, 4);

    const sr = c.scaleRatio || 1.0;
    let edgeX = sx, edgeY = sy, edgeZ = sz;
    let needWalkEdge = false;

    // 跳下或同高跨越时：先在当前家具台面上走到边缘内侧，再低头/蓄力起跳！
    if ((kind === 'down' || kind === 'level') && hpa.findSurfaceEdge) {
      const edge = hpa.findSurfaceEdge(sx, sy - 0.008, sz, tx, tz, 0.18 * sr);
      if (edge && Math.hypot(edge.x - sx, edge.z - sz) > 0.16) {
        edgeX = edge.x; edgeY = edge.y + 0.008; edgeZ = edge.z;
        needWalkEdge = true;
      }
    }

    const initPhase = needWalkEdge ? 'walk_edge' : (kind === 'down' ? 'peer_down' : (kind === 'up' ? 'crouch_up' : 'crouch_level'));
    const yaw = Math.atan2(tx - sx, tz - sz);
    c.root.rotation.y = yaw;
    if (c.state) {
      c.state.facingYaw = yaw;
      c.state.jumpPhase = initPhase;
      c.state.jumpProgress = 0;
    }
    c.setMode('jump');

    const walkDist = Math.hypot(edgeX - sx, edgeZ - sz);
    const landOnPerch = (kind === 'up' || kind === 'level');
    // 关键轨道差异：
    // - down: 不高抛，后脚蹬离边缘仅微抬 0.10*sr 后直接前倾俯冲落向地面
    // - level: 优雅低平弧线 (+0.42*sr)
    // - up: 高仰角爆发越过目标桌沿 (+0.38*sr 高于目标台面)
    const apexY = kind === 'down'
      ? edgeY + 0.10 * sr
      : (kind === 'level' ? Math.max(edgeY, ty + 0.008) + 0.42 * sr : (ty + 0.008) + 0.38 * sr);

    activeJumps.set(c, {
      kind, landOnPerch,
      onLand: opts.onLand || null,
      sx, sy, sz,
      edgeX, edgeY, edgeZ,
      tx, ty: ty + 0.008, tz,
      apexY,
      phase: initPhase,
      t: 0,
      walkDur: Math.max(0.22, Math.min(0.85, walkDist / (1.85 * sr))),
      prepDur: kind === 'down' ? 0.38 : (kind === 'up' ? 0.32 : 0.26),
      pushDur: 0.16,
      airDur:  kind === 'down' ? 0.38 : (kind === 'up' ? 0.46 : 0.42),
      landDur: 0.26
    });
    return true;
  }

  function findJumpDownLanding(px, pz) {
    for (let ring = 2; ring <= 14; ring++) {
      const cand = hpa.findNearestWalkable(px, pz, ring);
      if (cand) {
        const d = Math.hypot(cand.x - px, cand.z - pz);
        if (d >= 0.95) return cand;
      }
    }
    return hpa.findNearestWalkable(px, pz, 16) || hpa.getRandomWalkablePoint(px, pz, 0.9);
  }

  function updatePerchedAndJumps(dt) {
    // 1) 高台停留猫咪：每 10~30 秒随机决定【继续呆着 / 同高度跳到旁边家具 / 走到边缘跳回地面】
    perchedCats.forEach((entry, c) => {
      if ((holdState.lifted && holdState.cat === c) || activeJumps.has(c)) return;
      c.root.position.set(entry.x, entry.y + 0.008, entry.z);
      if (c.state && c.state.pos) c.state.pos.set(entry.x, entry.y + 0.008, entry.z);
      if (catTasks.has(c)) return;
      entry.timer -= dt;
      if (entry.timer <= 0) {
        const roll = Math.random();
        if (roll < 0.25 && hpa.findNearbyPerch) {
          // 尝试同高度跨越到旁边家具（如沙发 -> 茶几）
          const lvl = hpa.findNearbyPerch(entry.x, entry.y, entry.z, 'level', 0);
          if (lvl) {
            startCatJump(c, lvl.x, lvl.y, lvl.z, 'level');
            setStatus('🐾「' + c.name + '」优雅一跃，跳到旁边同高度台面上啦～');
            return;
          }
        }
        if (roll < 0.65) {
          const land = findJumpDownLanding(entry.x, entry.z);
          if (land) {
            const ly = hpa.sampleHeight(land.x, land.z);
            startCatJump(c, land.x, ly, land.z, 'down');
            setStatus('🐾「' + c.name + '」走到边缘低头看了看，纵身跳回地面啦～');
          } else {
            entry.timer = 10 + Math.random() * 20;
          }
        } else {
          const isCocoPerch = (c.state && c.state.catKey === 'coco') || c.name === 'coco';
          entry.timer = isCocoPerch ? (18 + Math.random() * 18) : (10 + Math.random() * 20);
          if (c.state && (c.state.mode === 'idle' || c.state.mode === 'loaf')) {
            if (isCocoPerch) {
              c.setMode(Math.random() < 0.72 ? 'loaf' : 'groom');
            } else {
              const rAct = Math.random();
              c.setMode(rAct < 0.35 ? 'loaf' : (rAct < 0.7 ? 'groom' : 'stretch'));
            }
          }
        }
      }
    });

    // 2) 跳跃状态机执行（增加 4.5s 全局超时兜底防卡空中）
    activeJumps.forEach((j, c) => {
      j.t += dt;
      j.totalT = (j.totalT || 0) + dt;
      if (j.totalT >= 4.5) {
        const landX = isPointInRoomBounds(j.tx, j.tz, 0.30) ? j.tx : j.sx;
        const landZ = isPointInRoomBounds(j.tx, j.tz, 0.30) ? j.tz : j.sz;
        const landY = j.landOnPerch ? j.ty : (hpa.sampleHeight(landX, landZ) + 0.008);
        c.root.position.set(landX, landY, landZ);
        if (c.state && c.state.pos) c.state.pos.set(landX, landY, landZ);
        activeJumps.delete(c);
        c.setMode('idle');
        if (j.onLand) { try { j.onLand(); } catch (e) {} }
        return;
      }
      const yaw = Math.atan2(j.tx - j.edgeX, j.tz - j.edgeZ);
      c.root.rotation.y = yaw;
      if (c.state) c.state.facingYaw = yaw;

      if (j.phase === 'walk_edge') {
        const p = Math.min(1, j.t / j.walkDur);
        if (c.state) { c.state.jumpPhase = 'walk_edge'; c.state.jumpProgress = p; }
        const x = j.sx + (j.edgeX - j.sx) * p;
        const y = j.sy + (j.edgeY - j.sy) * p;
        const z = j.sz + (j.edgeZ - j.sz) * p;
        c.root.position.set(x, y, z);
        if (c.state && c.state.pos) c.state.pos.set(x, y, z);
        if (p >= 1) {
          j.phase = j.kind === 'down' ? 'peer_down' : 'crouch_level';
          j.t = 0;
        }
      } else if (j.phase === 'peer_down' || j.phase === 'crouch_up' || j.phase === 'crouch_level') {
        const p = Math.min(1, j.t / j.prepDur);
        if (c.state) { c.state.jumpPhase = j.phase; c.state.jumpProgress = p; }
        const dip = j.phase === 'peer_down' ? 0.03 : 0.07;
        c.root.position.set(j.edgeX, j.edgeY - dip * Math.sin(p * Math.PI * 0.5), j.edgeZ);
        if (p >= 1) {
          if (c.playMeow) c.playMeow();
          j.phase = j.kind === 'down' ? 'push_off' : (j.kind === 'up' ? 'air_up' : 'air_level');
          j.t = 0;
        }
      } else if (j.phase === 'push_off') {
        // 跳下专用：后脚蹬离台面，重心开始向前下方探出
        const p = Math.min(1, j.t / j.pushDur);
        if (c.state) { c.state.jumpPhase = 'push_off'; c.state.jumpProgress = p; }
        const frac = p * 0.16;
        const x = j.edgeX + (j.tx - j.edgeX) * frac;
        const z = j.edgeZ + (j.tz - j.edgeZ) * frac;
        const y = j.edgeY + (j.apexY - j.edgeY) * Math.sin(p * Math.PI * 0.5);
        c.root.position.set(x, y, z);
        if (c.state && c.state.pos) c.state.pos.set(x, y, z);
        if (p >= 1) { j.phase = 'air_down'; j.t = 0; }
      } else if (j.phase === 'air_down' || j.phase === 'air_level' || j.phase === 'air_up') {
        const p = Math.min(1, j.t / j.airDur);
        if (c.state) { c.state.jumpPhase = j.phase; c.state.jumpProgress = p; }
        const startFrac = j.phase === 'air_down' ? 0.16 : 0.0;
        const horiz = startFrac + (1 - startFrac) * p;
        const x = j.edgeX + (j.tx - j.edgeX) * horiz;
        const z = j.edgeZ + (j.tz - j.edgeZ) * horiz;
        let y;
        if (j.phase === 'air_down') {
          // 自由落体式前倾俯冲弧线：从 apexY 顺滑加速落向地面 ty
          const fallCurve = p * p * 0.78 + p * 0.22;
          y = j.apexY + (j.ty - j.apexY) * fallCurve;
        } else {
          // 同高跨越 / 向上高跳：二次贝塞尔抛物线，顶点精确经过 apexY
          const ctrlY = 2 * j.apexY - 0.5 * (j.edgeY + j.ty);
          const omt = 1 - p;
          y = omt * omt * j.edgeY + 2 * omt * p * ctrlY + p * p * j.ty;
        }
        c.root.position.set(x, y, z);
        if (c.state && c.state.pos) c.state.pos.set(x, y, z);
        if (p >= 1) { j.phase = 'land_front'; j.t = 0; }
      } else {
        const p = Math.min(1, j.t / j.landDur);
        if (c.state) { c.state.jumpPhase = 'land_front'; c.state.jumpProgress = p; }
        c.root.position.set(j.tx, j.ty - 0.045 * Math.sin(p * Math.PI), j.tz);
        if (c.state && c.state.pos) c.state.pos.set(j.tx, j.ty, j.tz);
        if (p >= 1) {
          c.root.position.set(j.tx, j.ty, j.tz);
          activeJumps.delete(c);
          const isCocoLand = (c.state && c.state.catKey === 'coco') || c.name === 'coco';
          if (j.landOnPerch && !j.onLand && isCocoLand) {
            c.setMode('loaf');
            perchedCats.set(c, { x: j.tx, y: j.ty - 0.008, z: j.tz, timer: 20 + Math.random() * 18 });
          } else {
            c.setMode('idle');
            if (j.landOnPerch) {
              perchedCats.set(c, { x: j.tx, y: j.ty - 0.008, z: j.tz, timer: 10 + Math.random() * 20 });
            }
          }
          if (j.onLand) j.onLand();
        }
      }
    });
  }

  // =========================================================================
  // HPA* 设施任务调度 + 槽位并发预约上限 + 不可达/卡死自动放弃
  // =========================================================================
  window._hpaDiagnostics = [];
  function logHpaDiag(type, cat, detail) {
    const entry = Object.assign({
      type,
      roomId: room ? room.id : '',
      cat: cat ? cat.name : '',
      t: +(performance.now() / 1000).toFixed(2)
    }, detail || {});
    window._hpaDiagnostics.push(entry);
    if (window._hpaDiagnostics.length > 200) window._hpaDiagnostics.shift();
    console.warn('[HPA-DIAG]', JSON.stringify(entry));
  }
  const catTasks = new Map();     // cat -> { kind, item, slotIdx, phase, timer, stallTimer, lastCheckX, lastCheckZ, path, wpIdx, tx, tz, ix, iz }
  const wanderPaths = new Map();  // cat -> { path, wpIdx, stallTimer, lx, lz }

  function clearCatTask(c) {
    catTasks.delete(c);
    if (c && c.state) c.state.externalWalk = false;
  }

  // v9.8.2: 玩具、猫砂盆、猫窝、猫饭盆均为唯一独占资源，同一时刻 1 个设施只服务 1 只猫
  function getSlotCapacity() {
    return 1;
  }

  function getBuiltInBedItems() {
    if (!room || !room.builtInBeds || !room.builtInBeds.length) return [];
    if (!room._builtInBedItems) {
      room._builtInBedItems = room.builtInBeds.map((b) => {
        const p = hpa.samplePerchAt ? hpa.samplePerchAt(b.x, b.z) : null;
        const seatY = p ? p.y : (b.y || 2.24);
        return {
          isBuiltInBed: true,
          approachX: b.approachX,
          approachZ: b.approachZ,
          type: 'cat_bed',
          name: b.name || '懒人沙发窝',
          group: { position: new THREE.Vector3(b.x, seatY, b.z), rotation: { y: 0 } }
        };
      });
    }
    return room._builtInBedItems;
  }

  function findCandidateItems(types, filterFn) {
    const out = [];
    for (let i = 0; i < types.length; i++) {
      const arr = decor.findItemsByType ? decor.findItemsByType(types[i]) : [];
      for (let j = 0; j < arr.length; j++) {
        if (!filterFn || filterFn(arr[j])) out.push(arr[j]);
      }
      if (types[i] === 'cat_bed') {
        const builtIns = getBuiltInBedItems();
        for (let j = 0; j < builtIns.length; j++) {
          if (!filterFn || filterFn(builtIns[j])) out.push(builtIns[j]);
        }
      }
    }
    return out;
  }

  // v10.8: 让猫猫从指定点转身小跑溜走（没需求或被其他猫占坑时触发）
  function startCatFleeAwayFrom(c, fx, fz) {
    if (!c || !hpa) return false;
    const cx = c.root.position.x, cz = c.root.position.z;
    const sr = Math.max(0.85, (c.root.scale.x || 1.25) / 1.25);
    let baseAng = Math.atan2(cz - fz, cx - fx);
    if (Math.hypot(cx - fx, cz - fz) < 0.08) baseAng = Math.random() * Math.PI * 2;
    const dists = [2.6 * sr, 2.0 * sr, 1.5 * sr];
    const angOffsets = [0, 0.55, -0.55, 1.1, -1.1, 1.8, -1.8, Math.PI];
    for (let di = 0; di < dists.length; di++) {
      for (let ai = 0; ai < angOffsets.length; ai++) {
        const a = baseAng + angOffsets[ai];
        const tx = cx + Math.cos(a) * dists[di];
        const tz = cz + Math.sin(a) * dists[di];
        const near = hpa.findNearestWalkable(tx, tz, 4);
        if (!near || Math.hypot(near.x - fx, near.z - fz) < 0.9 * sr) continue;
        const path = hpa.findPath(cx, cz, near.x, near.z, { goalSnapRings: 2 });
        if (path && path.length) {
          clearCatTask(c);
          wanderPaths.set(c, { path, wpIdx: 0, stallTimer: 0, lx: cx, lz: cz, speedBoost: 1.42 });
          c.setMode('walk', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
          if (c.state) c.state.externalWalk = true;
          const st = catAutoState.get(c);
          if (st) { st.activeKind = 'walk'; st.activeTimer = 0; st.activeDur = 4.5; }
          return true;
        }
      }
    }
    return false;
  }

  const DROP_FACILITY_MAP = {
    cat_bed:       { kind: 'sleep',  statKey: 'sleepy',  needName: '困困', label: '猫窝',     noNeedMsg: '现在不困，才不要进猫窝呢，扭头跑走啦～' },
    litter_box:    { kind: 'litter', statKey: 'toilet',  needName: '如厕', label: '猫砂盆',   noNeedMsg: '现在不想上厕所，转身溜走啦～' },
    scratch_ball:  { kind: 'play',   statKey: 'play',    needName: '想玩', label: '玩具球',   noNeedMsg: '现在不想玩球，扭头跑走啦～' },
    cat_tree:      { kind: 'play',   statKey: 'play',    needName: '想玩', label: '猫爬架',   noNeedMsg: '现在不想爬架玩耍，扭头跑走啦～' },
    scratch_board: { kind: 'play',   statKey: 'play',    needName: '想玩', label: '猫抓板',   noNeedMsg: '现在不想挠抓板，扭头跑走啦～' },
    food_bowl:     { kind: 'eat',    statKey: 'craving', needName: '馋度', label: '猫粮盆',   noNeedMsg: '现在还不饿，闻了闻就跑走啦～' }
  };

  function findDroppedNearFacilityTarget(c, dx, dz) {
    if (!c || !decor || !decor.items) return null;
    const sr = Math.max(0.85, (c.root.scale.x || 1.25) / 1.25);
    const DETECT_MARGIN = 1.30 * sr;
    let best = null;
    for (let i = 0; i < decor.items.length; i++) {
      const it = decor.items[i];
      if (!it || !it.group || !DROP_FACILITY_MAP[it.type]) continue;
      const ix = it.group.position.x, iz = it.group.position.z;
      const sc = it.group.scale ? (it.group.scale.x || 1) : 1;
      const meta = it.meta || {};
      const furnR = (typeof meta.r === 'number' ? meta.r : Math.max(meta.hx || 0.30, meta.hz || 0.30)) * sc;
      const distCenter = Math.hypot(dx - ix, dz - iz);
      const edgeDist = Math.max(0, distCenter - furnR);
      if (edgeDist <= DETECT_MARGIN) {
        if (!best || edgeDist < best.edgeDist) {
          best = { item: it, spec: DROP_FACILITY_MAP[it.type], ix, iz, furnR, edgeDist };
        }
      }
    }
    return best;
  }

  // v10.8.2: 放下猫猫时检测周围 1.3m 吸附半径内是否有猫窝 / 猫砂盆 / 玩具球 / 猫粮盆（需求 >= 50% 触发）
  function handleCatDroppedNearFurniture(c, dx, dz) {
    if (!c || !decor || !decor.items || !c.state) return false;
    const sr = Math.max(0.85, (c.root.scale.x || 1.25) / 1.25);
    const NEED_THRESHOLD = 50;
    const best = findDroppedNearFacilityTarget(c, dx, dz);
    if (!best) return false;

    // 1) 判断是否已有其他猫猫占用或正在该家具附近 -> 晕乎乎并溜走！
    const usedByOther = getUsedSlotsForItem(best.item, c).size > 0;
    let crowdedByOther = false;
    for (let i = 0; i < cats.length; i++) {
      const o = cats[i];
      if (o === c || (holdState.lifted && holdState.cat === o)) continue;
      const dOther = Math.hypot(o.root.position.x - best.ix, o.root.position.z - best.iz);
      if (dOther <= best.furnR + 0.50 * sr) { crowdedByOther = true; break; }
    }
    if (usedByOther || crowdedByOther) {
      showCatBubble(c, 'dizzy', 3.0);
      startCatFleeAwayFrom(c, best.ix, best.iz);
      setStatus('😵‍💫 ' + best.spec.label + ' 旁边已经有其他猫猫啦，「' + c.name + '」晕乎乎地跑走啦～');
      return true;
    }

    // 2) 判断该猫猫是否真的有这项需求（< 35 表示没需求 -> 直接跑走！）
    const needVal = Math.round(c.state[best.spec.statKey] || 0);
    if (needVal < NEED_THRESHOLD) {
      showCatBubble(c, 'mischief', 2.6);
      startCatFleeAwayFrom(c, best.ix, best.iz);
      setStatus('😏 「' + c.name + '」' + best.spec.needName + '仅 ' + needVal + '%（需≥50%），' + best.spec.noNeedMsg);
      return true;
    }

    // 3) 检查设施前置条件（饭盆没粮 / 砂盆已满）
    if (best.spec.kind === 'eat' && (!best.item.foodCtrl || best.item.foodCtrl.foodLevel <= 0.05)) {
      showCatBubble(c, 'hungry', 3.0);
      setStatus('🐟 「' + c.name + '」凑近一看猫粮盆空啦！快点「🥣 倒猫粮」吧～');
      return true;
    }
    if (best.spec.kind === 'litter' && best.item.litterCtrl && best.item.litterCtrl.hasRoomForClump && !best.item.litterCtrl.hasRoomForClump()) {
      showCatBubble(c, 'toilet', 3.0);
      setStatus('🚽 猫砂盆已经满啦（3/3坨），快点「🧹 铲屎」清理后再让「' + c.name + '」上厕所吧～');
      return true;
    }

    // 4) 有需求且无冲突 -> 立刻尝试前去执行！
    let ok = assignFacilityTask(c, best.spec.kind, best.item);
    // v10.8.3: 若玩家直接放在猫窝/猫砂盆正上方（红圈碰撞），即使 HPA 寻路临时未连通也直接平滑步入设施中心
    if (!ok && (best.spec.kind === 'sleep' || best.spec.kind === 'litter') && !(best.item && best.item.isBuiltInBed) && best.edgeDist <= 0.55 * sr) {
      wanderPaths.delete(c);
      c.setMode('walk', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
      if (c.state) c.state.externalWalk = true;
      catTasks.set(c, {
        kind: best.spec.kind, item: best.item, slotIdx: 0,
        phase: 'enter_facility', timer: 0, stallTimer: 0,
        lastCheckX: c.root.position.x, lastCheckZ: c.root.position.z,
        path: [], wpIdx: 0, tx: best.ix, tz: best.iz, ix: best.ix, iz: best.iz
      });
      ok = true;
    }
    if (ok) {
      const task = catTasks.get(c);
      if (task) task.playerDirected = true;
      if (task && best.spec.kind === 'sleep') task.forceSleep = true;
      // v10.8.2: 放在猫窝/猫砂盆正上方或紧邻（<=0.55m）时直接平滑步入中心；0.55m~1.3m 内则自然寻路走过去再步入中心
      if (task && (best.spec.kind === 'sleep' || best.spec.kind === 'litter') && !(best.item && best.item.isBuiltInBed) && best.edgeDist <= 0.55 * sr) {
        const dIn = Math.hypot(best.ix - c.root.position.x, best.iz - c.root.position.z);
        task.phase = 'enter_facility';
        task.timer = 0;
        task.enterDur = Math.max(0.45, Math.min(0.95, dIn / (1.35 * sr)));
        task.enterStartX = c.root.position.x;
        task.enterStartZ = c.root.position.z;
        task.enterYaw = Math.atan2(best.ix - c.root.position.x, best.iz - c.root.position.z);
      }
      const bubbleMap = { sleep: 'sleepy', litter: 'toilet', play: 'scratch', eat: 'hungry' };
      showCatBubble(c, bubbleMap[best.spec.kind] || 'happy', 2.6);
      const actMsg = {
        sleep: '正好困困（' + needVal + '），乖乖跑去猫窝睡觉啦～',
        litter: '正好想上厕所（' + needVal + '），赶紧钻进猫砂盆啦～',
        play: '正好手痒想玩（' + needVal + '），开心地扑向' + (best.spec.label || '玩具球') + '啦～',
        eat: '正好嘴馋（' + needVal + '），立刻凑到猫粮盆干饭啦～'
      };
      setStatus('🐾 「' + c.name + '」' + actMsg[best.spec.kind]);
      return true;
    }
    return true;
  }

  function assignBestFacilityTask(c, kind, types, filterFn, showDizzyOnFail) {
    if (c && c._walkCooldown > 0) return { ok: false, reason: 'cooldown', item: null };
    const list = findCandidateItems(types, filterFn);
    if (!list.length) return { ok: false, reason: 'none', item: null };
    const cx = c.root.position.x, cz = c.root.position.z;
    list.sort((a, b) => {
      const da = Math.hypot(a.group.position.x - cx, a.group.position.z - cz);
      const db = Math.hypot(b.group.position.x - cx, b.group.position.z - cz);
      return da - db;
    });
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (getUsedSlotsForItem(item, c).size >= getSlotCapacity(kind)) continue;
      if (assignFacilityTask(c, kind, item)) return { ok: true, reason: 'ok', item };
    }
    if (showDizzyOnFail) showCatBubble(c, 'dizzy', 3.0);
    return { ok: false, reason: 'blocked_or_occupied', item: null };
  }

  function getUsedSlotsForItem(item, excludeCat) {
    const used = new Set();
    catTasks.forEach((t, cat) => {
      if (cat !== excludeCat && t.item === item) used.add(t.slotIdx);
    });
    return used;
  }

  function computeSlotPoint(kind, item, slotIdx, sr) {
    const ix = item.group.position.x, iz = item.group.position.z;
    const rot = item.group.rotation.y || 0;
    if (kind === 'sleep' || kind === 'litter') {
      if (item && item.isBuiltInBed) {
        // 室内大懒人沙发：优先寻路到开阔入口格，到达后跳进坐垫里睡觉
        const ax = typeof item.approachX === 'number' ? item.approachX : ix;
        const az = typeof item.approachZ === 'number' ? item.approachZ : iz;
        const near = hpa.isWalkable(ax, az) ? { x: ax, z: az } : (hpa.findNearestWalkable(ax, az, 8) || hpa.findNearestWalkable(ix, iz, 20));
        return near
          ? { approachX: near.x, approachZ: near.z, finalX: near.x, finalZ: near.z }
          : null;
      }
      // 先寻路到设施外缘入口格，到达后再自然步入中心
      const entryD = 0.65 * sr;
      const ex = ix + Math.sin(rot) * entryD;
      const ez = iz + Math.cos(rot) * entryD;
      const near = hpa.findNearestWalkable(ex, ez, 5) || hpa.findNearestWalkable(ix, iz, 6);
      return { approachX: near ? near.x : ex, approachZ: near ? near.z : ez, finalX: ix, finalZ: iz };
    }
    // 吃饭/玩玩具：双槽位左右对称分布（间距 >= 0.85 * sr，多半径+8方向自适应绕开墙角）
    const distScales = kind === 'eat' ? [0.68, 0.88, 1.08, 1.28] : [0.74, 0.94, 1.14, 1.32];
    const angleOffsets = slotIdx === 0
      ? [0.65, 0.0, -0.65, 1.35, -1.35, 2.1, -2.1, Math.PI]
      : [-0.65, -1.35, 1.35, Math.PI, 2.2, -2.2, 0.0, 0.65];
    // 检查已占用槽位位置，确保第二只猫与第一只猫保持安全间隔
    const otherPts = [];
    catTasks.forEach((t) => { if (t.item === item) otherPts.push({ x: t.tx, z: t.tz }); });
    for (let di = 0; di < distScales.length; di++) {
      const d = distScales[di] * sr;
      for (let i = 0; i < angleOffsets.length; i++) {
        const a = rot + angleOffsets[i];
        const px = ix + Math.sin(a) * d;
        const pz = iz + Math.cos(a) * d;
        if (!hpa.isWalkable(px, pz)) continue;
        const tooClose = otherPts.some((p) => Math.hypot(px - p.x, pz - p.z) < 0.75 * sr);
        if (tooClose) continue;
        return { approachX: px, approachZ: pz, finalX: px, finalZ: pz };
      }
    }
    const near = hpa.findNearestWalkable(ix, iz, 8);
    if (!near) return null;
    if (otherPts.some((p) => Math.hypot(near.x - p.x, near.z - p.z) < 0.65 * sr)) return null;
    return { approachX: near.x, approachZ: near.z, finalX: near.x, finalZ: near.z };
  }

  // v10.8.4: 玩具类（猫抓球/猫爬架/猫抓板）槽位 360° 多角度候选（24 方向 × 4 半径），按离猫距离排序
  function computePlaySlotCandidates(item, sr, cx, cz) {
    const ix = item.group.position.x, iz = item.group.position.z;
    const distScales = [0.74, 0.94, 1.14, 1.32];
    const N = 24;
    const otherPts = [];
    catTasks.forEach((t) => { if (t.item === item) otherPts.push({ x: t.tx, z: t.tz }); });
    const out = [];
    for (let di = 0; di < distScales.length; di++) {
      const d = distScales[di] * sr;
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2;
        const px = ix + Math.sin(a) * d;
        const pz = iz + Math.cos(a) * d;
        if (!hpa.isWalkable(px, pz)) continue;
        if (otherPts.some((p) => Math.hypot(px - p.x, pz - p.z) < 0.75 * sr)) continue;
        out.push({ x: px, z: pz, score: Math.hypot(px - cx, pz - cz) + di * 0.20 * sr });
      }
    }
    out.sort((a, b) => a.score - b.score);
    return out;
  }

  function measurePathLen(sx, sz, path) {
    let len = 0, lx = sx, lz = sz;
    for (let i = 0; i < path.length; i++) {
      len += Math.hypot(path[i].x - lx, path[i].z - lz);
      lx = path[i].x; lz = path[i].z;
    }
    return len;
  }

  function assignFacilityTask(c, kind, item) {
    if (!item || (holdState.lifted && holdState.cat === c) || activeJumps.has(c)) return false;
    if (c && c._walkCooldown > 0) return false;
    if (perchedCats.has(c)) { const p = perchedCats.get(c); const land = findJumpDownLanding(p.x, p.z); if (land) startCatJump(c, land.x, hpa.sampleHeight(land.x, land.z), land.z); return false; }
    const cap = getSlotCapacity(kind);
    const used = getUsedSlotsForItem(item, c);
    let slotIdx = -1;
    for (let s = 0; s < cap; s++) {
      if (!used.has(s)) { slotIdx = s; break; }
    }
    if (slotIdx === -1) return false; // 该设施已满员，不扎堆穿模！

    const sr = Math.max(0.85, (c.root.scale.x || 1.25) / 1.25);
    const cx = c.root.position.x, cz = c.root.position.z;
    let slotPt = null, path = null;
    if (kind === 'play') {
      // v10.8.4: 以前玩具槽位固定按角度顺序挑第一个可走点，猫被放到球的另一侧（如 Bruno 茶几角）时
      // 会被派去绕整张茶几走一大圈，途中被防原地踏步看门狗静默取消 →「走到球旁停住不玩」。
      // 现在 360° 选离猫最近、且寻路不绕远的槽位。
      const cands = computePlaySlotCandidates(item, sr, cx, cz);
      let bestLen = Infinity;
      for (let i = 0; i < cands.length && i < 10; i++) {
        const pth = hpa.findPath(cx, cz, cands[i].x, cands[i].z, { goalSnapRings: 2 });
        if (!pth || !pth.length) continue;
        const len = measurePathLen(cx, cz, pth);
        if (len < bestLen) {
          bestLen = len;
          slotPt = { approachX: cands[i].x, approachZ: cands[i].z, finalX: cands[i].x, finalZ: cands[i].z };
          path = pth;
        }
        if (len <= Math.hypot(cands[i].x - cx, cands[i].z - cz) * 1.6 + 1.2 * sr) break;
      }
    }
    if (!slotPt) {
      slotPt = computeSlotPoint(kind, item, slotIdx, sr);
      if (!slotPt) return false;
      path = hpa.findPath(cx, cz, slotPt.approachX, slotPt.approachZ, { goalSnapRings: 2 });
    }
    if (!path || !path.length) {
      // HPA* 判定不可达：立刻放弃并头顶冒出晕表情气泡！
      logHpaDiag('hpa_no_path', c, {
        kind,
        item: item && item.meta ? item.meta.name : kind,
        from: [+cx.toFixed(2), +cz.toFixed(2)],
        to: [+slotPt.approachX.toFixed(2), +slotPt.approachZ.toFixed(2)]
      });
      showCatBubble(c, 'dizzy', 3.0);
      return false;
    }

    wanderPaths.delete(c);
    c.setMode('walk', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
    if (c.state) c.state.externalWalk = true;
    catTasks.set(c, {
      kind, item, slotIdx,
      phase: 'approach',
      timer: 0,
      stallTimer: 0,
      lastCheckX: cx,
      lastCheckZ: cz,
      path,
      wpIdx: 0,
      tx: slotPt.finalX,
      tz: slotPt.finalZ,
      ix: item.group.position.x,
      iz: item.group.position.z
    });
    return true;
  }

  function startLitterFlow() {
    const boxes = findCandidateItems(['litter_box']);
    if (!boxes.length) {
      setStatus('🚽 房间里还没有猫砂盆！点右上角「🛋️ 装修 → 🐾 猫咪」摆一个吧～');
      return;
    }
    const targets = getActiveCats();
    let firstBox = null, assigned = 0;
    targets.forEach((c) => {
      const res = assignBestFacilityTask(c, 'litter', ['litter_box'], (b) => b.litterCtrl && b.litterCtrl.getRemainingCount() < 3, true);
      if (res.ok) { assigned++; if (!firstBox) firstBox = res.item; }
    });
    if (!assigned || !firstBox) {
      const who = getTargetLabel();
      setStatus('😵‍💫 ' + who + ' 暂时去不了猫砂盆（已被占用或通道被挡住）');
      return;
    }
    const box = firstBox;
    const targetCat = targets[0];
    hudCat = targetCat;
    const bx = box.group.position.x, bz = box.group.position.z;
    const sr = Math.max(1.0, (targetCat.root.scale.x || 1.25) / 1.25);
    const vd = getOpenCornerDir(); glideCameraTo(clampCamPos(new THREE.Vector3(bx + vd.x * 3.1 * sr, 2.0 * sr, bz + vd.z * 3.1 * sr)), new THREE.Vector3(bx, 0.3, bz), 0.7);
    setStatus('🚽 ' + targetCat.name + ' 憋不住啦，正沿 HPA* 路线跑去双层猫砂盆～');
  }

  function stepAlongPath(c, path, wpIdx, speed, dt) {
    const wp = path[wpIdx];
    const finalWp = path[path.length - 1] || wp;
    const cx = c.root.position.x, cz = c.root.position.z;
    const dx = wp.x - cx, dz = wp.z - cz;
    const dist = Math.hypot(dx, dz);
    const liveRatio = Math.max(0.8, (c.root.scale.x || 1.25) / 1.25);
    if (dist < 0.26 * liveRatio) {
      return { reachedWp: true, dx, dz, dist };
    }

    const step = Math.min(dist, speed * dt);
    let moveX = (dx / dist) * step;
    let moveZ = (dz / dist) * step;
    if (window.CatCollision && window.CatCollision.computeSmoothSlideStep) {
      const sl = window.CatCollision.computeSmoothSlideStep(
        c, dx, dz, step, room ? room.obstacles : [], cats, finalWp.x, finalWp.z
      );
      moveX = sl.dx;
      moveZ = sl.dz;
    }

    const moveLen = Math.hypot(moveX, moveZ);
    const desiredYaw = moveLen > 1e-4 ? Math.atan2(moveX, moveZ) : Math.atan2(dx, dz);
    const curYaw = (c.state && typeof c.state.facingYaw === 'number') ? c.state.facingYaw : c.root.rotation.y;
    let diff = ((desiredYaw - curYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    // v12.1: 先原地快速顺滑转向对准前进方向，再严格沿猫身朝向前进，彻底消除侧向平移与倒退走路！
    const maxYawStep = 8.2 * dt;
    const newYaw = Math.abs(diff) <= maxYawStep ? desiredYaw : (curYaw + Math.sign(diff) * maxYawStep);
    c.root.rotation.y = newYaw;
    if (c.state) c.state.facingYaw = newYaw;

    let remErr = Math.abs(((desiredYaw - newYaw + Math.PI) % (Math.PI * 2)) - Math.PI);
    if (remErr > Math.PI) remErr = Math.PI * 2 - remErr;
    const align = remErr > 0.78 ? 0.0 : Math.cos(remErr);
    if (align > 0.01 && moveLen > 1e-5) {
      const fwdStep = Math.min(dist, moveLen) * align;
      c.root.position.x += Math.sin(newYaw) * fwdStep;
      c.root.position.z += Math.cos(newYaw) * fwdStep;
    }
    return { reachedWp: false, dx, dz, dist };
  }

  // v10.8.4: 进入 playing 前，沿玩具外圈弧线平滑走到选中站位（代替旧版直接瞬移到站位）
  function beginToyPlay(c, t) {
    const yaw = Math.atan2(t.propX - c.root.position.x, t.propZ - c.root.position.z);
    c.root.rotation.y = yaw; if (c.state) { c.state.facingYaw = yaw; c.state.externalWalk = false; }
    t.phase = 'playing';
    t.timer = 0;
    if (t.playMode === 'scratch_post') {
      c.setMode('scratch_post', { externalPropPos: new THREE.Vector3(t.propX, 0, t.propZ), duration: t.duration });
      showCatBubble(c, 'scratch', 3.0);
      setStatus('🪵 ' + c.name + ' 扒着原木猫爬架柱子，站起身拉长身子疯狂磨爪～');
    } else {
      c.setMode('scratch', { externalPropPos: new THREE.Vector3(t.propX, 0, t.propZ), duration: t.duration });
      showCatBubble(c, 'happy', 3.0);
      setStatus('🧶 ' + c.name + ' 贴近剑麻猫抓球，双爪交替拍打滚球玩耍中～');
    }
  }

  // v10.8.4: 绕玩具弧线可达性：顺/逆时针各取 7 个采样点，返回被家具/墙挡得更少的方向（并列取更短弧）
  function playArcInfo(propX, propZ, x0, z0, x1, z1, liveRatio) {
    const a0 = Math.atan2(x0 - propX, z0 - propZ);
    const a1 = Math.atan2(x1 - propX, z1 - propZ);
    const r0 = Math.hypot(x0 - propX, z0 - propZ);
    const r1 = Math.hypot(x1 - propX, z1 - propZ);
    let dA = a1 - a0;
    while (dA > Math.PI) dA -= Math.PI * 2;
    while (dA < -Math.PI) dA += Math.PI * 2;
    const obsL = (room && room.obstacles) || [];
    const b = room && room.bounds;
    const inflate = 0.15 * liveRatio;
    const blockedAt = function (qx, qz) {
      if (b && (qx < b.minX + 0.3 * liveRatio || qx > b.maxX - 0.3 * liveRatio || qz < b.minZ + 0.3 * liveRatio || qz > b.maxZ - 0.3 * liveRatio)) return true;
      for (let oi = 0; oi < obsL.length; oi++) {
        const o = obsL[oi];
        if (typeof o.surfaceY === 'number' && o.surfaceY < 0.12) continue;
        if (o.type === 'circle' && typeof o.r === 'number') { if (Math.hypot(qx - o.x, qz - o.z) < o.r + inflate) return true; }
        else if (typeof o.minX === 'number') { if (qx > o.minX - inflate && qx < o.maxX + inflate && qz > o.minZ - inflate && qz < o.maxZ + inflate) return true; }
      }
      return false;
    };
    const countBlocked = function (dAng) {
      let n = 0;
      for (let i = 1; i < 8; i++) {
        const f = i / 8;
        const a = a0 + dAng * f, r = r0 + (r1 - r0) * f;
        if (blockedAt(propX + Math.sin(a) * r, propZ + Math.cos(a) * r)) n++;
      }
      return n;
    };
    if (Math.abs(dA) < 1e-3) return { dA: dA, n: 0, a0: a0, r0: r0, r1: r1 };
    const dAlt = dA > 0 ? dA - Math.PI * 2 : dA + Math.PI * 2;
    const nMain = countBlocked(dA), nAlt = countBlocked(dAlt);
    return (nAlt < nMain) ? { dA: dAlt, n: nAlt, a0: a0, r0: r0, r1: r1 } : { dA: dA, n: nMain, a0: a0, r0: r0, r1: r1 };
  }

  function startPlayReposition(c, t, spot, propX, propZ, playMode) {
    t.propX = propX; t.propZ = propZ; t.playMode = playMode; t.playSpotHow = spot.how;
    t.playSpotX = spot.x; t.playSpotZ = spot.z;
    const liveRatio = Math.max(0.8, (c.root.scale.x || 1.25) / 1.25);
    const x0 = c.root.position.x, z0 = c.root.position.z;
    const moveD = Math.hypot(spot.x - x0, spot.z - z0);
    if (moveD <= 0.12 * liveRatio) {
      c.root.position.x = spot.x;
      c.root.position.z = spot.z;
      beginToyPlay(c, t);
      return;
    }
    const arcInfo = playArcInfo(propX, propZ, x0, z0, spot.x, spot.z, liveRatio);
    const dUse = arcInfo.dA, a0 = arcInfo.a0, r0 = arcInfo.r0, r1 = arcInfo.r1;
    const arcLen = Math.abs(dUse) * Math.max(r0, r1) + Math.abs(r1 - r0);
    t.phase = 'play_reposition';
    t.timer = 0;
    t.repA0 = a0; t.repDA = dUse; t.repR0 = r0; t.repR1 = r1;
    t.repDur = Math.max(0.3, Math.min(3.2, arcLen / (1.05 * liveRatio)));
    c.setMode('walk', { obstacles: [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
    if (c.state) c.state.externalWalk = true;
  }

  function updateCatTasks(dt) {
    catTasks.forEach((t, c) => {
      const liveRatio = Math.max(0.8, (c.root.scale.x || 1.25) / 1.25);
      const speed = 1.05 * liveRatio;

      if (t.phase === 'approach') {
        // 卡死检测与硬超时兜底：总寻路超过 11.5s 或连续 3.2s 位移 < 0.08m，立刻放弃任务回到 idle 绝不永久 pending
        t.totalApproachTimer = (t.totalApproachTimer || 0) + dt;
        t.stallTimer += dt;
        if (t.totalApproachTimer >= 11.5) {
          clearCatTask(c);
          scheduleNextAutoIdle(c);
          c._facilityBackoff = 3.0;
          c.setMode('idle');
          return;
        }
        if (t.stallTimer >= 0.5) {
          const moved = Math.hypot(c.root.position.x - t.lastCheckX, c.root.position.z - t.lastCheckZ);
          if (moved >= 0.08) {
            t.stallTimer = 0;
            t.lastCheckX = c.root.position.x;
            t.lastCheckZ = c.root.position.z;
          } else if (t.stallTimer >= 3.2) {
            const wpCur = t.path && t.path[t.wpIdx] ? t.path[t.wpIdx] : null;
            logHpaDiag('task_stall', c, {
              kind: t.kind,
              pos: [+c.root.position.x.toFixed(2), +c.root.position.z.toFixed(2)],
              wp: wpCur ? [+wpCur.x.toFixed(2), +wpCur.z.toFixed(2)] : null
            });
            clearCatTask(c);
            scheduleNextAutoIdle(c);
            c._facilityBackoff = 3.0;
            c.setMode('idle');
            setStatus('🐾 ' + c.name + ' 发现前方被挡住，已自动放弃路线改去散步～');
            return;
          }
        }

        const res = stepAlongPath(c, t.path, t.wpIdx, speed, dt);
        if (res.reachedWp) {
          t.wpIdx++;
          if (t.wpIdx >= t.path.length) {
            // v10.7.0: 零瞬移到位（最后一步位移严格限幅 <= 0.12 * liveRatio）
            const dFinX = t.tx - c.root.position.x;
            const dFinZ = t.tz - c.root.position.z;
            const dFin = Math.hypot(dFinX, dFinZ);
            const maxFin = 0.12 * liveRatio;
            if (dFin > maxFin && dFin > 1e-6) {
              c.root.position.x += (dFinX / dFin) * maxFin;
              c.root.position.z += (dFinZ / dFin) * maxFin;
            } else {
              c.root.position.x = t.tx;
              c.root.position.z = t.tz;
            }
            if (c.state) c.state.externalWalk = false;
            const faceYaw = Math.atan2(t.ix - t.tx, t.iz - t.tz);
            if (Math.hypot(t.ix - t.tx, t.iz - t.tz) > 0.05) {
              c.root.rotation.y = faceYaw;
              if (c.state) c.state.facingYaw = faceYaw;
            }
            t.timer = 0;
            const isFloorBoxOrBed = (t.kind === 'litter') || (t.kind === 'sleep' && !(t.item && (t.item.isBuiltInBed || t.item.type === 'sofa_walnut' || t.item.type === 'sofa_cream')));
            if (isFloorBoxOrBed) {
              // v10.8.1: 平滑步入猫砂盆 / 奶油软猫窝正中心，绝不在外面拉屎或地上睡觉！
              t.phase = 'enter_facility';
              t.enterDur = 0.48;
              t.enterStartX = c.root.position.x;
              t.enterStartZ = c.root.position.z;
              t.enterYaw = Math.atan2(t.ix - c.root.position.x, t.iz - c.root.position.z);
              c.setMode('walk', { obstacles: [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
              if (c.state) c.state.externalWalk = true;
            } else if (t.kind === 'eat') {
              t.phase = 'eating';
              t.duration = 4.6;
              c.setMode('eat', { externalPropPos: new THREE.Vector3(t.ix, 0, t.iz), duration: t.duration });
              showCatBubble(c, 'yummy', 3.0);
              setStatus('😋 ' + c.name + ' 跑到猫粮盆前，趴低小脑袋吧唧吧唧干饭中～');
            } else if (t.kind === 'sleep') {
              const isCoco = (c.state && c.state.catKey === 'coco') || c.name === 'coco';
              const doCozyLoaf = t.forceSleep ? false : (isCoco ? (Math.random() < 0.62) : (Math.random() < 0.18));
              const doCozyGroom = t.forceSleep ? false : (!doCozyLoaf && isCoco && Math.random() < 0.68);
              t.cozyLoaf = doCozyLoaf;
              t.cozyGroom = doCozyGroom;
              t.duration = (doCozyLoaf ? (22 + Math.random() * 16) : (10 + Math.random() * 20)) * (isCoco ? 1.2 : 1.0);
              const cozyMode = doCozyLoaf ? 'loaf' : (doCozyGroom ? 'groom' : 'sleep');
              if (t.item && (t.item.isBuiltInBed || t.item.type === 'sofa_walnut' || t.item.type === 'sofa_cream')) {
                t.phase = 'jumping_to_bed';
                const seatY = t.item.isBuiltInBed ? t.item.group.position.y : (t.item.type === 'sofa_walnut' ? 0.50 : 0.45);
                const spotName = t.item.name || (t.item.meta && t.item.meta.name) || '沙发';
                const jumped = startCatJump(c, t.ix, seatY, t.iz, 'up', {
                  bypassHeightCheck: true,
                  keepTask: true,
                  onLand: () => {
                    if (catTasks.get(c) === t) {
                      t.phase = 'sleeping';
                      t.timer = 0;
                      perchedCats.delete(c);
                      c.setMode(cozyMode, { duration: t.duration });
                      showCatBubble(c, doCozyGroom ? 'happy' : 'sleepy', 3.2);
                      setStatus((doCozyGroom ? '✨ ' : '😴 ') + c.name + ' 跳上「' + spotName + '」，' + (doCozyGroom ? '乖乖窝着安静舔毛中～' : '蜷成一团香香睡着啦～'));
                    }
                  }
                });
                if (!jumped) {
                  t.phase = 'sleeping';
                  c.setMode(cozyMode, { duration: t.duration });
                }
              } else {
                t.phase = 'sleeping';
                c.setMode(cozyMode, { duration: t.duration });
                showCatBubble(c, doCozyGroom ? 'happy' : 'sleepy', 3.2);
                setStatus((doCozyGroom ? '✨ ' : '😴 ') + c.name + ' 钻进奶油软猫窝，' + (doCozyGroom ? '乖乖窝在里面安静舔毛～' : '蜷成一团香香睡着啦～'));
              }
            } else if (t.kind === 'play') {
              t.phase = 'playing';
              t.duration = 10 + Math.random() * 20;
              const sr = Math.max(0.85, (c.root.scale.x || 1.25) / 1.25);
              const isPlaySpotClear = function (px, pz) {
                const b = room && room.bounds;
                if (b) {
                  const wp = 0.42 * sr;
                  if (px < b.minX + wp || px > b.maxX - wp || pz < b.minZ + wp || pz > b.maxZ - wp) return false;
                }
                const obsL = (room && room.obstacles) || [];
                for (let oi = 0; oi < obsL.length; oi++) {
                  const o = obsL[oi];
                  if (typeof o.surfaceY === 'number' && o.surfaceY < 0.12) continue;
                  if (o.type === 'circle' && typeof o.r === 'number') {
                    if (Math.hypot(px - o.x, pz - o.z) < o.r + 0.04 * sr) return false;
                  } else if (typeof o.minX === 'number') {
                    if (px > o.minX - 0.02 && px < o.maxX + 0.02 && pz > o.minZ - 0.02 && pz < o.maxZ + 0.02) return false;
                  }
                }
                return true;
              };
              // v10.8.4: 360° 多角度（24 方向 × 2 半径）站位搜索：挑离猫最近且不碰茶几/墙体的有效站位；
              // 都不满足净空时退而取最近的 HPA 可行走点（仍在家具外，不穿模）。axisPenalty 用于优先剑麻球木架敞开面。
              const pickPlayStandSpot = function (cxT, czT, standD, axisYaw, axisPenalty) {
                const px0 = c.root.position.x, pz0 = c.root.position.z;
                const N = 24;
                const radii = [standD, standD * 1.12];
                let best = null, bestScore = Infinity, bestW = null, bestWScore = Infinity;
                // 猫身体净空（猫身半径约 0.30 * sr）：站位离茶几/柜子等盒体 >= 0.30 * sr，离圆柱体 >= r + 0.22 * sr，优先采用
                const obsB = (room && room.obstacles) || [];
                const bodyClear = function (qx, qz) {
                  for (let oi = 0; oi < obsB.length; oi++) {
                    const o = obsB[oi];
                    if (typeof o.surfaceY === 'number' && o.surfaceY < 0.12) continue;
                    if (o.type === 'circle' && typeof o.r === 'number') {
                      if (Math.hypot(qx - o.x, qz - o.z) < o.r + 0.22 * sr) return false;
                    } else if (typeof o.minX === 'number') {
                      const ex = Math.max(o.minX - qx, 0, qx - o.maxX), ez = Math.max(o.minZ - qz, 0, qz - o.maxZ);
                      if (Math.hypot(ex, ez) < 0.30 * sr) return false;
                    }
                  }
                  return true;
                };
                for (let ri = 0; ri < radii.length; ri++) {
                  for (let k = 0; k < N; k++) {
                    const a = (k / N) * Math.PI * 2;
                    const qx = cxT + Math.sin(a) * radii[ri];
                    const qz = czT + Math.cos(a) * radii[ri];
                    const dCat = Math.hypot(qx - px0, qz - pz0);
                    let score = dCat + ri * 0.15 * sr;
                    if (axisPenalty) { const sOff = Math.abs(Math.sin(a - axisYaw)); score += sOff > 0.72 ? axisPenalty * 6.5 : axisPenalty * sOff; }
                    if (isPlaySpotClear(qx, qz)) {
                      if (!bodyClear(qx, qz)) score += 50;
                      if (dCat > 0.12 * sr) score += playArcInfo(cxT, czT, px0, pz0, qx, qz, sr).n * 3.0 * sr;
                      if (score < bestScore) { bestScore = score; best = { x: qx, z: qz, how: 'clear' }; }
                    } else if (hpa && hpa.isWalkable && hpa.isWalkable(qx, qz)) {
                      if (score < bestWScore) { bestWScore = score; bestW = { x: qx, z: qz, how: 'walkable' }; }
                    }
                  }
                }
                if (best) return best;
                if (bestW) return bestW;
                // 兜底：猫已在玩具旁（物理已保证不在家具内）就原地开玩；否则取玩具旁最近可行走点
                if (Math.hypot(px0 - cxT, pz0 - czT) <= standD * 1.8) return { x: px0, z: pz0, how: 'stay' };
                const nw = hpa && hpa.findNearestWalkable ? hpa.findNearestWalkable(cxT, czT, 8) : null;
                if (nw) return { x: nw.x, z: nw.z, how: 'nearest_walkable' };
                return t.playerDirected ? { x: px0, z: pz0, how: 'stay' } : null;
              };
              if (t.item && t.item.type === 'cat_tree') {
                // v10.7.0: 精准贴近猫爬架主立柱且绕开副柱/周围固体障碍物，杜绝抓柱穿模
                const post = (decor.getCatTreePostWorldPos && decor.getCatTreePostWorldPos(t.item)) || { x: t.ix, z: t.iz, r: 0.1 };
                const standD = post.r + 0.30 * sr;
                const spot = pickPlayStandSpot(post.x, post.z, standD, 0, 0);
                if (!spot) {
                  clearCatTask(c);
                  c.setMode('idle');
                  setStatus('🐾 ' + c.name + ' 发现猫爬架周围太挤，换个地方玩～');
                } else {
                  startPlayReposition(c, t, spot, post.x, post.z, 'scratch_post');
                }
              } else if (t.item && t.item.type === 'scratch_board') {
                // 爬到猫抓板上方（前半身/整个身体压在瓦楞板上），面向板身前段抓挠
                const ry = t.item.group.rotation.y || 0;
                const sc = t.item.group.scale.x || 1.25;
                const topY = decor.getScratchBoardTopY ? decor.getScratchBoardTopY(t.item) : 0.08;
                const dirX = Math.cos(ry), dirZ = -Math.sin(ry);
                c.root.position.set(t.ix - dirX * 0.16 * sc, topY, t.iz - dirZ * 0.16 * sc);
                const aimX = t.ix + dirX * 0.24 * sc, aimZ = t.iz + dirZ * 0.24 * sc;
                const yaw = Math.atan2(aimX - c.root.position.x, aimZ - c.root.position.z);
                c.root.rotation.y = yaw; if (c.state) c.state.facingYaw = yaw;
                c.setMode('scratch_flat', { externalPropPos: new THREE.Vector3(aimX, topY, aimZ), duration: t.duration });
                showCatBubble(c, 'happy', 3.0);
                setStatus('📦 ' + c.name + ' 整个爬上瓦楞猫抓板埋头猛抓，爽得直呼噜～');
              } else {
                // v10.2.3: 正对剑麻球木架敞开面（+Z/-Z 轴向，避开左右木柱），笔直正着抓球！
                const ry = (t.item && t.item.group) ? (t.item.group.rotation.y || 0) : 0;
                const fx = Math.sin(ry), fz = Math.cos(ry);
                const standD = 0.72 * sr;
                // v10.8.4: 原来只试「当前侧 + 对侧 + 原地」3 个点，球紧挨茶几/墙时 sx = null 静默取消玩耍；
                // 现改为 360° 搜索，敞开面（±Z 轴向）优先，左右木柱侧作为备选。
                const spot = pickPlayStandSpot(t.ix, t.iz, standD, ry, 0.6 * sr); // 敞开面 ±46° 内按距离挑，木柱侧仅在敞开面全被挡时启用
                if (!spot) {
                  clearCatTask(c);
                  c.setMode('idle');
                  setStatus('🐾 ' + c.name + ' 发现玩具球周围太挤，换个地方玩～');
                } else {
                  startPlayReposition(c, t, spot, t.ix, t.iz, 'scratch');
                }
              }
            } else if (t.kind === 'scratch_furniture') {
              t.duration = 10 + Math.random() * 14;
              const isDesk = t.item && (t.item.isDeskSpot || (/键盘|鼠标垫|书桌|电脑桌|工作台/.test(t.item.name || '') && !/柜/.test(t.item.name || '')));
              const fname = (t.item && t.item.name) ? t.item.name : '家具';
              const srF = Math.max(0.85, (c.root.scale.x || 1.25) / 1.25);
              if (isDesk) {
                // v10.7.0: 桌面抓挠 5 点足底平整净空检测（中心 + 四向 0.22 * sr，全命中台面且高度差 <= 0.09）
                let foundFlatDesk = null;
                if (hpa && hpa.samplePerchAt) {
                  const footOff = 0.22 * srF;
                  const dxC = c.root.position.x - t.ix, dzC = c.root.position.z - t.iz;
                  const dLen = Math.hypot(dxC, dzC) || 1;
                  const hxD = (t.item && typeof t.item.hx === 'number') ? t.item.hx : 0.7;
                  const hzD = (t.item && typeof t.item.hz === 'number') ? t.item.hz : 0.5;
                  const probes = [
                    [t.ix, t.iz],
                    [t.ix + (dxC / dLen) * 0.25, t.iz + (dzC / dLen) * 0.25],
                    [t.ix + 0.30, t.iz], [t.ix - 0.30, t.iz],
                    [t.ix, t.iz + 0.30], [t.ix, t.iz - 0.30],
                    [t.ix + Math.min(0.65, hxD * 0.55), t.iz + Math.min(0.45, hzD * 0.45)],
                    [t.ix - Math.min(0.65, hxD * 0.55), t.iz + Math.min(0.45, hzD * 0.45)],
                    [t.ix + Math.min(0.65, hxD * 0.55), t.iz - Math.min(0.45, hzD * 0.45)],
                    [t.ix - Math.min(0.65, hxD * 0.55), t.iz - Math.min(0.45, hzD * 0.45)]
                  ];
                  for (let pi = 0; pi < probes.length; pi++) {
                    const px = probes[pi][0], pz = probes[pi][1];
                    const p0 = hpa.samplePerchAt(px, pz);
                    if (!p0 || typeof p0.y !== 'number' || p0.y < 0.55 || p0.y > 6.0) continue;
                    const p1 = hpa.samplePerchAt(px + footOff, pz);
                    const p2 = hpa.samplePerchAt(px - footOff, pz);
                    const p3 = hpa.samplePerchAt(px, pz + footOff);
                    const p4 = hpa.samplePerchAt(px, pz - footOff);
                    if (!p1 || !p2 || !p3 || !p4) continue;
                    const ys = [p0.y, p1.y, p2.y, p3.y, p4.y];
                    const minPY = Math.min.apply(null, ys);
                    const maxPY = Math.max.apply(null, ys);
                    if (minPY >= 0.55 && maxPY <= 6.0 && (maxPY - minPY) <= 0.09) {
                      foundFlatDesk = { x: p0.x, y: p0.y, z: p0.z };
                      break;
                    }
                  }
                }
                if (!foundFlatDesk) {
                  // 找不到平整无杂物空位则放弃跳桌，杜绝穿入键盘/增高架/水杯或悬空
                  clearCatTask(c);
                  c.setMode('idle');
                } else {
                  const deskX = foundFlatDesk.x, deskY = foundFlatDesk.y, deskZ = foundFlatDesk.z;
                  t.phase = 'jumping_to_desk';
                  t.onDeskSurface = true;
                  const jumped = startCatJump(c, deskX, deskY, deskZ, 'up', {
                    bypassHeightCheck: true,
                    keepTask: true,
                    onLand: () => {
                      if (catTasks.get(c) === t) {
                        t.phase = 'scratching_furniture';
                        t.timer = 0;
                        perchedCats.set(c, { x: deskX, y: deskY, z: deskZ, timer: t.duration + 3.0 });
                        c.root.position.set(deskX, deskY + 0.008, deskZ);
                        if (c.state && c.state.pos) c.state.pos.set(deskX, deskY + 0.008, deskZ);
                        const aimVec = new THREE.Vector3(deskX + Math.sin(c.root.rotation.y) * 0.5, deskY, deskZ + Math.cos(c.root.rotation.y) * 0.5);
                        c.setMode('scratch_flat', { externalPropPos: aimVec, duration: t.duration, mischief: true });
                        showCatBubble(c, 'mischief', 4.5);
                        setStatus('😏 ' + c.name + ' 纵身跳上桌面正在狂踩狂抓「' + fname + '」！长按拎起可打断～');
                      }
                    }
                  });
                  if (!jumped) {
                    clearCatTask(c);
                    c.setMode('idle');
                  }
                }
              } else {
                const usePost = !(t.item && t.item.scratchStyle === 'flat');
                // v10.7.0: 地面扶抓启动前严格校验站位位于所有固体障碍物之外且距目标边缘 <= 0.72 * sr
                const cx = t.ix, cz = t.iz;
                const hx = (t.item && typeof t.item.hx === 'number') ? t.item.hx : 0.6;
                const hz = (t.item && typeof t.item.hz === 'number') ? t.item.hz : 0.6;
                const surfH = (t.item && typeof t.item.surfaceY === 'number') ? t.item.surfaceY : 1.0;
                const isLowCushion = usePost && (surfH / srF) < 0.55;
                const leanDist = (isLowCushion ? 0.36 : 0.48) * srF;
                const obsList = (room && room.obstacles) || [];
                const bnd = room && room.bounds;
                const isClearFloorSpot = function (px, pz) {
                  if (bnd) {
                    const wp = 0.42 * srF;
                    if (px < bnd.minX + wp || px > bnd.maxX - wp || pz < bnd.minZ + wp || pz > bnd.maxZ - wp) return false;
                  }
                  const ex = THREE.MathUtils.clamp(px, cx - hx, cx + hx);
                  const ez = THREE.MathUtils.clamp(pz, cz - hz, cz + hz);
                  if (Math.hypot(px - ex, pz - ez) > 0.72 * srF) return false;
                  for (let oi = 0; oi < obsList.length; oi++) {
                    const o = obsList[oi];
                    if (typeof o.surfaceY === 'number' && o.surfaceY < 0.12) continue;
                    if (o.type === 'circle' && typeof o.r === 'number') {
                      if (Math.hypot(px - o.x, pz - o.z) < o.r + 0.04 * srF) return false;
                    } else if (typeof o.minX === 'number') {
                      if (px > o.minX - 0.02 && px < o.maxX + 0.02 && pz > o.minZ - 0.02 && pz < o.maxZ + 0.02) return false;
                    }
                  }
                  return true;
                };
                const edgeX = THREE.MathUtils.clamp(c.root.position.x, cx - hx, cx + hx);
                const edgeZ = THREE.MathUtils.clamp(c.root.position.z, cz - hz, cz + hz);
                const dxE = c.root.position.x - edgeX, dzE = c.root.position.z - edgeZ;
                const dE = Math.hypot(dxE, dzE);
                let candX = c.root.position.x, candZ = c.root.position.z;
                if (usePost && dE > 0.02) {
                  candX = edgeX + (dxE / dE) * leanDist;
                  candZ = edgeZ + (dzE / dE) * leanDist;
                }
                if (!isClearFloorSpot(candX, candZ)) {
                  // 尝试沿外法线略微退让或保持当前位置
                  if (isClearFloorSpot(c.root.position.x, c.root.position.z)) {
                    candX = c.root.position.x;
                    candZ = c.root.position.z;
                  } else if (dE > 0.02 && isClearFloorSpot(edgeX + (dxE / dE) * (0.62 * srF), edgeZ + (dzE / dE) * (0.62 * srF))) {
                    candX = edgeX + (dxE / dE) * (0.62 * srF);
                    candZ = edgeZ + (dzE / dE) * (0.62 * srF);
                  } else {
                    candX = null;
                  }
                }
                if (candX === null) {
                  clearCatTask(c);
                  c.setMode('idle');
                } else {
                  t.phase = 'scratching_furniture';
                  c.root.position.x = candX;
                  c.root.position.z = candZ;
                  const fEdgeX = THREE.MathUtils.clamp(candX, cx - hx, cx + hx);
                  const fEdgeZ = THREE.MathUtils.clamp(candZ, cz - hz, cz + hz);
                  const faceYaw = Math.atan2(fEdgeX - candX, fEdgeZ - candZ);
                  if (Math.hypot(fEdgeX - candX, fEdgeZ - candZ) > 0.02) {
                    c.root.rotation.y = faceYaw;
                    if (c.state) c.state.facingYaw = faceYaw;
                  }
                  const targetVec = new THREE.Vector3(fEdgeX, 0, fEdgeZ);
                  const scratchMode = usePost ? (isLowCushion ? 'scratch_low' : 'scratch_post') : 'scratch_flat';
                  c.setMode(scratchMode, { externalPropPos: targetVec, duration: t.duration, mischief: true });
                  showCatBubble(c, 'mischief', 4.5);
                  setStatus('😏 ' + c.name + ' 前爪扶着「' + fname + '」正在疯狂磨爪！长按拎起可打断，或在装修里摆个「📦 瓦楞猫抓板」吧～');
                }
              }
            }
          }
        }
      } else if (t.phase === 'jumping_to_bed' || t.phase === 'jumping_to_desk') {
        // 异步跳跃衔接保护：若跳跃已中断/丢失或超过 4.5s 未落地，立刻清理回退到 idle 防永久 pending
        t.timer = (t.timer || 0) + dt;
        if ((!activeJumps.has(c) && t.timer >= 0.35) || t.timer >= 4.5) {
          clearCatTask(c);
          scheduleNextAutoIdle(c);
          c.setMode('idle');
        }
      } else if (t.phase === 'play_reposition') {
        t.timer += dt;
        const p = Math.min(1, t.timer / (t.repDur || 0.5));
        const ease = p * (2 - p);
        const a = t.repA0 + t.repDA * ease;
        const r = t.repR0 + (t.repR1 - t.repR0) * ease;
        const nx = t.propX + Math.sin(a) * r;
        const nz = t.propZ + Math.cos(a) * r;
        const mdx = nx - c.root.position.x, mdz = nz - c.root.position.z;
        if (Math.hypot(mdx, mdz) > 1e-4) {
          const yawM = Math.atan2(mdx, mdz);
          c.root.rotation.y = yawM; if (c.state) c.state.facingYaw = yawM;
        }
        c.root.position.x = nx;
        c.root.position.z = nz;
        if (p >= 1 || t.timer >= (t.repDur || 0.5) + 1.5) {
          c.root.position.x = t.playSpotX;
          c.root.position.z = t.playSpotZ;
          beginToyPlay(c, t);
        }
      } else if (t.phase === 'enter_facility') {
        t.timer += dt;
        const p = Math.min(1, t.timer / (t.enterDur || 0.48));
        const ease = p * (2 - p);
        c.root.position.x = t.enterStartX + (t.ix - t.enterStartX) * ease;
        c.root.position.z = t.enterStartZ + (t.iz - t.enterStartZ) * ease;
        if (Math.hypot(t.ix - t.enterStartX, t.iz - t.enterStartZ) > 0.04) {
          c.root.rotation.y = t.enterYaw;
          if (c.state) c.state.facingYaw = t.enterYaw;
        }
        if (p >= 1 || t.timer >= (t.enterDur || 0.48) + 1.5) {
          c.root.position.x = t.ix;
          c.root.position.z = t.iz;
          if (c.state) c.state.externalWalk = false;
          t.timer = 0;
          if (t.kind === 'litter') {
            t.phase = 'squat';
            c.setMode('sleep');
            setStatus('🚽 ' + c.name + ' 走进猫砂盆里认真蹲姿拉臭臭...');
          } else {
            const isCoco = (c.state && c.state.catKey === 'coco') || c.name === 'coco';
            const doCozyLoaf = t.forceSleep ? false : (isCoco ? (Math.random() < 0.62) : (Math.random() < 0.18));
            const doCozyGroom = t.forceSleep ? false : (!doCozyLoaf && isCoco && Math.random() < 0.68);
            t.cozyLoaf = doCozyLoaf;
            t.cozyGroom = doCozyGroom;
            t.duration = (doCozyLoaf ? (22 + Math.random() * 16) : (10 + Math.random() * 20)) * (isCoco ? 1.2 : 1.0);
            const cozyMode = doCozyLoaf ? 'loaf' : (doCozyGroom ? 'groom' : 'sleep');
            t.phase = 'sleeping';
            c.setMode(cozyMode, { duration: t.duration });
            showCatBubble(c, doCozyGroom ? 'happy' : 'sleepy', 3.2);
            setStatus((doCozyGroom ? '✨ ' : '😴 ') + c.name + ' 钻进奶油软猫窝，' + (doCozyGroom ? '乖乖窝在里面安静舔毛～' : '蜷成一团香香睡着啦～'));
          }
        }
      } else if (t.phase === 'eating') {
        t.timer += dt;
        if (c.state) {
          c.state.mood = Math.min(100, c.state.mood + dt * 4.5);
          c.state.craving = Math.max(0, (c.state.craving || 0) - dt * 14.0);
        }
        if (t.timer >= (t.duration || 4.6) || (c.state && c.state.craving <= 1.0 && t.timer >= 2.2)) {
          const ctrl = t.item.foodCtrl;
          const left = ctrl ? ctrl.consume(0.32) : 0;
          if (c.state) { c.state.craving = Math.max(0, (c.state.craving || 0) - 25); c.state.toilet = Math.min(100, (c.state.toilet || 0) + 26); c.state.sleepy = Math.min(100, (c.state.sleepy || 0) + 10); }
          clearCatTask(c);
          scheduleNextAutoIdle(c);
          // v10.5: 吃完饭可爱小抖一下打饱嗝，冒出圆润可爱「嗝」气泡！
          c.setMode('burp', { duration: 1.0 });
          showCatBubble(c, 'burp', 2.5);
          foodServeTimer = Math.min(foodServeTimer, 0.9);
          if (left <= 0.05) {
            foodWaveActive = false;
            setStatus('💨 ' + c.name + ' 舔干猫粮盆打了个小饱嗝「嗝～」！快点「🥣 倒猫粮」续粮吧～');
          } else {
            setStatus('💨 ' + c.name + ' 吃饱喝足小抖一下打了个饱嗝「嗝～」（猫粮剩余约 ' + Math.round(left * 100) + '%）');
          }
        }
      } else if (t.phase === 'sleeping') {
        t.timer += dt;
        if (c.state) {
          c.state.mood = Math.min(100, c.state.mood + dt * 2.2);
          c.state.sleepy = Math.max(0, (c.state.sleepy || 0) - dt * 5.2);
        }
        if (t.timer >= (t.duration || 16.0)) {
          if (c.state) c.state.sleepy = Math.max(0, (c.state.sleepy || 0) - 15);
          const wasBuiltIn = t.item && t.item.isBuiltInBed;
          clearCatTask(c);
          scheduleNextAutoIdle(c);
          if (wasBuiltIn) {
            const land = findJumpDownLanding(c.root.position.x, c.root.position.z);
            if (land) startCatJump(c, land.x, hpa.sampleHeight(land.x, land.z), land.z, 'down');
            else c.setMode('idle');
          } else {
            c.setMode('idle');
          }
        }
      } else if (t.phase === 'playing') {
        t.timer += dt;
        if (t.item && t.item.toyCtrl && Math.random() < dt * 4.5) t.item.toyCtrl.spin(9.5);
        if (c.state) {
          c.state.mood = Math.min(100, c.state.mood + dt * 2.6);
          c.state.play = Math.max(0, (c.state.play || 0) - dt * 5.8);
          c.state.sleepy = Math.min(100, (c.state.sleepy || 0) + dt * 1.1);
        }
        if (t.timer >= (t.duration || 18.0)) {
          if (c.state) c.state.play = Math.max(0, (c.state.play || 0) - 15);
          const tName = (t.item && t.item.meta) ? t.item.meta.name : '猫玩具';
          clearCatTask(c);
          scheduleNextAutoIdle(c);
          c.setMode('idle');
          setStatus('✨ ' + c.name + ' 玩够「' + tName + '」啦，翘着开心问号尾歇会儿～');
        }
      } else if (t.phase === 'scratching_furniture') {
        t.timer += dt;
        if (c.state) c.state.mood = Math.min(100, c.state.mood + dt * 1.8);
        if (t.timer >= (t.duration || 14.0)) {
          const fname = (t.item && t.item.name) ? t.item.name : '家具';
          const wasOnDesk = !!t.onDeskSurface;
          clearCatTask(c);
          scheduleNextAutoIdle(c);
          if (wasOnDesk) {
            perchedCats.delete(c);
            const land = findJumpDownLanding(c.root.position.x, c.root.position.z);
            if (land) startCatJump(c, land.x, hpa.sampleHeight(land.x, land.z), land.z, 'down');
            else c.setMode('idle');
          } else {
            c.setMode('idle');
          }
          setStatus('😏 ' + c.name + ' 抓完「' + fname + '」心满意足地跳下来啦～');
        }
      } else if (t.phase === 'squat') {
        t.timer += dt;
        const ctrl = t.item.litterCtrl;
        if (ctrl && t.timer > 1.2 && !t.clumpSpawned) {
          t.clumpSpawned = true;
          ctrl.state = 'pooped';
          // v10.6: 一次上厕所只产生 1 坨猫砂坨坨！
          t.clumpIdx = ctrl.activateOneClump ? ctrl.activateOneClump(false) : -1;
        }
        if (t.timer >= 2.2) {
          t.phase = 'bury'; t.timer = 0;
          const aimX = t.ix + Math.sin(c.root.rotation.y || 0) * 0.22;
          const aimZ = t.iz + Math.cos(c.root.rotation.y || 0) * 0.22;
          c.setMode('scratch_flat', { externalPropPos: new THREE.Vector3(aimX, 0.08, aimZ), duration: 2.3 });
          setStatus('🐾 ' + c.name + ' 拉完 1 坨啦！正在用前爪认真刨猫砂埋起来～');
        }
      } else if (t.phase === 'bury') {
        t.timer += dt;
        const ctrl = t.item.litterCtrl;
        if (ctrl) {
          if (Math.random() < dt * 7.5) ctrl.emitSandBurst();
          if (t.timer > 1.0 && !t.clumpBuried) {
            t.clumpBuried = true;
            ctrl.state = 'buried';
            if (ctrl.buryClump && typeof t.clumpIdx === 'number' && t.clumpIdx >= 0) {
              ctrl.buryClump(t.clumpIdx);
            }
          }
        }
        if (t.timer >= 2.3) {
          if (ctrl) {
            ctrl.state = 'buried';
            if (!t.clumpBuried && ctrl.buryClump && typeof t.clumpIdx === 'number' && t.clumpIdx >= 0) {
              t.clumpBuried = true;
              ctrl.buryClump(t.clumpIdx);
            }
            ctrl.dirtyBadge.visible = ctrl.getRemainingCount() > 0;
          }
          if (c.state) {
            c.state.toilet = Math.max(0, (c.state.toilet || 0) - 85);
          }
          const totalClumps = ctrl ? ctrl.getRemainingCount() : 1;
          setStatus('💩 ' + c.name + ' 上完厕所埋好 1 坨猫砂啦（盆内现有 ' + totalClumps + '/3 坨），可随时点「🧹 铲屎」清理～');
          const near = hpa.findNearestWalkable(t.ix, t.iz, 6);
          t.exitX = near ? near.x : t.ix - 0.8;
          t.exitZ = near ? near.z : t.iz + 0.8;
          t.phase = 'exit'; t.timer = 0;
          c.setMode('walk', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
          if (c.state) c.state.externalWalk = true;
        }
      } else if (t.phase === 'exit') {
        t.timer += dt;
        const dx = t.exitX - c.root.position.x, dz = t.exitZ - c.root.position.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.15) {
          const step = Math.min(d, 0.85 * liveRatio * dt);
          c.root.position.x += (dx / d) * step;
          c.root.position.z += (dz / d) * step;
          c.root.rotation.y = Math.atan2(dx, dz);
          if (c.state) c.state.facingYaw = c.root.rotation.y;
        }
        if (d <= 0.18 || t.timer >= 1.5) {
          clearCatTask(c);
          scheduleNextAutoIdle(c);
          c.setMode('idle');
          setStatus('💩 ' + c.name + ' 上完厕所埋好砂啦！点「🧹 铲屎」后点击砂块手动铲走吧～');
        }
      }
    });
  }

  // 自由散步也走 HPA* 寻路，绕开所有家具且不穿模
  function updateHPAWander(dt) {
    for (let i = 0; i < cats.length; i++) {
      const c = cats[i];
      if (catTasks.has(c) || (holdState.lifted && holdState.cat === c)) continue;
      if (window.__BALL_BUSY_CATS && window.__BALL_BUSY_CATS.has(c)) continue;
      if (c._walkCooldown > 0) {
        if (c.state && c.state.mode === 'walk') {
          c.state.externalWalk = false;
          c.setMode('idle');
        }
        wanderPaths.delete(c);
        continue;
      }
      if (!c.state || c.state.mode !== 'walk') {
        if (c.state) c.state.externalWalk = false;
        wanderPaths.delete(c);
        continue;
      }
      let wp = wanderPaths.get(c);
      if (!wp) {
        const dst = hpa.getRandomWalkablePoint(c.root.position.x, c.root.position.z, 1.5);
        if (dst) {
          const path = hpa.findPath(c.root.position.x, c.root.position.z, dst.x, dst.z, { goalSnapRings: 1 });
          if (path && path.length) {
            wp = { path, wpIdx: 0, stallTimer: 0, lx: c.root.position.x, lz: c.root.position.z };
            wanderPaths.set(c, wp);
            c.state.externalWalk = true;
          }
        }
      }
      if (wp) {
        const liveRatio = Math.max(0.8, (c.root.scale.x || 1.25) / 1.25);
        const res = stepAlongPath(c, wp.path, wp.wpIdx, 0.56 * liveRatio * (wp.speedBoost || 1.0), dt);
        wp.stallTimer += dt;
        if (wp.stallTimer >= 0.8) {
          if (Math.hypot(c.root.position.x - wp.lx, c.root.position.z - wp.lz) < 0.06) {
            if (!wp.holdAtGoal) {
              const wpCur = wp.path && wp.path[wp.wpIdx] ? wp.path[wp.wpIdx] : null;
              logHpaDiag('wander_stall', c, {
                pos: [+c.root.position.x.toFixed(2), +c.root.position.z.toFixed(2)],
                wp: wpCur ? [+wpCur.x.toFixed(2), +wpCur.z.toFixed(2)] : null
              });
            }
            wanderPaths.delete(c);
            continue;
          }
          wp.stallTimer = 0; wp.lx = c.root.position.x; wp.lz = c.root.position.z;
        }
        if (res.reachedWp) {
          wp.wpIdx++;
          if (wp.wpIdx >= wp.path.length) {
            if (wp.holdAtGoal) {
              wp.done = true;
              c.setMode('idle');
            }
            wanderPaths.delete(c);
          }
        }
      }
    }
  }

  // v10.4: 性格驱动自主生活 AI + 馋度/时间驱动自动干饭引擎
  const catAutoState = new Map(); // cat -> { cooldown, activeKind, activeTimer, activeDur }
  const wantEatAfterJump = new Set();
  const wantToiletAfterJump = new Set();
  let moodBubbleTimer = 7.5;
  let foodWaveActive = false;
  let foodServeTimer = 2.5;
  let hungerInterruptCheckTimer = 0.8;

  function rand10to30() {
    return 10 + Math.random() * 20;
  }

  function randIdleForCat(c) {
    const prof = getCatProf(c);
    const scale = (prof && typeof prof.idleScale === 'number') ? prof.idleScale : 1.0;
    return rand10to30() * scale; // 麻薯 idleScale=0.5 => 静止不动少一半 (5~15s)
  }

  function scheduleNextAutoIdle(c) {
    catAutoState.set(c, {
      cooldown: randIdleForCat(c),
      activeKind: 'idle',
      activeTimer: 0,
      activeDur: 0
    });
  }

  function findScratchableFurnitureTargets() {
    const out = [];
    const statics = (room && room.staticObstacles) || [];
    for (let i = 0; i < statics.length; i++) {
      const o = statics[i];
      const nm = (o && (o.name || o.id)) ? String(o.name || o.id) : '';
      if (/床|沙发|书桌|电脑桌|工作台|小窝|猫窝|软垫|脚凳|懒人/.test(nm)) {
        const isSofa = /沙发/.test(nm);
        const isDesk = /书桌|电脑桌|工作台/.test(nm) && !/柜/.test(nm);
        const label = isDesk ? (nm + '键盘') : nm;
        const cx = (typeof o.x === 'number') ? o.x : ((o.minX + o.maxX) * 0.5);
        const cz = (typeof o.z === 'number') ? o.z : ((o.minZ + o.maxZ) * 0.5);
        const hx = (typeof o.minX === 'number' && typeof o.maxX === 'number') ? (o.maxX - o.minX) * 0.5 : (o.r || 0.9);
        const hz = (typeof o.minZ === 'number' && typeof o.maxZ === 'number') ? (o.maxZ - o.minZ) * 0.5 : (o.r || 0.9);
        const surfaceY = (typeof o.maxY === 'number' && o.maxY > 0.2) ? o.maxY : ((typeof o.topY === 'number' && o.topY > 0.2) ? o.topY : (isDesk ? 1.85 : 0.95));
        if (Array.isArray(o.scratchSpots) && o.scratchSpots.length) {
          for (let si = 0; si < o.scratchSpots.length; si++) {
            const sp = o.scratchSpots[si];
            out.push({
              name: sp.name || label,
              cx: sp.x, cz: sp.z, hx: 0.45, hz: 0.45,
              surfaceY: (typeof sp.y === 'number') ? sp.y : surfaceY,
              exactSpot: true,
              isDeskSpot: true,
              scratchStyle: 'flat',
              isFurnitureTarget: true
            });
          }
        } else {
          const sx = (typeof o.scratchX === 'number') ? o.scratchX : cx;
          const sz = (typeof o.scratchZ === 'number') ? o.scratchZ : cz;
          const sy = (typeof o.scratchY === 'number') ? o.scratchY : surfaceY;
          const isLowFlat = isDesk || sy < 0.25;
          out.push({
            name: label,
            cx: sx, cz: sz, hx, hz, surfaceY: sy,
            exactSpot: (typeof o.scratchX === 'number'),
            isDeskSpot: isDesk,
            scratchStyle: isLowFlat ? 'flat' : 'post',
            isFurnitureTarget: true
          });
        }
      }
    }
    if (decor && decor.items) {
      for (let i = 0; i < decor.items.length; i++) {
        const it = decor.items[i];
        if (!it || !it.meta) continue;
        const dName = it.meta.name || '';
        if (it.type === 'sofa_walnut' || it.type === 'pastel_desk' || it.type === 'armchair' || /床|沙发|书桌|电脑桌|工作台|小窝|懒人/.test(dName)) {
          const isDesk = it.type === 'pastel_desk' || /书桌|电脑桌|工作台/.test(dName);
          out.push({
            name: isDesk ? (dName.includes('键盘') ? dName : dName + '键盘') : dName,
            cx: it.group.position.x,
            cz: it.group.position.z,
            hx: (it.meta.hx || it.meta.r || 0.6) * 1.2,
            hz: (it.meta.hz || it.meta.r || 0.6) * 1.2,
            scratchStyle: isDesk ? 'flat' : 'post',
            isFurnitureTarget: true
          });
        }
      }
    }
    return out;
  }

  function assignFurnitureScratchTask(c, forcedTarget) {
    const targets = findScratchableFurnitureTargets();
    if (c && c._walkCooldown > 0) return false;
    if (!targets.length) return false;
    const furn = forcedTarget || targets[Math.floor(Math.random() * targets.length)];
    const sr = Math.max(0.9, (c.root.scale.x || 1.25) / 1.25);
    const pad = 0.28 * sr;
    const candidates = [
      { x: furn.cx, z: furn.cz + furn.hz + pad },
      { x: furn.cx, z: furn.cz - furn.hz - pad },
      { x: furn.cx + furn.hx + pad, z: furn.cz },
      { x: furn.cx - furn.hx - pad, z: furn.cz }
    ];
    let bestPt = null, bestPath = null;
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      const walkPt = hpa.findNearestWalkable(cand.x, cand.z, 3);
      if (!walkPt) continue;
      const path = hpa.findPath(c.root.position.x, c.root.position.z, walkPt.x, walkPt.z, { goalSnapRings: 1 });
      if (path && path.length) {
        bestPt = walkPt;
        bestPath = path;
        break;
      }
    }
    if (!bestPt || !bestPath) return false;
    clearCatTask(c);
    wanderPaths.delete(c);
    c.setMode('walk', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
    if (c.state) c.state.externalWalk = true;
    catTasks.set(c, {
      kind: 'scratch_furniture',
      item: furn,
      slotIdx: -1,
      phase: 'approach',
      timer: 0,
      stallTimer: 0,
      lastCheckX: c.root.position.x,
      lastCheckZ: c.root.position.z,
      path: bestPath,
      wpIdx: 0,
      tx: bestPt.x,
      tz: bestPt.z,
      ix: furn.cx,
      iz: furn.cz
    });
    return true;
  }

  function tryAutonomousJump(c) {
    const targets = findScratchableFurnitureTargets();
    if (!targets.length || !hpa || !hpa.samplePerchAt) return false;
    const prof = getCatProf(c);
    const maxDist = (prof && prof.key === 'mashu') ? 6.2 : 4.4;
    const t = targets[Math.floor(Math.random() * targets.length)];
    if (!isPointInRoomBounds(t.cx, t.cz, 0.35)) return false;
    const perch = hpa.samplePerchAt(t.cx, t.cz);
    if (!perch || typeof perch.y !== 'number') return false;
    const d = Math.hypot(t.cx - c.root.position.x, t.cz - c.root.position.z);
    if (d > maxDist) return false;
    const ok = startCatJump(c, t.cx, perch.y, t.cz, 'up');
    if (ok && prof && prof.key === 'mashu') {
      // 麻薯在高台停留时间也减半，更爱跳上跳下
      const pInfo = perchedCats.get(c);
      if (pInfo) pInfo.timer *= 0.5;
    }
    return ok;
  }

  function hasFreeFullFoodBowl() {
    const bowls = findCandidateItems(['food_bowl'], (b) => b.foodCtrl && b.foodCtrl.foodLevel > 0.05);
    for (let i = 0; i < bowls.length; i++) {
      if (getUsedSlotsForItem(bowls[i], null).size < getSlotCapacity('eat')) return true;
    }
    return false;
  }

  function hasFreeLitterBox() {
    const boxes = findCandidateItems(['litter_box'], (b) => b.litterCtrl && b.litterCtrl.getRemainingCount() < 3);
    for (let i = 0; i < boxes.length; i++) {
      if (getUsedSlotsForItem(boxes[i], null).size < getSlotCapacity('litter')) return true;
    }
    return false;
  }

  // v11.7：吃完饭 / 拉完屎 / 睡醒 / 起身去玩 各喵一声（非队列事件，叫的时候新请求丢弃）
  const meowWatch = new Map();
  function meowFor(c) {
    if (!c || !window.CatAudio || typeof window.CatAudio.playMeow !== 'function') return;
    window.CatAudio.playMeow(c.key);
  }
  function updateMeowTriggers() {
    for (let i = 0; i < cats.length; i++) {
      const c = cats[i];
      const t = catTasks.get(c);
      const kind = t ? t.kind : '';
      const mode = (c.state && c.state.mode) ? c.state.mode : '';
      const prev = meowWatch.get(c);
      if (!prev) { meowWatch.set(c, { kind: kind, mode: mode }); continue; }
      if (prev.kind === 'eat' && kind !== 'eat') meowFor(c);
      if (prev.kind === 'litter' && kind !== 'litter') meowFor(c);
      if (prev.kind !== 'play' && kind === 'play') meowFor(c);
      if (prev.mode === 'sleep' && mode !== 'sleep') meowFor(c);
      prev.kind = kind;
      prev.mode = mode;
    }
  }

  function isCatRoaming(c) {
    if (window.__BALL_BUSY_CATS && window.__BALL_BUSY_CATS.has(c)) return false;
    if (catTasks.has(c) || (holdState.lifted && holdState.cat === c) || perchedCats.has(c) || activeJumps.has(c)) return false;
    const m = c.state ? c.state.mode : 'idle';
    return m === 'idle' || m === 'walk';
  }

  // v10.4: 馋度/如厕统一优先级仲裁调度器（先校验可用设施与槽位，再原子切换任务，杜绝抢占空转与群众上访）
  function updateCravingAndAutoEat(dt) {
    if (isDecorMode || isScoopMode || window._qaPauseAutoLife) return;

    // 1) 刚从高台跳下且准备如厕/干饭的猫立刻衔接目标
    if (wantToiletAfterJump.size) {
      wantToiletAfterJump.forEach((c) => {
        if (!activeJumps.has(c) && !perchedCats.has(c) && !(holdState.lifted && holdState.cat === c)) {
          wantToiletAfterJump.delete(c);
          if (hasFreeLitterBox()) {
            if (window.ToyBallSystem && window.ToyBallSystem.releaseCat) window.ToyBallSystem.releaseCat(c, 5);
            const res = assignBestFacilityTask(c, 'litter', ['litter_box'], (b) => b.litterCtrl && b.litterCtrl.getRemainingCount() < 3, false);
            if (res.ok) showCatBubble(c, 'toilet', 2.4);
          }
        }
      });
    }
    if (wantEatAfterJump.size) {
      wantEatAfterJump.forEach((c) => {
        if (!activeJumps.has(c) && !perchedCats.has(c) && !(holdState.lifted && holdState.cat === c)) {
          wantEatAfterJump.delete(c);
          if (hasFreeFullFoodBowl()) {
            if (window.ToyBallSystem && window.ToyBallSystem.releaseCat) window.ToyBallSystem.releaseCat(c, 5);
            const res = assignBestFacilityTask(c, 'eat', ['food_bowl'], (b) => b.foodCtrl && b.foodCtrl.foodLevel > 0.05, false);
            if (res.ok) showCatBubble(c, 'hungry', 2.4);
          }
        }
      });
    }

    // 2) 最高生理优先级：想上厕所度驱动（65~81 仅游离猫，>= 82 憋不住可打断低优先级/高台跳下）
    if (hasFreeLitterBox()) {
      const needToiletCats = cats
        .filter((c) => {
          if (!c.state) return false;
          const tv = c.state.toilet || 0;
          if (tv < 65) return false;
          if (c._facilityBackoff > 0) return false;
          if (holdState.lifted && holdState.cat === c) return false;
          if (activePetHand && activePetHand.cat === c) return false;
          if (activeJumps.has(c)) return false;
          const t = catTasks.get(c);
          if (t && (t.kind === 'litter' || t.kind === 'eat' || t.playerDirected)) return false;
          if (tv < 82 && !isCatRoaming(c)) return false;
          return true;
        })
        .sort((a, b) => (b.state.toilet || 0) - (a.state.toilet || 0));

      for (let ti = 0; ti < needToiletCats.length; ti++) {
        if (!hasFreeLitterBox()) break;
        const tc = needToiletCats[ti];
        if (perchedCats.has(tc)) {
          const land = findJumpDownLanding(tc.root.position.x, tc.root.position.z);
          if (land && startCatJump(tc, land.x, hpa.sampleHeight(land.x, land.z), land.z, 'down')) {
            wantToiletAfterJump.add(tc);
            showCatBubble(tc, 'toilet', 2.6);
            setStatus('🚽 ' + tc.name + ' 憋不住啦，从高处跳下来直奔猫砂盆～');
            break;
          }
          continue;
        }
        const prevTask = catTasks.get(tc);
        const resT = assignBestFacilityTask(tc, 'litter', ['litter_box'], (b) => b.litterCtrl && b.litterCtrl.getRemainingCount() < 3, false);
        if (resT.ok) {
          if (window.ToyBallSystem && window.ToyBallSystem.releaseCat) window.ToyBallSystem.releaseCat(tc, 6);
          wanderPaths.delete(tc);
          const st = catAutoState.get(tc);
          if (st) { st.activeKind = 'idle'; st.activeTimer = 0; }
          showCatBubble(tc, 'curious', 2.4);
          setStatus('🚽 ' + tc.name + ' 想上厕所度达到 ' + Math.round(tc.state.toilet) + '%，小跑去猫砂盆解决一下～');
          break;
        } else {
          // 分配失败时绝不破坏原任务，并设置退避计时防高频空转
          if (prevTask && !catTasks.has(tc)) catTasks.set(tc, prevTask);
          tc._facilityBackoff = 2.5;
        }
      }
    }

    // 3) 很饿（馋度 >= 50）时，在有空闲满粮碗前提下主动打断低优先级行为去干饭
    hungerInterruptCheckTimer -= dt;
    if (hungerInterruptCheckTimer <= 0) {
      hungerInterruptCheckTimer = 1.0;
      if (hasFreeFullFoodBowl()) {
        const hungryCats = cats
          .filter((c) => {
            if (!c.state || (c.state.craving || 0) < 50) return false;
            if (c._facilityBackoff > 0) return false;
            if (holdState.lifted && holdState.cat === c) return false;
            if (activePetHand && activePetHand.cat === c) return false;
            if (activeJumps.has(c)) return false;
            const t = catTasks.get(c);
            if (t && (t.kind === 'eat' || t.kind === 'litter' || t.playerDirected)) return false;
            return true;
          })
          .sort((a, b) => (b.state.craving || 0) - (a.state.craving || 0));

        for (let i = 0; i < hungryCats.length; i++) {
          if (!hasFreeFullFoodBowl()) break;
          const c = hungryCats[i];
          const wasBusy = catTasks.has(c) || perchedCats.has(c) || (c.state && c.state.mode !== 'idle' && c.state.mode !== 'walk');
          if (perchedCats.has(c)) {
            const land = findJumpDownLanding(c.root.position.x, c.root.position.z);
            if (land && startCatJump(c, land.x, hpa.sampleHeight(land.x, land.z), land.z, 'down')) {
              wantEatAfterJump.add(c);
              showCatBubble(c, 'hungry', 2.6);
              setStatus('🐟 ' + c.name + ' 馋度达到 ' + Math.round(c.state.craving) + '%，从高处跳下来奔向猫粮盆啦～');
              break;
            }
            continue;
          }
          const prevTask = catTasks.get(c);
          const res = assignBestFacilityTask(c, 'eat', ['food_bowl'], (b) => b.foodCtrl && b.foodCtrl.foodLevel > 0.05, false);
          if (res.ok) {
            if (window.ToyBallSystem && window.ToyBallSystem.releaseCat) window.ToyBallSystem.releaseCat(c, 6);
            wanderPaths.delete(c);
            const st = catAutoState.get(c);
            if (st) { st.activeKind = 'idle'; st.activeTimer = 0; }
            showCatBubble(c, 'hungry', 2.6);
            if (wasBusy) {
              setStatus('🐟 ' + c.name + ' 太饿啦（馋度 ' + Math.round(c.state.craving) + '%），停下手头的事跑去干饭！');
            }
            break;
          } else {
            if (prevTask && !catTasks.has(c)) catTasks.set(c, prevTask);
            c._facilityBackoff = 2.5;
          }
        }
      }
    }

    // 4) 时间驱动：只要盆里有粮有空位，且四只猫不是都饱着，就抽取最饿的游离猫猫（发呆/散步）过来吃！
    foodServeTimer -= dt;
    if (foodServeTimer <= 0) {
      foodServeTimer = foodWaveActive ? 2.6 : 4.2;
      if (!hasFreeFullFoodBowl()) {
        const anyFullBowl = findCandidateItems(['food_bowl'], (b) => b.foodCtrl && b.foodCtrl.foodLevel > 0.05);
        if (!anyFullBowl.length) foodWaveActive = false;
        return;
      }
      const anyNotFull = cats.some((c) => c.state && (c.state.craving || 0) >= 12);
      if (!anyNotFull) {
        foodWaveActive = false;
        return;
      }
      const roamers = cats
        .filter((c) => isCatRoaming(c) && !(c._facilityBackoff > 0) && c.state && (c.state.craving || 0) >= (foodWaveActive ? 12 : 40))
        .sort((a, b) => (b.state.craving || 0) - (a.state.craving || 0));

      if (roamers.length > 0) {
        const pick = roamers[0];
        const res = assignBestFacilityTask(pick, 'eat', ['food_bowl'], (b) => b.foodCtrl && b.foodCtrl.foodLevel > 0.05, false);
        if (res.ok) {
          wanderPaths.delete(pick);
          const st = catAutoState.get(pick);
          if (st) { st.activeKind = 'idle'; st.activeTimer = 0; }
          showCatBubble(pick, 'yummy', 2.4);
          setStatus('🍚 闻到粮香啦！最馋的游离小猫「' + pick.name + '」（馋度 ' + Math.round(pick.state.craving) + '%）主动走去干饭～');
        } else {
          pick._facilityBackoff = 2.5;
        }
      }
    }
  }

  function updateAutoCatLife(dt) {
    if (isDecorMode || isScoopMode || window._qaPauseAutoLife) return;

    moodBubbleTimer -= dt;
    if (moodBubbleTimer <= 0) {
      moodBubbleTimer = 6.5 + Math.random() * 5.0;
      const idlePick = cats[Math.floor(Math.random() * cats.length)];
      if (idlePick && !catBubbles.has(idlePick) && !(holdState.lifted && holdState.cat === idlePick)) {
        const m = idlePick.state ? idlePick.state.mood : 65;
        const cr = idlePick.state ? (idlePick.state.craving || 0) : 30;
        const tl = idlePick.state ? (idlePick.state.toilet || 0) : 25;
        const sl = idlePick.state ? (idlePick.state.sleepy || 0) : 35;
        const pl = idlePick.state ? (idlePick.state.play || 0) : 40;
        const fullBowl = decor.findFoodBowl(true);
        const bowlEmpty = !fullBowl || !fullBowl.foodCtrl || fullBowl.foodCtrl.foodLevel <= 0.05;
        // v10.8: 修复满心情猫猫因砂盆有1坨屎就流泪(🥺)的 Bug —— 🥺 仅在真实低心情(m < 40)时出现！
        if (m < 40) {
          showCatBubble(idlePick, 'sad', 2.8);
        } else if (cr >= 50 || (bowlEmpty && cr >= 38)) {
          showCatBubble(idlePick, 'hungry', 2.8);
        } else if (tl >= 68) {
          showCatBubble(idlePick, 'toilet', 2.8);
        } else if (sl >= 74) {
          showCatBubble(idlePick, 'sleepy', 2.8);
        } else if (pl >= 76) {
          showCatBubble(idlePick, 'scratch', 2.6);
        } else if (m >= 80) {
          showCatBubble(idlePick, Math.random() < 0.45 ? 'melt' : 'happy', 2.5);
        } else {
          showCatBubble(idlePick, 'curious', 2.5);
        }
      }
    }

    const hasScratchBoard = !!(decor.findScratchBoard && decor.findScratchBoard());

    for (let i = 0; i < cats.length; i++) {
      const c = cats[i];
      if (catTasks.has(c) || (holdState.lifted && holdState.cat === c) || perchedCats.has(c) || activeJumps.has(c)) continue;
      if (activePetHand && activePetHand.cat === c) continue;
      if (window.__BALL_BUSY_CATS && window.__BALL_BUSY_CATS.has(c)) continue;
      if (c._walkCooldown > 0) continue;

      const prof = getCatProf(c);
      let st = catAutoState.get(c);
      if (!st) {
        st = { cooldown: (prof.key === 'mashu' ? (1.0 + Math.random() * 1.5) : (3.5 + i * 2.8 + Math.random() * 5.0) * (prof.idleScale || 1.0)), activeKind: 'idle', activeTimer: 0, activeDur: 0 };
        catAutoState.set(c, st);
      }

      // 正在执行原地定时自主行为（散步 / 舔毛 / 原地打盹）
      if (st.activeKind !== 'idle') {
        st.activeTimer += dt;
        if (st.activeTimer >= st.activeDur) {
          st.activeKind = 'idle';
          st.activeTimer = 0;
          st.cooldown = randIdleForCat(c);
          wanderPaths.delete(c);
          if (c.state) c.state.externalWalk = false;
          c.setMode('idle');
        }
        continue;
      }

      // 发呆间隔（按性格缩放：麻薯减半为 5~15s）
      st.cooldown -= dt;
      if (st.cooldown > 0) continue;

      // v10.8: 高困困(>=75)主动找猫窝睡觉，高想玩(>=75)主动找玩具球/猫抓板玩耍
      if (c.state && (c.state.sleepy || 0) >= 75) {
        const resSl = assignBestFacilityTask(c, 'sleep', ['cat_bed', 'sofa_walnut', 'sofa_cream'], null, false);
        if (resSl && resSl.ok) {
          const tk = catTasks.get(c);
          if (tk) tk.forceSleep = true;
          showCatBubble(c, 'sleepy', 2.6);
          continue;
        }
      }
      if (c.state && (c.state.play || 0) >= 60) {
        // v12.1: 想玩较高(>=60)时，非 coco 猫咪随机二选一去玩滚动玩具球或去抓固定猫抓球/猫抓板
        const isCoco = prof.key === 'coco';
        const tryBallFirst = !isCoco && window.ToyBallSystem && window.ToyBallSystem.startPlaySession && Math.random() < 0.5;
        if (tryBallFirst) {
          const hits = 5 + (Math.random() < 0.5 ? 1 : 0);
          if (window.ToyBallSystem.startPlaySession(c, hits)) {
            continue;
          }
        }
        const toyTypesP = hasScratchBoard ? ['scratch_ball', 'scratch_board', 'cat_tree'] : ['scratch_ball', 'cat_tree'];
        const resPl = assignBestFacilityTask(c, 'play', toyTypesP, null, false);
        if (resPl && resPl.ok) {
          showCatBubble(c, 'scratch', 2.6);
          continue;
        }
        if (!isCoco && !tryBallFirst && window.ToyBallSystem && window.ToyBallSystem.startPlaySession) {
          const hits = 5 + (Math.random() < 0.5 ? 1 : 0);
          if (window.ToyBallSystem.startPlaySession(c, hits)) {
            continue;
          }
        }
      }

      // coco (ISFP · 乖乖安静)：一半时间都在沙发、床、猫窝或桌上乖乖揣手手！
      if (prof.key === 'coco' && Math.random() < 0.50) {
        let okLoaf = false;
        // 优先收集房间内所有沙发、床、书桌/茶几/桌面、猫窝
        const loafSpots = [];
        const statics = (room && room.staticObstacles) || [];
        for (let si = 0; si < statics.length; si++) {
          const o = statics[si];
          const nm = (o && (o.name || o.id)) ? String(o.name || o.id) : '';
          if (/床|沙发|书桌|电脑桌|工作台|茶几|小桌|餐桌|小窝|猫窝|软垫/.test(nm)) {
            const cx = (typeof o.x === 'number') ? o.x : ((o.minX + o.maxX) * 0.5);
            const cz = (typeof o.z === 'number') ? o.z : ((o.minZ + o.maxZ) * 0.5);
            const perch = (hpa && hpa.samplePerchAt) ? hpa.samplePerchAt(cx, cz) : null;
            if (perch && typeof perch.y === 'number') {
              loafSpots.push({ kind: 'perch', name: nm, x: cx, y: perch.y, z: cz });
            }
          }
        }
        // 其次也把装修摆放的猫窝、沙发、书桌加入候选
        if (decor && decor.items) {
          for (let di = 0; di < decor.items.length; di++) {
            const it = decor.items[di];
            if (!it || !it.meta) continue;
            if (it.type === 'cat_bed' || it.type === 'sofa_walnut' || it.type === 'sofa_cream' || it.type === 'pastel_desk') {
              loafSpots.push({ kind: 'decor', item: it, name: it.meta.name || '软窝' });
            }
          }
        }
        if (loafSpots.length) {
          const pick = loafSpots[Math.floor(Math.random() * loafSpots.length)];
          if (pick.kind === 'decor') {
            if (pick.item.type === 'pastel_desk') {
              const pDesk = (hpa && hpa.samplePerchAt) ? hpa.samplePerchAt(pick.item.group.position.x, pick.item.group.position.z) : null;
              const ty = (pDesk && typeof pDesk.y === 'number') ? pDesk.y : 0.76;
              okLoaf = startCatJump(c, pick.item.group.position.x, ty, pick.item.group.position.z, 'up', {
                bypassHeightCheck: true,
                onLand: () => {
                  c.setMode('loaf');
                  perchedCats.set(c, { x: pick.item.group.position.x, y: ty - 0.008, z: pick.item.group.position.z, timer: 22 + Math.random() * 18 });
                  setStatus('🍞 coco 跳上「' + pick.name + '」，乖乖揣手手打盹中～');
                }
              });
            } else {
              const res = assignBestFacilityTask(c, 'sleep', [pick.item.type], null, false);
              okLoaf = !!(res && res.ok);
            }
          } else {
            const dSpot = Math.hypot(pick.x - c.root.position.x, pick.z - c.root.position.z);
            if (dSpot <= 6.8) {
              okLoaf = startCatJump(c, pick.x, pick.y, pick.z, 'up', {
                bypassHeightCheck: true,
                onLand: () => {
                  c.setMode('loaf');
                  perchedCats.set(c, { x: pick.x, y: pick.y - 0.008, z: pick.z, timer: 22 + Math.random() * 18 });
                  setStatus('🍞 coco 跳上「' + pick.name + '」，乖乖揣手手发呆中～');
                }
              });
            }
          }
        }
        if (!okLoaf) {
          // 兜底：若目标过远或被占，直接尝试猫窝/沙发或原地乖乖揣手手
          const res = assignBestFacilityTask(c, 'sleep', ['cat_bed', 'sofa_walnut', 'sofa_cream'], null, false);
          if (!res || !res.ok) {
            st.activeKind = 'loaf';
            st.activeTimer = 0;
            st.activeDur = 20 + Math.random() * 16;
            c.setMode('loaf', { duration: st.activeDur });
          }
        }
        continue;
      }

      // 奶油 (ISTP · 到处抓抓)：保证 50% 的所有自主行为都是抓东西（优先抓沙发/床/键盘与抓板/猫爬架，互为兜底）
      if (prof.key === 'naiyou' && Math.random() < 0.50) {
        const toyTypes = hasScratchBoard ? ['scratch_board', 'cat_tree', 'scratch_ball'] : ['cat_tree', 'scratch_ball'];
        const pickFurnFirst = Math.random() < (hasScratchBoard ? 0.55 : 0.72);
        let ok = false;
        if (pickFurnFirst) {
          ok = assignFurnitureScratchTask(c);
          if (!ok) ok = assignBestFacilityTask(c, 'play', toyTypes, null, false).ok;
        } else {
          ok = assignBestFacilityTask(c, 'play', toyTypes, null, false).ok;
          if (!ok) ok = assignFurnitureScratchTask(c);
        }
        if (!ok) st.cooldown = randIdleForCat(c);
        continue;
      }

      // 按四只猫各自性格动态加权：
      // - 奶油 (ISTP): 上方已保底 50% 抓东西
      // - 麻薯 (ENTP): 跳上跳下概率翻倍 (jumpMult = 2.0)，发呆缩短至 0.25×
      // - coco (ISFP): 窝在猫窝/沙发/床上舔毛休息权重 2.35×
      // - 七七 (INFJ): 黏人主动跑向镜头蹭蹭权重 2.2×
      const wFurnScratch = (hasScratchBoard ? 0.04 : 0.24) * (prof.scratchMult || 1.0);
      const wPlayToy     = (hasScratchBoard ? 0.24 : 0.14) * (prof.scratchMult || 1.0);
      const wWalk        = 0.15 * (prof.key === 'mashu' ? 1.25 : 1.0);
      const wCozySpot    = 0.13 * (prof.cozyGroomMult || 1.0);
      const wGroom       = 0.11 * (prof.cozyGroomMult || 1.0);
      const wEat         = (c.state && (c.state.craving || 0) >= 35) ? 0.16 : 0.04;
      const wLitter      = 0.07;
      const wJump        = 0.11 * (prof.jumpMult || 1.0);
      const wLoaf        = 0.10; // 所有猫猫都有的普通揣手手事件（coco 上方另有 50% 专属高频优先）
      const wClingy      = (prof.key === 'qiqi') ? 0.14 : 0.02;

      const totalW = wFurnScratch + wPlayToy + wWalk + wCozySpot + wGroom + wLoaf + wEat + wLitter + wJump + wClingy;
      let r = Math.random() * totalW;

      if ((r -= wFurnScratch) < 0) {
        if (!assignFurnitureScratchTask(c)) st.cooldown = randIdleForCat(c);
      } else if ((r -= wPlayToy) < 0) {
        const toyTypes = hasScratchBoard ? ['scratch_board', 'cat_tree', 'scratch_ball'] : ['cat_tree', 'scratch_ball'];
        const res = assignBestFacilityTask(c, 'play', toyTypes, null, false);
        if (!res.ok) st.cooldown = randIdleForCat(c);
      } else if ((r -= wWalk) < 0) {
        st.activeKind = 'walk';
        st.activeTimer = 0;
        st.activeDur = 10 + Math.random() * 14;
        c.setMode('walk', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
      } else if ((r -= wCozySpot) < 0) {
        // coco 偏爱窝在猫窝、沙发或床上舔毛/打盹
        const cozyTypes = (prof.key === 'coco') ? ['cat_bed', 'sofa_walnut', 'sofa_cream'] : ['cat_bed'];
        const res = assignBestFacilityTask(c, 'sleep', cozyTypes, null, false);
        if (!res.ok) {
          st.activeKind = (prof.key === 'coco') ? 'groom' : 'sleep';
          st.activeTimer = 0;
          st.activeDur = rand10to30();
          c.setMode(st.activeKind, { duration: st.activeDur });
        }
      } else if ((r -= wGroom) < 0) {
        st.activeKind = 'groom';
        st.activeTimer = 0;
        st.activeDur = rand10to30();
        c.setMode('groom', { duration: st.activeDur });
      } else if ((r -= wLoaf) < 0) {
        // 普通揣手手事件：所有猫猫偶尔也会在原地或跳上软窝/沙发乖乖揣手手
        st.activeKind = 'loaf';
        st.activeTimer = 0;
        st.activeDur = 14 + Math.random() * 14;
        c.setMode('loaf', { duration: st.activeDur });
      } else if ((r -= wEat) < 0) {
        const res = assignBestFacilityTask(c, 'eat', ['food_bowl'], (b) => b.foodCtrl && b.foodCtrl.foodLevel > 0.05, false);
        if (!res.ok) st.cooldown = randIdleForCat(c);
      } else if ((r -= wLitter) < 0) {
        const res = assignBestFacilityTask(c, 'litter', ['litter_box'], (b) => b.litterCtrl && b.litterCtrl.getRemainingCount() < 3, false);
        if (!res.ok) st.cooldown = randIdleForCat(c);
      } else if ((r -= wClingy) < 0) {
        st.activeKind = 'walk';
        st.activeTimer = 0;
        st.activeDur = 8;
        c.setMode('call', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
        showCatBubble(c, 'happy', 2.4);
      } else {
        if (!tryAutonomousJump(c)) {
          st.activeKind = 'walk';
          st.activeTimer = 0;
          st.activeDur = 9 + Math.random() * 10;
          c.setMode('walk', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
        } else {
          st.cooldown = randIdleForCat(c);
        }
      }
    }
  }

  function setActiveBtn(action) {
    actionButtons.forEach((b) => b.classList.toggle('active', b.getAttribute('data-action') === action));
  }

  function triggerAction(action) {
    if (isDecorMode) setDecorMode(false);
    if (action !== 'scoop') exitScoopMode(false);
    if (action !== 'pet') exitPetMode(false);
    if (action !== 'pour_food') exitPourMode(false);

    if (action === 'pet') {
      if (isPetMode) {
        exitPetMode(true);
        setStatus('已退出抚摸模式');
      } else {
        enterPetMode();
      }
      return;
    }

    if (action === 'pour_food') {
      if (isPourMode) {
        exitPourMode(true);
        setActiveBtn('');
        setStatus('已退出倒猫粮模式');
      } else {
        enterPourMode();
      }
      return;
    }

    if (action === 'photo') {
      setActiveBtn('photo');
      takeSnapshotPhoto();
      return;
    }

    if (action === 'eat') {
      setActiveBtn('eat');
      const allBowls = findCandidateItems(['food_bowl']);
      if (!allBowls.length) { setStatus('🥣 房间里还没摆猫粮盆！点「🛋️ 装修 → 🐾 猫咪」摆一个吧～'); return; }
      const fullBowls = findCandidateItems(['food_bowl'], (b) => b.foodCtrl && b.foodCtrl.foodLevel > 0.05);
      const targets = getActiveCats();
      if (!fullBowls.length) {
        targets.forEach((c) => showCatBubble(c, 'hungry', 3.0));
        setStatus('🐟 猫粮盆空啦，小猫饿得直冒小鱼干气泡！快点「🥣 倒猫粮」吧～');
        return;
      }
      let assigned = 0;
      targets.forEach((c) => {
        const res = assignBestFacilityTask(c, 'eat', ['food_bowl'], (b) => b.foodCtrl && b.foodCtrl.foodLevel > 0.05, true);
        if (res.ok) assigned++;
      });
      setStatus(assigned > 0
        ? '🐟 ' + assigned + ' 只小猫正跑去独享猫粮盆干饭（1 盆同时仅限 1 猫）～'
        : '😵‍💫 所有猫粮盆都被占满或暂时过不去啦～');
      return;
    }

    if (action === 'sleep') {
      setActiveBtn('sleep');
      const beds = findCandidateItems(['cat_bed']);
      const targets = getActiveCats();
      if (beds.length) {
        let assigned = 0;
        targets.forEach((c) => {
          const res = assignBestFacilityTask(c, 'sleep', ['cat_bed'], null, true);
          if (res.ok) assigned++;
        });
        setStatus('😴 ' + assigned + ' 只小猫正走向猫窝（1 窝仅限 1 猫），没空位或走不到的冒出晕表情～');
      } else {
        targets.forEach((c) => { clearCatTask(c); c.setMode('sleep'); });
        setStatus('😴 ' + getTargetLabel() + ' 原地揣手手打盹中～');
      }
      return;
    }

    if (action === 'scratch') {
      setActiveBtn('scratch');
      const toys = findCandidateItems(['scratch_board', 'cat_tree', 'scratch_ball']);
      const targets = getActiveCats();
      if (toys.length) {
        let assigned = 0;
        targets.forEach((c) => {
          const res = assignBestFacilityTask(c, 'play', ['scratch_board', 'cat_tree', 'scratch_ball'], null, true);
          if (res.ok) assigned++;
        });
        setStatus(assigned > 0
          ? '🧶 ' + assigned + ' 只小猫正奔向空闲玩具（1 个玩具同时仅限 1 猫）～'
          : '😵‍💫 玩具全被占满或暂时过不去啦～');
      } else {
        targets.forEach((c) => { clearCatTask(c); c.setMode('scratch', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats }); });
        setStatus('🧶 ' + getTargetLabel() + ' 正在挠爪爪～');
      }
      return;
    }

    if (action === 'litter') { setActiveBtn('litter'); startLitterFlow(); return; }

    if (action === 'scoop') {
      const dirtyBox = decor.findDirtyLitterBox();
      if (!dirtyBox || !dirtyBox.litterCtrl || dirtyBox.litterCtrl.getRemainingCount() === 0) {
        setStatus('✨ 猫砂盆现在干干净净的，不需要铲屎哦～');
        return;
      }
      // v9.5: 进入手动铲屎模式，严禁一键清空！
      isScoopMode = true;
      scoopTargetBox = dirtyBox;
      dirtyBox.litterCtrl.setScoopHighlight(true);
      const rem = dirtyBox.litterCtrl.getRemainingCount();
      if (scoopText) scoopText.textContent = '🧹 手动铲屎模式：点击盆里的猫砂结块（剩余 ' + rem + '/3）';
      if (scoopBanner) scoopBanner.classList.remove('hidden');

      const bx = dirtyBox.group.position.x, bz = dirtyBox.group.position.z;
      const sr = Math.max(1.0, (qiqi.root.scale.x || 1.25) / 1.25);
      const vd = getOpenCornerDir(); glideCameraTo(clampCamPos(new THREE.Vector3(bx + vd.x * 2.2 * sr, 2.0 * sr, bz + vd.z * 2.2 * sr)), new THREE.Vector3(bx, 0.22, bz), 0.65);
      setStatus('🧹 已进入手动铲屎模式！请用手指依次点击盆里的 ' + rem + ' 块猫砂结块铲走～');
      return;
    }

    if (action === 'closeup') {
      isCloseup = !isCloseup;
      const btn = document.querySelector('[data-action="closeup"]');
      if (btn) btn.classList.toggle('active', isCloseup);
      if (isCloseup) {
        const c = catByKey[selectedTarget] || hudCat;
        const fp = c.getFocusPoint();
        const sr = Math.max(1.0, (c.root.scale.x || 1.25) / 1.25);
        const yaw = (c.root && typeof c.root.rotation.y === 'number') ? c.root.rotation.y : c.state.facingYaw;
        const dist = 1.05 * sr;
        glideCameraTo(clampCamPos(new THREE.Vector3(
          fp.x + Math.sin(yaw + 0.16) * dist,
          Math.max(0.45, fp.y + 0.12 * sr),
          fp.z + Math.cos(yaw + 0.16) * dist
        )), new THREE.Vector3(fp.x, fp.y + 0.04 * sr, fp.z), 0.58);
        setStatus('🔍 已拉近「' + c.name + '」正脸特写');
      } else {
        selectCatTarget(selectedTarget);
      }
      return;
    }

    const targets = getActiveCats();
    targets.forEach((c) => {
      clearCatTask(c);
      wanderPaths.delete(c);
      c.setMode(action, { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
    });
    setActiveBtn(action);
    const who = getTargetLabel();
    const map = {
      groom: '👅 ' + who + ' 正在认真舔爪洗脸',
      loaf: '🍞 ' + who + ' 把两只小前爪收进胸口，乖乖揣手手啦～',
      walk: '🐾 ' + who + ' 正在「' + (room.name || '小屋') + '」自由散步～'
    };
    if (map[action]) setStatus(map[action]);
  }

  actionButtons.forEach((btn) => {
    btn.addEventListener('click', function () {
      triggerAction(btn.getAttribute('data-action'));
    });
  });

  const moodAvatarEl    = document.getElementById('mood-avatar');
  const moodMbtiEl      = document.getElementById('mood-mbti');
  const moodTraitEl     = document.getElementById('mood-trait');
  const moodEmojiEl     = document.getElementById('mood-emoji');
  const moodLabelEl     = document.getElementById('mood-label');
  const moodValEl       = document.getElementById('mood-val');
  const moodFillEl      = document.getElementById('mood-fill');
  const cravingEmojiEl  = document.getElementById('craving-emoji');
  const cravingValEl    = document.getElementById('craving-val');
  const cravingFillEl   = document.getElementById('craving-fill');
  const toiletEmojiEl   = document.getElementById('toilet-emoji');
  const toiletValEl     = document.getElementById('toilet-val');
  const toiletFillEl    = document.getElementById('toilet-fill');
  const sleepyEmojiEl   = document.getElementById('sleepy-emoji');
  const sleepyValEl     = document.getElementById('sleepy-val');
  const sleepyFillEl    = document.getElementById('sleepy-fill');
  const playEmojiEl     = document.getElementById('play-emoji');
  const playValEl       = document.getElementById('play-val');
  const playFillEl      = document.getElementById('play-fill');
  const personalityPanel= document.getElementById('personality-panel');
  const personalityList = document.getElementById('personality-list');
  const ppTitleEl       = document.getElementById('pp-title');
  const btnPpClose      = document.getElementById('btn-pp-close');
  const btnPpExpandAll  = document.getElementById('btn-pp-expand-all');
  let isPersonalityOpen = false;
  let isPersonalityShowAll = false;
  let _lastHudKey = '';
  let _lastPanelKey = '';

  function setPersonalityPanelOpen(open, showAll) {
    isPersonalityOpen = !!open;
    if (isPersonalityOpen) {
      isPersonalityShowAll = (typeof showAll === 'boolean') ? showAll : false;
    }
    if (personalityPanel) personalityPanel.classList.toggle('hidden', !isPersonalityOpen);
    if (moodHudEl) moodHudEl.classList.toggle('expanded', isPersonalityOpen);
    if (isPersonalityOpen) { _lastPanelKey = ''; updatePersonalityPanel(); }
  }

  if (moodHudEl) {
    moodHudEl.addEventListener('click', function (e) {
      e.stopPropagation();
      setPersonalityPanelOpen(!isPersonalityOpen, false);
    });
  }
  if (btnPpClose) {
    btnPpClose.addEventListener('click', function (e) {
      e.stopPropagation();
      setPersonalityPanelOpen(false);
    });
  }
  if (btnPpExpandAll) {
    btnPpExpandAll.addEventListener('click', function (e) {
      e.stopPropagation();
      isPersonalityShowAll = !isPersonalityShowAll;
      _lastPanelKey = '';
      updatePersonalityPanel();
    });
  }

  function updatePersonalityPanel() {
    if (!isPersonalityOpen || !personalityList || !window.CatPersonality) return;
    const focusCat = hudCat || cats[0];
    const displayCats = isPersonalityShowAll ? cats : (focusCat ? [focusCat] : cats);
    if (ppTitleEl) {
      ppTitleEl.textContent = isPersonalityShowAll
        ? (mashu ? '🐾 四猫性格档案' : '🐾 三猫性格档案')
        : ('🐾 猫咪档案 · ' + (focusCat ? focusCat.name : ''));
    }
    if (btnPpExpandAll) {
      btnPpExpandAll.textContent = isPersonalityShowAll ? '收起只看当前 ▲' : (mashu ? '展开全部四猫 ▼' : '展开全部三猫 ▼');
    }
    const parts = [isPersonalityShowAll ? 'ALL' : 'ONE'];
    for (let i = 0; i < displayCats.length; i++) {
      const c = displayCats[i];
      const m = Math.round(c.state.mood);
      const cr = Math.round(c.state.craving || 0);
      const tl = Math.round(c.state.toilet || 0);
      const act = window.CatPersonality.getActivityLabel(c, catTasks.get(c), perchedCats.has(c), activeJumps.has(c), holdState.lifted && holdState.cat === c);
      parts.push(c.name + ':' + m + ':' + cr + ':' + tl + ':' + act + ':' + (hudCat === c ? 1 : 0));
    }
    const pKey = parts.join('|');
    if (pKey === _lastPanelKey) return;
    _lastPanelKey = pKey;

    personalityList.innerHTML = displayCats.map((c) => {
      const prof = window.CatPersonality.getProfile(c);
      const m = Math.round(c.state.mood);
      const crInfo = window.CatPersonality.getCravingInfo(c.state.craving);
      const tlInfo = window.CatPersonality.getToiletInfo ? window.CatPersonality.getToiletInfo(c.state.toilet) : { value: Math.round(c.state.toilet || 0), emoji: '🚽' };
      const slInfo = window.CatPersonality.getSleepyInfo ? window.CatPersonality.getSleepyInfo(c.state.sleepy) : { value: Math.round(c.state.sleepy || 35), emoji: '😴' };
      const plInfo = window.CatPersonality.getPlayInfo ? window.CatPersonality.getPlayInfo(c.state.play) : { value: Math.round(c.state.play || 40), emoji: '🧶' };
      const act = window.CatPersonality.getActivityLabel(c, catTasks.get(c), perchedCats.has(c), activeJumps.has(c), holdState.lifted && holdState.cat === c);
      const selCls = (hudCat === c) ? ' selected' : '';
      return '<div class="pp-card' + selCls + '" data-cat-key="' + prof.key + '">' +
        '<img class="pp-avatar" src="' + prof.avatar + '" alt="' + prof.name + '" style="border-color:' + prof.accent + '" />' +
        '<div class="pp-body">' +
          '<div class="pp-top">' +
            '<span class="pp-name">' + prof.name + '</span>' +
            '<span class="mbti-badge">' + prof.mbti + '</span>' +
            '<span class="trait-tag">' + prof.trait + '</span>' +
            '<span class="pp-act">' + act + '</span>' +
          '</div>' +
          '<div class="pp-desc">' + prof.desc + '</div>' +
          '<div class="pp-bars">' +
            '<div class="stat-mini-row"><span class="stat-ico">' + (m >= 80 ? '🥰' : m >= 55 ? '😊' : '🥺') + '</span><span class="stat-k">心情</span><div class="mood-track"><div class="mood-fill" style="width:' + m + '%"></div></div><span class="mood-val">' + m + '</span></div>' +
            '<div class="stat-mini-row"><span class="stat-ico">' + crInfo.emoji + '</span><span class="stat-k">馋度</span><div class="mood-track"><div class="craving-fill" style="width:' + crInfo.value + '%"></div></div><span class="mood-val">' + crInfo.value + '</span></div>' +
            '<div class="stat-mini-row"><span class="stat-ico">' + tlInfo.emoji + '</span><span class="stat-k">如厕</span><div class="mood-track"><div class="toilet-fill" style="width:' + tlInfo.value + '%"></div></div><span class="mood-val">' + tlInfo.value + '</span></div>' +
            '<div class="stat-mini-row"><span class="stat-ico">' + slInfo.emoji + '</span><span class="stat-k">困困</span><div class="mood-track"><div class="sleepy-fill" style="width:' + slInfo.value + '%"></div></div><span class="mood-val">' + slInfo.value + '</span></div>' +
            '<div class="stat-mini-row"><span class="stat-ico">' + plInfo.emoji + '</span><span class="stat-k">想玩</span><div class="mood-track"><div class="play-fill" style="width:' + plInfo.value + '%"></div></div><span class="mood-val">' + plInfo.value + '</span></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    personalityList.querySelectorAll('.pp-card').forEach((card) => {
      card.addEventListener('click', function (e) {
        e.stopPropagation();
        const k = card.getAttribute('data-cat-key');
        if (k && catByKey[k]) {
          selectCatTarget(k);
          _lastHudKey = '';
          _lastPanelKey = '';
          updateMoodHUD();
          updatePersonalityPanel();
        }
      });
    });
  }

  let _hudThrottleAccum = 0;
  function updateMoodHUD(dt) {
    if (!hudCat || !moodValEl) return;
    if (typeof dt === 'number') {
      _hudThrottleAccum += dt;
      if (_hudThrottleAccum < 0.1) return;
      _hudThrottleAccum = 0;
    }
    const prof = getCatProf(hudCat);
    const m = Math.round(hudCat.state.mood);
    const crInfo = (window.CatPersonality && window.CatPersonality.getCravingInfo)
      ? window.CatPersonality.getCravingInfo(hudCat.state.craving)
      : { value: Math.round(hudCat.state.craving || 35), emoji: '😋' };
    const tlInfo = (window.CatPersonality && window.CatPersonality.getToiletInfo) ? window.CatPersonality.getToiletInfo(hudCat.state.toilet) : { value: Math.round(hudCat.state.toilet || 0), emoji: '🚽' };
    const slInfo = (window.CatPersonality && window.CatPersonality.getSleepyInfo) ? window.CatPersonality.getSleepyInfo(hudCat.state.sleepy) : { value: Math.round(hudCat.state.sleepy || 35), emoji: '😴' };
    const plInfo = (window.CatPersonality && window.CatPersonality.getPlayInfo) ? window.CatPersonality.getPlayInfo(hudCat.state.play) : { value: Math.round(hudCat.state.play || 40), emoji: '🧶' };
    const key = hudCat.name + ':' + m + ':' + crInfo.value + ':' + tlInfo.value + ':' + slInfo.value + ':' + plInfo.value;
    if (key !== _lastHudKey) {
      _lastHudKey = key;
      if (moodAvatarEl && prof.avatar && moodAvatarEl.src !== prof.avatar) {
        moodAvatarEl.src = prof.avatar;
        moodAvatarEl.style.borderColor = prof.accent || '#ffd694';
      }
      if (moodLabelEl) moodLabelEl.textContent = hudCat.name;
      if (moodMbtiEl) moodMbtiEl.textContent = prof.mbti || 'CAT';
      if (moodTraitEl) moodTraitEl.textContent = prof.trait || '';
      moodValEl.textContent = String(m);
      if (moodFillEl) moodFillEl.style.width = m + '%';
      if (moodEmojiEl) moodEmojiEl.textContent = m >= 80 ? '🥰' : m >= 55 ? '😊' : '🥺';
      if (cravingValEl) cravingValEl.textContent = String(crInfo.value);
      if (cravingFillEl) cravingFillEl.style.width = crInfo.value + '%';
      if (cravingEmojiEl) cravingEmojiEl.textContent = crInfo.emoji || '😋';
      if (toiletValEl) toiletValEl.textContent = String(tlInfo.value);
      if (toiletFillEl) toiletFillEl.style.width = tlInfo.value + '%';
      if (toiletEmojiEl) toiletEmojiEl.textContent = tlInfo.emoji || '🚽';
      if (sleepyValEl) sleepyValEl.textContent = String(slInfo.value);
      if (sleepyFillEl) sleepyFillEl.style.width = slInfo.value + '%';
      if (sleepyEmojiEl) sleepyEmojiEl.textContent = slInfo.emoji || '😴';
      if (playValEl) playValEl.textContent = String(plInfo.value);
      if (playFillEl) playFillEl.style.width = plInfo.value + '%';
      if (playEmojiEl) playEmojiEl.textContent = plInfo.emoji || '🧶';
    }
    if (isPersonalityOpen) updatePersonalityPanel();
  }

  window.addEventListener('resize', function () {
    _cachedViewW = window.innerWidth;
    _cachedViewH = window.innerHeight;
    camera.aspect = _cachedViewW / _cachedViewH;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    updateDefaultCameraForRoom(room);
  });

  function enforceCatFloorAndCollisions(c, dt) {
    if (!room) return;
    // 被主人提在空中、停留在家具高台、或正在跳跃时不压回地面
    if ((holdState.lifted && holdState.cat === c) || perchedCats.has(c) || activeJumps.has(c)) return;

    const task = catTasks.get(c);
    const liveRatio = Math.max(0.75, (c.root.scale.x || 1.25) / 1.25);
    const catR = 0.28 * liveRatio;
    let x = c.root.position.x, z = c.root.position.z;

    const inFacility = task && (task.phase === 'enter_facility' || task.phase === 'sleeping' || task.phase === 'squat' || task.phase === 'bury' || task.phase === 'exit');

    // v9.8.5: 静态家具与猫-猫碰撞统一由 CatCollision.resolveAllCollisions + 切向滑移处理，避免双重硬推打架导致原地卡死

    if (inFacility && task.item && task.item.isBuiltInBed) {
      c.root.position.x = task.item.group.position.x;
      c.root.position.z = task.item.group.position.z;
      const seatY = task.item.group.position.y + 0.008;
      c.root.position.y += (seatY - c.root.position.y) * Math.min(1, dt * 16);
      return;
    }

    if (room.bounds) {
      const pad = 0.40 * liveRatio;
      const cxB = THREE.MathUtils.clamp(x, room.bounds.minX + pad, room.bounds.maxX - pad);
      const czB = THREE.MathUtils.clamp(z, room.bounds.minZ + pad, room.bounds.maxZ - pad);
      const bdx = cxB - x, bdz = czB - z;
      const bd = Math.hypot(bdx, bdz);
      const maxWallStep = 0.10 * liveRatio;
      if (bd > maxWallStep && bd > 1e-6) {
        x += (bdx / bd) * maxWallStep;
        z += (bdz / bd) * maxWallStep;
      } else {
        x = cxB;
        z = czB;
      }
    }
    // v10.7.0: 走路状态下总单帧 XZ 位移统一限幅 <= 0.21 * liveRatio，杜绝叠加推离瞬移闪烁
    if (c._stepStartMode === 'walk' && c.state && (c.state.mode === 'walk' || c.state.isMoving) && typeof c._stepStartX === 'number') {
      const tdx = x - c._stepStartX;
      const tdz = z - c._stepStartZ;
      const td = Math.hypot(tdx, tdz);
      const maxTickXZ = 0.21 * liveRatio;
      if (td > maxTickXZ && td > 1e-6) {
        x = c._stepStartX + (tdx / td) * maxTickXZ;
        z = c._stepStartZ + (tdz / td) * maxTickXZ;
      }
    }
    c.root.position.x = x;
    c.root.position.z = z;

    const groundY = hpa.sampleHeight(x, z);
    let targetY = groundY + 0.008;
    if (inFacility) {
      targetY = groundY + 0.075;
    }
    // v10.7.0: 单帧 Y 高度平滑限幅 <= 0.12m，彻底消除跨台阶/地毯边缘 Y 闪烁
    const dyRaw = (targetY - c.root.position.y) * Math.min(1, dt * 16);
    c.root.position.y += THREE.MathUtils.clamp(dyRaw, -0.12, 0.12);

    // v10.7.0: 所有地面抓挠状态碰撞后距离/穿模统一复检（涵盖家具抓挠与猫爬架/猫抓球/猫抓板）
    const curMode = c.state ? c.state.mode : 'idle';
    const isScratchingFloor = (curMode === 'scratch' || curMode === 'scratch_post' || curMode === 'scratch_low' || curMode === 'scratch_flat') && !perchedCats.has(c) && !inFacility;
    if (isScratchingFloor) {
      let badScratch = false;
      if (task && task.kind === 'scratch_furniture' && !task.onDeskSurface && task.item && typeof task.item.hx === 'number') {
        const ex = THREE.MathUtils.clamp(c.root.position.x, task.ix - task.item.hx, task.ix + task.item.hx);
        const ez = THREE.MathUtils.clamp(c.root.position.z, task.iz - task.item.hz, task.iz + task.item.hz);
        if (Math.hypot(c.root.position.x - ex, c.root.position.z - ez) > 0.72 * liveRatio) badScratch = true;
      }
      if (!badScratch) {
        const obsCheck = (room && room.obstacles) || [];
        for (let oi = 0; oi < obsCheck.length; oi++) {
          const o = obsCheck[oi];
          if (typeof o.surfaceY === 'number' && o.surfaceY < 0.12) continue;
          if (o.type === 'circle' && typeof o.r === 'number') {
            if (Math.hypot(c.root.position.x - o.x, c.root.position.z - o.z) < o.r - 0.04 * liveRatio) { badScratch = true; break; }
          } else if (typeof o.minX === 'number') {
            if (c.root.position.x > o.minX + 0.03 && c.root.position.x < o.maxX - 0.03 &&
                c.root.position.z > o.minZ + 0.03 && c.root.position.z < o.maxZ - 0.03) { badScratch = true; break; }
          }
        }
      }
      if (badScratch) {
        clearCatTask(c);
        c.setMode('idle');
      }
    }

    // v10.7.0: 统一碰撞后防原地踏步看门狗（所有物理推离与边界约束之后）
    const walkingNow = !!(c.state && (c.state.mode === 'walk' || c.state.isMoving)) && !inFacility;
    if (walkingNow) {
      if (!c._walkWatch) c._walkWatch = [];
      c._walkWatch.push({ t: _simTime, x: c.root.position.x, z: c.root.position.z });
      while (c._walkWatch.length > 1 && (_simTime - c._walkWatch[0].t) > 0.90) {
        c._walkWatch.shift();
      }
      if (c._walkWatch.length >= 2 && (_simTime - c._walkWatch[0].t) >= 0.85) {
        const w0 = c._walkWatch[0];
        let maxD = 0;
        for (let wi = 1; wi < c._walkWatch.length; wi++) {
          const d = Math.hypot(c._walkWatch[wi].x - w0.x, c._walkWatch[wi].z - w0.z);
          if (d > maxD) maxD = d;
        }
        if (maxD < 0.22 * liveRatio) {
          clearCatTask(c);
          wanderPaths.delete(c);
          if (c.state) {
            c.state.externalWalk = false;
            c.state.isMoving = false;
          }
          c._walkCooldown = 1.6;
          c._walkWatch.length = 0;
          c.setMode('idle');
        }
      }
    } else if (c._walkWatch && c._walkWatch.length) {
      c._walkWatch.length = 0;
    }
  }

  // 暴露自动化测试与可视化验收接口
  let _requestedStressRoomAlias = null;
  window._switchRoom = function (roomId) {
    _requestedStressRoomAlias = roomId;
    const mapped = (roomId === 'at_bedroom') ? 'at' : roomId;
    return switchToRoom(mapped, true);
  };
  window._setCamera = function (cx, cy, cz, tx, ty, tz) {
    camGlide = null;
    camera.position.set(cx, cy, cz);
    controls.target.set(tx, ty, tz);
    controls.update();
  };
  window._getCatPositions = function () {
    return cats.map((c) => ({
      name: c.name,
      x: +c.root.position.x.toFixed(3),
      y: +c.root.position.y.toFixed(4),
      z: +c.root.position.z.toFixed(3),
      groundY: +hpa.sampleHeight(c.root.position.x, c.root.position.z).toFixed(4),
      mode: c.state.mode
    }));
  };
  window._setNightMode = function (night) {
    isNight = !!night;
    if (room && room.setDayNight) room.setDayNight(isNight);
    decor.setNightMode(isNight);
    if (dayNightBtn) dayNightBtn.textContent = isNight ? '🌙' : '☀️';
  };
  window._getHPAStats = function () { return hpa.getStats(); };
  window._testHPA = function (sx, sz, gx, gz) { return hpa.findPath(sx, sz, gx, gz); };
  window._getDecorInfo = function () {
    return decor.items.map((it) => ({
      type: it.type,
      x: +it.group.position.x.toFixed(2),
      y: +it.group.position.y.toFixed(4),
      z: +it.group.position.z.toFixed(2),
      overheadClear: hpa.isOverheadClear(it.group.position.x, it.group.position.z, 0.25)
    }));
  };
  window._triggerAction = triggerAction;
  window._makeLitterDirty = function () {
    const box = decor.findLitterBox();
    if (!box || !box.litterCtrl) return false;
    box.litterCtrl.state = 'buried';
    box.litterCtrl.activateAllClumps(true);
    box.litterCtrl.dirtyBadge.visible = true;
    return true;
  };
  window._scoopClump = function (idx) {
    if (!scoopTargetBox || !scoopTargetBox.litterCtrl) return false;
    return scoopTargetBox.litterCtrl.scoopClump(idx, function (rem) {
      if (rem > 0) {
        if (scoopText) scoopText.textContent = '🧹 手动铲屎模式：继续点击盆里的猫砂结块（剩余 ' + rem + '/3）';
      } else {
        cats.forEach((c) => { c.state.mood = Math.min(100, c.state.mood + 12); showCatBubble(c, 'happy', 2.6); });
        exitScoopMode(true);
        setStatus('✨ 铲屎完成！所有猫砂结块已手动清理，四只小猫心情 +12～');
      }
    });
  };
  window._getScoopState = function () {
    const box = decor.findLitterBox();
    return {
      isScoopMode,
      state: box && box.litterCtrl ? box.litterCtrl.state : 'none',
      remaining: box && box.litterCtrl ? box.litterCtrl.getRemainingCount() : 0
    };
  };
  window._getCatScreenPos = function (key) {
    const c = catByKey[key] || cats[0];
    const p = c.getFocusPoint();
    p.project(camera);
    return {
      x: (p.x * 0.5 + 0.5) * window.innerWidth,
      y: (-p.y * 0.5 + 0.5) * window.innerHeight
    };
  };

  const clock = new THREE.Clock();
  const _movableCats = [];
  let _simTime = 0;

  function stepSimulation(dt, elapsed) {
    if (isRoomBusy || roomMgr.isSwitching() || !room) return false;
    _simTime += dt;

    for (let i = 0; i < cats.length; i++) {
      cats[i]._stepStartX = cats[i].root.position.x;
      cats[i]._stepStartZ = cats[i].root.position.z;
      cats[i]._stepStartMode = cats[i].state ? cats[i].state.mode : 'idle';
      if (cats[i]._walkCooldown > 0) {
        cats[i]._walkCooldown = Math.max(0, cats[i]._walkCooldown - dt);
      }
      if (cats[i]._facilityBackoff > 0) {
        cats[i]._facilityBackoff = Math.max(0, cats[i]._facilityBackoff - dt);
      }
    }

    if (!window._stressMuteRender) {
      globalSkyDome.position.copy(camera.position);
      const skyTarget = isNight ? 1.0 : 0.0;
      const skyStep = Math.min(1, dt * 0.78);
      if (Math.abs(skyTarget - _globalSkyNightMix) <= skyStep) _globalSkyNightMix = skyTarget;
      else _globalSkyNightMix += Math.sign(skyTarget - _globalSkyNightMix) * skyStep;
      globalSkyUniforms.uNightMix.value = _globalSkyNightMix;
      globalSkyUniforms.uTime.value = elapsed || 0;
      globalSkyUniforms.uDim.value = _fwLightCurK;
      if (room && room.update) room.update(dt, elapsed, lights);
    }

    if (camGlide) {
      camGlide.t += dt;
      const p = Math.min(1, camGlide.t / camGlide.dur);
      const ease = 1 - Math.pow(1 - p, 3);
      camera.position.lerpVectors(camGlide.startCam, camGlide.endCam, ease);
      controls.target.lerpVectors(camGlide.startTarget, camGlide.endTarget, ease);
      if (p >= 1) camGlide = null;
    }

    // 相册照片的翻转/放大动画也在 decor.update 里；猫猫暂停时不能让相册一起冻住
    if (!window._stressMuteRender) decor.update(dt, elapsed);

    // v10.10.0：进入「清除小陈的记忆」时冻结猫猫动作与声音，保留镜头过渡
    if (window.__PURR_CATS_PAUSED) return true;

    if (!window._stressMuteRender) updateHoldProgress();
    updatePerchedAndJumps(dt);
    updateCatTasks(dt);
    updateCravingAndAutoEat(dt);
    updateAutoCatLife(dt);
    // v10.7.0: updateHPAWander 置于 updateAutoCatLife 之后，新分配散步同帧生效
    updateHPAWander(dt);

    for (let i = 0; i < cats.length; i++) {
      cats[i].update(dt, elapsed, room.obstacles || [], camera.position, cats, room.bounds || null);
    }
    if (window.CatOutfits && window.CatOutfits.update) window.CatOutfits.update(dt, elapsed);

    // v9.5 猫 vs 猫 + 猫 vs 家具 PBD 刚体硬分离（排除空中被提起的猫与猫窝/砂盆内静卧的猫）
    if (window.CatCollision) {
      _movableCats.length = 0;
      for (let i = 0; i < cats.length; i++) {
        const c = cats[i];
        if ((holdState.lifted && holdState.cat === c) || perchedCats.has(c) || activeJumps.has(c)) continue;
        const t = catTasks.get(c);
        if (t && (t.phase === 'enter_facility' || t.phase === 'sleeping' || t.phase === 'squat' || t.phase === 'bury' || t.phase === 'exit')) continue;
        _movableCats.push(c);
      }
      window.CatCollision.resolveAllCollisions(_movableCats, room.obstacles || [], room.bounds || null, 6);
    }

    for (let i = 0; i < cats.length; i++) {
      enforceCatFloorAndCollisions(cats[i], dt);
    }

    if (!window._stressMuteRender) {
      if (colliderOn && colliderDebug && colliderDebug.sync) colliderDebug.sync();
      if (isDecorMode && decor.getSelected()) updateFloatBar();
      updateCatBubbles(dt);
      updatePetHand(dt);
      updateFollowCamera(dt);
      updateMoodHUD(dt);
    }
    updateMeowTriggers();
    if (window.__CatAIDebug && window.__CatAIDebug.tick) {
      window.__CatAIDebug.tick(buildCatAISnapshot(dt));
    }
    return true;
  }

  function buildCatAISnapshot(dt) {
    const freeFoodBowl = hasFreeFullFoodBowl();
    const usableBoxes = findCandidateItems(['litter_box'], (b) => b.litterCtrl && b.litterCtrl.getRemainingCount() < 3);
    let freeLitterBox = false;
    for (let bi = 0; bi < usableBoxes.length; bi++) {
      if (getUsedSlotsForItem(usableBoxes[bi], null).size < getSlotCapacity('litter')) {
        freeLitterBox = true;
        break;
      }
    }
    const catList = new Array(cats.length);
    for (let i = 0; i < cats.length; i++) {
      const c = cats[i];
      const t = catTasks.get(c) || null;
      const wp = wanderPaths.get(c) || null;
      const bwp = ballWalkPaths.get(c) || null;
      const pInfo = perchedCats.get(c) || null;
      const jInfo = activeJumps.get(c) || null;
      const isHeld = !!(holdState.lifted && holdState.cat === c);
      const isBallBusy = !!(window.__BALL_BUSY_CATS && window.__BALL_BUSY_CATS.has(c));
      const inFac = !!(t && (t.phase === 'enter_facility' || t.phase === 'sleeping' || t.phase === 'squat' || t.phase === 'bury' || t.phase === 'exit'));
      const locks = [];
      if (isHeld) locks.push('held');
      if (jInfo) locks.push('jump:' + jInfo.phase);
      if (pInfo) locks.push('perch');
      if (t) locks.push('task:' + t.kind);
      if (isBallBusy) locks.push('ball');
      if (activePetHand && activePetHand.cat === c) locks.push('pet');
      if (c._walkCooldown > 0) locks.push('walkCd:' + c._walkCooldown.toFixed(1));
      let target = null;
      let pathLen = 0;
      if (t) {
        target = [t.tx, t.tz];
        pathLen = (t.path && t.path.length) ? Math.max(0, t.path.length - (t.wpIdx || 0)) : 0;
      } else if (bwp) {
        target = [bwp.gx, bwp.gz];
        pathLen = (bwp.path && bwp.path.length) ? Math.max(0, bwp.path.length - (bwp.wpIdx || 0)) : 0;
      } else if (wp && wp.path && wp.path.length) {
        const last = wp.path[wp.path.length - 1];
        target = [last.x, last.z];
        pathLen = Math.max(0, wp.path.length - (wp.wpIdx || 0));
      }
      catList[i] = {
        key: c.key || c.name,
        name: c.name,
        x: c.root.position.x,
        y: c.root.position.y,
        z: c.root.position.z,
        yaw: (c.state && typeof c.state.facingYaw === 'number') ? c.state.facingYaw : c.root.rotation.y,
        groundY: hpa ? hpa.sampleHeight(c.root.position.x, c.root.position.z) : 0,
        mode: c.state ? c.state.mode : 'idle',
        modeDuration: c.state ? (c.state.modeDuration || 0) : 0,
        taskKind: t ? t.kind : '',
        taskPhase: t ? t.phase : '',
        ballMode: isBallBusy ? 'chase' : '',
        held: isHeld,
        jumping: !!jInfo,
        perched: !!pInfo,
        inFacility: inFac,
        paused: !!window.__PURR_CATS_PAUSED,
        target: target,
        pathLen: pathLen,
        locks: locks,
        blocker: (c._walkCooldown > 0 ? 'walk_cooldown' : (isBallBusy && t ? 'BALL_TASK_CONFLICT' : '')),
        needs: c.state ? {
          mood: Math.round(c.state.mood || 0),
          craving: Math.round(c.state.craving || 0),
          toilet: Math.round(c.state.toilet || 0),
          sleepy: Math.round(c.state.sleepy || 0),
          play: Math.round(c.state.play || 0)
        } : null
      };
    }
    return {
      dt: dt || 0.016,
      simTime: _simTime,
      roomId: room ? room.id : '',
      bounds: room ? room.bounds : null,
      facilities: { freeFoodBowl, freeLitterBox },
      cats: catList
    };
  }
  window._getCatAISnapshot = function () { return buildCatAISnapshot(0.016); };
  window._catAITest = {
    getHoldState: function () { return { active: holdState.active, lifted: holdState.lifted, cat: holdState.cat ? holdState.cat.key : null, controlsEnabled: controls.enabled }; },
    startHold: function (catKey) {
      const c = catByKey[catKey] || cats[0];
      if (!c) return false;
      holdState.active = true; holdState.lifted = true; holdState.cat = c;
      holdState.lastValidX = c.root.position.x; holdState.lastValidZ = c.root.position.z;
      controls.enabled = false;
      c.setMode('held');
      return true;
    },
    getTaskDetail: function (catKey) {
      const c = catByKey[catKey] || cats[0];
      const t = c ? catTasks.get(c) : null;
      return t ? { kind: t.kind, phase: t.phase, timer: t.timer, tx: t.tx, tz: t.tz } : null;
    },
    getAllTasks: function () {
      const out = [];
      catTasks.forEach((t, c) => out.push({ cat: c.key, kind: t.kind, phase: t.phase, timer: +(t.timer || 0).toFixed(2), itemType: t.item ? t.item.type : '' }));
      return out;
    },
    getBallBusy: function () {
      return window.__BALL_BUSY_CATS ? Array.from(window.__BALL_BUSY_CATS).map((c) => c.key) : [];
    },
    getWantEatAfterJump: function () {
      return Array.from(wantEatAfterJump).map((c) => c.key);
    },
    setPaused: function (on) {
      window.__PURR_CATS_PAUSED = !!on;
      return window.__PURR_CATS_PAUSED;
    },
    forceJumpToBedStuck: function (catKey) {
      const c = catByKey[catKey] || cats[0];
      if (!c) return false;
      clearCatTask(c);
      catTasks.set(c, { kind: 'sleep', phase: 'jumping_to_bed', timer: 0, stallTimer: 0, ix: 0, iz: 0, tx: 0, tz: 0, path: [], wpIdx: 0 });
      return true;
    }
  };

  // v10.7.0 自动化压测接口
  window._isRoomReady = function () {
    return !isRoomBusy && !roomMgr.isSwitching() && !!room && !!hpa && (hpa.getStats().walkableCells > 0);
  };
  window._stressStep = function (dt) {
    const d = (typeof dt === 'number' && dt > 0) ? Math.min(dt, 0.1) : 0.05;
    return stepSimulation(d, _simTime + d);
  };
  window._getStressCats = function (checkPerch) {
    const out = new Array(cats.length);
    for (let i = 0; i < cats.length; i++) {
      const c = cats[i];
      const t = catTasks.get(c) || null;
      const perchedObj = perchedCats.get(c) || null;
      const isPerched = !!perchedObj;
      let perchSampleY = null;
      if (isPerched) {
        if (checkPerch && hpa && hpa.samplePerchAt) {
          const p = hpa.samplePerchAt(c.root.position.x, c.root.position.z);
          perchSampleY = (p && typeof p.y === 'number') ? p.y : null;
        } else {
          perchSampleY = perchedObj.y;
        }
      }
      out[i] = {
        name: c.name,
        x: c.root.position.x,
        y: c.root.position.y,
        z: c.root.position.z,
        yaw: (c.state && typeof c.state.facingYaw === 'number') ? c.state.facingYaw : c.root.rotation.y,
        sr: Math.max(0.75, (c.root.scale.x || 1.25) / 1.25),
        mode: c.state ? c.state.mode : 'idle',
        isMoving: !!(c.state && c.state.isMoving),
        jumping: activeJumps.has(c),
        perched: isPerched,
        groundY: hpa ? hpa.sampleHeight(c.root.position.x, c.root.position.z) : 0,
        perchSampleY: perchSampleY,
        taskKind: t ? t.kind : null,
        taskPhase: t ? t.phase : null,
        taskTargetName: (t && t.item && t.item.name) ? t.item.name : null,
        onDeskSurface: !!(t && t.onDeskSurface),
        taskIX: (t && typeof t.ix === 'number') ? t.ix : null,
        taskIZ: (t && typeof t.iz === 'number') ? t.iz : null,
        taskHX: (t && t.item && typeof t.item.hx === 'number') ? t.item.hx : null,
        taskHZ: (t && t.item && typeof t.item.hz === 'number') ? t.item.hz : null
      };
    }
    return out;
  };
  window._getStressState = function () {
    const rid = room ? ((room.id === 'at' && _requestedStressRoomAlias === 'at_bedroom') ? 'at_bedroom' : room.id) : null;
    return {
      roomId: rid,
      obstacles: (room && room.obstacles) ? room.obstacles : [],
      cats: window._getStressCats(false)
    };
  };

  function animate() {
    requestAnimationFrame(animate);
    if (window._stressMuteRender) { clock.getDelta(); return; }
    if (isRoomBusy || roomMgr.isSwitching() || !room) { clock.getDelta(); return; }
    const jsStart = performance.now();
    const rawDt = Math.min(clock.getDelta(), 0.05);
    // 统一时间加速开关：?speed=1|5|20|100 (window.__timeScale) 与历史 _qaFastSteps 兼容，并带单步与单帧子步上限防 dt 爆炸
    const speedScale = Math.max(0.1, Math.min(100, Number(window.__timeScale || window._qaFastSteps || 1) || 1));
    const totalSimDt = Math.min(rawDt * speedScale, 0.85);
    const maxSubDt = 0.05;
    const subSteps = Math.max(1, Math.min(20, Math.ceil(totalSimDt / maxSubDt)));
    const subDt = totalSimDt / subSteps;
    for (let _qs = 0; _qs < subSteps; _qs++) {
      try {
        stepSimulation(subDt, _simTime + subDt);
      } catch (err) {
        if (!window.__simErrCount) window.__simErrCount = 0;
        window.__simErrCount++;
        if (window.__simErrCount <= 5) console.error('[SimStep]', err);
      }
      if (window.ToyBallSystem) {
        try { window.ToyBallSystem.update(subDt, _simTime); } catch (e) {
          if (!window.__toyBallErr) { window.__toyBallErr = true; console.error('[ToyBall]', e); }
        }
      }
    }
    controls.update();
    if (window.__PerfMonitor && window.__PerfMonitor.recordJsTime) {
      window.__PerfMonitor.recordJsTime(performance.now() - jsStart);
    }
    // 阴影按画质档位节流刷新（medium 每 4 帧、high 每 2 帧、low 关闭，切房/装修立刻刷新）
    const qp = QUALITY_PRESETS[currentQuality] || QUALITY_PRESETS.medium;
    if (qp.shadows && renderer.shadowMap.enabled) {
      _shadowFrameCounter++;
      if (_shadowForceDirty || (qp.shadowInterval > 0 && (_shadowFrameCounter % qp.shadowInterval) === 0)) {
        renderer.shadowMap.needsUpdate = true;
        _shadowForceDirty = false;
      }
    }
    renderer.render(scene, camera);
  }

  // 自动化验收辅助：翻动当前房间相册墙页码与聚焦卡片
  window._testPhotoWallFlipPage = function (p) {
    const pw = decor && decor.findPhotoWall ? decor.findPhotoWall() : null;
    if (!pw || !pw.photoWallCtrl) return false;
    pw.photoWallCtrl.setPage(p);
    if (p % 3 === 0) pw.photoWallCtrl.setFocusedCard(p % 10);
    else pw.photoWallCtrl.setFocusedCard(-1);
    return true;
  };

  // v9.6 QA 辅助接口
  window._getLoadProgress = function () { return curLoadProgress; };
  window._testDeskScratch = function (catKey) {
    const c = catByKey[catKey || 'naiyou'] || naiyou;
    const desks = findScratchableFurnitureTargets().filter((t) => /键盘|书桌|电脑桌|工作台/.test(t.name));
    if (!desks.length) return 'no-desk';
    return assignFurnitureScratchTask(c, desks[0]) ? ('assigned:' + desks[0].name + '@' + desks[0].surfaceY) : 'path-fail';
  };
  window._showCatBubble = function (catKey, type, dur) {
    const c = catByKey[catKey] || cats[0];
    showCatBubble(c, type, dur || 5.0);
  };
  window._getCatBubbles = function () {
    const out = {};
    catBubbles.forEach((b, c) => { out[c.name] = { type: b.type, emoji: b.emoji }; });
    return out;
  };
  window._getAssignedTasks = function () {
    const out = [];
    catTasks.forEach((t, c) => { out.push({ cat: c.key, kind: t.kind, itemType: t.item ? t.item.type : '' }); });
    return out;
  };
  window._addDecorItem = function (type, x, z) {
    return decor.addItem ? decor.addItem(type, x, z, 0.0) : null;
  };
  window._getRoomBounds = function () { return room ? room.bounds : null; };
  window._samplePerchAt = function (wx, wz) { return hpa.samplePerchAt ? hpa.samplePerchAt(wx, wz) : null; };
  window._findPerchSpot = function () {
    if (!room || !hpa.samplePerchAt) return null;
    const obs = room.staticObstacles || [];
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i];
      const cx = typeof o.x === 'number' ? o.x : ((o.minX + o.maxX) * 0.5);
      const cz = typeof o.z === 'number' ? o.z : ((o.minZ + o.maxZ) * 0.5);
      if (!isPointInRoomBounds(cx, cz, 0.35)) continue;
      const p = hpa.samplePerchAt(cx, cz);
      if (p && isPointInRoomBounds(p.x, p.z, 0.35)) return Object.assign({ name: o.name || '家具' }, p);
    }
    return null;
  };
  window._placeCatOnPerch = function (catKey, px, py, pz) {
    const c = catByKey[catKey] || cats[0];
    if (!c) return false;
    clearCatTask(c); wanderPaths.delete(c); activeJumps.delete(c);
    c.root.position.set(px, py + 0.008, pz);
    if (c.state && c.state.pos) c.state.pos.set(px, py + 0.008, pz);
    c.setMode('idle');
    perchedCats.set(c, { x: px, y: py, z: pz, timer: 15 });
    return true;
  };
  window._triggerLevelJump = function (catKey, tx, ty, tz) {
    const c = catByKey[catKey] || cats[0];
    if (!c) return false;
    if (typeof tx === 'number') return startCatJump(c, tx, ty, tz, 'level');
    const p = perchedCats.get(c);
    const sx = p ? p.x : c.root.position.x, sy = p ? p.y : c.root.position.y, sz = p ? p.z : c.root.position.z;
    const target = hpa.findNearbyPerch ? hpa.findNearbyPerch(sx, sy, sz, 'level', 0) : null;
    if (!target) return false;
    return startCatJump(c, target.x, target.y, target.z, 'level');
  };
  window._triggerJumpUp = function (catKey, tx, ty, tz) {
    const c = catByKey[catKey] || cats[0];
    if (!c) return false;
    if (typeof tx === 'number') return startCatJump(c, tx, ty, tz, 'up');
    const maxH = getCatMaxJumpUpH(c);
    const target = hpa.findNearbyPerch ? hpa.findNearbyPerch(c.root.position.x, c.root.position.y, c.root.position.z, 'up', maxH) : null;
    if (!target) return false;
    return startCatJump(c, target.x, target.y, target.z, 'up');
  };
  window._getCatMaxJumpUpH = function (catKey) {
    const c = catByKey[catKey] || cats[0];
    return c ? +getCatMaxJumpUpH(c).toFixed(3) : 0;
  };
  window._triggerCatJumpDown = function (catKey) {
    const c = catByKey[catKey] || cats[0];
    if (!c) return false;
    const p = perchedCats.get(c);
    const sx = p ? p.x : c.root.position.x;
    const sz = p ? p.z : c.root.position.z;
    const land = findJumpDownLanding(sx, sz);
    if (!land) return false;
    return startCatJump(c, land.x, hpa.sampleHeight(land.x, land.z), land.z);
  };
  window._qaWalkCatTo = function (catKey, sx, sz, gx, gz, holdAtGoal) {
    const c = catByKey[catKey] || cats[0];
    if (!c) return false;
    clearCatTask(c);
    perchedCats.delete(c);
    activeJumps.delete(c);
    c.root.position.set(sx, hpa.sampleHeight(sx, sz) + 0.008, sz);
    c.setMode('walk', { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats });
    if (c.state) c.state.externalWalk = true;
    wanderPaths.set(c, { path: [{ x: gx, z: gz }], wpIdx: 0, stallTimer: 0, lx: sx, lz: sz, holdAtGoal: !!holdAtGoal });
    return true;
  };
  window._getCatV96State = function (catKey) {
    const c = catByKey[catKey] || cats[0];
    if (!c) return null;
    const j = activeJumps.get(c);
    const p = perchedCats.get(c);
    return {
      mode: c.state ? c.state.mode : '',
      mood: c.state ? Math.round(c.state.mood) : 0,
      x: +c.root.position.x.toFixed(3),
      y: +c.root.position.y.toFixed(3),
      z: +c.root.position.z.toFixed(3),
      perched: !!p,
      perchTimer: p ? +p.timer.toFixed(1) : 0,
      jumping: !!j,
      jumpPhase: j ? j.phase : ''
    };
  };

  window._clearHpaDiagnostics = function () {
    window._hpaDiagnostics.length = 0;
  };
  window._auditHpaReachability = function () {
    const issues = [];
    const kindMap = [
      { kind: 'eat', types: ['food_bowl'] },
      { kind: 'litter', types: ['litter_box'] },
      { kind: 'sleep', types: ['cat_bed'] },
      { kind: 'play', types: ['scratch_ball', 'cat_tree'] }
    ];
    for (let ci = 0; ci < cats.length; ci++) {
      const c = cats[ci];
      const sr = Math.max(0.85, (c.root.scale.x || 1.25) / 1.25);
      const cx = c.root.position.x, cz = c.root.position.z;
      for (let ki = 0; ki < kindMap.length; ki++) {
        const km = kindMap[ki];
        const items = findCandidateItems(km.types);
        for (let ii = 0; ii < items.length; ii++) {
          const item = items[ii];
          const slotPt = computeSlotPoint(km.kind, item, 0, sr);
          if (!slotPt) continue;
          const path = hpa.findPath(cx, cz, slotPt.approachX, slotPt.approachZ, { goalSnapRings: 2 });
          if (!path || !path.length) {
            issues.push({
              cat: c.name, kind: km.kind,
              item: item.meta ? item.meta.name : km.kind,
              from: [+cx.toFixed(2), +cz.toFixed(2)],
              to: [+slotPt.approachX.toFixed(2), +slotPt.approachZ.toFixed(2)]
            });
          }
        }
      }
      // Also audit 12 random walkable points from each cat
      for (let ri = 0; ri < 12; ri++) {
        const dst = hpa.getRandomWalkablePoint(cx, cz, 1.5);
        if (dst) {
          const p = hpa.findPath(cx, cz, dst.x, dst.z, { goalSnapRings: 1 });
          if (!p || !p.length) {
            issues.push({ cat: c.name, kind: 'wander', from: [+cx.toFixed(2), +cz.toFixed(2)], to: [+dst.x.toFixed(2), +dst.z.toFixed(2)] });
          }
        }
      }
    }
    return { roomId: room ? room.id : '', issues, diagnosticsCount: window._hpaDiagnostics.length, diagnostics: window._hpaDiagnostics.slice() };
  };


  // === v10.1.1 原版 GLB 无损解耦 / 全屋拆除清空 / 恢复原屋 + 3D 全资产图鉴 ===
  async function rebakeCurrentRoomHPA() {
    if (!room || !hpa) return;
    if (hpa.invalidateCache) hpa.invalidateCache(room.id);
    const avgRatio = (room.catScale && room.catScale[0]) ? (room.catScale[0] / 1.25) : 1.4;
    await hpa.bakeRoomAsync(room, Math.min(0.64, 0.27 * avgRatio));
    decor.rebuildFloorGrid && decor.rebuildFloorGrid();
    if (colliderOn) rebuildColliderDebug();
    resetAllCatAI({ clearBubbles: false });
  }

  async function decoupleCurrentRoom() {
    if (!room || !window.RoomRenovation || !window.FurnitureDecoupler) return false;
    window.RoomRenovation.setRoomShellActive(room, scene, true);
    window.RoomRenovation.saveMode(room.id, 'decoupled');
    renderDecorCards();
    await rebakeCurrentRoomHPA();
    const bpLayout = window.FurnitureDecoupler.getDecoupledRoomLayout(room.id, room.bounds);
    const petDefaults = (room.defaultDecor || []).slice();
    const existingPw = (decor && decor.findPhotoWall) ? decor.findPhotoWall() : null;
    const pwObj = existingPw && (existingPw.group || existingPw.mesh);
    if (existingPw && pwObj && !petDefaults.some((d) => d && d.type === 'photo_wall')) {
      petDefaults.push({
        type: 'photo_wall',
        x: pwObj.position.x,
        z: pwObj.position.z,
        y: pwObj.position.y,
        rotY: pwObj.rotation.y,
        wallMount: existingPw.wallMount,
        wallId: existingPw.wallId,
        exact: true
      });
    }
    decor.replaceLayout(bpLayout.concat(petDefaults));
    if (colliderOn) rebuildColliderDebug();
    updateFloatBar();
    setStatus('🔓 已无损解耦「' + room.name + '」原版家具！点选即可拖拽/旋转/拆除，长按可提猫放高处');
    return true;
  }

  async function demolishAllCurrentRoom() {
    if (!room || !window.RoomRenovation) return false;
    window.RoomRenovation.setRoomShellActive(room, scene, true);
    window.RoomRenovation.saveMode(room.id, 'empty');
    decor.clearAllItems();
    await rebakeCurrentRoomHPA();
    updateFloatBar();
    setStatus('🧹 已全屋清空为原版毛坯房壳！全屋网格 100% 开放，可从抽屉或图鉴自由布置');
    return true;
  }

  async function restoreOriginalRoom() {
    if (!room || !window.RoomRenovation) return false;
    window.RoomRenovation.setRoomShellActive(room, scene, false);
    window.RoomRenovation.saveMode(room.id, 'original');
    await rebakeCurrentRoomHPA();
    decor.replaceLayout((room.defaultDecor || []).slice());
    if (colliderOn) rebuildColliderDebug();
    updateFloatBar();
    setStatus('🏠 已恢复「' + room.name + '」原版精装布局');
    return true;
  }

  const railDecouple = document.getElementById('rail-decouple');
  const railClear = document.getElementById('rail-clear');
  const railRestore = document.getElementById('rail-restore');
  if (railDecouple) railDecouple.addEventListener('click', () => decoupleCurrentRoom());
  if (railClear) railClear.addEventListener('click', () => demolishAllCurrentRoom());
  if (railRestore) railRestore.addEventListener('click', () => restoreOriginalRoom());

  const catalogBtn = document.getElementById('btn-catalog');
  const catalogUI = window.CatalogUI ? window.CatalogUI.createCatalogUI({
    onFocusCat: function (catKey) {
      if (isDecorMode) setDecorMode(false);
      selectCatTarget(catKey);
      triggerAction('closeup');
    },
    onPlaceFurniture: function (itemId) {
      if (window.FurnitureDecoupler && window.FurnitureDecoupler.isRemovedNative && window.FurnitureDecoupler.isRemovedNative(itemId)) {
        setStatus('🚫 房间解耦已取消，原生家具不再提供');
        return;
      }
      if (!isDecorMode) setDecorMode(true);
      const b = room && room.bounds ? room.bounds : { minX: -3, maxX: 3, minZ: -3, maxZ: 3 };
      const added = decor.addItem(itemId, (b.minX + b.maxX) * 0.5, (b.minZ + b.maxZ) * 0.5, 0);
      decor.selectItem(added);
      decor.saveToStorage();
      if (colliderOn) rebuildColliderDebug();
      updateFloatBar();
      const entry = window.FurnitureDecoupler && window.FurnitureDecoupler.getEntry(itemId);
      setStatus('🛋️ 已从图鉴投放原版解耦家具「' + (entry ? entry.name : itemId) + '」');
    }
  }) : null;
  if (catalogBtn && catalogUI) {
    catalogBtn.addEventListener('click', function () {
      exitScoopMode(false); cancelHoldCat();
      if (room && window.OriginalGLBSplitter) window.OriginalGLBSplitter.splitRoom(room);
      catalogUI.open();
    });
  }

  window._openCatalog = function (catId) { if (room && window.OriginalGLBSplitter) window.OriginalGLBSplitter.splitRoom(room); if (catalogUI) catalogUI.open(catId); };
  window._selectCatalogItem = function (entryId) { return catalogUI ? catalogUI.openDetail(entryId) : null; };
  window._closeCatalog = function () { if (catalogUI) catalogUI.close(); };
  window._setDecorMode = function (on) { setDecorMode(!!on); };
  window._decoupleRoom = decoupleCurrentRoom;
  window._demolishAll = demolishAllCurrentRoom;
  window._restoreOriginalRoom = restoreOriginalRoom;
  window._placeDecorItem = function (itemId, wx, wz, rotY) {
    const added = decor.addItem(itemId, wx || 0, wz || 0, rotY || 0);
    decor.selectItem(added); decor.saveToStorage();
    if (colliderOn) rebuildColliderDebug(); updateFloatBar();
    return Boolean(added);
  };
  window._testDragItem = function (typeId, targetX, targetZ) {
    const found = decor.findItemsByType(typeId);
    if (!found || !found.length) return { ok: false, reason: 'not_found' };
    const rec = found[0];
    const before = { x: +rec.group.position.x.toFixed(2), z: +rec.group.position.z.toFixed(2) };
    decor.selectItem(rec);
    const moved = decor.moveSelectedTo(targetX, targetZ);
    decor.commitDragSelected(); decor.saveToStorage();
    return { ok: moved, before, after: { x: +rec.group.position.x.toFixed(2), z: +rec.group.position.z.toFixed(2) } };
  };
  window._testPerchAt = function (wx, wz) { return hpa && hpa.samplePerchAt ? hpa.samplePerchAt(wx, wz) : null; };
  window._getRenovationState = function () {
    return {
      roomId: room ? room.id : '',
      mode: (room && window.RoomRenovation) ? window.RoomRenovation.getSavedMode(room.id) : 'original',
      staticObstacleCount: room && room.staticObstacles ? room.staticObstacles.length : 0,
      decorItemCount: decor && decor.items ? decor.items.length : 0
    };
  };
  window._getCatalogSummary = function () { return window.FurnitureDecoupler ? window.FurnitureDecoupler.getSummary() : null; };
  window._getFloorGridStats = function () { return decor.getGridStats ? decor.getGridStats() : null; };


  // v10.2.0: 启动离线加载 IndexedDB 47 图相册数据，并暴露相册调试接口
  if (window.PhotoAlbumData && window.PhotoAlbumData.loadAll) {
    window.PhotoAlbumData.loadAll().then(function () {
      if (window.PhotoWallSystem && window.PhotoWallSystem.refreshAllInstances) {
        window.PhotoWallSystem.refreshAllInstances();
      }
    }).catch(function () {});
  }

  window._behaviorDebug = {
    cats: function () { return cats; },
    // v10.9.0 隐藏调试：恢复到告别前（不在 UI 暴露）
    resetMemories: function (noReload) { return window.FarewellFlow ? window.FarewellFlow.debugReset(!!noReload) : false; },
    farewellState: function () { return window.FarewellFlow ? window.FarewellFlow.getState() : null; },
    catKeys: function () { return cats.map((c) => c.key || c.name); },
    albumState: function () {
      const pw = decor && decor.findPhotoWall ? decor.findPhotoWall() : null;
      const ctrl = pw && pw.photoWallCtrl;
      return {
        memoryMode: isAlbumReadOnly(),
        page: ctrl && ctrl.getPage ? ctrl.getPage() : null,
        pages: ctrl && ctrl.getPageCount ? ctrl.getPageCount() : null,
        cards: ctrl ? ctrl.cards.length : 0,
        total: ctrl && ctrl.getTotal ? ctrl.getTotal() : null,
        firstPhoto: window.PhotoAlbumData ? window.PhotoAlbumData.getPhoto(0) : null
      };
    },
    room: function () { return room; },
    decor: function () { return decor; },
    camera: function () { return camera; },
    controls: function () { return controls; },
    poseCat: function (catIdx, mode, opts) {
      const c = cats[catIdx || 0];
      if (!c) return false;
      window._qaPauseAutoLife = true;
      clearCatTask(c);
      wanderPaths.delete(c);
      if (opts && typeof opts.mood === 'number' && c.state) c.state.mood = opts.mood;
      if (opts && typeof opts.x === 'number' && typeof opts.z === 'number') {
        const py = opts.y || 0.008;
        c.root.position.set(opts.x, py, opts.z);
        if (c.state && c.state.pos) c.state.pos.set(opts.x, py, opts.z);
        if (py > 0.15) perchedCats.set(c, { x: opts.x, y: py, z: opts.z, timer: 99 });
        else perchedCats.delete(c);
      }
      if (opts && typeof opts.yaw === 'number') {
        c.root.rotation.y = opts.yaw;
        if (c.state) c.state.facingYaw = opts.yaw;
      }
      c.setMode(mode, opts || {});
      return true;
    },
    focusCam: function (cx, cy, cz, tx, ty, tz) {
      camera.position.set(cx, cy, cz);
      controls.target.set(tx, ty, tz);
      controls.update();
    },
    addScratchBoard: function (x, z, rotY) {
      return decor.addItem('scratch_board', x, z, rotY || 0, true, true);
    },
    showBubble: function (catIdx, type, dur) { const c = cats[catIdx || 0]; if (c) showCatBubble(c, type || 'mischief', dur || 99); },
    setCatNeeds: function (catIdx, patch) {
      const c = cats[catIdx || 0];
      if (!c || !c.state || !patch) return null;
      Object.assign(c.state, patch);
      _lastHudKey = ''; _lastPanelKey = '';
      updateMoodHUD();
      return { name: c.name, mood: c.state.mood, craving: c.state.craving, toilet: c.state.toilet, sleepy: c.state.sleepy, play: c.state.play };
    },
    simulateRealLiftDrop: function (catIdx, furnType, offsetX, offsetZ) {
      const c = cats[catIdx || 0];
      if (!c || !decor || !decor.items) return { ok: false };
      const it = decor.items.find((x) => x && x.type === furnType);
      if (!it) return { ok: false };
      const ix = it.group.position.x, iz = it.group.position.z;
      const wx = ix + (offsetX || 0), wz = iz + (offsetZ || 0);
      const sr = c.scaleRatio || 1.0;
      clearCatTask(c); wanderPaths.delete(c); perchedCats.delete(c);
      holdState.active = true;
      holdState.lifted = true;
      holdState.cat = c;
      holdState.dropMode = 'floor';
      holdState.lastValidX = 0;
      holdState.lastValidZ = 0;
      c.root.position.set(wx, hpa.sampleHeight(wx, wz) + 0.72 * sr, wz);
      const isRedRing = !canDropCatAt(c, wx, wz);
      finishPointerUp({ clientX: 0, clientY: 0 });
      const tk = catTasks.get(c);
      return {
        isRedRing,
        holdLiftedAfter: holdState.lifted,
        taskKind: tk ? tk.kind : null,
        taskPhase: tk ? tk.phase : null,
        playerDirected: tk ? !!tk.playerDirected : false,
        itemX: ix, itemZ: iz,
        status: statusEl ? statusEl.textContent : ''
      };
    },
    dropCatOnTop: function (catIdx, furnType) {
      const c = cats[catIdx || 0];
      if (!c || !decor || !decor.items) return { ok: false };
      const it = decor.items.find((x) => x && x.type === furnType);
      if (!it) return { ok: false };
      const ix = it.group.position.x, iz = it.group.position.z;
      const snap = hpa.findNearestWalkable(ix, iz, 8) || { x: ix + 0.6, z: iz };
      clearCatTask(c); wanderPaths.delete(c); perchedCats.delete(c);
      c.root.position.set(snap.x, hpa.sampleHeight(snap.x, snap.z) + 0.008, snap.z);
      if (c.state && c.state.pos) c.state.pos.copy(c.root.position);
      const handled = handleCatDroppedNearFurniture(c, ix, iz);
      const tk = catTasks.get(c);
      return { handled, taskKind: tk ? tk.kind : null, itemX: ix, itemZ: iz, status: statusEl ? statusEl.textContent : '' };
    },
    getCatPosAndMode: function (catIdx) {
      const c = cats[catIdx || 0];
      const tk = catTasks.get(c);
      return {
        x: c.root.position.x, y: c.root.position.y, z: c.root.position.z,
        mode: c.state ? c.state.mode : null,
        phase: tk ? tk.phase : null,
        ix: tk ? tk.ix : null, iz: tk ? tk.iz : null
      };
    },
    dropCatNear: function (catIdx, furnType) {
      const c = cats[catIdx || 0];
      if (!c || !decor || !decor.items) return { ok: false, reason: 'no_cat' };
      const it = decor.items.find((x) => x && x.type === furnType);
      if (!it) return { ok: false, reason: 'no_furn' };
      const sr = Math.max(0.85, (c.root.scale.x || 1.25) / 1.25);
      const ix = it.group.position.x, iz = it.group.position.z;
      const sc = it.group.scale ? (it.group.scale.x || 1) : 1;
      const furnR = (typeof it.meta.r === 'number' ? it.meta.r : Math.max(it.meta.hx || 0.3, it.meta.hz || 0.3)) * sc;
      const near = hpa.findNearestWalkable(ix + furnR + 0.25 * sr, iz + 0.1 * sr, 4) || { x: ix + furnR + 0.25 * sr, z: iz };
      clearCatTask(c); wanderPaths.delete(c); perchedCats.delete(c);
      c.root.position.set(near.x, hpa.sampleHeight(near.x, near.z) + 0.008, near.z);
      if (c.state && c.state.pos) c.state.pos.copy(c.root.position);
      const handled = handleCatDroppedNearFurniture(c, near.x, near.z);
      const tk = catTasks.get(c);
      const bub = catBubbles.get(c);
      const wp = wanderPaths.get(c);
      return {
        handled,
        taskKind: tk ? tk.kind : null,
        fleeing: !!(wp && wp.speedBoost),
        bubble: bub ? bub.type : null,
        status: statusEl ? statusEl.textContent : ''
      };
    },
    scratchFurniture: function (catIdx) {
      const c = cats[catIdx || 0];
      return c ? assignFurnitureScratchTask(c) : false;
    },
    triggerBurp: function (catIdx) {
      const c = cats[catIdx || 0];
      if (!c) return false;
      window._qaPauseAutoLife = true;
      clearCatTask(c);
      c.setMode('burp', { duration: 1.0 });
      showCatBubble(c, 'burp', 8.0);
      return true;
    },
    startHandPet: function (catIdx) {
      const c = cats[catIdx || 0];
      if (!c) return false;
      window._qaPauseAutoLife = true;
      enterPetMode();
      return startSingleCatHandPet(c);
    },
    tapCatNormal: function (catIdx) {
      const c = cats[catIdx || 0];
      if (!c) return false;
      exitPetMode(false);
      hudCat = c;
      setPersonalityPanelOpen(true);
      showCatBubble(c, 'peek', 6.0);
      return true;
    }
  };

  window._photoWallDebug = {
    enter: function () {
      let pw = decor && decor.findPhotoWall ? decor.findPhotoWall() : null;
      const noPwRoom = room && (room.id === 'sakura' || room.id === 'apt_kitchen' || room.id === 'fuji_station' || room.id === 'fuji_shrine');
      if (!pw && decor && decor.addItem && !noPwRoom) {
        decor.addItem('photo_wall', 0, -4, 0, true, false);
        pw = decor.findPhotoWall();
      }
      if (pw && pw.photoWallCtrl) enterPhotoWallMode(pw.photoWallCtrl);
    },
    focusCard: function (idx, flip) { focusPhotoCard(idx, !!flip); },
    overview: function () { showPhotoWallOverview(); },
    exit: function () { exitPhotoWallMode(false); },
    openWallNote: function () { openWallNoteModal(); },
    saveWallNote: function (txt, author) {
      if (window.PhotoAlbumData && window.PhotoAlbumData.saveWallMessage) {
        window.PhotoAlbumData.saveWallMessage(txt, author);
        if (window.PhotoWallSystem) window.PhotoWallSystem.refreshAllInstances();
      }
    },
    state: function () {
      return {
        isPhotoWallMode,
        focusedPhotoIdx,
        cardCount: activePhotoWallCtrl ? activePhotoWallCtrl.cards.length : 0,
        isFlipped: (activePhotoWallCtrl && focusedPhotoIdx >= 0) ? activePhotoWallCtrl.isCardFlipped(focusedPhotoIdx) : false
      };
    },
    inspect: function () {
      const pw = decor && decor.findPhotoWall ? decor.findPhotoWall() : null;
      const hm = decor && decor.getPhotoWallHitMeshes ? decor.getPhotoWallHitMeshes() : [];
      return {
        roomId: window.__ACTIVE_ROOM || null,
        hasPW: !!pw,
        cards: pw && pw.photoWallCtrl ? pw.photoWallCtrl.cards.length : 0,
        hitCount: hm.length,
        hasNoteStrip: !!(pw && pw.photoWallCtrl && pw.photoWallCtrl.noteStripMeshes && pw.photoWallCtrl.noteStripMeshes.length)
      };
    },
    projectTarget: function (kind, idx) {
      const pw = decor && decor.findPhotoWall ? decor.findPhotoWall() : null;
      if (!pw || !pw.photoWallCtrl) return null;
      let obj = pw.group;
      if (kind === 'card' && pw.photoWallCtrl.cards[idx]) obj = pw.photoWallCtrl.cards[idx].frontMesh;
      else if (kind === 'noteStrip' && pw.photoWallCtrl.noteStripMeshes && pw.photoWallCtrl.noteStripMeshes[0]) obj = pw.photoWallCtrl.noteStripMeshes[0];
      obj.updateWorldMatrix(true, false);
      const box = new THREE.Box3().setFromObject(obj);
      const center = box.getCenter(new THREE.Vector3());
      const v = center.clone().project(camera);
      const rect = renderer.domElement.getBoundingClientRect();
      return {
        x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
        ndcZ: v.z
      };
    }
  };

  // ==================== 猫咪 3D 换装模块交互 ====================
  (function initOutfitUI() {
    if (!window.CatOutfits) return;
    const outfitBtn   = document.getElementById('btn-outfit');
    const outfitPanel = document.getElementById('outfit-panel');
    const outfitClose = document.getElementById('btn-outfit-close');
    const targetBadge = document.getElementById('outfit-target-badge');
    const outfitGrid  = document.getElementById('outfit-grid');
    if (outfitPanel) {
      ['wheel', 'touchstart', 'touchmove', 'pointerdown'].forEach(function (evName) {
        outfitPanel.addEventListener(evName, function (ev) { ev.stopPropagation(); }, { passive: true });
      });
    }
    if (outfitGrid && window.CatOutfits.CATALOG && window.CatOutfits.CATALOG.length) {
      outfitGrid.innerHTML = '';
      window.CatOutfits.CATALOG.forEach(function (item) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'outfit-card' + (item.id === 'none' ? ' active' : '');
        b.dataset.outfit = item.id;
        b.innerHTML =
          '<span class="outfit-ico">' + (item.icon || '👕') + '</span>' +
          '<span class="outfit-name">' + item.name + '</span>' +
          '<span class="outfit-desc">' + (item.desc || '') + '</span>';
        outfitGrid.appendChild(b);
      });
    }
    const outfitCards = outfitPanel ? outfitPanel.querySelectorAll('.outfit-card') : [];
    const mixBtn      = document.getElementById('btn-outfit-mix');
    const clearBtn    = document.getElementById('btn-outfit-clear');

    function getTargetCats() {
      if (selectedTarget && selectedTarget !== 'all' && catByKey[selectedTarget]) {
        return [catByKey[selectedTarget]];
      }
      return cats.slice();
    }

    function syncOutfitPanelUI() {
      if (!outfitPanel) return;
      const targets = getTargetCats();
      if (targetBadge) {
        targetBadge.textContent = targets.length === 1 ? ('当前：' + targets[0].name) : ('当前：全部' + targets.length + '只猫');
      }
      const curId = targets.length === 1
        ? window.CatOutfits.getOutfit(targets[0])
        : (targets.every(function (c) { return window.CatOutfits.getOutfit(c) === window.CatOutfits.getOutfit(targets[0]); })
            ? window.CatOutfits.getOutfit(targets[0]) : '');
      outfitCards.forEach(function (btn) {
        btn.classList.toggle('active', btn.dataset.outfit === curId);
      });
    }

    function applyOutfitToTarget(outfitId) {
      const targets = getTargetCats();
      targets.forEach(function (c) { window.CatOutfits.setOutfit(c, outfitId); });
      syncOutfitPanelUI();
      if (typeof showToast === 'function') {
        const meta = window.CatOutfits.CATALOG.find(function (o) { return o.id === outfitId; });
        const who = targets.length === 1 ? targets[0].name : '所有猫猫';
        showToast(outfitId === 'none'
          ? ('🐱 ' + who + '已换回原装啦')
          : ((meta ? meta.icon + ' ' : '👕 ') + who + '穿上了' + (meta ? meta.name : outfitId) + '！'));
      }
    }

    if (outfitBtn && outfitPanel) {
      outfitBtn.addEventListener('click', function () {
        const opening = outfitPanel.classList.contains('hidden');
        outfitPanel.classList.toggle('hidden', !opening);
        outfitBtn.classList.toggle('active', opening);
        if (opening) syncOutfitPanelUI();
      });
    }
    if (outfitClose && outfitPanel) {
      outfitClose.addEventListener('click', function () {
        outfitPanel.classList.add('hidden');
        if (outfitBtn) outfitBtn.classList.remove('active');
      });
    }
    outfitCards.forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyOutfitToTarget(btn.dataset.outfit || 'none');
      });
    });
    if (mixBtn) {
      mixBtn.addEventListener('click', function () {
        const pool = window.CatOutfits.CATALOG.filter(function (o) { return o.id !== 'none'; }).map(function (o) { return o.id; });
        // Fisher-Yates shuffle so 4 cats wear 4 distinct random outfits each click
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
        }
        cats.forEach(function (c, idx) {
          window.CatOutfits.setOutfit(c, pool[idx % pool.length]);
        });
        syncOutfitPanelUI();
        if (typeof showToast === 'function') showToast('✨ 四只小猫已随机换上 4 套不同时装！');
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        cats.forEach(function (c) { window.CatOutfits.setOutfit(c, 'none'); });
        syncOutfitPanelUI();
        if (typeof showToast === 'function') showToast('🐱 所有猫猫都换回原装啦');
      });
    }
    // 顶部切猫栏切换时同步更新换装面板标题
    document.querySelectorAll('.cat-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        setTimeout(syncOutfitPanelUI, 30);
      });
    });

    // 调试与多角度展示辅助接口
    window._catOutfitDebug = {
      set: function (catKey, outfitId) {
        if (catKey === 'all') {
          cats.forEach(function (c) { window.CatOutfits.setOutfit(c, outfitId); });
        } else if (catByKey[catKey]) {
          window.CatOutfits.setOutfit(catByKey[catKey], outfitId);
        }
        syncOutfitPanelUI();
      },
      focusCat: function (catKey, yawOffset, pitchRad, dist) {
        const c = catByKey[catKey] || cats[0];
        if (!c || !c.catRoot) return null;
        // 取消自动平移动画
        camGlide = null;
        const p = c.catRoot.position;
        const yaw = c.catRoot.rotation.y + (yawOffset || 0);
        const d = dist || 0.92;
        const pitch = pitchRad != null ? pitchRad : 0.24;
        const ty = p.y + 0.30 * c.scale;
        controls.target.set(p.x, ty, p.z);
        camera.position.set(
          p.x + Math.sin(yaw) * Math.cos(pitch) * d,
          ty + Math.sin(pitch) * d,
          p.z + Math.cos(yaw) * Math.cos(pitch) * d
        );
        controls.update();
        return { name: c.name, pos: [p.x, p.y, p.z], yaw: c.catRoot.rotation.y };
      },
      triggerDizzy: function (catKey, durSec) {
        const c = catByKey[catKey] || cats[0];
        if (c && window.CatOutfits && window.CatOutfits.triggerDizzy) {
          window.CatOutfits.triggerDizzy(c, durSec || 4.2);
          showCatBubble(c, 'dizzy', durSec || 4.2);
        }
      },
      freezePose: function (catKey) {
        const c = catByKey[catKey] || cats[0];
        if (!c || !c.state) return;
        c.state.mode = 'idle';
        c.state.targetPos = null;
      }
    };
  })();

  // 进入房间时的场景提示卡（v12.1: 全 11 间房与 Unity 100% 同步）
  const ROOM_INTRO_TEXTS = {
    xmas_duplex: { title: '圣诞双层小屋', sub: '欢迎回来，坤坤，2026 年圣诞快乐！这是送给你的圣诞礼物。' },
    christmas:   { title: '圣诞阁楼',     sub: '壁炉噼啪作响，暖光里藏着整个冬天的温柔。' },
    bruno:       { title: 'Bruno 暖光房', sub: '以前我总希望，我们两个买的小房子的客厅就是这个样子，可以一起打游戏。' },
    at:          { title: 'AT 互动卧室',  sub: '这是我曾经幻想跟你一起住的房间。' },
    sakura:      { title: '樱花庭院',     sub: '你一直说你想要一个退休后的小院子，所以我把它做了出来。' },
    sooah:       { title: 'Sooah 紫房',   sub: '我觉得紫色很适合你，比想象中还好看，所以把它做出来送给你。' },
    ivan:        { title: '08 紫夜卧',    sub: '欢迎来到我梦想中的电竞房。' },
    apt_living:  { title: '阳光公寓客厅', sub: '午后的阳光铺满整间客厅，四只小猫正懒洋洋地巡逻。' },
    gpt6:        { title: '软陶书房',     sub: '软陶书房很安静，很适合你学习。' },
    apt_kitchen: { title: '阳光公寓厨房', sub: '你做饭很好吃，我也很爱吃，谢谢你' },
    anuj:        { title: '13 暖橘屋',    sub: '橘色灯光裹着小小的房间，陪着四只小猫慢慢消磨夜晚。' },
    fuji_station: { title: '富士山樱花站', sub: '开往春天的小火车停满樱花，四只小猫在站台边等下一班车。' },
    fuji_shrine:  { title: '樱花神社',    sub: '穿过鸟居与石灯笼，替四只小猫在樱花树下许一个愿望。' }
  };
  let roomIntroTimer = null;
  function hideRoomIntro() {
    const el = document.getElementById('room-intro');
    if (!el) return;
    el.classList.remove('show');
    clearTimeout(roomIntroTimer);
  }
  function showRoomIntroTitle(roomId) {
    const info = ROOM_INTRO_TEXTS[roomId];
    if (!info) return;
    let el = document.getElementById('room-intro');
    if (!el) {
      el = document.createElement('div');
      el.id = 'room-intro';
      el.className = 'room-intro';
      el.innerHTML = '<div class="room-intro-card">' +
        '<div class="room-intro-title"></div>' +
        '<div class="room-intro-line"></div>' +
        '<div class="room-intro-sub"></div>' +
        '<div class="room-intro-hint">轻点任意处继续</div>' +
        '</div>';
      document.body.appendChild(el);
      el.addEventListener('click', hideRoomIntro);
    }
    el.querySelector('.room-intro-title').textContent = info.title;
    el.querySelector('.room-intro-sub').textContent = info.sub;
    el.classList.add('show');
    clearTimeout(roomIntroTimer);
    roomIntroTimer = setTimeout(hideRoomIntro, 4800);
  }

  // 启动顺序：先展示「呼噜喵语馆」首页 → 点击【进入】→ 佩戴耳机提示 → 再开始加载 3D 房间
  function bootCatCafe() {
    switchToRoom('xmas_duplex', true);
    animate();
    if (window.MusicManager) {
      try { window.MusicManager.startCafe(); } catch (e) {}
    }
  }
  if (window.FarewellFlow && typeof window.FarewellFlow.showWelcome === 'function') {
    window.FarewellFlow.showWelcome(bootCatCafe);
  } else {
    bootCatCafe();
  }

  // v12.2: 顶栏新增「🏠 主页」按钮，随时返回标题封面（进入页面）
  const homeBtnEl = document.getElementById('btn-home');
  if (homeBtnEl) {
    homeBtnEl.addEventListener('click', function (e) {
      e.stopPropagation();
      if (isDecorMode) setDecorMode(false);
      if (isPhotoWallMode) exitPhotoWallMode(false);
      if (typeof setPersonalityPanelOpen === 'function') setPersonalityPanelOpen(false);
      const op = document.getElementById('outfit-panel');
      if (op) op.classList.add('hidden');
      if (window.FarewellFlow && typeof window.FarewellFlow.showHomeCover === 'function') {
        window.FarewellFlow.showHomeCover(function () {
          if (window.MusicManager && window.MusicManager.finishFarewellEnter) {
            try { window.MusicManager.finishFarewellEnter(); } catch (err) {}
          }
        });
      }
    });
  }
})();
