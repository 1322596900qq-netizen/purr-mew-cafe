/**
 * v11.4 猫猫玩具球（大皮球）
 * - 每个房间固定生成一只大皮球：可以滚动、会撞墙撞家具、松手会掉到地面/家具顶面
 * - 玩家：长按球把它拿起来，拖动到目标位置松手丢下（带甩出速度），期间相机锁定
 * - 猫猫：自己会去追滚动的球，靠近后一爪拍飞再追；麻薯最来劲，七七次之，奶油 coco 偶尔
 * - 与主流程的耦合只有 4 个钩子：supportAt / isBlocked / isCatBusy / setControlsEnabled
 */
window.ToyBallSystem = (function () {
  'use strict';

  let scene = null, camera = null, renderer = null, hpa = null, hooks = {};
  let ball = null;
  let ringMesh = null;
  let progressMesh = null;
  let roomId = null;
  let raycaster = null;
  let pointerVec = null;

  const HOLD_DELAY_MS = 240;      // 长按多久算拿起
  const HOVER = 0.45;             // 拿起时离支撑面的高度
  const GRAVITY = 24;

  // 对球的兴趣概率（每 0.6s 思考一次）：麻薯最爱玩，七七和奶油偶尔玩两下，coco 不玩
  // 对球的兴趣概率（每 0.6s 思考一次）：对外分支只有 cat01 一只占位猫
  const INTEREST = { cat01: 0.6, mashu: 0.95 };
  // 一轮最多玩几下，玩够就长时间不理会；麻薯不限次数（不在表里）
  const PLAY_LIMITS = {};

  const catStates = new Map();
  const busyCats = new Set();

  let held = { active: false, timer: 0, pointerId: null, lastPt: null, lastT: 0, vx: 0, vz: 0, downX: 0, downY: 0, downAt: 0, grabbing: false };

  // ---------------------------------------------------------------- 球体

  function makeBallTexture() {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 128;
    const ctx = cv.getContext('2d');
    const cols = ['#ff7a59', '#ffd166', '#7bd4b0', '#8ec5ff', '#ff9fc4', '#fff3d6'];
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.fillRect(Math.floor(i * 256 / 12), 0, Math.ceil(256 / 12) + 1, 128);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(64, 34, 22, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function ballRadius() {
    const r = (hooks.getRoom && hooks.getRoom()) || null;
    const cs = (r && r.catScale && r.catScale[0]) ? r.catScale[0] : 2.0;
    return Math.max(0.3, Math.min(0.85, cs * 0.2));
  }

  let supportCache = { x: 1e9, z: 1e9, y: 0 };

  function supportY(x, z) {
    if (Math.abs(x - supportCache.x) < 0.25 && Math.abs(z - supportCache.z) < 0.25) return supportCache.y;
    const y = hooks.supportAt ? hooks.supportAt(x, z)
      : ((hpa && hpa.sampleHeight) ? hpa.sampleHeight(x, z) : 0);
    supportCache = { x: x, z: z, y: y };
    return y;
  }

  function findSpawn(radius) {
    const r = (hooks.getRoom && hooks.getRoom()) || null;
    const b = (r && r.bounds) || { minX: -4, maxX: 4, minZ: -4, maxZ: 4 };
    const cands = [];
    cands.push({ x: (b.minX + b.maxX) * 0.5, z: (b.minZ + b.maxZ) * 0.5 });
    if (r && r.spawns) r.spawns.forEach((s) => cands.push({ x: s.x, z: s.z }));
    const cats = (hooks.getCats && hooks.getCats()) || [];
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      let free = true;
      for (let j = 0; j < cats.length; j++) {
        const cp = cats[j].root.position;
        if (Math.hypot(cp.x - c.x, cp.z - c.z) < radius * 4) { free = false; break; }
      }
      const p = (hpa && hpa.findNearestWalkable) ? hpa.findNearestWalkable(c.x, c.z, free ? 10 : 16) : null;
      if (p) { return { x: p.x, z: p.z }; }
    }
    return { x: (b.minX + b.maxX) * 0.5, z: (b.minZ + b.maxZ) * 0.5 };
  }

  function buildBall(radius, at) {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 30, 22),
      new THREE.MeshStandardMaterial({ map: makeBallTexture(), roughness: 0.42, metalness: 0.04 })
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'toy_ball';
    group.add(mesh);
    const y = supportY(at.x, at.z) + radius;
    group.position.set(at.x, y, at.z);
    scene.add(group);

    // 常态提示环：未交互时灰色，拖拽/滚动时变蓝，让玩家知道这是可交互组件
    ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(radius * 1.18, radius * 1.62, 40),
      new THREE.MeshBasicMaterial({ color: 0x9aa0a6, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthTest: false })
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.visible = true;
    ringMesh.renderOrder = 999;
    scene.add(ringMesh);

    // 长按进度圈：按住时蓝色弧线逐渐闭合，闭合成蓝色圆环表示可以拖了
    progressMesh = new THREE.Mesh(
      new THREE.RingGeometry(radius * 1.32, radius * 1.76, 48, 1, -Math.PI / 2, 0.001),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthTest: false })
    );
    progressMesh.rotation.x = -Math.PI / 2;
    progressMesh.visible = false;
    progressMesh.renderOrder = 1000;
    scene.add(progressMesh);
    ball = {
      group, mesh, r: radius,
      vel: new THREE.Vector3(),
      lastBlow: 0,
      lastMoveAt: 0
    };
  }

  function disposeBall() {
    if (ringMesh) {
      scene.remove(ringMesh);
      ringMesh.geometry.dispose();
      ringMesh.material.dispose();
      ringMesh = null;
    }
    if (progressMesh) {
      scene.remove(progressMesh);
      progressMesh.geometry.dispose();
      progressMesh.material.dispose();
      progressMesh = null;
    }
    if (!ball) return;
    scene.remove(ball.group);
    ball.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
    ball = null;
  }

  // ---------------------------------------------------------------- 物理

  function collideList(obsList, pos, rad, bottom) {
    if (!obsList || !obsList.length) return;
    for (let i = 0; i < obsList.length; i++) {
      const o = obsList[i];
      if (!o) continue;
      const blockTop = Math.max(
        (typeof o.maxY === 'number') ? o.maxY : 0,
        (typeof o.topY === 'number') ? o.topY : 0
      );
      if (blockTop > 0 && blockTop < 0.08) continue; // 忽略薄地毯/猫抓板
      if (blockTop > 0 && bottom > blockTop + 0.06) continue;
      if (o.type === 'circle') {
        const dx = pos.x - o.x, dz = pos.z - o.z;
        const d = Math.hypot(dx, dz);
        const need = (o.r || 0.4) + rad;
        if (d < need) {
          const nx = d > 0.0001 ? dx / d : 1;
          const nz = d > 0.0001 ? dz / d : 0;
          pos.x = o.x + nx * need;
          pos.z = o.z + nz * need;
          const vd = ball.vel.x * nx + ball.vel.z * nz;
          if (vd < 0) {
            ball.vel.x -= 1.45 * vd * nx;
            ball.vel.z -= 1.45 * vd * nz;
          }
        }
      } else if (typeof o.minX === 'number') {
        const cx = Math.max(o.minX, Math.min(pos.x, o.maxX));
        const cz = Math.max(o.minZ, Math.min(pos.z, o.maxZ));
        const dx = pos.x - cx, dz = pos.z - cz;
        const d = Math.hypot(dx, dz);
        if (d < rad) {
          if (d > 0.0001) {
            const nx = dx / d, nz = dz / d;
            pos.x = cx + nx * rad;
            pos.z = cz + nz * rad;
            const vd = ball.vel.x * nx + ball.vel.z * nz;
            if (vd < 0) { ball.vel.x -= 1.45 * vd * nx; ball.vel.z -= 1.45 * vd * nz; }
          } else {
            // 圆心正好在盒子里：沿最近的一条边推出去
            const dl = pos.x - o.minX, dr = o.maxX - pos.x, dn = pos.z - o.minZ, df = o.maxZ - pos.z;
            const m = Math.min(dl, dr, dn, df);
            if (m === dl) { pos.x = o.minX - rad; ball.vel.x = -Math.abs(ball.vel.x) * 0.55; }
            else if (m === dr) { pos.x = o.maxX + rad; ball.vel.x = Math.abs(ball.vel.x) * 0.55; }
            else if (m === dn) { pos.z = o.minZ - rad; ball.vel.z = -Math.abs(ball.vel.z) * 0.55; }
            else { pos.z = o.maxZ + rad; ball.vel.z = Math.abs(ball.vel.z) * 0.55; }
          }
        }
      }
    }
  }

  function collideObstacles(checkWalkable) {
    const r = hooks.getRoom && hooks.getRoom();
    const pos = ball.group.position;
    const rad = ball.r + 0.03;
    const bottom = pos.y - ball.r;
    const decorObs = (hooks.getDecorObstacles && hooks.getDecorObstacles()) || null;
    for (let pass = 0; pass < 2; pass++) {
      if (r && r.obstacles) collideList(r.obstacles, pos, rad, bottom);
      if (decorObs && decorObs.length) collideList(decorObs, pos, rad, bottom);
    }
    // 防滚进床底或不可达区域（确保猫猫永远追得到！）
    if (checkWalkable && hpa && hpa.isWalkable && hpa.findNearestWalkable) {
      const floorY = supportY(pos.x, pos.z);
      if (bottom <= floorY + 0.16 && !hpa.isWalkable(pos.x, pos.z)) {
        const ok = hpa.findNearestWalkable(pos.x, pos.z, 6);
        if (ok) {
          const dx = ok.x - pos.x, dz = ok.z - pos.z;
          const len = Math.hypot(dx, dz);
          pos.x = ok.x;
          pos.z = ok.z;
          if (len > 0.001) {
            const nx = dx / len, nz = dz / len;
            const vd = ball.vel.x * nx + ball.vel.z * nz;
            if (vd < 0) {
              ball.vel.x -= 1.55 * vd * nx;
              ball.vel.z -= 1.55 * vd * nz;
            }
          }
        }
      }
    }
    const bd = r && r.bounds;
    if (bd) {
      const pad = ball.r + 0.14;
      if (pos.x < bd.minX + pad) { pos.x = bd.minX + pad; ball.vel.x = Math.abs(ball.vel.x) * 0.45; }
      if (pos.x > bd.maxX - pad) { pos.x = bd.maxX - pad; ball.vel.x = -Math.abs(ball.vel.x) * 0.45; }
      if (pos.z < bd.minZ + pad) { pos.z = bd.minZ + pad; ball.vel.z = Math.abs(ball.vel.z) * 0.45; }
      if (pos.z > bd.maxZ - pad) { pos.z = bd.maxZ - pad; ball.vel.z = -Math.abs(ball.vel.z) * 0.45; }
    }
  }

  const _rollAxis = new THREE.Vector3();
  const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _dragTarget = new THREE.Vector3();
  let simClockMs = 0;
  let lastArcBucket = -1;

  function integrate(dt) {
    const b = ball;
    const pos = b.group.position;
    const hSp = Math.hypot(b.vel.x, b.vel.z);
    const subSteps = Math.max(1, Math.min(6, Math.ceil((hSp * dt) / Math.max(0.08, b.r * 0.42))));
    const sdt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      b.vel.y -= GRAVITY * sdt;
      if (b.vel.y < -16) b.vel.y = -16;
      pos.x += b.vel.x * sdt;
      pos.z += b.vel.z * sdt;
      pos.y += b.vel.y * sdt;

      // 高度上限：永远不超过所在台面之上 2 米
      const groundTop = supportY(pos.x, pos.z) + b.r;
      const maxY = groundTop + 2.0;
      if (pos.y > maxY) { pos.y = maxY; if (b.vel.y > 0) b.vel.y = 0; }

      collideObstacles(true);

      // 支撑面（地面 / 家具顶面 / 阁楼二层）
      const surf = supportY(pos.x, pos.z) + b.r;
      if (pos.y <= surf) {
        pos.y = surf;
        if (b.vel.y < 0) b.vel.y = (Math.abs(b.vel.y) > 3.0) ? -b.vel.y * 0.22 : 0;
        const damp = Math.exp(-2.8 * sdt);
        b.vel.x *= damp;
        b.vel.z *= damp;
        if (Math.hypot(b.vel.x, b.vel.z) < 0.28 && Math.abs(b.vel.y) < 0.4) {
          b.vel.x = 0; b.vel.z = 0; b.vel.y = 0;
        }
      } else {
        const damp = Math.exp(-0.5 * sdt);
        b.vel.x *= damp;
        b.vel.z *= damp;
      }
    }

    // 滚动（复用 _rollAxis 零 GC）
    const sp = Math.hypot(b.vel.x, b.vel.z);
    if (sp > 0.015) {
      _rollAxis.set(b.vel.z, 0, -b.vel.x).normalize();
      b.mesh.rotateOnWorldAxis(_rollAxis, (sp * dt) / b.r);
    }
  }

  function giveImpulse(vx, vy, vz) {
    if (!ball) return;
    ball.vel.x += vx;
    ball.vel.z += vz;
    const sp = Math.hypot(ball.vel.x, ball.vel.z);
    const MAXV = 6.0;
    if (sp > MAXV) {
      const k = MAXV / sp;
      ball.vel.x *= k;
      ball.vel.z *= k;
    }
    ball.vel.y = Math.max(ball.vel.y, Math.min(vy || 0, 4.2));
    ball.lastMoveAt = simClockMs;
  }

  // ---------------------------------------------------------------- 玩家拿起 / 丢下

  function ndcFromEvent(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerVec.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerVec.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    return pointerVec;
  }

  function onPointerDown(e) {
    if (!ball || !renderer) return;
    if (e.target !== renderer.domElement) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (hooks.isBlocked && hooks.isBlocked()) return;

    raycaster.setFromCamera(ndcFromEvent(e), camera);
    const hits = raycaster.intersectObject(ball.mesh, false);
    if (!hits.length) return;

    e.stopPropagation();
    e.preventDefault();
    held.downX = e.clientX;
    held.downY = e.clientY;
    held.downAt = performance.now();
    held.pointerId = e.pointerId;
    held.lastPt = hits[0].point.clone();
    held.lastT = performance.now();
    held.vx = 0;
    held.vz = 0;
    held.grabbing = true;
    clearTimeout(held.timer);
    held.timer = setTimeout(function () {
      if (!held.grabbing) return;
      held.active = true;
      ball.vel.set(0, 0, 0);
      if (hooks.setControlsEnabled) hooks.setControlsEnabled(false);
      if (hooks.setStatus) hooks.setStatus('🏐 抓起大皮球啦～拖到想放的位置松手丢下去');
    }, HOLD_DELAY_MS);
  }

  function onPointerMove(e) {
    if (!held.grabbing) return;
    if (held.pointerId !== null && e.pointerId !== undefined && e.pointerId !== held.pointerId) return;
    if (!held.active) {
      // 还没到长按时间就移动了：当成普通视角拖动
      if (Math.hypot(e.clientX - held.downX, e.clientY - held.downY) > 10) {
        held.grabbing = false;
        clearTimeout(held.timer);
      }
      return;
    }
    e.stopPropagation();
    const p = ndcFromEvent(e);
    raycaster.setFromCamera(p, camera);
    // 用一条竖直平面 / 地面平面估算落点（复用 _dragPlane / _dragTarget）
    const planeY = supportY(ball.group.position.x, ball.group.position.z);
    _dragPlane.constant = -planeY;
    const target = _dragTarget;
    if (!raycaster.ray.intersectPlane(_dragPlane, target)) return;
    const r = hooks.getRoom && hooks.getRoom();
    if (r && r.bounds) {
      target.x = Math.max(r.bounds.minX + ball.r, Math.min(target.x, r.bounds.maxX - ball.r));
      target.z = Math.max(r.bounds.minZ + ball.r, Math.min(target.z, r.bounds.maxZ - ball.r));
    }
    const now = performance.now();
    const dtm = Math.max(0.016, (now - held.lastT) / 1000);
    held.vx = (target.x - ball.group.position.x) / dtm;
    held.vz = (target.z - ball.group.position.z) / dtm;
    held.lastT = now;
    ball.group.position.x += (target.x - ball.group.position.x) * 0.45;
    ball.group.position.z += (target.z - ball.group.position.z) * 0.45;
    ball.group.position.y = supportY(ball.group.position.x, ball.group.position.z) + ball.r + HOVER;
  }

  function onPointerUp(e) {
    if (!held.grabbing) return;
    clearTimeout(held.timer);
    if (held.active) {
      e.stopPropagation();
      const vx = Math.max(-5.5, Math.min(5.5, held.vx * 0.42));
      const vz = Math.max(-5.5, Math.min(5.5, held.vz * 0.42));
      ball.vel.set(vx, 0.9, vz);
      ball.lastBlow = simClockMs;
      ball.lastMoveAt = simClockMs;
      ball.playerTossedAt = simClockMs;
      if (hooks.setControlsEnabled) hooks.setControlsEnabled(true);
      if (hooks.setStatus) hooks.setStatus('🏐 把大皮球丢出去啦～看看哪只猫会冲上去');
      if (window.CatAudio && window.CatAudio.setMuted) { /* 保持菜单静音状态 */ }
      triggerNearbyFreeCats(true);
    }
    held.grabbing = false;
    held.active = false;
    held.pointerId = null;
  }

  // ---------------------------------------------------------------- 猫猫追球

  function catKeyOf(c) {
    return (c && (c.key || (c.state && c.state.catKey))) || '';
  }

  function interestOf(c) {
    const k = catKeyOf(c);
    return (typeof INTEREST[k] === 'number') ? INTEREST[k] : 0;
  }

  const PLAY_COST_PER_HIT = 6;

  function canCatPlayBall(c) {
    if (!c || !c.root) return false;
    if (catKeyOf(c) === 'coco') return false;
    if (hooks.isCatBusy && hooks.isCatBusy(c)) return false;
    if (hooks.isCatFree && !hooks.isCatFree(c)) return false;
    const playVal = c.state && typeof c.state.play === 'number' ? c.state.play : 40;
    return playVal >= PLAY_COST_PER_HIT;
  }

  function steerCat(c, tx, tz, speed, dt) {
    const pos = c.root.position;
    const dx = tx - pos.x, dz = tz - pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.001) return d;
    const step = Math.min(speed * dt, d);
    const base = Math.atan2(dx, dz);
    const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 1.9, -1.9];
    for (let i = 0; i < offsets.length; i++) {
      const a = base + offsets[i];
      const curYaw = (c.state && typeof c.state.facingYaw === 'number') ? c.state.facingYaw : c.root.rotation.y;
      let diff = ((a - curYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      const maxYaw = 8.2 * dt;
      const newYaw = Math.abs(diff) <= maxYaw ? a : (curYaw + Math.sign(diff) * maxYaw);
      let rem = Math.abs(((a - newYaw + Math.PI) % (Math.PI * 2)) - Math.PI);
      if (rem > Math.PI) rem = Math.PI * 2 - rem;
      const align = rem > 0.78 ? 0 : Math.cos(rem);
      const nx = pos.x + Math.sin(newYaw) * step * align;
      const nz = pos.z + Math.cos(newYaw) * step * align;
      if (align > 0.01 && hpa && hpa.isWalkable && !hpa.isWalkable(nx, nz)) continue;
      pos.x = nx;
      pos.z = nz;
      pos.y = supportY(nx, nz) + 0.008;
      c.root.rotation.y = newYaw;
      if (c.state) c.state.facingYaw = newYaw;
      return d;
    }
    return d;
  }

  function startChase(c, st, hitsCount) {
    if (!canCatPlayBall(c)) return false;
    st.mode = 'chase';
    st.timer = 9.0;
    st.fail = 0;
    st.stallTimer = 0;
    st.pauseHitTimer = 0;
    if (typeof hitsCount === 'number' && hitsCount > 0) {
      st.hitsLeft = hitsCount;
    } else if (!st.hitsLeft || st.hitsLeft <= 0) {
      st.hitsLeft = 5 + (Math.random() < 0.5 ? 1 : 0); // 连续玩 5~6 下
    }
    st.lastX = c.root.position.x;
    st.lastZ = c.root.position.z;
    busyCats.add(c);
    if (window.__BALL_BUSY_CATS) window.__BALL_BUSY_CATS.add(c);
    if (hooks.clearCatTask) hooks.clearCatTask(c);
    if (!c.state || c.state.mode !== 'walk') c.setMode('walk');
    if (hooks.showBubble) hooks.showBubble(c, 'curious', 1.8);
    return true;
  }

  function triggerNearbyFreeCats(fromToss) {
    if (!ball) return false;
    const cats = (hooks.getCats && hooks.getCats()) || [];
    const bp = ball.group.position;
    let bestCat = null, bestDist = fromToss ? 5.2 : 3.6;
    for (let i = 0; i < cats.length; i++) {
      const c = cats[i];
      if (!canCatPlayBall(c)) continue;
      let st = catStates.get(c);
      if (st && st.mode !== 'rest') continue;
      const d = Math.hypot(bp.x - c.root.position.x, bp.z - c.root.position.z);
      if (d < bestDist) {
        bestDist = d;
        bestCat = c;
      }
    }
    if (!bestCat) return false;
    let st = catStates.get(bestCat);
    if (!st) {
      st = { mode: 'rest', think: 0.4, cool: 0, timer: 0, plays: 0, hitsLeft: 0, pauseHitTimer: 0, stallTimer: 0, lastX: 0, lastZ: 0 };
      catStates.set(bestCat, st);
    }
    st.cool = 0;
    return startChase(bestCat, st, 5 + (Math.random() < 0.5 ? 1 : 0));
  }

  function endPlay(c, st, cool) {
    st.mode = 'rest';
    st.timer = 0;
    st.fail = 0;
    st.stallTimer = 0;
    st.hitsLeft = 0;
    st.pauseHitTimer = 0;
    st.cool = cool;
    busyCats.delete(c);
    if (window.__BALL_BUSY_CATS) window.__BALL_BUSY_CATS.delete(c);
    if (hooks.walkStop) hooks.walkStop(c);
    if (c && c.setMode && (!c.state || c.state.mode === 'walk')) c.setMode('idle');
  }

  function updateCats(dt) {
    if (!ball) return;
    const cats = (hooks.getCats && hooks.getCats()) || [];
    const bp = ball.group.position;
    const speed = Math.hypot(ball.vel.x, ball.vel.z);

    for (let i = 0; i < cats.length; i++) {
      const c = cats[i];
      if (!c || !c.root) continue;
      let st = catStates.get(c);
      if (!st) {
        st = { mode: 'rest', think: 0.4, cool: 0, timer: 0, plays: 0, hitsLeft: 0, pauseHitTimer: 0, stallTimer: 0, lastX: 0, lastZ: 0 };
        catStates.set(c, st);
      }
      if (st.cool > 0) st.cool = Math.max(0, st.cool - dt);

      // 连续拍球间隔小停顿（0.45~0.75s），紧接着继续追下一拍！
      if (st.mode === 'pause_hit') {
        if (held.active || (hooks.isCatBusy && hooks.isCatBusy(c))) { endPlay(c, st, 2); continue; }
        st.pauseHitTimer -= dt;
        if (st.pauseHitTimer <= 0) {
          const playVal = c.state && typeof c.state.play === 'number' ? c.state.play : 0;
          if (st.hitsLeft > 0 && playVal >= PLAY_COST_PER_HIT) {
            st.mode = 'chase';
            st.timer = 9.0;
            st.stallTimer = 0;
            st.lastX = c.root.position.x;
            st.lastZ = c.root.position.z;
            if (!c.state || c.state.mode !== 'walk') c.setMode('walk');
          } else {
            endPlay(c, st, 12 + Math.random() * 6);
          }
        }
        continue;
      }

      if (st.mode !== 'rest') {
        if (held.active) { endPlay(c, st, 2); continue; }
        const busy = hooks.isCatBusy && hooks.isCatBusy(c);
        if (busy) { endPlay(c, st, 3); continue; }
        st.timer -= dt;
        if (st.timer <= 0) { endPlay(c, st, 6); continue; }

        st.stallTimer = (st.stallTimer || 0) + dt;
        if (st.stallTimer >= 0.6) {
          const moved = Math.hypot(c.root.position.x - (st.lastX || 0), c.root.position.z - (st.lastZ || 0));
          if (moved >= 0.08) {
            st.stallTimer = 0;
            st.lastX = c.root.position.x;
            st.lastZ = c.root.position.z;
          } else if (st.stallTimer >= 2.2) {
            endPlay(c, st, 6);
            continue;
          }
        }

        const runSpeed = 0.98;
        const d = hooks.walkTo
          ? hooks.walkTo(c, bp.x, bp.z, runSpeed, dt)
          : steerCat(c, bp.x, bp.z, runSpeed, dt);
        const realDist = Math.hypot(bp.x - c.root.position.x, bp.z - c.root.position.z);
        const hitDist = ball.r * 2.2 + 0.38;
        if (d >= 999) {
          st.fail = (st.fail || 0) + 1;
          if (st.fail > 8) endPlay(c, st, 6);
          continue;
        }
        st.fail = 0;
        if (realDist < hitDist) {
          const dx = bp.x - c.root.position.x, dz = bp.z - c.root.position.z;
          const n = Math.hypot(dx, dz) || 1;
          // 适度随机偏角，让球在空地弹滚，方便猫猫连续追拍 5~6 下
          const jitter = (Math.random() - 0.5) * 0.7;
          const ca = Math.cos(jitter), sa = Math.sin(jitter);
          const bx = (dx / n) * ca - (dz / n) * sa;
          const bz = (dx / n) * sa + (dz / n) * ca;
          const power = (1.35 + Math.random() * 0.45) * (c.scaleRatio || 1);
          giveImpulse(bx * power, 0.85, bz * power);
          if (c.playMeow) c.playMeow();
          if (hooks.showBubble) hooks.showBubble(c, 'happy', 1.6);

          // 每次拍球消耗 6 点想玩，心情略升
          if (c.state) {
            c.state.play = Math.max(0, (c.state.play || 0) - PLAY_COST_PER_HIT);
            c.state.mood = Math.min(100, (c.state.mood || 60) + 3.5);
          }
          st.hitsLeft = Math.max(0, (st.hitsLeft || 1) - 1);
          const remPlay = c.state && typeof c.state.play === 'number' ? c.state.play : 0;
          if (st.hitsLeft > 0 && remPlay >= PLAY_COST_PER_HIT) {
            st.mode = 'pause_hit';
            st.pauseHitTimer = 0.45 + Math.random() * 0.35;
            if (hooks.walkStop) hooks.walkStop(c);
            if (c.setMode) c.setMode('idle');
          } else {
            endPlay(c, st, 12 + Math.random() * 6);
          }
          continue;
        }
        if (d < 0.22 && realDist >= hitDist + 0.15) {
          endPlay(c, st, 8);
          continue;
        }
        continue;
      }

      st.think -= dt;
      if (st.think > 0 || st.cool > 0) continue;
      st.think = 0.45;
      if (!canCatPlayBall(c)) continue;

      if (speed > 0.85) ball.lastMoveAt = simClockMs;
      const movedRecently = ball.lastMoveAt && (simClockMs - ball.lastMoveAt) < 3500;
      const tossedRecently = ball.playerTossedAt && (simClockMs - ball.playerTossedAt) < 5000;
      const d = Math.hypot(bp.x - c.root.position.x, bp.z - c.root.position.z);
      if (!movedRecently && hpa && hpa.isWalkable && !hpa.isWalkable(bp.x, bp.z)) {
        const nw = hpa.findNearestWalkable ? hpa.findNearestWalkable(bp.x, bp.z, 3) : null;
        if (!nw || Math.hypot(nw.x - bp.x, nw.z - bp.z) > ball.r * 2.2 + 0.45) continue;
      }
      // 玩家把球丢到游离猫面前（<3.8m）立刻触发连续玩 5~6 下！
      if ((tossedRecently && d < 4.4) || (movedRecently && d < 3.6)) {
        startChase(c, st, 5 + (Math.random() < 0.5 ? 1 : 0));
        continue;
      }
      const playVal = c.state && typeof c.state.play === 'number' ? c.state.play : 40;
      if (d < 2.8 && playVal >= 25 && Math.random() < 0.55) {
        startChase(c, st, 5 + (Math.random() < 0.5 ? 1 : 0));
      }
    }
  }

  // ---------------------------------------------------------------- 对外

  function setArc(t) {
    if (!progressMesh || !ball) return;
    const bucket = Math.round(t * 24);
    if (bucket === lastArcBucket) return;
    lastArcBucket = bucket;
    const r = ball.r;
    progressMesh.geometry.dispose();
    progressMesh.geometry = new THREE.RingGeometry(r * 1.32, r * 1.76, 36, 1, -Math.PI / 2, Math.max(0.001, Math.PI * 2 * (bucket / 24)));
  }

  function updateRing(dt, elapsed) {
    if (!ringMesh || !ball) return;
    const p = ball.group.position;
    const sy = supportY(p.x, p.z) + 0.02;
    ringMesh.position.set(p.x, sy, p.z);
    const speed = Math.hypot(ball.vel.x, ball.vel.z);
    const hot = held.active || held.grabbing || speed > 0.35 || busyCats.size > 0;
    ringMesh.material.color.setHex(hot ? 0x38bdf8 : 0xc3c8cf);
    ringMesh.material.opacity = held.active ? 0.95 : (hot ? 0.82 : 0.60 + 0.10 * Math.sin(elapsed * 2.0));
    ringMesh.visible = true;

    if (progressMesh) {
      const show = held.grabbing && !held.active;
      progressMesh.visible = show;
      if (show) {
        const t = Math.max(0, Math.min(1, (performance.now() - held.downAt) / HOLD_DELAY_MS));
        progressMesh.position.copy(ringMesh.position);
        setArc(t);
      } else {
        lastArcBucket = -1;
      }
    }
  }

  function update(dt, elapsed) {
    if (!ball || !scene) return;
    const safeDt = Math.min(dt || 0.016, 0.05);
    simClockMs += safeDt * 1000;
    if (!held.active) integrate(safeDt);
    updateRing(safeDt, elapsed || simClockMs / 1000);
    updateCats(safeDt);
  }

  function setRoom(room, sceneRef) {
    if (sceneRef) scene = sceneRef;
    if (!scene) return;
    const rid = room && room.id ? room.id : null;
    if (rid !== roomId || !ball) {
      disposeBall();
      roomId = rid;
      supportCache = { x: 1e9, z: 1e9, y: 0 };
      catStates.clear();
      busyCats.forEach((c) => { if (window.__BALL_BUSY_CATS) window.__BALL_BUSY_CATS.delete(c); });
      busyCats.clear();
      if (!room) return;
      const r = ballRadius();
      buildBall(r, findSpawn(r));
    }
  }

  function init(opts) {
    hooks = opts || {};
    scene = hooks.scene;
    camera = hooks.camera;
    renderer = hooks.renderer;
    hpa = hooks.hpa;
    raycaster = new THREE.Raycaster();
    pointerVec = new THREE.Vector2();
    if (!window.__BALL_BUSY_CATS) window.__BALL_BUSY_CATS = new Set();
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerUp, true);
  }

  function resetState() {
    clearTimeout(held.timer);
    if (held.active && hooks.setControlsEnabled) hooks.setControlsEnabled(true);
    held.active = false;
    held.grabbing = false;
    held.pointerId = null;
    catStates.forEach((st, c) => {
      st.mode = 'rest';
      st.timer = 0;
      st.fail = 0;
      st.stallTimer = 0;
      st.cool = 1.0;
      if (hooks.walkStop) hooks.walkStop(c);
    });
    busyCats.forEach((c) => { if (window.__BALL_BUSY_CATS) window.__BALL_BUSY_CATS.delete(c); });
    busyCats.clear();
  }

  function releaseCat(c, cool) {
    const st = catStates.get(c);
    if (st && st.mode !== 'rest') {
      endPlay(c, st, cool || 4);
    } else {
      busyCats.delete(c);
      if (window.__BALL_BUSY_CATS) window.__BALL_BUSY_CATS.delete(c);
      if (hooks.walkStop) hooks.walkStop(c);
    }
  }

  function startPlaySession(c, hits) {
    if (!ball || !canCatPlayBall(c)) return false;
    let st = catStates.get(c);
    if (!st) {
      st = { mode: 'rest', think: 0.4, cool: 0, timer: 0, plays: 0, hitsLeft: 0, pauseHitTimer: 0, stallTimer: 0, lastX: 0, lastZ: 0 };
      catStates.set(c, st);
    }
    st.cool = 0;
    return startChase(c, st, hits || (5 + (Math.random() < 0.5 ? 1 : 0)));
  }

  return {
    init, setRoom, update, resetState, releaseCat, startPlaySession,
    getBall: function () { return ball; },
    giveImpulse: giveImpulse
  };
})();
