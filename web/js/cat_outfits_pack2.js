/**
 * ============================================================================
 *  猫猫换装扩展包 · 第二弹 (cat_outfits_pack2.js)
 * ============================================================================
 *  通过 window.CatOutfits.registerOutfit() 增量注册 6 套新衣服：
 *  1. french_black_dress 🖤 法式小黑裙（倾斜黑贝雷帽 + 荷叶边立领 + 泡泡袖 + 多层百褶黑裙）
 *  2. dino_skeleton      🦴 暴龙骨架套装（镂空暴龙骨头盔 + 锯齿尖牙 + 3D脊骨与肋骨骨架）
 *  3. green_dino         🦖 呆萌绿恐龙（牛油果绿毛绒连体衣 + 奶黄圆角背刺 + 半睁呆萌大眼）
 *  4. fawn_cloak         🦌 梅花鹿斗篷（斑点小鹿毛绒兜帽鹿角 + 焦糖丝带蝴蝶结 + 圣诞屁股铃铛）
 *  5. xmas_collar        🎄 圣诞花边铃铛（深绿白花边围领 + 大红蝴蝶结 + 金属大金铃 + 圣诞屁股铃铛）
 *  6. xmas_plaid         🎀 圣诞格纹贝雷帽（红绿格纹珍珠贝雷帽 + 双毛球格纹围兜 + 丝绒结双铃 + 圣诞屁股铃铛）
 */
(function () {
  'use strict';

  const CO = window.CatOutfits;
  if (!CO || !CO.registerOutfit || !CO.helpers) {
    console.warn('[CatOutfitsPack2] window.CatOutfits not ready');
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

  // r128 兼容的圆端胶囊几何体（替代 r139+ 的 CapsuleGeometry）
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

  // 构建 3D 飘逸斗篷 / 百褶裙网格（挂 spine_mid）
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
        // frontOpen = true 时在胸前留开口，否则闭合绕一圈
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
        // 胸前略抬高以免遮挡前爪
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

  // 构建领口荷叶边圈（挂 spine_chest）
  function buildRuffleRing(radiusX, radiusZ, width, waveAmp, waveFreq, segs, mat) {
    const pos = [], uvs = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const wv = Math.sin(a * waveFreq) * waveAmp;
      // 内圈
      pos.push(sa * radiusX, 0, ca * radiusZ);
      uvs.push(u, 0);
      // 外圈荷叶波浪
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

  // =========================================================================
  // 1. 🖤 法式小黑裙 (french_black_dress)
  // =========================================================================
  CO.registerOutfit(
    { id: 'french_black_dress', name: '法式小黑裙', icon: '🖤', desc: '倾斜黑贝雷帽 + 泡泡袖 + 多层百褶荷叶裙' },
    function buildFrenchBlackDress(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const satinBlackMat = new THREE.MeshStandardMaterial({
        color: 0x07080b, roughness: 0.44, metalness: 0.06,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0012, side: THREE.DoubleSide
      });
      const feltBlackMat = new THREE.MeshStandardMaterial({
        color: 0x101014, roughness: 0.90, metalness: 0.02,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0028
      });

      // 1. 缎面小黑裙上身（紧身光泽黑缎）
      const bodice = buildSkinnedShell(cat, {
        name: 'outfit_french_bodice',
        color: 0x07080b,
        roughness: 0.44,
        metalness: 0.08,
        bumpScale: 0.0012,
        maskFn: torsoMask({ zMin: -0.175, zMax: 0.365, yMin: 0.145, frontSleeves: false }),
        offsetFn: function () { return 0.0135; }
      });
      if (bodice) { cat.catRoot.add(bodice); rootMeshes.push(bodice); }

      // 2. 荷叶边立领 + 饱满泡泡袖（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const topGroup = new THREE.Group();
        topGroup.name = 'outfit_french_top_details';

        // 荷叶边立领
        const collar = buildRuffleRing(0.082, 0.088, 0.032, 0.010, 18, 56, satinBlackMat);
        collar.position.set(0, 0.082, 0.072);
        collar.rotation.x = 0.52;
        topGroup.add(collar);

        // 双侧饱满法式泡泡袖（带抽褶袖口）
        [-1, 1].forEach(function (s) {
          const sleeveWrap = new THREE.Group();
          sleeveWrap.position.set(s * 0.098, -0.012, 0.030);
          sleeveWrap.rotation.z = -s * 0.25;

          const puff = new THREE.Mesh(new THREE.SphereGeometry(0.056, 18, 14), satinBlackMat);
          puff.scale.set(0.95, 0.88, 1.05);
          sleeveWrap.add(puff);

          // 袖口荷叶边
          const cuff = buildRuffleRing(0.034, 0.036, 0.018, 0.0055, 12, 28, satinBlackMat);
          cuff.position.set(0, -0.038, 0.004);
          sleeveWrap.add(cuff);

          topGroup.add(sleeveWrap);
        });

        chest.add(topGroup);
        boneProps.push({ bone: chest, obj: topGroup });
      }

      // 3. 双层百褶荷叶边大裙摆（挂 spine_mid，立体蓬松覆盖腰臀）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const skirtGroup = new THREE.Group();
        skirtGroup.name = 'outfit_french_skirt';
        skirtGroup.position.set(0, 0.020, -0.025);

        // 上层百褶裙
        const upperSkirt = new THREE.Mesh(buildDrapeMesh({
          segU: 64, segV: 12,
          rxTop: 0.104, rxBot: 0.235,
          rzFrontTop: 0.142, rzFrontBot: 0.225,
          rzBackTop: 0.148, rzBackBot: 0.260,
          yTop: 0.064, dropY: 0.140, dropPow: 1.0,
          pleatAmp: 0.015, pleatFreq: 20,
          frontLift: 0.048
        }), satinBlackMat);
        skirtGroup.add(upperSkirt);

        // 下层更宽荷叶花边裙摆（错层露出丰富层次）
        const lowerSkirt = new THREE.Mesh(buildDrapeMesh({
          segU: 72, segV: 12,
          rxTop: 0.108, rxBot: 0.268,
          rzFrontTop: 0.145, rzFrontBot: 0.242,
          rzBackTop: 0.152, rzBackBot: 0.295,
          yTop: 0.050, dropY: 0.172, dropPow: 1.02,
          pleatAmp: 0.019, pleatFreq: 26,
          frontLift: 0.055
        }), satinBlackMat);
        skirtGroup.add(lowerSkirt);

        spineMid.add(skirtGroup);
        boneProps.push({ bone: spineMid, obj: skirtGroup });
      }

      // 4. 倾斜法式羊毛呢黑贝雷帽（挂 head，俏皮歪戴露出一只猫耳）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const beret = new THREE.Group();
        beret.name = 'outfit_french_beret';
        beret.position.set(-0.024, 0.090, -0.004);
        beret.rotation.set(-0.10, 0.08, 0.32);

        // 贝雷帽蓬松圆饼主体
        const crown = new THREE.Mesh(new THREE.SphereGeometry(0.108, 24, 16), feltBlackMat);
        crown.scale.set(1.12, 0.44, 1.06);
        beret.add(crown);

        // 帽口微卷内收边
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.016, 10, 26), feltBlackMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = -0.024;
        beret.add(rim);

        // 顶部经典小揪啾（茎）
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0052, 0.024, 8), feltBlackMat);
        stem.position.set(-0.006, 0.052, -0.004);
        stem.rotation.z = 0.22;
        beret.add(stem);

        head.add(beret);
        boneProps.push({ bone: head, obj: beret });
      }

      return { id: 'french_black_dress', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 2. 🦴 暴龙骨架套装 (dino_skeleton)
  // =========================================================================
  CO.registerOutfit(
    { id: 'dino_skeleton', name: '暴龙骨架套装', icon: '🦴', desc: '镂空暴龙骨头盔 + 尖牙 + 立体脊骨肋骨骨架' },
    function buildDinoSkeleton(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const boneMat = new THREE.MeshStandardMaterial({
        color: 0xf4f1ea, roughness: 0.56, metalness: 0.04, side: THREE.DoubleSide
      });
      const socketMat = new THREE.MeshStandardMaterial({
        color: 0x161414, roughness: 0.92, metalness: 0.0
      });
      const toothMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, roughness: 0.32, metalness: 0.06
      });

      // 1. 暴龙骨头盔（挂 head：上方拱起方圆暴龙头骨 + 镂空眼眶/鼻孔 + 上下锯齿尖牙 + 下巴托）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const skull = new THREE.Group();
        skull.name = 'outfit_dino_skull';
        skull.position.set(0, 0.006, 0.002);

        // 头盔上半壳（高抬在额头与双耳上方，正面完全露出猫猫圆脸与大眼睛）
        const cranium = new THREE.Mesh(
          new THREE.SphereGeometry(0.118, 26, 20, 0, Math.PI * 2, 0, Math.PI * 0.52),
          boneMat
        );
        cranium.scale.set(1.02, 0.88, 1.12);
        cranium.position.set(0, 0.072, -0.006);
        skull.add(cranium);

        // 前额暴龙宽吻部（高拱在猫额上方）
        const snout = new THREE.Mesh(new THREE.SphereGeometry(0.092, 22, 16), boneMat);
        snout.scale.set(1.08, 0.52, 0.90);
        snout.position.set(0, 0.122, 0.046);
        skull.add(snout);

        // 左侧/右侧眉骨棱脊
        [-1, 1].forEach(function (s) {
          const ridge = new THREE.Mesh(makeCapsuleGeo(0.020, 0.062, 12), boneMat);
          ridge.position.set(s * 0.068, 0.146, 0.020);
          ridge.rotation.x = Math.PI / 2 - 0.18;
          ridge.rotation.z = -s * 0.14;
          skull.add(ridge);

          // 镂空大眼眶（深黑凹陷椭圆）
          const eyeSocket = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 12), socketMat);
          eyeSocket.scale.set(0.85, 1.12, 0.45);
          eyeSocket.position.set(s * 0.064, 0.134, 0.106);
          eyeSocket.rotation.y = s * 0.48;
          eyeSocket.rotation.x = -0.25;
          skull.add(eyeSocket);

          // 镂空鼻孔（更小的前侧椭圆）
          const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), socketMat);
          nostril.scale.set(0.75, 1.05, 0.45);
          nostril.position.set(s * 0.026, 0.124, 0.124);
          nostril.rotation.y = s * 0.22;
          nostril.rotation.x = -0.22;
          skull.add(nostril);

          // 脸颊两侧颌骨侧片（贴耳后连接上下颚，不挡胡须与猫脸）
          const cheek = new THREE.Mesh(makeCapsuleGeo(0.018, 0.088, 12), boneMat);
          cheek.position.set(s * 0.106, 0.022, 0.014);
          cheek.rotation.z = s * 0.10;
          skull.add(cheek);
        });

        // 上颚深色口沿衬底（让白色尖牙产生极强对比度）
        const upperGumCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.104, 0.058, 0.038),
          new THREE.Vector3(-0.068, 0.074, 0.106),
          new THREE.Vector3(0.0, 0.078, 0.128),
          new THREE.Vector3(0.068, 0.074, 0.106),
          new THREE.Vector3(0.104, 0.058, 0.038)
        ]);
        const upperGum = new THREE.Mesh(new THREE.TubeGeometry(upperGumCurve, 24, 0.0075, 8, false), socketMat);
        skull.add(upperGum);

        // 上排锋利大白尖牙（11 颗清晰向下探出，紧贴眉拱前缘）
        const toothGeo = new THREE.ConeGeometry(0.0115, 0.032, 4);
        toothGeo.scale(1.0, 1.0, 0.55);
        for (let i = 0; i < 11; i++) {
          const u = 0.06 + (i / 10) * 0.88;
          const pt = upperGumCurve.getPoint(u);
          const t = new THREE.Mesh(toothGeo, toothMat);
          t.position.set(pt.x, pt.y - 0.016, pt.z + 0.007);
          t.rotation.x = Math.PI + 0.12;
          t.rotation.y = (u - 0.5) * 1.1;
          skull.add(t);
        }

        // 下巴骨托环（宽白色托带）
        const jawCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.105, -0.028, 0.020),
          new THREE.Vector3(-0.078, -0.078, 0.072),
          new THREE.Vector3(0.0, -0.092, 0.102),
          new THREE.Vector3(0.078, -0.078, 0.072),
          new THREE.Vector3(0.105, -0.028, 0.020)
        ]);
        const jaw = new THREE.Mesh(new THREE.TubeGeometry(jawCurve, 22, 0.018, 10, false), boneMat);
        skull.add(jaw);

        // 下排清晰白尖牙（9 颗朝上探出，环绕猫猫下巴）
        const lowerToothGeo = new THREE.ConeGeometry(0.0095, 0.025, 4);
        lowerToothGeo.scale(1.0, 1.0, 0.55);
        for (let i = 0; i < 9; i++) {
          const u = 0.14 + (i / 8) * 0.72;
          const pt = jawCurve.getPoint(u);
          const lt = new THREE.Mesh(lowerToothGeo, toothMat);
          lt.position.set(pt.x, pt.y + 0.021, pt.z + 0.010);
          lt.rotation.x = -0.14;
          lt.rotation.y = (u - 0.5) * 0.9;
          skull.add(lt);
        }

        head.add(skull);
        boneProps.push({ bone: head, obj: skull });
      }

      // 2. 背部立体脊柱 + 弯曲肋骨骨架（挂 spine_mid）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const skelBody = new THREE.Group();
        skelBody.name = 'outfit_dino_ribcage';

        // 脊柱主骨棒（从颈后到尾根，紧贴猫背脊弧线）
        const spineCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.118, 0.195),
          new THREE.Vector3(0, 0.112, 0.085),
          new THREE.Vector3(0, 0.110, -0.035),
          new THREE.Vector3(0, 0.102, -0.155),
          new THREE.Vector3(0, 0.078, -0.255)
        ]);
        const spineTube = new THREE.Mesh(new THREE.TubeGeometry(spineCurve, 24, 0.018, 10, false), boneMat);
        skelBody.add(spineTube);

        // 11 节立体背脊骨刺凸起（沿脊柱排列，越往后越秀气）
        for (let i = 0; i < 11; i++) {
          const t = i / 10;
          const pt = spineCurve.getPoint(t);
          const scale = 1.0 - t * 0.38;
          const vert = new THREE.Mesh(new THREE.SphereGeometry(0.017 * scale, 10, 8), boneMat);
          vert.scale.set(0.62, 1.48, 0.92);
          vert.position.set(pt.x, pt.y + 0.022 * scale, pt.z);
          vert.rotation.x = -0.26;
          skelBody.add(vert);
        }

        // 6 对弧形白肋骨（从脊柱向左右两侧贴身环抱猫猫体侧）
        const ribZs = [0.145, 0.095, 0.045, -0.005, -0.055, -0.105];
        const ribLens = [0.88, 1.00, 1.02, 0.96, 0.84, 0.68];
        ribZs.forEach(function (rz, idx) {
          const L = ribLens[idx];
          const topY = 0.112 - idx * 0.0015;
          [-1, 1].forEach(function (s) {
            const rc = new THREE.CatmullRomCurve3([
              new THREE.Vector3(s * 0.012, topY, rz),
              new THREE.Vector3(s * (0.092 * (0.85 + 0.15 * L)), topY - 0.024, rz - 0.006),
              new THREE.Vector3(s * (0.128 * (0.88 + 0.12 * L)), topY - 0.095 * L, rz - 0.014),
              new THREE.Vector3(s * (0.112 * (0.86 + 0.14 * L)), topY - 0.168 * L, rz - 0.018)
            ]);
            const rib = new THREE.Mesh(new THREE.TubeGeometry(rc, 14, 0.0115, 8, false), boneMat);
            skelBody.add(rib);

            // 肋骨末端圆润骨节帽
            const tip = rc.getPoint(1);
            const cap = new THREE.Mesh(new THREE.SphereGeometry(0.0118, 8, 8), boneMat);
            cap.position.copy(tip);
            skelBody.add(cap);
          });
        });

        spineMid.add(skelBody);
        boneProps.push({ bone: spineMid, obj: skelBody });
      }

      // 3. 尾骨小节（挂 tail_1，随尾巴一起摇摆）
      const tail1 = cat.boneMap && cat.boneMap.tail_1;
      if (tail1) {
        const tailBone = new THREE.Group();
        tailBone.name = 'outfit_dino_tail_bones';
        for (let i = 0; i < 6; i++) {
          const s = 1.0 - i * 0.11;
          const seg = new THREE.Mesh(new THREE.SphereGeometry(0.012 * s, 8, 8), boneMat);
          seg.scale.set(0.75, 1.35, 1.0);
          seg.position.set(0, 0.032 + i * 0.018, -0.022 - i * 0.026);
          tailBone.add(seg);
        }
        tail1.add(tailBone);
        boneProps.push({ bone: tail1, obj: tailBone });
      }

      return { id: 'dino_skeleton', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 3. 🦖 呆萌绿恐龙 (green_dino)
  // =========================================================================
  CO.registerOutfit(
    { id: 'green_dino', name: '呆萌绿恐龙', icon: '🦖', desc: '牛油果绿绒毛连体衣 + 奶黄背刺 + 半睁呆萌大眼' },
    function buildGreenDino(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const limeMat = new THREE.MeshStandardMaterial({
        color: 0x72b616, roughness: 0.92, metalness: 0.0,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0034
      });
      const creamMat = new THREE.MeshStandardMaterial({
        color: 0xf6efc4, roughness: 0.90, metalness: 0.0,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0026
      });
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
      const blackMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.18 });
      const silverMat = new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.24, metalness: 0.85 });

      // 1. 全身牛油果绿毛绒连体衣（含前短袖与后腿短裤，圆润毛绒膨胀）
      const onesie = buildSkinnedShell(cat, {
        name: 'outfit_green_dino_onesie',
        color: 0x72b616,
        roughness: 0.92,
        bumpScale: 0.0034,
        plushSmoothIters: 4,
        maskFn: torsoMask({
          zMin: -0.175, zMax: 0.388, yMin: 0.125,
          frontSleeves: true, sleeveMinY: 0.145,
          backShorts: true, shortsMinY: 0.125
        }),
        offsetFn: function (v, x, y, z) {
          const zNorm = Math.max(0, Math.min(1, (z + 0.16) / 0.52));
          const belly = Math.sin(zNorm * Math.PI) * 0.012;
          return 0.017 + belly;
        }
      });
      if (onesie) { cat.catRoot.add(onesie); rootMeshes.push(onesie); }

      // 2. 配套绿色毛绒恐龙头套（完全露出猫脸）
      const hood = buildSkinnedShell(cat, {
        name: 'outfit_green_dino_hood',
        color: 0x72b616,
        roughness: 0.92,
        bumpScale: 0.0032,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (isFace) return false;
          if (db === 4 || db === 5 || db === 6) {
            if (z > 0.370 && Math.abs(x) < 0.088 && y > 0.338 && y < 0.456) return false;
            return true;
          }
          if (db === 3 && z < 0.345) return true;
          return false;
        },
        offsetFn: function () { return 0.020; }
      });
      if (hood) { cat.catRoot.add(hood); rootMeshes.push(hood); }

      // 3. 参考暴龙骨架头雕的立体萌霸王龙头套（厚实恐龙吻部 + 上颚一排白尖牙 + 卡通大眼 + 头顶双背刺）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const headAcc = new THREE.Group();
        headAcc.name = 'outfit_green_dino_head_acc';
        const nostrilMat = new THREE.MeshStandardMaterial({ color: 0x264808, roughness: 0.8 });
        const toothMat = new THREE.MeshStandardMaterial({ color: 0xfefdf8, roughness: 0.55 });
        const spikeMat = new THREE.MeshStandardMaterial({
          color: 0xfae850, emissive: 0x4a3d08, emissiveIntensity: 0.16, roughness: 0.75
        });

        // 3a. 霸王龙饱满立体绿色头盖 + 前伸方圆恐龙吻部（盖在猫头上，露出圆脸！）
        const dinoSkull = new THREE.Mesh(
          new THREE.SphereGeometry(0.118, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
          limeMat
        );
        dinoSkull.scale.set(1.04, 0.90, 1.10);
        dinoSkull.position.set(0, 0.048, 0.006);
        headAcc.add(dinoSkull);

        const snout = new THREE.Mesh(new THREE.SphereGeometry(0.082, 20, 16), limeMat);
        snout.scale.set(1.10, 0.56, 1.08);
        snout.position.set(0, 0.088, 0.072);
        snout.rotation.x = 0.14;
        headAcc.add(snout);

        // 3b. 上颚沿口一排可爱锯齿白绒恐龙牙（像暴龙骨架头套一样张口包住猫脸！）
        for (let i = -3; i <= 3; i++) {
          const ang = i * 0.24;
          const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.010, 0.024, 5), toothMat);
          tooth.rotation.x = Math.PI;
          tooth.position.set(Math.sin(ang) * 0.086, 0.056, 0.068 + Math.cos(ang) * 0.076);
          headAcc.add(tooth);
        }

        // 3c. 恐龙吻部鼻孔 + 两侧呆萌半睁恐龙大眼
        [-1, 1].forEach(function (s) {
          const nos = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), nostrilMat);
          nos.scale.set(0.85, 0.65, 1.15);
          nos.position.set(s * 0.036, 0.094, 0.148);
          headAcc.add(nos);

          const eyeGrp = new THREE.Group();
          eyeGrp.position.set(s * 0.072, 0.112, 0.078);
          eyeGrp.scale.setScalar(1.12);
          eyeGrp.rotation.y = s * 0.52;
          eyeGrp.rotation.x = -0.16;

          const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 12), whiteMat);
          sclera.scale.set(1.05, 0.95, 0.58);
          eyeGrp.add(sclera);

          const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), blackMat);
          pupil.scale.set(1.0, 0.95, 0.58);
          pupil.position.set(0, -0.002, 0.011);
          eyeGrp.add(pupil);

          const lid = new THREE.Mesh(
            new THREE.SphereGeometry(0.026, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.44),
            limeMat
          );
          lid.scale.set(1.06, 0.96, 0.64);
          lid.position.set(0, 0.003, 0.001);
          lid.rotation.x = 0.14;
          eyeGrp.add(lid);
          headAcc.add(eyeGrp);
        });

        // 3d. 头顶两颗醒目锯齿三角恐龙背刺（与脊背背刺连成一条威风背脊！）
        [
          { y: 0.148, z: 0.032, sc: 0.92 },
          { y: 0.136, z: -0.036, sc: 1.02 }
        ].forEach(function (sp) {
          const fin = new THREE.Mesh(new THREE.ConeGeometry(0.022 * sp.sc, 0.056 * sp.sc, 4), spikeMat);
          fin.scale.set(0.45, 1.0, 1.35);
          fin.position.set(0, sp.y, sp.z);
          fin.rotation.x = -0.22;
          headAcc.add(fin);
        });

        head.add(headAcc);
        boneProps.push({ bone: head, obj: headAcc });
      }

      // 4. 背部一排 6 颗高耸醒目的三角恐龙背刺 + 绿色牵引 D 环 + 屁股萌短尾（挂 spine_mid）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const backAcc = new THREE.Group();
        backAcc.name = 'outfit_green_dino_back';
        const spikeMat = new THREE.MeshStandardMaterial({
          color: 0xfae850, emissive: 0x4a3d08, emissiveIntensity: 0.16, roughness: 0.75
        });

        // 6 颗沿脊背高高竖起的鲜明三角恐龙大背刺（正、侧、俯视都超明显！）
        [
          { z: 0.130, y: 0.142, s: 1.00 },
          { z: 0.060, y: 0.146, s: 1.15 },
          { z: -0.012, y: 0.144, s: 1.12 },
          { z: -0.082, y: 0.138, s: 1.02 },
          { z: -0.148, y: 0.128, s: 0.90 },
          { z: -0.205, y: 0.112, s: 0.76 }
        ].forEach(function (sp) {
          const fin = new THREE.Mesh(new THREE.ConeGeometry(0.030 * sp.s, 0.092 * sp.s, 4), spikeMat);
          fin.scale.set(0.42, 1.0, 1.38);
          fin.position.set(0, sp.y, sp.z);
          fin.rotation.x = -0.26;
          backAcc.add(fin);
        });

        // 屁股上方短萌恐龙小尾巴（略高于真实猫尾根，互不打架）
        const stub = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.095, 14), limeMat);
        stub.position.set(0, 0.084, -0.225);
        stub.rotation.x = -Math.PI * 0.42;
        backAcc.add(stub);
        const stubTip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 10), creamMat);
        stubTip.position.set(0, 0.096, -0.268);
        backAcc.add(stubTip);

        spineMid.add(backAcc);
        boneProps.push({ bone: spineMid, obj: backAcc });
      }

      return { id: 'green_dino', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 4. 🦌 梅花鹿斗篷 (fawn_cloak) + 圣诞屁股铃铛
  // =========================================================================
  CO.registerOutfit(
    { id: 'fawn_cloak', name: '梅花鹿斗篷', icon: '🦌', desc: '斑点小鹿毛绒兜帽鹿角 + 焦糖丝带结 + 圣诞尾铃' },
    function buildFawnCloak(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const fawnTex = cachedTex('fawn_dappled_fur', function (ctx, W, H) {
        // 温暖梅花鹿浅棕毛绒底色
        ctx.fillStyle = '#85582e';
        ctx.fillRect(0, 0, W, H);
        // 细腻毛流感纵纹
        for (let i = 0; i < 650; i++) {
          const x = (i * 97) % W;
          const y = (i * 53) % H;
          ctx.fillStyle = (i % 2 === 0) ? 'rgba(130,88,52,0.22)' : 'rgba(220,190,152,0.18)';
          ctx.fillRect(x, y, 3, 18);
        }
        // 标志性奶油白梅花鹿斑点（错落排布）
        for (let row = 0; row < 12; row++) {
          for (let col = 0; col < 10; col++) {
            const cx = ((col + (row % 2) * 0.5) / 10) * W + Math.sin(row * 3 + col) * 9;
            const cy = ((row + 0.5) / 12) * H + Math.cos(col * 5 + row) * 7;
            const rx = 10 + ((row + col) % 3) * 3;
            const ry = 7 + ((row * 2 + col) % 3) * 2;
            const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, rx * 1.15);
            g.addColorStop(0, 'rgba(248, 240, 224, 0.94)');
            g.addColorStop(0.65, 'rgba(240, 228, 206, 0.72)');
            g.addColorStop(1, 'rgba(164, 121, 80, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx * 1.15, ry * 1.15, ((row + col) % 5 - 2) * 0.15, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });
      fawnTex.repeat.set(2, 2);

      const fawnMat = new THREE.MeshStandardMaterial({
        map: fawnTex, roughness: 0.94, metalness: 0.0,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0038, side: THREE.DoubleSide
      });
      const creamInnerMat = new THREE.MeshStandardMaterial({ color: 0xf3ece0, roughness: 0.92 });
      const antlerMat = new THREE.MeshStandardMaterial({ color: 0x8c5624, roughness: 0.88, bumpMap: getFabricBumpTexture(), bumpScale: 0.003 });
      const brownRibbonMat = new THREE.MeshStandardMaterial({ color: 0x3b2012, roughness: 0.34, metalness: 0.08, side: THREE.DoubleSide });

      // 1. 梅花鹿毛绒兜帽（贴合头颈，完全露出圆猫脸）
      const hood = buildSkinnedShell(cat, {
        name: 'outfit_fawn_hood',
        map: fawnTex,
        roughness: 0.94,
        bumpScale: 0.0036,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (isFace) return false;
          if (db === 4 || db === 5 || db === 6) {
            if (z > 0.365 && Math.abs(x) < 0.092 && y > 0.332 && y < 0.456) return false;
            return true;
          }
          if (db === 3 && z < 0.345) return true;
          return false;
        },
        offsetFn: function () { return 0.022; }
      });
      if (hood) { cat.catRoot.add(hood); rootMeshes.push(hood); }

      // 2. 毛绒小鹿横耳 + 焦糖色毛绒分叉鹿角（挂 head）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const deerHead = new THREE.Group();
        deerHead.name = 'outfit_fawn_ears_antlers';

        [-1, 1].forEach(function (s) {
          // 毛绒小鹿耳朵（两侧平展）
          const earGrp = new THREE.Group();
          earGrp.position.set(s * 0.112, 0.058, 0.002);
          earGrp.rotation.z = -s * 1.15;
          earGrp.rotation.y = s * 0.22;
          const earOut = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), fawnMat);
          earOut.scale.set(0.72, 1.38, 0.48);
          earGrp.add(earOut);
          const earIn = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), creamInnerMat);
          earIn.scale.set(0.68, 1.25, 0.36);
          earIn.position.set(0, -0.002, 0.010);
          earGrp.add(earIn);
          deerHead.add(earGrp);

          // 焦糖色毛绒分叉鹿角
          const ant = new THREE.Group();
          ant.position.set(s * 0.056, 0.105, 0.015);
          ant.rotation.z = -s * 0.28;
          ant.rotation.x = 0.08;
          const stem = new THREE.Mesh(makeCapsuleGeo(0.012, 0.068, 12), antlerMat);
          stem.position.y = 0.036;
          ant.add(stem);
          const tine1 = new THREE.Mesh(makeCapsuleGeo(0.0095, 0.034, 10), antlerMat);
          tine1.position.set(s * 0.018, 0.045, 0.004);
          tine1.rotation.z = -s * 0.72;
          ant.add(tine1);
          const tine2 = new THREE.Mesh(makeCapsuleGeo(0.009, 0.028, 10), antlerMat);
          tine2.position.set(-s * 0.014, 0.058, 0.004);
          tine2.rotation.z = s * 0.58;
          ant.add(tine2);
          deerHead.add(ant);
        });

        head.add(deerHead);
        boneProps.push({ bone: head, obj: deerHead });
      }

      // 3a. 梅花鹿斑点背部贴合披肩壳（彻底封盖猫背，俯视不露背）
      const fawnBack = buildSkinnedShell(cat, {
        name: 'outfit_fawn_back_shell',
        map: fawnTex, fixSeamV: true, roughness: 0.92, bumpScale: 0.0040,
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
      if (fawnBack) { cat.catRoot.add(fawnBack); rootMeshes.push(fawnBack); }

      // 3b. 梅花鹿斑点毛绒飘逸斗篷（挂 spine_mid，前胸自然敞开露出毛绒胸口）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const cloak = new THREE.Mesh(buildDrapeMesh({
          segU: 44, segV: 14,
          frontOpen: true, frontGapRad: 0.44,
          rxTop: 0.104, rxBot: 0.215,
          rzFrontTop: 0.205, rzFrontBot: 0.295,
          rzBackTop: 0.148, rzBackBot: 0.255,
          yTop: 0.088, dropY: 0.182, dropPow: 1.0,
          pleatAmp: 0.008, pleatFreq: 8,
          frontLift: 0.02
        }), fawnMat);
        cloak.name = 'outfit_fawn_cloak';
        cloak.position.set(0, 0.010, 0.012);
        spineMid.add(cloak);
        boneProps.push({ bone: spineMid, obj: cloak });
      }

      // 4. 胸前深棕色丝带大蝴蝶结 + 长飘带（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const bowGrp = new THREE.Group();
        bowGrp.name = 'outfit_fawn_ribbon_bow';
        bowGrp.position.set(0, -0.012, 0.194);
        bowGrp.rotation.x = 0.12;

        [-1, 1].forEach(function (s) {
          const loop = new THREE.Mesh(new THREE.SphereGeometry(0.023, 14, 10), brownRibbonMat);
          loop.scale.set(1.45, 0.68, 0.38);
          loop.position.set(s * 0.032, 0.004, 0.004);
          loop.rotation.z = -s * 0.14;
          loop.rotation.y = s * 0.18;
          bowGrp.add(loop);

          const tail = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.088, 0.0032), brownRibbonMat);
          tail.position.set(s * 0.036, -0.042, 0.002);
          tail.rotation.z = s * 0.56;
          bowGrp.add(tail);
        });
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 10), brownRibbonMat);
        knot.scale.set(1.15, 0.9, 0.8);
        knot.position.set(0, 0.004, 0.009);
        bowGrp.add(knot);

        chest.add(bowGrp);
        boneProps.push({ bone: chest, obj: bowGrp });
      }

      // 5. 圣诞屁股铃铛
      if (addChristmasTailBell) addChristmasTailBell(cat, boneProps, animParts);

      return { id: 'fawn_cloak', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 5. 🎄 圣诞花边铃铛 (xmas_collar) + 圣诞屁股铃铛
  // =========================================================================
  CO.registerOutfit(
    { id: 'xmas_collar', name: '圣诞花边铃铛', icon: '🎄', desc: '深绿雪白花边围领 + 大红蝴蝶结 + 大金铃 + 尾铃' },
    function buildXmasCollar(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const pineGreenMat = new THREE.MeshStandardMaterial({
        color: 0x0e582c, roughness: 0.82, metalness: 0.02,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.003, side: THREE.DoubleSide
      });
      const snowWhiteMat = new THREE.MeshStandardMaterial({
        color: 0xfaf8f5, roughness: 0.94, metalness: 0.0,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0032, side: THREE.DoubleSide
      });
      const redBowMat = new THREE.MeshStandardMaterial({
        color: 0x960a14, roughness: 0.42, metalness: 0.06, side: THREE.DoubleSide
      });
      const goldBellMat = new THREE.MeshStandardMaterial({
        color: 0xf5c438, roughness: 0.18, metalness: 0.90
      });

      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const collarGrp = new THREE.Group();
        collarGrp.name = 'outfit_xmas_lace_collar';
        collarGrp.position.set(0, 0.068, 0.082);
        collarGrp.rotation.x = 0.56;

        // 红色颈带内边
        const redBand = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.012, 12, 32), redBowMat);
        redBand.rotation.x = Math.PI / 2;
        redBand.scale.set(1.0, 1.08, 1.0);
        collarGrp.add(redBand);

        // 深绿圣诞松针感围领主体（微向外展）
        const greenRing = buildRuffleRing(0.088, 0.095, 0.038, 0.005, 14, 48, pineGreenMat);
        greenRing.position.y = -0.004;
        collarGrp.add(greenRing);

        // 白色毛绒蕾丝大花边外圈（外缘再镶一圈小雪球绒感）
        const whiteLace = buildRuffleRing(0.118, 0.125, 0.026, 0.009, 22, 64, snowWhiteMat);
        whiteLace.position.y = -0.015;
        collarGrp.add(whiteLace);

        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          const puff = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 8, 8), snowWhiteMat);
          puff.position.set(Math.sin(a) * 0.136, -0.022, Math.cos(a) * 0.142);
          collarGrp.add(puff);
        }

        // 正前方大红丝带蝴蝶结 + 金属大金铃（在 chest 正前胸位）
        const frontAcc = new THREE.Group();
        frontAcc.position.set(0, -0.024, 0.128);
        frontAcc.rotation.x = -0.46;

        [-1, 1].forEach(function (s) {
          const loop = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10), redBowMat);
          loop.scale.set(1.40, 0.80, 0.42);
          loop.position.set(s * 0.032, 0.006, 0.004);
          loop.rotation.z = -s * 0.18;
          loop.rotation.y = s * 0.22;
          frontAcc.add(loop);

          const tail = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.056, 0.0038), redBowMat);
          tail.position.set(s * 0.028, -0.028, 0.002);
          tail.rotation.z = s * 0.42;
          frontAcc.add(tail);
        });
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), redBowMat);
        knot.scale.set(1.12, 0.96, 0.82);
        knot.position.set(0, 0.006, 0.010);
        frontAcc.add(knot);

        // 大号钟形金属圣诞铃铛（LatheGeometry 经典钟形 + 铃舌，可左右晃动）
        const bellPivot = new THREE.Group();
        bellPivot.position.set(0, -0.006, 0.014);

        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.007, 0.0022, 8, 14), goldBellMat);
        ring.position.y = -0.006;
        bellPivot.add(ring);

        const bellPts = [
          new THREE.Vector2(0.001, 0.0),
          new THREE.Vector2(0.015, -0.004),
          new THREE.Vector2(0.022, -0.018),
          new THREE.Vector2(0.026, -0.034),
          new THREE.Vector2(0.032, -0.044),
          new THREE.Vector2(0.028, -0.046),
          new THREE.Vector2(0.022, -0.038)
        ];
        const bellMesh = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 24), goldBellMat);
        bellMesh.position.y = -0.010;
        bellPivot.add(bellMesh);

        const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 10, 10), goldBellMat);
        clapper.position.y = -0.056;
        bellPivot.add(clapper);

        frontAcc.add(bellPivot);
        collarGrp.add(frontAcc);

        chest.add(collarGrp);
        boneProps.push({ bone: chest, obj: collarGrp });
        animParts.swingers.push({ pivot: bellPivot, axis: 'z', base: 0, phase: 0.2 });
      }

      // 圣诞屁股铃铛
      if (addChristmasTailBell) addChristmasTailBell(cat, boneProps, animParts);

      return { id: 'xmas_collar', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 6. 🎀 圣诞格纹贝雷帽 (xmas_plaid) + 圣诞屁股铃铛
  // =========================================================================
  CO.registerOutfit(
    { id: 'xmas_plaid', name: '圣诞格纹贝雷帽', icon: '🎀', desc: '红绿格纹珍珠贝雷帽 + 双毛球围兜 + 丝绒结双铃 + 尾铃' },
    function buildXmasPlaid(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const plaidTex = cachedTex('xmas_tartan_plaid', function (ctx, W, H) {
        // 经典圣诞深红苏格兰呢底
        ctx.fillStyle = '#780a10';
        ctx.fillRect(0, 0, W, H);
        const step = 128;
        // 深松绿宽格带（横竖交织）
        ctx.fillStyle = 'rgba(10, 56, 28, 0.90)';
        for (let i = 0; i < W; i += step) {
          ctx.fillRect(i, 0, 52, H);
          ctx.fillRect(0, i, W, 52);
        }
        // 深墨黑细交织线
        ctx.fillStyle = 'rgba(18, 22, 18, 0.45)';
        for (let i = 0; i < W; i += step) {
          ctx.fillRect(i + 20, 0, 12, H);
          ctx.fillRect(0, i + 20, W, 12);
        }
        // 奶油白与淡金点缀细线
        for (let i = 0; i < W; i += step) {
          ctx.fillStyle = 'rgba(248, 240, 224, 0.85)';
          ctx.fillRect(i + 88, 0, 4, H);
          ctx.fillRect(0, i + 88, W, 4);
          ctx.fillStyle = 'rgba(230, 192, 86, 0.78)';
          ctx.fillRect(i + 24, 0, 3, H);
          ctx.fillRect(0, i + 24, W, 3);
        }
      });
      plaidTex.repeat.set(2.2, 2.2);

      const plaidMat = new THREE.MeshStandardMaterial({
        map: plaidTex, roughness: 0.88, metalness: 0.02,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.003, side: THREE.DoubleSide
      });
      const velvetRedMat = new THREE.MeshStandardMaterial({
        color: 0x860812, roughness: 0.72, metalness: 0.04,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0022, side: THREE.DoubleSide
      });
      const pearlMat = new THREE.MeshStandardMaterial({
        color: 0xfdfaf4, roughness: 0.16, metalness: 0.15
      });
      const pomMat = new THREE.MeshStandardMaterial({
        color: 0xfaf8f5, roughness: 0.95
      });
      const goldBellMat = new THREE.MeshStandardMaterial({
        color: 0xf5c438, roughness: 0.18, metalness: 0.88
      });

      // 1. 红绿圣诞格纹贝雷帽 + 正面白色珍珠蝴蝶结（挂 head）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const hat = new THREE.Group();
        hat.name = 'outfit_xmas_plaid_beret';
        hat.position.set(0, 0.095, -0.002);
        hat.rotation.x = -0.08;

        const crown = new THREE.Mesh(new THREE.SphereGeometry(0.112, 24, 16), plaidMat);
        crown.scale.set(1.14, 0.44, 1.06);
        hat.add(crown);

        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.015, 10, 26), plaidMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = -0.022;
        hat.add(rim);

        // 正前方精致白色珍珠蝴蝶结（颗粒感珍珠拼成）
        const pearlBow = new THREE.Group();
        pearlBow.position.set(0, 0.006, 0.112);
        const pGeo = new THREE.SphereGeometry(0.0046, 8, 8);
        // 中心结珍珠
        for (let k = -1; k <= 1; k++) {
          const p = new THREE.Mesh(pGeo, pearlMat);
          p.position.set(0, k * 0.004, 0.003);
          pearlBow.add(p);
        }
        // 左右珍珠耳环 + 下垂珍珠飘带
        [-1, 1].forEach(function (s) {
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            const p = new THREE.Mesh(pGeo, pearlMat);
            p.position.set(
              s * (0.017 + Math.cos(a) * 0.014),
              0.004 + Math.sin(a) * 0.009,
              0.002 - Math.abs(Math.cos(a)) * 0.004
            );
            pearlBow.add(p);
          }
          for (let j = 1; j <= 5; j++) {
            const p = new THREE.Mesh(pGeo, pearlMat);
            p.position.set(s * (0.006 + j * 0.0055), -0.002 - j * 0.0052, 0.002 - j * 0.0012);
            pearlBow.add(p);
          }
        });
        hat.add(pearlBow);

        head.add(hat);
        boneProps.push({ bone: head, obj: hat });
      }

      // 2. 格纹波浪围兜 + 双白绒毛球 + 深红丝绒大蝴蝶结 + 双金小铃铛（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const bibGrp = new THREE.Group();
        bibGrp.name = 'outfit_xmas_plaid_bib';
        bibGrp.position.set(0, 0.056, 0.095);
        bibGrp.rotation.x = 0.52;

        // 格纹绕颈围领
        const collarRing = buildRuffleRing(0.086, 0.094, 0.052, 0.004, 8, 44, plaidMat);
        bibGrp.add(collarRing);

        // 前胸荷叶弧形大围兜（下缘挂两颗白色小绒毛球）
        const bibFront = new THREE.Group();
        bibFront.position.set(0, -0.022, 0.118);
        bibFront.rotation.x = -0.44;

        const bibShape = new THREE.Shape();
        bibShape.moveTo(-0.088, 0.038);
        bibShape.quadraticCurveTo(0, 0.022, 0.088, 0.038);
        bibShape.quadraticCurveTo(0.094, -0.048, 0.045, -0.072);
        bibShape.quadraticCurveTo(0.0, -0.054, -0.045, -0.072);
        bibShape.quadraticCurveTo(-0.094, -0.048, -0.088, 0.038);
        const bibGeo = new THREE.ShapeGeometry(bibShape, 20);
        // 归一化 UV 让格纹清晰均匀
        const bPos = bibGeo.attributes.position;
        const bUv = new Float32Array(bPos.count * 2);
        for (let i = 0; i < bPos.count; i++) {
          bUv[i * 2] = (bPos.getX(i) + 0.1) / 0.2;
          bUv[i * 2 + 1] = (bPos.getY(i) + 0.08) / 0.14;
        }
        bibGeo.setAttribute('uv', new THREE.BufferAttribute(bUv, 2));
        const bibMesh = new THREE.Mesh(bibGeo, plaidMat);
        bibFront.add(bibMesh);

        // 下摆左右两颗雪白毛绒球
        [-1, 1].forEach(function (s) {
          const pom = new THREE.Mesh(new THREE.SphereGeometry(0.0155, 12, 10), pomMat);
          pom.position.set(s * 0.048, -0.068, 0.008);
          bibFront.add(pom);
        });

        // 深红丝绒大蝴蝶结（居中）
        [-1, 1].forEach(function (s) {
          const loop = new THREE.Mesh(new THREE.SphereGeometry(0.025, 14, 10), velvetRedMat);
          loop.scale.set(1.36, 0.84, 0.44);
          loop.position.set(s * 0.032, -0.006, 0.012);
          loop.rotation.z = -s * 0.16;
          loop.rotation.y = s * 0.18;
          bibFront.add(loop);

          const tail = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.042, 0.004), velvetRedMat);
          tail.position.set(s * 0.022, -0.034, 0.009);
          tail.rotation.z = s * 0.34;
          bibFront.add(tail);
        });
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), velvetRedMat);
        knot.scale.set(1.12, 0.94, 0.85);
        knot.position.set(0, -0.006, 0.018);
        bibFront.add(knot);

        // 双金色小圣诞铃铛（垂在丝绒结正下方，走路晃动）
        const bellPivot = new THREE.Group();
        bellPivot.position.set(0, -0.016, 0.022);
        [-1, 1].forEach(function (s) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 14, 12), goldBellMat);
          b.position.set(s * 0.011, -0.016, 0.002);
          bellPivot.add(b);
          const ridge = new THREE.Mesh(new THREE.TorusGeometry(0.0116, 0.0014, 6, 14), goldBellMat);
          ridge.rotation.x = Math.PI / 2;
          ridge.position.copy(b.position);
          bellPivot.add(ridge);
        });
        bibFront.add(bellPivot);

        bibGrp.add(bibFront);
        chest.add(bibGrp);
        boneProps.push({ bone: chest, obj: bibGrp });
        animParts.swingers.push({ pivot: bellPivot, axis: 'z', base: 0, phase: 0.5 });
      }

      // 3. 圣诞屁股铃铛
      if (addChristmasTailBell) addChristmasTailBell(cat, boneProps, animParts);

      return { id: 'xmas_plaid', rootMeshes, boneProps, animParts };
    }
  );
})();
