/**
 * 呼噜喵语馆 · 猫咪 3D 换装模块 (js/cat_outfits.js)
 * ------------------------------------------------------------
 * 架构说明（含未来 Unity 迁移对照注释）：
 * 1. 零侵入 `js/cat_mesh_data.js`（红线资产零改动）：运行时读取 cat.mesh.geometry 的
 *    顶点、法线、skinIndex、skinWeight 与 morphTargets，按解剖区域裁剪并执行边界平滑
 *    (Boundary Smoothing)，沿法线外扩生成真实蒙皮服装壳层（SkinnedMesh），
 *    直接绑定到猫猫的 22 根骨骼 skeleton 上，100% 跟随走路/坐下/睡觉/舔毛形变。
 * 2. 采用参数化躯干 UV + 512x512 高清程序化织物贴图（CanvasTexture），保证条纹、
 *    背带裤兜布、背部 X 交叉背带与毛绒纤维颗粒达到像素级清晰度，零锯齿。
 * 3. 立体雕塑配件（触角绒球、下巴卷曲系带、小翅膀、麦当劳红帽与 M 标、娃娃领、纽扣）
 *    挂载到对应骨骼节点（head / spine_chest / spine_mid），随呼吸与步态微动。
 * 4. [Unity 迁移注释]：
 *    - Skinned Garment Shell -> Unity SkinnedMeshRenderer 共享 Cat 的 bones[] 与 rootBone；
 *    - Bone Props -> 挂载到 head / spine_chest / spine_mid 的 Bone Socket 预制体；
 *    - 穿衣状态持久化 -> Web 正式版存 localStorage('purr_mew_cat_outfits_v1')，
 *      Unity 正式版统一写入 Application.persistentDataPath/cat_outfits.json。
 */
window.CatOutfits = (function () {
  'use strict';

  const OUTFIT_CATALOG = [
    { id: 'none', name: '原装', icon: '🐱', desc: '毛茸茸原生态' },
    { id: 'bee',  name: '小蜜蜂套装', icon: '🐝', desc: '触角兜帽 + 条纹背心 + 小翅膀' },
    { id: 'mcd',  name: '麦当劳店员', icon: '🍟', desc: '红色 M 帽 + 娃娃领 + 红背带裤' }
  ];

  const attachedMap = new Map();
  let fabricBumpTex = null;
  let beeVestTex = null;
  let mcdBodyTex = null;

  function getFabricBumpTexture() {
    if (fabricBumpTex) return fabricBumpTex;
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    let seed = 918273;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }
    for (let i = 0; i < 16000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = Math.floor(92 + rand() * 76);
      ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
      ctx.fillRect(x, y, 1.6, 1.6);
    }
    fabricBumpTex = new THREE.CanvasTexture(canvas);
    fabricBumpTex.wrapS = THREE.RepeatWrapping;
    fabricBumpTex.wrapT = THREE.RepeatWrapping;
    fabricBumpTex.repeat.set(5, 5);
    fabricBumpTex.needsUpdate = true;
    return fabricBumpTex;
  }

  /**
   * 躯干参数化 UV 映射：
   *   u ∈ [0, 1]：沿躯干纵轴 z ∈ [-0.19, 0.40]（0 = 后臀，1 = 前胸）
   *   v ∈ [0, 1]：沿躯干横截面环绕角（0.0 = 正背顶，0.25 = 左侧，0.50 = 正肚皮/正胸中线，0.75 = 右侧）
   */
  function computeTorsoUV(x, y, z) {
    const u = Math.max(0.002, Math.min(0.998, (z - (-0.19)) / (0.40 - (-0.19))));
    // 角度：top (+Y) -> 0，left (+X) -> 0.25，bottom (-Y) -> 0.5，right (-X) -> 0.75
    const cy = 0.268;
    let ang = Math.atan2(x, y - cy); // [-PI, PI], 0 at +Y, +PI/2 at +X, +-PI at -Y
    if (ang < 0) ang += Math.PI * 2;
    const v = ang / (Math.PI * 2);
    return [u, v];
  }

  // 生成 512x512 小蜜蜂毛绒条纹贴图（柔和丝绒质感的饱和暖黄 + 深巧克力棕）
  function getBeeVestTexture() {
    if (beeVestTex) return beeVestTex;
    const W = 512, H = 512;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // 底色：饱和暖黄毛绒
    ctx.fillStyle = '#ffc81e';
    ctx.fillRect(0, 0, W, H);

    // 4 条清晰均匀的深巧克力棕横向宽条纹（按 u 方向分布）
    const stripes = [
      [0.00, 0.14],  // 后摆滚边棕
      [0.26, 0.41],  // 后腰棕条
      [0.54, 0.69],  // 中胸棕条
      [0.82, 0.96]   // 前胸领口棕条
    ];
    for (let i = 0; i < stripes.length; i++) {
      const x0 = stripes[i][0] * W;
      const x1 = stripes[i][1] * W;
      const grad = ctx.createLinearGradient(x0, 0, x1, 0);
      grad.addColorStop(0.0, '#4a2612');
      grad.addColorStop(0.12, '#35190b');
      grad.addColorStop(0.88, '#35190b');
      grad.addColorStop(1.0, '#4a2612');
      ctx.fillStyle = grad;
      ctx.fillRect(x0, 0, x1 - x0, H);
    }

    // 叠加细腻毛绒颗粒，呈现真实毛绒玩具的蓬松柔光感
    let seed = 42421;
    function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    for (let i = 0; i < 24000; i++) {
      const px = rand() * W;
      const py = rand() * H;
      const light = rand() > 0.5;
      ctx.fillStyle = light ? 'rgba(255,250,220,0.09)' : 'rgba(40,18,5,0.08)';
      ctx.fillRect(px, py, 2.2, 2.2);
    }

    beeVestTex = new THREE.CanvasTexture(canvas);
    beeVestTex.encoding = THREE.sRGBEncoding;
    beeVestTex.wrapS = THREE.ClampToEdgeWrapping;
    beeVestTex.wrapT = THREE.RepeatWrapping;
    beeVestTex.anisotropy = 4;
    beeVestTex.needsUpdate = true;
    return beeVestTex;
  }

  // 生成 512x512 麦当劳店员套装高清贴图（亮黄短袖 + 红短裤 + 胸前红兜布 + 双肩背带 + 背部 X 交叉背带）
  function getMcdBodyTexture() {
    if (mcdBodyTex) return mcdBodyTex;
    const W = 512, H = 512;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const YELLOW = '#ffcc1c';
    const RED    = '#c91612';
    const RED_DK = '#9e100d';
    const STITCH = 'rgba(255, 224, 130, 0.45)';

    // 1. 全身亮黄短袖底色
    ctx.fillStyle = YELLOW;
    ctx.fillRect(0, 0, W, H);

    // 2. 后半身红色背带裤主体（z <= 0.025 -> u <= 0.365）
    const waistU = 0.365 * W;
    ctx.fillStyle = RED;
    ctx.fillRect(0, 0, waistU, H);

    // 腰线缝合压线
    ctx.fillStyle = RED_DK;
    ctx.fillRect(waistU - 5, 0, 5, H);
    ctx.strokeStyle = STITCH;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(waistU - 9, 0);
    ctx.lineTo(waistU - 9, H);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. 肚皮下方及正胸前红色兜布（v 在 0.50 附近为正下/正前胸中线）
    // 肚皮连接片：u ∈ [0.35, 0.82], v ∈ [0.37, 0.63]
    ctx.fillStyle = RED;
    ctx.fillRect(0.35 * W, 0.415 * H, 0.47 * W, 0.17 * H);
    // 前胸加宽圆润兜布：u ∈ [0.70, 0.90], v ∈ [0.34, 0.66]
    ctx.beginPath();
    ctx.roundRect(0.70 * W, 0.38 * H, 0.20 * W, 0.24 * H, 14);
    ctx.fill();

    // 兜布边缘缝线装饰
    ctx.strokeStyle = RED_DK;
    ctx.lineWidth = 3;
    ctx.strokeRect(0.71 * W, 0.39 * H, 0.18 * W, 0.22 * H);

    // 4. 两条红色肩带：从胸前兜布左右上角 (u=0.84, v=0.36/0.64) 绕过双肩到背部上方，并在背部交叉 (v=0/1 为正背顶)！
    ctx.strokeStyle = RED;
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 左侧肩带：胸前左角 (0.84, 0.36) -> 左肩顶 (0.72, 0.14) -> 跨过背顶 (0.52, 0.00 / 1.00) -> 落到后腰右侧 (0.35, 0.86)
    ctx.beginPath();
    ctx.moveTo(0.84 * W, 0.36 * H);
    ctx.bezierCurveTo(0.80 * W, 0.22 * H, 0.68 * W, 0.10 * H, 0.52 * W, 0.00 * H);
    ctx.stroke();
    // 接续 wrap 到 v=1.0 -> 0.86（形成背部 X 交叉！）
    ctx.beginPath();
    ctx.moveTo(0.52 * W, 1.00 * H);
    ctx.lineTo(0.35 * W, 0.86 * H);
    ctx.stroke();

    // 右侧肩带：胸前右角 (0.84, 0.64) -> 右肩顶 (0.72, 0.86) -> 跨过背顶 (0.52, 1.00 / 0.00) -> 落到后腰左侧 (0.35, 0.14)
    ctx.beginPath();
    ctx.moveTo(0.84 * W, 0.64 * H);
    ctx.bezierCurveTo(0.80 * W, 0.78 * H, 0.68 * W, 0.90 * H, 0.52 * W, 1.00 * H);
    ctx.stroke();
    // 接续 wrap 到 v=0.0 -> 0.14
    ctx.beginPath();
    ctx.moveTo(0.52 * W, 0.00 * H);
    ctx.lineTo(0.35 * W, 0.14 * H);
    ctx.stroke();

    // 细腻棉布织物颗粒
    let seed = 77813;
    function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    for (let i = 0; i < 18000; i++) {
      const px = rand() * W;
      const py = rand() * H;
      ctx.fillStyle = (rand() > 0.5) ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(px, py, 2, 2);
    }

    mcdBodyTex = new THREE.CanvasTexture(canvas);
    mcdBodyTex.encoding = THREE.sRGBEncoding;
    mcdBodyTex.wrapS = THREE.ClampToEdgeWrapping;
    mcdBodyTex.wrapT = THREE.RepeatWrapping;
    mcdBodyTex.anisotropy = 4;
    mcdBodyTex.needsUpdate = true;
    return mcdBodyTex;
  }

  let cachedTopology = null;
  function getCatTopology(catMesh) {
    if (cachedTopology) return cachedTopology;
    const geo = catMesh.geometry;
    const pos = geo.attributes.position.array;
    const nrm = geo.attributes.normal.array;
    const sidx = geo.attributes.skinIndex.array;
    const swgt = geo.attributes.skinWeight.array;
    const idx = geo.index.array;
    const V = geo.attributes.position.count;
    const hdFaceTris = (window.RIGGED_CAT_DATA && window.RIGGED_CAT_DATA.hdFaceTris) || 1543;

    const isFaceVert = new Uint8Array(V);
    for (let t = 0; t < hdFaceTris; t++) {
      isFaceVert[idx[t * 3]] = 1;
      isFaceVert[idx[t * 3 + 1]] = 1;
      isFaceVert[idx[t * 3 + 2]] = 1;
    }

    const domBone = new Uint8Array(V);
    for (let v = 0; v < V; v++) {
      let bestB = sidx[v * 4];
      let bestW = swgt[v * 4];
      for (let k = 1; k < 4; k++) {
        const w = swgt[v * 4 + k];
        if (w > bestW) { bestW = w; bestB = sidx[v * 4 + k]; }
      }
      domBone[v] = bestB;
    }

    cachedTopology = { pos, nrm, sidx, swgt, idx, V, hdFaceTris, isFaceVert, domBone };
    return cachedTopology;
  }

  /**
   * 蒙皮服装壳层构建器（带开放边界平滑，彻底消除领口/袖口/下摆三角形锯齿！）
   */
  function buildSkinnedShell(cat, opts) {
    const srcGeo = cat.mesh.geometry;
    const topo = getCatTopology(cat.mesh);
    const { pos, nrm, sidx, swgt, idx, V, isFaceVert, domBone } = topo;
    const T = idx.length / 3;

    const inMask = new Uint8Array(V);
    for (let v = 0; v < V; v++) {
      const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
      const nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
      if (opts.maskFn(v, x, y, z, nx, ny, nz, domBone[v], isFaceVert[v])) {
        inMask[v] = 1;
      }
    }

    const keptTris = [];
    const oldToNew = new Int32Array(V);
    oldToNew.fill(-1);
    const usedVerts = [];

    for (let t = 0; t < T; t++) {
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      if (inMask[a] && inMask[b] && inMask[c]) {
        const tri = [a, b, c];
        for (let k = 0; k < 3; k++) {
          const ov = tri[k];
          if (oldToNew[ov] === -1) {
            oldToNew[ov] = usedVerts.length;
            usedVerts.push(ov);
          }
        }
        keptTris.push(oldToNew[a], oldToNew[b], oldToNew[c]);
      }
    }

    const NV = usedVerts.length;
    if (NV === 0) return null;

    const newPos = new Float32Array(NV * 3);
    const newNrm = new Float32Array(NV * 3);
    const newUv  = new Float32Array(NV * 2);
    const newSidx = new Uint16Array(NV * 4);
    const newSwgt = new Float32Array(NV * 4);

    for (let ni = 0; ni < NV; ni++) {
      const ov = usedVerts[ni];
      const x = pos[ov * 3], y = pos[ov * 3 + 1], z = pos[ov * 3 + 2];
      const nx = nrm[ov * 3], ny = nrm[ov * 3 + 1], nz = nrm[ov * 3 + 2];
      const db = domBone[ov];

      const offRes = opts.offsetFn(ov, x, y, z, nx, ny, nz, db);
      if (typeof offRes === 'number') {
        newPos[ni * 3]     = x + nx * offRes;
        newPos[ni * 3 + 1] = y + ny * offRes;
        newPos[ni * 3 + 2] = z + nz * offRes;
      } else {
        newPos[ni * 3]     = x + offRes[0];
        newPos[ni * 3 + 1] = y + offRes[1];
        newPos[ni * 3 + 2] = z + offRes[2];
      }

      newNrm[ni * 3]     = nx;
      newNrm[ni * 3 + 1] = ny;
      newNrm[ni * 3 + 2] = nz;

      const uvPair = opts.uvFn ? opts.uvFn(x, y, z, db) : computeTorsoUV(x, y, z);
      newUv[ni * 2]     = uvPair[0];
      newUv[ni * 2 + 1] = uvPair[1];

      for (let k = 0; k < 4; k++) {
        newSidx[ni * 4 + k] = sidx[ov * 4 + k];
        newSwgt[ni * 4 + k] = swgt[ov * 4 + k];
      }
    }

    // 可选：全域蓬松圆润化平滑（用于厚实充棉毛绒服，消除身体肌肉凹凸，呈现圆滚滚体积感）
    if (opts.plushSmoothIters && opts.plushSmoothIters > 0) {
      const fullAdj = new Array(NV);
      for (let i = 0; i < NV; i++) fullAdj[i] = [];
      const NT0 = keptTris.length / 3;
      for (let t = 0; t < NT0; t++) {
        const i0 = keptTris[t * 3], i1 = keptTris[t * 3 + 1], i2 = keptTris[t * 3 + 2];
        fullAdj[i0].push(i1, i2);
        fullAdj[i1].push(i0, i2);
        fullAdj[i2].push(i0, i1);
      }
      for (let iter = 0; iter < opts.plushSmoothIters; iter++) {
        const snap = new Float32Array(newPos);
        for (let vi = 0; vi < NV; vi++) {
          const nbs = fullAdj[vi];
          if (!nbs.length) continue;
          let sx = 0, sy = 0, sz = 0;
          for (let k = 0; k < nbs.length; k++) {
            const nb = nbs[k];
            sx += snap[nb * 3]; sy += snap[nb * 3 + 1]; sz += snap[nb * 3 + 2];
          }
          const inv = 1 / nbs.length;
          // 柔和拉圆抚平凹凸，同时保留少量外扩防缩水
          newPos[vi * 3]     = snap[vi * 3] * 0.42 + sx * inv * 0.58;
          newPos[vi * 3 + 1] = snap[vi * 3 + 1] * 0.42 + sy * inv * 0.58;
          newPos[vi * 3 + 2] = snap[vi * 3 + 2] * 0.42 + sz * inv * 0.58;
        }
      }
    }

    // 开放边界 3 轮 Laplacian 平滑，消除袖口/领口/下摆三角形锯齿
    const edgeCount = new Map();
    const boundaryAdj = new Map();
    const NT = keptTris.length / 3;
    for (let t = 0; t < NT; t++) {
      const i0 = keptTris[t * 3], i1 = keptTris[t * 3 + 1], i2 = keptTris[t * 3 + 2];
      const pairs = [[i0, i1], [i1, i2], [i2, i0]];
      for (let p = 0; p < 3; p++) {
        const a = Math.min(pairs[p][0], pairs[p][1]);
        const b = Math.max(pairs[p][0], pairs[p][1]);
        const key = a * 65536 + b;
        edgeCount.set(key, (edgeCount.get(key) || 0) + 1);
      }
    }
    edgeCount.forEach(function (cnt, key) {
      if (cnt === 1) {
        const a = Math.floor(key / 65536);
        const b = key % 65536;
        if (!boundaryAdj.has(a)) boundaryAdj.set(a, []);
        if (!boundaryAdj.has(b)) boundaryAdj.set(b, []);
        boundaryAdj.get(a).push(b);
        boundaryAdj.get(b).push(a);
      }
    });
    for (let iter = 0; iter < 4; iter++) {
      const snapshot = new Float32Array(newPos);
      boundaryAdj.forEach(function (nbs, vIdx) {
        if (!nbs.length) return;
        let sx = 0, sy = 0, sz = 0;
        for (let k = 0; k < nbs.length; k++) {
          const nb = nbs[k];
          sx += snapshot[nb * 3];
          sy += snapshot[nb * 3 + 1];
          sz += snapshot[nb * 3 + 2];
        }
        const inv = 1 / nbs.length;
        // 向相邻边界点中点平滑收拢，并略微向内贴合身体收边
        newPos[vIdx * 3]     = snapshot[vIdx * 3] * 0.45 + sx * inv * 0.55;
        newPos[vIdx * 3 + 1] = snapshot[vIdx * 3 + 1] * 0.45 + sy * inv * 0.55;
        newPos[vIdx * 3 + 2] = snapshot[vIdx * 3 + 2] * 0.45 + sz * inv * 0.55;
      });
    }

    // 修复跨 v=0/v=1 接缝的三角形 UV 撕裂：拆出接缝顶点避免整圈拉花
    const finalPos = Array.from(newPos);
    const finalNrm = Array.from(newNrm);
    const finalUv  = Array.from(newUv);
    const finalSidx = Array.from(newSidx);
    const finalSwgt = Array.from(newSwgt);
    const finalUsed = usedVerts.slice();
    const finalTris = keptTris.slice();

    if (opts.fixSeamV) {
      const dupMap = new Map();
      for (let t = 0; t < NT; t++) {
        const ia = finalTris[t * 3], ib = finalTris[t * 3 + 1], ic = finalTris[t * 3 + 2];
        const va = finalUv[ia * 2 + 1], vb = finalUv[ib * 2 + 1], vc = finalUv[ic * 2 + 1];
        const maxV = Math.max(va, vb, vc), minV = Math.min(va, vb, vc);
        if (maxV - minV > 0.55) {
          for (let k = 0; k < 3; k++) {
            const vi = finalTris[t * 3 + k];
            if (finalUv[vi * 2 + 1] < 0.35) {
              let nv = dupMap.get(vi);
              if (nv === undefined) {
                nv = finalUsed.length;
                dupMap.set(vi, nv);
                finalUsed.push(finalUsed[vi]);
                finalPos.push(finalPos[vi * 3], finalPos[vi * 3 + 1], finalPos[vi * 3 + 2]);
                finalNrm.push(finalNrm[vi * 3], finalNrm[vi * 3 + 1], finalNrm[vi * 3 + 2]);
                finalUv.push(finalUv[vi * 2], finalUv[vi * 2 + 1] + 1.0);
                finalSidx.push(finalSidx[vi * 4], finalSidx[vi * 4 + 1], finalSidx[vi * 4 + 2], finalSidx[vi * 4 + 3]);
                finalSwgt.push(finalSwgt[vi * 4], finalSwgt[vi * 4 + 1], finalSwgt[vi * 4 + 2], finalSwgt[vi * 4 + 3]);
              }
              finalTris[t * 3 + k] = nv;
            }
          }
        }
      }
    }

    const FNV = finalUsed.length;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(finalPos), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(finalNrm), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(finalUv), 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(finalSidx), 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(finalSwgt), 4));
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(finalTris), 1));

    if (srcGeo.morphAttributes && srcGeo.morphAttributes.position && srcGeo.morphAttributes.position.length > 0) {
      const mList = [];
      for (let m = 0; m < srcGeo.morphAttributes.position.length; m++) {
        const srcArr = srcGeo.morphAttributes.position[m].array;
        const dstArr = new Float32Array(FNV * 3);
        for (let ni = 0; ni < FNV; ni++) {
          const ov = finalUsed[ni];
          dstArr[ni * 3]     = srcArr[ov * 3];
          dstArr[ni * 3 + 1] = srcArr[ov * 3 + 1];
          dstArr[ni * 3 + 2] = srcArr[ov * 3 + 2];
        }
        mList.push(new THREE.BufferAttribute(dstArr, 3));
      }
      geo.morphTargetsRelative = true;
      geo.morphAttributes.position = mList;
    }

    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const mat = new THREE.MeshStandardMaterial({
      color: opts.color != null ? opts.color : 0xffffff,
      map: opts.map || null,
      skinning: true,
      morphTargets: !!(geo.morphAttributes && geo.morphAttributes.position),
      roughness: opts.roughness != null ? opts.roughness : 0.92,
      metalness: 0.02,
      bumpMap: getFabricBumpTexture(),
      bumpScale: opts.bumpScale != null ? opts.bumpScale : 0.0024,
      side: THREE.DoubleSide
    });

    const sm = new THREE.SkinnedMesh(geo, mat);
    sm.name = opts.name || 'cat_outfit_shell';
    sm.castShadow = true;
    sm.receiveShadow = true;
    sm.frustumCulled = false;
    sm.bind(cat.skeleton, cat.mesh.bindMatrix);
    if (cat.mesh.morphTargetInfluences && sm.morphTargetInfluences) {
      sm.morphTargetInfluences = cat.mesh.morphTargetInfluences;
    }
    return sm;
  }

  // =========================================================================
  // 套装 1：🐝 小蜜蜂套装 (Bumblebee Plush Costume)
  // =========================================================================
  function buildBeeOutfit(cat) {
    const rootMeshes = [];
    const boneProps = [];
    const animParts = { wings: [], antennae: [] };

    // 1. 躯干黄棕条纹毛绒背心（厚实充棉圆滚滚版型：径向圆润化 + 7轮全域平滑，告别贴皮感！）
    const vestMesh = buildSkinnedShell(cat, {
      name: 'outfit_bee_vest',
      map: getBeeVestTexture(),
      fixSeamV: true,
      plushSmoothIters: 7,
      roughness: 0.96,
      bumpScale: 0.0038,
      maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
        if (isFace) return false;
        if (db === 4 || db === 5 || db === 6 || db >= 19) return false;
        if (z < -0.145 || z > 0.392) return false;
        if (z > 0.315 && y > 0.318) return false;
        if ((db === 7 || db === 8 || db === 9 || db === 10 || db === 11 || db === 12) && y < 0.212) return false;
        if ((db === 13 || db === 14 || db === 15 || db === 16 || db === 17 || db === 18) && y < 0.200) return false;
        return true;
      },
      offsetFn: function (v, x, y, z, nx, ny, nz, db) {
        // 沿躯干中心轴做圆润椭圆蓬松膨胀：中段最饱满圆滚滚，领口与尾摆自然圆润收口
        const zNorm = Math.max(-1, Math.min(1, (z - 0.10) / 0.26));
        const barrelBell = Math.sqrt(Math.max(0.15, 1.0 - zNorm * zNorm * 0.62));
        const cy = 0.272;
        const dx = x;
        const dy = y - cy;
        const rCur = Math.hypot(dx, dy) || 0.001;
        // 目标圆润充棉半径（比原猫身鼓出约 2.6cm 的圆润毛绒筒！）
        const targetR = (0.142 + 0.020 * barrelBell);
        const targetX = (dx / rCur) * Math.max(rCur + 0.018, targetR);
        const targetY = cy + (dy / rCur) * Math.max(rCur + 0.016, targetR * 0.94);
        // 融合 62% 目标圆润轮廓 + 38% 原法线外扩，既圆鼓鼓又绝不穿模
        const blend = 0.62 * barrelBell;
        const ox = (targetX - x) * blend + nx * 0.024 * (1 - blend * 0.55);
        const oy = (targetY - y) * blend + ny * 0.022 * (1 - blend * 0.55);
        const oz = nz * 0.022;
        return [ox, oy, oz];
      }
    });
    if (vestMesh) {
      cat.catRoot.add(vestMesh);
      rootMeshes.push(vestMesh);
    }

    // 2. 亮黄色毛绒连帽头套（温柔贴合后脑勺、头顶、双耳与双颊，正面完美露出圆脸）
    const hoodMesh = buildSkinnedShell(cat, {
      name: 'outfit_bee_hood',
      color: 0xffc81e,
      roughness: 0.95,
      bumpScale: 0.0030,
      maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
        if (isFace) return false;
        if (!(db === 3 || db === 4 || db === 5 || db === 6 || (db === 2 && y > 0.31 && z > 0.20))) return false;
        // 精准挖出正面圆脸窗口
        const fx = x / 0.095;
        const fy = (y - 0.388) / 0.068;
        if (z > 0.352 && (fx * fx + fy * fy) < 1.05) return false;
        if (z > 0.382 && y > 0.312 && Math.abs(x) < 0.090) return false;
        return true;
      },
      offsetFn: function (v, x, y, z, nx, ny, nz, db) {
        if (db === 5 || db === 6) {
          return [nx * 0.013, Math.min(ny * 0.012, 0.005), nz * 0.013];
        }
        return 0.0155;
      }
    });
    if (hoodMesh) {
      cat.catRoot.add(hoodMesh);
      rootMeshes.push(hoodMesh);
    }

    // 3. 挂在 head 骨的贴脸毛绒兜帽框 + 下巴小卷曲系带扣 + 双黑触角顶黄绒球
    const headBone = cat.boneMap && cat.boneMap.head;
    if (headBone) {
      const headProp = new THREE.Group();
      headProp.name = 'outfit_bee_head_props';

      const plushYellowMat = new THREE.MeshStandardMaterial({
        color: 0xffc81e,
        roughness: 0.94,
        metalness: 0.02,
        bumpMap: getFabricBumpTexture(),
        bumpScale: 0.003
      });
      const pomMat = new THREE.MeshStandardMaterial({
        color: 0xffd32c,
        roughness: 0.96,
        metalness: 0.01,
        bumpMap: getFabricBumpTexture(),
        bumpScale: 0.004
      });
      const blackMat = new THREE.MeshStandardMaterial({
        color: 0x1a1716,
        roughness: 0.78,
        metalness: 0.05
      });

      // 3a. 贴合脸颊与额头的毛绒兜帽框边（紧贴原脸边缘，不再向前悬空）
      const rimPts = [];
      const rimSegs = 32;
      for (let i = 0; i <= rimSegs; i++) {
        const a = (i / rimSegs) * Math.PI * 2;
        const rx = Math.cos(a) * 0.102;
        const ry = -0.020 + Math.sin(a) * 0.090;
        // 紧贴猫脸外缘曲面（额头与两侧无缝包裹）
        const rz = 0.048 - Math.cos(a) * Math.cos(a) * 0.018 + (Math.sin(a) > 0 ? 0.008 : 0);
        rimPts.push(new THREE.Vector3(rx, ry, rz));
      }
      const rimCurve = new THREE.CatmullRomCurve3(rimPts, true);
      const rimMesh = new THREE.Mesh(new THREE.TubeGeometry(rimCurve, 36, 0.013, 10, true), plushYellowMat);
      rimMesh.castShadow = true;
      headProp.add(rimMesh);

      // 3b. 下巴正中可爱小卷曲黄色系带扣
      const curlCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.009, -0.098, 0.052),
        new THREE.Vector3(-0.005, -0.106, 0.060),
        new THREE.Vector3(-0.012, -0.117, 0.061),
        new THREE.Vector3(0.002, -0.123, 0.059),
        new THREE.Vector3(0.011, -0.116, 0.058)
      ]);
      const curlMesh = new THREE.Mesh(new THREE.TubeGeometry(curlCurve, 18, 0.0052, 8, false), plushYellowMat);
      headProp.add(curlMesh);

      // 3c. 两根黑色触角 + 顶部饱满亮黄绒球
      [-1, 1].forEach(function (side) {
        const antPivot = new THREE.Group();
        antPivot.position.set(side * 0.032, 0.090, 0.012);
        const antCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(side * 0.016, 0.044, 0.008),
          new THREE.Vector3(side * 0.036, 0.088, 0.014)
        ]);
        const stem = new THREE.Mesh(new THREE.TubeGeometry(antCurve, 12, 0.0055, 8, false), blackMat);
        stem.castShadow = true;
        antPivot.add(stem);

        const pom = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 14), pomMat);
        pom.position.set(side * 0.040, 0.096, 0.015);
        pom.castShadow = true;
        antPivot.add(pom);

        headProp.add(antPivot);
        animParts.antennae.push({ pivot: antPivot, side: side });
      });

      headBone.add(headProp);
      boneProps.push({ bone: headBone, obj: headProp });
    }

    // 4. 背部一对乳白色小蜜蜂翅膀
    const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
    if (spineMid) {
      const wingGroup = new THREE.Group();
      wingGroup.name = 'outfit_bee_wings';
      wingGroup.position.set(0, 0.136, 0.035);

      const wingMat = new THREE.MeshStandardMaterial({
        color: 0xf8f6f0,
        roughness: 0.90,
        metalness: 0.01,
        bumpMap: getFabricBumpTexture(),
        bumpScale: 0.002
      });

      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 0);
      wingShape.bezierCurveTo(0.018, 0.034, 0.075, 0.058, 0.095, 0.022);
      wingShape.bezierCurveTo(0.106, -0.008, 0.074, -0.040, 0.032, -0.028);
      wingShape.bezierCurveTo(0.014, -0.022, 0.004, -0.008, 0, 0);

      const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.014,
        bevelEnabled: true,
        bevelSegments: 4,
        steps: 1,
        bevelSize: 0.007,
        bevelThickness: 0.007
      });
      wingGeo.translate(0, 0, -0.007);

      [-1, 1].forEach(function (side) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.018, 0, 0);
        const wMesh = new THREE.Mesh(wingGeo, wingMat);
        if (side < 0) wMesh.scale.x = -1;
        wMesh.castShadow = true;
        pivot.add(wMesh);

        const baseRotZ = side * 0.36;
        const baseRotY = -side * 0.42;
        const baseRotX = -0.18;
        pivot.rotation.set(baseRotX, baseRotY, baseRotZ);

        wingGroup.add(pivot);
        animParts.wings.push({ pivot: pivot, side: side, baseRotZ: baseRotZ });
      });

      spineMid.add(wingGroup);
      boneProps.push({ bone: spineMid, obj: wingGroup });
    }

    return { id: 'bee', rootMeshes, boneProps, animParts };
  }

  // =========================================================================
  // 套装 2：🍟 麦当劳店员套装 (McDonald's Crew Costume)
  // =========================================================================
  function buildMcdOutfit(cat) {
    const rootMeshes = [];
    const boneProps = [];
    const animParts = { wings: [], antennae: [] };

    // 1. 黄色短袖 + 红色背带裤（开放前胸到 z <= 0.392，512x512 高清 UV 贴图呈现完整兜布与 X 交叉背带！）
    const bodyMesh = buildSkinnedShell(cat, {
      name: 'outfit_mcd_body',
      map: getMcdBodyTexture(),
      fixSeamV: true,
      roughness: 0.88,
      bumpScale: 0.0022,
      maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
        if (isFace) return false;
        if (db === 4 || db === 5 || db === 6 || db >= 19) return false;
        if (z < -0.180 || z > 0.392) return false;
        // 颈前下巴下方留出圆领口（正好给立体黄色娃娃领留位置）
        if (z > 0.320 && y > 0.315) return false;
        // 后臀留出尾巴洞
        if (z < -0.142 && Math.hypot(x, y - 0.295) < 0.048) return false;
        // 前腿短袖覆盖到 y >= 0.148
        if (db === 8 || db === 9 || db === 11 || db === 12) return false;
        if ((db === 7 || db === 10) && y < 0.148) return false;
        // 后腿红色短裤裤腿覆盖到 y >= 0.142
        if (db === 14 || db === 15 || db === 17 || db === 18) return false;
        if ((db === 13 || db === 16) && y < 0.142) return false;
        return true;
      },
      offsetFn: function (v, x, y, z, nx, ny, nz, db) {
        let t = 0.0138;
        if ((db === 7 || db === 10) && y < 0.180) t = 0.0165;
        if ((db === 13 || db === 16) && y < 0.175) t = 0.0165;
        if (z <= 0.025) t += 0.0022;
        return t;
      }
    });
    if (bodyMesh) {
      cat.catRoot.add(bodyMesh);
      rootMeshes.push(bodyMesh);
    }

    // 2. 挂在 spine_chest 前正面的立体黄色娃娃领 + 胸前两颗亮黄圆纽扣
    const chestBone = cat.boneMap && cat.boneMap.spine_chest;
    if (chestBone) {
      const chestProps = new THREE.Group();
      chestProps.name = 'outfit_mcd_chest_props';

      const collarMat = new THREE.MeshStandardMaterial({
        color: 0xffd022,
        roughness: 0.85,
        metalness: 0.02,
        bumpMap: getFabricBumpTexture(),
        bumpScale: 0.0018
      });
      const btnMat = new THREE.MeshStandardMaterial({
        color: 0xffd930,
        roughness: 0.38,
        metalness: 0.14
      });

      // 2a. 立体圆润黄色娃娃领（精确贴合前胸领口 z_world ≈ 0.365, y_world ≈ 0.305 -> local z ≈ +0.165, y ≈ +0.010）
      const flapShape = new THREE.Shape();
      flapShape.moveTo(0, 0.014);
      flapShape.bezierCurveTo(0.026, 0.018, 0.072, 0.008, 0.074, -0.024);
      flapShape.bezierCurveTo(0.070, -0.050, 0.032, -0.058, 0.008, -0.034);
      flapShape.bezierCurveTo(0.002, -0.024, 0, -0.006, 0, 0.014);
      const flapGeo = new THREE.ExtrudeGeometry(flapShape, {
        depth: 0.006,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.004,
        bevelThickness: 0.004
      });
      [-1, 1].forEach(function (side) {
        const flap = new THREE.Mesh(flapGeo, collarMat);
        if (side < 0) flap.scale.x = -1;
        flap.position.set(side * 0.006, 0.020, 0.172);
        flap.rotation.set(0.32, side * 0.45, -side * 0.10);
        flap.castShadow = true;
        chestProps.add(flap);
      });

      // 后领口一圈柔和黄色领边
      const backCollarCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.076, 0.026, 0.150),
        new THREE.Vector3(-0.088, 0.072, 0.085),
        new THREE.Vector3(0, 0.120, 0.035),
        new THREE.Vector3(0.088, 0.072, 0.085),
        new THREE.Vector3(0.076, 0.026, 0.150)
      ]);
      const backCollar = new THREE.Mesh(new THREE.TubeGeometry(backCollarCurve, 24, 0.012, 8, false), collarMat);
      chestProps.add(backCollar);

      // 2b. 胸前两颗亮黄色圆纽扣（精确贴合红兜布表面：z_world ≈ 0.376, y_world ≈ 0.242 -> local z ≈ +0.176, y ≈ -0.053）
      const btnGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.007, 18);
      btnGeo.rotateX(Math.PI / 2);
      [-1, 1].forEach(function (side) {
        const btn = new THREE.Mesh(btnGeo, btnMat);
        btn.position.set(side * 0.054, -0.052, 0.178);
        btn.rotation.set(0.24, side * 0.28, 0);
        btn.castShadow = true;
        chestProps.add(btn);
      });

      chestBone.add(chestProps);
      boneProps.push({ bone: chestBone, obj: chestProps });
    }

    // 3. 挂在 head 骨顶部的饱满红色麦当劳小帽子（带立体亮黄双拱“M”标志+弧形帽檐）
    const headBone = cat.boneMap && cat.boneMap.head;
    if (headBone) {
      const capGroup = new THREE.Group();
      capGroup.name = 'outfit_mcd_cap';
      capGroup.position.set(0, 0.082, 0.008);
      capGroup.rotation.x = -0.14;

      const redCapMat = new THREE.MeshStandardMaterial({
        color: 0xc91612,
        roughness: 0.85,
        metalness: 0.03,
        bumpMap: getFabricBumpTexture(),
        bumpScale: 0.0022
      });
      const darkRedMat = new THREE.MeshStandardMaterial({
        color: 0x9e100d,
        roughness: 0.88,
        metalness: 0.02
      });
      const yellowMMat = new THREE.MeshStandardMaterial({
        color: 0xffd01a,
        roughness: 0.48,
        metalness: 0.08,
        emissive: 0x3a2400,
        emissiveIntensity: 0.16
      });

      // 帽冠
      const crownGeo = new THREE.SphereGeometry(0.090, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62);
      crownGeo.scale(1.16, 0.74, 1.12);
      const crown = new THREE.Mesh(crownGeo, redCapMat);
      crown.position.set(0, -0.006, -0.005);
      crown.castShadow = true;
      capGroup.add(crown);

      // 帽带
      const bandGeo = new THREE.TorusGeometry(0.090, 0.011, 10, 28);
      bandGeo.rotateX(Math.PI / 2);
      bandGeo.scale(1.06, 1.0, 1.02);
      const band = new THREE.Mesh(bandGeo, darkRedMat);
      band.position.set(0, 0.002, -0.004);
      capGroup.add(band);

      // 帽顶小圆扣
      const topBtn = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 10), darkRedMat);
      topBtn.scale.set(1, 0.55, 1);
      topBtn.position.set(0, 0.060, -0.006);
      capGroup.add(topBtn);

      // 弧形红色帽檐
      const visorShape = new THREE.Shape();
      visorShape.moveTo(-0.080, 0);
      visorShape.quadraticCurveTo(0, 0.074, 0.080, 0);
      visorShape.quadraticCurveTo(0, 0.018, -0.080, 0);
      const visorGeo = new THREE.ExtrudeGeometry(visorShape, {
        depth: 0.006,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.003,
        bevelThickness: 0.003
      });
      visorGeo.rotateX(Math.PI / 2);
      const visor = new THREE.Mesh(visorGeo, redCapMat);
      visor.position.set(0, 0.004, 0.070);
      visor.rotation.x = 0.22;
      visor.castShadow = true;
      capGroup.add(visor);

      // 正面立体亮黄双拱“M”标志
      const mGroup = new THREE.Group();
      mGroup.position.set(0, 0.027, 0.088);
      mGroup.rotation.x = -0.34;
      [-1, 1].forEach(function (side) {
        const archPts = [];
        for (let i = 0; i <= 12; i++) {
          const u = i / 12;
          const ax = side * (u * 0.026);
          const ay = Math.sin(u * Math.PI) * 0.034 - 0.010;
          const az = -Math.abs(ax) * 0.18;
          archPts.push(new THREE.Vector3(ax, ay, az));
        }
        const archCurve = new THREE.CatmullRomCurve3(archPts);
        const archMesh = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 16, 0.0048, 8, false), yellowMMat);
        mGroup.add(archMesh);
      });
      capGroup.add(mGroup);

      headBone.add(capGroup);
      boneProps.push({ bone: headBone, obj: capGroup });
    }

    return { id: 'mcd', rootMeshes, boneProps, animParts };
  }

  function clearOutfit(cat) {
    const rec = attachedMap.get(cat);
    if (!rec) return;
    for (let i = 0; i < rec.rootMeshes.length; i++) {
      const m = rec.rootMeshes[i];
      if (m.parent) m.parent.remove(m);
      if (m.geometry) m.geometry.dispose();
      if (m.material) m.material.dispose();
    }
    for (let i = 0; i < rec.boneProps.length; i++) {
      const bp = rec.boneProps[i];
      if (bp.obj && bp.obj.parent) bp.obj.parent.remove(bp.obj);
    }
    attachedMap.delete(cat);
  }

  const customBuilders = {
    bee: buildBeeOutfit,
    mcd: buildMcdOutfit
  };

  function registerOutfit(meta, builderFn) {
    if (!meta || !meta.id || typeof builderFn !== 'function') return;
    customBuilders[meta.id] = builderFn;
    const idx = OUTFIT_CATALOG.findIndex(function (o) { return o.id === meta.id; });
    if (idx >= 0) OUTFIT_CATALOG[idx] = meta;
    else OUTFIT_CATALOG.push(meta);
  }

  function setOutfit(cat, outfitId) {
    if (!cat || !cat.mesh || !cat.skeleton) return false;
    const targetId = outfitId || 'none';
    const cur = attachedMap.get(cat);
    if (cur && cur.id === targetId) return true;
    clearOutfit(cat);
    if (targetId === 'none') return true;

    const builder = customBuilders[targetId];
    if (!builder) return false;
    const built = builder(cat);
    if (!built) return false;

    attachedMap.set(cat, built);
    return true;
  }

  function getOutfit(cat) {
    const rec = attachedMap.get(cat);
    return rec ? rec.id : 'none';
  }


  // =========================================================================
  // 摇晃晕乎乎状态（仅轻微晃头，晕表情完全由气泡 emoji 😵‍💫 呈现，不加 3D 眼/星星）
  // =========================================================================
  const dizzyMap = new Map(); // cat -> { timer, duration }

  function clearDizzy(cat) {
    dizzyMap.delete(cat);
  }

  function triggerDizzy(cat, durationSec) {
    if (!cat) return;
    const dur = durationSec || 4.0;
    dizzyMap.set(cat, { timer: dur, duration: dur });
  }

  function update(dt, elapsed) {
    const t = elapsed || 0;
    attachedMap.forEach(function (rec, cat) {
      if (!rec || !rec.animParts) return;
      const isMoving = !!(cat.state && (cat.state.mode === 'walk' || cat.state.mode === 'wander'));
      const wings = rec.animParts.wings;
      if (wings && wings.length) {
        const amp = isMoving ? 0.16 : 0.06;
        const freq = isMoving ? 10.5 : 3.2;
        const flap = Math.sin(t * freq) * amp;
        for (let i = 0; i < wings.length; i++) {
          const w = wings[i];
          w.pivot.rotation.z = w.baseRotZ + w.side * flap;
        }
      }
      const ants = rec.animParts.antennae;
      if (ants && ants.length) {
        const ampA = isMoving ? 0.11 : 0.04;
        const swayX = Math.sin(t * 5.2) * ampA;
        const swayZ = Math.cos(t * 4.1) * ampA * 0.7;
        for (let i = 0; i < ants.length; i++) {
          const a = ants[i];
          a.pivot.rotation.x = swayX;
          a.pivot.rotation.z = swayZ * a.side;
        }
      }
      const swingers = rec.animParts.swingers;
      if (swingers && swingers.length) {
        const ampS = isMoving ? 0.22 : 0.08;
        const freqS = isMoving ? 7.5 : 2.6;
        for (let i = 0; i < swingers.length; i++) {
          const s = swingers[i];
          const phase = s.phase || 0;
          s.pivot.rotation[s.axis || 'x'] = (s.base || 0) + Math.sin(t * freqS + phase) * ampS;
        }
      }
    });
    if (dizzyMap.size > 0) {
      const step = Math.min(dt || 0.016, 0.1);
      dizzyMap.forEach(function (d, cat) {
        d.timer -= step;
        if (d.timer <= 0) {
          dizzyMap.delete(cat);
          return;
        }
        if (cat.boneMap && cat.boneMap.head) {
          const fade = Math.min(1.0, d.timer / 0.8);
          cat.boneMap.head.rotation.z += Math.sin(t * 9.5) * 0.12 * fade;
        }
      });
    }
  }


  // =========================================================================
  // 圣诞通用配饰：屁股后方蝴蝶结 + 冬青绿叶 + 双金色圣诞铃铛 (挂 root_pelvis)
  // =========================================================================
  function addChristmasTailBell(cat, boneProps, animParts, opts) {
    const pelvis = cat.boneMap && cat.boneMap.root_pelvis;
    if (!pelvis) return null;
    opts = opts || {};
    const group = new THREE.Group();
    group.name = 'outfit_xmas_butt_bell';
    // 紧贴尾根下方的屁股后表面，朝向 -Z（正对猫屁股后方）
    group.position.set(0, opts.y != null ? opts.y : -0.016, opts.z != null ? opts.z : -0.152);
    group.rotation.y = Math.PI;
    group.rotation.x = opts.tiltX != null ? opts.tiltX : 0.14;

    const redRibbonMat = new THREE.MeshStandardMaterial({
      color: 0x980a12, roughness: 0.42, metalness: 0.06, side: THREE.DoubleSide
    });
    const hollyMat = new THREE.MeshStandardMaterial({
      color: 0x165e28, roughness: 0.52, metalness: 0.04, side: THREE.DoubleSide
    });
    const goldBellMat = new THREE.MeshStandardMaterial({
      color: 0xf7ca44, roughness: 0.20, metalness: 0.86
    });
    const grooveMat = new THREE.MeshStandardMaterial({
      color: 0x3b2306, roughness: 0.65, metalness: 0.25
    });

    // 1. 底部松枝/冬青绿叶扇形衬底
    const leafGeo = new THREE.SphereGeometry(0.018, 10, 8);
    leafGeo.scale(1.45, 0.58, 0.28);
    [
      [-0.028, 0.008, -0.004, 0.35],
      [0.028, 0.008, -0.004, -0.35],
      [-0.024, -0.010, -0.005, -0.45],
      [0.024, -0.010, -0.005, 0.45],
      [0.0, 0.018, -0.005, 0.0]
    ].forEach(function (c) {
      const lf = new THREE.Mesh(leafGeo, hollyMat);
      lf.position.set(c[0], c[1], c[2]);
      lf.rotation.z = c[3];
      group.add(lf);
    });

    // 2. 饱满大红丝带蝴蝶结（左/右耳 + 中心结 + 双飘带）
    [-1, 1].forEach(function (s) {
      const loop = new THREE.Mesh(new THREE.SphereGeometry(0.017, 14, 10), redRibbonMat);
      loop.scale.set(1.38, 0.82, 0.46);
      loop.position.set(s * 0.020, 0.010, 0.005);
      loop.rotation.z = -s * 0.24;
      loop.rotation.y = s * 0.22;
      group.add(loop);

      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.036, 0.0035), redRibbonMat);
      tail.position.set(s * 0.017, -0.016, 0.003);
      tail.rotation.z = s * 0.34;
      group.add(tail);
    });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 12, 10), redRibbonMat);
    knot.scale.set(1.15, 0.92, 0.85);
    knot.position.set(0, 0.008, 0.009);
    group.add(knot);

    // 3. 双金色圣诞铃铛（挂载到摇晃枢轴，走路时清脆晃动）
    const bellPivot = new THREE.Group();
    bellPivot.position.set(0, 0.002, 0.012);
    [-1, 1].forEach(function (s) {
      const bWrap = new THREE.Group();
      bWrap.position.set(s * 0.0155, -0.020, 0.004);
      bWrap.rotation.z = -s * 0.16;

      // 挂环
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0045, 0.0014, 8, 12), goldBellMat);
      ring.position.y = 0.015;
      bWrap.add(ring);

      // 铃铛主体
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 16, 14), goldBellMat);
      ball.scale.set(1.0, 1.04, 1.0);
      bWrap.add(ball);

      // 赤道腰棱
      const ridge = new THREE.Mesh(new THREE.TorusGeometry(0.0146, 0.0018, 8, 18), goldBellMat);
      ridge.rotation.x = Math.PI / 2;
      bWrap.add(ridge);

      // 底部十字铃口暗槽
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.0032, 0.0045), grooveMat);
      slit.position.set(0, -0.0115, 0.006);
      bWrap.add(slit);
      const hole = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 8, 8), grooveMat);
      hole.position.set(0, -0.012, 0.008);
      bWrap.add(hole);

      bellPivot.add(bWrap);
    });
    group.add(bellPivot);

    pelvis.add(group);
    if (boneProps) boneProps.push({ bone: pelvis, obj: group });
    if (animParts && animParts.swingers) {
      animParts.swingers.push({ pivot: bellPivot, axis: 'z', base: 0, phase: 0.8 });
    }
    return group;
  }

  return {
    CATALOG: OUTFIT_CATALOG,
    registerOutfit: registerOutfit,
    setOutfit: setOutfit,
    getOutfit: getOutfit,
    clearOutfit: clearOutfit,
    update: update,
    triggerDizzy: triggerDizzy,
    clearDizzy: clearDizzy,
    helpers: {
      buildSkinnedShell: buildSkinnedShell,
      getFabricBumpTexture: getFabricBumpTexture,
      computeTorsoUV: computeTorsoUV,
      addChristmasTailBell: addChristmasTailBell
    }
  };
})();
