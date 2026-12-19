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

    // v9.8.5: 按 Bruno 真实 3D 家具网格精确标定（含真实 minY/maxY 高度），电竞椅半径缩小 10%
    const staticObstacles = [
      { type: 'box',    name: '电脑长书桌', minX: -4.45, maxX:  4.45, minY: 0, maxY: 1.90, minZ: -4.85, maxZ: -3.15, x:  0.00, z: -4.00, r: 2.4 },
      { type: 'circle', name: '电竞椅',     x:  0.70, z: -1.55, r: 0.64, minY: 0, maxY: 2.05 },
      { type: 'box',    name: '大沙发',     minX: -3.90, maxX: -1.85, minY: 0, maxY: 1.75, minZ: -1.35, maxZ:  4.20, x: -2.88, z:  1.42, r: 1.8 },
      { type: 'box',    name: '白色茶几',   minX: -0.70, maxX:  1.35, minY: 0, maxY: 1.00, minZ:  0.25, maxZ:  2.95, x:  0.32, z:  1.60, r: 1.2 },
      { type: 'box',    name: '电视柜',     minX:  3.45, maxX:  4.65, minY: 0, maxY: 1.38, minZ: -0.70, maxZ:  4.30, x:  4.05, z:  1.80, r: 1.6 },
      { type: 'box',    name: '书桌侧边柜', minX:  3.20, maxX:  4.65, minY: 0, maxY: 0.42, minZ: -2.95, maxZ: -1.15, x:  3.92, z: -2.05, r: 0.9 }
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
        { type: 'food_bowl',    x:  2.4, z: -0.6, rotY: 0.0 },
        { type: 'litter_box',   x:  2.9, z:  2.4, rotY: 0.0 },
        { type: 'cat_bed',      x:  2.4, z: -2.3, rotY:  0.0 },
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
            lights.purple.color.setHex(0xd48cff);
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
    // v10.2.0: 已物理删除第三方照片贴图 (boardDay/boardNight/frameDay/frameNight)，改用纯色占位材质避免加载 undefined
    const boardMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
    const frameMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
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

    // 将 AT 房间旋转 -90° 并下移 -0.148 使木地板严格齐平 y=0（修复猫砂盆/玩具沉在地板下的问题）
    const holder = new THREE.Group();
    holder.rotation.y = -Math.PI * 0.5;
    holder.position.y = -0.148;
    holder.add(roomG.scene, chairG.scene);
    group.add(holder);
    const atChairPivot = window.RoomManager.createCenterPivotY(chairG.scene);
    group.updateMatrixWorld(true);

    // 直接从电竞椅 3D 网格计算真实世界包围盒
    const chairBox = new THREE.Box3().setFromObject(chairG.scene);

    // v9.9.1: 彻底移除 AT 房间自带的第三方真人照片相框（书架3个 + 红墙照片板及挂绳/拍立得）
    const AT_REMOVE_PHOTO_NAMES = new Set(['frame', 'dispItem', 'rope', 'home', 'desktop', 'music', 'smartphone', 'tv']);
    let dispBox = null;
    group.updateMatrixWorld(true);
    group.traverse((o) => {
      if (o && o.name && AT_REMOVE_PHOTO_NAMES.has(o.name)) {
        if (o.name === 'dispItem' && o.isMesh) dispBox = new THREE.Box3().setFromObject(o);
        o.visible = false;
      }
    });
    // v9.9.1: 同步剔除 roomFurniture 中粘在红墙上的黑色照片画框板（保留后面的纯红墙面）
    if (dispBox) {
      const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
      const xMin = dispBox.min.x - 0.55, xMax = dispBox.max.x + 0.55;
      const yMin = dispBox.min.y - 0.45, yMax = dispBox.max.y + 0.45;
      const zWallCut = dispBox.min.z - 0.04;
      const zFrontMax = dispBox.max.z + 0.35;
      group.traverse((o) => {
        if (!o.isMesh || o.name !== 'roomFurniture' || !o.geometry || !o.geometry.attributes.position) return;
        const g = o.geometry;
        const pos = g.attributes.position;
        const matW = o.matrixWorld;
        if (g.index) {
          const idxArr = g.index.array;
          const keep = [];
          for (let i = 0; i < idxArr.length; i += 3) {
            v0.fromBufferAttribute(pos, idxArr[i]).applyMatrix4(matW);
            v1.fromBufferAttribute(pos, idxArr[i + 1]).applyMatrix4(matW);
            v2.fromBufferAttribute(pos, idxArr[i + 2]).applyMatrix4(matW);
            const cx = (v0.x + v1.x + v2.x) / 3;
            const cy = (v0.y + v1.y + v2.y) / 3;
            const cz = (v0.z + v1.z + v2.z) / 3;
            if (cx >= xMin && cx <= xMax && cy >= yMin && cy <= yMax && cz >= zWallCut && cz <= zFrontMax) continue;
            keep.push(idxArr[i], idxArr[i + 1], idxArr[i + 2]);
          }
          g.setIndex(keep);
        }
      });
      // v9.9.1: 用羽化边缘的红墙补丁贴片无痕遮盖墙面烘焙贴图上残留的原黑板暗影与橙色背光
      const patchCanvas = document.createElement('canvas');
      patchCanvas.width = 256; patchCanvas.height = 128;
      const pctx = patchCanvas.getContext('2d');
      pctx.fillStyle = '#ffffff';
      pctx.fillRect(0, 0, 256, 128);
      // 四周柔和羽化过渡到透明，彻底消除边缘接缝
      const featherX = 28, featherY = 22;
      const imgData = pctx.getImageData(0, 0, 256, 128);
      const d = imgData.data;
      for (let py = 0; py < 128; py++) {
        const ay = Math.min(1, py / featherY, (127 - py) / featherY);
        for (let px = 0; px < 256; px++) {
          const ax = Math.min(1, px / featherX, (255 - px) / featherX);
          const a = Math.pow(Math.min(ax, ay), 0.75);
          d[(py * 256 + px) * 4 + 3] = Math.round(a * 255);
        }
      }
      pctx.putImageData(imgData, 0, 0);
      const patchAlphaTex = new THREE.CanvasTexture(patchCanvas);
      const patchDayCol = new THREE.Color('#9d223b');
      const patchNightCol = new THREE.Color('#390a19');
      const wallPatchMat = new THREE.MeshBasicMaterial({
        color: patchDayCol.clone(),
        alphaMap: patchAlphaTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      });
      const patchW = (dispBox.max.x - dispBox.min.x) + 1.55;
      const patchH = (dispBox.max.y - dispBox.min.y) + 1.20;
      const wallPatch = new THREE.Mesh(new THREE.PlaneGeometry(patchW, patchH), wallPatchMat);
      wallPatch.name = 'at_red_wall_patch';
      wallPatch.position.set(
        (dispBox.min.x + dispBox.max.x) * 0.5,
        (dispBox.min.y + dispBox.max.y) * 0.5,
        dispBox.min.z - 0.015
      );
      wallPatch.renderOrder = 0;
      group.add(wallPatch);
      group.userData._atWallPatch = { mat: wallPatchMat, day: patchDayCol, night: patchNightCol };
    }


    let targetNight = 0.0, curNight = -1.0;
    const dayBg = new THREE.Color('#201926'), nightBg = new THREE.Color('#09070f');
    const winDay = new THREE.Color(0xfff3cc), winNight = new THREE.Color(0x28365c);

    // v9.8.4: 全部碰撞体按 AT 真实 3D 家具网格精确贴合（含真实 minY/maxY 高度，不再写死在空地上）
    const staticObstacles = [
      { type: 'box',    name: '单人床',     minX: -3.85, maxX:  1.05, minY: 0, maxY: 1.45, minZ: -3.90, maxZ: -1.50, x: -1.40, z: -2.70, r: 2.2 },
      { type: 'box',    name: '电脑书桌',   minX: -3.90, maxX: -2.45, minY: 0, maxY: 1.85, minZ: -0.15, maxZ:  3.95, x: -3.18, z:  1.90, r: 2.0 },
      { type: 'circle', name: '电竞椅',     x: +((chairBox.min.x + chairBox.max.x) * 0.5).toFixed(2), z: +((chairBox.min.z + chairBox.max.z) * 0.5).toFixed(2), r: +(Math.max(chairBox.max.x - chairBox.min.x, chairBox.max.z - chairBox.min.z) * 0.36).toFixed(2), minY: 0, maxY: +Math.max(1.2, chairBox.max.y).toFixed(2) },
      { type: 'circle', name: '蓝色懒人沙发', x: -0.68, z: 4.28, r: 0.80, minY: 0, maxY: 1.05 },
      { type: 'box',    name: '象棋茶几',   minX:  0.58, maxX:  2.08, minY: 0, maxY: 0.96, minZ:  0.88, maxZ:  3.65, x:  1.33, z:  2.26, r: 1.3 },
      { type: 'box',    name: '电视柜',     minX:  3.05, maxX:  3.98, minY: 0, maxY: 1.28, minZ: -0.05, maxZ:  4.50, x:  3.52, z:  2.22, r: 1.8 },
      { type: 'box',    name: '桌边垃圾桶', minX: -3.90, maxX: -3.15, minY: 0, maxY: 0.95, minZ: -0.75, maxZ: -0.20, x: -3.52, z: -0.48, r: 0.45 }
    ];

    return {
      id: 'at',
      name: 'Top 2 · AT 暖木红白互动卧室',
      rootGroup: group,
      floorPlane,
      obstacles: staticObstacles.slice(),
      staticObstacles,
      bounds: { minX: -3.7, maxX: 3.7, minZ: -3.7, maxZ: 4.4 },
      camPortrait: new THREE.Vector3(23.5, 16.8, 23.5),
      camLandscape: new THREE.Vector3(16.8, 12.0, 16.8),
      target: new THREE.Vector3(0.3, 1.6, 0.2),
      catScale: [2.35, 1.78],
      spawns: [
        { x: -0.6, z:  0.1 }, { x:  1.4, z: -0.4 },
        { x:  2.2, z: -1.4 }, { x:  0.3, z: -0.4 }
      ],
      builtInBeds: [
        { id: 'at_beanbag', name: '蓝色懒人沙发', x: -0.68, z: 4.28, approachX: 0.20, approachZ: 3.15 }
      ],
      defaultDecor: [
        { type: 'food_bowl',    x:  2.3, z: -2.2, rotY:  0.0 },
        { type: 'litter_box',   x:  2.5, z: -1.2, rotY:  0.0 },
        { type: 'cat_bed',      x:  1.4, z: -0.5, rotY:  0.0 },
        { type: 'scratch_ball', x: -0.5, z: -0.4, rotY:  0.0 }
      ],
      bgDay: '#2b1e38',
      bgNight: '#100a1a',
      setDayNight(isNight) { targetNight = isNight ? 1.0 : 0.0; },
      update(dt, elapsed, lights) {
        if (curNight < 0 || Math.abs(curNight - targetNight) > 0.002) {
          curNight = curNight < 0 ? targetNight : curNight + (targetNight - curNight) * Math.min(1, dt * 5.0);
          roomMat.uniforms.uNightMix.value = curNight;
          if (group.userData._atWallPatch) {
            group.userData._atWallPatch.mat.color.lerpColors(
              group.userData._atWallPatch.day,
              group.userData._atWallPatch.night,
              curNight
            );
          }
          winMat.color.lerpColors(winDay, winNight, curNight);
          scene.background.lerpColors(dayBg, nightBg, curNight);
          if (lights) {
            lights.hemi.intensity = 0.74 - 0.32 * curNight;
            lights.sun.intensity = 0.88 - 0.45 * curNight;
            lights.purple.color.setHex(0xd48cff);
            lights.purple.intensity = 0.35 + 1.0 * curNight;
          }
        }
        atChairPivot.rotation.y = Math.sin(elapsed * 1.05) * 0.42;
      }
    };
  }

    function createGpt6OakTexture(withPlankGrid) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 512;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#cfa982';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 160; i++) {
      const y = (i / 160) * 512;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(135,88,48,0.06)' : 'rgba(255,235,210,0.05)';
      ctx.fillRect(0, y, 512, 2 + (i % 3));
    }
    if (withPlankGrid) {
      const rows = 6, rowH = 512 / rows;
      for (let row = 0; row < rows; row++) {
        const y = row * rowH;
        const cols = 3, colW = 512 / cols;
        const offset = (row % 2) * (colW * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * colW + offset;
          const shade = ((row * 7 + c * 13) & 3);
          ctx.fillStyle = shade === 0 ? 'rgba(255,240,220,0.08)' : (shade === 1 ? 'rgba(130,85,50,0.07)' : 'rgba(170,120,78,0.04)');
          ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
          ctx.strokeStyle = 'rgba(105,68,40,0.42)';
          ctx.lineWidth = 3;
          ctx.strokeRect(x + 1.5, y + 1.5, colW - 3, rowH - 3);
          ctx.strokeStyle = 'rgba(255,244,230,0.22)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x + 3, y + 3.5); ctx.lineTo(x + colW - 3, y + 3.5);
          ctx.stroke();
        }
      }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(withPlankGrid ? 3 : 2, withPlankGrid ? 3 : 2);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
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
    const oakGrainTex = createGpt6OakTexture(false);
    const oakPlankTex = createGpt6OakTexture(true);
    const patchedOakMats = new Set();
    model.traverse((c) => {
      if (c.isMesh) {
        const nm = (c.name || '').toLowerCase();
        const isFlatOrGlass = nm.includes('floor') || nm.includes('rug') || nm.includes('carpet') || nm.includes('mat') || nm.includes('glass') || nm.includes('window') || nm.includes('wall');
        c.castShadow = !isFlatOrGlass;
        c.receiveShadow = true;
        const ms = Array.isArray(c.material) ? c.material : [c.material];
        ms.forEach((m) => {
          if (!m) return;
          if (nm.includes('rug') || nm.includes('carpet') || nm.includes('mat')) {
            m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1;
          }
          // 还原 Blender 未导出程序纹理的 "Oak • procedural grain"（地板、踢脚线、墙顶木边、画框）
          if (/oak|wood/i.test(m.name || '') && !m.map && !patchedOakMats.has(m)) {
            patchedOakMats.add(m);
            m.color.setHex(0xdcb994);
            m.map = oakGrainTex;
            m.roughness = 0.72;
            m.needsUpdate = true;
          }
        });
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
    // v10.2.1: 消除扩容后的“双层台阶地板”——实测原木地板顶面高度，将整套模型精确落齐至 y=0，
    // 隐藏原狭小内圈地板与旧白底座，改由一整块无缝拼花橡木大地板 + 单层洁白底座托底
    model.updateMatrixWorld(true);
    let origPlankTopY = 0.0;
    const oldFloorMeshes = [];
    const tmpBox = new THREE.Box3();
    model.traverse((c) => {
      if (!c.isMesh) return;
      if (c.name === 'Floating_ivory_foundation') {
        oldFloorMeshes.push(c);
        return;
      }
      const ms = Array.isArray(c.material) ? c.material : [c.material];
      const isOak = ms.some((m) => m && /oak|wood/i.test(m.name || ''));
      if (isOak) {
        tmpBox.setFromObject(c);
        if (tmpBox.max.y > 0.01 && tmpBox.max.y < 0.22 && tmpBox.min.y > -0.12) {
          if (tmpBox.max.y > origPlankTopY) origPlankTopY = tmpBox.max.y;
          oldFloorMeshes.push(c);
        }
      }
    });
    if (origPlankTopY > 0.01) {
      model.position.y -= origPlankTopY;
      model.updateMatrixWorld(true);
    }
    oldFloorMeshes.forEach((m) => { m.visible = false; });

    oakPlankTex.repeat.set(4, 4);
    const extMat = new THREE.MeshStandardMaterial({ color: 0xead4bc, map: oakPlankTex, roughness: 0.74 });
    // 左墙外沿约 -4.40，后墙外沿约 -4.11；统一铺满 [-4.42, 5.02] × [-4.12, 5.02] 顶面严格齐平 y=0.0
    const flMinX = -4.42, flMaxX = 5.02, flMinZ = -4.12, flMaxZ = 5.02;
    const flW = flMaxX - flMinX, flD = flMaxZ - flMinZ;
    const flCX = (flMinX + flMaxX) * 0.5, flCZ = (flMinZ + flMaxZ) * 0.5;
    const extFloor = new THREE.Mesh(new THREE.BoxGeometry(flW, 0.28, flD), extMat);
    extFloor.position.set(flCX, -0.14, flCZ);
    extFloor.receiveShadow = true;
    const extBase = new THREE.Mesh(
      new THREE.BoxGeometry(flW + 0.46, 0.38, flD + 0.46),
      new THREE.MeshStandardMaterial({ color: 0xebe3da, roughness: 0.90 })
    );
    extBase.position.set(flCX, -0.46, flCZ);
    const deskWarmLed = new THREE.PointLight(0xff9466, 0.55, 5.8);
    deskWarmLed.position.set(0.2, 1.75, -2.55);
    group.add(extFloor, extBase, deskWarmLed);

    // v9.9.1: 将 GPT6 软陶房间的两面墙（左窗墙向 +Z、后书桌墙向 +X）无缝延伸至扩容地板边缘，并补齐顶线与踢脚线
    (function extendGPT6Walls() {
      group.updateMatrixWorld(true);
      let backWall = null, leftWall = null, backCrown = null, leftCrown = null, backSkirt = null, leftSkirt = null;
      group.traverse((o) => {
        if (!o.isMesh) return;
        if (o.name === 'Back_plaster_wall') backWall = o;
        else if (o.name === 'Left_wall_lower') leftWall = o;
        else if (o.name === 'Back_oak_crown') backCrown = o;
        else if (o.name === 'Left_oak_crown') leftCrown = o;
        else if (o.name === 'Back_skirting') backSkirt = o;
        else if (o.name === 'Left_skirting') leftSkirt = o;
      });
      const floorMaxX = 5.0;  // extFloor: center 0.2, width 9.6 -> maxX = 5.0
      const floorMaxZ = 5.0;  // extFloor: center 0.2, depth 9.6 -> maxZ = 5.0
      const box = new THREE.Box3();
      const addBox = (minX, maxX, minY, maxY, minZ, maxZ, mat) => {
        const w = maxX - minX, h = maxY - minY, d = maxZ - minZ;
        if (w <= 0.01 || h <= 0.01 || d <= 0.01 || !mat) return;
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        m.position.set((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
        m.receiveShadow = true;
        m.castShadow = true;
        group.add(m);
      };
      if (backWall) {
        const bw = box.setFromObject(backWall).clone();
        const wallMat = backWall.material;
        // 1) 后墙向 +X 延伸到 floorMaxX
        if (floorMaxX > bw.max.x + 0.02) {
          addBox(bw.max.x - 0.02, floorMaxX, bw.min.y, bw.max.y, bw.min.z, bw.max.z, wallMat);
        }
        if (backCrown) {
          const bc = box.setFromObject(backCrown).clone();
          if (floorMaxX > bc.max.x + 0.02) {
            addBox(bc.max.x - 0.02, floorMaxX + 0.06, bc.min.y, bc.max.y, bc.min.z, bc.max.z, backCrown.material);
          }
        }
        if (backSkirt) {
          const bs = box.setFromObject(backSkirt).clone();
          if (floorMaxX > bs.max.x + 0.02) {
            addBox(bs.max.x - 0.02, floorMaxX - 0.02, bs.min.y, bs.max.y, bs.min.z, bs.max.z, backSkirt.material);
          }
        }
        // 2) 左墙（含蓝窗帘那面）向 +Z 延伸到 floorMaxZ
        if (leftWall) {
          const lw = box.setFromObject(leftWall).clone();
          if (floorMaxZ > lw.max.z + 0.02) {
            addBox(lw.min.x, lw.max.x, bw.min.y, bw.max.y, lw.max.z - 0.02, floorMaxZ, wallMat);
          }
        }
        if (leftCrown) {
          const lc = box.setFromObject(leftCrown).clone();
          if (floorMaxZ > lc.max.z + 0.02) {
            addBox(lc.min.x, lc.max.x, lc.min.y, lc.max.y, lc.max.z - 0.02, floorMaxZ + 0.06, leftCrown.material);
          }
        }
        if (leftSkirt) {
          const ls = box.setFromObject(leftSkirt).clone();
          if (floorMaxZ > ls.max.z + 0.02) {
            addBox(ls.min.x, ls.max.x, ls.min.y, ls.max.y, ls.max.z - 0.02, floorMaxZ - 0.02, leftSkirt.material);
          }
        }
      }
    })();


    let targetNight = 0.0, curNight = -1.0;
    const dayBg = new THREE.Color('#201926'), nightBg = new THREE.Color('#09070f');
    const dayFloor = new THREE.Color(0xead4bc), nightFloor = new THREE.Color(0x746054);

    // v9.8.5: 按 GPT-6 真实 3D 网格精确标定，软陶转椅半径缩小 10%
    const staticObstacles = [
      { type: 'box',    name: '软陶书桌', minX: -2.38, maxX: 2.60, minY: 0, maxY: 2.60, minZ: -3.27, maxZ: -1.33, x: 0.11, z: -2.30, r: 2.2 },
      { type: 'circle', name: '软陶转椅', x: -1.67, z: 0.36, r: 0.64, minY: 0, maxY: 2.10 }
    ];

    return {
      id: 'gpt6',
      name: 'Top 3 · 软陶治愈书房',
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
        { type: 'litter_box',   x:  3.4, z:  3.3, rotY: 0.0 },
        { type: 'cat_tree',     x:  3.5, z: -2.4, rotY: 0.0 },
        { type: 'cat_bed',      x: -2.8, z:  2.8, rotY:  0.0 },
        { type: 'scratch_ball', x: -0.6, z:  3.2, rotY:  0.0 }
      ],
      bgDay: '#201926',
      bgNight: '#09070f',
      setDayNight(isNight) { targetNight = isNight ? 1.0 : 0.0; },
      update(dt, elapsed, lights) {
        if (curNight < 0 || Math.abs(curNight - targetNight) > 0.002) {
          curNight = curNight < 0 ? targetNight : curNight + (targetNight - curNight) * Math.min(1, dt * 5.0);
          scene.background.lerpColors(dayBg, nightBg, curNight);
          extMat.color.lerpColors(dayFloor, nightFloor, curNight);
          if (lights) {
            lights.hemi.intensity = 0.68 - 0.38 * curNight;
            lights.sun.intensity = 0.76 - 0.54 * curNight;
            lights.purple.color.setHex(curNight > 0.2 ? 0xffb36b : 0xd48cff);
            lights.purple.intensity = 0.18 + 1.35 * curNight;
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
    const dayBg = new THREE.Color('#201926'), nightBg = new THREE.Color('#09070f');

    // v9.8.5: 按公寓客厅/厨房真实 3D 家具网格精确标定（含真实高度）
    const staticObstacles = isKitchen
      ? [
          { type: 'box', name: '北侧厨房橱柜', minX: -3.28, maxX:  2.30, minY: 0, maxY: 2.05, minZ: -2.26, maxZ: -1.74, x: -0.49, z: -2.00, r: 2.0 },
          { type: 'box', name: '西侧厨房橱柜', minX: -3.28, maxX: -2.36, minY: 0, maxY: 1.35, minZ: -1.74, maxZ:  1.80, x: -2.82, z:  0.03, r: 1.5 },
          { type: 'box', name: '东侧矮柜',     minX:  2.36, maxX:  3.69, minY: 0, maxY: 0.55, minZ: -0.21, maxZ:  0.77, x:  3.02, z:  0.28, r: 0.8 },
          { type: 'box', name: '角落餐桌',     minX:  2.36, maxX:  3.79, minY: 0, maxY: 1.00, minZ:  1.85, maxZ:  2.77, x:  3.08, z:  2.31, r: 0.9 }
        ]
      : [
          { type: 'box',    name: '后排沙发', minX:  0.41, maxX:  3.38, minY: 0, maxY: 1.28, minZ: -2.77, maxZ: -1.85, x:  1.90, z: -2.31, r: 1.6 },
          { type: 'box',    name: '左侧沙发', minX: -1.80, maxX: -0.77, minY: 0, maxY: 1.28, minZ: -1.23, maxZ:  1.28, x: -1.28, z:  0.02, r: 1.3 },
          { type: 'box',    name: '客厅茶几', minX: -0.10, maxX:  1.74, minY: 0, maxY: 0.78, minZ: -1.23, maxZ:  0.26, x:  0.82, z: -0.48, r: 1.1 },
          { type: 'box',    name: '左侧边柜', minX: -4.36, maxX: -3.33, minY: 0, maxY: 0.98, minZ: -1.23, maxZ:  1.28, x: -3.85, z:  0.02, r: 1.2 },
          { type: 'box',    name: '右侧矮柜', minX:  3.90, maxX:  4.82, minY: 0, maxY: 1.00, minZ:  0.82, maxZ:  2.82, x:  4.36, z:  1.82, r: 1.1 },
          { type: 'circle', name: '单人圆椅', x: -3.76, z: 1.86, r: 0.28, minY: 0, maxY: 1.28 }
        ];

    // v9.9.1: 删除公寓客厅左侧白墙上的红色相框（木门与绿叶挂毯之间），腾出干净白墙挂我们的 47 图照片墙
    if (!isKitchen) {
      group.updateMatrixWorld(true);
      let wallMinX = -5.0;
      group.traverse((o) => {
        if (o.isMesh && o.name === 'living_living_root_wall') {
          const wb = new THREE.Box3().setFromObject(o);
          wallMinX = wb.min.x;
        }
      });
      const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
      const stripRegion = (mesh, xMax, yMin, yMax, zMin, zMax) => {
        if (!mesh || !mesh.geometry || !mesh.geometry.attributes.position) return;
        const g = mesh.geometry;
        const pos = g.attributes.position;
        const matW = mesh.matrixWorld;
        if (g.index) {
          const idxArr = g.index.array;
          const keep = [];
          for (let i = 0; i < idxArr.length; i += 3) {
            v0.fromBufferAttribute(pos, idxArr[i]).applyMatrix4(matW);
            v1.fromBufferAttribute(pos, idxArr[i + 1]).applyMatrix4(matW);
            v2.fromBufferAttribute(pos, idxArr[i + 2]).applyMatrix4(matW);
            const cx = (v0.x + v1.x + v2.x) / 3;
            const cy = (v0.y + v1.y + v2.y) / 3;
            const cz = (v0.z + v1.z + v2.z) / 3;
            if (cx <= xMax && cy >= yMin && cy <= yMax && cz >= zMin && cz <= zMax) continue;
            keep.push(idxArr[i], idxArr[i + 1], idxArr[i + 2]);
          }
          g.setIndex(keep);
        } else {
          for (let i = 0; i < pos.count; i += 3) {
            v0.fromBufferAttribute(pos, i).applyMatrix4(matW);
            v1.fromBufferAttribute(pos, i + 1).applyMatrix4(matW);
            v2.fromBufferAttribute(pos, i + 2).applyMatrix4(matW);
            const cx = (v0.x + v1.x + v2.x) / 3;
            const cy = (v0.y + v1.y + v2.y) / 3;
            const cz = (v0.z + v1.z + v2.z) / 3;
            if (cx <= xMax && cy >= yMin && cy <= yMax && cz >= zMin && cz <= zMax) {
              pos.setXYZ(i, 0, -999, 0);
              pos.setXYZ(i + 1, 0, -999, 0);
              pos.setXYZ(i + 2, 0, -999, 0);
            }
          }
          pos.needsUpdate = true;
        }
      };
      // Pre-scale living wall is at x ≈ -5.13, red frame sits around z ∈ [0.6, 2.2], y ∈ [1.7, 3.3]
      group.traverse((o) => {
        if (!o.isMesh) return;
        const nm = o.name || '';
        if (nm === 'living_living_root_clay') {
          o.visible = false;
          return;
        }
        if (nm.includes('living_reference_art') || nm.includes('living_root_oak') || nm.includes('living_root_trim') || nm.includes('living_root_brass')) {
          stripRegion(o, wallMinX + 0.55, 1.5, 3.5, 0.55, 2.25);
        }
      });
    }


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
            { type: 'litter_box',   x:  1.7, z:  1.5, rotY: 0.0 },
            { type: 'cat_bed',      x: -1.1, z:  1.6, rotY:  0.0 },
            { type: 'scratch_ball', x: -0.6, z:  1.8, rotY:  0.0 }
          ]
        : [
            { type: 'food_bowl',    x:  2.2, z:  3.4, rotY:  0.0 },
            { type: 'litter_box',   x:  4.2, z:  3.2, rotY: 0.0 },
            { type: 'cat_bed',      x:  3.8, z: -3.2, rotY:  0.0 },
            { type: 'scratch_ball', x: -3.0, z:  3.2, rotY:  0.0 }
          ],
      bgDay: '#201926',
      bgNight: '#09070f',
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
    // v11.0: 高度(Y)改为与长宽同步放大，彻底修复 bruno / at 房间被压扁、家具扁平化的问题
    const ROOM_XZ_BOOST = (rObj.id === 'bruno' || rObj.id === 'at') ? 1.6 : (rObj.id === 'gpt6' ? 1.3 : 1.0);
    const F_XZ = F * ROOM_XZ_BOOST;
    const F_EXTRA_XZ = F_EXTRA * ROOM_XZ_BOOST;
    if (rObj.rootGroup) rObj.rootGroup.scale.set(
      rObj.rootGroup.scale.x * F_XZ,
      rObj.rootGroup.scale.y * F_XZ,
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
        if (typeof c.minY === 'number') c.minY = +(c.minY * F_XZ).toFixed(2);
        if (typeof c.maxY === 'number') c.maxY = +(c.maxY * F_XZ).toFixed(2);
        return c;
      });
      rObj.obstacles = rObj.staticObstacles.slice();
    }
    if (rObj.rugs) {
      rObj.rugs = rObj.rugs.map((rg) => ({
        minX: rg.minX * F_XZ, maxX: rg.maxX * F_XZ,
        minZ: rg.minZ * F_XZ, maxZ: rg.maxZ * F_XZ,
        topY: rg.topY * F_XZ
      }));
    }
    if (rObj.spawns) {
      rObj.spawns = rObj.spawns.map((s) => ({
        x: floorScaleCoord(s.x * F_BASE, F_EXTRA_XZ),
        z: floorScaleCoord(s.z * F_BASE, F_EXTRA_XZ)
      }));
    }
    if (rObj.builtInBeds) {
      rObj.builtInBeds = rObj.builtInBeds.map((b) => Object.assign({}, b, {
        x: floorScaleCoord(b.x * F_BASE, F_EXTRA_XZ),
        z: floorScaleCoord(b.z * F_BASE, F_EXTRA_XZ),
        approachX: typeof b.approachX === 'number' ? floorScaleCoord(b.approachX * F_BASE, F_EXTRA_XZ) : undefined,
        approachZ: typeof b.approachZ === 'number' ? floorScaleCoord(b.approachZ * F_BASE, F_EXTRA_XZ) : undefined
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
    if (rObj.target) rObj.target.set(rObj.target.x * F_XZ, rObj.target.y * F_XZ, rObj.target.z * F_XZ);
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
