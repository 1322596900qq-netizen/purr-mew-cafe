/**
 * 扩展开源 3D 场景适配器（v10.3）
 * - 08: ivan (iivvaannxx/my-room · MIT) — 家具为独立 GLB，按 1.5× 扩大房壳与家具簇间距，所有家具保持 1:1 零拉伸
 * - 13: anuj (Anuj0720/anuj-room-folio) — First_set 为整体合并 Blender 网格，严格保持 1:1 原比例不拉伸
 */
window.ExtraRooms = (function () {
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

  // UV1 (Three.js r128 uv2) 烘焙日夜混合材质，适配 iivvaannxx/my-room
  function createUv2DayNightMaterial(colorTex, lightmapTex, initialNight) {
    const vs = `
      attribute vec2 uv2;
      varying vec2 vUv2;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vUv2 = uv2;
      }
    `;
    const fs = `
      uniform sampler2D uColor;
      uniform sampler2D uLightmap;
      uniform float uNightMix;
      varying vec2 vUv2;
      void main() {
        vec3 colPurple = texture2D(uColor, vUv2).rgb;
        vec3 colNeutral = texture2D(uLightmap, vUv2).rgb;
        vec3 dayC = mix(colPurple, colNeutral * vec3(1.05, 1.01, 1.08), 0.44);
        vec3 nightC = colPurple * vec3(0.98, 0.94, 1.06);
        gl_FragColor = vec4(mix(dayC, nightC, uNightMix), 1.0);
      }
    `;
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: colorTex },
        uLightmap: { value: lightmapTex },
        uNightMix: { value: initialNight ? 1.0 : 0.0 }
      },
      vertexShader: vs,
      fragmentShader: fs,
      side: THREE.DoubleSide
    });
  }

  // 为 ivan 1.5× 扩展房壳生成程序化紫调木地板贴图（与原版烘焙色调无缝衔接）
  function createIvanWoodFloorTexture(isNight) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 512;
    const ctx = cv.getContext('2d');
    const base = isNight ? '#2e2444' : '#65567c';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);

    const planks = 10;
    const pw = 512 / planks;
    for (let i = 0; i < planks; i++) {
      const shade = ((i * 37) % 15) - 7;
      ctx.fillStyle = isNight
        ? `rgb(${46 + shade}, ${36 + shade}, ${68 + shade})`
        : `rgb(${102 + shade}, ${88 + shade}, ${124 + shade})`;
      ctx.fillRect(i * pw + 1, 0, pw - 2, 512);
      // 柔和木纹
      ctx.strokeStyle = isNight ? 'rgba(18,12,32,0.22)' : 'rgba(42,30,62,0.16)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 6; g++) {
        ctx.beginPath();
        const gx = i * pw + 4 + g * ((pw - 8) / 5);
        ctx.moveTo(gx, 0);
        ctx.bezierCurveTo(gx + 3, 170, gx - 3, 340, gx + 1, 512);
        ctx.stroke();
      }
      // 拼接横缝
      const seamY = ((i * 173 + 90) % 420) + 45;
      ctx.fillStyle = isNight ? 'rgba(14,10,26,0.45)' : 'rgba(40,30,58,0.28)';
      ctx.fillRect(i * pw, seamY, pw, 2);
    }

    // 墙角柔和紫调环境光遮蔽 (AO) + 中心暖紫柔光
    const rg = ctx.createRadialGradient(260, 240, 30, 256, 256, 360);
    rg.addColorStop(0, isNight ? 'rgba(148,108,225,0.18)' : 'rgba(218,198,245,0.18)');
    rg.addColorStop(1, isNight ? 'rgba(12,8,24,0.46)' : 'rgba(35,24,56,0.28)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 512, 512);

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createIvanWallTexture(isNight) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    if (isNight) {
      g.addColorStop(0, '#33274e');
      g.addColorStop(0.55, '#433368');
      g.addColorStop(1, '#261d3c');
    } else {
      g.addColorStop(0, '#7c6d99');
      g.addColorStop(0.55, '#9687b5');
      g.addColorStop(1, '#6a5b88');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // 微妙灯带氛围光晕
    const glow = ctx.createRadialGradient(128, 125, 12, 128, 130, 145);
    glow.addColorStop(0, isNight ? 'rgba(168,118,255,0.22)' : 'rgba(235,222,255,0.16)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 256, 256);

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createNightSkyTexture() {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#0e1028');
    g.addColorStop(0.6, '#1f1d48');
    g.addColorStop(1, '#3b2868');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    // 细腻星光 + 弯月
    ctx.fillStyle = '#fff5d6';
    ctx.beginPath();
    ctx.arc(185, 62, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#151536';
    ctx.beginPath();
    ctx.arc(192, 57, 14, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 48; i++) {
      const sx = (i * 53 + 17) % 240 + 8;
      const sy = (i * 89 + 11) % 180 + 8;
      const sr = (i % 3 === 0) ? 1.6 : 0.9;
      ctx.fillStyle = `rgba(245,240,255,${0.35 + (i % 5) * 0.14})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // =========================================================================
  // Room 08: iivvaannxx/my-room (紫夜卧室 · 1.5× 扩展版，家具 1:1 零拉伸)
  // =========================================================================
  async function buildIvan(scene) {
    const pack = window.PACK_IVAN;
    const group = new THREE.Group();
    scene.add(group);
    const floorPlane = createFloorPlane(scene, 24);

    const S = 3.2; // 1.5× 扩展后 4.5 × 4.5 模型单位 => 14.4 × 14.4 世界单位
    const FLOOR_Y_MODEL = 0.123;
    const HALF = 2.25; // 原 1.5 × 1.5 = 2.25
    const WALL_H = 2.625;
    const THICK = 0.14;

    const inner = new THREE.Group();
    inner.scale.setScalar(S);
    inner.position.set(0, -FLOOR_Y_MODEL * S, 0);
    group.add(inner);

    // 1) 构建 1.5× 扩展房壳（底板 + 背墙 -Z + 带窗右墙 +X + 踢脚线 + 窗外星空）
    const shellGroup = new THREE.Group();
    shellGroup.name = 'IvanExpandedShell';
    inner.add(shellGroup);

    const floorDayTex = createIvanWoodFloorTexture(false);
    const floorNightTex = createIvanWoodFloorTexture(true);
    const wallDayTex = createIvanWallTexture(false);
    const wallNightTex = createIvanWallTexture(true);
    const skyTex = createNightSkyTexture();

    const floorMat = new THREE.MeshBasicMaterial({ map: floorDayTex });
    const wallMat = new THREE.MeshBasicMaterial({ map: wallDayTex });
    const trimMat = new THREE.MeshBasicMaterial({ color: 0x4b3a66 });
    const outerSideMat = new THREE.MeshBasicMaterial({ color: 0x241a38 });
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTex });

    // 地板（顶面精确齐平 y = FLOOR_Y_MODEL = 0.123）
    const floorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(HALF * 2 + THICK, FLOOR_Y_MODEL + 0.04, HALF * 2 + THICK),
      [outerSideMat, outerSideMat, floorMat, outerSideMat, outerSideMat, outerSideMat]
    );
    floorMesh.position.set(THICK * 0.5, (FLOOR_Y_MODEL - 0.04) * 0.5, -THICK * 0.5);
    shellGroup.add(floorMesh);

    // 背墙（z = -HALF）
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(HALF * 2 + THICK, WALL_H, THICK),
      [outerSideMat, outerSideMat, trimMat, outerSideMat, wallMat, outerSideMat]
    );
    backWall.position.set(THICK * 0.5, WALL_H * 0.5, -HALF - THICK * 0.5);
    shellGroup.add(backWall);

    // 右墙（x = +HALF），为原版 Windows 留出真实窗洞（z ∈ [-0.79, 0.72], y ∈ [0.95, 2.52]）
    const winZ0 = -0.715, winZ1 = 0.640, winY0 = 0.985, winY1 = 2.480;
    const rightX = HALF + THICK * 0.5;
    const addRightPanel = (z0, z1, y0, y1) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(THICK, y1 - y0, z1 - z0),
        [outerSideMat, wallMat, trimMat, outerSideMat, outerSideMat, outerSideMat]
      );
      m.position.set(rightX, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
      shellGroup.add(m);
    };
    addRightPanel(-HALF, winZ0, 0, WALL_H);       // 窗北墙柱
    addRightPanel(winZ1, HALF, 0, WALL_H);        // 窗南墙柱
    addRightPanel(winZ0, winZ1, 0, winY0);        // 窗下墙裙
    addRightPanel(winZ0, winZ1, winY1, WALL_H);   // 窗上过梁

    // 窗外星空背板
    const skyPane = new THREE.Mesh(
      new THREE.PlaneGeometry(winZ1 - winZ0 + 0.04, winY1 - winY0 + 0.04),
      skyMat
    );
    skyPane.rotation.y = -Math.PI / 2;
    skyPane.position.set(HALF + THICK - 0.01, (winY0 + winY1) * 0.5, (winZ0 + winZ1) * 0.5);
    shellGroup.add(skyPane);

    // 墙脚线与墙顶收口线条
    const baseBack = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 0.09, 0.025), trimMat);
    baseBack.position.set(0, FLOOR_Y_MODEL + 0.045, -HALF + 0.012);
    shellGroup.add(baseBack);
    const baseRight = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, HALF * 2), trimMat);
    baseRight.position.set(HALF - 0.012, FLOOR_Y_MODEL + 0.045, 0);
    shellGroup.add(baseRight);

    // 2) 并行解码 7 个独立 GLB 并应用 UV2 烘焙日夜材质（家具严格 1:1 零拉伸）
    const parts = ['room', 'bed', 'chair', 'furniture', 'props1', 'props2', 'tech'];
    const gltfs = await Promise.all(parts.map((p) => window.RoomManager.parseGzipGlb(pack.glb[p])));
    const shaderMats = [];

    const mainScreenTex = window.RoomManager.createDynamicScreenTex('Purr & Mew OS', '✨ 08 紫夜代码屋', '#1c1538', '#7d4cdb');
    const auxScreenTex = window.RoomManager.createDynamicScreenTex('Lo-Fi Radio', '🐾 猫猫夜间巡逻中', '#231942', '#9f68e8');
    const phoneScreenTex = window.RoomManager.createDynamicScreenTex('98%', '⚡ Charging', '#162436', '#46d1a4');
    const danaTex = window.RoomManager.loadDataTexture(pack.tex.dana, false);

    // 1.5× 间距位移：
    // - 书桌+抽屉柜+书架+数码外设簇：紧贴新背墙 z = -2.25，向 -X 留出宽敞右侧过道
    // - 电竞椅：随书桌位移并留足舒适腿部空间
    // - 单人床+背包+手机簇：紧贴新右墙 x = +2.25，向 +Z 推出扩大 1.5× 中央活动区
    // - 窗户：紧贴新右墙 x = +2.25（1:1 原尺寸零拉伸）
    const CLUSTER_SHIFT = {
      room:      { x:  0.75, y: 0, z:  0.00 },
      furniture: { x: -0.50, y: 0, z: -0.82 },
      props1:    { x: -0.50, y: 0, z: -0.82 },
      props2:    { x: -0.50, y: 0, z: -0.82 },
      tech:      { x: -0.50, y: 0, z: -0.82 },
      chair:     { x: -0.50, y: 0, z: -0.68 },
      bed:       { x:  0.75, y: 0, z:  0.52 }
    };

    let chairSeatPivot = null;
    const chairSeatRefs = [];

    parts.forEach((p, idx) => {
      const root = gltfs[idx].scene;
      const colTex = window.RoomManager.loadDataTexture(pack.tex.color[p], false);
      const lmTex = window.RoomManager.loadDataTexture(pack.tex.lightmap[p], false);
      const bakeMat = createUv2DayNightMaterial(colTex, lmTex, false);
      shaderMats.push(bakeMat);

      root.traverse((obj) => {
        if (!obj.isMesh) return;
        const norm = (obj.name || '').replace(/[_\s]+/g, ' ').trim();
        if (p === 'room' && (norm === 'Walls' || norm === 'World Floor')) {
          obj.visible = false;
          return;
        }
        if (obj.geometry && !obj.geometry.attributes.uv2 && obj.geometry.attributes.uv) {
          obj.geometry.setAttribute('uv2', obj.geometry.attributes.uv);
        }
        if (norm === 'Keyboard Light') {
          obj.material = new THREE.MeshBasicMaterial({ color: 0xccddbf, side: THREE.DoubleSide });
        } else if (norm === 'Main Monitor Screen') {
          obj.material = new THREE.MeshBasicMaterial({ map: mainScreenTex, side: THREE.DoubleSide });
        } else if (norm === 'Auxiliary Monitor Screen') {
          obj.material = new THREE.MeshBasicMaterial({ map: auxScreenTex, side: THREE.DoubleSide });
        } else if (norm === 'Phone Screen') {
          obj.material = new THREE.MeshBasicMaterial({ map: phoneScreenTex, side: THREE.DoubleSide });
        } else if (norm === 'Dana') {
          obj.material = new THREE.MeshBasicMaterial({ map: danaTex, color: 0xb89ad6, side: THREE.DoubleSide });
        } else {
          obj.material = bakeMat;
        }
        if (p === 'chair' && /Chair Seat/i.test(norm)) {
          chairSeatRefs.push(obj);
        }
      });

      const sh = CLUSTER_SHIFT[p];
      root.position.set(sh.x, sh.y, sh.z);
      inner.add(root);
    });

    if (chairSeatRefs.length) {
      chairSeatPivot = window.RoomManager.createCenterPivotY(chairSeatRefs[0]);
    }

    const staticObstacles = [
      { type: 'box', id: '紫夜电脑书桌', name: '紫夜电脑书桌', minX: -6.25, maxX:  2.35, minY: 0, maxY: 2.38, minZ: -6.95, maxZ: -5.05, x: -1.95, z: -6.00, topY: 2.38, scratchX: -0.13, scratchZ: -5.70, scratchY: 2.42 },
      { type: 'box', id: '紫夜电竞椅',   name: '紫夜电竞椅',   minX: -0.50, maxX:  1.72, minY: 0, maxY: 1.65, minZ: -5.55, maxZ: -3.30, x:  0.61, z: -4.42, topY: 1.65 },
      { type: 'box', id: '紫夜单人床',   name: '紫夜单人床',   minX:  0.24, maxX:  6.65, minY: 0, maxY: 1.98, minZ:  2.98, maxZ:  6.45, x:  3.45, z:  4.72, topY: 1.98 },
      { type: 'box', id: '双肩背包',     name: '双肩背包',     minX: -1.05, maxX:  0.28, minY: 0, maxY: 1.75, minZ:  5.00, maxZ:  6.32, x: -0.38, z:  5.66, topY: 1.75 }
    ];

    let nightTarget = 0;
    let nightCurr = 0;

    return {
      id: 'ivan',
      name: '08 · 紫夜卧室 (1.5×)',
      rootGroup: group,
      floorPlane,
      bounds: { minX: -6.65, maxX: 6.65, minZ: -6.65, maxZ: 6.65 },
      staticObstacles,
      obstacles: staticObstacles.slice(),
      builtInBeds: [
        { name: '紫夜单人床', x: 3.35, z: 4.75, surfaceY: 1.98, r: 2.10 }
      ],
      camPortrait: new THREE.Vector3(-25.0, 18.8, 25.5),
      camLandscape: new THREE.Vector3(-18.8, 14.2, 19.2),
      target: new THREE.Vector3(0.0, 2.2, 0.0),
      catScale: [1.82, 1.38],
      spawns: [
        { x: -3.4, z: -1.2 }, { x:  2.6, z: -0.6 },
        { x: -3.0, z:  3.0 }, { x: -0.2, z:  0.4 }
      ],
      defaultDecor: [
        { type: 'food_bowl',    x: -4.8, z:  1.6, rotY:  0.20 },
        { type: 'litter_box',   x: -5.2, z:  5.2, rotY:  0.35 },
        { type: 'cat_tree',     x:  5.2, z: -4.8, rotY: -0.65 },
        { type: 'cat_bed',      x: -4.8, z: -2.2, rotY:  0.45 },
        { type: 'scratch_ball', x:  2.4, z:  0.8, rotY:  0.00 }
      ],
      bgDay: '#2a223a',
      bgNight: '#0c0818',
      setDayNight(isNight) {
        nightTarget = isNight ? 1.0 : 0.0;
        floorMat.map = isNight ? floorNightTex : floorDayTex;
        floorMat.needsUpdate = true;
        wallMat.map = isNight ? wallNightTex : wallDayTex;
        wallMat.needsUpdate = true;
        trimMat.color.setHex(isNight ? 0x302348 : 0x5c4c7a);
        outerSideMat.color.setHex(isNight ? 0x161026 : 0x32264a);
      },
      update(dt, t) {
        nightCurr += (nightTarget - nightCurr) * Math.min(1, dt * 6);
        for (let i = 0; i < shaderMats.length; i++) {
          shaderMats[i].uniforms.uNightMix.value = nightCurr;
        }
        if (chairSeatPivot) {
          chairSeatPivot.rotation.y = Math.sin(t * 0.55) * 0.24;
        }
      }
    };
  }

  // =========================================================================
  // Chapter 6 #13: Anuj0720/anuj-room-folio (暖橘小屋 · 整体网格 1:1 原比例)
  // =========================================================================
  async function buildAnuj(scene) {
    const pack = window.PACK_ANUJ;
    const group = new THREE.Group();
    scene.add(group);
    const floorPlane = createFloorPlane(scene, 24);

    const gltf = await window.RoomManager.parseGzipGlb(pack.glb.room);
    const model = gltf.scene;

    const firstDayTex = window.RoomManager.loadDataTexture(pack.tex.firstDay, false);
    const secondDayTex = window.RoomManager.loadDataTexture(pack.tex.secondDay, false);
    const firstNightTex = window.RoomManager.loadDataTexture(pack.tex.firstNight, false);
    const secondNightTex = window.RoomManager.loadDataTexture(pack.tex.secondNight, false);

    const firstMat = window.RoomManager.createBakedLightMapMaterial({
      day: firstDayTex, night: firstNightTex, initialNight: 0.0
    });
    const secondMat = window.RoomManager.createBakedLightMapMaterial({
      day: secondDayTex, night: secondNightTex, initialNight: 0.0
    });

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xdff2ff, transparent: true, opacity: 0.22,
      roughness: 0.08, metalness: 0.10, depthWrite: false
    });
    const posterGlassMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.06, depthWrite: false
    });

    const posterMap = {
      poster1_photo: window.RoomManager.loadDataTexture(pack.tex.poster1, false),
      poster2_photo: window.RoomManager.loadDataTexture(pack.tex.poster2, false),
      poster3_photo: window.RoomManager.loadDataTexture(pack.tex.poster3, false),
      poster4_photo: window.RoomManager.loadDataTexture(pack.tex.poster4, false)
    };

    const imacTex = window.RoomManager.createDynamicScreenTex('Anuj Studio', '🍑 13 暖橘治愈屋', '#4d2a22', '#e07a5f');
    imacTex.center.set(0.5, 0.5);
    imacTex.rotation = -Math.PI / 2;
    const macTex = window.RoomManager.createDynamicScreenTex('Purr & Mew', '🐾 暖橘小屋工作台', '#3d243b', '#f2a365');
    const tvTex = window.RoomManager.createDynamicScreenTex('Cat TV Live', '⚽ 周末治愈频道', '#1e352f', '#52b788');

    const SECOND_EXTRAS = ['linkedin', 'x_bilboard', 'leetcode', 'github'];
    let chairTopObj = null;

    model.traverse((child) => {
      if (!child.isMesh) return;
      const rawName = child.name || '';
      const name = rawName.toLowerCase();

      if (name.includes('background')) {
        child.visible = false;
        return;
      }
      if (name.includes('showcase_glass')) {
        child.material = glassMat;
        child.renderOrder = 20;
        return;
      }
      if (name.includes('screen_glass')) {
        child.material = posterGlassMat;
        return;
      }
      if (posterMap[rawName]) {
        child.material = new THREE.MeshBasicMaterial({
          map: posterMap[rawName],
          polygonOffset: true,
          polygonOffsetFactor: -8,
          polygonOffsetUnits: -8
        });
        return;
      }
      if (name === 'imac_screen') {
        child.material = new THREE.MeshBasicMaterial({ map: imacTex });
        return;
      }
      if (name === 'mac_screen') {
        child.material = new THREE.MeshBasicMaterial({ map: macTex });
        return;
      }
      if (name === 'tv_screen_raycast') {
        child.material = new THREE.MeshBasicMaterial({ map: tvTex });
        return;
      }
      if (name.includes('hologram_screen')) {
        child.visible = false;
        return;
      }

      if (name.includes('first')) {
        child.material = firstMat;
      } else if (name.includes('second') || SECOND_EXTRAS.some((k) => name.includes(k))) {
        child.material = secondMat;
      } else {
        child.material = secondMat;
      }

      if (name.includes('chair_top')) {
        chairTopObj = child;
      }
    });

    // 整体合并网格严格 1:1 等比缩放，绝不拉伸（室内地板 y=1.17 -> 世界 y=0）
    const S = 0.68;
    const CX = 3.398;
    const CZ = 3.280;
    const FLOOR_Y = 1.170;
    model.scale.setScalar(S);
    model.position.set(-CX * S, -FLOOR_Y * S, -CZ * S);
    group.add(model);

    let chairPivot = null;
    if (chairTopObj) {
      chairPivot = window.RoomManager.createCenterPivotY(chairTopObj);
    }

    // 暖橘小屋核心家具碰撞盒（1:1 世界坐标）
    const staticObstacles = [
      { type: 'box', id: '暖橘电脑书桌', name: '暖橘电脑书桌', minX: -5.60, maxX: -2.65, minY: 0, maxY: 2.65, minZ: -5.40, maxZ:  3.25, x: -4.12, z: -1.08, topY: 2.65, scratchSpots: [{ name: '暖橘电脑键盘', x: -3.95, z: 0.15, y: 2.65 }, { name: '暖橘桌面鼠标垫', x: -4.12, z: -1.08, y: 2.65 }] },
      { type: 'box', id: '暖橘电竞椅',   name: '暖橘电竞椅',   minX: -3.45, maxX: -1.55, minY: 0, maxY: 2.15, minZ: -1.65, maxZ:  0.65, x: -2.50, z: -0.50, topY: 2.15 },
      { type: 'box', id: '展示玻璃柜',   name: '展示玻璃柜',   minX: -5.55, maxX: -3.45, minY: 0, maxY: 5.55, minZ:  3.80, maxZ:  6.05, x: -4.50, z:  4.92, topY: 5.55 },
      { type: 'box', id: '暖橘电视矮柜', name: '暖橘电视矮柜', minX: -2.40, maxX:  1.85, minY: 0, maxY: 2.10, minZ: -5.65, maxZ: -3.65, x: -0.28, z: -4.65, topY: 2.10 },
      { type: 'box', id: '暖橘单人床',   name: '暖橘单人床',   minX:  2.08, maxX:  5.80, minY: 0, maxY: 1.85, minZ: -5.53, maxZ:  1.14, x:  3.94, z: -2.20, topY: 1.85 }
    ];

    let nightTarget = 0;
    let nightCurr = 0;

    return {
      id: 'anuj',
      name: '13 · 暖橘小屋 (1:1)',
      rootGroup: group,
      floorPlane,
      bounds: { minX: -5.15, maxX: 5.85, minZ: -5.15, maxZ: 5.85 },
      staticObstacles,
      obstacles: staticObstacles.slice(),
      builtInBeds: [
        { name: '暖橘单人床', x: 3.94, z: -2.20, surfaceY: 1.85, r: 1.80 }
      ],
      camPortrait: new THREE.Vector3(24.5, 18.2, 24.8),
      camLandscape: new THREE.Vector3(18.5, 13.8, 19.0),
      target: new THREE.Vector3(0.0, 2.2, 0.0),
      catScale: [1.72, 1.32],
      spawns: [
        { x:  0.6, z:  1.4 }, { x:  2.8, z:  3.2 },
        { x: -1.2, z:  3.4 }, { x:  0.8, z: -1.2 }
      ],
      defaultDecor: [
        { type: 'food_bowl',    x: -0.5, z:  4.9, rotY:  0.00 },
        { type: 'litter_box',   x:  5.2, z:  4.9, rotY: -0.45 },
        { type: 'cat_tree',     x: -2.6, z:  4.7, rotY:  0.35 },
        { type: 'cat_bed',      x:  5.0, z:  1.1, rotY: -0.30 },
        { type: 'scratch_ball', x:  1.3, z:  1.0, rotY:  0.00 }
      ],
      bgDay: '#e8d8cc',
      bgNight: '#120e1c',
      setDayNight(isNight) {
        nightTarget = isNight ? 1.0 : 0.0;
      },
      update(dt, t) {
        nightCurr += (nightTarget - nightCurr) * Math.min(1, dt * 6);
        firstMat.uniforms.uNightMix.value = nightCurr;
        secondMat.uniforms.uNightMix.value = nightCurr;
        if (chairPivot) {
          chairPivot.rotation.y = Math.sin(t * 0.5) * 0.22;
        }
      }
    };
  }

  async function buildRoom(roomId, scene) {
    if (roomId === 'ivan') return buildIvan(scene);
    if (roomId === 'anuj') return buildAnuj(scene);
    throw new Error('Unknown extra roomId: ' + roomId);
  }

  return { buildRoom };
})();
