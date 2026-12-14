/**
 * 四猫多场景互动小屋 · 手机竖屏主控 v9.0
 * - 全量集成 6 大真实开源 3D 场景：
 *   Top 1: bruno (Bruno Simon 暖光工作室)
 *   Top 2: at (AT010303 暖木红白互动卧室)
 *   Top 3: gpt6 (GPT-6 软陶治愈书房)
 *   Top 4: apt_living + apt_kitchen (阳光公寓客厅 & 厨房)
 *   基线:  sooah (Sooah 1:1 疏朗大间距紫房)
 * - 完整保留四猫骨骼交互 + Cozy Room 触屏装修 + 双层猫砂盆闭环 + 昼夜切换
 */
(function () {
  'use strict';

  const container   = document.getElementById('canvas-container');
  const loadOverlay = document.getElementById('loading-overlay');
  const loadSub     = document.getElementById('load-sub');
  const statusEl    = document.getElementById('status-text');
  const decorBtn    = document.getElementById('btn-decor');
  const furBtn      = document.getElementById('btn-fur');
  const colliderBtn = document.getElementById('btn-collider');
  const dayNightBtn = document.getElementById('btn-daynight');
  const playDock    = document.getElementById('play-dock');
  const decorDrawer = document.getElementById('decor-drawer');
  const decorSide   = document.getElementById('decor-side-rail');
  const floatBar    = document.getElementById('item-float-bar');
  const decorCards  = document.getElementById('decor-cards');
  const actionButtons = document.querySelectorAll('[data-action]');
  const catTabs       = document.querySelectorAll('.cat-tab');
  const roomTabs      = document.querySelectorAll('.room-tab');

  function setStatus(msg) { if (statusEl) statusEl.textContent = msg; }

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#201926');

  const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.05, 160);
  let DEFAULT_CAM = new THREE.Vector3(16.0, 12.2, 16.5);
  let DEFAULT_TGT = new THREE.Vector3(0.2, 1.4, -0.3);
  camera.position.copy(DEFAULT_CAM);

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 1.0;
  controls.maxDistance = 72.0;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minPolarAngle = 0.12;
  controls.target.copy(DEFAULT_TGT);
  controls.update();

  // 光照（供四只小猫、动态 PBR 房间与可摆放家具受光）
  const hemiLight = new THREE.HemisphereLight(0xfff4ea, 0x7a6882, 0.78);
  scene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight(0xfff2e4, 0.92);
  sunLight.position.set(6.0, 11.0, 7.5);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 1024;
  sunLight.shadow.mapSize.height = 1024;
  sunLight.shadow.camera.left = -7; sunLight.shadow.camera.right = 7;
  sunLight.shadow.camera.top = 7;  sunLight.shadow.camera.bottom = -7;
  scene.add(sunLight);
  const purpleFill = new THREE.PointLight(0xd48cff, 0.25, 16);
  purpleFill.position.set(-1.5, 3.2, -1.0);
  scene.add(purpleFill);
  const lights = { hemi: hemiLight, sun: sunLight, purple: purpleFill };

  // 多场景管理器
  const roomMgr = window.RoomManager.createManager(scene, lights);
  let room = {
    id: 'bruno',
    name: 'Bruno 暖光工作室',
    obstacles: [],
    staticObstacles: [],
    bounds: { minX: -4.2, maxX: 4.2, minZ: -4.2, maxZ: 4.2 },
    floorPlane: null,
    update: function () {},
    setDayNight: function () {}
  };

  // 可自由装修系统（先创建空壳，切换房间时由 switchRoom 绑定）
  const decor = window.DecorSystem.createDecorSystem(scene, null);

  // 四只独立小猫（保持原有 18 骨骼解剖拓扑与 1.25:0.95 经典体型比）
  const qiqi = window.RiggedCatController.createRiggedCat(scene, {
    name: '七七', bowlLabel: '七七', scale: 1.25,
    startPos: { x: -0.6, z: -0.5 }, startYaw: 0.52
  });
  const naiyou = window.RiggedCatController.createRiggedCat(scene, {
    name: '奶油', bowlLabel: '奶油', scale: 1.25,
    skin: window.NAIYOU_SKIN_DATA || null,
    startPos: { x:  1.1, z: -1.1 }, startYaw: 0.36
  });
  const coco = window.RiggedCatController.createRiggedCat(scene, {
    name: 'coco', bowlLabel: 'coco', scale: 1.25,
    skin: window.COCO_SKIN_DATA || null,
    startPos: { x:  1.2, z:  1.2 }, startYaw: 0.25
  });
  const mashu = window.RiggedCatController.createRiggedCat(scene, {
    name: '麻薯', bowlLabel: '麻薯', scale: 0.95,
    skin: window.MASHU_SKIN_DATA || null,
    startPos: { x: -0.5, z:  1.4 }, startYaw: 0.45
  });

  const cats = [qiqi, naiyou, coco, mashu];
  const catByKey = { qiqi, naiyou, coco, mashu };
  let colliderDebug = null;

  let selectedTarget = 'all';
  let hudCat = mashu;
  let camGlide = null;
  let isCloseup = false;
  let isDecorMode = false;
  let isNight = false;
  let furOn = true;
  let colliderOn = false;
  let litterTask = null;

  function clampCamPos(pos) {
    return new THREE.Vector3(
      THREE.MathUtils.clamp(pos.x, -52.0, 62.0),
      THREE.MathUtils.clamp(pos.y, 0.35, 46.0),
      THREE.MathUtils.clamp(pos.z, -52.0, 62.0)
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
  function getTargetLabel() { return catByKey[selectedTarget] ? catByKey[selectedTarget].name : '七七、奶油、coco 和麻薯'; }

  function updateDefaultCameraForRoom(r) {
    const isPortrait = window.innerHeight >= window.innerWidth;
    DEFAULT_CAM = (isPortrait ? r.camPortrait : r.camLandscape)
      ? (isPortrait ? r.camPortrait.clone() : r.camLandscape.clone())
      : new THREE.Vector3(16.0, 12.2, 16.5);
    DEFAULT_TGT = r.target ? r.target.clone() : new THREE.Vector3(0.0, 1.2, 0.0);
  }

  function placeCatsForRoom(r) {
    const scales = r.catScale || [1.25, 0.95];
    const spawns = r.spawns || [
      { x: -0.6, z: -0.5 }, { x: 1.1, z: -1.1 },
      { x:  1.2, z:  1.2 }, { x: -0.5, z:  1.4 }
    ];
    const yaws = [0.52, 0.36, 0.25, 0.45];
    cats.forEach((c, idx) => {
      const s = idx === 3 ? scales[1] : scales[0];
      const sp = spawns[idx] || spawns[0];
      c.scale = s;
      c.scaleRatio = s / 1.25;
      c.root.scale.setScalar(s);
      c.root.position.set(sp.x, 0.008, sp.z);
      c.root.rotation.y = yaws[idx];
      if (c.state) {
        if (c.state.pos && c.state.pos.set) c.state.pos.set(sp.x, 0.008, sp.z);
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

  async function switchToRoom(roomId, instantCam) {
    if (roomMgr.isSwitching()) return;
    if (isDecorMode) setDecorMode(false);
    litterTask = null;

    roomTabs.forEach((t) => t.classList.toggle('active', t.getAttribute('data-room') === roomId));
    setStatus('⏳ 正在离线解压并切换场景...');

    try {
      const built = await roomMgr.switchRoom(roomId, isNight);
      if (!built) return;
      room = built;

      updateDefaultCameraForRoom(room);
      decor.switchRoom(room, room.id, room.defaultDecor);
      decor.setNightMode(isNight);
      placeCatsForRoom(room);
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

      if (loadOverlay && !loadOverlay.classList.contains('fade-out')) {
        loadOverlay.classList.add('fade-out');
        setTimeout(() => { if (loadOverlay && loadOverlay.parentNode) loadOverlay.style.display = 'none'; }, 420);
      }
      setStatus('🐾 已进入「' + (room.name || roomId) + '」· 四只小猫已就位！');
      window.__V90_READY = true;
      window.__ACTIVE_ROOM = room.id;
    } catch (err) {
      console.error('Switch room failed:', err);
      if (loadSub) loadSub.textContent = '场景加载失败：' + (err && err.message ? err.message : err);
      setStatus('⚠️ 场景切换失败：' + (err && err.message ? err.message : err));
    }
  }

  // 暴露给自动化测试脚本快速验证 6 场景
  window._switchRoom = function (roomId) { return switchToRoom(roomId, true); };
  window._setCamera = function (cx, cy, cz, tx, ty, tz) {
    camGlide = null;
    camera.position.set(cx, cy, cz);
    controls.target.set(tx, ty, tz);
    controls.update();
  };
  window._getCatPositions = function () {
    return cats.map((c) => ({ name: c.name, x: +c.root.position.x.toFixed(3), z: +c.root.position.z.toFixed(3), mode: c.state.mode }));
  };
  window._setNightMode = function (night) {
    isNight = !!night;
    if (room && room.setDayNight) room.setDayNight(isNight);
    decor.setNightMode(isNight);
    if (dayNightBtn) dayNightBtn.textContent = isNight ? '🌙' : '☀️';
  };

  roomTabs.forEach((tab) => {
    tab.addEventListener('click', function () {
      const rid = tab.getAttribute('data-room');
      if (rid && rid !== roomMgr.getActiveId()) switchToRoom(rid, false);
    });
  });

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
      glideCameraTo(clampCamPos(new THREE.Vector3(
        fp.x + Math.sin(yaw + 0.25) * dist,
        Math.max(0.62, fp.y + 0.45 * sr),
        fp.z + Math.cos(yaw + 0.25) * dist
      )), fp, 0.6);
      setStatus('已选中「' + c.name + '」，下方动作将单独控制它～');
    } else {
      glideCameraTo(DEFAULT_CAM, DEFAULT_TGT, 0.65);
      setStatus('🐾 已切回「' + (room.name || '全景视角') + '」');
    }
  }
  catTabs.forEach((tab) => {
    tab.addEventListener('click', function () {
      if (isDecorMode) setDecorMode(false);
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
    decor.CATALOG.filter((it) => currentDecorCat === 'all' || it.cat === currentDecorCat).forEach((item) => {
      const btn = document.createElement('button');
      btn.className = 'decor-card';
      btn.innerHTML = '<span class="dc-ico">' + item.icon + '</span><span class="dc-name">' + item.name + '</span>';
      btn.addEventListener('click', function () {
        const b = room.bounds || { minX: -2, maxX: 2, minZ: -2, maxZ: 2 };
        const cx = (b.minX + b.maxX) * 0.5 + (Math.random() - 0.5) * 1.4;
        const cz = (b.minZ + b.maxZ) * 0.5 + (Math.random() - 0.5) * 1.4;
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
    if (decorBtn) decorBtn.classList.toggle('active', isDecorMode);
    if (playDock) playDock.classList.toggle('hidden', isDecorMode);
    if (decorDrawer) decorDrawer.classList.toggle('hidden', !isDecorMode);
    if (decorSide) decorSide.classList.toggle('hidden', !isDecorMode);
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

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let isDraggingItem = false;
  function getNDC(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    pointer.x = ((cx - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((cy - rect.top) / rect.height) * 2 + 1;
  }
  renderer.domElement.addEventListener('pointerdown', function (e) {
    if (!isDecorMode) return;
    getNDC(e);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(decor.getPickableMeshes(), false);
    if (hits.length) {
      const picked = decor.pickItemByMesh(hits[0].object);
      if (picked) { decor.selectItem(picked); isDraggingItem = true; controls.enabled = false; updateFloatBar(); }
    }
  });
  window.addEventListener('pointermove', function (e) {
    if (!isDecorMode || !isDraggingItem || !decor.getSelected() || !room.floorPlane) return;
    getNDC(e);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObject(room.floorPlane, false);
    if (hit.length) { decor.moveSelectedTo(hit[0].point.x, hit[0].point.z); updateFloatBar(); }
  });
  window.addEventListener('pointerup', function () {
    if (isDraggingItem) { isDraggingItem = false; controls.enabled = true; decor.saveToStorage(); if (colliderOn) rebuildColliderDebug(); }
  });

  // === 双层猫砂盆闭环 ===
  function startLitterFlow() {
    let box = decor.findLitterBox();
    if (!box) {
      const b = room.bounds || { minX: -2, maxX: 2, minZ: -2, maxZ: 2 };
      box = decor.addItem('litter_box', b.maxX * 0.6, b.maxZ * 0.6, -Math.PI / 2, true);
      decor.saveToStorage();
    }
    const targetCat = catByKey[selectedTarget] || mashu;
    hudCat = targetCat;
    const bx = box.group.position.x, bz = box.group.position.z;
    targetCat.setMode('walk');
    litterTask = { cat: targetCat, box, phase: 'approach', timer: 0, bx, bz };
    glideCameraTo(clampCamPos(new THREE.Vector3(bx + 1.85, 1.55, bz + 1.95)), new THREE.Vector3(bx, 0.25, bz), 0.7);
    setStatus('🚽 ' + targetCat.name + ' 憋不住啦，正小跑去双层猫砂盆上厕所～');
  }

  function updateLitterTask(dt) {
    if (!litterTask) return;
    const t = litterTask, c = t.cat, ctrl = t.box.litterCtrl;
    if (!ctrl) { litterTask = null; return; }
    const cx = c.root.position.x, cz = c.root.position.z;
    if (t.phase === 'approach') {
      const dx = t.bx - cx, dz = t.bz - cz, dist = Math.hypot(dx, dz);
      if (dist < 0.16) {
        c.root.position.x = t.bx; c.root.position.z = t.bz;
        t.phase = 'squat'; t.timer = 0; c.setMode('sleep');
        setStatus('🚽 ' + c.name + ' 正在砂盆里认真蹲姿拉臭臭...');
      } else {
        const step = Math.min(dist, 1.15 * dt);
        c.root.position.x += (dx / dist) * step;
        c.root.position.z += (dz / dist) * step;
        c.root.rotation.y = Math.atan2(dx, dz);
      }
    } else if (t.phase === 'squat') {
      t.timer += dt;
      if (t.timer > 1.3 && ctrl.state === 'clean') { ctrl.state = 'pooped'; ctrl.poopGroup.visible = true; }
      if (t.timer >= 2.2) { t.phase = 'bury'; t.timer = 0; c.setMode('scratch'); setStatus('🐾 ' + c.name + ' 拉完啦！正在前爪疯狂刨猫砂埋臭臭～'); }
    } else if (t.phase === 'bury') {
      t.timer += dt;
      if (Math.random() < dt * 7.5) ctrl.spawnSandBurst();
      ctrl.mound.visible = true;
      const p = Math.min(1, t.timer / 2.3);
      ctrl.mound.scale.set(0.5 + 0.5 * p, 0.12 + 0.45 * p, 0.5 + 0.5 * p);
      if (p > 0.65) ctrl.poopGroup.visible = false;
      if (t.timer >= 2.4) { ctrl.state = 'buried'; ctrl.dirtyBadge.visible = true; t.phase = 'exit'; t.timer = 0; c.setMode('walk'); }
    } else if (t.phase === 'exit') {
      t.timer += dt;
      c.root.position.x -= 0.50 * dt; c.root.position.z += 0.20 * dt;
      if (t.timer >= 1.1) { c.setMode('idle'); litterTask = null; setStatus('💩 ' + c.name + ' 上完厕所埋好砂啦！快点「🧹 铲屎」清理吧～'); }
    }
  }

  function setActiveBtn(action) {
    actionButtons.forEach((b) => b.classList.toggle('active', b.getAttribute('data-action') === action));
  }
  actionButtons.forEach((btn) => {
    btn.addEventListener('click', function () {
      const action = btn.getAttribute('data-action');
      if (isDecorMode) setDecorMode(false);
      if (action === 'litter') { setActiveBtn('litter'); startLitterFlow(); return; }
      if (action === 'scoop') {
        const n = decor.scoopAllLitter();
        if (n > 0) {
          cats.forEach((c) => { c.state.mood = Math.min(100, c.state.mood + 12); });
          setStatus('🧹 铲屎完成！双层猫砂盆恢复洁净，四只小猫心情 +12 ✨');
        } else {
          setStatus('✨ 猫砂盆现在干干净净的，不需要铲屎哦～');
        }
        return;
      }
      if (action === 'closeup') {
        isCloseup = !isCloseup;
        btn.classList.toggle('active', isCloseup);
        if (isCloseup) {
          const c = catByKey[selectedTarget] || hudCat;
          const fp = c.getFocusPoint();
          const sr = c.scaleRatio || 1.0;
          const yaw = (c.root && typeof c.root.rotation.y === 'number') ? c.root.rotation.y : c.state.facingYaw;
          const dist = 1.05 * sr;
          glideCameraTo(clampCamPos(new THREE.Vector3(
            fp.x + Math.sin(yaw + 0.16) * dist,
            Math.max(0.35, fp.y + 0.12 * sr),
            fp.z + Math.cos(yaw + 0.16) * dist
          )), new THREE.Vector3(fp.x, fp.y + 0.04 * sr, fp.z), 0.58);
          setStatus('🔍 已拉近「' + c.name + '」正脸特写');
        } else {
          selectCatTarget(selectedTarget);
        }
        return;
      }
      const targets = getActiveCats();
      targets.forEach((c) => c.setMode(action, { obstacles: room.obstacles || [], bounds: room.bounds || null, cameraPos: camera.position, allCats: cats }));
      setActiveBtn(action);
      const who = getTargetLabel();
      const map = {
        eat: '🐟 ' + who + ' 正在埋头干饭中～',
        sleep: '😴 ' + who + ' 揣好小手手蜷成一团打盹中...',
        scratch: '🧶 ' + who + ' 正在欢快地挠爪爪～',
        groom: '👅 ' + who + ' 正在认真舔爪洗脸',
        pet: '🖐️ 摸摸 ' + who + ' 的小脑袋，发出咕噜咕噜声～',
        walk: '🐾 ' + who + ' 正在「' + (room.name || '小屋') + '」自由散步～'
      };
      if (map[action]) setStatus(map[action]);
    });
  });

  const moodEmojiEl = document.getElementById('mood-emoji');
  const moodLabelEl = document.getElementById('mood-label');
  const moodValEl   = document.getElementById('mood-val');
  const moodFillEl  = document.getElementById('mood-fill');
  function updateMoodHUD() {
    if (!hudCat || !moodValEl) return;
    const m = Math.round(hudCat.state.mood);
    moodValEl.textContent = String(m);
    if (moodFillEl) moodFillEl.style.width = m + '%';
    if (moodEmojiEl) moodEmojiEl.textContent = m >= 80 ? '😻' : m >= 55 ? '😊' : '😺';
    if (moodLabelEl) moodLabelEl.textContent = hudCat.name + ' · ' + (m >= 80 ? '超级开心' : m >= 55 ? '放松惬意' : '有点嘴馋');
  }

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    updateDefaultCameraForRoom(room);
  });

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.getElapsedTime();

    if (room && room.update) room.update(dt, elapsed, lights);

    if (camGlide) {
      camGlide.t += dt;
      const p = Math.min(1, camGlide.t / camGlide.dur);
      const ease = 1 - Math.pow(1 - p, 3);
      camera.position.lerpVectors(camGlide.startCam, camGlide.endCam, ease);
      controls.target.lerpVectors(camGlide.startTarget, camGlide.endTarget, ease);
      if (p >= 1) camGlide = null;
    }

    updateLitterTask(dt);
    decor.update(dt, elapsed);
    for (let i = 0; i < cats.length; i++) {
      cats[i].update(dt, elapsed, room.obstacles || [], camera.position, cats, room.bounds || null);
    }
    if (colliderOn && colliderDebug) colliderDebug.update(cats);
    if (isDecorMode && decor.getSelected()) updateFloatBar();
    updateMoodHUD();
    controls.update();
    renderer.render(scene, camera);
  }

  // 启动默认进入 Top 1: Bruno 暖光工作室
  switchToRoom('bruno', true);
  animate();
})();
