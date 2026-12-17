/**
 * Sooah 1:1 家具拆散拉大间距·空旷舒适版紫色猫屋 (v8.0)
 *
 * 【核心升级】：
 * 1. 完整保留 Room_Portfolio.glb 的 1:1 原版模型、8 张昼夜烘焙贴图与 Shader、
 *    动态风扇/摇摆电脑椅/游动小鱼/实时挂钟，绝不破坏原版治愈系粉紫画风；
 * 2. 运行时解析 First / Third / Fourth 合并网格的独立三维连通块，隐藏原本狭小的旧墙壳与旧水池，
 *    将原有挤在一起的家具簇（电脑书桌组、电钢琴+窗户+卡比组、鱼缸圆凳组、Welcome地毯、外墙木牌）
 *    拆散并大幅拉开彼此间距，摆放在 11.2 × 11.2（约 4 倍面积）的同色系通透空间内；
 * 3. 铺设干净无残留阴影印的暖木地板 + 奶油紫双墙 + 家具落地柔和接触阴影，
 *    四只猫猫（七七 / 奶油 / coco / 麻薯）拥有大片开阔活动通道！
 */
window.SooahRoom = (function () {
  'use strict';

  function createBakedWallTexture(isBackWall) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 512;
    const ctx = cv.getContext('2d');
    // 柔粉紫墙面底色（还原 Sooah Cycles 烘焙粉紫漫反射）
    ctx.fillStyle = '#e7d5f2';
    ctx.fillRect(0, 0, 512, 512);
    // 墙角柔和紫调环境光遮蔽（AO）：后墙左侧是墙角，左墙右侧是墙角
    const cornerX = isBackWall ? 0 : 512;
    const cornerGrad = ctx.createLinearGradient(cornerX, 0, isBackWall ? 260 : 252, 0);
    cornerGrad.addColorStop(0, 'rgba(130, 96, 168, 0.28)');
    cornerGrad.addColorStop(0.45, 'rgba(155, 120, 190, 0.10)');
    cornerGrad.addColorStop(1, 'rgba(155, 120, 190, 0.0)');
    ctx.fillStyle = cornerGrad;
    ctx.fillRect(0, 0, 512, 512);
    // 顶檐下方柔和阴影
    const topGrad = ctx.createLinearGradient(0, 0, 0, 130);
    topGrad.addColorStop(0, 'rgba(115, 78, 148, 0.26)');
    topGrad.addColorStop(0.5, 'rgba(135, 96, 162, 0.09)');
    topGrad.addColorStop(1, 'rgba(135, 96, 162, 0.0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, 512, 130);
    // 踢脚线底部柔和 AO
    const botGrad = ctx.createLinearGradient(0, 420, 0, 512);
    botGrad.addColorStop(0, 'rgba(120, 88, 152, 0.0)');
    botGrad.addColorStop(1, 'rgba(120, 88, 152, 0.16)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, 420, 512, 92);
    // 午后暖阳光斜照光晕（模仿图4窗户斜射暖光）
    const sunGrad = ctx.createRadialGradient(
      isBackWall ? 370 : 190, 185, 20,
      isBackWall ? 350 : 210, 210, 270
    );
    sunGrad.addColorStop(0, 'rgba(255, 240, 224, 0.34)');
    sunGrad.addColorStop(0.55, 'rgba(255, 232, 214, 0.12)');
    sunGrad.addColorStop(1, 'rgba(255, 232, 214, 0.0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, 512, 512);
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createWoodCorniceTexture() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#dca282';
    ctx.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 42; i++) {
      const y = (i / 42) * 128;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130,68,42,0.10)' : 'rgba(255,232,210,0.08)';
      ctx.fillRect(0, y, 512, 2.5);
    }
    // 斜向日光与暗部层次
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, 'rgba(255,238,218,0.22)');
    g.addColorStop(0.52, 'rgba(255,238,218,0.10)');
    g.addColorStop(0.62, 'rgba(120,66,52,0.18)');
    g.addColorStop(1, 'rgba(140,80,62,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 128);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createPlankDeckTexture(isNight) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 512;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = isNight ? '#72556b' : '#e6b898';
    ctx.fillRect(0, 0, 512, 512);
    const planks = 6, h = 512 / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(90,45,35,0.055)';
      ctx.fillRect(0, y, 512, h);
      ctx.strokeStyle = isNight ? 'rgba(38,22,48,0.42)' : 'rgba(148,92,68,0.30)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSoftShadowTexture() {
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 128;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
    g.addColorStop(0, 'rgba(65, 38, 72, 0.28)');
    g.addColorStop(0.6, 'rgba(65, 38, 72, 0.12)');
    g.addColorStop(1, 'rgba(65, 38, 72, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    return tex;
  }

  function createScreenTexture() {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 160;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 256, 160);
    g.addColorStop(0, '#c78cff'); g.addColorStop(1, '#ffaad8');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillRect(20, 24, 216, 112);
    ctx.fillStyle = '#6c4796';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('~ Sooah Airy Room ~', 128, 76);
    ctx.font = '14px sans-serif';
    ctx.fillStyle = '#9c6bc4';
    ctx.fillText('🐾 七七 · 奶油 · coco · 麻薯', 128, 108);
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.flipY = false;
    return tex;
  }

  function buildSooahRoom(scene, onReady, onError) {
    const ROOM_SCALE = 1.0;
    const FLOOR_Y_OFFSET = -0.526 * ROOM_SCALE;

    // v9.5: 房间扩大 1.3 倍（约 14.6 × 14.6），家具间距同比例扩大并向下取整，家具保持原版 1:1 比例不畸变
    const E13 = 1.3;
    const flr = (v) => Math.sign(v) * Math.floor(Math.abs(v) * E13 * 10) / 10;
    const SHIFT_LEFT  = new THREE.Vector3(-3.60, 0, flr(0.25)); // 贴齐新左墙内壁
    const SHIFT_FISH  = new THREE.Vector3(flr(-0.90), 0, flr(2.35)); // 鱼缸 + 圆木凳
    const SHIFT_PIANO = new THREE.Vector3(flr(1.65), 0, -2.80); // 移出后墙表面，完整露出木窗框、拉起百叶帘与sooah字母
    const SHIFT_RUG   = new THREE.Vector3(flr(0.45), 0, flr(2.25)); // Welcome 地毯
    const SHIFT_SIGN  = new THREE.Vector3(-3.31, 0, flr(1.25)); // 贴齐左墙内壁（移出墙体防穿模）

    // 不可见射线检测地面（供 Cozy Room 拖拽家具用）
    const floorPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    floorPlane.rotation.x = -Math.PI / 2;
    floorPlane.position.set(0.1, 0.001, -0.15);
    scene.add(floorPlane);

    // === 1. 新建干净通透的 Sooah 同风格建筑外壳（11.2 × 11.2） ===
    const shellGroup = new THREE.Group();
    const deckDayTex   = createPlankDeckTexture(false);
    const deckNightTex = createPlankDeckTexture(true);
    const deckMat   = new THREE.MeshStandardMaterial({ map: deckDayTex, roughness: 0.74 });
    const leftWallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: createBakedWallTexture(false), roughness: 0.88 });
    const backWallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: createBakedWallTexture(true), roughness: 0.88 });
    const trimMat   = new THREE.MeshStandardMaterial({ color: 0xf4e4d8, map: createWoodCorniceTexture(), roughness: 0.64 });
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0xe8d9ef, roughness: 0.86 });
    const winSkyMat = new THREE.MeshBasicMaterial({ color: 0x8695c9 });

    // 主地板（v9.5 扩大 1.3 倍 -> 14.75 × 14.75）：X ∈ [-7.28, 7.48], Z ∈ [-7.53, 7.23]
    const mainFloor = new THREE.Mesh(new THREE.BoxGeometry(14.75, 0.30, 14.75), deckMat);
    mainFloor.position.set(0.10, -0.15, -0.15);
    mainFloor.receiveShadow = true;

    // 底部奶油白底座
    const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(15.85, 0.78, 15.85), plinthMat);
    basePlinth.position.set(0.05, -0.68, -0.20);

    // 左墙（内壁 X = -7.05）与后墙（内壁 Z = -7.40）
    const WALL_H = 7.65, WALL_T = 0.56;
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(WALL_T, WALL_H, 15.30), leftWallMat);
    leftWall.position.set(-7.28, WALL_H * 0.5 - 0.16, -0.18);
    leftWall.receiveShadow = true;
    const leftCornice = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.72, 15.70), trimMat);
    leftCornice.castShadow = true;
    leftCornice.position.set(-7.28, WALL_H + 0.08, -0.18);
    const leftBaseboard = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.36, 14.65), plinthMat);
    leftBaseboard.position.set(-6.96, 0.18, -0.15);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(15.30, WALL_H, WALL_T), backWallMat);
    backWall.position.set(0.12, WALL_H * 0.5 - 0.16, -7.58);
    backWall.receiveShadow = true;
    const backCornice = new THREE.Mesh(new THREE.BoxGeometry(15.70, 0.72, 0.92), trimMat);
    backCornice.castShadow = true;
    backCornice.position.set(0.12, WALL_H + 0.08, -7.58);
    const backBaseboard = new THREE.Mesh(new THREE.BoxGeometry(14.65, 0.36, 0.10), plinthMat);
    backBaseboard.position.set(0.10, 0.18, -7.26);

    // 移动后原版窗户背后的柔光天空/夜空衬板
    const winBacking = new THREE.Mesh(new THREE.PlaneGeometry(2.48, 2.96), winSkyMat);
    winBacking.position.set(3.07, 4.35, -7.292);

    shellGroup.add(
      mainFloor, basePlinth,
      leftWall, leftCornice, leftBaseboard,
      backWall, backCornice, backBaseboard,
      winBacking
    );

    // 给拆散移位后的原版家具补柔和落地接触阴影，让家具贴地自然
    const shadowTex = createSoftShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    function addGroundShadow(x, z, w, d) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), shadowMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.008, z);
      m.userData._isHelper = true;
      shellGroup.add(m);
    }
    addGroundShadow(-5.90, -1.15, 2.8, 5.8); // 电脑桌 + 抽屉柜
    addGroundShadow(-4.55, -1.50, 1.9, 1.9); // 电脑椅
    addGroundShadow(-1.80,  4.15, 1.6, 1.6); // 鱼缸圆凳
    addGroundShadow( 3.00, -6.40, 4.2, 2.2); // 电钢琴
    addGroundShadow( 3.53, -5.25, 1.5, 1.5); // 卡比公仔

    scene.add(shellGroup);

    // === 2. 拆散合并网格（First / Third / Fourth）并按家具簇拉大间距 ===
    function worldDeltaToLocal(matWorld, worldVec) {
      const inv = new THREE.Matrix4().copy(matWorld).invert();
      const p0 = new THREE.Vector3(0, 0, 0).applyMatrix4(inv);
      const p1 = worldVec.clone().applyMatrix4(inv);
      return p1.sub(p0);
    }

    function splitAndSpaceCombinedMesh(mesh) {
      const geom = mesh.geometry;
      const posAttr = geom.attributes.position;
      const idxAttr = geom.index;
      if (!posAttr || !idxAttr) return;

      const vCount = posAttr.count;
      const matW = mesh.matrixWorld;
      const wPos = new Float32Array(vCount * 3);
      const tmp = new THREE.Vector3();

      // 空间量化用于连通分量 Union-Find（精度 0.01）
      const keyMap = new Map();
      const vToNode = new Int32Array(vCount);
      let nodeCount = 0;

      for (let i = 0; i < vCount; i++) {
        const lx = posAttr.getX(i), ly = posAttr.getY(i), lz = posAttr.getZ(i);
        const key = Math.round(lx * 100) + ',' + Math.round(ly * 100) + ',' + Math.round(lz * 100);
        let nid = keyMap.get(key);
        if (nid === undefined) { nid = nodeCount++; keyMap.set(key, nid); }
        vToNode[i] = nid;

        tmp.set(lx, ly, lz).applyMatrix4(matW);
        wPos[i * 3] = tmp.x; wPos[i * 3 + 1] = tmp.y; wPos[i * 3 + 2] = tmp.z;
      }

      const parent = new Int32Array(nodeCount);
      for (let i = 0; i < nodeCount; i++) parent[i] = i;
      function find(x) {
        while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
        return x;
      }
      function union(a, b) {
        const ra = find(a), rb = find(b);
        if (ra !== rb) parent[rb] = ra;
      }

      const idxArr = idxAttr.array;
      for (let t = 0; t < idxArr.length; t += 3) {
        const a = vToNode[idxArr[t]], b = vToNode[idxArr[t + 1]], c = vToNode[idxArr[t + 2]];
        union(a, b); union(a, c);
      }

      // 统计每个连通块的世界包围盒
      const compBox = new Map();
      const vRoot = new Int32Array(vCount);
      for (let i = 0; i < vCount; i++) {
        const r = find(vToNode[i]);
        vRoot[i] = r;
        let b = compBox.get(r);
        const wx = wPos[i * 3], wy = wPos[i * 3 + 1], wz = wPos[i * 3 + 2];
        if (!b) {
          b = { minX: wx, maxX: wx, minY: wy, maxY: wy, minZ: wz, maxZ: wz };
          compBox.set(r, b);
        } else {
          if (wx < b.minX) b.minX = wx; if (wx > b.maxX) b.maxX = wx;
          if (wy < b.minY) b.minY = wy; if (wy > b.maxY) b.maxY = wy;
          if (wz < b.minZ) b.minZ = wz; if (wz > b.maxZ) b.maxZ = wz;
        }
      }

      // 预计算各簇局部位移
      const locLeft  = worldDeltaToLocal(matW, SHIFT_LEFT);
      const locFish  = worldDeltaToLocal(matW, SHIFT_FISH);
      const locPiano = worldDeltaToLocal(matW, SHIFT_PIANO);
      const locRug   = worldDeltaToLocal(matW, SHIFT_RUG);

      const compAction = new Map(); // root -> null(隐藏) | THREE.Vector3(局部偏移)
      const isFirst  = mesh.name === 'First';
      const isThird  = mesh.name === 'Third';

      compBox.forEach((b, r) => {
        const sx = b.maxX - b.minX;
        const sz = b.maxZ - b.minZ;
        const cx = (b.minX + b.maxX) * 0.5;
        const cy = (b.minY + b.maxY) * 0.5;
        const cz = (b.minZ + b.maxZ) * 0.5;

        // 隐藏狭小原版建筑壳（地板木条/旧墙/顶檐/旧底板）与旧水池圆盘
        if (isFirst && sx > 5.2 && sz > 5.2) { compAction.set(r, null); return; }
        if (isFirst && b.maxY < 0.12 && b.minY > -0.45 && (sx > 0.8 || sz > 0.8)) { compAction.set(r, null); return; }
        if (isThird && sx > 8.0 && sz > 8.0) { compAction.set(r, null); return; }

        // 1) Welcome 地毯
        if (isThird && cy < 0.85 && cz > -1.50 && cx > 0.20) {
          compAction.set(r, locRug); return;
        }
        // 2) 鱼缸圆木凳
        if (cx > -1.45 && cx < 0.05 && cz > 0.45 && cz < 1.95 && cy < 2.20) {
          compAction.set(r, locFish); return;
        }
        // 3) 后墙窗 + 电钢琴 + 落地灯
        if (isThird || (isFirst && cx > -0.55 && cz < -3.0)) {
          compAction.set(r, locPiano); return;
        }
        // 4) 其余全部归属左墙书桌工作区
        compAction.set(r, locLeft);
      });

      // 应用顶点偏移
      for (let i = 0; i < vCount; i++) {
        const d = compAction.get(vRoot[i]);
        if (d) {
          posAttr.setXYZ(i, posAttr.getX(i) + d.x, posAttr.getY(i) + d.y, posAttr.getZ(i) + d.z);
        }
      }
      posAttr.needsUpdate = true;

      // 过滤掉需要隐藏的旧外壳三角形
      const kept = [];
      for (let t = 0; t < idxArr.length; t += 3) {
        if (compAction.get(vRoot[idxArr[t]]) !== null) {
          kept.push(idxArr[t], idxArr[t + 1], idxArr[t + 2]);
        }
      }
      geom.setIndex(kept);
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
    }

    function shiftIndividualMesh(mesh, worldVec) {
      if (!mesh.parent) return;
      const d = worldDeltaToLocal(mesh.parent.matrixWorld, worldVec);
      mesh.position.add(d);
    }

    // === 3. 拆散拉大间距后的精确静态碰撞体 ===
    // v9.8.5: 按 Sooah 真实 3D 网格精确标定（含真实高度），粉紫电脑椅半径缩小 10%
    const staticObstacles = [
      { type: 'box',    name: 'Sooah电脑书桌', minX: -6.40, maxX: -4.60, minY: 0, maxY: 2.65, minZ: -3.40, maxZ:  2.20, x: -5.50, z: -0.60, r: 1.9 },
      { type: 'circle', name: '粉紫电脑椅',    x: -4.39, z: -1.52, r: 0.61, minY: 0, maxY: 3.30 },
      { type: 'circle', name: '圆凳鱼缸',      x: -2.00, z:  4.00, r: 0.65, minY: 0, maxY: 1.45 },
      { type: 'box',    name: '粉紫电子琴',    minX:  1.50, maxX:  4.50, minY: 0, maxY: 5.20, minZ: -7.40, maxZ: -6.20, x:  3.00, z: -6.80, r: 1.6 },
      { type: 'circle', name: '卡比公仔',      x:  3.53, z: -5.25, r: 0.58, minY: 0, maxY: 1.05 }
    ];

    // === 4. 原版 8 张昼夜烘焙贴图 + Shader ===
    const tl = new THREE.TextureLoader();
    const sets = ['First', 'Second', 'Third', 'Fourth'];
    const lower = ['first', 'second', 'third', 'fourth'];
    const roomMaterials = {};
    const vs = 'varying vec2 vUv; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vUv = uv; }';
    const fs = `
      uniform sampler2D uDay;
      uniform sampler2D uNight;
      uniform float uMixRatio;
      varying vec2 vUv;
      void main() {
        vec3 c = mix(texture2D(uDay, vUv).rgb, texture2D(uNight, vUv).rgb, uMixRatio);
        gl_FragColor = vec4(c, 1.0);
      }
    `;
    const offlinePack = window.PACK_SOOAH || window.SOOAH_OFFLINE_ASSETS || null;
    const texMap = offlinePack ? (offlinePack.tex || offlinePack.textures || {}) : {};
    sets.forEach((k, i) => {
      const dayUrl = texMap[lower[i] + '_day'] || ('assets/textures/day/' + lower[i] + '_day.webp');
      const nightUrl = texMap[lower[i] + '_night'] || ('assets/textures/night/' + lower[i] + '_night.webp');
      const td = tl.load(dayUrl);
      td.flipY = false; td.minFilter = THREE.LinearFilter; td.magFilter = THREE.LinearFilter;
      const tn = tl.load(nightUrl);
      tn.flipY = false; tn.minFilter = THREE.LinearFilter; tn.magFilter = THREE.LinearFilter;
      roomMaterials[k] = new THREE.ShaderMaterial({
        uniforms: { uDay: { value: td }, uNight: { value: tn }, uMixRatio: { value: 0.0 } },
        vertexShader: vs, fragmentShader: fs
      });
    });

    let fishMesh = null, chairTop = null, hourHand = null, minuteHand = null;
    const xAxisFans = [], yAxisFans = [];
    let targetMix = 0.0, currentMix = -1.0;

    const loader = new THREE.GLTFLoader();

    function handleLoadedGltf(gltf) {
      const root = gltf.scene;
      root.scale.setScalar(ROOM_SCALE);
      root.position.set(0, FLOOR_Y_OFFSET, 0);
      scene.add(root);
      root.updateMatrixWorld(true);

      const waterMat  = new THREE.MeshBasicMaterial({ color: 0x558bc8, transparent: true, opacity: 0.42, depthWrite: false });
      const glassMat  = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false });
      const whiteMat  = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const screenMat = new THREE.MeshBasicMaterial({ map: createScreenTexture() });

      const meshes = [];
      root.traverse((ch) => { if (ch.isMesh) meshes.push(ch); });

      meshes.forEach((ch) => {
        const n = ch.name || '';

        // 隐藏旧外围装饰（旧天空地垫、旧水池海草与石块）
        if (n === 'Second' || n.includes('Seaweed') || n.includes('Rock') || n.includes('Stone')) {
          ch.visible = false;
          return;
        }

        // 材质绑定
        if (n.includes('Water'))       ch.material = waterMat;
        else if (n.includes('Glass'))  ch.material = glassMat;
        else if (n.includes('Bubble')) ch.material = whiteMat;
        else if (n.includes('Screen')) ch.material = screenMat;
        else {
          for (let i = 0; i < sets.length; i++) {
            if (n.includes(sets[i])) {
              ch.material = roomMaterials[sets[i]];
              if (n.includes('Fan')) {
                if (n.includes('Fan_2') || n.includes('Fan_4')) xAxisFans.push(ch);
                else yAxisFans.push(ch);
              }
              break;
            }
          }
        }

        // 拆散合并大网格 vs 移动独立小部件（按世界包围盒坐标精准归类，防止琴键/字母漏网）
        if (n === 'First' || n === 'Third' || n === 'Fourth') {
          splitAndSpaceCombinedMesh(ch);
        } else if (n.includes('Hanging_Plank') || n.includes('About_Button') || n.includes('Contact_Button') || n.includes('My_Work_Button')) {
          shiftIndividualMesh(ch, SHIFT_SIGN);
        } else if (n.includes('Fish_') || n.includes('Bubble')) {
          shiftIndividualMesh(ch, SHIFT_FISH);
        } else {
          const wb = new THREE.Box3().setFromObject(ch);
          const wc = new THREE.Vector3();
          wb.getCenter(wc);
          // 修复浮空键盘：电脑键盘键帽归属 SHIFT_LEFT，仅后墙电钢琴琴键归属 SHIFT_PIANO
          const isDeskKeyboard = n.includes('Keyboard') || (n.includes('Key') && wc.x < -0.5);
          const isBackCluster = !isDeskKeyboard && (
            n.includes('Kirby') || n.includes('Piano') ||
            n.includes('Microphone') || n.includes('Name_Letter') ||
            n.includes('Curtain') || n.includes('Blind') ||
            (wc.x > -0.75 && wc.z < -2.65 && !n.includes('Chair'))
          );
          shiftIndividualMesh(ch, isBackCluster ? SHIFT_PIANO : SHIFT_LEFT);
        }

        // 移位完成后再记录动画初始坐标，并用真中心轴心包裹转椅防止左右平移
        if (n.includes('Fish_Fourth')) { fishMesh = ch; ch.userData.initPos = ch.position.clone(); }
        if (n.includes('Chair_Top'))   { chairTop = ch; }
        if (n.includes('Hour_Hand'))   hourHand = ch;
        if (n.includes('Minute_Hand')) minuteHand = ch;
      });

      // 给 Sooah 电脑椅创建严格居中垂直轴心（围绕椅柱原地旋转，绝不左右平移）
      if (chairTop && window.RoomManager && window.RoomManager.createCenterPivotY) {
        chairTop = window.RoomManager.createCenterPivotY(chairTop);
        chairTop.userData.initRotY = chairTop.rotation.y;
      } else if (chairTop) {
        chairTop.userData.initRotY = chairTop.rotation.y;
      }
      if (onReady) onReady(root);
    }

    async function loadOfflineGlb() {
      try {
        const glbB64 = offlinePack && (offlinePack.glb || offlinePack.glbGzipB64);
        if (!glbB64) {
          throw new Error('缺少离线资产包 js/assets/pack_sooah.js');
        }
        const binStr = atob(glbB64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        let ab;
        if (typeof DecompressionStream !== 'undefined') {
          const ds = new DecompressionStream('gzip');
          const writer = ds.writable.getWriter();
          writer.write(bytes);
          writer.close();
          ab = await new Response(ds.readable).arrayBuffer();
        } else {
          throw new Error('当前浏览器版本过旧，不支持原生 gzip 解压');
        }
        loader.parse(ab, '', handleLoadedGltf, function (err) {
          if (onError) onError(err);
        });
      } catch (err) {
        if (onError) onError(err);
      }
    }
    loadOfflineGlb();

    const dayBg = new THREE.Color('#201926'), nightBg = new THREE.Color('#09070f');
    const dayWall = new THREE.Color(0xffffff), nightWall = new THREE.Color(0x624e82);
    const dayTrim = new THREE.Color(0xf4e4d8), nightTrim = new THREE.Color(0x735260);
    const dayPlinth = new THREE.Color(0xe8d9ef), nightPlinth = new THREE.Color(0x423156);
    const daySky = new THREE.Color(0x8695c9), nightSky = new THREE.Color(0x21294f);

    function setDayNight(isNight) {
      targetMix = isNight ? 1.0 : 0.0;
      deckMat.map = isNight ? deckNightTex : deckDayTex;
      deckMat.needsUpdate = true;
    }

    function update(dt, elapsed, lights) {
      if (currentMix < 0 || Math.abs(currentMix - targetMix) > 0.002) {
        currentMix = currentMix < 0 ? targetMix : currentMix + (targetMix - currentMix) * Math.min(1, dt * 5.0);
        sets.forEach((k) => { roomMaterials[k].uniforms.uMixRatio.value = currentMix; });
        const rootScene = scene.isScene ? scene : (scene.parent && scene.parent.isScene ? scene.parent : null);
        if (rootScene && rootScene.background && rootScene.background.lerpColors) {
          rootScene.background.lerpColors(dayBg, nightBg, currentMix);
        }
        leftWallMat.color.lerpColors(dayWall, nightWall, currentMix);
        backWallMat.color.lerpColors(dayWall, nightWall, currentMix);
        trimMat.color.lerpColors(dayTrim, nightTrim, currentMix);
        plinthMat.color.lerpColors(dayPlinth, nightPlinth, currentMix);
        winSkyMat.color.lerpColors(daySky, nightSky, currentMix);
        if (lights) {
          lights.hemi.intensity = 0.66 - 0.34 * currentMix;
          lights.sun.intensity = 0.72 - 0.44 * currentMix;
          lights.purple.color.setHex(0xd48cff);
          lights.purple.intensity = 0.34 + 1.15 * currentMix;
        }
      }
      for (let i = 0; i < xAxisFans.length; i++) xAxisFans[i].rotation.x += dt * 4.2;
      for (let i = 0; i < yAxisFans.length; i++) yAxisFans[i].rotation.y += dt * 4.2;
      if (chairTop) chairTop.rotation.y = (chairTop.userData.initRotY || 0) + Math.sin(elapsed * 1.1) * 0.38;
      if (fishMesh) {
        fishMesh.position.y = fishMesh.userData.initPos.y + Math.sin(elapsed * 2.1) * 0.035;
        fishMesh.rotation.y = Math.sin(elapsed * 1.1) * 0.32;
      }
      if (hourHand && minuteHand) {
        const now = new Date();
        minuteHand.rotation.x = -(now.getMinutes() / 60) * Math.PI * 2;
        hourHand.rotation.x = -(((now.getHours() % 12) + now.getMinutes() / 60) / 12) * Math.PI * 2;
      }
    }

    return {
      obstacles: staticObstacles.slice(),
      staticObstacles,
      bounds: { minX: -6.5, maxX: 6.7, minZ: -6.7, maxZ: 6.3 },
      rugs: [{ minX: -0.70, maxX: 1.90, minZ: 1.40, maxZ: 3.60, topY: 0.058 }],
      floorPlane,
      setDayNight,
      update
    };
  }

  return { buildSooahRoom };
})();
