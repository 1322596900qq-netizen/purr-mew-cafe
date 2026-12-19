/**
 * v7.3.1 稳态体积碰撞与防穿模物理引擎 (Zero-Flicker Oriented 2D Capsule PBD Solver)
 * - 修复了对象引用自碰撞导致的散步/吃饭高频闪烁 Bug
 * - 确定性右手滞回绕障（消除迎面对冲左右高频甩头）
 * - 专属猫碗/猫抓球安全停靠包络（吃饭/抓球稳如泰山不弹开）
 * - 8 轮无过冲 PBD 刚体解算，四猫自适应体型零穿模
 */
window.CatCollision = (function () {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function isSameCat(a, b) {
    if (!a || !b) return false;
    return (a === b) || (a.root && b.root && a.root === b.root) || (a.name && b.name && a.name === b.name);
  }

  // 获取单只猫的世界空间 2D 朝向胶囊体（按 scaleRatio 自适应大猫/小猫体型）
  function getCatCapsule(cat) {
    const pos = cat.root.position;
    const yaw = (cat.state && typeof cat.state.facingYaw === 'number') ? cat.state.facingYaw : cat.root.rotation.y;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const mode = cat.state ? cat.state.mode : 'idle';
    const sr = (typeof cat.scaleRatio === 'number') ? cat.scaleRatio : 1.0;
    const zRear = ((mode === 'sleep') ? -0.15 : -0.20) * sr;
    const zFront = ((mode === 'sleep') ? 0.19 : 0.24) * sr;
    const r = ((mode === 'sleep') ? 0.185 : 0.175) * sr;
    return {
      ax: pos.x + fx * zRear,
      az: pos.z + fz * zRear,
      bx: pos.x + fx * zFront,
      bz: pos.z + fz * zFront,
      cx: pos.x,
      cz: pos.z,
      fx: fx,
      fz: fz,
      sr: sr,
      r: r
    };
  }

  function closestPointOnSeg(px, pz, ax, az, bx, bz) {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    let t = 0;
    if (lenSq > 1e-10) {
      t = clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1);
    }
    return { x: ax + abx * t, z: az + abz * t, t: t };
  }

  function closestPointsSegSeg(ax1, az1, bx1, bz1, ax2, az2, bx2, bz2) {
    const d1x = bx1 - ax1, d1z = bz1 - az1;
    const d2x = bx2 - ax2, d2z = bz2 - az2;
    const rx = ax1 - ax2, rz = az1 - az2;
    const a = d1x * d1x + d1z * d1z;
    const e = d2x * d2x + d2z * d2z;
    const f = d2x * rx + d2z * rz;
    let s, t;

    if (a <= 1e-10 && e <= 1e-10) {
      s = 0; t = 0;
    } else if (a <= 1e-10) {
      s = 0; t = clamp(f / e, 0, 1);
    } else {
      const c = d1x * rx + d1z * rz;
      if (e <= 1e-10) {
        t = 0; s = clamp(-c / a, 0, 1);
      } else {
        const b = d1x * d2x + d1z * d2z;
        const denom = a * e - b * b;
        if (denom !== 0) {
          s = clamp((b * f - c * e) / denom, 0, 1);
        } else {
          s = 0;
        }
        t = (b * s + f) / e;
        if (t < 0) {
          t = 0;
          s = clamp(-c / a, 0, 1);
        } else if (t > 1) {
          t = 1;
          s = clamp((b - c) / a, 0, 1);
        }
      }
    }
    const p1x = ax1 + d1x * s, p1z = az1 + d1z * s;
    const p2x = ax2 + d2x * t, p2z = az2 + d2z * t;
    const dx = p1x - p2x, dz = p1z - p2z;
    return { p1x: p1x, p1z: p1z, p2x: p2x, p2z: p2z, dx: dx, dz: dz, dist: Math.hypot(dx, dz) };
  }

  function computeCapsuleObstaclePush(cap, obs) {
    if (obs.type === 'box') {
      let bestPen = 0, bestNx = 0, bestNz = 0;
      for (let i = 0; i <= 4; i++) {
        const u = i * 0.25;
        const px = cap.ax + (cap.bx - cap.ax) * u;
        const pz = cap.az + (cap.bz - cap.az) * u;
        const qx = clamp(px, obs.minX, obs.maxX);
        const qz = clamp(pz, obs.minZ, obs.maxZ);
        const dx = px - qx, dz = pz - qz;
        const d = Math.hypot(dx, dz);
        let pen = 0, nx = 0, nz = 0;
        if (d > 1e-6) {
          if (d < cap.r) {
            pen = cap.r - d;
            nx = dx / d;
            nz = dz / d;
          }
        } else {
          const dl = px - obs.minX, dr = obs.maxX - px;
          const dt = pz - obs.minZ, db = obs.maxZ - pz;
          const m = Math.min(dl, dr, dt, db);
          if (m === dl)      { nx = -1; nz = 0; pen = dl + cap.r; }
          else if (m === dr) { nx =  1; nz = 0; pen = dr + cap.r; }
          else if (m === dt) { nx =  0; nz = -1; pen = dt + cap.r; }
          else               { nx =  0; nz =  1; pen = db + cap.r; }
        }
        if (pen > bestPen) { bestPen = pen; bestNx = nx; bestNz = nz; }
      }
      if (bestPen > 0.0005) {
        return { x: bestNx * bestPen, z: bestNz * bestPen, pen: bestPen };
      }
      return null;
    } else {
      const cp = closestPointOnSeg(obs.x, obs.z, cap.ax, cap.az, cap.bx, cap.bz);
      let dx = cp.x - obs.x;
      let dz = cp.z - obs.z;
      let d = Math.hypot(dx, dz);
      const minD = cap.r + obs.r;
      if (d < minD - 0.0005) {
        if (d < 1e-6) {
          dx = cap.cx - obs.x;
          dz = cap.cz - obs.z;
          d = Math.hypot(dx, dz);
          if (d < 1e-6) { dx = 1; dz = 0; d = 1; }
        }
        const pen = minD - d;
        return { x: (dx / d) * pen, z: (dz / d) * pen, pen: pen };
      }
      return null;
    }
  }

  function clampCapsuleToBounds(cat, bounds) {
    if (!bounds) return;
    const cap = getCatCapsule(cat);
    const minX = Math.min(cap.ax, cap.bx) - cap.r;
    const maxX = Math.max(cap.ax, cap.bx) + cap.r;
    const minZ = Math.min(cap.az, cap.bz) - cap.r;
    const maxZ = Math.max(cap.az, cap.bz) + cap.r;

    if (minX < bounds.minX) cat.root.position.x += (bounds.minX - minX);
    if (maxX > bounds.maxX) cat.root.position.x -= (maxX - bounds.maxX);
    if (minZ < bounds.minZ) cat.root.position.z += (bounds.minZ - minZ);
    if (maxZ > bounds.maxZ) cat.root.position.z -= (maxZ - bounds.maxZ);
  }

  function resolveAllCollisions(cats, staticObstacles, worldBounds, iterations) {
    const iters = iterations || 8;
    const obsList = staticObstacles || [];
    const n = cats.length;

    // v10.7.0: 记录推离前坐标，迭代结束后做单帧推离限幅（<= 0.16 * sr），防止走路瞬移/闪烁
    const startPos = new Array(n);
    for (let i = 0; i < n; i++) {
      startPos[i] = { x: cats[i].root.position.x, z: cats[i].root.position.z };
    }

    const propColliders = [];
    for (let i = 0; i < n; i++) {
      if (cats[i].getActivePropCollider) {
        const pc = cats[i].getActivePropCollider();
        if (pc) propColliders.push(pc);
      }
    }

    for (let it = 0; it < iters; it++) {
      // 1) 猫 vs 猫（零过冲平滑硬分离）
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const c1 = cats[i], c2 = cats[j];
          const cap1 = getCatCapsule(c1);
          const cap2 = getCatCapsule(c2);
          const res = closestPointsSegSeg(
            cap1.ax, cap1.az, cap1.bx, cap1.bz,
            cap2.ax, cap2.az, cap2.bx, cap2.bz
          );
          const minDist = cap1.r + cap2.r;
          const pen = minDist - res.dist;
          const avgSr = Math.min(cap1.sr, cap2.sr) || 1.0;
          const deadzone = 0.014 * avgSr;
          if (pen > deadzone) {
            let nx, nz;
            if (res.dist > 1e-6) {
              nx = res.dx / res.dist;
              nz = res.dz / res.dist;
            } else {
              const cdx = cap1.cx - cap2.cx;
              const cdz = cap1.cz - cap2.cz;
              const cd = Math.hypot(cdx, cdz);
              if (cd > 1e-6) { nx = cdx / cd; nz = cdz / cd; }
              else { nx = (i % 2 === 0 ? 1 : -1); nz = 0; }
            }
            const m1 = c1.isMovingNow ? c1.isMovingNow() : false;
            const m2 = c2.isMovingNow ? c2.isMovingNow() : false;
            let w1 = 0.5, w2 = 0.5;
            if (m1 && !m2)      { w1 = 0.92; w2 = 0.08; }
            else if (!m1 && m2) { w1 = 0.08; w2 = 0.92; }
            // 带穿透死区的圆润错身滑过：仅在超过死区阈值时施加渐进切向错身，杜绝停靠边缘微触引发原地抖动
            const effPen = pen - deadzone;
            let slip = 0;
            if ((m1 || m2) && it === 0 && pen > 0.024 * avgSr) {
              slip = Math.min(effPen * 0.65, 0.055);
            }
            const tx = -nz, tz = nx;
            c1.root.position.x += nx * effPen * w1 + tx * slip * w1;
            c1.root.position.z += nz * effPen * w1 + tz * slip * w1;
            c2.root.position.x -= nx * effPen * w2 + tx * slip * w2;
            c2.root.position.z -= nz * effPen * w2 + tz * slip * w2;
          }
        }
      }

      // 2) 猫 vs 静态家具 + 动态猫碗/猫抓球
      for (let i = 0; i < n; i++) {
        const cat = cats[i];
        let cap = getCatCapsule(cat);

        for (let k = 0; k < obsList.length; k++) {
          const push = computeCapsuleObstaclePush(cap, obsList[k]);
          if (push) {
            cat.root.position.x += push.x;
            cat.root.position.z += push.z;
            cap = getCatCapsule(cat);
          }
        }

        for (let k = 0; k < propColliders.length; k++) {
          const pc = propColliders[k];
          if (pc.owner === cat.name) {
            // 自己正在用的猫碗/猫抓球：仅防止猫身中心扎进碗心（停靠距离 0.46*sr 远大于 0.34*sr，绝不反弹闪烁）
            const dx = cat.root.position.x - pc.x;
            const dz = cat.root.position.z - pc.z;
            const d = Math.hypot(dx, dz);
            const minOwnDist = 0.34 * cap.sr;
            if (d < minOwnDist - 0.0005 && d > 1e-6) {
              const p = minOwnDist - d;
              cat.root.position.x += (dx / d) * p;
              cat.root.position.z += (dz / d) * p;
              cap = getCatCapsule(cat);
            }
          } else {
            // 其他猫的猫碗/猫抓球：完整刚体阻挡
            const push = computeCapsuleObstaclePush(cap, { type: 'circle', x: pc.x, z: pc.z, r: pc.r });
            if (push) {
              cat.root.position.x += push.x;
              cat.root.position.z += push.z;
              cap = getCatCapsule(cat);
            }
          }
        }

        // 3) 房间四面墙体硬约束
        clampCapsuleToBounds(cat, worldBounds);
      }
    }

    // v10.7.0: PBD 单帧推离位移限幅（<= 0.16 * sr），平滑过渡消除单帧硬推闪烁
    for (let i = 0; i < n; i++) {
      const cat = cats[i];
      const sr = getCatCapsule(cat).sr || 1.0;
      const maxPush = 0.16 * sr;
      const pdx = cat.root.position.x - startPos[i].x;
      const pdz = cat.root.position.z - startPos[i].z;
      const pd = Math.hypot(pdx, pdz);
      if (pd > maxPush && pd > 1e-6) {
        const sc = maxPush / pd;
        cat.root.position.x = startPos[i].x + pdx * sc;
        cat.root.position.z = startPos[i].z + pdz * sc;
      }
    }
  }

  function isSpotFree(px, pz, r, excludeCat, cats, staticObstacles, worldBounds) {
    if (worldBounds) {
      if (px - r < worldBounds.minX || px + r > worldBounds.maxX ||
          pz - r < worldBounds.minZ || pz + r > worldBounds.maxZ) {
        return false;
      }
    }
    const obsList = staticObstacles || [];
    const probeCap = { ax: px, az: pz, bx: px, bz: pz, cx: px, cz: pz, r: r };
    for (let i = 0; i < obsList.length; i++) {
      if (computeCapsuleObstaclePush(probeCap, obsList[i])) return false;
    }
    if (cats) {
      for (let i = 0; i < cats.length; i++) {
        const c = cats[i];
        if (isSameCat(c, excludeCat)) continue;
        const cap = getCatCapsule(c);
        const cp = closestPointOnSeg(px, pz, cap.ax, cap.az, cap.bx, cap.bz);
        if (Math.hypot(px - cp.x, pz - cp.z) < (r + cap.r + 0.05)) return false;
        if (c.getActivePropCollider) {
          const pc = c.getActivePropCollider();
          if (pc && Math.hypot(px - pc.x, pz - pc.z) < (r + pc.r + 0.08)) return false;
        }
      }
    }
    return true;
  }

  function findFreePropPosition(cat, dist, propRadius, cats, staticObstacles, worldBounds) {
    const baseYaw = cat.state ? cat.state.facingYaw : cat.root.rotation.y;
    const cx = cat.root.position.x;
    const cz = cat.root.position.z;
    const angleOffsets = [0, 0.35, -0.35, 0.72, -0.72, 1.15, -1.15, 1.65, -1.65, Math.PI];
    const distScales = [1.0, 0.85, 1.15];
    for (let ds = 0; ds < distScales.length; ds++) {
      const d = dist * distScales[ds];
      for (let ai = 0; ai < angleOffsets.length; ai++) {
        const ang = baseYaw + angleOffsets[ai];
        const px = cx + Math.sin(ang) * d;
        const pz = cz + Math.cos(ang) * d;
        if (isSpotFree(px, pz, propRadius + 0.05, cat, cats, staticObstacles, worldBounds)) {
          return new THREE.Vector3(px, 0.008, pz);
        }
      }
    }
    return new THREE.Vector3(
      clamp(cx + Math.sin(baseYaw) * dist, -1.9, 1.9),
      0.008,
      clamp(cz + Math.cos(baseYaw) * dist, -0.9, 2.0)
    );
  }

  function findFreeTargetPosition(desiredX, desiredZ, cat, cats, staticObstacles, worldBounds) {
    const r = 0.24;
    if (isSpotFree(desiredX, desiredZ, r, cat, cats, staticObstacles, worldBounds)) {
      return new THREE.Vector3(desiredX, 0.008, desiredZ);
    }
    for (let ring = 1; ring <= 6; ring++) {
      const rad = ring * 0.28;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const tx = desiredX + Math.cos(a) * rad;
        const tz = desiredZ + Math.sin(a) * rad;
        if (isSpotFree(tx, tz, r, cat, cats, staticObstacles, worldBounds)) {
          return new THREE.Vector3(tx, 0.008, tz);
        }
      }
    }
    return new THREE.Vector3(cat.root.position.x, 0.008, cat.root.position.z);
  }

  // 平滑无振荡前瞻切向绕障转向（修复自避障 + 确定性右手滞回）
  function computeSteeringDirection(cat, desiredDx, desiredDz, cats, staticObstacles) {
    const distToGoal = Math.hypot(desiredDx, desiredDz);
    if (distToGoal < 1e-4) return { x: desiredDx, z: desiredDz };
    const dirX = desiredDx / distToGoal;
    const dirZ = desiredDz / distToGoal;

    // 非常接近最终落点时平滑衰减绕障权重，避免在碗/目标点前晃动
    const goalBlend = clamp((distToGoal - 0.16) / 0.28, 0.15, 1.0);
    const cap = getCatCapsule(cat);
    let avoidX = 0, avoidZ = 0;
    const lookAhead = 0.72;

    if (cats) {
      for (let i = 0; i < cats.length; i++) {
        const other = cats[i];
        if (isSameCat(other, cat)) continue;
        const ocap = getCatCapsule(other);
        const ox = (ocap.ax + ocap.bx) * 0.5;
        const oz = (ocap.az + ocap.bz) * 0.5;
        const rx = ox - cap.cx;
        const rz = oz - cap.cz;
        const d = Math.hypot(rx, rz);
        const safeR = cap.r + ocap.r + 0.24;
        if (d < safeR + lookAhead && d > 1e-4) {
          const fwd = rx * dirX + rz * dirZ;
          if (fwd > 0.0) {
            const u = clamp(1.0 - (d - safeR) / lookAhead, 0.0, 1.0);
            const strength = u * u * 0.95;
            // 确定性右手规则滞回：正前方偏角极小时固定向右侧平滑绕行，杜绝左右高频翻转
            const cross = dirX * rz - dirZ * rx;
            const side = (Math.abs(cross) < 0.08) ? 1 : (cross > 0 ? -1 : 1);
            const tx = -dirZ * side;
            const tz =  dirX * side;
            avoidX += ((-rx / d) * 0.45 + tx * 0.95) * strength;
            avoidZ += ((-rz / d) * 0.45 + tz * 0.95) * strength;
          }
        }
      }
    }

    const obsList = staticObstacles || [];
    for (let i = 0; i < obsList.length; i++) {
      const o = obsList[i];
      let qx = o.x, qz = o.z, orad = o.r || 0.5;
      if (o.type === 'box') {
        qx = clamp(cap.cx, o.minX, o.maxX);
        qz = clamp(cap.cz, o.minZ, o.maxZ);
        orad = 0.12;
      }
      const rx = qx - cap.cx;
      const rz = qz - cap.cz;
      const d = Math.hypot(rx, rz);
      const safeR = cap.r + orad + 0.18;
      if (d < safeR + 0.55 && d > 1e-4) {
        const fwd = rx * dirX + rz * dirZ;
        if (fwd > 0.0) {
          const u = clamp(1.0 - (d - safeR) / 0.55, 0.0, 1.0);
          const strength = u * u * 1.05;
          const cross = dirX * rz - dirZ * rx;
          const side = (Math.abs(cross) < 0.08) ? 1 : (cross > 0 ? -1 : 1);
          avoidX += ((-rx / d) * 0.65 + (-dirZ * side) * 0.90) * strength;
          avoidZ += ((-rz / d) * 0.65 + ( dirX * side) * 0.90) * strength;
        }
      }
    }

    const outX = dirX + avoidX * goalBlend;
    const outZ = dirZ + avoidZ * goalBlend;
    const outLen = Math.hypot(outX, outZ);
    if (outLen > 1e-4) {
      return { x: outX / outLen, z: outZ / outLen };
    }
    return { x: dirX, z: dirZ };
  }

  function createDebugVisuals(scene, cats, staticObstacles) {
    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);

    const obsLineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 });
    (staticObstacles || []).forEach(function (o) {
      const y0 = typeof o.minY === 'number' ? o.minY : 0;
      const y1 = typeof o.maxY === 'number' ? o.maxY : 0.75;
      const h = Math.max(0.35, y1 - y0);
      const cy = y0 + h * 0.5;
      let mesh;
      if (o.type === 'box') {
        const w = Math.max(0.05, o.maxX - o.minX);
        const d = Math.max(0.05, o.maxZ - o.minZ);
        const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d));
        mesh = new THREE.LineSegments(edges, obsLineMat);
        mesh.position.set((o.minX + o.maxX) * 0.5, cy, (o.minZ + o.maxZ) * 0.5);
      } else {
        const edges = new THREE.EdgesGeometry(new THREE.CylinderGeometry(o.r, o.r, h, 24));
        mesh = new THREE.LineSegments(edges, obsLineMat);
        mesh.position.set(o.x, cy, o.z);
      }
      group.add(mesh);
    });

    const catEntries = cats.map(function (cat) {
      const sr = (typeof cat.scaleRatio === 'number') ? cat.scaleRatio : 1.0;
      const cGroup = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0x4ade80, wireframe: true, transparent: true, opacity: 0.65 });
      const cylA = new THREE.Mesh(new THREE.CylinderGeometry(0.175 * sr, 0.175 * sr, 0.44 * sr, 16, 1, true), mat);
      const cylB = new THREE.Mesh(new THREE.CylinderGeometry(0.175 * sr, 0.175 * sr, 0.44 * sr, 16, 1, true), mat);
      const midBox = new THREE.Mesh(new THREE.BoxGeometry(0.35 * sr, 0.44 * sr, 0.44 * sr), mat);
      cylA.position.set(0, 0.23 * sr, -0.20 * sr);
      cylB.position.set(0, 0.23 * sr,  0.24 * sr);
      midBox.position.set(0, 0.23 * sr, 0.02 * sr);
      cGroup.add(cylA, cylB, midBox);
      group.add(cGroup);
      return { cat: cat, cGroup: cGroup };
    });

    function sync() {
      if (!group.visible) return;
      for (let i = 0; i < catEntries.length; i++) {
        const e = catEntries[i];
        e.cGroup.position.set(e.cat.root.position.x, 0.008, e.cat.root.position.z);
        e.cGroup.rotation.y = (e.cat.state && typeof e.cat.state.facingYaw === 'number')
          ? e.cat.state.facingYaw : e.cat.root.rotation.y;
      }
    }

    return {
      group: group,
      setVisible: function (v) { group.visible = !!v; if (v) sync(); },
      sync: sync
    };
  }


  // v9.8.5 泥鳅式切向平滑滑移：遇到圆形椅子/矩形家具边缘或迎面队友猫时，沿圆弧切线顺滑绕过不死卡
  function computeSmoothSlideStep(cat, desiredDx, desiredDz, maxStep, staticObstacles, allCats, goalX, goalZ) {
    const dist = Math.hypot(desiredDx, desiredDz);
    if (dist < 1e-6 || maxStep <= 0) return { dx: 0, dz: 0, slided: false };
    let ux = desiredDx / dist;
    let uz = desiredDz / dist;
    const step = Math.min(dist, maxStep);
    let slided = false;

    const baseCap = getCatCapsule(cat);
    const ox = cat.root.position.x;
    const oz = cat.root.position.z;
    const obsList = staticObstacles || [];

    // 1) 静态家具（特别是圆形椅子）切向滑移投影
    const probeX = ox + ux * (step + 0.08 * baseCap.sr);
    const probeZ = oz + uz * (step + 0.08 * baseCap.sr);
    const probeCap = {
      ax: baseCap.ax + (probeX - ox), az: baseCap.az + (probeZ - oz),
      bx: baseCap.bx + (probeX - ox), bz: baseCap.bz + (probeZ - oz),
      cx: baseCap.cx + (probeX - ox), cz: baseCap.cz + (probeZ - oz),
      r: baseCap.r, sr: baseCap.sr
    };
    for (let k = 0; k < obsList.length; k++) {
      const o = obsList[k];
      const push = computeCapsuleObstaclePush(probeCap, o);
      if (!push) continue;
      const plen = Math.hypot(push.x, push.z);
      if (plen < 1e-6) continue;
      const nx = push.x / plen, nz = push.z / plen;
      const vn = ux * nx + uz * nz;
      if (vn < 0) {
        // 剥离法向分量，保留切向分量
        let sx = ux - vn * nx;
        let sz = uz - vn * nz;
        const slen = Math.hypot(sx, sz);
        if (slen < 0.28) {
          // v10.7.0: 切向滑移方向滞回锁（700ms 内保持同一绕行侧，消除迎障左右交替甩头抽搐）
          const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          const tx1 = -nz, tz1 = nx;
          let side;
          if (cat && cat._slideSide && cat._slideSideUntil && nowMs < cat._slideSideUntil) {
            side = cat._slideSide;
          } else {
            const ocx = (typeof o.x === 'number') ? o.x : ((o.minX + o.maxX) * 0.5);
            const ocz = (typeof o.z === 'number') ? o.z : ((o.minZ + o.maxZ) * 0.5);
            const gx = (typeof goalX === 'number') ? (goalX - ocx) : ux;
            const gz = (typeof goalZ === 'number') ? (goalZ - ocz) : uz;
            side = (gx * tx1 + gz * tz1) >= 0 ? 1 : -1;
            if (cat) {
              cat._slideSide = side;
              cat._slideSideUntil = nowMs + 700;
            }
          }
          sx = tx1 * side;
          sz = tz1 * side;
        } else {
          sx /= slen;
          sz /= slen;
        }
        // 顺着圆弧切线滑移，附带极微小外推防贴死
        ux = sx * 0.96 + nx * 0.08;
        uz = sz * 0.96 + nz * 0.08;
        const ulen = Math.hypot(ux, uz) || 1;
        ux /= ulen; uz /= ulen;
        slided = true;
      }
    }

    // 2) 猫-猫“泥鳅式”迎面/侧擦顺滑错身
    const catsArr = allCats || [];
    for (let i = 0; i < catsArr.length; i++) {
      const other = catsArr[i];
      if (!other || other === cat || !other.root) continue;
      const oCap = getCatCapsule(other);
      const dx = other.root.position.x - ox;
      const dz = other.root.position.z - oz;
      const d = Math.hypot(dx, dz);
      const avoidD = (baseCap.r + oCap.r) * 1.45 + 0.14 * baseCap.sr;
      if (d > 1e-4 && d < avoidD) {
        const toX = dx / d, toZ = dz / d;
        const ahead = ux * toX + uz * toZ;
        if (ahead > 0.12) {
          // 统一右手侧滑错身，两猫迎面相遇各向自己右侧滑过，绝不互卡
          const nx = -toX, nz = -toZ;
          const tx = -nz, tz = nx;
          const w = Math.min(0.85, (avoidD - d) / avoidD * 1.35);
          ux = ux * (1 - w * 0.55) + tx * w * 0.95 + nx * w * 0.18;
          uz = uz * (1 - w * 0.55) + tz * w * 0.95 + nz * w * 0.18;
          const ulen = Math.hypot(ux, uz) || 1;
          ux /= ulen; uz /= ulen;
          slided = true;
        }
      }
    }

    return { dx: ux * step, dz: uz * step, slided };
  }

  return {
    getCatCapsule: getCatCapsule,
    computeSmoothSlideStep: computeSmoothSlideStep,
    closestPointsSegSeg: closestPointsSegSeg,
    computeCapsuleObstaclePush: computeCapsuleObstaclePush,
    resolveAllCollisions: resolveAllCollisions,
    isSpotFree: isSpotFree,
    findFreePropPosition: findFreePropPosition,
    findFreeTargetPosition: findFreeTargetPosition,
    computeSteeringDirection: computeSteeringDirection,
    createDebugVisuals: createDebugVisuals
  };
})();
