/**
 * v9.5 HPA* 分层寻路 + 真实 3D 射线地毯高度图 + 悬空防穿模检测引擎
 * - 切换房间时基于真实 3D 静态网格 Box3 + 向下射线烘焙：
 *   1) heightGrid: 精准采样地板与地毯真实顶面 Y（解决猫爪踩在地毯下方的问题）
 *   2) overheadGrid: 精准标记茶几/书桌/床/沙发下方的遮挡格子（杜绝初始猫碗/玩具生成在家具底下）
 *   3) 8x8 Cluster HPA*（簇边界 Portal 提取 + 抽象图 A* + 局部 A* 精化 + Bresenham 视线拉直）
 *   4) 不可达时直接返回 null，猫咪立即放弃目标绝不死卡穿模
 */
window.HPAPathfinder = (function () {
  'use strict';

  const CELL_SIZE = 0.35;
  const CLUSTER_SIZE = 8;

  // 简易二叉最小堆（供抽象图与局部 A* 使用）
  class MinHeap {
    constructor() { this.a = []; }
    push(node) {
      const a = this.a;
      a.push(node);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].f <= a[i].f) break;
        const t = a[p]; a[p] = a[i]; a[i] = t;
        i = p;
      }
    }
    pop() {
      const a = this.a;
      if (!a.length) return null;
      const top = a[0];
      const last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0, n = a.length;
        while (true) {
          let s = i, l = (i << 1) + 1, r = l + 1;
          if (l < n && a[l].f < a[s].f) s = l;
          if (r < n && a[r].f < a[s].f) s = r;
          if (s === i) break;
          const t = a[i]; a[i] = a[s]; a[s] = t;
          i = s;
        }
      }
      return top;
    }
    get size() { return this.a.length; }
  }

  function createEngine() {
    let minX = -5, maxX = 5, minZ = -5, maxZ = 5;
    let cols = 1, rows = 1;
    let heightGrid = new Float32Array(1);
    let overheadGrid = new Uint8Array(1);
    let staticBlocked = new Uint8Array(1);
    let dynamicBlocked = new Uint8Array(1);
    let rugSurfaceMaxY = 0.24;
    let floorBaseY = 0.008;
    const bakeCache = new Map();
    let cachedRoomMeshes = [];
    let dynamicPerchMeshes = [];

    // HPA* 抽象图结构
    let cCols = 1, cRows = 1;
    let portals = [];          // { id, gx, gz, cx, cz, adj: [{ to, cost }] }
    let clusterPortals = [];   // clusterIdx -> [portalId, ...]
    let graphDirty = true;

    function idx(gx, gz) { return gz * cols + gx; }
    function inBounds(gx, gz) { return gx >= 0 && gx < cols && gz >= 0 && gz < rows; }
    function worldToGrid(wx, wz) {
      return {
        gx: Math.max(0, Math.min(cols - 1, Math.floor((wx - minX) / CELL_SIZE))),
        gz: Math.max(0, Math.min(rows - 1, Math.floor((wz - minZ) / CELL_SIZE)))
      };
    }
    function gridToWorld(gx, gz) {
      return {
        x: minX + (gx + 0.5) * CELL_SIZE,
        z: minZ + (gz + 0.5) * CELL_SIZE
      };
    }
    function isCellWalkable(gx, gz) {
      if (!inBounds(gx, gz)) return false;
      const k = idx(gx, gz);
      return !staticBlocked[k] && !dynamicBlocked[k];
    }

    function collectStaticMeshes(rootGroup) {
      const entries = [];
      if (!rootGroup || rootGroup.visible === false) return entries;
      rootGroup.updateMatrixWorld(true);
      rootGroup.traverse((obj) => {
        if (!obj.isMesh || !obj.visible) return;
        if (obj.userData && obj.userData.hpaIgnore) return;
        const name = (obj.name || '').toLowerCase();
        // 忽略纯玻璃、水面、蒸汽、阴影贴片等非实体网格
        if (name.includes('glass') || name.includes('water') || name.includes('steam') ||
            name.includes('bubble') || name.includes('shadow') || name.includes('pond')) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        if (mats.length && mats.every((m) => m && m.transparent && m.opacity < 0.45 && m.depthWrite === false)) return;
        const box = new THREE.Box3().setFromObject(obj);
        if (box.isEmpty()) return;
        // 忽略纯地下底座或极高天花板
        if (box.max.y < -0.15 || box.min.y > 4.5) return;
        entries.push({ mesh: obj, box });
      });
      return entries;
    }

    function bakeRoom(room, agentRadius) {
      const b = (room && room.bounds) || { minX: -5, maxX: 5, minZ: -5, maxZ: 5 };
      minX = b.minX; maxX = b.maxX;
      minZ = b.minZ; maxZ = b.maxZ;
      cols = Math.max(4, Math.ceil((maxX - minX) / CELL_SIZE));
      rows = Math.max(4, Math.ceil((maxZ - minZ) / CELL_SIZE));

      const total = cols * rows;
      heightGrid = new Float32Array(total);
      overheadGrid = new Uint8Array(total);
      staticBlocked = new Uint8Array(total);
      dynamicBlocked = new Uint8Array(total);

      // 根据房间缩放自适应地毯最大厚度阈值（1.95x 房间地毯顶面可达 ~0.22，茶几/床/沙发表面 >= 0.34）
      const roomScaleHint = (room && room.rootGroup) ? Math.max(1.0, room.rootGroup.scale.x || 1.0) : 1.0;
      rugSurfaceMaxY = Math.min(0.28, 0.14 * roomScaleHint);
      const overheadMinY = rugSurfaceMaxY + 0.04;
      const overheadMaxY = 2.6 * roomScaleHint;

      const meshes = collectStaticMeshes(room && room.rootGroup);
      const ray = new THREE.Raycaster();
      const origin = new THREE.Vector3();
      const down = new THREE.Vector3(0, -1, 0);
      const candidates = [];

      const pad = Math.max(0.22, agentRadius || 0.28);
      const statics = (room && room.staticObstacles) || [];
      const rugs = (room && room.rugs) || [];

      for (let gz = 0; gz < rows; gz++) {
        const wz = minZ + (gz + 0.5) * CELL_SIZE;
        for (let gx = 0; gx < cols; gx++) {
          const wx = minX + (gx + 0.5) * CELL_SIZE;
          const k = idx(gx, gz);

          // 1) 射线采样真实地板/地毯高度与上方家具遮挡
          candidates.length = 0;
          for (let m = 0; m < meshes.length; m++) {
            const eb = meshes[m].box;
            if (wx >= eb.min.x - 0.02 && wx <= eb.max.x + 0.02 &&
                wz >= eb.min.z - 0.02 && wz <= eb.max.z + 0.02) {
              candidates.push(meshes[m].mesh);
            }
          }

          let bestFloorY = floorBaseY;
          let hasFloorHit = false;
          let hasOverhead = false;

          if (candidates.length > 0) {
            origin.set(wx, overheadMaxY + 0.5, wz);
            ray.set(origin, down);
            const hits = ray.intersectObjects(candidates, false);
            for (let h = 0; h < hits.length; h++) {
              const hy = hits[h].point.y;
              if (hy >= -0.30 && hy <= rugSurfaceMaxY) {
                if (!hasFloorHit || hy > bestFloorY) {
                  bestFloorY = hy;
                  hasFloorHit = true;
                }
              } else if (hy > overheadMinY && hy <= overheadMaxY) {
                hasOverhead = true;
              }
            }
          }

          // 兜底合并房间声明的 rugs 区域
          for (let ri = 0; ri < rugs.length; ri++) {
            const rg = rugs[ri];
            if (wx >= rg.minX && wx <= rg.maxX && wz >= rg.minZ && wz <= rg.maxZ) {
              if ((rg.topY || 0.045) > bestFloorY) bestFloorY = rg.topY || 0.045;
            }
          }

          heightGrid[k] = Math.max(floorBaseY, bestFloorY);
          overheadGrid[k] = hasOverhead ? 1 : 0;

          // 2) 静态家具碰撞体 + 上方家具遮挡 + v10.7.0 墙壁边界安全留白（与 CatCollision 胶囊约束对齐）
          const wallPad = Math.max(pad, pad * 1.62);
          let blocked = false;
          if (wx < minX + wallPad || wx > maxX - wallPad || wz < minZ + wallPad || wz > maxZ - wallPad) {
            blocked = true;
          }
          if (!blocked && hasOverhead) {
            blocked = true;
          }
          if (!blocked) {
            for (let oi = 0; oi < statics.length; oi++) {
              const o = statics[oi];
              if (o.type === 'box' && typeof o.minX === 'number') {
                if (wx >= o.minX - pad && wx <= o.maxX + pad &&
                    wz >= o.minZ - pad && wz <= o.maxZ + pad) {
                  blocked = true;
                  break;
                }
              } else if (typeof o.x === 'number') {
                if (Math.hypot(wx - o.x, wz - o.z) < (o.r || 0.6) + pad) {
                  blocked = true;
                  break;
                }
              }
            }
          }
          staticBlocked[k] = blocked ? 1 : 0;
        }
      }

      cachedRoomMeshes = meshes;
      graphDirty = true;
      rebuildAbstractGraph();
    }

    async function bakeRoomAsync(room, agentRadius, onProgress) {
      const rid = room && room.id ? room.id : null;
      const b = (room && room.bounds) || { minX: -5, maxX: 5, minZ: -5, maxZ: 5 };
      const meshes = collectStaticMeshes(room && room.rootGroup);
      cachedRoomMeshes = meshes;

      if (rid && bakeCache.has(rid)) {
        const cached = bakeCache.get(rid);
        minX = cached.minX; maxX = cached.maxX;
        minZ = cached.minZ; maxZ = cached.maxZ;
        cols = cached.cols; rows = cached.rows;
        rugSurfaceMaxY = cached.rugSurfaceMaxY;
        heightGrid = new Float32Array(cached.heightGrid);
        overheadGrid = new Uint8Array(cached.overheadGrid);
        staticBlocked = new Uint8Array(cached.staticBlocked);
        dynamicBlocked = new Uint8Array(cols * rows);
        graphDirty = true;
        rebuildAbstractGraph();
        if (onProgress) onProgress(1.0);
        return;
      }

      minX = b.minX; maxX = b.maxX;
      minZ = b.minZ; maxZ = b.maxZ;
      cols = Math.max(4, Math.ceil((maxX - minX) / CELL_SIZE));
      rows = Math.max(4, Math.ceil((maxZ - minZ) / CELL_SIZE));

      const total = cols * rows;
      heightGrid = new Float32Array(total);
      overheadGrid = new Uint8Array(total);
      staticBlocked = new Uint8Array(total);
      dynamicBlocked = new Uint8Array(total);

      const roomScaleHint = (room && room.rootGroup) ? Math.max(1.0, room.rootGroup.scale.y || 1.0) : 1.0;
      rugSurfaceMaxY = Math.min(0.28, 0.14 * roomScaleHint);
      const overheadMinY = rugSurfaceMaxY + 0.04;
      const overheadMaxY = 2.6 * roomScaleHint;

      const pad = Math.max(0.22, agentRadius || 0.28);
      const statics = (room && room.staticObstacles) || [];
      const rugs = (room && room.rugs) || [];

      // v9.8.7 性能优化：构建 2D XZ 空间三角形哈希桶，将单格 O(N_tri) 射线降为 O(1) 局部三角形测试（AT/Bruno 烘焙提速 10x~30x）
      const BUCKET_SIZE = 0.7;
      const bCols = Math.max(1, Math.ceil((maxX - minX) / BUCKET_SIZE));
      const bRows = Math.max(1, Math.ceil((maxZ - minZ) / BUCKET_SIZE));
      const buckets = new Array(bCols * bRows);
      const triCoords = []; // flat [ax,ay,az, bx,by,bz, cx,cy,cz, ...]
      const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
      const maxTriY = overheadMaxY + 0.5;
      let sliceStart = performance.now();

      for (let m = 0; m < meshes.length; m++) {
        const mesh = meshes[m].mesh;
        const geo = mesh.geometry;
        if (!geo || !geo.attributes || !geo.attributes.position) continue;
        const posAttr = geo.attributes.position;
        const indexAttr = geo.index;
        const matW = mesh.matrixWorld;
        const triCount = indexAttr ? (indexAttr.count / 3) | 0 : (posAttr.count / 3) | 0;

        for (let t = 0; t < triCount; t++) {
          const i0 = indexAttr ? indexAttr.getX(t * 3)     : t * 3;
          const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
          vA.fromBufferAttribute(posAttr, i0).applyMatrix4(matW);
          vB.fromBufferAttribute(posAttr, i1).applyMatrix4(matW);
          vC.fromBufferAttribute(posAttr, i2).applyMatrix4(matW);

          const tMaxY = Math.max(vA.y, vB.y, vC.y);
          const tMinY = Math.min(vA.y, vB.y, vC.y);
          if (tMaxY < -0.35 || tMinY > maxTriY) continue;

          const tMinX = Math.min(vA.x, vB.x, vC.x);
          const tMaxX = Math.max(vA.x, vB.x, vC.x);
          const tMinZ = Math.min(vA.z, vB.z, vC.z);
          const tMaxZ = Math.max(vA.z, vB.z, vC.z);
          if (tMaxX < minX || tMinX > maxX || tMaxZ < minZ || tMinZ > maxZ) continue;

          // 剔除垂直于 XZ 平面的纯竖墙三角形（投影面积近 0，不影响竖直向下采样）
          const denom = (vB.z - vC.z) * (vA.x - vC.x) + (vC.x - vB.x) * (vA.z - vC.z);
          if (Math.abs(denom) < 1e-6) continue;

          const baseIdx = triCoords.length;
          triCoords.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z, vC.x, vC.y, vC.z, 1.0 / denom);

          const bx0 = Math.max(0, Math.min(bCols - 1, Math.floor((tMinX - minX) / BUCKET_SIZE)));
          const bx1 = Math.max(0, Math.min(bCols - 1, Math.floor((tMaxX - minX) / BUCKET_SIZE)));
          const bz0 = Math.max(0, Math.min(bRows - 1, Math.floor((tMinZ - minZ) / BUCKET_SIZE)));
          const bz1 = Math.max(0, Math.min(bRows - 1, Math.floor((tMaxZ - minZ) / BUCKET_SIZE)));
          for (let bz = bz0; bz <= bz1; bz++) {
            const rowOff = bz * bCols;
            for (let bx = bx0; bx <= bx1; bx++) {
              const bk = rowOff + bx;
              let arr = buckets[bk];
              if (!arr) { arr = []; buckets[bk] = arr; }
              arr.push(baseIdx);
            }
          }
        }
        if (performance.now() - sliceStart > 16) {
          if (onProgress) onProgress((m + 1) / Math.max(1, meshes.length) * 0.45);
          await new Promise((resolve) => setTimeout(resolve, 0));
          sliceStart = performance.now();
        }
      }

      for (let gz = 0; gz < rows; gz++) {
        const wz = minZ + (gz + 0.5) * CELL_SIZE;
        const bz = Math.max(0, Math.min(bRows - 1, Math.floor((wz - minZ) / BUCKET_SIZE)));
        const rowOff = bz * bCols;
        for (let gx = 0; gx < cols; gx++) {
          const wx = minX + (gx + 0.5) * CELL_SIZE;
          const k = idx(gx, gz);

          // 先判边界与静态障碍物，已阻挡格跳过三角形采样（v10.7.0 wallPad 与 CatCollision 对齐）
          const wallPad = Math.max(pad, pad * 1.62);
          let blocked = false;
          if (wx < minX + wallPad || wx > maxX - wallPad || wz < minZ + wallPad || wz > maxZ - wallPad) {
            blocked = true;
          } else {
            for (let oi = 0; oi < statics.length; oi++) {
              const o = statics[oi];
              if (o.type === 'box' && typeof o.minX === 'number') {
                if (wx >= o.minX - pad && wx <= o.maxX + pad &&
                    wz >= o.minZ - pad && wz <= o.maxZ + pad) {
                  blocked = true;
                  break;
                }
              } else if (typeof o.x === 'number') {
                if (Math.hypot(wx - o.x, wz - o.z) < (o.r || 0.6) + pad) {
                  blocked = true;
                  break;
                }
              }
            }
          }

          let bestFloorY = floorBaseY;
          let hasFloorHit = false;
          let hasOverhead = false;

          if (!blocked) {
            const bx = Math.max(0, Math.min(bCols - 1, Math.floor((wx - minX) / BUCKET_SIZE)));
            const list = buckets[rowOff + bx];
            if (list) {
              for (let li = 0; li < list.length; li++) {
                const bi = list[li];
                const ax = triCoords[bi],     ay = triCoords[bi + 1], az = triCoords[bi + 2];
                const bxv = triCoords[bi + 3], by = triCoords[bi + 4], bzv = triCoords[bi + 5];
                const cx = triCoords[bi + 6], cy = triCoords[bi + 7], cz = triCoords[bi + 8];
                const invD = triCoords[bi + 9];
                const w1 = ((bzv - cz) * (wx - cx) + (cx - bxv) * (wz - cz)) * invD;
                if (w1 < -1e-4 || w1 > 1.0001) continue;
                const w2 = ((cz - az) * (wx - cx) + (ax - cx) * (wz - cz)) * invD;
                if (w2 < -1e-4 || w1 + w2 > 1.0001) continue;
                const w3 = 1.0 - w1 - w2;
                const hy = w1 * ay + w2 * by + w3 * cy;
                if (hy >= -0.30 && hy <= rugSurfaceMaxY) {
                  if (!hasFloorHit || hy > bestFloorY) {
                    bestFloorY = hy;
                    hasFloorHit = true;
                  }
                } else if (hy > overheadMinY && hy <= overheadMaxY) {
                  hasOverhead = true;
                }
              }
            }
          }

          for (let ri = 0; ri < rugs.length; ri++) {
            const rg = rugs[ri];
            if (wx >= rg.minX && wx <= rg.maxX && wz >= rg.minZ && wz <= rg.maxZ) {
              if ((rg.topY || 0.045) > bestFloorY) bestFloorY = rg.topY || 0.045;
            }
          }

          heightGrid[k] = Math.max(floorBaseY, bestFloorY);
          overheadGrid[k] = hasOverhead ? 1 : 0;
          if (!blocked && hasOverhead) blocked = true;
          staticBlocked[k] = blocked ? 1 : 0;
        }

        if (performance.now() - sliceStart > 14 || gz === rows - 1) {
          if (onProgress) onProgress(0.45 + (gz + 1) / rows * 0.45);
          await new Promise((resolve) => setTimeout(resolve, 0));
          sliceStart = performance.now();
        }
      }

      // v9.8.6: 剔除墙角/家具背后的孤立不可达碎格岛，确保全部可走区域 100% 连通
      (function pruneIsolatedWalkableIslands() {
        const total = cols * rows;
        const visited = new Uint8Array(total);
        const dirs = [1, -1, cols, -cols];
        let bestComp = null;
        for (let i = 0; i < total; i++) {
          if (visited[i] || staticBlocked[i] || heightGrid[i] > rugSurfaceMaxY) continue;
          const comp = [i];
          visited[i] = 1;
          for (let head = 0; head < comp.length; head++) {
            const cur = comp[head];
            const cx = cur % cols, cz = (cur / cols) | 0;
            for (let d = 0; d < 4; d++) {
              const nx = cx + (d === 0 ? 1 : d === 1 ? -1 : 0);
              const nz = cz + (d === 2 ? 1 : d === 3 ? -1 : 0);
              if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
              const ni = nz * cols + nx;
              if (visited[ni] || staticBlocked[ni] || heightGrid[ni] > rugSurfaceMaxY) continue;
              visited[ni] = 1;
              comp.push(ni);
            }
          }
          if (!bestComp || comp.length > bestComp.length) bestComp = comp;
        }
        if (bestComp && bestComp.length > 0) {
          const keep = new Uint8Array(total);
          for (let i = 0; i < bestComp.length; i++) keep[bestComp[i]] = 1;
          for (let i = 0; i < total; i++) {
            if (!staticBlocked[i] && heightGrid[i] <= rugSurfaceMaxY && !keep[i]) {
              staticBlocked[i] = 1;
            }
          }
        }
      })();

      if (rid) {
        bakeCache.set(rid, {
          minX, maxX, minZ, maxZ, cols, rows, rugSurfaceMaxY,
          heightGrid: new Float32Array(heightGrid),
          overheadGrid: new Uint8Array(overheadGrid),
          staticBlocked: new Uint8Array(staticBlocked)
        });
      }

      graphDirty = true;
      rebuildAbstractGraph();
      if (onProgress) onProgress(1.0);
    }

    // 检测指针命中的家具高台面（沙发、凳子、茶几、书桌、床、电视柜等平坦顶面）
    function raycastPerchSurface(pointerRaycaster) {
      const targets = [];
      for (let i = 0; i < cachedRoomMeshes.length; i++) targets.push(cachedRoomMeshes[i].mesh);
      for (let i = 0; i < dynamicPerchMeshes.length; i++) targets.push(dynamicPerchMeshes[i]);
      if (!targets.length) return null;
      const hits = pointerRaycaster.intersectObjects(targets, false);
      const normalMat = new THREE.Matrix3();
      const wNormal = new THREE.Vector3();
      const headRay = new THREE.Raycaster();
      const upDir = new THREE.Vector3(0, 1, 0);

      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        const p = h.point;
        if (p.x < minX + 0.30 || p.x > maxX - 0.30 || p.z < minZ + 0.30 || p.z > maxZ - 0.30) continue;
        if (p.y < rugSurfaceMaxY + 0.08 || p.y > 4.8) continue;
        if (!h.face) continue;
        normalMat.getNormalMatrix(h.object.matrixWorld);
        wNormal.copy(h.face.normal).applyMatrix3(normalMat).normalize();
        if (wNormal.y < 0.72) continue;

        headRay.set(new THREE.Vector3(p.x, p.y + 0.08, p.z), upDir);
        headRay.far = 0.85;
        const headHits = headRay.intersectObjects(targets, false);
        if (headHits.length > 0) continue;

        return { x: p.x, y: p.y, z: p.z, meshName: h.object.name || '家具台面' };
      }
      return null;
    }

    // 宽松台面射线：不检查头顶净空，用于阁楼二层这类净空不足但确实可站的楼板
    function raycastSurfaceLoose(pointerRaycaster) {
      const targets = [];
      for (let i = 0; i < cachedRoomMeshes.length; i++) targets.push(cachedRoomMeshes[i].mesh);
      for (let i = 0; i < dynamicPerchMeshes.length; i++) targets.push(dynamicPerchMeshes[i]);
      if (!targets.length) return null;
      const hits = pointerRaycaster.intersectObjects(targets, false);
      const normalMat = new THREE.Matrix3();
      const wNormal = new THREE.Vector3();
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        const p = h.point;
        if (p.x < minX + 0.15 || p.x > maxX - 0.15 || p.z < minZ + 0.15 || p.z > maxZ - 0.15) continue;
        if (p.y < rugSurfaceMaxY + 0.06 || p.y > 9.0) continue;
        if (!h.face) continue;
        normalMat.getNormalMatrix(h.object.matrixWorld);
        wNormal.copy(h.face.normal).applyMatrix3(normalMat).normalize();
        if (wNormal.y < 0.62) continue;
        return { x: p.x, y: p.y, z: p.z, meshName: h.object.name || '台面' };
      }
      return null;
    }

    function samplePerchAt(wx, wz) {
      const candidates = [];
      for (let i = 0; i < cachedRoomMeshes.length; i++) {
        const eb = cachedRoomMeshes[i].box;
        if (wx >= eb.min.x - 0.05 && wx <= eb.max.x + 0.05 &&
            wz >= eb.min.z - 0.05 && wz <= eb.max.z + 0.05) {
          candidates.push(cachedRoomMeshes[i].mesh);
        }
      }
      for (let i = 0; i < dynamicPerchMeshes.length; i++) candidates.push(dynamicPerchMeshes[i]);
      if (!candidates.length) return null;
      const ray = new THREE.Raycaster(new THREE.Vector3(wx, 7.5, wz), new THREE.Vector3(0, -1, 0));
      const hits = ray.intersectObjects(candidates, false);
      const normalMat = new THREE.Matrix3();
      const wNormal = new THREE.Vector3();
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        if (h.point.y < rugSurfaceMaxY + 0.08 || h.point.y > 6.0) continue;
        if (!h.face) continue;
        normalMat.getNormalMatrix(h.object.matrixWorld);
        wNormal.copy(h.face.normal).applyMatrix3(normalMat).normalize();
        if (wNormal.y < 0.72) continue;
        return { x: wx, y: h.point.y, z: wz };
      }
      return null;
    }

    // 沿起跳方向从台面中心向外步进，找到仍处于同一台面上的最边缘起跳点（供猫先走到边缘再低头看地）
    function findSurfaceEdge(startX, startY, startZ, targetX, targetZ, inset) {
      const dx = targetX - startX, dz = targetZ - startZ;
      const totalD = Math.hypot(dx, dz);
      if (totalD < 0.05) return { x: startX, y: startY, z: startZ };
      const ux = dx / totalD, uz = dz / totalD;
      let lastX = startX, lastY = startY, lastZ = startZ;
      const step = 0.14;
      const maxScan = Math.min(totalD, 4.0);
      for (let d = step; d <= maxScan; d += step) {
        const px = startX + ux * d;
        const pz = startZ + uz * d;
        const p = samplePerchAt(px, pz);
        if (!p || Math.abs(p.y - startY) > 0.28) {
          // 回退 inset（让猫前爪刚好停在边缘内侧，不悬空穿模）
          const back = Math.max(0, d - step - (inset || 0.22));
          const ex = startX + ux * back;
          const ez = startZ + uz * back;
          const ep = samplePerchAt(ex, ez);
          return { x: ex, y: ep ? ep.y : lastY, z: ez };
        }
        lastX = px; lastY = p.y; lastZ = pz;
      }
      return { x: lastX, y: lastY, z: lastZ };
    }

    // 扫描周围可跳跃的家具台面：mode = 'level'（同高度跨越，如沙发->茶几）或 'up'（向上高跳，受猫真实最大跳跃高度约束）
    function findNearbyPerch(fromX, fromY, fromZ, mode, maxJumpUpH) {
      const minR = mode === 'level' ? 1.8 : 0.9;
      const maxR = mode === 'level' ? 5.6 : 4.2;
      let best = null;
      let bestScore = Infinity;
      const angles = 24;
      for (let r = minR; r <= maxR; r += 0.45) {
        for (let ai = 0; ai < angles; ai++) {
          const a = (ai / angles) * Math.PI * 2;
          const wx = fromX + Math.cos(a) * r;
          const wz = fromZ + Math.sin(a) * r;
          if (wx < minX + 0.55 || wx > maxX - 0.55 || wz < minZ + 0.55 || wz > maxZ - 0.55) continue;
          const p = samplePerchAt(wx, wz);
          if (!p) continue;
          const dy = p.y - fromY;
          if (mode === 'level') {
            if (Math.abs(dy) > 0.48) continue;
            // 确保中间存在落差/空隙（即跳到另一件家具，而不是在同一个平面上瞎跳）
            const mid = samplePerchAt((fromX + wx) * 0.5, (fromZ + wz) * 0.5);
            if (mid && Math.abs(mid.y - fromY) < 0.25) continue;
          } else if (mode === 'up') {
            if (dy < 0.35 || dy > (maxJumpUpH || 2.1)) continue;
          } else {
            continue;
          }
          // 确保目标点周围 0.22m 也有平缓台面支撑，避免跳到尖角上
          const sup1 = samplePerchAt(wx + 0.22, wz);
          const sup2 = samplePerchAt(wx - 0.22, wz);
          if (!sup1 || !sup2 || Math.abs(sup1.y - p.y) > 0.22 || Math.abs(sup2.y - p.y) > 0.22) continue;

          const score = r + Math.abs(dy) * 0.5;
          if (score < bestScore) {
            bestScore = score;
            best = { x: wx, y: p.y, z: wz };
          }
        }
      }
      return best;
    }

    function updateDynamicObstacles(decorObstacles, agentRadius) {
      dynamicBlocked.fill(0);
      const list = decorObstacles || [];
      const pad = Math.max(0.18, (agentRadius || 0.24) * 0.72);
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (o.type === 'box' && typeof o.minX === 'number') {
          const x0 = Math.max(0, Math.floor((o.minX - pad - minX) / CELL_SIZE));
          const x1 = Math.min(cols - 1, Math.floor((o.maxX + pad - minX) / CELL_SIZE));
          const z0 = Math.max(0, Math.floor((o.minZ - pad - minZ) / CELL_SIZE));
          const z1 = Math.min(rows - 1, Math.floor((o.maxZ + pad - minZ) / CELL_SIZE));
          for (let gz = z0; gz <= z1; gz++) {
            for (let gx = x0; gx <= x1; gx++) {
              dynamicBlocked[idx(gx, gz)] = 1;
            }
          }
        } else if (typeof o.x === 'number') {
          const rad = (o.r || 0.35) + pad;
          const x0 = Math.max(0, Math.floor((o.x - rad - minX) / CELL_SIZE));
          const x1 = Math.min(cols - 1, Math.floor((o.x + rad - minX) / CELL_SIZE));
          const z0 = Math.max(0, Math.floor((o.z - rad - minZ) / CELL_SIZE));
          const z1 = Math.min(rows - 1, Math.floor((o.z + rad - minZ) / CELL_SIZE));
          for (let gz = z0; gz <= z1; gz++) {
            const wz = minZ + (gz + 0.5) * CELL_SIZE;
            for (let gx = x0; gx <= x1; gx++) {
              const wx = minX + (gx + 0.5) * CELL_SIZE;
              if (Math.hypot(wx - o.x, wz - o.z) <= rad) {
                dynamicBlocked[idx(gx, gz)] = 1;
              }
            }
          }
        }
      }
      graphDirty = true;
    }

    // 局部栅格 A*（可限定在单簇或整图局部范围）
    function localAStar(sx, sz, gx, gz, minGX, maxGX, minGZ, maxGZ, maxNodes) {
      if (sx === gx && sz === gz) return { path: [{ gx: sx, gz: sz }], cost: 0 };
      const w = maxGX - minGX + 1;
      const h = maxGZ - minGZ + 1;
      const size = w * h;
      const gScore = new Float32Array(size);
      gScore.fill(1e9);
      const cameFrom = new Int32Array(size);
      cameFrom.fill(-1);
      const closed = new Uint8Array(size);

      function lidx(x, z) { return (z - minGZ) * w + (x - minGX); }
      const startLi = lidx(sx, sz);
      gScore[startLi] = 0;

      const open = new MinHeap();
      open.push({ gx: sx, gz: sz, g: 0, f: Math.hypot(gx - sx, gz - sz) });

      const dirs = [
        [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
        [1, 1, 1.4142], [-1, 1, 1.4142], [1, -1, 1.4142], [-1, -1, 1.4142]
      ];
      let expanded = 0;
      const limit = maxNodes || 4000;

      while (open.size > 0 && expanded < limit) {
        const cur = open.pop();
        const cli = lidx(cur.gx, cur.gz);
        if (closed[cli]) continue;
        closed[cli] = 1;
        expanded++;

        if (cur.gx === gx && cur.gz === gz) {
          const path = [];
          let ci = cli;
          while (ci !== -1) {
            const px = (ci % w) + minGX;
            const pz = Math.floor(ci / w) + minGZ;
            path.push({ gx: px, gz: pz });
            ci = cameFrom[ci];
          }
          path.reverse();
          return { path, cost: gScore[cli] };
        }

        for (let d = 0; d < 8; d++) {
          const nx = cur.gx + dirs[d][0];
          const nz = cur.gz + dirs[d][1];
          if (nx < minGX || nx > maxGX || nz < minGZ || nz > maxGZ) continue;
          if (!isCellWalkable(nx, nz)) continue;
          // 对角线防切角穿模：必须两侧正交格均可通行
          if (d >= 4) {
            if (!isCellWalkable(cur.gx + dirs[d][0], cur.gz) || !isCellWalkable(cur.gx, cur.gz + dirs[d][1])) {
              continue;
            }
          }
          const nli = lidx(nx, nz);
          if (closed[nli]) continue;
          const ng = cur.g + dirs[d][2];
          if (ng < gScore[nli]) {
            gScore[nli] = ng;
            cameFrom[nli] = cli;
            const hf = ng + Math.hypot(gx - nx, gz - nz);
            open.push({ gx: nx, gz: nz, g: ng, f: hf });
          }
        }
      }
      return null;
    }

    function rebuildAbstractGraph() {
      cCols = Math.ceil(cols / CLUSTER_SIZE);
      cRows = Math.ceil(rows / CLUSTER_SIZE);
      portals = [];
      clusterPortals = new Array(cCols * cRows);
      for (let i = 0; i < clusterPortals.length; i++) clusterPortals[i] = [];

      function addPortal(gx, gz) {
        const cx = Math.floor(gx / CLUSTER_SIZE);
        const cz = Math.floor(gz / CLUSTER_SIZE);
        const cIdx = cz * cCols + cx;
        // 复用同格已有 Portal
        const list = clusterPortals[cIdx];
        for (let i = 0; i < list.length; i++) {
          const p = portals[list[i]];
          if (p.gx === gx && p.gz === gz) return p.id;
        }
        const id = portals.length;
        portals.push({ id, gx, gz, cx, cz, cIdx, adj: [] });
        list.push(id);
        return id;
      }

      function linkPortals(a, b, cost) {
        portals[a].adj.push({ to: b, cost });
        portals[b].adj.push({ to: a, cost });
      }

      // 1) 提取垂直簇边界 Portal
      for (let cx = 0; cx < cCols - 1; cx++) {
        const bx = (cx + 1) * CLUSTER_SIZE - 1;
        for (let cz = 0; cz < cRows; cz++) {
          const zStart = cz * CLUSTER_SIZE;
          const zEnd = Math.min(rows - 1, zStart + CLUSTER_SIZE - 1);
          let runStart = -1;
          for (let gz = zStart; gz <= zEnd + 1; gz++) {
            const pass = gz <= zEnd && isCellWalkable(bx, gz) && isCellWalkable(bx + 1, gz);
            if (pass && runStart === -1) runStart = gz;
            if (!pass && runStart !== -1) {
              const mid = (runStart + gz - 1) >> 1;
              const pA = addPortal(bx, mid);
              const pB = addPortal(bx + 1, mid);
              linkPortals(pA, pB, 1.0);
              runStart = -1;
            }
          }
        }
      }

      // 2) 提取水平簇边界 Portal
      for (let cz = 0; cz < cRows - 1; cz++) {
        const bz = (cz + 1) * CLUSTER_SIZE - 1;
        for (let cx = 0; cx < cCols; cx++) {
          const xStart = cx * CLUSTER_SIZE;
          const xEnd = Math.min(cols - 1, xStart + CLUSTER_SIZE - 1);
          let runStart = -1;
          for (let gx = xStart; gx <= xEnd + 1; gx++) {
            const pass = gx <= xEnd && isCellWalkable(gx, bz) && isCellWalkable(gx, bz + 1);
            if (pass && runStart === -1) runStart = gx;
            if (!pass && runStart !== -1) {
              const mid = (runStart + gx - 1) >> 1;
              const pA = addPortal(mid, bz);
              const pB = addPortal(mid, bz + 1);
              linkPortals(pA, pB, 1.0);
              runStart = -1;
            }
          }
        }
      }

      // 3) 计算簇内两两 Portal 的真实最短路径边（Intra-cluster edges）
      for (let cz = 0; cz < cRows; cz++) {
        const minGZ = cz * CLUSTER_SIZE;
        const maxGZ = Math.min(rows - 1, minGZ + CLUSTER_SIZE - 1);
        for (let cx = 0; cx < cCols; cx++) {
          const minGX = cx * CLUSTER_SIZE;
          const maxGX = Math.min(cols - 1, minGX + CLUSTER_SIZE - 1);
          const list = clusterPortals[cz * cCols + cx];
          for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
              const p1 = portals[list[i]], p2 = portals[list[j]];
              const res = localAStar(p1.gx, p1.gz, p2.gx, p2.gz, minGX, maxGX, minGZ, maxGZ, 256);
              if (res) linkPortals(p1.id, p2.id, res.cost);
            }
          }
        }
      }
      graphDirty = false;
    }

    function hasLineOfSight(ax, az, bx, bz) {
      let x0 = ax, z0 = az;
      const dx = Math.abs(bx - ax), dz = Math.abs(bz - az);
      const sx = ax < bx ? 1 : -1;
      const sz = az < bz ? 1 : -1;
      let err = dx - dz;
      while (true) {
        if (!isCellWalkable(x0, z0)) return false;
        if (x0 === bx && z0 === bz) break;
        const e2 = err * 2;
        const ox = x0, oz = z0;
        if (e2 > -dz) { err -= dz; x0 += sx; }
        if (e2 < dx)  { err += dx; z0 += sz; }
        if (x0 !== ox && z0 !== oz) {
          if (!isCellWalkable(x0, oz) || !isCellWalkable(ox, z0)) return false;
        }
      }
      return true;
    }

    function smoothGridPath(gridPath) {
      if (!gridPath || gridPath.length <= 2) return gridPath;
      const out = [gridPath[0]];
      let i = 0;
      while (i < gridPath.length - 1) {
        let furthest = i + 1;
        for (let j = gridPath.length - 1; j > i + 1; j--) {
          if (hasLineOfSight(gridPath[i].gx, gridPath[i].gz, gridPath[j].gx, gridPath[j].gz)) {
            furthest = j;
            break;
          }
        }
        out.push(gridPath[furthest]);
        i = furthest;
      }
      return out;
    }

    function findNearestWalkableGrid(gx, gz, maxRings) {
      if (isCellWalkable(gx, gz)) return { gx, gz };
      const lim = maxRings || 3;
      for (let r = 1; r <= lim; r++) {
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) {
            if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
            if (isCellWalkable(gx + dx, gz + dz)) return { gx: gx + dx, gz: gz + dz };
          }
        }
      }
      return null;
    }

    function findPath(startX, startZ, goalX, goalZ, opts) {
      if (graphDirty) rebuildAbstractGraph();
      opts = opts || {};
      const sg0 = worldToGrid(startX, startZ);
      const gg0 = worldToGrid(goalX, goalZ);

      const sg = findNearestWalkableGrid(sg0.gx, sg0.gz, 3);
      const gg = findNearestWalkableGrid(gg0.gx, gg0.gz, opts.goalSnapRings !== undefined ? opts.goalSnapRings : 1);
      if (!sg || !gg) return null;

      if (sg.gx === gg.gx && sg.gz === gg.gz) {
        const w = gridToWorld(gg.gx, gg.gz);
        return [{ x: w.x, z: w.z }];
      }

      // 若起点终点在同一簇或直接可视，直接走局部加速
      const scx = Math.floor(sg.gx / CLUSTER_SIZE), scz = Math.floor(sg.gz / CLUSTER_SIZE);
      const gcx = Math.floor(gg.gx / CLUSTER_SIZE), gcz = Math.floor(gg.gz / CLUSTER_SIZE);
      if (hasLineOfSight(sg.gx, sg.gz, gg.gx, gg.gz)) {
        const w = gridToWorld(gg.gx, gg.gz);
        return [{ x: w.x, z: w.z }];
      }

      let rawPath = null;
      if (scx === gcx && scz === gcz) {
        const minGX = scx * CLUSTER_SIZE, maxGX = Math.min(cols - 1, minGX + CLUSTER_SIZE - 1);
        const minGZ = scz * CLUSTER_SIZE, maxGZ = Math.min(rows - 1, minGZ + CLUSTER_SIZE - 1);
        const res = localAStar(sg.gx, sg.gz, gg.gx, gg.gz, minGX, maxGX, minGZ, maxGZ, 256);
        if (res) rawPath = res.path;
      }

      // HPA* 抽象图 A*（临时接入起终点到所属簇的 Portal）
      if (!rawPath && portals.length > 0) {
        const sId = portals.length;
        const gId = portals.length + 1;
        const sAdj = [];
        const gAdj = [];

        const sList = clusterPortals[scz * cCols + scx] || [];
        const sMinGX = scx * CLUSTER_SIZE, sMaxGX = Math.min(cols - 1, sMinGX + CLUSTER_SIZE - 1);
        const sMinGZ = scz * CLUSTER_SIZE, sMaxGZ = Math.min(rows - 1, sMinGZ + CLUSTER_SIZE - 1);
        for (let i = 0; i < sList.length; i++) {
          const p = portals[sList[i]];
          const r = localAStar(sg.gx, sg.gz, p.gx, p.gz, sMinGX, sMaxGX, sMinGZ, sMaxGZ, 256);
          if (r) sAdj.push({ to: p.id, cost: r.cost });
        }

        const gList = clusterPortals[gcz * cCols + gcx] || [];
        const gMinGX = gcx * CLUSTER_SIZE, gMaxGX = Math.min(cols - 1, gMinGX + CLUSTER_SIZE - 1);
        const gMinGZ = gcz * CLUSTER_SIZE, gMaxGZ = Math.min(rows - 1, gMinGZ + CLUSTER_SIZE - 1);
        const goalReachMap = new Map();
        for (let i = 0; i < gList.length; i++) {
          const p = portals[gList[i]];
          const r = localAStar(p.gx, p.gz, gg.gx, gg.gz, gMinGX, gMaxGX, gMinGZ, gMaxGZ, 256);
          if (r) {
            gAdj.push({ from: p.id, cost: r.cost });
            goalReachMap.set(p.id, r.cost);
          }
        }

        if (sAdj.length > 0 && gAdj.length > 0) {
          const nNodes = portals.length + 2;
          const dist = new Float32Array(nNodes);
          dist.fill(1e9);
          const prev = new Int32Array(nNodes);
          prev.fill(-1);
          const vis = new Uint8Array(nNodes);
          dist[sId] = 0;
          const heap = new MinHeap();
          heap.push({ id: sId, g: 0, f: Math.hypot(gg.gx - sg.gx, gg.gz - sg.gz) });

          let found = false;
          while (heap.size > 0) {
            const cur = heap.pop();
            if (vis[cur.id]) continue;
            vis[cur.id] = 1;
            if (cur.id === gId) { found = true; break; }

            let edges;
            if (cur.id === sId) {
              edges = sAdj;
            } else {
              edges = portals[cur.id].adj;
              if (goalReachMap.has(cur.id)) {
                const gc = cur.g + goalReachMap.get(cur.id);
                if (gc < dist[gId]) {
                  dist[gId] = gc;
                  prev[gId] = cur.id;
                  heap.push({ id: gId, g: gc, f: gc });
                }
              }
            }
            for (let ei = 0; ei < edges.length; ei++) {
              const e = edges[ei];
              if (vis[e.to]) continue;
              const ng = cur.g + e.cost;
              if (ng < dist[e.to]) {
                dist[e.to] = ng;
                prev[e.to] = cur.id;
                const tp = portals[e.to];
                heap.push({ id: e.to, g: ng, f: ng + Math.hypot(gg.gx - tp.gx, gg.gz - tp.gz) });
              }
            }
          }

          if (found) {
            const chain = [];
            let cur = gId;
            while (cur !== -1) { chain.push(cur); cur = prev[cur]; }
            chain.reverse();

            // 沿抽象 Portal 链逐段精化为连续栅格路径
            rawPath = [{ gx: sg.gx, gz: sg.gz }];
            for (let ci = 0; ci < chain.length - 1; ci++) {
              const a = chain[ci] === sId ? sg : portals[chain[ci]];
              const b = chain[ci + 1] === gId ? gg : portals[chain[ci + 1]];
              if (Math.abs(a.gx - b.gx) + Math.abs(a.gz - b.gz) <= 1) {
                rawPath.push({ gx: b.gx, gz: b.gz });
              } else {
                const minGX = Math.max(0, Math.min(a.gx, b.gx) - 2);
                const maxGX = Math.min(cols - 1, Math.max(a.gx, b.gx) + 2);
                const minGZ = Math.max(0, Math.min(a.gz, b.gz) - 2);
                const maxGZ = Math.min(rows - 1, Math.max(a.gz, b.gz) + 2);
                const seg = localAStar(a.gx, a.gz, b.gx, b.gz, minGX, maxGX, minGZ, maxGZ, 400);
                if (seg && seg.path.length > 1) {
                  for (let k = 1; k < seg.path.length; k++) rawPath.push(seg.path[k]);
                } else {
                  rawPath.push({ gx: b.gx, gz: b.gz });
                }
              }
            }
          }
        }
      }

      // 若同簇内被家具隔开需绕行邻簇但抽象图未命中，执行一次有限步全域 A* 兜底
      if (!rawPath) {
        const res = localAStar(sg.gx, sg.gz, gg.gx, gg.gz, 0, cols - 1, 0, rows - 1, 2200);
        if (!res) return null;
        rawPath = res.path;
      }

      const smoothed = smoothGridPath(rawPath);
      const worldPts = [];
      for (let i = 1; i < smoothed.length; i++) {
        worldPts.push(gridToWorld(smoothed[i].gx, smoothed[i].gz));
      }
      if (!worldPts.length) {
        worldPts.push(gridToWorld(gg.gx, gg.gz));
      }
      return worldPts;
    }

    function sampleHeight(wx, wz) {
      const fx = (wx - minX) / CELL_SIZE - 0.5;
      const fz = (wz - minZ) / CELL_SIZE - 0.5;
      const x0 = Math.max(0, Math.min(cols - 1, Math.floor(fx)));
      const z0 = Math.max(0, Math.min(rows - 1, Math.floor(fz)));
      const x1 = Math.min(cols - 1, x0 + 1);
      const z1 = Math.min(rows - 1, z0 + 1);
      const tx = Math.max(0, Math.min(1, fx - x0));
      const tz = Math.max(0, Math.min(1, fz - z0));

      const h00 = heightGrid[idx(x0, z0)];
      const h10 = heightGrid[idx(x1, z0)];
      const h01 = heightGrid[idx(x0, z1)];
      const h11 = heightGrid[idx(x1, z1)];
      // 对地毯边缘取偏上保守插值，避免猫爪在过渡区轻微陷入地毯
      const h0 = h00 + (h10 - h00) * tx;
      const h1 = h01 + (h11 - h01) * tx;
      return Math.max(floorBaseY, h0 + (h1 - h0) * tz);
    }

    function isOverheadClear(wx, wz, radius) {
      const r = Math.max(0.12, radius || 0.28);
      const offsets = [
        [0, 0], [r, 0], [-r, 0], [0, r], [0, -r],
        [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, -r * 0.7]
      ];
      for (let i = 0; i < offsets.length; i++) {
        const px = wx + offsets[i][0];
        const pz = wz + offsets[i][1];
        if (px < minX + 0.25 || px > maxX - 0.25 || pz < minZ + 0.25 || pz > maxZ - 0.25) return false;
        const g = worldToGrid(px, pz);
        if (overheadGrid[idx(g.gx, g.gz)]) return false;
      }
      return true;
    }

    function isWalkable(wx, wz) {
      if (wx < minX + 0.2 || wx > maxX - 0.2 || wz < minZ + 0.2 || wz > maxZ - 0.2) return false;
      const g = worldToGrid(wx, wz);
      return isCellWalkable(g.gx, g.gz);
    }

    function findNearestWalkable(wx, wz, maxRings) {
      const g = worldToGrid(wx, wz);
      const res = findNearestWalkableGrid(g.gx, g.gz, maxRings || 10);
      return res ? gridToWorld(res.gx, res.gz) : null;
    }

    function getRandomWalkablePoint(fromX, fromZ, minDist) {
      const md = minDist || 1.2;
      for (let tries = 0; tries < 40; tries++) {
        const gx = 1 + Math.floor(Math.random() * Math.max(1, cols - 2));
        const gz = 1 + Math.floor(Math.random() * Math.max(1, rows - 2));
        if (!isCellWalkable(gx, gz)) continue;
        const w = gridToWorld(gx, gz);
        if (Math.hypot(w.x - fromX, w.z - fromZ) >= md) return w;
      }
      return null;
    }

    function getStats() {
      let walkCount = 0, overheadCount = 0, maxH = 0;
      for (let i = 0; i < cols * rows; i++) {
        if (!staticBlocked[i] && !dynamicBlocked[i]) walkCount++;
        if (overheadGrid[i]) overheadCount++;
        if (heightGrid[i] > maxH) maxH = heightGrid[i];
      }
      return {
        cols, rows, cellSize: CELL_SIZE, clusterSize: CLUSTER_SIZE,
        portals: portals.length, walkableCells: walkCount,
        overheadBlockedCells: overheadCount, maxSurfaceY: Number(maxH.toFixed(4))
      };
    }

    return {
      CELL_SIZE,
      CLUSTER_SIZE,
      bakeRoom,
      bakeRoomAsync,
      raycastPerchSurface,
      raycastSurfaceLoose,
      samplePerchAt,
      findSurfaceEdge,
      findNearbyPerch,
      updateDynamicObstacles,
      findPath,
      sampleHeight,
      isOverheadClear,
      isWalkable,
      findNearestWalkable,
      getRandomWalkablePoint,
      setDynamicPerchMeshes: function (meshes) { dynamicPerchMeshes = Array.isArray(meshes) ? meshes.slice() : []; },
      invalidateCache: function (roomId) { if (roomId) bakeCache.delete(roomId); else bakeCache.clear(); },
      getStats
    };
  }

  return { createEngine };
})();
