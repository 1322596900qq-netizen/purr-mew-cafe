/**
 * 原版 GLB 资产无损解耦与房间壳切分引擎（OriginalGLBSplitter · v10.1.1）
 * - 100% 保留原版 Blender 导出的 3D 网格、法线、烘焙 UV 与贴图材质
 * - 通过 Union-Find 顶点焊接拓扑连通岛分析 + 世界空间 AABB / staticObstacles 归属映射：
 *   - 精确提取原版「毛坯房壳」（原墙体、原地板、原窗户、原版烘焙光照）
 *   - 精确提取每件原生家具的「原版独立 3D 实体」（底面中心归零，记录精确原位坐标与尺寸）
 * - 修复 v10.1.1：同材质子岛合并使用 || 保留 UV/法线，根治 AT 卧室解耦后墙体全白问题
 */
window.OriginalGLBSplitter = (function () {
  'use strict';

  const roomSplitCache = new Map();

  const OBSTACLE_TO_ITEM_ID = {
    bruno: {
      '电脑长书桌': 'room_bruno_desk',
      '电竞椅':     'room_bruno_chair',
      '大沙发':     'room_bruno_sofa',
      '白色茶几':   'room_bruno_table',
      '电视柜':     'room_bruno_tv',
      '书桌侧边柜': 'room_bruno_side_cabinet'
    },
    at: {
      '单人床':       'room_at_bed',
      '电脑书桌':     'room_at_desk',
      '电竞椅':       'room_at_chair',
      '蓝色懒人沙发': 'room_at_beanbag',
      '象棋茶几':     'room_at_chess_table',
      '电视柜':       'room_at_tv',
      '桌边垃圾桶':   'room_at_bin'
    },
    gpt6: {
      '软陶书桌': 'room_gpt6_desk',
      '软陶转椅': 'room_gpt6_chair'
    },
    apt_living: {
      '后排沙发': 'room_apt_sofa',
      '左侧沙发': 'room_apt_sofa_left',
      '客厅茶几': 'room_apt_coffee_table',
      '左侧边柜': 'room_apt_cabinet',
      '右侧矮柜': 'room_apt_desk',
      '单人圆椅': 'room_apt_round_chair'
    },
    apt_kitchen: {
      '北侧厨房橱柜': 'room_apt_kitchen_cabinet',
      '西侧厨房橱柜': 'room_apt_kitchen_west',
      '东侧矮柜':     'room_apt_kitchen_low',
      '角落餐桌':     'room_apt_island'
    },
    sooah: {
      'Sooah电脑书桌': 'room_sooah_pc_desk',
      '粉紫电脑椅':    'room_sooah_chair',
      '圆凳鱼缸':      'room_sooah_fishtank',
      '粉紫电子琴':    'room_sooah_piano',
      '卡比公仔':      'room_sooah_plush'
    },
    ivan: {
      '紫夜电脑书桌': 'room_ivan_desk',
      '紫夜电竞椅':   'room_ivan_chair',
      '紫夜单人床':   'room_ivan_bed',
      '双肩背包':     'room_ivan_backpack'
    },
    anuj: {
      '暖橘电脑书桌': 'room_anuj_desk',
      '暖橘电竞椅':   'room_anuj_chair',
      '展示玻璃柜':   'room_anuj_showcase',
      '暖橘电视矮柜': 'room_anuj_tv',
      '暖橘单人床':   'room_anuj_bed'
    }
  };

  const SHELL_NAME_RE = /(wall|floor|ceiling|plaster|skirting|baseboard|crown|window|molding|drape|curtain|doorframe|trim|structural|backdrop|room_base|exterior|sill|frame_win|back_wall|side_wall)/i;
  const FURN_NAME_RE = /(chair|sofa|couch|bed|desk|table|cabinet|shelf|fridge|tv|monitor|laptop|desktop|screen|keyboard|piano|plush|fish|lamp|plant|pot|mug|bottle|magazine|tripod|light_panel|diffuser|basket|pillow|cushion|pc|computer|fan|egg|pencil|flower|boba|letter|key_|rope|smartphone|music|coffee|pickle|toy|beanbag)/i;

  function getItemIdForObstacle(roomId, obsName, idx) {
    const map = OBSTACLE_TO_ITEM_ID[roomId];
    if (map && map[obsName]) return map[obsName];
    return 'room_' + roomId + '_obs_' + idx;
  }

  function extractIslandsFromMesh(mesh) {
    const geom = mesh.geometry;
    if (!geom || !geom.attributes || !geom.attributes.position) return [];

    const posAttr = geom.attributes.position;
    const vCount = posAttr.count;
    if (vCount < 3) return [];

    const indexAttr = geom.index;
    const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(vCount / 3);
    if (triCount <= 0) return [];

    const normAttr = geom.attributes.normal || null;
    const uvAttr = geom.attributes.uv || null;
    const uv2Attr = geom.attributes.uv2 || null;
    const colAttr = geom.attributes.color || null;

    const mWorld = mesh.matrixWorld;
    const nMat = new THREE.Matrix3().getNormalMatrix(mWorld);
    const flipWinding = mWorld.determinant() < 0;

    const wx = new Float32Array(vCount);
    const wy = new Float32Array(vCount);
    const wz = new Float32Array(vCount);
    const vTmp = new THREE.Vector3();
    for (let i = 0; i < vCount; i++) {
      vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(mWorld);
      wx[i] = vTmp.x; wy[i] = vTmp.y; wz[i] = vTmp.z;
    }

    let nx = null, ny = null, nz = null;
    if (normAttr) {
      nx = new Float32Array(vCount);
      ny = new Float32Array(vCount);
      nz = new Float32Array(vCount);
      for (let i = 0; i < vCount; i++) {
        vTmp.fromBufferAttribute(normAttr, i).applyMatrix3(nMat).normalize();
        nx[i] = vTmp.x; ny[i] = vTmp.y; nz[i] = vTmp.z;
      }
    }

    const doUnionFind = triCount > 180;
    let triIslandId = null;
    let islandCount = 1;

    if (doUnionFind) {
      const keyMap = new Map();
      const v2pid = new Int32Array(vCount);
      let nextPid = 0;
      for (let i = 0; i < vCount; i++) {
        const key = Math.round(wx[i] * 200) + ',' + Math.round(wy[i] * 200) + ',' + Math.round(wz[i] * 200);
        let pid = keyMap.get(key);
        if (pid === undefined) { pid = nextPid++; keyMap.set(key, pid); }
        v2pid[i] = pid;
      }

      const parent = new Int32Array(nextPid);
      for (let i = 0; i < nextPid; i++) parent[i] = i;
      function find(a) {
        while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; }
        return a;
      }
      function union(a, b) {
        const ra = find(a), rb = find(b);
        if (ra !== rb) parent[ra] = rb;
      }

      for (let t = 0; t < triCount; t++) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
        union(v2pid[i0], v2pid[i1]);
        union(v2pid[i1], v2pid[i2]);
      }

      const rootToDense = new Map();
      triIslandId = new Int32Array(triCount);
      let denseIdx = 0;
      for (let t = 0; t < triCount; t++) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const r = find(v2pid[i0]);
        let d = rootToDense.get(r);
        if (d === undefined) { d = denseIdx++; rootToDense.set(r, d); }
        triIslandId[t] = d;
      }
      islandCount = denseIdx;
    }

    const matIsArray = Array.isArray(mesh.material);
    const groups = (geom.groups && geom.groups.length && matIsArray)
      ? geom.groups
      : [{ start: 0, count: triCount * 3, materialIndex: 0 }];

    const triMatIdx = new Int16Array(triCount);
    if (matIsArray && groups.length > 1) {
      for (let g = 0; g < groups.length; g++) {
        const gr = groups[g];
        const tStart = Math.floor(gr.start / 3);
        const tEnd = Math.min(triCount, Math.ceil((gr.start + gr.count) / 3));
        const mi = gr.materialIndex || 0;
        for (let t = tStart; t < tEnd; t++) triMatIdx[t] = mi;
      }
    }

    const buckets = new Array(islandCount);
    for (let k = 0; k < islandCount; k++) {
      buckets[k] = { tris: [], minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
    }

    for (let t = 0; t < triCount; t++) {
      const id = doUnionFind ? triIslandId[t] : 0;
      const bk = buckets[id];
      bk.tris.push(t);
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
      const arrI = [i0, i1, i2];
      for (let q = 0; q < 3; q++) {
        const vi = arrI[q];
        const x = wx[vi], y = wy[vi], z = wz[vi];
        if (x < bk.minX) bk.minX = x; if (x > bk.maxX) bk.maxX = x;
        if (y < bk.minY) bk.minY = y; if (y > bk.maxY) bk.maxY = y;
        if (z < bk.minZ) bk.minZ = z; if (z > bk.maxZ) bk.maxZ = z;
      }
    }

    const out = [];
    for (let k = 0; k < islandCount; k++) {
      const bk = buckets[k];
      if (!bk.tris.length) continue;
      out.push({
        mesh, meshName: mesh.name || '', parentName: (mesh.parent && mesh.parent.name) || '',
        matIsArray, material: mesh.material, indexAttr,
        wx, wy, wz, nx, ny, nz, uvAttr, uv2Attr, colAttr, triMatIdx, flipWinding,
        tris: bk.tris,
        minX: bk.minX, maxX: bk.maxX, minY: bk.minY, maxY: bk.maxY, minZ: bk.minZ, maxZ: bk.maxZ
      });
    }
    return out;
  }

  function buildGroupFromIslands(islands, recenterToBottomCenter) {
    const group = new THREE.Group();
    if (!islands || !islands.length) return { group, origX: 0, origY: 0, origZ: 0, w: 0, d: 0, h: 0 };

    let gMinX = Infinity, gMaxX = -Infinity, gMinY = Infinity, gMaxY = -Infinity, gMinZ = Infinity, gMaxZ = -Infinity;
    for (let i = 0; i < islands.length; i++) {
      const is = islands[i];
      if (is.minX < gMinX) gMinX = is.minX; if (is.maxX > gMaxX) gMaxX = is.maxX;
      if (is.minY < gMinY) gMinY = is.minY; if (is.maxY > gMaxY) gMaxY = is.maxY;
      if (is.minZ < gMinZ) gMinZ = is.minZ; if (is.maxZ > gMaxZ) gMaxZ = is.maxZ;
    }

    const ox = recenterToBottomCenter ? (gMinX + gMaxX) * 0.5 : 0;
    const oy = recenterToBottomCenter ? Math.max(0, gMinY) : 0;
    const oz = recenterToBottomCenter ? (gMinZ + gMaxZ) * 0.5 : 0;

    const matBuckets = new Map();
    function pushBucket(mat, is, triList) {
      let mb = matBuckets.get(mat);
      if (!mb) {
        mb = { mat, hasNorm: Boolean(is.nx), hasUv: Boolean(is.uvAttr), hasUv2: Boolean(is.uv2Attr), hasCol: Boolean(is.colAttr), triTotal: 0, entries: [] };
        matBuckets.set(mat, mb);
      }
      mb.hasNorm = mb.hasNorm || Boolean(is.nx);
      mb.hasUv = mb.hasUv || Boolean(is.uvAttr);
      mb.hasUv2 = mb.hasUv2 || Boolean(is.uv2Attr);
      mb.hasCol = mb.hasCol || Boolean(is.colAttr);
      mb.triTotal += triList.length;
      mb.entries.push({ is, triList });
    }

    for (let i = 0; i < islands.length; i++) {
      const is = islands[i];
      if (is.matIsArray) {
        const sub = new Map();
        for (let ti = 0; ti < is.tris.length; ti++) {
          const t = is.tris[ti];
          const mat = is.material[is.triMatIdx[t]] || is.material[0];
          let arr = sub.get(mat);
          if (!arr) { arr = []; sub.set(mat, arr); }
          arr.push(t);
        }
        sub.forEach((triList, mat) => pushBucket(mat, is, triList));
      } else {
        pushBucket(is.material, is, is.tris);
      }
    }

    matBuckets.forEach((mb) => {
      const vc = mb.triTotal * 3;
      if (vc === 0) return;
      const posOut = new Float32Array(vc * 3);
      const normOut = mb.hasNorm ? new Float32Array(vc * 3) : null;
      const uvOut = mb.hasUv ? new Float32Array(vc * 2) : null;
      const uv2Out = mb.hasUv2 ? new Float32Array(vc * 2) : null;
      const colOut = mb.hasCol ? new Float32Array(vc * 3) : null;

      let cursor = 0;
      for (let e = 0; e < mb.entries.length; e++) {
        const { is, triList } = mb.entries[e];
        const idxAttr = is.indexAttr;
        const flip = is.flipWinding;
        for (let ti = 0; ti < triList.length; ti++) {
          const t = triList[ti];
          const a = idxAttr ? idxAttr.getX(t * 3) : t * 3;
          const b = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
          const c = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
          const verts = flip ? [a, c, b] : [a, b, c];
          for (let q = 0; q < 3; q++) {
            const vi = verts[q];
            const p3 = cursor * 3;
            posOut[p3]     = is.wx[vi] - ox;
            posOut[p3 + 1] = is.wy[vi] - oy;
            posOut[p3 + 2] = is.wz[vi] - oz;
            if (normOut && is.nx) {
              normOut[p3] = is.nx[vi]; normOut[p3 + 1] = is.ny[vi]; normOut[p3 + 2] = is.nz[vi];
            } else if (normOut) {
              normOut[p3 + 1] = 1;
            }
            if (uvOut && is.uvAttr) {
              const p2 = cursor * 2;
              uvOut[p2] = is.uvAttr.getX(vi); uvOut[p2 + 1] = is.uvAttr.getY(vi);
            }
            if (uv2Out && is.uv2Attr) {
              const p2 = cursor * 2;
              uv2Out[p2] = is.uv2Attr.getX(vi); uv2Out[p2 + 1] = is.uv2Attr.getY(vi);
            }
            if (colOut && is.colAttr) {
              colOut[p3] = is.colAttr.getX(vi); colOut[p3 + 1] = is.colAttr.getY(vi); colOut[p3 + 2] = is.colAttr.getZ(vi);
            } else if (colOut) {
              colOut[p3] = colOut[p3 + 1] = colOut[p3 + 2] = 1;
            }
            cursor++;
          }
        }
      }

      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(posOut, 3));
      if (normOut) g.setAttribute('normal', new THREE.BufferAttribute(normOut, 3));
      else g.computeVertexNormals();
      if (uvOut) g.setAttribute('uv', new THREE.BufferAttribute(uvOut, 2));
      if (uv2Out) g.setAttribute('uv2', new THREE.BufferAttribute(uv2Out, 2));
      if (colOut) g.setAttribute('color', new THREE.BufferAttribute(colOut, 3));

      const m = new THREE.Mesh(g, mb.mat);
      const isShaderOrBasic = mb.mat && (mb.mat.isShaderMaterial || mb.mat.isMeshBasicMaterial);
      m.castShadow = !!(recenterToBottomCenter && !isShaderOrBasic);
      m.receiveShadow = !isShaderOrBasic;
      group.add(m);
    });

    return {
      group,
      origX: (gMinX + gMaxX) * 0.5,
      origY: Math.max(0, gMinY),
      origZ: (gMinZ + gMaxZ) * 0.5,
      w: +(gMaxX - gMinX).toFixed(2),
      d: +(gMaxZ - gMinZ).toFixed(2),
      h: +(gMaxY - gMinY).toFixed(2)
    };
  }

  function distToObstacle(cx, cz, obs) {
    if (obs.type === 'circle') {
      return Math.max(0, Math.hypot(cx - obs.x, cz - obs.z) - (obs.r || 0.8));
    }
    const minX = obs.minX !== undefined ? obs.minX : (obs.x - (obs.hw || 0.8));
    const maxX = obs.maxX !== undefined ? obs.maxX : (obs.x + (obs.hw || 0.8));
    const minZ = obs.minZ !== undefined ? obs.minZ : (obs.z - (obs.hd || 0.8));
    const maxZ = obs.maxZ !== undefined ? obs.maxZ : (obs.z + (obs.hd || 0.8));
    const dx = cx < minX ? (minX - cx) : (cx > maxX ? (cx - maxX) : 0);
    const dz = cz < minZ ? (minZ - cz) : (cz > maxZ ? (cz - maxZ) : 0);
    return Math.hypot(dx, dz);
  }

  function isShellIsland(is, b, roomW, roomD, roomId, origObstacles) {
    const sx = is.maxX - is.minX;
    const sy = is.maxY - is.minY;
    const sz = is.maxZ - is.minZ;
    const cx = (is.minX + is.maxX) * 0.5;
    const cz = (is.minZ + is.maxZ) * 0.5;
    const fullName = (is.meshName + ' ' + is.parentName).trim();

    if (sx > roomW * 0.62 && sz > roomD * 0.62) return true;
    if (is.maxY <= 0.14 && (sx > roomW * 0.30 || sz > roomD * 0.30)) return true;
    if (is.maxY <= 0.04) return true;
    if (sy > 2.0 && ((sx > roomW * 0.52 && sz < roomD * 0.25) || (sz > roomD * 0.52 && sx < roomW * 0.25))) return true;
    if (fullName && SHELL_NAME_RE.test(fullName) && !FURN_NAME_RE.test(fullName)) return true;

    if (origObstacles && origObstacles.length) {
      for (let k = 0; k < origObstacles.length; k++) {
        if (distToObstacle(cx, cz, origObstacles[k]) <= 0.45) return false;
      }
    }

    const outX = cx < b.minX - 0.85 || cx > b.maxX + 0.85;
    const outZ = cz < b.minZ - 0.85 || cz > b.maxZ + 0.85;
    if ((outX || outZ) && (is.minY > 1.8 || sy > 2.2 || is.maxY < 0.25)) return true;
    if (is.minY > 4.8) return true;
    return false;
  }

  function splitRoom(room) {
    if (!room || !room.rootGroup) return null;
    if (roomSplitCache.has(room.id)) return roomSplitCache.get(room.id);

    const origObstacles = (room._origStaticObstacles && room._origStaticObstacles.length)
      ? room._origStaticObstacles
      : (room.staticObstacles || []).slice();
    if (!room._origStaticObstacles) room._origStaticObstacles = origObstacles.slice();

    const prevVis = room.rootGroup.visible;
    room.rootGroup.visible = true;
    room.rootGroup.updateMatrixWorld(true);

    const b = room.bounds || { minX: -5, maxX: 5, minZ: -5, maxZ: 5 };
    const roomW = Math.max(2, b.maxX - b.minX);
    const roomD = Math.max(2, b.maxZ - b.minZ);

    const allIslands = [];
    room.rootGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      if (obj.userData && obj.userData._isHelper) return;
      if (obj.material && !Array.isArray(obj.material) && obj.material.opacity === 0 && obj.material.transparent) return;
      const islands = extractIslandsFromMesh(obj);
      for (let i = 0; i < islands.length; i++) allIslands.push(islands[i]);
    });
    room.rootGroup.visible = prevVis;

    const shellIslands = [];
    const pieceBuckets = new Map();
    origObstacles.forEach((obs, idx) => {
      const id = getItemIdForObstacle(room.id, obs.name, idx);
      if (!pieceBuckets.has(id)) pieceBuckets.set(id, { id, name: obs.name || id, obs, islands: [] });
    });

    const looseInteriorIslands = [];
    for (let i = 0; i < allIslands.length; i++) {
      const is = allIslands[i];
      if (isShellIsland(is, b, roomW, roomD, room.id, origObstacles)) {
        shellIslands.push(is);
        continue;
      }
      const cx = (is.minX + is.maxX) * 0.5;
      const cz = (is.minZ + is.maxZ) * 0.5;
      let bestId = null, bestDist = Infinity;
      pieceBuckets.forEach((bk, id) => {
        const d = distToObstacle(cx, cz, bk.obs);
        if (d < bestDist) { bestDist = d; bestId = id; }
      });
      const snapRadius = Math.max(1.15, Math.min(2.4, Math.max(roomW, roomD) * 0.14));
      if (bestId && bestDist <= snapRadius) {
        pieceBuckets.get(bestId).islands.push(is);
      } else {
        // 保留未入障碍清单的窗帘、地毯、墙饰、小件摆设到外壳，避免解耦时物体凭空消失
        shellIslands.push(is);
      }
    }

    const shellBuilt = buildGroupFromIslands(shellIslands, false);
    const shellGroup = shellBuilt.group;
    shellGroup.name = 'original_glb_shell_' + room.id;
    shellGroup.visible = false;

    const pieces = [];
    const sourceScale = (room.catScale && room.catScale[0]) ? room.catScale[0] : 1.25;
    pieceBuckets.forEach((bk) => {
      if (!bk.islands.length) return;
      const built = buildGroupFromIslands(bk.islands, true);
      if (!built.group.children.length) return;
      pieces.push({
        id: bk.id, name: bk.name, group: built.group,
        origX: +built.origX.toFixed(2), origZ: +built.origZ.toFixed(2),
        w: built.w, d: built.d, h: built.h, sourceScale
      });
      if (window.FurnitureDecoupler && window.FurnitureDecoupler.registerExtractedModel) {
        window.FurnitureDecoupler.registerExtractedModel(bk.id, built.group, {
          w: built.w, d: built.d, h: built.h, sourceScale, roomId: room.id, name: bk.name
        });
      }
    });

    const result = {
      roomId: room.id, shellGroup, pieces, sourceScale,
      stats: { totalIslands: allIslands.length, shellIslands: shellIslands.length, looseStripped: looseInteriorIslands.length, extractedPieces: pieces.length }
    };
    roomSplitCache.set(room.id, result);
    return result;
  }

  return {
    splitRoom,
    getCachedSplit: function (roomId) { return roomSplitCache.get(roomId) || null; },
    OBSTACLE_TO_ITEM_ID
  };
})();
