/**
 * ============================================================================
 *  猫猫换装扩展包 · 第三弹 (cat_outfits_pack3.js)
 * ============================================================================
 *  通过 window.CatOutfits.registerOutfit() 增量注册 8 套新衣服（全套共 26 套）：
 *  1. santa           🎅 圣诞老人套装（红丝绒白毛边大衣 + 金扣黑腰带 + 圣诞帽 + 圣诞尾铃）
 *  2. mushroom        🍄 软萌蘑菇精（超大栗棕香菇伞盖 + 奶白褶皱菌褶 + 胖嘟嘟奶油蘑菇连体衣）
 *  3. thai_royal      👑 泰式金装公主（泰式尖顶金花丝皇冠 + 串珠金项圈 + 金织锦斜肩披帛与宝石腰裙）
 *  4. purple_witch    🔮 紫星小女巫（深紫银星尖顶巫师帽 + 银星紫丝绒斗篷）
 *  5. pumpkin_witch   🎃 万圣南瓜巫师（金扣橙带黑巫师帽 + 蝙蝠领 + 胸前立体笑脸南瓜与橙斗篷）
 *  6. star_moon_witch 🌙 星月飞天巫师（弯尖南瓜扣魔法帽 + 橙边星月斗篷 + 摇晃小南瓜糖果桶）
 *  7. vampire         🦇 德古拉吸血鬼（高耸红里黑面蝙蝠立领 + 黑红双面丝缎斗篷 + 红领结）
 *  8. maid            🎀 黑白蕾丝女仆装（双黑结白蕾丝发箍 + 蕾丝领黑领结 + 白围裙与白边黑百褶裙）
 */
(function () {
  'use strict';

  const CO = window.CatOutfits;
  if (!CO || !CO.registerOutfit || !CO.helpers) {
    console.warn('[CatOutfitsPack3] window.CatOutfits not ready');
    return;
  }

  const buildSkinnedShell = CO.helpers.buildSkinnedShell;
  const getFabricBumpTexture = CO.helpers.getFabricBumpTexture;
  const addChristmasTailBell = CO.helpers.addChristmasTailBell;

  const _texCache = {};
  function cachedTex(key, drawFn, size) {
    if (_texCache[key]) return _texCache[key];
    const S = size || 512;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const ctx = c.getContext('2d');
    drawFn(ctx, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    _texCache[key] = tex;
    return tex;
  }

  function torsoMask(opts) {
    opts = opts || {};
    const zMin = opts.zMin != null ? opts.zMin : -0.14;
    const zMax = opts.zMax != null ? opts.zMax : 0.39;
    const yMin = opts.yMin != null ? opts.yMin : 0.14;
    const frontSleeves = !!opts.frontSleeves;
    const backShorts = !!opts.backShorts;
    return function (v, x, y, z, nx, ny, nz, db, isFace) {
      if (isFace) return false;
      if (db === 4 || db === 5 || db === 6 || db >= 19) return false;
      if (db === 8 || db === 9 || db === 11 || db === 12) return false;
      if (db === 14 || db === 15 || db === 17 || db === 18) return false;
      if (db === 7 || db === 10) {
        if (!frontSleeves) return false;
        return y > (opts.sleeveMinY != null ? opts.sleeveMinY : 0.145);
      }
      if (db === 13 || db === 16) {
        if (!backShorts) return false;
        return y > (opts.shortsMinY != null ? opts.shortsMinY : 0.135);
      }
      if (z < zMin || z > zMax) return false;
      if (y < yMin) return false;
      return true;
    };
  }

  function buildDrapeMesh(cfg) {
    const segU = cfg.segU || 48;
    const segV = cfg.segV || 14;
    const positions = [], uvs = [], indices = [];
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const rx = cfg.rxTop + (cfg.rxBot - cfg.rxTop) * Math.pow(v, 0.85);
      const rzFront = cfg.rzFrontTop + (cfg.rzFrontBot - cfg.rzFrontTop) * Math.pow(v, 0.85);
      const rzBack = cfg.rzBackTop + (cfg.rzBackBot - cfg.rzBackTop) * Math.pow(v, 0.85);
      const yBase = cfg.yTop - cfg.dropY * Math.pow(v, cfg.dropPow || 1.05);
      const pleatAmp = (cfg.pleatAmp || 0) * Math.pow(v, 0.8);
      const pleatFreq = cfg.pleatFreq || 16;

      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        let ang;
        if (cfg.frontOpen) {
          const gap = cfg.frontGapRad != null ? cfg.frontGapRad : 0.42;
          ang = gap + u * (Math.PI * 2 - gap * 2);
        } else {
          ang = u * Math.PI * 2;
        }
        const sa = Math.sin(ang);
        const ca = Math.cos(ang);
        const wave = pleatAmp > 0 ? Math.sin(u * Math.PI * 2 * pleatFreq) * pleatAmp : 0;
        const rz = ca >= 0 ? rzFront : rzBack;
        const x = sa * (rx + wave);
        const z = ca * (rz + wave * 0.75);
        const frontLift = ca > 0 ? (cfg.frontLift || 0) * Math.pow(ca, 1.4) * v : 0;
        const y = yBase + frontLift + (pleatAmp > 0 ? Math.cos(u * Math.PI * 2 * pleatFreq) * pleatAmp * 0.25 : 0);

        positions.push(x, y, z);
        uvs.push(u, 1 - v);
      }
    }
    const stride = segU + 1;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function buildRuffleRing(radiusX, radiusZ, width, waveAmp, waveFreq, segs, mat) {
    const pos = [], uvs = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const wv = Math.sin(a * waveFreq) * waveAmp;
      pos.push(sa * radiusX, 0, ca * radiusZ);
      uvs.push(u, 0);
      pos.push(sa * (radiusX + width + wv * 0.35), -width * 0.32 + wv, ca * (radiusZ + width + wv * 0.35));
      uvs.push(u, 1);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  }

  function drawStar2D(ctx, cx, cy, outerR, innerR, pts) {
    pts = pts || 5;
    ctx.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const a = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
      const r = (i % 2 === 0) ? outerR : innerR;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }

  function makeSolidBow(mat, scale) {
    const sc = scale || 1.0;
    const g = new THREE.Group();
    [-1, 1].forEach(function (s) {
      const loop = new THREE.Mesh(new THREE.SphereGeometry(0.022 * sc, 14, 10), mat);
      loop.scale.set(1.38, 0.78, 0.42);
      loop.position.set(s * 0.026 * sc, 0.002 * sc, 0.003 * sc);
      loop.rotation.z = -s * 0.16;
      g.add(loop);

      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.014 * sc, 0.044 * sc, 0.0035 * sc), mat);
      tail.position.set(s * 0.019 * sc, -0.022 * sc, 0.001 * sc);
      tail.rotation.z = s * 0.36;
      g.add(tail);
    });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.011 * sc, 10, 10), mat);
    knot.scale.set(1.1, 0.9, 0.8);
    knot.position.set(0, 0.002 * sc, 0.008 * sc);
    g.add(knot);
    return g;
  }

  // =========================================================================
  // 1. 🎅 圣诞老人套装 (santa) + 圣诞屁股尾铃
  // =========================================================================
  CO.registerOutfit(
    { id: 'santa', name: '圣诞老人套装', icon: '🎅', desc: '红丝绒白毛边大衣 + 金扣黑腰带 + 圣诞帽 + 尾铃' },
    function buildSantaOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const santaTex = cachedTex('santa_coat_tex', function (ctx, W, H) {
        // 深红丝绒大衣底
        ctx.fillStyle = '#8b0c14';
        ctx.fillRect(0, 0, W, H);
        // 胸前竖向蓬松白毛门襟（u 在 0.45~0.55 为前胸中线）
        ctx.fillStyle = '#faf8f4';
        ctx.fillRect(W * 0.455, 0, W * 0.090, H);
        // 黑色皮革腰带（v 约 0.56~0.68）
        ctx.fillStyle = '#141418';
        ctx.fillRect(0, H * 0.56, W, H * 0.11);
        // 腰带正中金色方形大带扣
        ctx.fillStyle = '#f5c63c';
        ctx.fillRect(W * 0.445, H * 0.545, W * 0.110, H * 0.140);
        ctx.fillStyle = '#141418';
        ctx.fillRect(W * 0.466, H * 0.568, W * 0.068, H * 0.094);
        // 底部一圈宽雪白绒毛衣摆
        ctx.fillStyle = '#faf8f4';
        ctx.fillRect(0, H * 0.84, W, H * 0.16);
      });

      const velvetRedMat = new THREE.MeshStandardMaterial({
        color: 0x8b0c14, roughness: 0.78, metalness: 0.04,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0028, side: THREE.DoubleSide
      });
      const furWhiteMat = new THREE.MeshStandardMaterial({
        color: 0xfaf8f5, roughness: 0.96, metalness: 0.0,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0042
      });
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xf4c438, roughness: 0.22, metalness: 0.88
      });
      const beltBlackMat = new THREE.MeshStandardMaterial({
        color: 0x15151a, roughness: 0.35, metalness: 0.15
      });

      // 1. 圣诞老人红丝绒大衣主体（圆润毛绒感 + 含前短袖）
      const coat = buildSkinnedShell(cat, {
        name: 'outfit_santa_coat',
        map: santaTex,
        fixSeamV: true,
        roughness: 0.82,
        bumpScale: 0.0032,
        plushSmoothIters: 4,
        maskFn: torsoMask({ zMin: -0.155, zMax: 0.390, yMin: 0.135, frontSleeves: true, sleeveMinY: 0.145 }),
        offsetFn: function () { return 0.0185; }
      });
      if (coat) { cat.catRoot.add(coat); rootMeshes.push(coat); }

      // 2. 厚实雪白毛绒领圈 + 前胸 3D 金扣腰带环 + 袖口白绒圈（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const trimGrp = new THREE.Group();
        trimGrp.name = 'outfit_santa_trims';

        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.026, 14, 32), furWhiteMat);
        collar.position.set(0, 0.072, 0.095);
        collar.rotation.x = Math.PI / 2 + 0.52;
        trimGrp.add(collar);

        // 立体金色皮带扣（贴在前胸腰带正中，闪耀金属质感）
        const beltBand = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.026, 0.012), beltBlackMat);
        beltBand.position.set(0, -0.036, 0.186);
        trimGrp.add(beltBand);

        const buckleOuter = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.038, 0.015), goldMat);
        buckleOuter.position.set(0, -0.036, 0.190);
        trimGrp.add(buckleOuter);
        const buckleInner = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.017), beltBlackMat);
        buckleInner.position.set(0, -0.036, 0.190);
        trimGrp.add(buckleInner);

        // 左右前袖口白毛绒圈
        [-1, 1].forEach(function (s) {
          const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.014, 10, 20), furWhiteMat);
          cuff.position.set(s * 0.076, -0.118, 0.024);
          cuff.rotation.x = Math.PI / 2;
          trimGrp.add(cuff);
        });

        chest.add(trimGrp);
        boneProps.push({ bone: chest, obj: trimGrp });
      }

      // 3. 经典垂坠红丝绒圣诞帽 + 白毛帽檐 + 大白绒毛球（挂 head）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const hat = new THREE.Group();
        hat.name = 'outfit_santa_hat';
        hat.position.set(0, 0.090, -0.002);
        hat.rotation.x = -0.10;

        // 蓬松白毛绒帽檐环
        const brim = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.022, 14, 30), furWhiteMat);
        brim.rotation.x = Math.PI / 2;
        brim.scale.set(1.06, 1.12, 1.0);
        hat.add(brim);

        // 弯曲垂向右侧的红丝绒圣诞帽尖
        const hatCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.0, 0.008, 0.0),
          new THREE.Vector3(-0.018, 0.088, -0.012),
          new THREE.Vector3(-0.085, 0.115, -0.024),
          new THREE.Vector3(-0.145, 0.068, -0.012)
        ]);
        // 用分段锥形管做出自然变细的圣诞帽身
        const segs = 18;
        for (let i = 0; i < segs; i++) {
          const t0 = i / segs, t1 = (i + 1) / segs;
          const p0 = hatCurve.getPoint(t0);
          const p1 = hatCurve.getPoint(t1);
          const r0 = 0.088 * Math.pow(1 - t0, 0.85) + 0.010;
          const r1 = 0.088 * Math.pow(1 - t1, 0.85) + 0.008;
          const len = p0.distanceTo(p1) + 0.006;
          const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 16), velvetRedMat);
          cyl.position.copy(p0).lerp(p1, 0.5);
          const dir = new THREE.Vector3().subVectors(p1, p0).normalize();
          cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          hat.add(cyl);
        }

        // 帽尖大白绒球（随走路轻晃）
        const pomPivot = new THREE.Group();
        pomPivot.position.set(-0.145, 0.068, -0.012);
        const pom = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 14), furWhiteMat);
        pom.position.set(-0.012, -0.014, 0);
        pomPivot.add(pom);
        hat.add(pomPivot);

        head.add(hat);
        boneProps.push({ bone: head, obj: hat });
        animParts.swingers.push({ pivot: pomPivot, axis: 'z', base: 0, phase: 0.3 });
      }

      // 4. 圣诞屁股铃铛
      if (addChristmasTailBell) addChristmasTailBell(cat, boneProps, animParts);

      return { id: 'santa', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 2. 🍄 软萌蘑菇精 (mushroom)
  // =========================================================================
  CO.registerOutfit(
    { id: 'mushroom', name: '软萌蘑菇精', icon: '🍄', desc: '超大栗棕香菇伞盖 + 胖嘟嘟奶白毛绒蘑菇身' },
    function buildMushroomOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const capTex = cachedTex('mushroom_cap_tex_v6', function (ctx, W, H) {
        // 浓郁丝绒栗子棕 / 焦糖棕渐变（顶深中暖边润，柔和天鹅绒质感）
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0.00, '#2e1104');
        g.addColorStop(0.36, '#481f0a');
        g.addColorStop(0.74, '#5e2b0e');
        g.addColorStop(0.92, '#4a200a');
        g.addColorStop(1.00, '#341405');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        for (let i = 0; i < 65; i++) {
          const cx = ((i * 97) % W);
          const cy = ((i * 53) % H);
          const rad = 18 + (i % 5) * 8;
          const rg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
          rg.addColorStop(0, (i % 2 === 0) ? 'rgba(148, 82, 38, 0.14)' : 'rgba(46, 18, 5, 0.12)');
          rg.addColorStop(1, 'rgba(92, 42, 16, 0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      const gillTex = cachedTex('mushroom_gill_tex_v5', function (ctx, W, H) {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0.0, '#d6c4a4');
        g.addColorStop(0.45, '#e8dac0');
        g.addColorStop(1.0, '#dcd0b4');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(145, 112, 74, 0.28)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 64; i++) {
          const x = (i / 64) * W;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
          ctx.stroke();
        }
      });

      const capMat = new THREE.MeshStandardMaterial({
        map: capTex, roughness: 0.92, metalness: 0.0,
        emissive: 0x1a0902, emissiveIntensity: 0.10,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0036, side: THREE.DoubleSide
      });
      const gillMat = new THREE.MeshStandardMaterial({
        map: gillTex, roughness: 0.94, metalness: 0.0, side: THREE.DoubleSide
      });
      const stemMat = new THREE.MeshStandardMaterial({
        color: 0xe6dac2, roughness: 0.96, metalness: 0.0,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0040
      });

      // 1. 超胖超圆润的奶油米白毛绒蘑菇柄全身衣 + 贴脸圆帽（梨形胖嘟嘟棉花感，彻底还原原图胖蘑菇精！）
      const stemOnesie = buildSkinnedShell(cat, {
        name: 'outfit_mushroom_onesie',
        color: 0xe6dac2,
        roughness: 0.96,
        bumpScale: 0.0040,
        plushSmoothIters: 11,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (db >= 19 || db === 5 || db === 6) return false;
          if (db >= 7 && db <= 18) {
            return y >= 0.056;
          }
          // 脸部开可爱的正圆小窗，完整露出猫眼、小鼻与腮帮子
          if (db === 4 || isFace) {
            if (isFace && y > 0.340) return false;
            const dx = x / 0.092;
            const dy = (y - 0.398) / 0.058;
            if (z > 0.354 && (dx * dx + dy * dy) < 1.0) return false;
            return true;
          }
          if (db === 3) return true;
          if (z < -0.205 || y < 0.095) return false;
          return true;
        },
        offsetFn: function (v, x, y, z, nx, ny, nz, db) {
          // 头部保持贴脸小圆窗
          if (db === 4) return 0.026;
          // 脖颈过渡加厚
          if (db === 3) return 0.044;
          // 四肢穿超粗厚蓬松的大绒裤腿/袖筒（四条腿同步变粗变胖，与圆胖身体自然连成一体！）
          if (db >= 7 && db <= 18) {
            const hNorm = Math.max(0, Math.min(1, (y - 0.056) / 0.18));
            return 0.058 + hNorm * 0.024;
          }
          // 躯干超胖梨形蓬松加厚：两侧/胸腹/臀部大幅鼓胀，底面微控防穿地
          const zNorm = Math.max(0, Math.min(1, (z + 0.22) / 0.62));
          const barrel = Math.sin(zNorm * Math.PI);
          const sideBoost = Math.abs(nx) * 0.026;
          const lowerPear = Math.max(0, (0.30 - y) / 0.18) * 0.026;
          if (ny < -0.60) return 0.036 + barrel * 0.024;
          return 0.056 + barrel * 0.044 + sideBoost + lowerPear;
        }
      });
      if (stemOnesie) { cat.catRoot.add(stemOnesie); rootMeshes.push(stemOnesie); }

      // 2. 四只超圆胖浓郁栗子棕毛绒大爪靴（匹配粗绒裤腿，脚底贴地不穿模）
      const booties = buildSkinnedShell(cat, {
        name: 'outfit_mushroom_booties',
        color: 0x622d10,
        emissive: 0x180802,
        emissiveIntensity: 0.08,
        roughness: 0.92,
        bumpScale: 0.0036,
        plushSmoothIters: 5,
        maskFn: function (v, x, y, z, nx, ny, nz, db) {
          if (db >= 7 && db <= 18 && y < 0.092) return true;
          return false;
        },
        offsetFn: function (v, x, y, z, nx, ny, nz) {
          if (ny < -0.55) return 0.014;
          return 0.038;
        }
      });
      if (booties) { cat.catRoot.add(booties); rootMeshes.push(booties); }

      // 3. 超宽圆润饱满栗子棕大香菇伞盖 + 拱形厚奶白菌褶内垫 + 贴合额头/耳部的奶白毛绒包头内兜（挂 head）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const capGrp = new THREE.Group();
        capGrp.name = 'outfit_mushroom_cap';
        // 黄金高度：紧贴额头上方，既完全不遮挡猫咪双眼，又把猫耳彻底藏进伞盖和奶白包头内兜里！
        capGrp.position.set(0, 0.076, 0.008);
        capGrp.rotation.x = -0.07;

        // 3a. 宽大、圆润、饱满的香菇外伞盖（参考原图经典宽圆穹顶比例）
        const outerPts = [
          new THREE.Vector2(0.001, 0.168),
          new THREE.Vector2(0.068, 0.162),
          new THREE.Vector2(0.135, 0.138),
          new THREE.Vector2(0.194, 0.098),
          new THREE.Vector2(0.236, 0.046),
          new THREE.Vector2(0.246, 0.004),
          new THREE.Vector2(0.232, -0.024),
          new THREE.Vector2(0.204, -0.028)
        ];
        const dome = new THREE.Mesh(new THREE.LatheGeometry(outerPts, 40), capMat);
        dome.scale.set(1.06, 1.00, 1.02);
        capGrp.add(dome);

        // 3b. 厚实圆弧拱起的奶油米白菌褶内垫（正面眉上方清晰可见拱起的奶白菌褶月牙边）
        const gillPts = [
          new THREE.Vector2(0.206, -0.027),
          new THREE.Vector2(0.186, -0.032),
          new THREE.Vector2(0.150, -0.014),
          new THREE.Vector2(0.112, 0.010),
          new THREE.Vector2(0.068, 0.020),
          new THREE.Vector2(0.001, 0.014)
        ];
        const gillMesh = new THREE.Mesh(new THREE.LatheGeometry(gillPts, 40), gillMat);
        gillMesh.scale.set(1.06, 1.00, 1.02);
        capGrp.add(gillMesh);

        // 3c. 奶白毛绒包耳内柱（无缝衔接蘑菇柄与菌褶底部，彻底藏住猫耳、消除头顶与伞盖之间的缝隙！）
        const earWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.124, 0.118, 0.090, 28, 1, false), stemMat);
        earWrap.position.set(0, -0.024, -0.048);
        earWrap.scale.set(1.08, 1.0, 0.72);
        capGrp.add(earWrap);

        // 3d. 环绕小猫圆脸的蓬松奶白毛绒脸框圈（复刻原图紧紧包住小圆脸的可爱效果）
        const faceRing = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.023, 14, 32), stemMat);
        faceRing.position.set(0, -0.068, 0.056);
        faceRing.rotation.x = 0.06;
        faceRing.scale.set(1.06, 1.02, 0.85);
        capGrp.add(faceRing);

        head.add(capGrp);
        boneProps.push({ bone: head, obj: capGrp });
      }

      // 4. 下巴下方厚实软糯的奶油米白毛绒双层圆领围脖 + 胖嘟嘟前胸梨形绒肚（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const neckRoll = new THREE.Mesh(new THREE.TorusGeometry(0.124, 0.036, 14, 32), stemMat);
        neckRoll.name = 'outfit_mushroom_neck_roll';
        neckRoll.position.set(0, 0.066, 0.094);
        neckRoll.rotation.x = Math.PI / 2 + 0.46;
        neckRoll.scale.set(1.12, 1.06, 0.88);
        chest.add(neckRoll);
        boneProps.push({ bone: chest, obj: neckRoll });

        // 胖蘑菇精专属圆滚滚前胸肚兜（让正面和侧面都呈现超可爱的圆胖棉花包轮廓）
        const chubbyChest = new THREE.Mesh(new THREE.SphereGeometry(0.148, 28, 22), stemMat);
        chubbyChest.name = 'outfit_mushroom_chubby_chest';
        chubbyChest.position.set(0, -0.028, 0.056);
        chubbyChest.scale.set(1.24, 1.04, 1.12);
        chest.add(chubbyChest);
        boneProps.push({ bone: chest, obj: chubbyChest });
      }

      return { id: 'mushroom', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 3. 👑 泰式金装公主 (thai_royal)
  // =========================================================================
  CO.registerOutfit(
    { id: 'thai_royal', name: '泰式金装公主', icon: '👑', desc: '泰式尖顶金皇冠 + 珠串项圈 + 金织锦斜肩礼服' },
    function buildThaiRoyal(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const brocadeTex = cachedTex('thai_gold_brocade', function (ctx, W, H) {
        // 华丽宫廷金锦缎底
        const g = ctx.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, '#c89b3c');
        g.addColorStop(0.5, '#e2ba5c');
        g.addColorStop(1, '#b5842c');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        // 泰式传统菱形莲花暗纹（Kanok 锦缎纹）
        ctx.strokeStyle = 'rgba(255, 240, 185, 0.55)';
        ctx.lineWidth = 3;
        const step = 48;
        for (let y = 0; y <= H; y += step) {
          for (let x = 0; x <= W; x += step) {
            ctx.beginPath();
            ctx.moveTo(x, y - 16);
            ctx.lineTo(x + 16, y);
            ctx.lineTo(x, y + 16);
            ctx.lineTo(x - 16, y);
            ctx.closePath();
            ctx.stroke();
            ctx.fillStyle = 'rgba(255, 248, 215, 0.45)';
            ctx.beginPath();
            ctx.arc(x, y, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // 底部镶钻金边
        ctx.fillStyle = '#f8e6b4';
        ctx.fillRect(0, H - 18, W, 18);
      });
      brocadeTex.repeat.set(2, 2);

      const brocadeMat = new THREE.MeshStandardMaterial({
        map: brocadeTex, roughness: 0.36, metalness: 0.55,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0024, side: THREE.DoubleSide
      });
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xf8cc46, emissive: 0x644208, emissiveIntensity: 0.36,
        roughness: 0.26, metalness: 0.54
      });
      const pearlMat = new THREE.MeshStandardMaterial({
        color: 0xfffcf6, roughness: 0.14, metalness: 0.15
      });

      // 1. 泰式金锦缎包臀裹裙（优雅包覆后腰与臀部，露出优雅前腿与肩膀）
      const wrapSkirt = buildSkinnedShell(cat, {
        name: 'outfit_thai_skirt',
        map: brocadeTex,
        fixSeamV: true,
        roughness: 0.36,
        metalness: 0.55,
        bumpScale: 0.0024,
        maskFn: torsoMask({ zMin: -0.175, zMax: 0.135, yMin: 0.135, frontSleeves: false, backShorts: false }),
        offsetFn: function () { return 0.0145; }
      });
      if (wrapSkirt) { cat.catRoot.add(wrapSkirt); rootMeshes.push(wrapSkirt); }

      // 2. 华丽金织锦斜肩披帛 (Sabai) + 镶珠宝石腰带与中心金花扣（挂 spine_mid）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const sashGrp = new THREE.Group();
        sashGrp.name = 'outfit_thai_sash_belt';

        // 斜肩披帛（从右胸斜绕左肩至后背）
        const sashCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.088, -0.025, 0.145),
          new THREE.Vector3(0.0, 0.068, 0.185),
          new THREE.Vector3(0.095, 0.072, 0.115),
          new THREE.Vector3(0.065, 0.095, -0.015),
          new THREE.Vector3(-0.055, 0.078, -0.085)
        ]);
        const sash = new THREE.Mesh(new THREE.TubeGeometry(sashCurve, 26, 0.024, 10, false), brocadeMat);
        sash.scale.set(1.0, 0.48, 1.0);
        sashGrp.add(sash);

        // 宫廷镶珠金腰带环
        const belt = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.011, 10, 32), goldMat);
        belt.position.set(0, 0.012, 0.025);
        belt.scale.set(1.02, 1.08, 1.0);
        sashGrp.add(belt);

        // 左右两侧大型泰式花丝宝石腰扣
        [-1, 1].forEach(function (s) {
          const med = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.008, 16), goldMat);
          med.position.set(s * 0.120, 0.008, 0.025);
          med.rotation.z = Math.PI / 2;
          sashGrp.add(med);
          const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 10), pearlMat);
          jewel.position.set(s * 0.126, 0.008, 0.025);
          sashGrp.add(jewel);
        });

        spineMid.add(sashGrp);
        boneProps.push({ bone: spineMid, obj: sashGrp });
      }

      // 3. 精致金珠垂坠项圈（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const neckGrp = new THREE.Group();
        neckGrp.name = 'outfit_thai_necklace';
        neckGrp.position.set(0, 0.076, 0.094);
        neckGrp.rotation.x = 0.56;

        const choker = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.0085, 10, 32), goldMat);
        choker.rotation.x = Math.PI / 2;
        neckGrp.add(choker);

        // 18 颗绕颈悬垂泰式金珠流苏
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          const bead = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 8), (i % 2 === 0) ? goldMat : pearlMat);
          bead.position.set(Math.sin(a) * 0.112, -0.014, Math.cos(a) * 0.112);
          neckGrp.add(bead);
        }
        // 正前方华丽泰式花丝大胸坠 + 中心明珠 + 垂坠水滴珠
        const pendantGrp = new THREE.Group();
        pendantGrp.position.set(0, -0.022, 0.130);
        const pDiamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.020, 0), goldMat);
        pDiamond.scale.set(0.92, 1.25, 0.42);
        pendantGrp.add(pDiamond);
        const pCenterPearl = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 12, 10), pearlMat);
        pCenterPearl.position.z = 0.007;
        pendantGrp.add(pCenterPearl);
        const dropPearl = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 10, 10), pearlMat);
        dropPearl.position.set(0, -0.028, 0.003);
        pendantGrp.add(dropPearl);
        neckGrp.add(pendantGrp);

        chest.add(neckGrp);
        boneProps.push({ bone: chest, obj: neckGrp });
      }

      // 4. 泰式镂空花丝尖顶金冠（Chada 风格弧形头冠 + 多层金丝拱券 + 满镶珍珠 + 额心垂珠）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const crown = new THREE.Group();
        crown.name = 'outfit_thai_crown';
        crown.position.set(0, 0.084, 0.036);
        crown.rotation.x = -0.14;

        const R = 0.068;
        const arcSpan = Math.PI * 0.88;
        const band = new THREE.Mesh(new THREE.TorusGeometry(R, 0.0050, 10, 32, arcSpan), goldMat);
        band.rotation.x = Math.PI / 2;
        band.rotation.z = Math.PI * 0.5 - arcSpan * 0.5;
        crown.add(band);

        const spirePts = [
          { ang: 0.00,  h: 0.088, w: 0.026, hasGem: true },
          { ang: 0.34,  h: 0.050, w: 0.018, hasGem: true },
          { ang: -0.34, h: 0.050, w: 0.018, hasGem: true },
          { ang: 0.66,  h: 0.034, w: 0.014, hasGem: false },
          { ang: -0.66, h: 0.034, w: 0.014, hasGem: false },
          { ang: 0.96,  h: 0.022, w: 0.011, hasGem: false },
          { ang: -0.96, h: 0.022, w: 0.011, hasGem: false }
        ];
        spirePts.forEach(function (sp) {
          const g = new THREE.Group();
          const sx = Math.sin(sp.ang) * R;
          const sz = Math.cos(sp.ang) * R;
          g.position.set(sx, 0, sz);
          g.rotation.y = sp.ang;

          [-1, 1].forEach(function (side) {
            const curve = new THREE.QuadraticBezierCurve3(
              new THREE.Vector3(side * sp.w, 0.0, 0),
              new THREE.Vector3(side * sp.w * 0.42, sp.h * 0.56, 0.003),
              new THREE.Vector3(0, sp.h, 0.001)
            );
            const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0030, 8, false), goldMat);
            g.add(tube);
          });
          const innerArch = new THREE.Mesh(
            new THREE.TorusGeometry(sp.w * 0.52, 0.0022, 6, 14, Math.PI),
            goldMat
          );
          innerArch.position.y = sp.h * 0.14;
          g.add(innerArch);

          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0046, 8, 8), goldMat);
          tip.position.set(0, sp.h + 0.002, 0.001);
          g.add(tip);

          if (sp.hasGem) {
            const pr = new THREE.Mesh(new THREE.SphereGeometry(sp.ang === 0 ? 0.0072 : 0.0052, 10, 10), pearlMat);
            pr.position.set(0, sp.h * 0.36, 0.005);
            g.add(pr);
          }
          crown.add(g);
        });

        const topCenterPearl = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 10, 10), pearlMat);
        topCenterPearl.position.set(0, 0.056, R + 0.005);
        crown.add(topCenterPearl);
        for (let i = -5; i <= 5; i++) {
          const a = i * 0.22;
          const p = new THREE.Mesh(new THREE.SphereGeometry(0.0036, 8, 8), pearlMat);
          p.position.set(Math.sin(a) * (R + 0.004), 0.002, Math.cos(a) * (R + 0.004));
          crown.add(p);
        }
        const foreDropStem = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.016, 6), goldMat);
        foreDropStem.position.set(0, -0.008, R + 0.003);
        crown.add(foreDropStem);
        const forePearl = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 10, 10), pearlMat);
        forePearl.position.set(0, -0.018, R + 0.004);
        crown.add(forePearl);

        head.add(crown);
        boneProps.push({ bone: head, obj: crown });
      }

      return { id: 'thai_royal', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 4. 🔮 紫星小女巫 (purple_witch)
  // =========================================================================
  CO.registerOutfit(
    { id: 'purple_witch', name: '紫星小女巫', icon: '🔮', desc: '深紫银星尖顶巫师帽 + 银星紫丝绒斗篷' },
    function buildPurpleWitch(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const starPurpleTex = cachedTex('purple_star_witch_tex', function (ctx, W, H) {
        ctx.fillStyle = '#4c2668';
        ctx.fillRect(0, 0, W, H);
        // 银白五角星满印
        ctx.fillStyle = '#eae6f4';
        const pts = [
          [72, 74, 24], [210, 56, 18], [358, 92, 26], [462, 64, 16],
          [135, 190, 20], [285, 175, 28], [428, 210, 22], [44, 250, 16],
          [92, 338, 26], [238, 315, 19], [372, 355, 25], [478, 320, 17],
          [165, 445, 24], [312, 462, 21], [448, 450, 26], [52, 458, 18]
        ];
        pts.forEach(function (p) { drawStar2D(ctx, p[0], p[1], p[2], p[2] * 0.42, 5); });
      });
      starPurpleTex.repeat.set(2, 2);

      const purpleStarMat = new THREE.MeshStandardMaterial({
        map: starPurpleTex, roughness: 0.86, metalness: 0.04,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0028, side: THREE.DoubleSide
      });
      const purpleTieMat = new THREE.MeshStandardMaterial({
        color: 0x3b1854, roughness: 0.45, side: THREE.DoubleSide
      });

      const pwBack = buildSkinnedShell(cat, {
        name: 'outfit_purple_witch_back',
        map: starPurpleTex, fixSeamV: true, roughness: 0.86, metalness: 0.04, bumpScale: 0.0028,
        plushSmoothIters: 4,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (isFace) return false;
          if (db === 4 || db === 5 || db === 6 || db >= 19) return false;
          if (db >= 7 && db <= 18) return false;
          if (z < -0.178 || z > 0.365 || y < 0.165) return false;
          // 保留前胸自然敞开，背部和两肩全包裹不露背
          if (z > 0.25 && ny < 0.20) return false;
          return true;
        },
        offsetFn: function () { return 0.019; }
      });
      if (pwBack) { cat.catRoot.add(pwBack); rootMeshes.push(pwBack); }

      // 1. 紫星丝绒小斗篷（挂 spine_mid）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const cape = new THREE.Mesh(buildDrapeMesh({
          segU: 44, segV: 14,
          frontOpen: true, frontGapRad: 0.44,
          rxTop: 0.102, rxBot: 0.220,
          rzFrontTop: 0.200, rzFrontBot: 0.285,
          rzBackTop: 0.145, rzBackBot: 0.265,
          yTop: 0.086, dropY: 0.172, dropPow: 1.0,
          pleatAmp: 0.010, pleatFreq: 10,
          frontLift: 0.025
        }), purpleStarMat);
        cape.name = 'outfit_purple_witch_cape';
        cape.position.set(0, 0.012, 0.010);
        spineMid.add(cape);
        boneProps.push({ bone: spineMid, obj: cape });
      }

      // 2. 胸前紫色细绳结（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const bow = makeSolidBow(purpleTieMat, 0.92);
        bow.position.set(0, 0.005, 0.190);
        chest.add(bow);
        boneProps.push({ bone: chest, obj: bow });
      }

      // 3. 紫底银星尖顶巫师帽（挂 head）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const hat = new THREE.Group();
        hat.name = 'outfit_purple_witch_hat';
        hat.position.set(0, 0.095, -0.005);
        hat.rotation.x = -0.10;

        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.172, 0.009, 32), purpleStarMat);
        hat.add(brim);

        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.215, 26), purpleStarMat);
        cone.position.set(0, 0.106, -0.004);
        cone.rotation.z = -0.08;
        hat.add(cone);

        head.add(hat);
        boneProps.push({ bone: head, obj: hat });
      }

      return { id: 'purple_witch', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 5. 🎃 万圣南瓜巫师 (pumpkin_witch)
  // =========================================================================
  CO.registerOutfit(
    { id: 'pumpkin_witch', name: '万圣南瓜巫师', icon: '🎃', desc: '金扣黑巫师帽 + 蝙蝠领 + 胸前立体笑脸大南瓜' },
    function buildPumpkinWitch(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const pumpkinFaceTex = cachedTex('pumpkin_jack_tex', function (ctx, W, H) {
        // 饱满南瓜橘底色 + 竖向南瓜瓣阴影
        ctx.fillStyle = '#e8640e';
        ctx.fillRect(0, 0, W, H);
        for (let i = 0; i < 8; i++) {
          const x = (i / 8) * W;
          ctx.fillStyle = 'rgba(165, 52, 0, 0.28)';
          ctx.fillRect(x, 0, 12, H);
        }
        // 黑色三角形大眼 + 鼻 + 锯齿南瓜大笑嘴（居中绘制）
        ctx.fillStyle = '#121014';
        // 左眼
        ctx.beginPath(); ctx.moveTo(152, 235); ctx.lineTo(222, 235); ctx.lineTo(185, 165); ctx.closePath(); ctx.fill();
        // 右眼
        ctx.beginPath(); ctx.moveTo(290, 235); ctx.lineTo(360, 235); ctx.lineTo(327, 165); ctx.closePath(); ctx.fill();
        // 鼻子
        ctx.beginPath(); ctx.moveTo(238, 282); ctx.lineTo(274, 282); ctx.lineTo(256, 244); ctx.closePath(); ctx.fill();
        // 锯齿笑嘴
        ctx.beginPath();
        ctx.moveTo(132, 305);
        ctx.lineTo(185, 340); ctx.lineTo(212, 318); ctx.lineTo(240, 348);
        ctx.lineTo(272, 348); ctx.lineTo(300, 318); ctx.lineTo(327, 340);
        ctx.lineTo(380, 305);
        ctx.quadraticCurveTo(335, 395, 256, 400);
        ctx.quadraticCurveTo(177, 395, 132, 305);
        ctx.closePath();
        ctx.fill();
      });

      const blackFeltMat = new THREE.MeshStandardMaterial({
        color: 0x111116, roughness: 0.85, metalness: 0.04, side: THREE.DoubleSide
      });
      const orangeMat = new THREE.MeshStandardMaterial({
        color: 0xe6620c, roughness: 0.72, metalness: 0.02, side: THREE.DoubleSide
      });
      const pumpkinBibMat = new THREE.MeshStandardMaterial({
        map: pumpkinFaceTex, roughness: 0.78, metalness: 0.02
      });
      const greenStemMat = new THREE.MeshStandardMaterial({ color: 0x26541e, roughness: 0.85 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c438, roughness: 0.22, metalness: 0.86 });

      const pkBack = buildSkinnedShell(cat, {
        name: 'outfit_pumpkin_witch_back',
        color: 0xe6620c, roughness: 0.76, metalness: 0.02, bumpScale: 0.0022,
        plushSmoothIters: 4,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (isFace) return false;
          if (db === 4 || db === 5 || db === 6 || db >= 19) return false;
          if (db >= 7 && db <= 18) return false;
          if (z < -0.178 || z > 0.365 || y < 0.165) return false;
          // 保留前胸自然敞开，背部和两肩全包裹不露背
          if (z > 0.22 && ny < 0.20) return false;
          return true;
        },
        offsetFn: function () { return 0.019; }
      });
      if (pkBack) { cat.catRoot.add(pkBack); rootMeshes.push(pkBack); }

      // 1. 橙色黑边背部万圣小斗篷（挂 spine_mid）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const cape = new THREE.Mesh(buildDrapeMesh({
          segU: 40, segV: 12,
          frontOpen: true, frontGapRad: 0.65,
          rxTop: 0.102, rxBot: 0.205,
          rzFrontTop: 0.195, rzFrontBot: 0.275,
          rzBackTop: 0.145, rzBackBot: 0.245,
          yTop: 0.084, dropY: 0.136, dropPow: 1.0,
          pleatAmp: 0.005, pleatFreq: 8
        }), orangeMat);
        cape.name = 'outfit_pumpkin_cape';
        cape.position.set(0, 0.012, 0.010);
        spineMid.add(cape);
        boneProps.push({ bone: spineMid, obj: cape });
      }

      // 2. 黑色锯齿蝙蝠翼领 + 胸前立体大橘南瓜肚兜（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const chestGrp = new THREE.Group();
        chestGrp.name = 'outfit_pumpkin_chest';

        // 黑色蝙蝠齿锯齿领圈
        const batCollar = buildRuffleRing(0.088, 0.095, 0.048, 0.012, 10, 40, blackFeltMat);
        batCollar.position.set(0, 0.068, 0.085);
        batCollar.rotation.x = 0.56;
        chestGrp.add(batCollar);

        // 立体圆胖笑脸大南瓜（挂在胸口正中）
        const pWrap = new THREE.Group();
        pWrap.position.set(0, -0.025, 0.186);
        const pumpkin = new THREE.Mesh(new THREE.SphereGeometry(0.078, 22, 16), pumpkinBibMat);
        pumpkin.scale.set(0.58, 0.92, 1.26);
        pumpkin.rotation.y = -Math.PI / 2;
        pWrap.add(pumpkin);
        // 南瓜绿色小蒂
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.030, 8), greenStemMat);
        stem.position.set(0, 0.072, 0.012);
        stem.rotation.z = 0.12;
        pWrap.add(stem);
        chestGrp.add(pWrap);

        chest.add(chestGrp);
        boneProps.push({ bone: chest, obj: chestGrp });
      }

      // 3. 经典黑巫师帽 + 橙色帽带 + 金色方扣（挂 head）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const hat = new THREE.Group();
        hat.name = 'outfit_pumpkin_witch_hat';
        hat.position.set(0, 0.095, -0.004);
        hat.rotation.x = -0.10;

        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.176, 0.009, 32), blackFeltMat);
        hat.add(brim);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.086, 0.220, 26), blackFeltMat);
        cone.position.set(0, 0.110, 0);
        hat.add(cone);

        // 橙色帽带
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.085, 0.026, 26), orangeMat);
        band.position.y = 0.018;
        hat.add(band);
        // 正面金色方形带扣
        const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.030, 0.012), goldMat);
        buckle.position.set(0, 0.020, 0.082);
        hat.add(buckle);
        const hole = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.014), blackFeltMat);
        hole.position.set(0, 0.020, 0.082);
        hat.add(hole);

        head.add(hat);
        boneProps.push({ bone: head, obj: hat });
      }

      return { id: 'pumpkin_witch', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 6. 🌙 星月飞天巫师 (star_moon_witch)
  // =========================================================================
  CO.registerOutfit(
    { id: 'star_moon_witch', name: '星月飞天巫师', icon: '🌙', desc: '弯尖南瓜扣魔法帽 + 橙边星月斗篷 + 小南瓜糖果桶' },
    function buildStarMoonWitch(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const cloakTex = cachedTex('star_moon_cloak_tex', function (ctx, W, H) {
        // 深炭黑羊毛呢斗篷
        ctx.fillStyle = '#1b1a22';
        ctx.fillRect(0, 0, W, H);
        // 底部醒目亮橙色包边
        ctx.fillStyle = '#e86814';
        ctx.fillRect(0, H - 34, W, 34);
        // 左右两侧金色五角星 + 弯月刺绣（斗篷左右腰侧位置）
        [W * 0.25, W * 0.75].forEach(function (cx) {
          ctx.fillStyle = '#f2b830';
          drawStar2D(ctx, cx - 34, H * 0.56, 30, 13, 5);
          // 弯月
          ctx.beginPath();
          ctx.arc(cx + 34, H * 0.56, 28, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#1b1a22';
          ctx.beginPath();
          ctx.arc(cx + 22, H * 0.54, 24, 0, Math.PI * 2);
          ctx.fill();
        });
      });

      const darkFeltMat = new THREE.MeshStandardMaterial({
        color: 0x1b1a22, roughness: 0.88, metalness: 0.02,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0030, side: THREE.DoubleSide
      });
      const cloakMat = new THREE.MeshStandardMaterial({
        map: cloakTex, roughness: 0.88, metalness: 0.02,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0030, side: THREE.DoubleSide
      });
      const orangeMat = new THREE.MeshStandardMaterial({ color: 0xe86814, roughness: 0.72, side: THREE.DoubleSide });
      const blackMat = new THREE.MeshStandardMaterial({ color: 0x121014, roughness: 0.85 });

      const smBack = buildSkinnedShell(cat, {
        name: 'outfit_star_moon_back',
        color: 0x1b1a22, roughness: 0.88, metalness: 0.02, bumpScale: 0.0030,
        plushSmoothIters: 4,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (isFace) return false;
          if (db === 4 || db === 5 || db === 6 || db >= 19) return false;
          if (db >= 7 && db <= 18) return false;
          if (z < -0.178 || z > 0.365 || y < 0.165) return false;
          // 保留前胸自然敞开，背部和两肩全包裹不露背
          if (z > 0.25 && ny < 0.20) return false;
          return true;
        },
        offsetFn: function () { return 0.019; }
      });
      if (smBack) { cat.catRoot.add(smBack); rootMeshes.push(smBack); }

      // 1. 橙边星月刺绣飞天斗篷（挂 spine_mid）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const cape = new THREE.Mesh(buildDrapeMesh({
          segU: 44, segV: 14,
          frontOpen: true, frontGapRad: 0.44,
          rxTop: 0.102, rxBot: 0.222,
          rzFrontTop: 0.200, rzFrontBot: 0.285,
          rzBackTop: 0.145, rzBackBot: 0.268,
          yTop: 0.086, dropY: 0.165, dropPow: 1.0,
          pleatAmp: 0.009, pleatFreq: 9,
          frontLift: 0.025
        }), cloakMat);
        cape.name = 'outfit_star_moon_cape';
        cape.position.set(0, 0.012, 0.010);
        spineMid.add(cape);
        boneProps.push({ bone: spineMid, obj: cape });
      }

      // 2. 橙色系带蝴蝶结 + 胸侧摇晃小南瓜糖果桶（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const chestGrp = new THREE.Group();
        chestGrp.name = 'outfit_star_moon_acc';

        const bow = makeSolidBow(orangeMat, 0.90);
        bow.position.set(0, 0.012, 0.188);
        chestGrp.add(bow);

        // 迷你南瓜糖果桶（挂在右前侧，走路一晃一晃！）
        const bucketPivot = new THREE.Group();
        bucketPivot.position.set(-0.088, -0.020, 0.155);
        const handle = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0032, 8, 18, Math.PI), blackMat);
        handle.position.y = -0.018;
        bucketPivot.add(handle);
        const pot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 14), orangeMat);
        pot.scale.set(1.08, 0.88, 1.08);
        pot.position.y = -0.044;
        bucketPivot.add(pot);
        // 迷你南瓜桶笑脸
        [-1, 1].forEach(function (s) {
          const e = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.010, 3), blackMat);
          e.position.set(s * 0.012, -0.038, 0.037);
          bucketPivot.add(e);
        });
        const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.006, 0.004), blackMat);
        mouth.position.set(0, -0.052, 0.037);
        bucketPivot.add(mouth);

        chestGrp.add(bucketPivot);
        chest.add(chestGrp);
        boneProps.push({ bone: chest, obj: chestGrp });
        animParts.swingers.push({ pivot: bucketPivot, axis: 'z', base: 0, phase: 0.4 });
      }

      // 3. 弯尖羊毛巫师帽 + 橙色帽带 + 迷你南瓜徽章（挂 head）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const hat = new THREE.Group();
        hat.name = 'outfit_star_moon_hat';
        hat.position.set(0, 0.095, -0.004);
        hat.rotation.x = -0.10;

        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.170, 0.009, 32), darkFeltMat);
        hat.add(brim);

        // 俏皮S形弯尖帽身
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.005, 0),
          new THREE.Vector3(0.005, 0.085, -0.010),
          new THREE.Vector3(0.045, 0.155, -0.035),
          new THREE.Vector3(0.095, 0.175, -0.055)
        ]);
        for (let i = 0; i < 16; i++) {
          const t0 = i / 16, t1 = (i + 1) / 16;
          const p0 = curve.getPoint(t0), p1 = curve.getPoint(t1);
          const r0 = 0.084 * Math.pow(1 - t0, 0.9) + 0.006;
          const r1 = 0.084 * Math.pow(1 - t1, 0.9) + 0.004;
          const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, p0.distanceTo(p1) + 0.006, 16), darkFeltMat);
          cyl.position.copy(p0).lerp(p1, 0.5);
          cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(p1, p0).normalize());
          hat.add(cyl);
        }

        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.084, 0.024, 24), orangeMat);
        band.position.y = 0.018;
        hat.add(band);

        // 帽带正面小南瓜徽章
        const badge = new THREE.Mesh(new THREE.SphereGeometry(0.020, 12, 10), orangeMat);
        badge.scale.set(1.15, 0.92, 0.45);
        badge.position.set(0, 0.022, 0.082);
        hat.add(badge);

        head.add(hat);
        boneProps.push({ bone: head, obj: hat });
      }

      return { id: 'star_moon_witch', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 7. 🦇 德古拉吸血鬼 (vampire)
  // =========================================================================
  CO.registerOutfit(
    { id: 'vampire', name: '德古拉吸血鬼', icon: '🦇', desc: '高耸红里黑面蝙蝠立领 + 双面丝缎披风 + 红领结' },
    function buildVampireOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const blackSatinMat = new THREE.MeshStandardMaterial({
        color: 0x090a0e, roughness: 0.34, metalness: 0.08, side: THREE.DoubleSide
      });
      const crimsonSatinMat = new THREE.MeshStandardMaterial({
        color: 0x8e0812, roughness: 0.30, metalness: 0.14, side: THREE.DoubleSide
      });

      const vampBack = buildSkinnedShell(cat, {
        name: 'outfit_vampire_back',
        color: 0x0b0b0e, roughness: 0.38, metalness: 0.10, bumpScale: 0.0014,
        plushSmoothIters: 4,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (isFace) return false;
          if (db === 4 || db === 5 || db === 6 || db >= 19) return false;
          if (db >= 7 && db <= 18) return false;
          if (z < -0.178 || z > 0.365 || y < 0.165) return false;
          // 保留前胸自然敞开，背部和两肩全包裹不露背
          if (z > 0.24 && ny < 0.20) return false;
          return true;
        },
        offsetFn: function () { return 0.019; }
      });
      if (vampBack) { cat.catRoot.add(vampBack); rootMeshes.push(vampBack); }

      // 1. 德古拉双面丝缎大披风（外黑缎 + 内深红丝缎，挂 spine_mid）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const capeGrp = new THREE.Group();
        capeGrp.name = 'outfit_vampire_cape';
        capeGrp.position.set(0, 0.012, 0.012);

        const outerCape = new THREE.Mesh(buildDrapeMesh({
          segU: 46, segV: 14,
          frontOpen: true, frontGapRad: 0.50,
          rxTop: 0.105, rxBot: 0.235,
          rzFrontTop: 0.200, rzFrontBot: 0.285,
          rzBackTop: 0.150, rzBackBot: 0.285,
          yTop: 0.090, dropY: 0.212, dropPow: 1.0,
          pleatAmp: 0.012, pleatFreq: 10,
          frontLift: 0.02
        }), blackSatinMat);
        capeGrp.add(outerCape);

        const innerCape = new THREE.Mesh(buildDrapeMesh({
          segU: 46, segV: 14,
          frontOpen: true, frontGapRad: 0.50,
          rxTop: 0.101, rxBot: 0.228,
          rzFrontTop: 0.196, rzFrontBot: 0.280,
          rzBackTop: 0.146, rzBackBot: 0.278,
          yTop: 0.088, dropY: 0.209, dropPow: 1.0,
          pleatAmp: 0.012, pleatFreq: 10,
          frontLift: 0.02
        }), crimsonSatinMat);
        capeGrp.add(innerCape);

        spineMid.add(capeGrp);
        boneProps.push({ bone: spineMid, obj: capeGrp });
      }

      // 2. 标志性高耸外张蝙蝠大立领（内红丝缎 + 外黑丝缎 + 红色丝带结，挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const collarGrp = new THREE.Group();
        collarGrp.name = 'outfit_vampire_collar';

        // 构造绕颈后半圈并大幅向上向外绽放的吸血鬼高领（前面敞开，绝不遮脸！）
        const segU = 32, segV = 8;
        function buildHighCollarGeo(rOffset) {
          const pos = [], uvs = [], idx = [];
          for (let iv = 0; iv <= segV; iv++) {
            const v = iv / segV;
            // 从颈部 (v=0) 向上向外呈扇形戏剧化张开 (v=1)
            const r = 0.090 + v * 0.115 + rOffset;
            const y = 0.068 + v * 0.165;
            for (let iu = 0; iu <= segU; iu++) {
              const u = iu / segU;
              // 覆盖从左侧 (0.36π) 绕后脑 (π) 到右侧 (1.64π)
              const ang = 0.36 * Math.PI + u * (1.28 * Math.PI);
              // 顶部呈戏剧化的蝙蝠翼三尖轮廓
              const peak = (1 - Math.abs(Math.sin(u * Math.PI * 2))) * 0.024 * v;
              const x = Math.sin(ang) * r * (1.0 + v * 0.35);
              const z = 0.075 + Math.cos(ang) * r * 0.85 - v * 0.035;
              pos.push(x, y + peak, z);
              uvs.push(u, v);
            }
          }
          const st = segU + 1;
          for (let iv = 0; iv < segV; iv++) {
            for (let iu = 0; iu < segU; iu++) {
              const a = iv * st + iu, b = a + 1, c = a + st, d = c + 1;
              idx.push(a, c, b, b, c, d);
            }
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          g.setIndex(idx);
          g.computeVertexNormals();
          return g;
        }

        // 内层正红光泽丝缎立领
        collarGrp.add(new THREE.Mesh(buildHighCollarGeo(0.0), crimsonSatinMat));
        // 外层纯黑丝缎立领（略向外偏移 3mm，背面看是纯黑，正面看是鲜艳红里！）
        collarGrp.add(new THREE.Mesh(buildHighCollarGeo(0.004), blackSatinMat));

        // 颈前鲜红丝带系带 + 蝴蝶结
        const redBand = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.0085, 10, 28), crimsonSatinMat);
        redBand.position.set(0, 0.068, 0.085);
        redBand.rotation.x = Math.PI / 2 + 0.52;
        collarGrp.add(redBand);

        const bow = makeSolidBow(crimsonSatinMat, 1.05);
        bow.position.set(0, 0.018, 0.184);
        collarGrp.add(bow);

        chest.add(collarGrp);
        boneProps.push({ bone: chest, obj: collarGrp });
      }

      return { id: 'vampire', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 8. 🎀 黑白蕾丝女仆装 (maid)
  // =========================================================================
  CO.registerOutfit(
    { id: 'maid', name: '黑白蕾丝女仆装', icon: '🎀', desc: '双黑结白蕾丝发箍 + 蕾丝领黑领结 + 白围裙蓬蓬裙' },
    function buildMaidOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const maidSkirtTex = cachedTex('maid_skirt_tex', function (ctx, W, H) {
        ctx.fillStyle = '#0c0d11';
        ctx.fillRect(0, 0, W, H);
        // 裙摆底部宽白色蕾丝花边带
        ctx.fillStyle = '#faf8f6';
        ctx.fillRect(0, H * 0.80, W, H * 0.20);
        // 精致蕾丝镂空圆孔装饰
        ctx.fillStyle = '#d6d4dc';
        for (let x = 16; x < W; x += 32) {
          ctx.beginPath();
          ctx.arc(x, H * 0.86, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      const blackMat = new THREE.MeshStandardMaterial({
        color: 0x0c0d11, roughness: 0.46, metalness: 0.04, side: THREE.DoubleSide
      });
      const whiteLaceMat = new THREE.MeshStandardMaterial({
        color: 0xfbf9f7, roughness: 0.82, metalness: 0.0, side: THREE.DoubleSide
      });
      const skirtMat = new THREE.MeshStandardMaterial({
        map: maidSkirtTex, roughness: 0.48, metalness: 0.04, side: THREE.DoubleSide
      });

      // 1. 女仆黑裙上身贴合衣壳
      const bodice = buildSkinnedShell(cat, {
        name: 'outfit_maid_bodice',
        color: 0x0c0d11,
        roughness: 0.48,
        maskFn: torsoMask({ zMin: -0.175, zMax: 0.365, yMin: 0.145, frontSleeves: false }),
        offsetFn: function () { return 0.014; }
      });
      if (bodice) { cat.catRoot.add(bodice); rootMeshes.push(bodice); }

      // 2. 白色蕾丝荷叶领 + 黑色居中领结 + 泡泡短袖（白蕾丝袖口）+ 胸前纯白女仆小围裙（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const topGrp = new THREE.Group();
        topGrp.name = 'outfit_maid_top';

        // 白色大蕾丝荷叶领
        const laceCollar = buildRuffleRing(0.082, 0.088, 0.042, 0.0085, 22, 60, whiteLaceMat);
        laceCollar.position.set(0, 0.072, 0.082);
        laceCollar.rotation.x = 0.56;
        topGrp.add(laceCollar);

        // 胸前纯白蕾丝小围裙（倒梯形柔弧围兜 + 下摆蕾丝边）
        const apronShape = new THREE.Shape();
        apronShape.moveTo(-0.056, 0.042);
        apronShape.lineTo(0.056, 0.042);
        apronShape.quadraticCurveTo(0.068, -0.065, 0.044, -0.105);
        apronShape.quadraticCurveTo(0.0, -0.120, -0.044, -0.105);
        apronShape.quadraticCurveTo(-0.068, -0.065, -0.056, 0.042);
        const apron = new THREE.Mesh(new THREE.ShapeGeometry(apronShape, 18), whiteLaceMat);
        apron.position.set(0, -0.015, 0.188);
        apron.rotation.x = 0.08;
        topGrp.add(apron);

        // 领口正中黑色丝带小蝴蝶结
        const bow = makeSolidBow(blackMat, 0.88);
        bow.position.set(0, 0.018, 0.194);
        topGrp.add(bow);

        // 两侧黑色泡泡短袖 + 白蕾丝荷叶袖口
        [-1, 1].forEach(function (s) {
          const sl = new THREE.Group();
          sl.position.set(s * 0.095, -0.016, 0.032);
          sl.rotation.z = -s * 0.22;
          const puff = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 12), blackMat);
          puff.scale.set(0.95, 0.86, 1.02);
          sl.add(puff);
          const cuff = buildRuffleRing(0.034, 0.036, 0.018, 0.0055, 14, 28, whiteLaceMat);
          cuff.position.set(0, -0.036, 0.004);
          sl.add(cuff);
          topGrp.add(sl);
        });

        chest.add(topGrp);
        boneProps.push({ bone: chest, obj: topGrp });
      }

      // 3. 蓬松黑裙摆 + 宽白蕾丝荷叶裙边（挂 spine_mid）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const skirt = new THREE.Mesh(buildDrapeMesh({
          segU: 64, segV: 14,
          rxTop: 0.104, rxBot: 0.258,
          rzFrontTop: 0.142, rzFrontBot: 0.238,
          rzBackTop: 0.148, rzBackBot: 0.285,
          yTop: 0.060, dropY: 0.162, dropPow: 1.0,
          pleatAmp: 0.016, pleatFreq: 22,
          frontLift: 0.052
        }), skirtMat);
        skirt.name = 'outfit_maid_skirt';
        skirt.position.set(0, 0.018, -0.020);
        spineMid.add(skirt);
        boneProps.push({ bone: spineMid, obj: skirt });
      }

      // 4. 经典女仆白色荷叶蕾丝发箍 + 两侧双黑丝带蝴蝶结（挂 head）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const headband = new THREE.Group();
        headband.name = 'outfit_maid_headband';
        headband.position.set(0, 0.032, 0.012);
        headband.rotation.x = -0.18;

        // 黑色细发箍底拱
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(0.102, 0.006, 8, 28, Math.PI),
          blackMat
        );
        headband.add(arch);

        // 顶部一整排蓬松白色蕾丝荷叶花边（波浪拱形）
        for (let i = 0; i <= 14; i++) {
          const u = i / 14;
          const a = 0.14 * Math.PI + u * 0.72 * Math.PI;
          const frill = new THREE.Mesh(new THREE.SphereGeometry(0.020, 10, 8), whiteLaceMat);
          frill.scale.set(0.85, 1.15, 0.42);
          frill.position.set(Math.cos(a) * 0.114, Math.sin(a) * 0.114, 0.004);
          frill.rotation.z = a - Math.PI / 2;
          headband.add(frill);
        }

        // 发箍左右两侧可爱黑色小蝴蝶结（耳边垂坠）
        [-1, 1].forEach(function (s) {
          const sb = makeSolidBow(blackMat, 0.68);
          sb.position.set(s * 0.098, 0.048, 0.012);
          sb.rotation.z = -s * 0.45;
          sb.rotation.y = s * 0.35;
          headband.add(sb);
        });

        head.add(headband);
        boneProps.push({ bone: head, obj: headband });
      }

      return { id: 'maid', rootMeshes, boneProps, animParts };
    }
  );
})();
