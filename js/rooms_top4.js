/**
 * Top 1 ~ Top 4 开源 3D 场景适配器集合（v9.0）
 * - Top 1: bruno       (brunosimon/my-room-in-3d)
 * - Top 2: at          (AT010303/Room_Portfolio)
 * - Top 3: gpt6        (magicyan418/3D-ROOM-TEST)
 * - Top 4: apt_living  (louisedesadeleer/build-your-own-apartment 客厅)
 * - Top 4: apt_kitchen (louisedesadeleer/build-your-own-apartment 厨房)
 */
window.Top4Rooms = (function () {
  'use strict';

  function createFloorPlane(scene, size) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size || 24, size || 24),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.001;
    scene.add(m);
    return m;
  }

  function createCoffeeSteamMaterial() {
    const vs = 'varying vec2 vUv; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vUv = uv; }';
    const fs = `
      uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.0 - 2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
      }
      void main() {
        vec2 uv = vec2(vUv.x * 2.2, vUv.y * 3.0 - uTime * 0.45);
        float n = noise(uv * 2.0) * 0.65 + noise(uv * 4.5) * 0.35;
        float alpha = smoothstep(0.35, 0.8, n);
        alpha *= smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
        alpha *= smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
        gl_FragColor = vec4(1.0, 0.96, 0.92, alpha * 0.42);
      }
    `;
    return new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: vs, fragmentShader: fs,
      transparent: true, depthWrite: false, side: THREE.DoubleSide
    });
  }

  // =========================================================================
  // Top 1: brunosimon/my-room-in-3d
  // =========================================================================
  async function buildBruno(scene) {
    const pack = window.PACK_BRUNO;
    const group = new THREE.Group();
    scene.add(group);
    const floorPlane = createFloorPlane(scene, 20);

    const dayTex = window.RoomManager.loadDataTexture(pack.tex.day, false);
    const nightTex = window.RoomManager.loadDataTexture(pack.tex.night, false);
    const lightTex = window.RoomManager.loadDataTexture(pack.tex.lightMap, false);

    const bakedMat = window.RoomManager.createBakedLightMapMaterial({
      day: dayTex, night: nightTex, lightMap: lightTex,
      rColor: '#ff115e', rStrength: 1.45,
      gColor: '#ff6700', gStrength: 1.25,
      bColor: '#0082ff', bStrength: 1.35
    });

    const [roomG, chairG, steamG, elgatoG, ledsG, loupeG, pcG, macG] = await Promise.all([
      window.RoomManager.parseGzipGlb(pack.glbs.room),
      window.RoomManager.parseGzipGlb(pack.glbs.chair),
      window.RoomManager.parseGzipGlb(pack.glbs.steam),
      window.RoomManager.parseGzipGlb(pack.glbs.elgato),
      window.RoomManager.parseGzipGlb(pack.glbs.leds),
      window.RoomManager.parseGzipGlb(pack.glbs.loupedeck),
      window.RoomManager.parseGzipGlb(pack.glbs.pcscreen),
      window.RoomManager.parseGzipGlb(pack.glbs.macscreen)
    ]);

    roomG.scene.traverse((c) => { if (c.isMesh) c.material = bakedMat; });
    chairG.scene.traverse((c) => { if (c.isMesh) c.material = bakedMat; });
    const steamMat = createCoffeeSteamMaterial();
    steamG.scene.traverse((c) => { if (c.isMesh) c.material = steamMat; });
    const elgatoMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    elgatoG.scene.traverse((c) => { if (c.isMesh) c.material = elgatoMat; });

    const ledColors = [0x196aff, 0xff0000, 0xff5d00, 0x7db81b];
    let li = 0;
    const ledMeshes = [];
    ledsG.scene.traverse((c) => {
      if (c.isMesh) {
        c.material = new THREE.MeshBasicMaterial({ color: ledColors[li++ % 4], transparent: true, opacity: 0.9 });
        ledMeshes.push(c);
      }
    });
    const loupeColors = [0xff55aa, 0x55ddff, 0xffaa33, 0x88ff66];
    let bi = 0;
    loupeG.scene.traverse((c) => {
      if (c.isMesh) c.material = new THREE.MeshBasicMaterial({ color: loupeColors[bi++ % 4] });
    });

    const pcTex = window.RoomManager.createDynamicScreenTex('Bruno × Cat House', '🐾 四猫暖光工作室', '#2b1055', '#ff115e');
    const macTex = window.RoomManager.createDynamicScreenTex('Three.js v9.0', '七七 · 奶油 · coco · 麻薯', '#0f2027', '#2c5364');
    pcG.scene.traverse((c) => { if (c.isMesh) c.material = new THREE.MeshBasicMaterial({ map: pcTex }); });
    macG.scene.traverse((c) => { if (c.isMesh) c.material = new THREE.MeshBasicMaterial({ map: macTex }); });

    group.add(roomG.scene, chairG.scene, steamG.scene, elgatoG.scene, ledsG.scene, loupeG.scene, pcG.scene, macG.scene);
    const brunoChairPivot = window.RoomManager.createCenterPivotY(chairG.scene);

    // 精确对齐地面到 y=0（roomModel 地板面位于 y ≈ 0.0）
    let targetNight = 0.0, curNight = -1.0;
    const dayBg = new THREE.Color('#201926'), nightBg = new THREE.Color('#09070f');

    const staticObstacles = [
      { type: 'box',    name: '电脑长书桌', minX: -4.2, maxX: 3.4, minZ: -5.2, maxZ: -3.1, x: -0.4, z: -4.15, r: 2.2 },
      { type: 'circle', name: '电竞椅',     x:  0.8, z: -1.6, r: 0.82 },
      { type: 'box',    name: '大沙发',     minX: -3.2, maxX: -0.3, minZ: -0.5, maxZ: 3.2, x: -1.75, z: 1.35, r: 1.6 },
      { type: 'box',    name: '白色茶几',   minX:  0.2, maxX:  2.2, minZ:  0.1, maxZ: 2.1, x:  1.2,  z: 1.1,  r: 1.0 },
      { type: 'box',    name: '电视柜',     minX:  3.6, maxX:  5.2, minZ: -2.8, maxZ: 2.5, x:  4.4,  z: -0.15, r: 1.5 }
    ];

    return {
      id: 'bruno',
      name: 'Top 1 · Bruno 赛博暖光房',
      rootGroup: group,
      floorPlane,
      obstacles: staticObstacles.slice(),
      staticObstacles,
      bounds: { minX: -4.0, maxX: 4.3, minZ: -4.2, maxZ: 3.8 },
      camPortrait: new THREE.Vector3(-20.5, 15.2, 20.5),
      camLandscape: new THREE.Vector3(-14.5, 11.0, 14.5),
      target: new THREE.Vector3(0.3, 1.8, -0.3),
      catScale: [2.85, 2.18],
      spawns: [
        { x: -0.5, z: -1.6 }, { x: 2.4, z: -1.8 },
        { x:  2.5, z:  2.5 }, { x: -0.2, z:  2.8 }
      ],
      defaultDecor: [
        { type: 'food_bowl',    x:  2.4, z: -0.6, rotY: -0.4 },
        { type: 'litter_box',   x:  2.9, z:  2.4, rotY: -0.6 },
        { type: 'cat_bed',      x:  2.4, z: -2.3, rotY:  0.2 },
        { type: 'scratch_ball', x: -0.4, z:  2.9, rotY:  0.0 }
      ],
      bgDay: '#201926',
      bgNight: '#09070f',
      setDayNight(isNight) { targetNight = isNight ? 1.0 : 0.0; },
      update(dt, elapsed, lights) {
        if (curNight < 0 || Math.abs(curNight - targetNight) > 0.002) {
          curNight = curNight < 0 ? targetNight : curNight + (targetNight - curNight) * Math.min(1, dt * 5.0);
          bakedMat.uniforms.uNightMix.value = curNight;
          bakedMat.uniforms.uLightRStrength.value = 1.15 + 0.65 * curNight;
          bakedMat.uniforms.uLightGStrength.value = 1.05 + 0.55 * curNight;
          bakedMat.uniforms.uLightBStrength.value = 1.10 + 0.65 * curNight;
          scene.background.lerpColors(dayBg, nightBg, curNight);
          if (lights) {
            lights.hemi.intensity = 0.72 - 0.30 * curNight;
            lights.sun.intensity = 0.85 - 0.45 * curNight;
            lights.purple.intensity = 0.40 + 0.95 * curNight;
          }
        }
        steamMat.uniforms.uTime.value = elapsed;
        brunoChairPivot.rotation.y = Math.sin(elapsed * 1.1) * 0.42;
        for (let i = 0; i < ledMeshes.length; i++) {
          ledMeshes[i].material.opacity = 0.55 + 0.45 * Math.sin(elapsed * 3.0 + i * 1.1);
        }
      }
    };
  }

  // =========================================================================
  // Top 2: AT010303/Room_Portfolio
  // =========================================================================
  async function buildAT(scene) {
    const pack = window.PACK_AT;
    const group = new THREE.Group();
    scene.add(group);
    const floorPlane = createFloorPlane(scene, 24);

    const roomMat = window.RoomManager.createBakedLightMapMaterial({
      day: window.RoomManager.loadDataTexture(pack.tex.day, false),
      night: window.RoomManager.loadDataTexture(pack.tex.night, false),
      lightMap: window.RoomManager.loadDataTexture(pack.tex.lightMap, false),
      rColor: '#ff7733', rStrength: 1.0,
      gColor: '#ffdd66', gStrength: 0.9,
      bColor: '#8866ff', bStrength: 1.0
    });
    const boardMat = window.RoomManager.createBakedLightMapMaterial({
      day: window.RoomManager.loadDataTexture(pack.tex.boardDay, false),
      night: window.RoomManager.loadDataTexture(pack.tex.boardNight, false)
    });
    const frameMat = window.RoomManager.createBakedLightMapMaterial({
      day: window.RoomManager.loadDataTexture(pack.tex.frameDay, false),
      night: window.RoomManager.loadDataTexture(pack.tex.frameNight, false)
    });
    const winMat = new THREE.MeshBasicMaterial({ color: 0xfff3cc });
    const orbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const tvTex = window.RoomManager.createDynamicScreenTex('AT × Cat Bedroom', '🐾 暖木互动猫咪卧室', '#1a1a2e', '#e94560');
    const tvMat = new THREE.MeshBasicMaterial({ map: tvTex });

    const [roomG, chairG] = await Promise.all([
      window.RoomManager.parseGzipGlb(pack.glbs.room),
      window.RoomManager.parseGzipGlb(pack.glbs.chair)
    ]);

    roomG.scene.traverse((c) => {
      if (!c.isMesh) return;
      const n = c.name || '';
      if (n === 'dispItem' || n === 'rope' || n === 'tv' || n === 'smartphone' || n === 'music' || n === 'desktop' || n === 'home') {
        c.material = boardMat;
      } else if (n === 'frame') {
        c.material = frameMat;
      } else if (n === 'window') {
        c.material = winMat;
      } else if (n === 'Sphere') {
        c.material = orbMat;
      } else if (n === 'tvdisplay' || n === 'monitor' || n === 'laptop' || n === 'smartphoneDisp') {
        c.material = tvMat;
      } else {
        c.material = roomMat;
      }
    });
    chairG.scene.traverse((c) => { if (c.isMesh) c.material = roomMat; });

    // 将 AT 房间旋转 -90° 使红白双墙在后、客厅与电视柜开阔角正对默认 45° 等距机位
    const holder = new THREE.Group();
    holder.rotation.y = -Math.PI * 0.5;
    holder.add(roomG.scene, chairG.scene);
    group.add(holder);
    const atChairPivot = window.RoomManager.createCenterPivotY(chairG.scene);

    let targetNight = 0.0, curNight = -1.0;
    const dayBg = new THREE.Color('#2b1e38'), nightBg = new THREE.Color('#100a1a');
    const winDay = new THREE.Color(0xfff3cc), winNight = new THREE.Color(0x28365c);

    const staticObstacles = [
      { type: 'box',    name: '电脑书桌', minX: -3.6, maxX: -1.3, minZ: -0.8, maxZ:  2.4, x: -2.45, z:  0.8, r: 1.6 },
      { type: 'box',    name: '单人床',   minX: -0.9, maxX:  2.2, minZ: -3.4, maxZ: -0.9, x:  0.65, z: -2.15, r: 1.8 },
      { type: 'circle', name: '蓝色懒人沙发', x: -1.8, z: 1.6, r: 0.85 },
      { type: 'box',    name: '象棋茶几', minX: -0.8, maxX:  1.0, minZ:  0.5, maxZ:  1.9, x:  0.1, z:  1.2, r: 0.95 },
      { type: 'box',    name: '电视柜',   minX:  1.1, maxX:  2.8, minZ:  0.8, maxZ:  2.6, x:  1.95, z:  1.7, r: 1.3 }
    ];

    return {
      id: 'at',
      name: 'Top 2 · AT 暖木红白互动卧室',
      rootGroup: group,
      floorPlane,
      obstacles: staticObstacles.slice(),
      staticObstacles,
      bounds: { minX: -2.4, maxX: 1.9, minZ: -2.6, maxZ: 1.9 },
      camPortrait: new THREE.Vector3(23.5, 16.8, 23.5),
      camLandscape: new THREE.Vector3(16.8, 12.0, 16.8),
      target: new THREE.Vector3(0.3, 1.6, 0.2),
      catScale: [2.35, 1.78],
      spawns: [
        { x: -0.6, z:  0.1 }, { x:  1.2, z: -0.2 },
        { x:  1.5, z: -1.0 }, { x:  0.3, z: -0.2 }
      ],
      defaultDecor: [
        { type: 'food_bowl',    x:  1.3, z: -1.5, rotY:  0.0 },
        { type: 'litter_box',   x:  1.5, z: -0.7, rotY:  0.0 },
        { type: 'cat_bed',      x:  0.7, z: -0.2, rotY:  0.0 },
        { type: 'scratch_ball', x: -0.5, z: -0.2, rotY:  0.0 }
      ],
      bgDay: '#2b1e38',
      bgNight: '#100a1a',
      setDayNight(isNight) { targetNight = isNight ? 1.0 : 0.0; },
      update(dt, elapsed, lights) {
        if (curNight < 0 || Math.abs(curNight - targetNight) > 0.002) {
          curNight = curNight < 0 ? targetNight : curNight + (targetNight - curNight) * Math.min(1, dt * 5.0);
          roomMat.uniforms.uNightMix.value = curNight;
          boardMat.uniforms.uNightMix.value = curNight;
          frameMat.uniforms.uNightMix.value = curNight;
          winMat.color.lerpColors(winDay, winNight, curNight);
          scene.background.lerpColors(dayBg, nightBg, curNight);
          if (lights) {
            lights.hemi.intensity = 0.74 - 0.32 * curNight;
            lights.sun.intensity = 0.88 - 0.45 * curNight;
            lights.purple.intensity = 0.35 + 1.0 * curNight;
          }
        }
        atChairPivot.rotation.y = Math.sin(elapsed * 1.05) * 0.42;
      }
    };
  }

  // =========================================================================
  // Top 3: magicyan418/3D-ROOM-TEST (GPT-6 Astra 软陶治愈风)
  // =========================================================================
  async function buildGPT6(scene) {
    const pack = window.PACK_GPT6;
    const group = new THREE.Group();
    scene.add(group);
    const floorPlane = createFloorPlane(scene, 20);

    const gltf = await window.RoomManager.parseGzipGlb(pack.glb);
    const model = gltf.scene;
    const S = 1.65;
    model.scale.setScalar(S);
    // 原地板顶部大约在 y=0.05，微调至 y=0 并后退让出开阔前庭
    model.position.set(-0.6, 0.02, -0.6);
    model.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = false;
        c.receiveShadow = true;
        const nm = (c.name || '').toLowerCase();
        if (nm.includes('rug') || nm.includes('carpet') || nm.includes('mat')) {
          const ms = Array.isArray(c.material) ? c.material : [c.material];
          ms.forEach((m) => { if (m) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1; } });
        }
      }
    });
    group.add(model);
    // 将 GPT-6 办公椅上半部（座椅/靠背/扶手）绑定到气压杆精确中心轴心，实现真实原地旋转
    let gpt6ChairPivot = null;
    model.updateMatrixWorld(true);
    let pistonObj = null;
    const upperParts = [];
    const upperNames = new Set([
      'Chair seat', 'Chair tall upholstered back', 'Chair back terracotta seam',
      'Chair arm support', 'Chair arm support.001', 'Chair padded arm', 'Chair padded arm.001'
    ]);
    model.traverse((c) => {
      if (c.name === 'Chair lift piston') pistonObj = c;
      if (upperNames.has(c.name)) upperParts.push(c);
    });
    if (pistonObj && upperParts.length) {
      const pBox = new THREE.Box3().setFromObject(pistonObj);
      const pCenterW = pBox.getCenter(new THREE.Vector3());
      const pCenterL = model.worldToLocal(pCenterW.clone());
      gpt6ChairPivot = new THREE.Group();
      gpt6ChairPivot.position.copy(pCenterL);
      model.add(gpt6ChairPivot);
      gpt6ChairPivot.updateMatrixWorld(true);
      upperParts.forEach((part) => gpt6ChairPivot.attach(part));
    }

    // 同款软陶圆润扩展大木地板，给 4 只猫留出宽敞活动前庭
    const extMat = new THREE.MeshStandardMaterial({ color: 0xe2c7a8, roughness: 0.78 });
    const extFloor = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.34, 9.6), extMat);
    extFloor.position.set(0.2, -0.19, 0.2);
    extFloor.receiveShadow = true;
    const extBase = new THREE.Mesh(new THREE.BoxGeometry(10.1, 0.42, 10.1), new THREE.MeshStandardMaterial({ color: 0xf4eee8, roughness: 0.88 }));
    extBase.position.set(0.2, -0.55, 0.2);
    group.add(extFloor, extBase);

    let targetNight = 0.0, curNight = -1.0;
    const dayBg = new THREE.Color('#2d3345'), nightBg = new THREE.Color('#131624');
    const dayFloor = new THREE.Color(0xe2c7a8), nightFloor = new THREE.Color(0x6e5c52);

    const staticObstacles = [
      { type: 'box',    name: '软陶书桌', minX: -2.8, maxX: 2.2, minZ: -3.6, maxZ: -1.4, x: -0.3, z: -2.5, r: 2.0 },
      { type: 'circle', name: '软陶转椅', x: -1.6, z: -0.4, r: 0.95 }
    ];

    return {
      id: 'gpt6',
      name: 'Top 3 · GPT-6 软陶治愈书房',
      rootGroup: group,
      floorPlane,
      obstacles: staticObstacles.slice(),
      staticObstacles,
      bounds: { minX: -4.1, maxX: 4.4, minZ: -3.8, maxZ: 4.4 },
      rugs: [{ minX: -0.4, maxX: 2.6, minZ: -1.6, maxZ: 1.3, topY: 0.048 }],
      camPortrait: new THREE.Vector3(17.5, 13.0, 18.2),
      camLandscape: new THREE.Vector3(12.8, 9.6, 13.5),
      target: new THREE.Vector3(0.1, 1.3, 0.1),
      catScale: [2.45, 1.86],
      spawns: [
        { x:  1.4, z:  1.2 }, { x: -1.8, z:  2.2 },
        { x:  2.6, z: -0.4 }, { x:  0.2, z:  2.6 }
      ],
      defaultDecor: [
        { type: 'food_bowl',    x:  1.4, z:  3.4, rotY:  0.0 },
        { type: 'litter_box',   x:  3.4, z:  3.3, rotY: -0.5 },
        { type: 'cat_tree',     x:  3.5, z: -2.4, rotY: -0.4 },
        { type: 'cat_bed',      x: -2.8, z:  2.8, rotY:  0.3 },
        { type: 'scratch_ball', x: -0.6, z:  3.2, rotY:  0.0 }
      ],
      bgDay: '#2d3345',
      bgNight: '#131624',
      setDayNight(isNight) { targetNight = isNight ? 1.0 : 0.0; },
      update(dt, elapsed, lights) {
        if (curNight < 0 || Math.abs(curNight - targetNight) > 0.002) {
          curNight = curNight < 0 ? targetNight : curNight + (targetNight - curNight) * Math.min(1, dt * 5.0);
          scene.background.lerpColors(dayBg, nightBg, curNight);
          extMat.color.lerpColors(dayFloor, nightFloor, curNight);
          if (lights) {
            lights.hemi.intensity = 0.92 - 0.62 * curNight;
            lights.sun.intensity = 1.08 - 0.85 * curNight;
            lights.purple.color.setHex(curNight > 0.2 ? 0xffb36b : 0xd48cff);
            lights.purple.intensity = 0.20 + 1.55 * curNight;
          }
        }
        if (gpt6ChairPivot) gpt6ChairPivot.rotation.y = Math.sin(elapsed * 1.05) * 0.40;
      }
    };
  }

  // =========================================================================
  // Top 4: louisedesadeleer/build-your-own-apartment (客厅 & 厨房)
  // =========================================================================
  async function buildApartment(scene, sub) {
    const isKitchen = sub === 'apt_kitchen';
    const pack = window.PACK_APT;
    const group = new THREE.Group();
    scene.add(group);
    const floorPlane = createFloorPlane(scene, 24);

    const gltf = await window.RoomManager.parseGzipGlb(isKitchen ? pack.kitchen : pack.living);
    const model = gltf.scene;
    const aptMats = [];
    const seenMat = new Set();
    model.traverse((c) => {
      if (c.isMesh) {
        c.receiveShadow = true;
        const ms = Array.isArray(c.material) ? c.material : [c.material];
        ms.forEach((m) => {
          const nm = (c.name || '').toLowerCase();
          if (m && (nm.includes('rug') || nm.includes('carpet') || nm.includes('tapis') || nm.includes('mat'))) {
            m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1;
          }
          if (m && m.color && !seenMat.has(m)) {
            seenMat.add(m);
            aptMats.push({ mat: m, base: m.color.clone() });
          }
        });
      }
    });
    const aptNightTint = new THREE.Color(0x525d8a);
    group.add(model);

    let targetNight = 0.0, curNight = -1.0;
    const dayBg = new THREE.Color('#eef0f5'), nightBg = new THREE.Color('#191c2b');

    const staticObstacles = isKitchen
      ? [
          { type: 'box', name: '厨房橱柜', minX: -3.2, maxX: 3.6, minZ: -2.8, maxZ: -1.4, x: 0.2, z: -2.1, r: 2.0 },
          { type: 'box', name: '中岛餐桌', minX: -1.2, maxX: 1.2, minZ: -0.2, maxZ:  1.2, x: 0.0, z:  0.5, r: 1.1 }
        ]
      : [
          { type: 'box', name: '客厅双沙发', minX: -2.6, maxX: 2.8, minZ: -2.2, maxZ: 1.8, x: 0.1, z: -0.2, r: 2.1 },
          { type: 'box', name: '工作书桌',   minX: -4.6, maxX: -2.8, minZ: -4.6, maxZ: -1.8, x: -3.7, z: -3.2, r: 1.5 }
        ];

    return {
      id: sub,
      name: isKitchen ? 'Top 4 · 阳光公寓厨房' : 'Top 4 · 阳光公寓客厅',
      rootGroup: group,
      floorPlane,
      obstacles: staticObstacles.slice(),
      staticObstacles,
      bounds: isKitchen
        ? { minX: -2.8, maxX: 3.4, minZ: -1.4, maxZ: 2.3 }
        : { minX: -4.2, maxX: 5.2, minZ: -4.8, maxZ: 4.2 },
      rugs: isKitchen
        ? [{ minX: -2.1, maxX: 1.2, minZ: -0.7, maxZ: 1.3, topY: 0.036 }]
        : [{ minX: -3.2, maxX: 3.4, minZ: -2.6, maxZ: 2.8, topY: 0.040 }],
      camPortrait: isKitchen ? new THREE.Vector3(14.5, 11.2, 14.8) : new THREE.Vector3(21.5, 16.0, 21.8),
      camLandscape: isKitchen ? new THREE.Vector3(10.8, 8.4, 11.2) : new THREE.Vector3(15.5, 11.8, 16.0),
      target: isKitchen ? new THREE.Vector3(0.3, 1.1, 0.0) : new THREE.Vector3(0.6, 1.1, -0.5),
      catScale: isKitchen ? [1.78, 1.35] : [1.68, 1.28],
      spawns: isKitchen
        ? [{ x: -1.8, z: 0.8 }, { x: 1.8, z: 0.8 }, { x: 0.2, z: 1.8 }, { x: -1.6, z: 1.9 }]
        : [{ x: -2.2, z: 2.6 }, { x: 2.6, z: 2.4 }, { x: 3.6, z: -1.6 }, { x: -0.4, z: 2.8 }],
      defaultDecor: isKitchen
        ? [
            { type: 'food_bowl',    x:  1.0, z:  1.8, rotY:  0.0 },
            { type: 'litter_box',   x:  2.6, z:  1.6, rotY: -0.5 },
            { type: 'cat_bed',      x: -2.0, z:  1.8, rotY:  0.2 },
            { type: 'scratch_ball', x: -0.6, z:  1.8, rotY:  0.0 }
          ]
        : [
            { type: 'food_bowl',    x:  2.2, z:  3.4, rotY:  0.0 },
            { type: 'litter_box',   x:  4.2, z:  3.2, rotY: -0.5 },
            { type: 'cat_bed',      x:  3.8, z: -3.2, rotY:  0.2 },
            { type: 'scratch_ball', x: -3.0, z:  3.2, rotY:  0.0 }
          ],
      bgDay: '#eef0f5',
      bgNight: '#191c2b',
      setDayNight(isNight) { targetNight = isNight ? 1.0 : 0.0; },
      update(dt, elapsed, lights) {
        if (curNight < 0 || Math.abs(curNight - targetNight) > 0.002) {
          curNight = curNight < 0 ? targetNight : curNight + (targetNight - curNight) * Math.min(1, dt * 5.0);
          scene.background.lerpColors(dayBg, nightBg, curNight);
          for (let i = 0; i < aptMats.length; i++) {
            const it = aptMats[i];
            it.mat.color.copy(it.base).lerp(it.base.clone().multiply(aptNightTint), curNight);
          }
          if (lights) {
            lights.hemi.intensity = 0.96 - 0.62 * curNight;
            lights.sun.intensity = 1.12 - 0.85 * curNight;
            lights.purple.color.setHex(curNight > 0.2 ? 0xffc078 : 0xd48cff);
            lights.purple.intensity = 0.20 + 1.45 * curNight;
          }
        }
      }
    };
  }

  function floorScaleCoord(v, factor) {
    return Math.sign(v) * Math.floor(Math.abs(v) * factor * 10) / 10;
  }

  function expandRoom15x(rObj) {
    // v9.5: 在 v9.4 (1.5x) 基础上全体再扩大 1.3 倍 => 1.95x，家具间距同比例扩大并向下取整
    const F_BASE = 1.5;
    const F_EXTRA = 1.3;
    const F = F_BASE * F_EXTRA; // 1.95
    // v9.6: 第1卧室(bruno)与第2卧室(at)长宽(X/Z)额外再扩 1.3x，墙高保持自然比例，实际可用地板面积扩至 1.69 倍
    const ROOM_XZ_BOOST = (rObj.id === 'bruno' || rObj.id === 'at') ? 1.6 : 1.0;
    const F_XZ = F * ROOM_XZ_BOOST;
    const F_EXTRA_XZ = F_EXTRA * ROOM_XZ_BOOST;
    if (rObj.rootGroup) rObj.rootGroup.scale.set(
      rObj.rootGroup.scale.x * F_XZ,
      rObj.rootGroup.scale.y * F,
      rObj.rootGroup.scale.z * F_XZ
    );
    if (rObj.floorPlane) rObj.floorPlane.scale.multiplyScalar(F_XZ);
    if (rObj.bounds) {
      rObj.bounds = {
        minX: floorScaleCoord(rObj.bounds.minX * F_BASE, F_EXTRA_XZ),
        maxX: floorScaleCoord(rObj.bounds.maxX * F_BASE, F_EXTRA_XZ),
        minZ: floorScaleCoord(rObj.bounds.minZ * F_BASE, F_EXTRA_XZ),
        maxZ: floorScaleCoord(rObj.bounds.maxZ * F_BASE, F_EXTRA_XZ)
      };
    }
    if (rObj.staticObstacles) {
      rObj.staticObstacles = rObj.staticObstacles.map((o) => {
        const c = Object.assign({}, o);
        if (typeof c.x === 'number') c.x = floorScaleCoord(c.x * F_BASE, F_EXTRA_XZ);
        if (typeof c.z === 'number') c.z = floorScaleCoord(c.z * F_BASE, F_EXTRA_XZ);
        if (typeof c.r === 'number') c.r = Math.floor(c.r * F_XZ * 10) / 10;
        if (typeof c.minX === 'number') c.minX = floorScaleCoord(c.minX * F_BASE, F_EXTRA_XZ);
        if (typeof c.maxX === 'number') c.maxX = floorScaleCoord(c.maxX * F_BASE, F_EXTRA_XZ);
        if (typeof c.minZ === 'number') c.minZ = floorScaleCoord(c.minZ * F_BASE, F_EXTRA_XZ);
        if (typeof c.maxZ === 'number') c.maxZ = floorScaleCoord(c.maxZ * F_BASE, F_EXTRA_XZ);
        return c;
      });
      rObj.obstacles = rObj.staticObstacles.slice();
    }
    if (rObj.rugs) {
      rObj.rugs = rObj.rugs.map((rg) => ({
        minX: rg.minX * F_XZ, maxX: rg.maxX * F_XZ,
        minZ: rg.minZ * F_XZ, maxZ: rg.maxZ * F_XZ,
        topY: rg.topY * F
      }));
    }
    if (rObj.spawns) {
      rObj.spawns = rObj.spawns.map((s) => ({
        x: floorScaleCoord(s.x * F_BASE, F_EXTRA_XZ),
        z: floorScaleCoord(s.z * F_BASE, F_EXTRA_XZ)
      }));
    }
    if (rObj.defaultDecor) {
      rObj.defaultDecor = rObj.defaultDecor.map((d) => Object.assign({}, d, {
        x: floorScaleCoord(d.x * F_BASE, F_EXTRA_XZ),
        z: floorScaleCoord(d.z * F_BASE, F_EXTRA_XZ)
      }));
    }
    const camScale = F * (1.0 + (ROOM_XZ_BOOST - 1.0) * 0.48);
    if (rObj.camPortrait) rObj.camPortrait.multiplyScalar(camScale);
    if (rObj.camLandscape) rObj.camLandscape.multiplyScalar(camScale);
    if (rObj.target) rObj.target.set(rObj.target.x * F_XZ, rObj.target.y * F, rObj.target.z * F_XZ);
    return rObj;
  }

  async function buildRoom(roomId, scene) {
    let built;
    if (roomId === 'bruno')       built = await buildBruno(scene);
    else if (roomId === 'at')     built = await buildAT(scene);
    else if (roomId === 'gpt6')   built = await buildGPT6(scene);
    else if (roomId === 'apt_living')  built = await buildApartment(scene, 'apt_living');
    else if (roomId === 'apt_kitchen') built = await buildApartment(scene, 'apt_kitchen');
    else throw new Error('Unknown roomId: ' + roomId);
    return expandRoom15x(built);
  }

  return { buildRoom };
})();
