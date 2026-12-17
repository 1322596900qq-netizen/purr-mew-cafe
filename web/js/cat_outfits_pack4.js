/**
 * ============================================================================
 *  猫猫换装扩展包 · 第四弹 (cat_outfits_pack4.js)
 * ============================================================================
 *  通过 window.CatOutfits.registerOutfit() 增量注册 5 套新衣服（全套共 31 套）：
 *  1. royal_king       👑 皇家国王套装（蓝宝石金皇冠 + 白貂皮黑点披肩红绒袍 + 红宝石金项链）
 *  2. toothless        🐉 无牙仔夜煞（纯黑绿眼龙耳兜帽 + 侧耳鳍 + 黑龙翼）
 *  3. light_fury       🤍 光煞白龙（奶白蓝眼龙耳兜帽 + 侧耳鳍 + 白龙翼）
 *  4. bat_spider       🦇 蜘蛛蝙蝠恶魔（顶蜘蛛南瓜巫师帽 + 橙黑毛球铃铛项圈 + 大黑蝙蝠翅）
 *  5. xmas_tree_hoodie 🎄 圣诞树鹿角卫衣（深棕鹿角白毛边红卫衣 + 背部立体圣诞树 + 圣诞屁股尾铃）
 */
(function () {
  'use strict';

  const CO = window.CatOutfits;
  if (!CO || !CO.registerOutfit || !CO.helpers) {
    console.warn('[CatOutfitsPack4] window.CatOutfits not ready');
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

  // r128 兼容胶囊几何体
  function makeCapsuleGeo(radius, length, radialSegs) {
    const segs = radialSegs || 12;
    const pts = [];
    const half = length * 0.5;
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const a = -Math.PI / 2 + (i / steps) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.max(0.0005, Math.cos(a) * radius), -half + Math.sin(a) * radius));
    }
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.max(0.0005, Math.cos(a) * radius), half + Math.sin(a) * radius));
    }
    return new THREE.LatheGeometry(pts, segs);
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
          const gap = cfg.frontGapRad != null ? cfg.frontGapRad : 0.44;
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
        const y = yBase + frontLift;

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

  function makeWingMesh(mat, scale) {
    const sc = scale || 1.0;
    const s = new THREE.Shape();
    s.moveTo(0, 0.015 * sc);
    s.quadraticCurveTo(0.08 * sc, 0.095 * sc, 0.21 * sc, 0.055 * sc);
    s.quadraticCurveTo(0.175 * sc, 0.005 * sc, 0.20 * sc, -0.055 * sc);
    s.quadraticCurveTo(0.145 * sc, -0.025 * sc, 0.125 * sc, -0.072 * sc);
    s.quadraticCurveTo(0.080 * sc, -0.032 * sc, 0.055 * sc, -0.068 * sc);
    s.quadraticCurveTo(0.025 * sc, -0.030 * sc, 0, -0.042 * sc);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.008 * sc, bevelEnabled: false });
    return new THREE.Mesh(g, mat);
  }

  // =========================================================================
  // 1. 👑 皇家国王套装 (royal_king)
  // =========================================================================
  CO.registerOutfit(
    { id: 'royal_king', name: '皇家国王套装', icon: '👑', desc: '蓝宝石帝国金皇冠 + 白貂皮黑点披肩红绒袍 + 红宝石链' },
    function buildRoyalKing(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const ermineTex = cachedTex('royal_ermine_fur', function (ctx, W, H) {
        ctx.fillStyle = '#f5f0e6';
        ctx.fillRect(0, 0, W, H);
        // 经典皇家白貂皮水滴形黑斑
        ctx.fillStyle = '#181414';
        for (let r = 0; r < 6; r++) {
          for (let c = 0; c < 8; c++) {
            const cx = ((c + (r % 2) * 0.5) / 8) * W;
            const cy = ((r + 0.5) / 6) * H;
            ctx.beginPath();
            ctx.ellipse(cx, cy, 8, 16, 0.12 * ((r + c) % 3 - 1), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });
      ermineTex.repeat.set(2, 1.5);

      const capeTex = cachedTex('royal_king_cape', function (ctx, W, H) {
        // 深红酒红丝绒披风主体
        ctx.fillStyle = '#6c0a12';
        ctx.fillRect(0, 0, W, H);
        // 底部与左右边缘宽白貂皮黑点毛边 + 金绣滚边
        ctx.fillStyle = '#d4a63a';
        ctx.fillRect(0, H * 0.78, W, H * 0.03);
        ctx.fillStyle = '#f5f0e6';
        ctx.fillRect(0, H * 0.81, W, H * 0.19);
        ctx.fillStyle = '#181414';
        for (let x = 22; x < W; x += 52) {
          ctx.beginPath();
          ctx.ellipse(x, H * 0.90, 7, 15, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      const tunicTex = cachedTex('royal_gold_tunic', function (ctx, W, H) {
        ctx.fillStyle = '#5a3a14';
        ctx.fillRect(0, 0, W, H);
        // 胸前大片华丽金绣织锦纹
        ctx.fillStyle = '#cfa036';
        ctx.fillRect(W * 0.36, 0, W * 0.28, H);
        ctx.strokeStyle = '#f8e08e';
        ctx.lineWidth = 4;
        ctx.strokeRect(W * 0.37, 8, W * 0.26, H - 16);
        for (let y = 32; y < H; y += 44) {
          ctx.beginPath();
          ctx.arc(W * 0.5, y, 14, 0, Math.PI * 2);
          ctx.stroke();
        }
      });

      const ermineMat = new THREE.MeshStandardMaterial({
        map: ermineTex, roughness: 0.94, bumpMap: getFabricBumpTexture(), bumpScale: 0.004
      });
      const capeMat = new THREE.MeshStandardMaterial({
        map: capeTex, emissive: 0x3a0206, emissiveIntensity: 0.24, roughness: 0.68, metalness: 0.04,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0026, side: THREE.DoubleSide
      });
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xf8cc42, emissive: 0x644208, emissiveIntensity: 0.36,
        roughness: 0.24, metalness: 0.54
      });
      const velvetRedMat = new THREE.MeshStandardMaterial({ color: 0xb80614, emissive: 0x3e0206, emissiveIntensity: 0.28, roughness: 0.72 });
      const sapphireMat = new THREE.MeshStandardMaterial({
        color: 0x1b52cc, emissive: 0x0a1e5c, emissiveIntensity: 0.38,
        roughness: 0.12, metalness: 0.22
      });
      const emeraldMat = new THREE.MeshStandardMaterial({
        color: 0x149050, emissive: 0x083820, emissiveIntensity: 0.32,
        roughness: 0.14, metalness: 0.20
      });
      const rubyMat = new THREE.MeshStandardMaterial({
        color: 0xd8102e, emissive: 0x600412, emissiveIntensity: 0.44,
        roughness: 0.12, metalness: 0.22
      });
      const pearlMat = new THREE.MeshStandardMaterial({ color: 0xfffcf6, roughness: 0.15, metalness: 0.15 });

      // 1. 皇家金绣宫廷内衣
      const tunic = buildSkinnedShell(cat, {
        name: 'outfit_king_tunic',
        map: tunicTex,
        fixSeamV: true,
        roughness: 0.48,
        metalness: 0.35,
        maskFn: torsoMask({ zMin: -0.10, zMax: 0.380, yMin: 0.150, frontSleeves: true, sleeveMinY: 0.165 }),
        offsetFn: function () { return 0.015; }
      });
      if (tunic) { cat.catRoot.add(tunic); rootMeshes.push(tunic); }

      const kingCapeBack = buildSkinnedShell(cat, {
        name: 'outfit_king_cape_back',
        color: 0xc40818, emissive: 0x480208, emissiveIntensity: 0.30, roughness: 0.72, metalness: 0.04, bumpScale: 0.0028,
        plushSmoothIters: 4,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (isFace) return false;
          if (db === 4 || db === 5 || db === 6 || db >= 19) return false;
          if (db >= 7 && db <= 18) return false;
          if (z < -0.178 || z > 0.365 || y < 0.165) return false;
          // 保留前胸自然敞开，背部和两肩全包裹不露背
          if (z > 0.2 && ny < 0.20) return false;
          return true;
        },
        offsetFn: function () { return 0.019; }
      });
      if (kingCapeBack) { cat.catRoot.add(kingCapeBack); rootMeshes.push(kingCapeBack); }

      // 2. 酒红丝绒白貂皮大披风（挂 spine_mid）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const cape = new THREE.Mesh(buildDrapeMesh({
          segU: 46, segV: 14,
          frontOpen: true, frontGapRad: 0.56,
          rxTop: 0.108, rxBot: 0.255,
          rzFrontTop: 0.205, rzFrontBot: 0.295,
          rzBackTop: 0.152, rzBackBot: 0.298,
          yTop: 0.092, dropY: 0.214, dropPow: 1.0,
          pleatAmp: 0.014, pleatFreq: 10,
          frontLift: 0.02
        }), capeMat);
        cape.name = 'outfit_king_cape';
        cape.position.set(0, 0.010, 0.010);
        spineMid.add(cape);
        boneProps.push({ bone: spineMid, obj: cape });
      }

      // 3. 奢华蓬松白貂皮大圆披肩 + 红宝石金链（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const neckGrp = new THREE.Group();
        neckGrp.name = 'outfit_king_ermine_collar';

        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.036, 16, 36), ermineMat);
        collar.position.set(0, 0.068, 0.088);
        collar.rotation.x = Math.PI / 2 + 0.52;
        collar.scale.set(1.10, 1.06, 0.78);
        neckGrp.add(collar);

        // 贴在白貂皮披肩正外侧的 V 形黄金珠链 + 醒目大红宝石吊坠（绝不被毛领遮挡！）
        [-1, 1].forEach(function (side) {
          const chainCurve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(side * 0.108, 0.095, 0.150),
            new THREE.Vector3(side * 0.062, 0.052, 0.212),
            new THREE.Vector3(0, 0.018, 0.228)
          );
          const chainMesh = new THREE.Mesh(new THREE.TubeGeometry(chainCurve, 14, 0.0052, 8, false), goldMat);
          neckGrp.add(chainMesh);
          for (let k = 1; k <= 5; k++) {
            const pt = chainCurve.getPoint(k / 6);
            const b = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 8, 8), (k % 2 === 0) ? pearlMat : goldMat);
            b.position.copy(pt);
            neckGrp.add(b);
          }
        });

        // 胸口中央硕大巴洛克金框红宝石吊坠 + 底部金十字垂饰
        const medallion = new THREE.Group();
        medallion.position.set(0, 0.006, 0.232);
        medallion.rotation.x = 0.26;
        const bezel = new THREE.Mesh(new THREE.SphereGeometry(0.032, 18, 16), goldMat);
        bezel.scale.set(0.96, 1.24, 0.34);
        medallion.add(bezel);
        const ruby = new THREE.Mesh(new THREE.SphereGeometry(0.023, 16, 14), rubyMat);
        ruby.scale.set(0.92, 1.24, 0.44);
        ruby.position.z = 0.007;
        medallion.add(ruby);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const gp = new THREE.Mesh(new THREE.SphereGeometry(0.0046, 8, 8), (i % 3 === 0) ? pearlMat : goldMat);
          gp.position.set(Math.cos(a) * 0.030, Math.sin(a) * 0.038, 0.004);
          medallion.add(gp);
        }
        const dropV = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.026, 0.006), goldMat);
        dropV.position.set(0, -0.048, 0.002);
        medallion.add(dropV);
        const dropH = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.008, 0.006), goldMat);
        dropH.position.set(0, -0.045, 0.002);
        medallion.add(dropH);
        neckGrp.add(medallion);

        chest.add(neckGrp);
        boneProps.push({ bone: chest, obj: neckGrp });
      }

      // 4. 欧式镂空黄金帝国大皇冠（闪耀黄金冠圈 + 8 道珍珠金拱 + 鸢尾花饰 + 蓝宝石主石，红绒帽芯紧凑内嵌）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const crown = new THREE.Group();
        crown.name = 'outfit_king_crown';
        crown.position.set(0, 0.092, 0.010);
        crown.rotation.x = -0.06;

        const baseBand = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.064, 0.024, 32), goldMat);
        crown.add(baseBand);
        [-0.011, 0.011].forEach(function (ry, idx) {
          const rim = new THREE.Mesh(new THREE.TorusGeometry(idx === 0 ? 0.065 : 0.072, 0.0036, 8, 32), goldMat);
          rim.rotation.x = Math.PI / 2;
          rim.position.y = ry;
          crown.add(rim);
        });
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const isGem = (i % 2 === 0);
          const gMat = isGem ? ((i % 4 === 0) ? sapphireMat : emeraldMat) : pearlMat;
          const gMesh = new THREE.Mesh(new THREE.SphereGeometry(isGem ? 0.0068 : 0.0040, 10, 8), gMat);
          if (isGem) gMesh.scale.set(1.25, 0.85, 0.60);
          gMesh.position.set(Math.sin(a) * 0.070, 0.0, Math.cos(a) * 0.070);
          gMesh.rotation.y = a;
          crown.add(gMesh);
        }

        // 内嵌紧凑深红丝绒帽芯（绝不鼓出成红球）
        const innerCap = new THREE.Mesh(
          new THREE.SphereGeometry(0.048, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
          velvetRedMat
        );
        innerCap.scale.set(1.0, 0.82, 1.0);
        innerCap.position.y = 0.010;
        crown.add(innerCap);

        // 8 道外弧黄金镂空冠拱 + 密排白珍珠 + 鸢尾花尖饰
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const archCurve = new THREE.CubicBezierCurve3(
            new THREE.Vector3(Math.sin(a) * 0.071, 0.011, Math.cos(a) * 0.071),
            new THREE.Vector3(Math.sin(a) * 0.094, 0.058, Math.cos(a) * 0.094),
            new THREE.Vector3(Math.sin(a) * 0.044, 0.088, Math.cos(a) * 0.044),
            new THREE.Vector3(0, 0.076, 0)
          );
          const archMesh = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 14, 0.0044, 8, false), goldMat);
          crown.add(archMesh);
          for (let k = 1; k <= 5; k++) {
            const pt = archCurve.getPoint(k / 6.2);
            const pr = new THREE.Mesh(new THREE.SphereGeometry(0.0040, 8, 8), pearlMat);
            pr.position.set(pt.x * 1.04, pt.y + 0.003, pt.z * 1.04);
            crown.add(pr);
          }
          const midA = a + Math.PI / 8;
          const fleur = new THREE.Mesh(new THREE.ConeGeometry(0.0085, 0.022, 6), goldMat);
          fleur.position.set(Math.sin(midA) * 0.074, 0.022, Math.cos(midA) * 0.074);
          crown.add(fleur);
        }

        // 正面硕大黄金雕花边框蓝宝石主石
        const frontFrame = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 14), goldMat);
        frontFrame.scale.set(0.88, 1.24, 0.40);
        frontFrame.position.set(0, 0.044, 0.078);
        crown.add(frontFrame);
        const mainGem = new THREE.Mesh(new THREE.SphereGeometry(0.017, 14, 12), sapphireMat);
        mainGem.scale.set(0.84, 1.26, 0.52);
        mainGem.position.set(0, 0.044, 0.085);
        crown.add(mainGem);

        // 冠顶黄金圣球 + 嵌蓝宝石鸢尾金十字顶饰
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), goldMat);
        orb.position.y = 0.082;
        crown.add(orb);
        const topV = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.032, 0.007), goldMat);
        topV.position.y = 0.106;
        crown.add(topV);
        const topH = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.007, 0.007), goldMat);
        topH.position.y = 0.109;
        crown.add(topH);
        const topGem = new THREE.Mesh(new THREE.SphereGeometry(0.0082, 10, 8), sapphireMat);
        topGem.scale.set(1.0, 1.15, 0.65);
        topGem.position.set(0, 0.109, 0.005);
        crown.add(topGem);

        head.add(crown);
        boneProps.push({ bone: head, obj: crown });
      }

      return { id: 'royal_king', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 2 & 3. 🐉 无牙仔夜煞 (toothless) & 🤍 光煞白龙 (light_fury) 共用构建器
  // =========================================================================
  function registerDragonFury(cfg) {
    CO.registerOutfit(
      { id: cfg.id, name: cfg.name, icon: cfg.icon, desc: cfg.desc },
      function buildDragonOutfit(cat) {
        const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };
        const isNight = !!cfg.extraFins;

        const bodyMat = new THREE.MeshStandardMaterial({
          color: cfg.bodyColor, roughness: 0.90, metalness: 0.02,
          bumpMap: getFabricBumpTexture(), bumpScale: 0.0030, side: THREE.DoubleSide
        });
        const irisMat = new THREE.MeshStandardMaterial({
          color: cfg.eyeColor, roughness: 0.42, metalness: 0.02,
          emissive: cfg.eyeColor, emissiveIntensity: 0.12
        });
        const pupilMat = new THREE.MeshStandardMaterial({
          color: isNight ? 0x0b0b10 : 0x161a22, roughness: 0.30
        });
        const nostrilMat = new THREE.MeshStandardMaterial({
          color: isNight ? 0x050508 : 0x2a2420, roughness: 0.72
        });

        // 1+2. 一体化无缝连帽绒衣外壳（把马甲与兜帽合并为同一蒙皮网格，彻底杜绝胸颈交界三角断裂导致的“下巴横条露毛”！）
        const onesie = buildSkinnedShell(cat, {
          name: 'outfit_' + cfg.id + '_onesie',
          color: cfg.bodyColor,
          roughness: 0.90,
          bumpScale: 0.0030,
          plushSmoothIters: 5,
          maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
            // 排除四肢与尾巴
            if (db >= 7 && db <= 18) return false;
            if (db >= 19) return false;
            // 仅在真正面部区域开椭圆窗口，下巴与喉咙毛区完全包裹！
            if (db === 4 || db === 5 || db === 6 || isFace) {
              if (isFace && y > 0.342) return false;
              const dx = x / 0.090;
              const dy = (y - 0.404) / 0.054;
              if (z > 0.358 && (dx * dx + dy * dy) < 1.0) return false;
              return true;
            }
            // 躯干与脖颈一体连续包裹
            if (db === 3) return true;
            if (z < -0.165 || y < 0.145) return false;
            return true;
          },
          offsetFn: function (v, x, y, z) {
            // 喉咙与胸口绒毛较蓬松处略加厚，杜绝穿模露毛
            if (z > 0.22 && y > 0.24 && y < 0.365) return 0.026;
            return 0.021;
          }
        });
        if (onesie) { cat.catRoot.add(onesie); rootMeshes.push(onesie); }

        // 2b. 下巴下方自然翻折的柔软连帽领口（还原原图卫衣领口平滑包住下巴的质感）
        const chest = cat.boneMap && cat.boneMap.spine_chest;
        if (chest) {
          const cowl = new THREE.Mesh(new THREE.TorusGeometry(0.106, 0.024, 12, 32), bodyMat);
          cowl.name = 'outfit_' + cfg.id + '_cowl';
          cowl.position.set(0, 0.068, 0.088);
          cowl.rotation.x = Math.PI / 2 + 0.50;
          cowl.scale.set(1.04, 1.04, 0.80);
          chest.add(cowl);
          boneProps.push({ bone: chest, obj: cowl });
        }

        // 辅助：创建弯月牙弧形龙耳（外弧饱满、内弧凹弯收尖，绝非直立兔耳！）
        function makePlushDragonEar(isNightEar) {
          const sh = new THREE.Shape();
          if (isNightEar) {
            // 无牙仔：标志性向内弯曲的月牙龙角耳（外侧大弯弧向外展开再向内回勾，内侧明显月牙凹弧）
            sh.moveTo(-0.022, 0.0);
            sh.bezierCurveTo(-0.016, 0.036, -0.028, 0.066, -0.044, 0.088);
            sh.bezierCurveTo(-0.048, 0.098, -0.032, 0.104, -0.014, 0.092);
            sh.bezierCurveTo(0.024, 0.068, 0.038, 0.030, 0.026, 0.0);
            sh.closePath();
          } else {
            // 光煞：优雅微弯的月牙龙耳鳍（外掠柔弧、顶部圆润渐收微弯，灵动龙耳而非兔耳）
            sh.moveTo(-0.022, 0.0);
            sh.bezierCurveTo(-0.018, 0.034, -0.008, 0.066, 0.012, 0.088);
            sh.bezierCurveTo(0.026, 0.098, 0.042, 0.092, 0.044, 0.074);
            sh.bezierCurveTo(0.046, 0.044, 0.036, 0.016, 0.022, 0.0);
            sh.closePath();
          }
          const g = new THREE.ExtrudeGeometry(sh, {
            depth: 0.010,
            bevelEnabled: true,
            bevelThickness: 0.010,
            bevelSize: 0.009,
            bevelSegments: 5
          });
          g.translate(0, 0, -0.005);
          return new THREE.Mesh(g, bodyMat);
        }

        // 辅助：高精 Canvas 绘制贴合球面的刺绣布贴龙眼（严格还原原图比例、瞳孔留白与曲面贴合）
        function getDragonEyeTex(isNightEye) {
          const key = isNightEye ? 'dragon_eye_tex_toothless_v3' : 'dragon_eye_tex_lightfury_v4';
          return cachedTex(key, function (ctx, W, H) {
            ctx.clearRect(0, 0, W, H);
            const cx = W * 0.5, cy = H * 0.5;
            if (isNightEye) {
              // 无牙仔：偏横宽圆润斜杏仁绿眼（外圆润、内下微收弧，绝无平底）
              ctx.save();
              ctx.translate(cx, cy);
              ctx.beginPath();
              ctx.moveTo(-W * 0.42, H * 0.08);
              ctx.bezierCurveTo(-W * 0.42, -H * 0.34, W * 0.14, -H * 0.42, W * 0.38, -H * 0.08);
              ctx.bezierCurveTo(W * 0.46, H * 0.12, W * 0.30, H * 0.34, W * 0.02, H * 0.34);
              ctx.bezierCurveTo(-W * 0.28, H * 0.34, -W * 0.42, H * 0.24, -W * 0.42, H * 0.08);
              ctx.closePath();
              ctx.fillStyle = '#9cd938';
              ctx.fill();
              ctx.clip();

              // 大号圆润竖椭圆黑瞳孔：上下贴近绿眼边缘、略偏内侧（右为内侧）形成外宽内窄新月绿眼白
              ctx.beginPath();
              ctx.ellipse(W * 0.06, H * 0.02, W * 0.19, H * 0.34, -0.08, 0, Math.PI * 2);
              ctx.fillStyle = '#0c0d11';
              ctx.fill();
              ctx.restore();
            } else {
              // 光煞：整圈圆滑饱满的冰蓝斜椭圆布贴（无任何切平底边）
              ctx.save();
              ctx.translate(cx, cy);
              ctx.beginPath();
              ctx.ellipse(0, 0, W * 0.41, H * 0.34, -0.10, 0, Math.PI * 2);
              ctx.fillStyle = '#6db6ea';
              ctx.fill();
              ctx.strokeStyle = '#509ad6';
              ctx.lineWidth = 6;
              ctx.stroke();

              // 圆润偏内黑瞳孔：四周（含底部）均被完整冰蓝色眼白圈柔和包裹
              ctx.beginPath();
              ctx.ellipse(W * 0.07, H * 0.03, W * 0.18, H * 0.21, -0.06, 0, Math.PI * 2);
              ctx.fillStyle = '#181e28';
              ctx.fill();
              ctx.restore();
            }
          });
        }

        // 创建严格贴合帽顶圆弧曲面的球面布贴眼（3/4 侧面零翘边！）
        function makeCurvedEyeDecal(side, isNightEye) {
          const tex = getDragonEyeTex(isNightEye);
          const mat = new THREE.MeshStandardMaterial({
            map: tex,
            transparent: true,
            alphaTest: 0.15,
            roughness: 0.82,
            metalness: 0.0,
            side: THREE.DoubleSide
          });
          // 截取一段与帽顶同曲率的球面片，自动顺着龙头弧度弯曲
          const wAng = isNightEye ? 0.66 : 0.64;
          const hAng = isNightEye ? 0.50 : 0.52;
          const geo = new THREE.SphereGeometry(
            0.1235, 18, 14,
            Math.PI * 0.5 - wAng * 0.5, wAng,
            Math.PI * 0.5 - hAng * 0.5, hAng
          );
          const mesh = new THREE.Mesh(geo, mat);
          // 贴图中右侧 (+X) 为内侧（近鼻梁）；对右眼 (side=+1) 做 X 镜像使瞳孔对称偏向鼻梁
          if (side > 0) mesh.scale.x = -1;
          return mesh;
        }

        // 3. 紧贴圆润毛绒龙头兜帽穹顶 + 宽间距贴弧布贴眼 + 宽圆耳 + 侧耳鳍 + 鼻孔
        const head = cat.boneMap && cat.boneMap.head;
        if (head) {
          const dHead = new THREE.Group();
          dHead.name = 'outfit_' + cfg.id + '_head';

          // 3a. 圆润自然高度的充棉帽顶（紧包眉心上方，不再高耸突兀）
          const plushCrown = new THREE.Mesh(
            new THREE.SphereGeometry(0.118, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.58),
            bodyMat
          );
          plushCrown.scale.set(1.04, 0.86, 1.04);
          plushCrown.position.set(0, 0.044, 0.002);
          plushCrown.rotation.x = 0.06;
          dHead.add(plushCrown);

          // 柔和微前探的龙吻前额（刚好护在猫眉上方）
          const plushBrow = new THREE.Mesh(new THREE.SphereGeometry(0.088, 20, 14), bodyMat);
          plushBrow.scale.set(1.12, 0.36, 0.72);
          plushBrow.position.set(0, 0.074, 0.056);
          plushBrow.rotation.x = 0.16;
          dHead.add(plushBrow);

          [-1, 1].forEach(function (s) {
            // 宽圆润毛绒龙耳（无牙仔微内弯圆钝耳，光煞外倾宽圆耳）
            const ear = makePlushDragonEar(isNight);
            if (s < 0) ear.scale.x = -1;
            ear.position.set(s * 0.064, 0.106, 0.006);
            ear.rotation.z = -s * (isNight ? 0.12 : 0.22);
            ear.rotation.x = -0.06;
            dHead.add(ear);

            // 两侧短圆毛绒耳鳍
            const fin1 = new THREE.Mesh(makeCapsuleGeo(0.014, 0.026, 10), bodyMat);
            fin1.position.set(s * 0.118, 0.076, 0.008);
            fin1.rotation.z = -s * 1.08;
            dHead.add(fin1);

            if (isNight) {
              const fin2 = new THREE.Mesh(makeCapsuleGeo(0.011, 0.020, 8), bodyMat);
              fin2.position.set(s * 0.116, 0.052, 0.012);
              fin2.rotation.z = -s * 1.36;
              dHead.add(fin2);
            }

            // 宽间距、贴合球面的刺绣布贴龙眼（分列前额左右外侧 ±33°，中间留出宽阔鼻梁！）
            const eyeWrap = new THREE.Group();
            eyeWrap.position.set(0, 0.044, 0.002);
            eyeWrap.scale.set(1.04, 0.86, 1.04);
            const eyeDecal = makeCurvedEyeDecal(s, isNight);
            eyeDecal.rotation.order = 'YXZ';
            eyeDecal.rotation.y = s * 0.56;     // ±32° 宽间距分列两侧
            eyeDecal.rotation.x = -0.34;        // 顺着前额弧面微微向上仰
            eyeDecal.rotation.z = -s * (isNight ? 0.14 : 0.08);
            eyeWrap.add(eyeDecal);
            dHead.add(eyeWrap);

            // 鼻梁下方两道精致小龙鼻孔
            const nos = new THREE.Mesh(new THREE.SphereGeometry(0.0040, 8, 6), nostrilMat);
            nos.scale.set(1.6, 0.55, 0.50);
            nos.position.set(s * 0.020, 0.066, 0.120);
            nos.rotation.z = s * 0.42;
            dHead.add(nos);
          });

          // 无牙仔头顶正中两颗圆润小肉棘
          if (isNight) {
            [-0.018, 0.018].forEach(function (x) {
              const sp = new THREE.Mesh(makeCapsuleGeo(0.009, 0.014, 8), bodyMat);
              sp.position.set(x, 0.136, 0.006);
              dHead.add(sp);
            });
          }

          head.add(dHead);
          boneProps.push({ bone: head, obj: dHead });
        }

        // 4. 背部一对可爱小龙翼（可随走路轻轻扇动！）
        const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
        if (spineMid) {
          const wingsGrp = new THREE.Group();
          wingsGrp.name = 'outfit_' + cfg.id + '_wings';
          [-1, 1].forEach(function (s) {
            const pivot = new THREE.Group();
            pivot.position.set(s * 0.072, 0.095, 0.045);
            pivot.rotation.y = s * 0.25;
            const wm = makeWingMesh(bodyMat, 0.95);
            if (s < 0) wm.scale.x = -1;
            pivot.add(wm);
            wingsGrp.add(pivot);
            animParts.wings.push({ pivot: pivot, side: s, baseRotZ: s * 0.18 });
          });
          spineMid.add(wingsGrp);
          boneProps.push({ bone: spineMid, obj: wingsGrp });
        }

        return { id: cfg.id, rootMeshes, boneProps, animParts };
      }
    );
  }

  registerDragonFury({
    id: 'toothless',
    name: '无牙仔夜煞',
    icon: '🐉',
    desc: '纯黑大绿眼龙耳兜帽 + 侧耳鳍 + 扇动黑龙翼',
    bodyColor: 0x121318,
    eyeColor: 0x90d62a,
    extraFins: true
  });

  registerDragonFury({
    id: 'light_fury',
    name: '光煞白龙',
    icon: '🤍',
    desc: '奶白大蓝眼龙耳兜帽 + 侧耳鳍 + 扇动白龙翼',
    bodyColor: 0xf4eee2,
    eyeColor: 0x7ec0ec,
    extraFins: false
  });

  // =========================================================================
  // 4. 🦇 蜘蛛蝙蝠恶魔 (bat_spider)
  // =========================================================================
  CO.registerOutfit(
    { id: 'bat_spider', name: '蜘蛛蝙蝠恶魔', icon: '🦇', desc: '顶蜘蛛南瓜黑帽 + 橙黑毛球铃铛项圈 + 宽大黑蝙蝠翅' },
    function buildBatSpider(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const blackMat = new THREE.MeshStandardMaterial({ color: 0x101014, roughness: 0.86, side: THREE.DoubleSide });
      const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf06812, roughness: 0.78, side: THREE.DoubleSide });
      const orangeBellMat = new THREE.MeshStandardMaterial({ color: 0xf26c14, roughness: 0.22, metalness: 0.72 });

      // 1. 黑巫师帽 + 橙色笑脸南瓜贴片 + 帽顶立体小橙蜘蛛（挂 head）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const hat = new THREE.Group();
        hat.name = 'outfit_bat_spider_hat';
        hat.position.set(0, 0.095, -0.002);
        hat.rotation.x = -0.08;

        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.160, 0.008, 30), blackMat);
        hat.add(brim);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.190, 26), blackMat);
        cone.position.y = 0.095;
        hat.add(cone);

        // 正面立体瓣状万圣节南瓜（带南瓜蒂 + 经典锯齿笑脸镂空雕花贴布，绝不再像普通表情圆盘！）
        const pumpkinTex = cachedTex('bat_hat_jackolantern_v2', function (ctx, W, H) {
          ctx.clearRect(0, 0, W, H);
          const cx = W * 0.5, cy = H * 0.54;
          // 南瓜蒂
          ctx.fillStyle = '#e86614';
          ctx.beginPath();
          ctx.moveTo(cx - 14, cy - 82);
          ctx.quadraticCurveTo(cx - 8, cy - 118, cx + 10, cy - 116);
          ctx.lineTo(cx + 18, cy - 102);
          ctx.quadraticCurveTo(cx + 6, cy - 92, cx + 12, cy - 80);
          ctx.closePath();
          ctx.fill();
          // 经典五瓣南瓜轮廓
          ctx.fillStyle = '#f26e16';
          ctx.beginPath();
          ctx.ellipse(cx - 46, cy + 4, 48, 72, -0.14, 0, Math.PI * 2);
          ctx.ellipse(cx + 46, cy + 4, 48, 72, 0.14, 0, Math.PI * 2);
          ctx.ellipse(cx, cy + 4, 56, 78, 0, 0, Math.PI * 2);
          ctx.fill();
          // 黑色镂空三角南瓜眼
          ctx.fillStyle = '#111116';
          ctx.beginPath();
          ctx.moveTo(cx - 48, cy - 6); ctx.lineTo(cx - 26, cy - 42); ctx.lineTo(cx - 10, cy - 6); ctx.closePath();
          ctx.moveTo(cx + 10, cy - 6); ctx.lineTo(cx + 26, cy - 42); ctx.lineTo(cx + 48, cy - 6); ctx.closePath();
          ctx.fill();
          // 黑色倒三角南瓜鼻
          ctx.beginPath();
          ctx.moveTo(cx - 10, cy + 12); ctx.lineTo(cx + 10, cy + 12); ctx.lineTo(cx, cy - 6); ctx.closePath();
          ctx.fill();
          // 经典万圣锯齿缺牙大笑嘴
          ctx.beginPath();
          ctx.moveTo(cx - 60, cy + 18);
          ctx.quadraticCurveTo(cx, cy + 78, cx + 60, cy + 18);
          ctx.lineTo(cx + 40, cy + 32);
          ctx.lineTo(cx + 28, cy + 18);
          ctx.lineTo(cx + 18, cy + 36);
          ctx.lineTo(cx - 18, cy + 36);
          ctx.lineTo(cx - 28, cy + 18);
          ctx.lineTo(cx - 40, cy + 32);
          ctx.closePath();
          ctx.fill();
        });
        const pumpkinPatchMat = new THREE.MeshStandardMaterial({
          map: pumpkinTex, transparent: true, alphaTest: 0.15, roughness: 0.78, side: THREE.DoubleSide
        });
        const pPatch = new THREE.Mesh(new THREE.PlaneGeometry(0.118, 0.118), pumpkinPatchMat);
        pPatch.position.set(0, 0.064, 0.072);
        pPatch.rotation.x = -0.39;
        hat.add(pPatch);

        // 帽顶逼真 8 条弯曲折角腿立体橙色毛毡大蜘蛛（趴在尖帽顶，还原参考图！）
        const spider = new THREE.Group();
        spider.position.set(0, 0.174, 0.014);
        spider.scale.setScalar(1.32);
        spider.rotation.x = 0.24;
        // 蜘蛛圆润腹部 + 较小头胸部 + 双黑豆眼
        const spAbdomen = new THREE.Mesh(new THREE.SphereGeometry(0.017, 14, 12), orangeMat);
        spAbdomen.scale.set(0.95, 1.12, 0.72);
        spAbdomen.position.set(0, 0.012, 0);
        spider.add(spAbdomen);
        const spHead = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 10), orangeMat);
        spHead.position.set(0, -0.008, 0.004);
        spider.add(spHead);
        [-1, 1].forEach(function (s) {
          const se = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 6, 6), blackMat);
          se.position.set(s * 0.0045, -0.012, 0.013);
          spider.add(se);
          // 每侧 4 条折弯弧形蜘蛛腿（QuadraticBezierCurve3 弯曲关节，绝非直棍！）
          const legSpecs = [
            { y0: -0.004, mid: [0.026, 0.022, 0.008], end: [0.044, 0.036, -0.002] },
            { y0:  0.000, mid: [0.032, 0.012, 0.008], end: [0.052, 0.010, -0.004] },
            { y0:  0.004, mid: [0.030, -0.004, 0.006], end: [0.048, -0.016, -0.006] },
            { y0:  0.008, mid: [0.024, -0.016, 0.004], end: [0.034, -0.034, -0.008] }
          ];
          legSpecs.forEach(function (ls) {
            const curve = new THREE.QuadraticBezierCurve3(
              new THREE.Vector3(s * 0.009, ls.y0, 0.002),
              new THREE.Vector3(s * ls.mid[0], ls.mid[1], ls.mid[2]),
              new THREE.Vector3(s * ls.end[0], ls.end[1], ls.end[2])
            );
            const legMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0026, 6, false), orangeMat);
            spider.add(legMesh);
          });
        });
        hat.add(spider);

        head.add(hat);
        boneProps.push({ bone: head, obj: hat });
      }

      // 2. 橙黑相间毛绒球串项圈 + 前胸橙色金属小铃铛（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const collar = new THREE.Group();
        collar.name = 'outfit_bat_pom_collar';
        collar.position.set(0, 0.086, 0.096);
        collar.rotation.x = 0.48;

        const count = 16;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          const pom = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), (i % 2 === 0) ? orangeMat : blackMat);
          pom.position.set(Math.sin(a) * 0.112, 0, Math.cos(a) * 0.118);
          collar.add(pom);
        }

        // 正前下方橙色金属小铃铛
        const bellPivot = new THREE.Group();
        bellPivot.position.set(0, -0.018, 0.132);
        const bell = new THREE.Mesh(new THREE.SphereGeometry(0.015, 14, 12), orangeBellMat);
        bell.position.y = -0.014;
        bellPivot.add(bell);
        collar.add(bellPivot);

        chest.add(collar);
        boneProps.push({ bone: chest, obj: collar });
        animParts.swingers.push({ pivot: bellPivot, axis: 'z', base: 0, phase: 0.2 });
      }

      // 3. 超宽大黑色锯齿恶魔蝙蝠翅膀（挂 spine_mid，走路优雅扇动！）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const wingsGrp = new THREE.Group();
        wingsGrp.name = 'outfit_bat_big_wings';
        [-1, 1].forEach(function (s) {
          const pivot = new THREE.Group();
          pivot.position.set(s * 0.088, 0.086, 0.075);
          pivot.rotation.y = s * 0.08;
          const wm = makeWingMesh(blackMat, 1.48);
          if (s < 0) wm.scale.x = -1;
          pivot.add(wm);
          wingsGrp.add(pivot);
          animParts.wings.push({ pivot: pivot, side: s, baseRotZ: s * 0.12 });
        });
        spineMid.add(wingsGrp);
        boneProps.push({ bone: spineMid, obj: wingsGrp });
      }

      return { id: 'bat_spider', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 5. 🎄 圣诞树鹿角卫衣 (xmas_tree_hoodie) + 圣诞屁股尾铃
  // =========================================================================
  CO.registerOutfit(
    { id: 'xmas_tree_hoodie', name: '圣诞树鹿角卫衣', icon: '🎄', desc: '深棕鹿角白毛边红卫衣 + 背部立体圣诞树 + 圣诞尾铃' },
    function buildXmasTreeHoodie(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const hoodieTex = cachedTex('xmas_tree_hoodie_tex', function (ctx, W, H) {
        // 温暖圣诞大红绒面卫衣底（避免 V 轴误涂脊背，后摆在 U 低端绘白毛边）
        ctx.fillStyle = '#d40816';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#faf8f5';
        ctx.fillRect(0, 0, W * 0.12, H);
      });

      const redVelvetMat = new THREE.MeshStandardMaterial({
        color: 0xd40816, emissive: 0x4a0206, emissiveIntensity: 0.30, roughness: 0.76, metalness: 0.02,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0034
      });
      const furWhiteMat = new THREE.MeshStandardMaterial({
        color: 0xfaf8f5, roughness: 0.96, bumpMap: getFabricBumpTexture(), bumpScale: 0.0042
      });
      const antlerMat = new THREE.MeshStandardMaterial({
        color: 0x4a2414, roughness: 0.90, bumpMap: getFabricBumpTexture(), bumpScale: 0.0034
      });
      const treeGreenMat = new THREE.MeshStandardMaterial({ color: 0x165e2a, roughness: 0.88, side: THREE.DoubleSide });
      const goldStarMat = new THREE.MeshStandardMaterial({ color: 0xf4c63c, roughness: 0.24, metalness: 0.78 });
      const silverPatchMat = new THREE.MeshStandardMaterial({ color: 0xe6e8ee, roughness: 0.42, metalness: 0.35 });

      // 1. 红绒卫衣主体（含前短袖 + 白毛底边）
      const body = buildSkinnedShell(cat, {
        name: 'outfit_xmas_hoodie_body',
        map: hoodieTex,
        fixSeamV: true,
        emissive: 0x460206, emissiveIntensity: 0.28,
        roughness: 0.76,
        bumpScale: 0.0034,
        plushSmoothIters: 4,
        maskFn: torsoMask({ zMin: -0.155, zMax: 0.390, yMin: 0.135, frontSleeves: true, sleeveMinY: 0.145 }),
        offsetFn: function () { return 0.018; }
      });
      if (body) { cat.catRoot.add(body); rootMeshes.push(body); }

      // 2. 红绒连帽（贴合头颈，露出圆脸）
      const hood = buildSkinnedShell(cat, {
        name: 'outfit_xmas_hoodie_hood',
        color: 0xd40816,
        emissive: 0x460206, emissiveIntensity: 0.28,
        roughness: 0.76,
        bumpScale: 0.0034,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (isFace) return false;
          if (db === 4 || db === 5 || db === 6) {
            if (z > 0.365 && Math.abs(x) < 0.090 && y > 0.334 && y < 0.452) return false;
            return true;
          }
          if (db === 3 && z < 0.345) return true;
          return false;
        },
        offsetFn: function () { return 0.021; }
      });
      if (hood) { cat.catRoot.add(hood); rootMeshes.push(hood); }

      // 3. 兜帽雪白毛绒脸圈 + 深巧克力棕毛绒鹿角（挂 head）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const hGrp = new THREE.Group();
        hGrp.name = 'outfit_xmas_hoodie_head';

        // 绕猫脸一圈雪白蓬松毛绒边
        const faceRim = new THREE.Mesh(new THREE.TorusGeometry(0.100, 0.013, 12, 32), furWhiteMat);
        faceRim.position.set(0, 0.002, 0.056);
        faceRim.scale.set(1.03, 1.01, 0.82);
        hGrp.add(faceRim);

        // 头顶一对深棕毛绒分叉小鹿角
        [-1, 1].forEach(function (s) {
          const ant = new THREE.Group();
          ant.position.set(s * 0.056, 0.108, 0.014);
          ant.rotation.z = -s * 0.28;
          const stem = new THREE.Mesh(makeCapsuleGeo(0.013, 0.064, 10), antlerMat);
          stem.position.y = 0.032;
          ant.add(stem);
          const t1 = new THREE.Mesh(makeCapsuleGeo(0.010, 0.030, 8), antlerMat);
          t1.position.set(s * 0.018, 0.042, 0.002);
          t1.rotation.z = -s * 0.72;
          ant.add(t1);
          const t2 = new THREE.Mesh(makeCapsuleGeo(0.009, 0.024, 8), antlerMat);
          t2.position.set(-s * 0.014, 0.054, 0.002);
          t2.rotation.z = s * 0.62;
          ant.add(t2);
          hGrp.add(ant);
        });

        head.add(hGrp);
        boneProps.push({ bone: head, obj: hGrp });
      }

      // 4. 胸前两颗白色小纽扣 + 前袖口白绒边（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const cGrp = new THREE.Group();
        cGrp.name = 'outfit_xmas_hoodie_chest';
        [0.012, -0.032].forEach(function (by) {
          const btn = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), furWhiteMat);
          btn.scale.set(1.0, 1.0, 0.45);
          btn.position.set(0, by, 0.188);
          cGrp.add(btn);
        });
        [-1, 1].forEach(function (s) {
          const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.012, 10, 20), furWhiteMat);
          cuff.position.set(s * 0.076, -0.118, 0.024);
          cuff.rotation.x = Math.PI / 2;
          cGrp.add(cuff);
        });
        chest.add(cGrp);
        boneProps.push({ bone: chest, obj: cGrp });
      }

      // 5. 背部立体毛毡圣诞树贴片 + 树顶金星（挂 spine_mid）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const treeGrp = new THREE.Group();
        treeGrp.name = 'outfit_xmas_back_tree';
        treeGrp.position.set(0, 0.136, -0.018);
        treeGrp.rotation.x = -Math.PI / 2;
        treeGrp.scale.set(1.18, 1.18, 1.18);

        // 三层叠层毛毡圣诞树轮廓
        const tShape = new THREE.Shape();
        tShape.moveTo(0, 0.075);
        tShape.lineTo(-0.038, 0.028); tShape.lineTo(-0.020, 0.028);
        tShape.lineTo(-0.052, -0.018); tShape.lineTo(-0.026, -0.018);
        tShape.lineTo(-0.066, -0.068); tShape.lineTo(0.066, -0.068);
        tShape.lineTo(0.026, -0.018); tShape.lineTo(0.052, -0.018);
        tShape.lineTo(0.020, 0.028); tShape.lineTo(0.038, 0.028);
        tShape.closePath();
        const treeMesh = new THREE.Mesh(
          new THREE.ExtrudeGeometry(tShape, { depth: 0.008, bevelEnabled: false }),
          treeGreenMat
        );
        treeGrp.add(treeMesh);

        // 树顶闪耀五角星 + 树身银白圣诞花饰
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.016, 0), goldStarMat);
        star.scale.set(1.0, 1.0, 0.45);
        star.position.set(0, 0.084, 0.006);
        treeGrp.add(star);

        const orn = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), silverPatchMat);
        orn.scale.set(1.1, 0.85, 0.4);
        orn.position.set(0, -0.012, 0.008);
        treeGrp.add(orn);

        spineMid.add(treeGrp);
        boneProps.push({ bone: spineMid, obj: treeGrp });
      }

      // 6. 圣诞屁股小铃铛！
      if (addChristmasTailBell) addChristmasTailBell(cat, boneProps, animParts);

      return { id: 'xmas_tree_hoodie', rootMeshes, boneProps, animParts };
    }
  );
})();
