/**
 * 呼噜喵语馆 · 猫咪 3D 换装扩展包 第 1 组（9 套精品服装）
 * ------------------------------------------------------------
 * 1. alien        👽 三眼仔套装（荧光绿三眼触角蓝边头套 + 青绿翻领短袖）
 * 2. star_wizard  ⭐ 星星小法师（白蓝星星尖顶帽 + 鹅黄马甲白泡泡袖娃娃领）
 * 3. minnie       🎀 米妮波点套装（黑圆耳红白波点蝴蝶结发箍 + 黑红米奇背心）
 * 4. tang         🧧 新春唐装（红金黄毛边瓜皮帽 + 大红金纹盘扣马甲）
 * 5. chucky       🔪 搞怪恰吉套装（红棕假发 + 红白条纹牛仔背带 + 挥舞玩具刀假手臂）
 * 6. slytherin    🐍 斯莱特林巫师（黑色巫师尖帽 + 墨绿银条纹流苏围巾 + 院徽黑斗篷）
 * 7. reindeer     🦌 圣诞麋鹿套装（焦糖丝绒鹿角白毛边兜帽 + 红绿铃铛围巾 + 蝴蝶结）
 * 8. pope         ⛪ 猫猫教皇套装（金边猫爪教皇法冠 + 十字架红袍 + 金麦穗猫爪圣带）
 * 9. floral_dress 🌸 奶油碎花公主裙（荷叶花边领袖 + 粉蝴蝶结 + 三层蛋糕碎花裙摆）
 */
(function () {
  'use strict';
  if (!window.CatOutfits || !window.CatOutfits.registerOutfit) return;

  const CO = window.CatOutfits;
  const { buildSkinnedShell, getFabricBumpTexture } = CO.helpers;

  const texCache = {};
  function cachedTex(key, drawFn) {
    if (texCache[key]) return texCache[key];
    const W = 512, H = 512;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    drawFn(ctx, W, H);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    texCache[key] = tex;
    return tex;
  }

  function addFabricGrain(ctx, W, H, seedInit, count, alpha) {
    let s = seedInit || 13579;
    function rand() { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }
    for (let i = 0; i < (count || 14000); i++) {
      ctx.fillStyle = rand() > 0.5 ? ('rgba(255,255,255,' + (alpha || 0.05) + ')') : ('rgba(0,0,0,' + (alpha || 0.05) + ')');
      ctx.fillRect(rand() * W, rand() * H, 2, 2);
    }
  }

  // 通用短袖/无袖躯干裁剪
  function torsoMask(opts) {
    const zMin = opts.zMin != null ? opts.zMin : -0.145;
    const zMax = opts.zMax != null ? opts.zMax : 0.392;
    const frontLegY = opts.frontLegY != null ? opts.frontLegY : 0.210;
    const backLegY  = opts.backLegY  != null ? opts.backLegY  : 0.200;
    const keepFrontSleeves = !!opts.frontSleeves;
    const keepBackShorts   = !!opts.backShorts;
    const neckYMax = opts.neckYMax != null ? opts.neckYMax : 0.318;
    return function (v, x, y, z, nx, ny, nz, db, isFace) {
      if (isFace) return false;
      if (db === 4 || db === 5 || db === 6 || db >= 19) return false;
      if (z < zMin || z > zMax) return false;
      if (z > 0.318 && y > neckYMax) return false;
      if (z < -0.142 && Math.hypot(x, y - 0.295) < 0.048) return false;
      if (db === 8 || db === 9 || db === 11 || db === 12) return false;
      if ((db === 7 || db === 10) && y < (keepFrontSleeves ? 0.148 : frontLegY)) return false;
      if (db === 14 || db === 15 || db === 17 || db === 18) return false;
      if ((db === 13 || db === 16) && y < (keepBackShorts ? 0.142 : backLegY)) return false;
      return true;
    };
  }

  // 通用立体大蝴蝶结生成器
  function createBow(colorHex, dotColorHex, scale) {
    const g = new THREE.Group();
    const sc = scale || 1.0;
    let mat;
    if (dotColorHex != null) {
      const tex = cachedTex('bow_' + colorHex + '_' + dotColorHex, function (ctx, W, H) {
        ctx.fillStyle = '#' + colorHex.toString(16).padStart(6, '0');
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#' + dotColorHex.toString(16).padStart(6, '0');
        const step = 64;
        for (let y = 16; y < H; y += step) {
          for (let x = 16; x < W; x += step) {
            const ox = ((Math.floor(y / step) % 2) * 32);
            ctx.beginPath();
            ctx.arc((x + ox) % W, y, 16, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(14, 14);
      tex.needsUpdate = true;
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.02 });
    } else {
      mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.80, metalness: 0.02 });
    }

    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.bezierCurveTo(0.022, 0.040, 0.068, 0.044, 0.072, 0.008);
    wingShape.bezierCurveTo(0.074, -0.028, 0.028, -0.036, 0, -0.006);
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.016, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.006, bevelThickness: 0.006
    });
    wingGeo.translate(0, 0, -0.008);

    [-1, 1].forEach(function (side) {
      const w = new THREE.Mesh(wingGeo, mat);
      if (side < 0) w.scale.x = -1;
      w.rotation.y = -side * 0.18;
      w.rotation.z = side * 0.14;
      w.castShadow = true;
      g.add(w);
    });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.017, 14, 12), mat);
    knot.scale.set(0.95, 1.1, 0.9);
    g.add(knot);
    g.scale.setScalar(sc);
    return g;
  }

  // 通用五角星几何
  function createStarMesh(outerR, innerR, depth, colorHex) {
    const sh = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = (i % 2 === 0) ? outerR : innerR;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
    }
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, {
      depth: depth, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.003, bevelThickness: 0.003
    });
    geo.translate(0, 0, -depth * 0.5);
    const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.85, metalness: 0.04 });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    return m;
  }

  // =========================================================================
  // 1. 👽 三眼仔套装 (alien)
  // =========================================================================
  CO.registerOutfit(
    { id: 'alien', name: '三眼仔套装', icon: '👽', desc: '荧光绿三眼触角帽 + 青绿翻领短袖' },
    function buildAlienOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const bodyTex = cachedTex('alien_body', function (ctx, W, H) {
        ctx.fillStyle = '#9fe838';
        ctx.fillRect(0, 0, W, H);
        // 深绿腰带环绕
        ctx.fillStyle = '#1f8a4c';
        ctx.fillRect(0.32 * W, 0, 0.08 * W, H);
        // 两侧深绿肩条
        ctx.fillRect(0.68 * W, 0.18 * H, 0.24 * W, 0.045 * H);
        ctx.fillRect(0.68 * W, 0.775 * H, 0.24 * W, 0.045 * H);
        // 胸前中线白色门襟与小圆扣
        ctx.fillStyle = '#7ad426';
        ctx.fillRect(0.55 * W, 0.485 * H, 0.40 * W, 0.03 * H);
        ctx.fillStyle = '#ffffff';
        [0.66, 0.78, 0.89].forEach(function (u) {
          ctx.beginPath();
          ctx.arc(u * W, 0.50 * H, 10, 0, Math.PI * 2);
          ctx.fill();
        });
        addFabricGrain(ctx, W, H, 1011, 14000, 0.04);
      });

      const body = buildSkinnedShell(cat, {
        name: 'outfit_alien_body',
        map: bodyTex,
        fixSeamV: true,
        roughness: 0.88,
        maskFn: torsoMask({ zMin: -0.11, zMax: 0.392, frontSleeves: true, backShorts: false }),
        offsetFn: function (v, x, y, z, nx, ny, nz, db) {
          return (db === 7 || db === 10) && y < 0.175 ? 0.0165 : 0.0138;
        }
      });
      if (body) { cat.catRoot.add(body); rootMeshes.push(body); }

      // 胸前青绿翻领
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const g = new THREE.Group();
        const colMat = new THREE.MeshStandardMaterial({ color: 0x9ce635, roughness: 0.86, bumpMap: getFabricBumpTexture(), bumpScale: 0.002 });
        const sh = new THREE.Shape();
        sh.moveTo(0, 0.014);
        sh.bezierCurveTo(0.030, 0.018, 0.072, 0.004, 0.072, -0.026);
        sh.bezierCurveTo(0.062, -0.046, 0.024, -0.050, 0.006, -0.028);
        const fGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.003, bevelThickness: 0.003 });
        [-1, 1].forEach(function (s) {
          const m = new THREE.Mesh(fGeo, colMat);
          if (s < 0) m.scale.x = -1;
          m.position.set(s * 0.006, 0.020, 0.172);
          m.rotation.set(0.32, s * 0.44, -s * 0.08);
          g.add(m);
        });
        chest.add(g);
        boneProps.push({ bone: chest, obj: g });
      }

      // 头部三眼仔毛绒头套帽（蓝边 + 3只大眼睛 + 尖耳 + 顶触角）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const cap = new THREE.Group();
        cap.position.set(0, 0.068, 0.006);
        cap.rotation.x = -0.10;

        const limeMat = new THREE.MeshStandardMaterial({ color: 0xa6ec32, roughness: 0.92, bumpMap: getFabricBumpTexture(), bumpScale: 0.003 });
        const blueRimMat = new THREE.MeshStandardMaterial({ color: 0x1a74b8, roughness: 0.86 });
        const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
        const blackMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.25 });

        // 半球帽冠
        const crown = new THREE.Mesh(new THREE.SphereGeometry(0.106, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), limeMat);
        crown.scale.set(1.06, 0.88, 1.06);
        crown.position.y = -0.012;
        crown.castShadow = true;
        cap.add(crown);

        // 蓝色帽口滚边
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.011, 10, 28), blueRimMat);
        rim.rotation.x = Math.PI / 2;
        rim.scale.set(1.05, 1.04, 1.0);
        rim.position.y = -0.008;
        cap.add(rim);

        // 3 只标志性圆圆大眼
        [-1, 0, 1].forEach(function (idx) {
          const eg = new THREE.Group();
          const ang = idx * 0.44;
          eg.position.set(Math.sin(ang) * 0.105, 0.020 + (idx === 0 ? 0.008 : 0), Math.cos(ang) * 0.104);
          eg.rotation.y = ang;
          eg.rotation.x = -0.22;
          const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 12), whiteMat);
          eyeW.scale.set(1.0, 0.86, 0.38);
          eg.add(eyeW);
          const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 10), blackMat);
          pupil.scale.set(1.0, 0.9, 0.5);
          pupil.position.z = 0.007;
          eg.add(pupil);
          cap.add(eg);
        });

        // 两侧尖尖外星人小耳朵
        [-1, 1].forEach(function (side) {
          const ear = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.072, 12), limeMat);
          ear.position.set(side * 0.118, 0.026, -0.004);
          ear.rotation.z = -side * 0.72;
          ear.castShadow = true;
          cap.add(ear);
        });

        // 头顶一根触角 + 圆球
        const antPivot = new THREE.Group();
        antPivot.position.set(0, 0.076, 0.005);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.010, 0.070, 10), limeMat);
        stem.position.y = 0.035;
        antPivot.add(stem);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.019, 14, 12), limeMat);
        ball.position.y = 0.074;
        ball.castShadow = true;
        antPivot.add(ball);
        cap.add(antPivot);
        animParts.antennae.push({ pivot: antPivot, side: 1 });

        head.add(cap);
        boneProps.push({ bone: head, obj: cap });
      }

      return { id: 'alien', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 2. ⭐ 星星小法师套装 (star_wizard)
  // =========================================================================
  CO.registerOutfit(
    { id: 'star_wizard', name: '星星小法师', icon: '⭐', desc: '白蓝星星尖顶帽 + 鹅黄马甲白泡泡袖' },
    function buildStarWizardOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const bodyTex = cachedTex('star_wizard_body', function (ctx, W, H) {
        // 鹅黄马甲底
        ctx.fillStyle = '#f8d86b';
        ctx.fillRect(0, 0, W, H);
        // 后背浅灰蓝小裙摆拼接（u < 0.34）
        ctx.fillStyle = '#c9d7e3';
        ctx.fillRect(0, 0, 0.34 * W, H);
        // 鹅黄滚边
        ctx.fillStyle = '#f2c84b';
        ctx.fillRect(0, 0, 0.035 * W, H);
        // 两侧奶油白泡泡短袖区（v ∈ [0.22, 0.38] 和 [0.62, 0.78]，u ∈ [0.46, 0.85]）
        ctx.fillStyle = '#fcf8f0';
        ctx.fillRect(0.45 * W, 0.21 * H, 0.42 * W, 0.17 * H);
        ctx.fillRect(0.45 * W, 0.62 * H, 0.42 * W, 0.17 * H);
        // 正面门襟与木质小圆扣
        ctx.fillStyle = '#e8ba42';
        ctx.fillRect(0.45 * W, 0.486 * H, 0.46 * W, 0.028 * H);
        ctx.fillStyle = '#d99838';
        [0.62, 0.74, 0.85].forEach(function (u) {
          ctx.beginPath();
          ctx.arc(u * W, 0.50 * H, 10, 0, Math.PI * 2);
          ctx.fill();
        });
        addFabricGrain(ctx, W, H, 2022, 12000, 0.04);
      });

      const body = buildSkinnedShell(cat, {
        name: 'outfit_star_body',
        map: bodyTex,
        fixSeamV: true,
        roughness: 0.90,
        maskFn: torsoMask({ zMin: -0.16, zMax: 0.392, frontSleeves: true, backShorts: false }),
        offsetFn: function (v, x, y, z, nx, ny, nz, db) {
          return (db === 7 || db === 10) && y < 0.185 ? 0.018 : 0.014;
        }
      });
      if (body) { cat.catRoot.add(body); rootMeshes.push(body); }

      // 胸前奶油白大娃娃领
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const g = new THREE.Group();
        const colMat = new THREE.MeshStandardMaterial({ color: 0xfdf9f2, roughness: 0.88 });
        const sh = new THREE.Shape();
        sh.moveTo(0, 0.016);
        sh.bezierCurveTo(0.032, 0.020, 0.080, 0.008, 0.082, -0.028);
        sh.bezierCurveTo(0.075, -0.058, 0.032, -0.062, 0.008, -0.036);
        const fGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.004, bevelThickness: 0.004 });
        [-1, 1].forEach(function (s) {
          const m = new THREE.Mesh(fGeo, colMat);
          if (s < 0) m.scale.x = -1;
          m.position.set(s * 0.005, 0.022, 0.174);
          m.rotation.set(0.32, s * 0.45, -s * 0.10);
          g.add(m);
        });
        chest.add(g);
        boneProps.push({ bone: chest, obj: g });
      }

      // 头部奶油白+淡蓝星星尖顶小巫师帽 + 帽尖小星星
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const hat = new THREE.Group();
        hat.position.set(0, 0.084, 0.006);
        hat.rotation.x = -0.12;

        const hatTex = cachedTex('star_hat_tex', function (ctx, W, H) {
          ctx.fillStyle = '#fbf7f0';
          ctx.fillRect(0, 0, W, H);
          // 顶部浅天蓝
          ctx.fillStyle = '#b9d6eb';
          ctx.fillRect(0, 0, W, H * 0.28);
          // 底部淡粉黄缎带
          ctx.fillStyle = '#fce1e4';
          ctx.fillRect(0, H * 0.72, W, H * 0.12);
          // 满天淡黄小星星
          ctx.fillStyle = '#f8d25a';
          for (let i = 0; i < 24; i++) {
            const sx = (i * 73 + 28) % W;
            const sy = H * 0.30 + ((i * 59) % Math.floor(H * 0.46));
            ctx.beginPath();
            for (let k = 0; k < 10; k++) {
              const r = (k % 2 === 0) ? 14 : 6;
              const a = (k / 10) * Math.PI * 2;
              const px = sx + Math.cos(a) * r, py = sy + Math.sin(a) * r;
              if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();
          }
        });
        const hatMat = new THREE.MeshStandardMaterial({ map: hatTex, roughness: 0.90 });
        const brimMat = new THREE.MeshStandardMaterial({ color: 0xfaf5eb, roughness: 0.90, side: THREE.DoubleSide });
        const rimBlueMat = new THREE.MeshStandardMaterial({ color: 0xa6c4db, roughness: 0.88 });

        // 宽大柔和微卷帽檐
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.160, 0.012, 28), brimMat);
        brim.position.y = -0.002;
        brim.castShadow = true;
        hat.add(brim);

        const brimEdge = new THREE.Mesh(new THREE.TorusGeometry(0.153, 0.008, 8, 32), rimBlueMat);
        brimEdge.rotation.x = Math.PI / 2;
        brimEdge.position.y = -0.004;
        hat.add(brimEdge);

        // 圆锥尖顶帽身
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.195, 24), hatMat);
        cone.position.y = 0.095;
        cone.castShadow = true;
        hat.add(cone);

        // 帽尖立体亮黄小星星
        const topStar = createStarMesh(0.032, 0.015, 0.012, 0xf8d24c);
        topStar.position.set(0, 0.205, 0);
        hat.add(topStar);

        head.add(hat);
        boneProps.push({ bone: head, obj: hat });
      }

      return { id: 'star_wizard', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 3. 🎀 米妮波点套装 (minnie)
  // =========================================================================
  CO.registerOutfit(
    { id: 'minnie', name: '米妮波点套装', icon: '🎀', desc: '圆耳红白波点蝴蝶结 + 米奇黑红背心' },
    function buildMinnieOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const bodyTex = cachedTex('minnie_body', function (ctx, W, H) {
        // 经典纯黑背心底
        ctx.fillStyle = '#1b1b1e';
        ctx.fillRect(0, 0, W, H);
        // 后摆亮红滚边裙摆
        ctx.fillStyle = '#d91c24';
        ctx.fillRect(0, 0, 0.24 * W, H);
        // 胸前白色圆底 + 卡通米奇大头笑脸（v=0.5 为正胸中线，u ∈ [0.46, 0.90]）
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(0.68 * W, 0.50 * H, 0.22 * W, 0.16 * H, 0, 0, Math.PI * 2);
        ctx.fill();

        // 米奇头轮廓（黑色双圆耳+头）
        ctx.fillStyle = '#151518';
        ctx.beginPath(); ctx.arc(0.76 * W, 0.41 * H, 28, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0.76 * W, 0.59 * H, 28, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0.66 * W, 0.50 * H, 46, 0, Math.PI * 2); ctx.fill();
        // 肉色小脸
        ctx.fillStyle = '#fbd4b4';
        ctx.beginPath(); ctx.ellipse(0.64 * W, 0.50 * H, 32, 30, 0, 0, Math.PI * 2); ctx.fill();
        // 大眼与笑嘴
        ctx.fillStyle = '#111111';
        ctx.beginPath(); ctx.ellipse(0.68 * W, 0.47 * H, 10, 6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0.68 * W, 0.53 * H, 10, 6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0.62 * W, 0.50 * H, 7, 10, 0, 0, Math.PI * 2); ctx.fill();
        // 红色笑口
        ctx.fillStyle = '#e02828';
        ctx.beginPath(); ctx.arc(0.57 * W, 0.50 * H, 12, 0, Math.PI * 2); ctx.fill();
        addFabricGrain(ctx, W, H, 3033, 12000, 0.04);
      });

      const body = buildSkinnedShell(cat, {
        name: 'outfit_minnie_body',
        map: bodyTex,
        fixSeamV: true,
        roughness: 0.88,
        maskFn: torsoMask({ zMin: -0.145, zMax: 0.392, frontSleeves: false, backShorts: false }),
        offsetFn: function () { return 0.0142; }
      });
      if (body) { cat.catRoot.add(body); rootMeshes.push(body); }

      // 头部米妮大黑圆耳 + 红底白波点大蝴蝶结发箍
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const band = new THREE.Group();
        band.position.set(0, 0.084, 0.012);

        const blackPlush = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.92, bumpMap: getFabricBumpTexture(), bumpScale: 0.003 });
        // 发箍弧
        const arc = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.009, 8, 24, Math.PI), blackPlush);
        arc.position.y = -0.042;
        band.add(arc);

        // 两只饱满大黑圆耳
        [-1, 1].forEach(function (side) {
          const ear = new THREE.Mesh(new THREE.SphereGeometry(0.046, 18, 14), blackPlush);
          ear.scale.set(1.0, 1.0, 0.36);
          ear.position.set(side * 0.086, 0.046, 0.0);
          ear.castShadow = true;
          band.add(ear);
        });

        // 中央饱满红底白波点大蝴蝶结
        const bow = createBow(0xdc1e26, 0xffffff, 1.25);
        bow.position.set(0, 0.042, 0.014);
        band.add(bow);

        head.add(band);
        boneProps.push({ bone: head, obj: band });
      }

      return { id: 'minnie', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 4. 🧧 新春唐装 (tang)
  // =========================================================================
  CO.registerOutfit(
    { id: 'tang', name: '新春唐装', icon: '🧧', desc: '红金毛边瓜皮帽 + 大红金纹盘扣马甲' },
    function buildTangOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const bodyTex = cachedTex('tang_body', function (ctx, W, H) {
        // 丝绸喜庆中国红
        ctx.fillStyle = '#c41016';
        ctx.fillRect(0, 0, W, H);
        // 领口与下摆暗红滚边
        ctx.fillStyle = '#8f0a10';
        ctx.fillRect(0, 0, 0.05 * W, H);
        ctx.fillRect(0.95 * W, 0, 0.05 * W, H);
        // 门襟立条
        ctx.fillStyle = '#a30d12';
        ctx.fillRect(0.28 * W, 0.482 * H, 0.68 * W, 0.036 * H);
        // 古典金色团花暗纹（祥云福寿圆纹）
        const medallions = [
          [0.24, 0.22], [0.24, 0.78], [0.56, 0.16], [0.56, 0.84],
          [0.64, 0.42], [0.64, 0.58], [0.40, 0.50], [0.80, 0.26], [0.80, 0.74]
        ];
        medallions.forEach(function (m) {
          const cx = m[0] * W, cy = m[1] * H;
          ctx.strokeStyle = '#e8b944';
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.stroke();
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(cx, cy, 20, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.stroke();
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(ang) * 10, cy + Math.sin(ang) * 10);
            ctx.lineTo(cx + Math.cos(ang) * 28, cy + Math.sin(ang) * 28);
            ctx.stroke();
          }
        });
        addFabricGrain(ctx, W, H, 4044, 10000, 0.035);
      });

      const body = buildSkinnedShell(cat, {
        name: 'outfit_tang_body',
        map: bodyTex,
        fixSeamV: true,
        roughness: 0.48, // 丝绸锦缎微光泽
        metalness: 0.12,
        maskFn: torsoMask({ zMin: -0.14, zMax: 0.392, frontSleeves: false, backShorts: false }),
        offsetFn: function () { return 0.014; }
      });
      if (body) { cat.catRoot.add(body); rootMeshes.push(body); }

      // 胸前立体中式盘扣
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const g = new THREE.Group();
        const redSilk = new THREE.MeshStandardMaterial({ color: 0xb80e14, roughness: 0.45, metalness: 0.1 });
        [0.012, -0.048].forEach(function (yy) {
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.064, 10), redSilk);
          bar.rotation.z = Math.PI / 2;
          bar.position.set(0, yy, 0.180);
          g.add(bar);
          const knot = new THREE.Mesh(new THREE.SphereGeometry(0.010, 12, 10), redSilk);
          knot.position.set(0, yy, 0.183);
          g.add(knot);
        });
        chest.add(g);
        boneProps.push({ bone: chest, obj: g });
      }

      // 头部大红丝绸瓜皮帽（鹅黄毛绒滚边 + 金色团寿纹 + 顶珠）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const cap = new THREE.Group();
        cap.position.set(0, 0.074, 0.006);
        cap.rotation.x = -0.10;

        const hatTex = cachedTex('tang_hat', function (ctx, W, H) {
          ctx.fillStyle = '#c81018';
          ctx.fillRect(0, 0, W, H);
          // 6瓣缝线
          ctx.strokeStyle = '#8a080d';
          ctx.lineWidth = 4;
          for (let i = 0; i < 6; i++) {
            ctx.beginPath(); ctx.moveTo((i / 6) * W, 0); ctx.lineTo((i / 6) * W, H); ctx.stroke();
          }
          // 正中大金福/寿团纹
          ctx.strokeStyle = '#f2c744';
          ctx.lineWidth = 6;
          [0.25, 0.75].forEach(function (u) {
            const cx = u * W, cy = H * 0.58;
            ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(cx - 22, cy); ctx.lineTo(cx + 22, cy); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(cx, cy - 22); ctx.lineTo(cx, cy + 22); ctx.stroke();
          });
        });

        const crown = new THREE.Mesh(
          new THREE.SphereGeometry(0.098, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
          new THREE.MeshStandardMaterial({ map: hatTex, roughness: 0.46, metalness: 0.14 })
        );
        crown.scale.set(1.06, 0.86, 1.06);
        crown.castShadow = true;
        cap.add(crown);

        // 蓬松鹅黄色毛绒帽檐一圈
        const furRim = new THREE.Mesh(
          new THREE.TorusGeometry(0.102, 0.022, 12, 32),
          new THREE.MeshStandardMaterial({ color: 0xf7df7c, roughness: 0.96, bumpMap: getFabricBumpTexture(), bumpScale: 0.004 })
        );
        furRim.rotation.x = Math.PI / 2;
        furRim.scale.set(1.06, 1.05, 1.0);
        furRim.position.y = 0.006;
        furRim.castShadow = true;
        cap.add(furRim);

        // 帽顶明黄小绒球顶珠
        const topBall = new THREE.Mesh(
          new THREE.SphereGeometry(0.017, 14, 12),
          new THREE.MeshStandardMaterial({ color: 0xffd528, roughness: 0.85 })
        );
        topBall.position.y = 0.092;
        cap.add(topBall);

        head.add(cap);
        boneProps.push({ bone: head, obj: cap });
      }

      return { id: 'tang', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 5. 🔪 搞怪恰吉套装 (chucky)
  // =========================================================================
  CO.registerOutfit(
    { id: 'chucky', name: '搞怪恰吉套装', icon: '🔪', desc: '红白条纹牛仔背带 + 炸毛假发 + 举刀假手臂' },
    function buildChuckyOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const bodyTex = cachedTex('chucky_body', function (ctx, W, H) {
        // 红白横向条纹上衣底
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#d62020';
        for (let x = 0; x < W; x += 36) {
          ctx.fillRect(x, 0, 18, H);
        }
        // 深蓝牛仔背带裤后半身 + 胸前牛仔兜布
        const DENIM = '#344c78';
        ctx.fillStyle = DENIM;
        ctx.fillRect(0, 0, 0.42 * W, H);
        ctx.fillRect(0.40 * W, 0.38 * H, 0.42 * W, 0.24 * H);
        // 牛仔背带两条
        ctx.strokeStyle = DENIM;
        ctx.lineWidth = 24;
        ctx.beginPath(); ctx.moveTo(0.80 * W, 0.40 * H); ctx.lineTo(0.40 * W, 0.16 * H); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0.80 * W, 0.60 * H); ctx.lineTo(0.40 * W, 0.84 * H); ctx.stroke();
        // 两颗大红纽扣
        ctx.fillStyle = '#d61d1d';
        ctx.beginPath(); ctx.arc(0.78 * W, 0.41 * H, 15, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0.78 * W, 0.59 * H, 15, 0, Math.PI * 2); ctx.fill();
        // 胸前 Good Guys 装饰字块
        ctx.fillStyle = '#781d2b';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.save();
        ctx.translate(0.62 * W, 0.50 * H);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText('Good Guys', 0, 6);
        ctx.restore();
        addFabricGrain(ctx, W, H, 5055, 14000, 0.05);
      });

      const body = buildSkinnedShell(cat, {
        name: 'outfit_chucky_body',
        map: bodyTex,
        fixSeamV: true,
        roughness: 0.90,
        maskFn: torsoMask({ zMin: -0.175, zMax: 0.392, frontSleeves: true, backShorts: true }),
        offsetFn: function () { return 0.0145; }
      });
      if (body) { cat.catRoot.add(body); rootMeshes.push(body); }

      // 胸前左右两只灵魂搞怪立体假手臂（红白条纹袖子 + 白胖手 + 右手高举卡通银红小玩具菜刀！）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const stripeTex = cachedTex('chucky_sleeve', function (ctx, W, H) {
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
          ctx.fillStyle = '#d92020';
          for (let y = 0; y < H; y += 64) ctx.fillRect(0, y, W, 32);
        });
        const sleeveMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.88 });
        const handMat = new THREE.MeshStandardMaterial({ color: 0xf7f7f7, roughness: 0.92 });
        const handleMat = new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.6 });
        const bladeMat = new THREE.MeshStandardMaterial({ color: 0xc8ced6, roughness: 0.3, metalness: 0.65 });
        const redEdgeMat = new THREE.MeshStandardMaterial({ color: 0xe62229, roughness: 0.5 });

        // 右假手（高举小玩具刀，走路会一颠一颠挥舞！）
        const rightPivot = new THREE.Group();
        rightPivot.position.set(-0.115, 0.005, 0.140);
        const rCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(-0.075, 0.015, 0.045),
          new THREE.Vector3(-0.095, 0.088, 0.085)
        ]);
        const rArm = new THREE.Mesh(new THREE.TubeGeometry(rCurve, 14, 0.028, 10, false), sleeveMat);
        rArm.castShadow = true;
        rightPivot.add(rArm);
        const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.030, 12, 10), handMat);
        rHand.position.set(-0.095, 0.095, 0.088);
        rightPivot.add(rHand);

        // 卡通小玩具刀
        const knife = new THREE.Group();
        knife.position.set(-0.095, 0.112, 0.095);
        knife.rotation.set(0.15, 0.25, -0.58);
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.052, 0.012), handleMat);
        knife.add(handle);
        const bladeShape = new THREE.Shape();
        bladeShape.moveTo(-0.006, 0.024);
        bladeShape.lineTo(0.018, 0.024);
        bladeShape.quadraticCurveTo(0.022, 0.095, -0.006, 0.132);
        bladeShape.closePath();
        const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(bladeShape, { depth: 0.004, bevelEnabled: false }), bladeMat);
        blade.position.z = -0.002;
        knife.add(blade);
        // 严格贴合刀刃弧线的血迹窄带（与 bladeShape 同一条贝塞尔曲线，绝不错位）
        const bloodShape = new THREE.Shape();
        bloodShape.moveTo(0.011, 0.036);
        bloodShape.lineTo(0.0185, 0.036);
        bloodShape.quadraticCurveTo(0.022, 0.095, -0.006, 0.132);
        bloodShape.quadraticCurveTo(0.014, 0.092, 0.011, 0.036);
        bloodShape.closePath();
        const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(bloodShape, { depth: 0.0048, bevelEnabled: false }), redEdgeMat);
        edge.position.z = -0.0024;
        knife.add(edge);
        rightPivot.add(knife);

        chest.add(rightPivot);
        boneProps.push({ bone: chest, obj: rightPivot });
        animParts.swingers.push({ pivot: rightPivot, axis: 'x', base: 0, phase: 0 });

        // 左假手（自然向前垂下摆动）
        const leftPivot = new THREE.Group();
        leftPivot.position.set(0.115, 0.005, 0.140);
        const lCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0.072, -0.015, 0.055),
          new THREE.Vector3(0.058, -0.075, 0.095)
        ]);
        const lArm = new THREE.Mesh(new THREE.TubeGeometry(lCurve, 14, 0.028, 10, false), sleeveMat);
        lArm.castShadow = true;
        leftPivot.add(lArm);
        const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.030, 12, 10), handMat);
        lHand.position.set(0.055, -0.085, 0.100);
        leftPivot.add(lHand);

        chest.add(leftPivot);
        boneProps.push({ bone: chest, obj: leftPivot });
        animParts.swingers.push({ pivot: leftPivot, axis: 'x', base: 0, phase: Math.PI });
      }

      // 头部一圈红棕色蓬松假发
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const wig = new THREE.Group();
        const hairMat = new THREE.MeshStandardMaterial({ color: 0xa6441c, roughness: 0.96, bumpMap: getFabricBumpTexture(), bumpScale: 0.005 });
        for (let i = 0; i < 11; i++) {
          const a = -Math.PI * 0.65 + (i / 10) * Math.PI * 1.30;
          const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.038 + (i % 2) * 0.008, 10, 8), hairMat);
          tuft.position.set(Math.sin(a) * 0.108, 0.022 + Math.cos(a) * 0.072, -0.038 - Math.abs(Math.sin(a)) * 0.015);
          tuft.castShadow = true;
          wig.add(tuft);
        }
        head.add(wig);
        boneProps.push({ bone: head, obj: wig });
      }

      return { id: 'chucky', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 6. 🐍 斯莱特林魔法学院套装 (slytherin)
  // 真正的霍格沃茨魔法斗篷：宽大 A 字垂坠波浪褶皱黑斗篷 + 正面微敞对襟与小黑扣
  // + 墨绿丝绸翻领内衬 + 左胸立体斯莱特林蛇院徽章 + 后背连帽 + 连续墨绿银条纹流苏围巾
  // =========================================================================
  CO.registerOutfit(
    { id: 'slytherin', name: '斯莱特林巫师', icon: '🐍', desc: '黑尖顶巫师帽 + 墨绿银条围巾 + 霍格沃茨斗篷' },
    function buildSlytherinOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      // 1. 肩背黑色薄内衬（仅包覆上肩背，保证肩头衔接自然不穿模，不包肚皮避免紧身衣感）
      const shoulderCap = buildSkinnedShell(cat, {
        name: 'outfit_slytherin_shoulders',
        color: 0x090a0d,
        roughness: 0.90,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (isFace) return false;
          if (db === 4 || db === 5 || db === 6 || db >= 19) return false;
          if (z < -0.15 || z > 0.345) return false;
          if (y < 0.255) return false; // 仅覆盖肩背上半部，下方完全交给飘逸斗篷！
          return true;
        },
        offsetFn: function () { return 0.0145; }
      });
      if (shoulderCap) { cat.catRoot.add(shoulderCap); rootMeshes.push(shoulderCap); }

      // 2. 真正的霍格沃茨宽大 A 字垂坠大斗篷（挂在 spine_mid 上，包覆两侧与后背，正面微敞对襟）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const capeGroup = new THREE.Group();
        capeGroup.name = 'outfit_slytherin_cape';
        // spine_mid 在 [0, 0.285, 0.055]；斗篷从肩背向下呈优雅 A 字伞状垂落到小腿处
        capeGroup.position.set(0, 0.012, 0.010);

        // 斗篷外表面高清贴图：纯黑丝绒布面 + 左前襟绣制斯莱特林银绿蛇院盾牌徽章（零悬空、100% 随褶皱贴合！）
        const capeOuterTex = cachedTex('slytherin_cape_outer_emb', function (ctx, W, H) {
          ctx.fillStyle = '#121418';
          ctx.fillRect(0, 0, W, H);
          addFabricGrain(ctx, W, H, 6262, 16000, 0.035);

          // 左前襟位置：u ≈ 0.055（紧靠左前门襟）, uv.y = 1 - v ≈ 0.36（胸偏下显眼处）
          // 注意 Canvas y=0 在顶部（对应 uv.y=1 -> v=0 领口），所以 v=0.62 对应 y = 0.62 * H
          const cx = 0.058 * W, cy = 0.64 * H;
          const bw = 0.078 * W, bh = 0.175 * H;
          ctx.save();
          ctx.translate(cx, cy);
          // 盾牌底
          ctx.fillStyle = '#0f572f';
          ctx.beginPath();
          ctx.moveTo(-bw * 0.5, -bh * 0.48);
          ctx.lineTo( bw * 0.5, -bh * 0.48);
          ctx.lineTo( bw * 0.5,  bh * 0.10);
          ctx.quadraticCurveTo( bw * 0.46, bh * 0.44, 0, bh * 0.52);
          ctx.quadraticCurveTo(-bw * 0.46, bh * 0.44, -bw * 0.5, bh * 0.10);
          ctx.closePath();
          ctx.fill();
          // 银色盾牌外框
          ctx.strokeStyle = '#e2e8ee';
          ctx.lineWidth = 3.5;
          ctx.stroke();
          // 银色小蛇 S 纹章
          ctx.strokeStyle = '#f4f8fb';
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo( bw * 0.16, -bh * 0.24);
          ctx.bezierCurveTo(-bw * 0.26, -bh * 0.28, -bw * 0.26, 0, 0, bh * 0.02);
          ctx.bezierCurveTo( bw * 0.28,  bh * 0.04,  bw * 0.26, bh * 0.28, -bw * 0.16, bh * 0.26);
          ctx.stroke();
          // 底部金色学院绶带
          ctx.fillStyle = '#e0b84c';
          ctx.fillRect(-bw * 0.34, bh * 0.31, bw * 0.68, bh * 0.11);
          ctx.restore();
        });
        capeOuterTex.wrapS = THREE.ClampToEdgeWrapping;
        capeOuterTex.wrapT = THREE.ClampToEdgeWrapping;

        const outerBlkMat = new THREE.MeshStandardMaterial({
          map: capeOuterTex,
          roughness: 0.90,
          metalness: 0.02,
          bumpMap: getFabricBumpTexture(),
          bumpScale: 0.0022,
          side: THREE.FrontSide
        });
        const innerGreenMat = new THREE.MeshStandardMaterial({
          color: 0x0e4727,
          roughness: 0.78,
          metalness: 0.04,
          side: THREE.BackSide
        });

        // 真正圆弧披肩式霍格沃茨斗篷：顶部圆润覆盖整个猫背脊线，顺肩背曲面自然向两侧与后臀 A 字垂坠展开！
        function buildCapeGeometry(extraScale) {
          const segU = 48; // 环绕分段
          const segV = 16; // 从背脊到下摆垂坠分段
          const positions = [];
          const uvs = [];
          const indices = [];

          for (let iv = 0; iv <= segV; iv++) {
            const v = iv / segV; // 0 = 背脊顶中线/领口, 0.28 = 肩峰圆弧, 1.0 = 飘逸斗篷下摆
            let rx, rzFront, rzBack, yBase, flare;
            if (v <= 0.28) {
              // 圆润肩背拱顶（彻底告别平口圆桶！）
              const a = (v / 0.28) * (Math.PI * 0.5); // 0 -> PI/2
              const s = Math.sin(a);
              const c = Math.cos(a);
              rx = 0.015 + s * 0.132;
              rzFront = 0.105 + s * 0.220;
              rzBack  = 0.060 + s * 0.180;
              yBase = 0.095 + c * 0.042; // 脊背最高点 y=0.137 平滑过渡到肩侧 y=0.095
              flare = 0;
            } else {
              // 从肩侧向下自然 A 字飘逸垂坠
              const dv = (v - 0.28) / 0.72; // 0 -> 1
              flare = Math.pow(dv, 1.12);
              rx = 0.147 + flare * 0.072;
              rzFront = 0.325 + flare * 0.042;
              rzBack  = 0.240 + flare * 0.072;
              yBase = 0.095 - dv * 0.245;
            }

            for (let iu = 0; iu <= segU; iu++) {
              const u = iu / segU;
              // 正面胸口扣紧并更靠拢胸前，仅保留一道优雅微敞倒 V 缝
              const dvOpen = Math.max(0, (v - 0.22) / 0.78);
              const openGap = 0.06 + dvOpen * 0.15;
              const theta = openGap + u * (Math.PI * 2 - openGap * 2);

              const sinT = Math.sin(theta);
              const cosT = Math.cos(theta);

              // 下摆自然布料波浪垂褶
              const pleat = Math.sin(u * Math.PI * 10) * 0.010 * flare + Math.cos(u * Math.PI * 6) * 0.005 * flare;
              const rz = cosT >= 0 ? rzFront : rzBack;

              let px = sinT * (rx + pleat) * extraScale;
              let pz = cosT * (rz + pleat) * extraScale;
              // 后摆自然微垂，后正中微拱让尾巴顺滑探出
              const backDrop = (cosT < 0) ? (-cosT * 0.018 * flare) : 0;
              let py = yBase - backDrop;
              // 顶部贴背时稍微随背脊前后平顺拉长
              if (v <= 0.28) {
                py += (1 - v / 0.28) * 0.004;
              }

              positions.push(px, py, pz);
              uvs.push(u, 1 - v);
            }
          }

          for (let iv = 0; iv < segV; iv++) {
            for (let iu = 0; iu < segU; iu++) {
              const a = iv * (segU + 1) + iu;
              const b = a + 1;
              const c = a + (segU + 1);
              const d = c + 1;
              indices.push(a, c, b, b, c, d);
            }
          }

          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          g.setIndex(indices);
          g.computeVertexNormals();
          return g;
        }

        const capeGeoOuter = buildCapeGeometry(1.0);
        const capeOuter = new THREE.Mesh(capeGeoOuter, outerBlkMat);
        capeOuter.castShadow = true;
        capeOuter.receiveShadow = true;
        capeGroup.add(capeOuter);

        // 内层墨绿色丝绸里衬（略微内缩 0.985 避免 Z-fighting，正面敞开处与下摆隐约露出高级墨绿内衬！）
        const capeInner = new THREE.Mesh(buildCapeGeometry(0.985), innerGreenMat);
        capeGroup.add(capeInner);

        // 后背经典巫师袍垂帽（挂在后颈背上，外黑内绿）
        const backHood = new THREE.Mesh(
          new THREE.ConeGeometry(0.082, 0.135, 16, 1, false),
          outerBlkMat
        );
        backHood.scale.set(1.15, 1.0, 0.48);
        backHood.position.set(0, 0.125, -0.045);
        backHood.rotation.x = -Math.PI * 0.62;
        backHood.castShadow = true;
        capeGroup.add(backHood);



        spineMid.add(capeGroup);
        boneProps.push({ bone: spineMid, obj: capeGroup });
        animParts.swingers.push({ pivot: capeGroup, axis: 'z', base: 0, phase: 0.2 });
      }

      // 3. 胸前墨绿丝绸大翻领 + 对襟小黑扣 + 左胸立体斯莱特林蛇院徽章 + 连续墨绿银条纹流苏围巾
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const chestGroup = new THREE.Group();
        const greenSilkMat = new THREE.MeshStandardMaterial({ color: 0x0e4d2a, roughness: 0.72, metalness: 0.06, side: THREE.DoubleSide });
        const blackClaspMat = new THREE.MeshStandardMaterial({ color: 0x181a1e, roughness: 0.45, metalness: 0.15 });

        // 3a. 左右两片墨绿丝绸 V 形大翻领（露出在围巾下方、斗篷胸口两侧）
        const lapelShape = new THREE.Shape();
        lapelShape.moveTo(0, 0.025);
        lapelShape.lineTo(0.058, 0.032);
        lapelShape.quadraticCurveTo(0.068, -0.015, 0.022, -0.048);
        lapelShape.lineTo(0, -0.032);
        lapelShape.closePath();
        const lapelGeo = new THREE.ExtrudeGeometry(lapelShape, { depth: 0.005, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.002, bevelThickness: 0.002 });
        [-1, 1].forEach(function (side) {
          const lp = new THREE.Mesh(lapelGeo, greenSilkMat);
          if (side < 0) lp.scale.x = -1;
          lp.position.set(side * 0.004, -0.010, 0.198);
          lp.rotation.set(0.18, side * 0.34, -side * 0.12);
          chestGroup.add(lp);
        });

        // 3b. 正胸口对襟小黑纽扣（系住斗篷前襟）
        const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 10), blackClaspMat);
        clasp.scale.set(1.1, 1.1, 0.65);
        clasp.position.set(0, -0.042, 0.205);
        chestGroup.add(clasp);



        // 3d. 连续绕颈墨绿+银灰条纹针织围巾环 + 折结 + 流苏垂尾
        const scarfRingTex = cachedTex('slytherin_scarf_ring', function (ctx, W, H) {
          ctx.fillStyle = '#145431'; ctx.fillRect(0, 0, W, H);
          ctx.fillStyle = '#d4dae1';
          for (let x = 0; x < W; x += 64) ctx.fillRect(x, 0, 22, H);
          addFabricGrain(ctx, W, H, 6161, 12000, 0.07);
        });
        scarfRingTex.wrapS = THREE.RepeatWrapping;
        scarfRingTex.wrapT = THREE.RepeatWrapping;
        scarfRingTex.repeat.set(3, 1);

        const scarfTailTex = cachedTex('slytherin_scarf_tail', function (ctx, W, H) {
          ctx.fillStyle = '#145431'; ctx.fillRect(0, 0, W, H);
          ctx.fillStyle = '#d4dae1';
          for (let y = 0; y < H; y += 84) ctx.fillRect(0, y, W, 30);
          addFabricGrain(ctx, W, H, 6162, 10000, 0.07);
        });
        const scarfRingMat = new THREE.MeshStandardMaterial({ map: scarfRingTex, roughness: 0.92, bumpMap: getFabricBumpTexture(), bumpScale: 0.003 });
        const scarfTailMat = new THREE.MeshStandardMaterial({ map: scarfTailTex, roughness: 0.92, bumpMap: getFabricBumpTexture(), bumpScale: 0.003 });

        const neckPts = [
          new THREE.Vector3( 0.000,  0.022,  0.198),
          new THREE.Vector3( 0.080,  0.032,  0.176),
          new THREE.Vector3( 0.122,  0.064,  0.112),
          new THREE.Vector3( 0.088,  0.106,  0.044),
          new THREE.Vector3( 0.000,  0.126,  0.022),
          new THREE.Vector3(-0.088,  0.106,  0.044),
          new THREE.Vector3(-0.122,  0.064,  0.112),
          new THREE.Vector3(-0.080,  0.032,  0.176)
        ];
        const ring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(neckPts, true), 48, 0.025, 12, true), scarfRingMat);
        ring.castShadow = true;
        chestGroup.add(ring);

        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.030, 14, 12), scarfTailMat);
        knot.scale.set(1.15, 0.95, 0.85);
        knot.position.set(-0.064, 0.024, 0.194);
        knot.castShadow = true;
        chestGroup.add(knot);

        const tailPivot = new THREE.Group();
        tailPivot.position.set(-0.064, 0.022, 0.198);
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.155, 0.013), scarfTailMat);
        tail.position.set(0.002, -0.078, 0.012);
        tail.rotation.set(-0.12, -0.18, 0.03);
        tail.castShadow = true;
        tailPivot.add(tail);

        const fringeMat = new THREE.MeshStandardMaterial({ color: 0x145431, roughness: 0.95 });
        for (let i = -2; i <= 2; i++) {
          const fr = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0022, 0.032, 6), fringeMat);
          fr.position.set(0.002 + i * 0.010, -0.165, 0.020);
          tailPivot.add(fr);
        }
        chestGroup.add(tailPivot);
        animParts.swingers.push({ pivot: tailPivot, axis: 'x', base: 0, phase: 0.5 });

        chest.add(chestGroup);
        boneProps.push({ bone: chest, obj: chestGroup });
      }

      // 4. 黑色经典巫师尖顶帽（宽檐 + 微微弯折的神秘尖顶）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const hat = new THREE.Group();
        hat.position.set(0, 0.086, 0.006);
        hat.rotation.x = -0.14;

        const blkMat = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.86, side: THREE.DoubleSide });
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.185, 0.009, 32), blkMat);
        brim.castShadow = true;
        hat.add(brim);

        const baseCone = new THREE.Mesh(new THREE.ConeGeometry(0.090, 0.145, 24), blkMat);
        baseCone.position.y = 0.072;
        baseCone.castShadow = true;
        hat.add(baseCone);

        const tipCone = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.115, 18), blkMat);
        tipCone.position.set(-0.018, 0.168, -0.015);
        tipCone.rotation.set(-0.24, 0, 0.34);
        tipCone.castShadow = true;
        hat.add(tipCone);

        head.add(hat);
        boneProps.push({ bone: head, obj: hat });
      }

      return { id: 'slytherin', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 7. 🦌 圣诞麋鹿套装 (reindeer)
  // =========================================================================
  CO.registerOutfit(
    { id: 'reindeer', name: '圣诞麋鹿套装', icon: '🦌', desc: '鹿角白毛边丝绒兜帽 + 红绿铃铛围巾' },
    function buildReindeerOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const bodyTex = cachedTex('reindeer_body', function (ctx, W, H) {
        // 温暖焦糖棕红丝绒底
        ctx.fillStyle = '#91381b';
        ctx.fillRect(0, 0, W, H);
        // 胸前米白色毛绒肚兜
        ctx.fillStyle = '#efe2c8';
        ctx.beginPath();
        ctx.ellipse(0.76 * W, 0.50 * H, 0.16 * W, 0.14 * H, 0, 0, Math.PI * 2);
        ctx.fill();
        addFabricGrain(ctx, W, H, 7077, 16000, 0.06);
      });

      const body = buildSkinnedShell(cat, {
        name: 'outfit_reindeer_body',
        map: bodyTex,
        fixSeamV: true,
        roughness: 0.94,
        bumpScale: 0.0034,
        maskFn: torsoMask({ zMin: -0.155, zMax: 0.392, frontSleeves: true, backShorts: false }),
        offsetFn: function () { return 0.0148; }
      });
      if (body) { cat.catRoot.add(body); rootMeshes.push(body); }

      // 焦糖棕丝绒兜帽壳层
      const hood = buildSkinnedShell(cat, {
        name: 'outfit_reindeer_hood',
        color: 0x91381b,
        roughness: 0.94,
        bumpScale: 0.0032,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (isFace) return false;
          if (!(db === 3 || db === 4 || db === 5 || db === 6 || (db === 2 && y > 0.31 && z > 0.20))) return false;
          const fx = x / 0.095, fy = (y - 0.388) / 0.068;
          if (z > 0.352 && (fx * fx + fy * fy) < 1.05) return false;
          if (z > 0.382 && y > 0.312 && Math.abs(x) < 0.090) return false;
          return true;
        },
        offsetFn: function (v, x, y, z, nx, ny, nz, db) {
          if (db === 5 || db === 6) return [nx * 0.013, Math.min(ny * 0.012, 0.005), nz * 0.013];
          return 0.0155;
        }
      });
      if (hood) { cat.catRoot.add(hood); rootMeshes.push(hood); }

      // 头部米白羊羔绒兜帽圈 + 一对分支立体鹿角 + 鹿耳
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const hp = new THREE.Group();
        const creamMat = new THREE.MeshStandardMaterial({ color: 0xf2e6cf, roughness: 0.96, bumpMap: getFabricBumpTexture(), bumpScale: 0.004 });
        const antlerMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.90 });
        const rustMat = new THREE.MeshStandardMaterial({ color: 0x91381b, roughness: 0.92 });

        const rimPts = [];
        for (let i = 0; i <= 32; i++) {
          const a = (i / 32) * Math.PI * 2;
          rimPts.push(new THREE.Vector3(
            Math.cos(a) * 0.104,
            -0.020 + Math.sin(a) * 0.090,
            0.048 - Math.cos(a) * Math.cos(a) * 0.018 + (Math.sin(a) > 0 ? 0.008 : 0)
          ));
        }
        const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 36, 0.015, 10, true), creamMat);
        rim.castShadow = true;
        hp.add(rim);

        // 左右立体的分支毛绒鹿角 + 鹿耳朵
        [-1, 1].forEach(function (side) {
          const ag = new THREE.Group();
          ag.position.set(side * 0.044, 0.090, 0.010);
          ag.rotation.z = -side * 0.24;
          const mainStem = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.088, 10), antlerMat);
          mainStem.position.y = 0.044;
          mainStem.castShadow = true;
          ag.add(mainStem);
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), antlerMat);
          tip.position.y = 0.088;
          ag.add(tip);
          // 两个分叉小角
          const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.010, 0.042, 8), antlerMat);
          b1.position.set(side * 0.018, 0.045, 0); b1.rotation.z = -side * 0.72;
          ag.add(b1);
          const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.010, 0.036, 8), antlerMat);
          b2.position.set(-side * 0.015, 0.058, 0); b2.rotation.z = side * 0.65;
          ag.add(b2);
          hp.add(ag);

          // 两侧小鹿耳
          const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), rustMat);
          ear.scale.set(1.5, 0.65, 0.55);
          ear.position.set(side * 0.118, 0.046, 0.002);
          ear.rotation.z = side * 0.28;
          hp.add(ear);
        });

        head.add(hp);
        boneProps.push({ bone: head, obj: hp });
      }

      // 胸前红绿圣诞小围巾 + 两颗亮晶晶金色小铃铛 + 红蝴蝶结
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const g = new THREE.Group();
        const xmasTex = cachedTex('reindeer_scarf', function (ctx, W, H) {
          ctx.fillStyle = '#c81c22'; ctx.fillRect(0, 0, W, H);
          ctx.fillStyle = '#156b38';
          for (let y = 0; y < H; y += 64) ctx.fillRect(0, y, W, 32);
        });
        const scMat = new THREE.MeshStandardMaterial({ map: xmasTex, roughness: 0.92 });
        const goldMat = new THREE.MeshStandardMaterial({ color: 0xf7c948, roughness: 0.25, metalness: 0.85 });

        const tie = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.013, 8, 18, Math.PI), scMat);
        tie.position.set(0, 0.008, 0.178);
        tie.rotation.z = Math.PI;
        g.add(tie);

        [-1, 1].forEach(function (s) {
          const bell = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 10), goldMat);
          bell.position.set(s * 0.028, -0.022, 0.186);
          g.add(bell);
        });

        const bow = createBow(0xc81c22, null, 0.45);
        bow.position.set(0, -0.068, 0.180);
        g.add(bow);

        chest.add(g);
        boneProps.push({ bone: chest, obj: g });
      }

      if (CO.helpers.addChristmasTailBell) CO.helpers.addChristmasTailBell(cat, boneProps, animParts);
      return { id: 'reindeer', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 8. ⛪ 猫猫教皇套装 (pope) —— 高精度重做版
  // 完全对照参考图：
  // - 米白金边拱尖教皇法冠（底部金十字+左右金猫爪与橄榄麦穗枝、上部金竖带圣百合纹+后飘带）
  // - 纯白圣职立领 + 双层飘逸圣袍（底层白袍底摆 + 外层深红圆弧丝绒披肩 + 胸口立体金十字）
  // - 左右肩垂落宽幅金边红丝绒圣带（精细金麦穗 + 底部大猫爪刺绣）
  // =========================================================================
  CO.registerOutfit(
    { id: 'pope', name: '猫猫教皇套装', icon: '⛪', desc: '金麦穗猫爪法冠 + 双层红白圣袍 + 金边圣带' },
    function buildPopeOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      // 1. 肩背深红丝绒薄内衬（保证肩头严密衔接不穿模）
      const shoulderCap = buildSkinnedShell(cat, {
        name: 'outfit_pope_shoulders',
        color: 0x5a060a,
        roughness: 0.82,
        maskFn: function (v, x, y, z, nx, ny, nz, db, isFace) {
          if (isFace) return false;
          if (db === 4 || db === 5 || db === 6 || db >= 19) return false;
          if (z < -0.14 || z > 0.345) return false;
          if (y < 0.255) return false;
          return true;
        },
        offsetFn: function () { return 0.0145; }
      });
      if (shoulderCap) { cat.catRoot.add(shoulderCap); rootMeshes.push(shoulderCap); }

      // 2. 双层飘逸圣袍（挂 spine_mid：底层纯白圣袍长摆 + 外层丝绒深红圆弧教皇披肩）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const robeGroup = new THREE.Group();
        robeGroup.name = 'outfit_pope_robe';
        robeGroup.position.set(0, 0.012, 0.010);

        const whiteRobeMat = new THREE.MeshStandardMaterial({
          color: 0xfaf8f4, roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide
        });
        const redVelvetMat = new THREE.MeshStandardMaterial({
          color: 0x5a060a, roughness: 0.82, metalness: 0.04,
          bumpMap: getFabricBumpTexture(), bumpScale: 0.0018, side: THREE.DoubleSide
        });

        function buildDrapeCape(cfg) {
          const segU = 44, segV = 14;
          const positions = [], uvs = [], indices = [];
          for (let iv = 0; iv <= segV; iv++) {
            const v = iv / segV;
            let rx, rzFront, rzBack, yBase, flare;
            if (v <= 0.28) {
              const a = (v / 0.28) * (Math.PI * 0.5);
              const s = Math.sin(a), c = Math.cos(a);
              rx = s * cfg.rx0;
              rzFront = s * cfg.rzFront0;
              rzBack  = s * cfg.rzBack0;
              yBase = 0.096 + c * 0.040;
              flare = 0;
            } else {
              const dv = (v - 0.28) / 0.72;
              flare = Math.pow(dv, 1.12);
              rx = cfg.rx0 + flare * cfg.flareX;
              rzFront = cfg.rzFront0 + flare * cfg.flareF;
              rzBack  = cfg.rzBack0  + flare * cfg.flareB;
              yBase = 0.096 - dv * cfg.dropH;
            }
            for (let iu = 0; iu <= segU; iu++) {
              const u = iu / segU;
              const openGap = cfg.closed ? 0.0 : (cfg.openTop + Math.max(0, (v - 0.22) / 0.78) * cfg.openBot);
              const theta = openGap + u * (Math.PI * 2 - openGap * 2);
              const sinT = Math.sin(theta), cosT = Math.cos(theta);
              const pleat = Math.sin(u * Math.PI * 10) * 0.008 * flare;
              const rz = cosT >= 0 ? rzFront : rzBack;
              // 前胸圆弧下摆造型（当 closed=true 时，正面中心略低呈优雅圆弧，两侧略抬）
              const frontCurve = (cfg.frontArch && cosT > 0) ? (-Math.pow(cosT, 1.5) * cfg.frontArch * flare) : 0;
              const px = sinT * (rx + pleat);
              const pz = cosT * (rz + pleat);
              const py = yBase + frontCurve;
              positions.push(px, py, pz);
              uvs.push(u, 1 - v);
            }
          }
          for (let iv = 0; iv < segV; iv++) {
            for (let iu = 0; iu < segU; iu++) {
              const a = iv * (segU + 1) + iu, b = a + 1, c = a + (segU + 1), d = c + 1;
              indices.push(a, c, b, b, c, d);
            }
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          g.setIndex(indices);
          g.computeVertexNormals();
          return g;
        }

        // 2a. 底层纯白圣袍（从两侧与后方垂落，比红披肩长出约 5cm，正面微敞露猫爪）
        const whiteCape = new THREE.Mesh(buildDrapeCape({
          rx0: 0.140, rzFront0: 0.275, rzBack0: 0.232,
          flareX: 0.088, flareF: 0.030, flareB: 0.075,
          dropH: 0.245, closed: false, openTop: 0.34, openBot: 0.26
        }), whiteRobeMat);
        whiteCape.castShadow = true;
        robeGroup.add(whiteCape);

        // 2b. 外层丝绒深红教皇短披肩（闭合圆弧包覆胸前、双肩与后背）
        const redCape = new THREE.Mesh(buildDrapeCape({
          rx0: 0.150, rzFront0: 0.332, rzBack0: 0.242,
          flareX: 0.064, flareF: 0.032, flareB: 0.058,
          dropH: 0.175, closed: true, frontArch: 0.032
        }), redVelvetMat);
        redCape.castShadow = true;
        robeGroup.add(redCape);

        spineMid.add(robeGroup);
        boneProps.push({ bone: spineMid, obj: robeGroup });
      }

      // 3. 纯白圣职立领 + 胸口立体亮金十字架 + 左右双肩垂落宽幅金边猫爪麦穗圣带
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const g = new THREE.Group();
        const whiteCollarMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
        const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c438, roughness: 0.28, metalness: 0.72 });

        // 3a. 绕颈纯白圣职圆立领（紧密贴合下巴下方，完整连续一圈）
        const collarPts = [
          new THREE.Vector3( 0.000,  0.032,  0.194),
          new THREE.Vector3( 0.074,  0.042,  0.170),
          new THREE.Vector3( 0.112,  0.068,  0.106),
          new THREE.Vector3( 0.000,  0.118,  0.025),
          new THREE.Vector3(-0.112,  0.068,  0.106),
          new THREE.Vector3(-0.074,  0.042,  0.170)
        ];
        const collarMesh = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(collarPts, true), 44, 0.022, 12, true),
          whiteCollarMat
        );
        collarMesh.castShadow = true;
        g.add(collarMesh);

        // 3b. 正胸口立体亮金色圆边小十字架（紧贴深红披肩前胸正中！）
        const crossGroup = new THREE.Group();
        crossGroup.position.set(0, -0.046, 0.215);
        crossGroup.rotation.x = -0.10;
        const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.058, 0.009), goldMat);
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.011, 0.009), goldMat);
        hBar.position.y = 0.011;
        crossGroup.add(vBar, hBar);
        g.add(crossGroup);

        // 3c. 左右垂落宽幅金边红丝绒圣带（精细绣制金色长麦穗枝条 + 底部醒目大猫爪印）
        const stoleTex = cachedTex('pope_stole_v2', function (ctx, W, H) {
          ctx.fillStyle = '#a81216';
          ctx.fillRect(0, 0, W, H);
          // 亮金色精致包边
          ctx.strokeStyle = '#f2c144';
          ctx.lineWidth = 30;
          ctx.strokeRect(15, 15, W - 30, H - 30);
          ctx.strokeStyle = '#c49222';
          ctx.lineWidth = 4;
          ctx.strokeRect(32, 32, W - 64, H - 64);

          // 上半段优雅金色麦穗/橄榄枝
          ctx.strokeStyle = '#f2c144';
          ctx.fillStyle = '#f2c144';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(W * 0.50, H * 0.10);
          ctx.quadraticCurveTo(W * 0.46, H * 0.34, W * 0.50, H * 0.56);
          ctx.stroke();
          for (let i = 0; i < 6; i++) {
            const yy = H * (0.14 + i * 0.068);
            [-1, 1].forEach(function (s) {
              ctx.beginPath();
              ctx.ellipse(W * 0.50 + s * 36, yy, 32, 12, s * -0.55, 0, Math.PI * 2);
              ctx.stroke();
            });
          }

          // 底部醒目精致的金色镂空大猫爪印（完全还原参考图！）
          ctx.lineWidth = 10;
          // 掌心垫
          ctx.beginPath();
          ctx.moveTo(W * 0.50, H * 0.72);
          ctx.bezierCurveTo(W * 0.74, H * 0.72, W * 0.78, H * 0.90, W * 0.50, H * 0.89);
          ctx.bezierCurveTo(W * 0.22, H * 0.90, W * 0.26, H * 0.72, W * 0.50, H * 0.72);
          ctx.stroke();
          // 4 颗圆润小肉垫趾头
          const toes = [
            [0.29, 0.70, -0.35], [0.42, 0.63, -0.12],
            [0.58, 0.63,  0.12], [0.71, 0.70,  0.35]
          ];
          toes.forEach(function (t) {
            ctx.beginPath();
            ctx.ellipse(W * t[0], H * t[1], 22, 30, t[2], 0, Math.PI * 2);
            ctx.stroke();
          });
        });
        const stoleMat = new THREE.MeshStandardMaterial({ map: stoleTex, roughness: 0.68, metalness: 0.08, side: THREE.DoubleSide });

        [-1, 1].forEach(function (side) {
          // 略微向外倾斜自然贴着肩前垂落的梯形宽圣带
          const stGeo = new THREE.BoxGeometry(0.056, 0.188, 0.008);
          const st = new THREE.Mesh(stGeo, stoleMat);
          st.position.set(side * 0.105, -0.052, 0.188);
          st.rotation.set(-0.14, side * 0.34, side * 0.14);
          st.castShadow = true;
          g.add(st);
        });

        chest.add(g);
        boneProps.push({ bone: chest, obj: g });
      }

      // 4. 高精度刺绣拱尖教皇法冠（Mitre，挂 head 骨：完整还原顶部金百合+底带金十字+双侧猫爪橄榄枝+后飘带！）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const mitre = new THREE.Group();
        mitre.position.set(0, 0.064, 0.012);
        mitre.rotation.x = -0.06;

        const mitreFrontTex = cachedTex('pope_mitre_front_v2', function (ctx, W, H) {
          ctx.fillStyle = '#fbf9f4';
          ctx.fillRect(0, 0, W, H);
          const GOLD = '#dca82e';
          const GOLD_LT = '#f2c852';

          // 底部宽带弧形上边界（大约在 y = 0.60*H 处微微向上拱起）
          ctx.strokeStyle = GOLD;
          ctx.lineWidth = 14;
          ctx.beginPath();
          ctx.moveTo(0, H * 0.66);
          ctx.quadraticCurveTo(W * 0.50, H * 0.52, W, H * 0.66);
          ctx.stroke();

          // 上半部中央垂直双金线织带
          ctx.fillStyle = '#f4efe2';
          ctx.fillRect(W * 0.42, 0, W * 0.16, H * 0.58);
          ctx.strokeStyle = GOLD;
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(W * 0.42, 0); ctx.lineTo(W * 0.42, H * 0.58);
          ctx.moveTo(W * 0.58, 0); ctx.lineTo(W * 0.58, H * 0.58);
          ctx.stroke();

          // 织带内上部圣百合/三叶花纹 + T 纹
          ctx.fillStyle = GOLD;
          ctx.beginPath(); ctx.ellipse(W * 0.50, H * 0.16, 8, 28, 0, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(W * 0.465, H * 0.20, 7, 20, -0.6, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.ellipse(W * 0.535, H * 0.20, 7, 20,  0.6, 0, Math.PI * 2); ctx.fill();
          ctx.fillRect(W * 0.45, H * 0.34, W * 0.10, 12);
          ctx.fillRect(W * 0.485, H * 0.34, 16, H * 0.15);

          // 下半带正中醒目金色十字架（微展臂）
          ctx.fillStyle = GOLD_LT;
          ctx.strokeStyle = GOLD;
          ctx.lineWidth = 4;
          ctx.fillRect(W * 0.47, H * 0.62, W * 0.06, H * 0.26);
          ctx.fillRect(W * 0.40, H * 0.70, W * 0.20, H * 0.075);

          // 下半带左右对称：精致金色小猫爪 + 舒展橄榄枝叶
          [-1, 1].forEach(function (side) {
            const px = W * (0.50 + side * 0.19);
            const py = H * 0.74;
            ctx.strokeStyle = GOLD;
            ctx.lineWidth = 5;
            // 小猫爪
            ctx.beginPath(); ctx.ellipse(px, py + 12, 14, 11, 0, 0, Math.PI * 2); ctx.stroke();
            [-14, -5, 5, 14].forEach(function (dx, k) {
              ctx.beginPath();
              ctx.arc(px + dx, py - (k === 1 || k === 2 ? 8 : 2), 5, 0, Math.PI * 2);
              ctx.stroke();
            });
            // 向外延伸的橄榄枝与小叶
            ctx.beginPath();
            ctx.moveTo(px + side * 24, py + 6);
            ctx.quadraticCurveTo(px + side * 62, py + 20, px + side * 96, py + 44);
            ctx.stroke();
            for (let j = 0; j < 4; j++) {
              const lx = px + side * (36 + j * 18);
              const ly = py + 12 + j * 9;
              ctx.beginPath(); ctx.ellipse(lx, ly - 10, 10, 4, side * -0.5, 0, Math.PI * 2); ctx.stroke();
              ctx.beginPath(); ctx.ellipse(lx - side * 4, ly + 10, 10, 4, side * 0.6, 0, Math.PI * 2); ctx.stroke();
            }
          });
        });

        const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfbf9f4, roughness: 0.76 });
        const frontMat = new THREE.MeshStandardMaterial({ map: mitreFrontTex, roughness: 0.70, metalness: 0.08 });
        const goldRimMat = new THREE.MeshStandardMaterial({ color: 0xe6b432, roughness: 0.32, metalness: 0.65 });

        // 柔和贴合头顶弧度的拱尖法冠（用微弯的盾形曲面构建，正反面都美观）
        const sh = new THREE.Shape();
        sh.moveTo(-0.088, 0.00);
        sh.lineTo(-0.104, 0.095);
        sh.quadraticCurveTo(-0.072, 0.175, 0, 0.205);
        sh.quadraticCurveTo( 0.072, 0.175, 0.104, 0.095);
        sh.lineTo( 0.088, 0.00);
        sh.quadraticCurveTo(0, 0.022, -0.088, 0.00);
        sh.closePath();

        // 规范化 UV 到 [0,1]x[0,1] 让高清刺绣图案 1:1 完美铺满法冠正面！
        const mGeo = new THREE.ExtrudeGeometry(sh, {
          depth: 0.086, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.008, bevelThickness: 0.008
        });
        mGeo.translate(0, 0, -0.043);
        const posAttr = mGeo.attributes.position;
        const uvAttr = mGeo.attributes.uv;
        for (let i = 0; i < posAttr.count; i++) {
          const px = posAttr.getX(i), py = posAttr.getY(i);
          uvAttr.setXY(i, (px + 0.112) / 0.224, py / 0.213);
        }
        uvAttr.needsUpdate = true;

        const crown = new THREE.Mesh(mGeo, [frontMat, whiteMat]);
        crown.castShadow = true;
        mitre.add(crown);

        // 法冠正面外廓一圈立体亮金色滚边线！
        const rimPts = [
          new THREE.Vector3(-0.090, 0.004, 0.050),
          new THREE.Vector3(-0.106, 0.096, 0.050),
          new THREE.Vector3(-0.062, 0.168, 0.050),
          new THREE.Vector3( 0.000, 0.207, 0.050),
          new THREE.Vector3( 0.062, 0.168, 0.050),
          new THREE.Vector3( 0.106, 0.096, 0.050),
          new THREE.Vector3( 0.090, 0.004, 0.050)
        ];
        const goldOutline = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, false), 32, 0.0055, 8, false),
          goldRimMat
        );
        mitre.add(goldOutline);

        // 背面经典两条垂落的小白金边飘带（Lappets）
        [-1, 1].forEach(function (side) {
          const lap = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.095, 0.005), whiteMat);
          lap.position.set(side * 0.028, -0.036, -0.052);
          lap.rotation.set(0.22, 0, -side * 0.12);
          mitre.add(lap);
        });

        head.add(mitre);
        boneProps.push({ bone: head, obj: mitre });
      }

      return { id: 'pope', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 8b. 🖤 修女套装 (nun) —— 全新新增！
  // 完全对照参考图：
  // - 头部：纯白圆弧修女额带（Coif）露出软萌大圆脸 + 纯黑丝绒长头巾（Veil）向双肩垂落
  // - 胸前：纯白小立领 + 饱满圆润的纯白半圆形大胸围领（Wimple），居中醒目纯黑大十字架
  // - 身体：端庄纯黑哑光修女长袍斗篷（露出毛茸茸两只小前爪）
  // =========================================================================
  CO.registerOutfit(
    { id: 'nun', name: '修女套装', icon: '🕊️', desc: '黑白修女长头巾 + 白色大十字胸领 + 黑长袍' },
    function buildNunOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const pureBlackMat = new THREE.MeshStandardMaterial({
        color: 0x0b0c0f, roughness: 0.88, metalness: 0.02,
        bumpMap: getFabricBumpTexture(), bumpScale: 0.0020, side: THREE.DoubleSide
      });
      const pureWhiteMat = new THREE.MeshStandardMaterial({
        color: 0xfbfbfc, roughness: 0.78, metalness: 0.01, side: THREE.DoubleSide
      });

      // 1. 纯黑修女长袍躯干内衬（包住肩背与上身，防止任何角度穿模）
      const bodyShell = buildSkinnedShell(cat, {
        name: 'outfit_nun_body',
        color: 0x0b0c0f,
        roughness: 0.88,
        maskFn: torsoMask({ zMin: -0.165, zMax: 0.392, frontSleeves: true, backShorts: false }),
        offsetFn: function () { return 0.0145; }
      });
      if (bodyShell) { cat.catRoot.add(bodyShell); rootMeshes.push(bodyShell); }

      // 2. 端庄纯黑 A 字修女长袍裙摆（挂 spine_mid，向两侧与后背优雅垂坠）
      const spineMid = cat.boneMap && (cat.boneMap.spine_mid || cat.boneMap.spine_chest);
      if (spineMid) {
        const habitGroup = new THREE.Group();
        habitGroup.position.set(0, 0.010, 0.010);

        const segU = 44, segV = 12;
        const positions = [], uvs = [], indices = [];
        for (let iv = 0; iv <= segV; iv++) {
          const v = iv / segV;
          let rx, rzFront, rzBack, yBase, flare;
          if (v <= 0.25) {
            const a = (v / 0.25) * (Math.PI * 0.5);
            rx = 0.02 + Math.sin(a) * 0.132;
            rzFront = 0.09 + Math.sin(a) * 0.220;
            rzBack  = 0.06 + Math.sin(a) * 0.175;
            yBase = 0.095 + Math.cos(a) * 0.038;
            flare = 0;
          } else {
            const dv = (v - 0.25) / 0.75;
            flare = Math.pow(dv, 1.10);
            rx = 0.152 + flare * 0.068;
            rzFront = 0.310 + flare * 0.030;
            rzBack  = 0.235 + flare * 0.068;
            yBase = 0.095 - dv * 0.235;
          }
          for (let iu = 0; iu <= segU; iu++) {
            const u = iu / segU;
            // 正面底部留一点点圆口露出两只可爱前爪
            const openGap = Math.max(0, (v - 0.45) / 0.55) * 0.28;
            const theta = openGap + u * (Math.PI * 2 - openGap * 2);
            const sinT = Math.sin(theta), cosT = Math.cos(theta);
            const pleat = Math.sin(u * Math.PI * 8) * 0.007 * flare;
            const rz = cosT >= 0 ? rzFront : rzBack;
            positions.push(sinT * (rx + pleat), yBase, cosT * (rz + pleat));
            uvs.push(u, 1 - v);
          }
        }
        for (let iv = 0; iv < segV; iv++) {
          for (let iu = 0; iu < segU; iu++) {
            const a = iv * (segU + 1) + iu, b = a + 1, c = a + (segU + 1), d = c + 1;
            indices.push(a, c, b, b, c, d);
          }
        }
        const hGeo = new THREE.BufferGeometry();
        hGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        hGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        hGeo.setIndex(indices);
        hGeo.computeVertexNormals();
        const habitMesh = new THREE.Mesh(hGeo, pureBlackMat);
        habitMesh.castShadow = true;
        habitGroup.add(habitMesh);

        spineMid.add(habitGroup);
        boneProps.push({ bone: spineMid, obj: habitGroup });
      }

      // 3. 胸前纯白小立领 + 饱满纯白半圆形大胸围领（Wimple）+ 正中醒目纯黑大十字架（挂 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const wimpleGroup = new THREE.Group();

        // 3a. 紧贴下巴下方的纯白小立领圈
        const collarPts = [
          new THREE.Vector3( 0.000,  0.032,  0.194),
          new THREE.Vector3( 0.075,  0.042,  0.172),
          new THREE.Vector3( 0.114,  0.068,  0.106),
          new THREE.Vector3( 0.000,  0.118,  0.025),
          new THREE.Vector3(-0.114,  0.068,  0.106),
          new THREE.Vector3(-0.075,  0.042,  0.172)
        ];
        const collar = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(collarPts, true), 44, 0.019, 10, true),
          pureWhiteMat
        );
        wimpleGroup.add(collar);

        // 3b. 饱满圆润的纯白 U 形大胸围领（曲面贴合胸前，正中印纯黑大十字架！）
        const bibTex = cachedTex('nun_wimple_bib', function (ctx, W, H) {
          ctx.fillStyle = '#fbfbfc';
          ctx.fillRect(0, 0, W, H);
          // 居中醒目端庄的纯黑大十字架
          ctx.fillStyle = '#0d0e11';
          ctx.fillRect(W * 0.455, H * 0.24, W * 0.09, H * 0.56);
          ctx.fillRect(W * 0.33,  H * 0.39, W * 0.34, H * 0.09);
        });
        const bibMat = new THREE.MeshStandardMaterial({ map: bibTex, roughness: 0.76, side: THREE.DoubleSide });

        // 构建优雅弯曲贴合前胸的圆弧盾形白围领
        const segX = 20, segY = 14;
        const bPos = [], bUv = [], bIdx = [];
        for (let iy = 0; iy <= segY; iy++) {
          const v = iy / segY; // 0 = 颈口顶, 1 = 圆弧底边
          // 顶部宽，中段最宽，底部收成饱满半圆弧
          const halfAng = (0.78 - Math.pow(Math.max(0, v - 0.35) / 0.65, 1.8) * 0.72);
          const radius = 0.145 + Math.sin(v * Math.PI) * 0.015;
          const py = 0.036 - v * 0.168;
          for (let ix = 0; ix <= segX; ix++) {
            const u = ix / segX; // 0 -> 1
            const ang = (u - 0.5) * 2 * halfAng;
            const px = Math.sin(ang) * radius;
            const pz = 0.072 + Math.cos(ang) * (radius + 0.008);
            bPos.push(px, py, pz);
            bUv.push(u, 1 - v);
          }
        }
        for (let iy = 0; iy < segY; iy++) {
          for (let ix = 0; ix < segX; ix++) {
            const a = iy * (segX + 1) + ix, b = a + 1, c = a + (segX + 1), d = c + 1;
            bIdx.push(a, c, b, b, c, d);
          }
        }
        const bibGeo = new THREE.BufferGeometry();
        bibGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
        bibGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
        bibGeo.setIndex(bIdx);
        bibGeo.computeVertexNormals();
        const bibMesh = new THREE.Mesh(bibGeo, bibMat);
        bibMesh.castShadow = true;
        wimpleGroup.add(bibMesh);

        chest.add(wimpleGroup);
        boneProps.push({ bone: chest, obj: wimpleGroup });
      }

      // 4. 修女标志性黑白头巾（挂 head 骨：纯白圆弧额带 + 两侧垂落 A 字纯黑头纱！）
      const head = cat.boneMap && cat.boneMap.head;
      if (head) {
        const veilGroup = new THREE.Group();
        veilGroup.position.set(0, 0.005, 0.004);

        // 4a. 内层纯白圆弧修女额带（优雅框住额头与双颊上方，衬出无辜大圆脸）
        const coifPts = [];
        for (let i = 0; i <= 24; i++) {
          const a = -0.18 + (i / 24) * (Math.PI + 0.36); // 从右颊下方绕过额头顶到左颊下方
          const cx = Math.cos(a) * 0.112;
          const cy = -0.012 + Math.sin(a) * 0.098;
          const cz = 0.056 - Math.cos(a) * Math.cos(a) * 0.022;
          coifPts.push(new THREE.Vector3(cx, cy, cz));
        }
        const coifMesh = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coifPts, false), 32, 0.019, 10, false),
          pureWhiteMat
        );
        coifMesh.castShadow = true;
        veilGroup.add(coifMesh);

        // 4b. 外层纯黑修女长头巾（顶部圆润包覆头顶与双耳，沿两侧与后脑优雅向双肩呈 A 字垂落！）
        const segU = 36, segV = 16;
        const vPos = [], vUv = [], vIdx = [];
        for (let iv = 0; iv <= segV; iv++) {
          const v = iv / segV; // 0 = 头顶正中, 0.35 = 额侧外沿, 1.0 = 垂到双肩的飘逸头纱下摆
          let rx, rzFront, rzBack, py;
          if (v <= 0.36) {
            const a = (v / 0.36) * (Math.PI * 0.5);
            rx = 0.012 + Math.sin(a) * 0.126;
            rzFront = 0.012 + Math.sin(a) * 0.072;
            rzBack  = 0.012 + Math.sin(a) * 0.132;
            py = 0.032 + Math.cos(a) * 0.088;
          } else {
            const dv = (v - 0.36) / 0.64;
            rx = 0.138 + dv * 0.078; // 两侧优雅向外呈 A 字垂落到双肩！
            rzFront = 0.084 - dv * 0.018;
            rzBack  = 0.144 + dv * 0.045;
            py = 0.032 - dv * 0.245;
          }
          for (let iu = 0; iu <= segU; iu++) {
            const u = iu / segU;
            // 正面露出圆脸与白色额带（前口张角约 ±0.88 rad）
            const openFront = 0.86;
            const theta = openFront + u * (Math.PI * 2 - openFront * 2);
            const sinT = Math.sin(theta), cosT = Math.cos(theta);
            const rz = cosT >= 0 ? rzFront : rzBack;
            const wave = Math.sin(u * Math.PI * 6) * 0.006 * Math.max(0, v - 0.36);
            vPos.push(sinT * (rx + wave), py, cosT * (rz + wave));
            vUv.push(u, 1 - v);
          }
        }
        for (let iv = 0; iv < segV; iv++) {
          for (let iu = 0; iu < segU; iu++) {
            const a = iv * (segU + 1) + iu, b = a + 1, c = a + (segU + 1), d = c + 1;
            vIdx.push(a, c, b, b, c, d);
          }
        }
        const veilGeo = new THREE.BufferGeometry();
        veilGeo.setAttribute('position', new THREE.Float32BufferAttribute(vPos, 3));
        veilGeo.setAttribute('uv', new THREE.Float32BufferAttribute(vUv, 2));
        veilGeo.setIndex(vIdx);
        veilGeo.computeVertexNormals();
        const veilMesh = new THREE.Mesh(veilGeo, pureBlackMat);
        veilMesh.castShadow = true;
        veilGroup.add(veilMesh);

        head.add(veilGroup);
        boneProps.push({ bone: head, obj: veilGroup });
      }

      return { id: 'nun', rootMeshes, boneProps, animParts };
    }
  );

  // =========================================================================
  // 9. 🌸 奶油碎花公主裙 (floral_dress)
  // =========================================================================
  CO.registerOutfit(
    { id: 'floral_dress', name: '奶油碎花公主裙', icon: '🌸', desc: '荷叶花边领袖 + 粉蝴蝶结 + 三层蛋糕裙摆' },
    function buildFloralDressOutfit(cat) {
      const rootMeshes = [], boneProps = [], animParts = { wings: [], antennae: [], swingers: [] };

      const floralTex = cachedTex('floral_dress_tex', function (ctx, W, H) {
        // 温柔奶油米白底
        ctx.fillStyle = '#f8f0df';
        ctx.fillRect(0, 0, W, H);
        // 精致田园小碎花（粉红玫瑰小花 + 嫩绿小叶）
        let s = 9099;
        function rand() { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }
        for (let i = 0; i < 160; i++) {
          const x = rand() * W, y = rand() * H;
          // 嫩绿小叶
          ctx.fillStyle = '#9bb58b';
          ctx.beginPath(); ctx.ellipse(x + 6, y + 4, 6, 3, rand() * 3, 0, Math.PI * 2); ctx.fill();
          // 淡粉碎花瓣
          ctx.fillStyle = (i % 3 === 0) ? '#e47a8e' : '#d86278';
          ctx.beginPath(); ctx.arc(x, y, 6.2, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff3d6';
          ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
        }
        addFabricGrain(ctx, W, H, 9191, 10000, 0.03);
      });

      const dress = buildSkinnedShell(cat, {
        name: 'outfit_floral_dress',
        map: floralTex,
        fixSeamV: true,
        roughness: 0.90,
        maskFn: torsoMask({ zMin: -0.165, zMax: 0.392, frontSleeves: false, backShorts: false }),
        offsetFn: function (v, x, y, z) {
          // 后腰裙摆处自然微微向外蓬开
          return z < 0.02 ? 0.0175 : 0.0138;
        }
      });
      if (dress) { cat.catRoot.add(dress); rootMeshes.push(dress); }

      const ruffleMat = new THREE.MeshStandardMaterial({
        map: floralTex,
        roughness: 0.88,
        side: THREE.DoubleSide
      });

      // 颈口与双肩立体荷叶花边（挂在 spine_chest）
      const chest = cat.boneMap && cat.boneMap.spine_chest;
      if (chest) {
        const g = new THREE.Group();
        // 一圈浪漫波浪荷叶领花边
        const pts = [];
        for (let i = 0; i <= 36; i++) {
          const a = (i / 36) * Math.PI * 2;
          const wave = Math.sin(a * 14) * 0.008;
          pts.push(new THREE.Vector3(
            Math.cos(a) * (0.118 + wave),
            0.055 + Math.sin(a) * 0.020 + wave * 0.5,
            0.088 + Math.sin(a) * 0.088
          ));
        }
        const collarRuffle = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 48, 0.013, 8, true),
          ruffleMat
        );
        collarRuffle.castShadow = true;
        g.add(collarRuffle);

        // 背部甜美淡粉色立体蝴蝶结
        const backBow = createBow(0xf2a8b6, null, 0.85);
        backBow.position.set(0, 0.132, -0.025);
        backBow.rotation.x = -Math.PI * 0.42;
        g.add(backBow);

        chest.add(g);
        boneProps.push({ bone: chest, obj: g });
      }

      // 后腰三层浪漫蛋糕褶皱裙摆（挂在 root_pelvis，走路优雅摇曳！）
      const pelvis = cat.boneMap && cat.boneMap.root_pelvis;
      if (pelvis) {
        const skirtGroup = new THREE.Group();
        skirtGroup.position.set(0, 0.035, 0.030);

        const tiers = [
          { y: 0.00, rTop: 0.125, rBot: 0.168, h: 0.056 },
          { y: -0.044, rTop: 0.140, rBot: 0.192, h: 0.058 },
          { y: -0.090, rTop: 0.155, rBot: 0.214, h: 0.060 }
        ];
        tiers.forEach(function (t) {
          // 开口半包围蓬蓬蛋糕裙摆（包住背部和两侧，后方留出尾巴空间）
          const geo = new THREE.CylinderGeometry(t.rTop, t.rBot, t.h, 32, 1, true, -Math.PI * 0.72, Math.PI * 1.44);
          // 底部褶皱波浪顶点扰动
          const pos = geo.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
            if (py < 0) {
              const ang = Math.atan2(px, pz);
              const frill = 1.0 + Math.sin(ang * 16) * 0.055;
              pos.setX(i, px * frill);
              pos.setZ(i, pz * frill);
            }
          }
          geo.computeVertexNormals();
          const m = new THREE.Mesh(geo, ruffleMat);
          m.position.y = t.y;
          m.rotation.y = Math.PI; // 开口朝前胸，裙摆包覆腰侧与后臀
          m.castShadow = true;
          skirtGroup.add(m);
        });

        pelvis.add(skirtGroup);
        boneProps.push({ bone: pelvis, obj: skirtGroup });
        animParts.swingers.push({ pivot: skirtGroup, axis: 'z', base: 0, phase: 0 });
      }

      return { id: 'floral_dress', rootMeshes, boneProps, animParts };
    }
  );
})();
