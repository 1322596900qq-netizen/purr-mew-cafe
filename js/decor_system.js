/**
 * 可装修家具系统 & 猫砂盆完整交互闭环（对标 Cozy Room 竖屏装修 UI + Yeswood 中古原木家具）
 * - 支持 10 种精装家具与猫玩具的自由摆放、拖拽网格吸附（0.1m）、45° 旋转、删除、撤销与 localStorage 存档
 * - 选中家具时脚下生成发光翠绿选中框（带四角圆点），并实时同步碰撞体到 room.obstacles
 * - 内置双层猫砂盆完整闭环：入盆蹲姿拉屎 → 前爪刨砂飞溅粒子 + 砂堆隆起埋砂 → 铲屎清理恢复整洁
 */
window.DecorSystem = (function () {
  'use strict';

  const STORAGE_PREFIX = 'cat_house_v90_layout_';

  const CATALOG = [
    { id: 'litter_box',   name: '双层猫砂盆', icon: '🚽', cat: 'cat',   colType: 'box',    hx: 0.36, hz: 0.28 },
    { id: 'cat_tree',     name: '原木猫爬架', icon: '🪵', cat: 'cat',   colType: 'box',    hx: 0.44, hz: 0.44 },
    { id: 'cat_bed',      name: '奶油软猫窝', icon: '🛏️', cat: 'cat',   colType: 'circle', r: 0.36 },
    { id: 'scratch_ball', name: '剑麻猫抓球', icon: '🧶', cat: 'cat',   colType: 'circle', r: 0.28 },
    { id: 'sofa_walnut',  name: '中古皮沙发', icon: '🛋️', cat: 'furn',  colType: 'box',    hx: 1.24, hz: 0.50 },
    { id: 'tv_cabinet',   name: '黑胶电视柜', icon: '📺', cat: 'furn',  colType: 'box',    hx: 1.15, hz: 0.32 },
    { id: 'coffee_table', name: '中古圆茶几', icon: '☕', cat: 'furn',  colType: 'circle', r: 0.52 },
    { id: 'armchair',     name: '碎花单人椅', icon: '🪑', cat: 'furn',  colType: 'circle', r: 0.46 },
    { id: 'floor_lamp',   name: '暖光落地灯', icon: '💡', cat: 'light', colType: 'circle', r: 0.26 },
    { id: 'plant_fiddle', name: '复古盆绿植', icon: '🪴', cat: 'light', colType: 'circle', r: 0.32 },
    { id: 'pastel_desk',  name: '紫粉电脑桌', icon: '💻', cat: 'furn',  colType: 'box',    hx: 0.66, hz: 0.36 },
    { id: 'neon_cat_lamp',name: '猫耳紫氛灯', icon: '💜', cat: 'light', colType: 'circle', r: 0.26 }
  ];

  const DEFAULT_LAYOUT = [
    // 极简透气猫猫配套（保留大片开阔通道，所有物件可在装修模式自由增删拖拽）
    { type: 'litter_box',   x:  4.2, z:  3.8, rotY: -0.45 },
    { type: 'cat_tree',     x:  4.4, z: -0.6, rotY: -0.35 },
    { type: 'cat_bed',      x: -0.6, z: -3.9, rotY:  0.15 },
    { type: 'scratch_ball', x:  2.4, z:  2.4, rotY:  0.00 }
  ];

  function createItemMesh(type, itemScale) {
    const g = new THREE.Group();
    g.scale.setScalar(itemScale || 1.25);
    const walnutMat  = new THREE.MeshStandardMaterial({ color: 0x4c2d19, roughness: 0.52 });
    const oakMat     = new THREE.MeshStandardMaterial({ color: 0xc89d6c, roughness: 0.65 });
    const darkLeaMat = new THREE.MeshStandardMaterial({ color: 0x1b1a1d, roughness: 0.36, metalness: 0.12 });
    const creamMat   = new THREE.MeshStandardMaterial({ color: 0xf4ece0, roughness: 0.88 });
    const brassMat   = new THREE.MeshStandardMaterial({ color: 0xd4a85a, roughness: 0.32, metalness: 0.78 });
    const sisalMat   = new THREE.MeshStandardMaterial({ color: 0xd8be94, roughness: 0.92 });
    let extraLight = null;
    let litterCtrl = null;

    if (type === 'sofa_walnut') {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.34, 0.88), darkLeaMat);
      seat.position.y = 0.32;
      seat.castShadow = seat.receiveShadow = true;
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.56, 0.24), darkLeaMat);
      back.position.set(0, 0.68, -0.34);
      back.castShadow = true;
      g.add(seat, back);
      [-1.12, 1.12].forEach((ax) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.88), darkLeaMat);
        arm.position.set(ax, 0.46, 0);
        arm.castShadow = true;
        const woodTrim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.06), walnutMat);
        woodTrim.position.set(ax * 1.03, 0.34, 0.42);
        g.add(arm, woodTrim);
      });
      [[-1.06, -0.36], [1.06, -0.36], [-1.06, 0.36], [1.06, 0.36]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.18, 10), walnutMat);
        leg.position.set(lx, 0.09, lz);
        g.add(leg);
      });
      // 中古拼色抱枕
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.13), new THREE.MeshStandardMaterial({ color: 0x8a5d42, roughness: 0.9 }));
      p1.position.set(-0.76, 0.64, -0.14);
      p1.rotation.z = 0.16;
      const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.13), new THREE.MeshStandardMaterial({ color: 0xdccbb4, roughness: 0.9 }));
      p2.position.set(-0.42, 0.63, -0.12);
      p2.rotation.z = -0.12;
      g.add(p1, p2);
    } else if (type === 'tv_cabinet') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.44, 0.50), walnutMat);
      body.position.y = 0.38;
      body.castShadow = body.receiveShadow = true;
      const frontGlass = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.32, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x2a2b2f, roughness: 0.35, metalness: 0.25 })
      );
      frontGlass.position.set(0, 0.38, 0.25);
      g.add(body, frontGlass);
      [[-0.96, -0.18], [0.96, -0.18], [-0.96, 0.18], [0.96, 0.18]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.02, 0.18, 10), walnutMat);
        leg.position.set(lx, 0.09, lz);
        g.add(leg);
      });
      // 复古黑胶唱片机
      const ttBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.34), new THREE.MeshStandardMaterial({ color: 0x4c2f1b, roughness: 0.55 }));
      ttBase.position.set(0, 0.635, 0);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.012, 20), new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.3 }));
      disc.position.set(-0.02, 0.678, 0);
      g.add(ttBase, disc);
      // 左侧奶油小蘑菇台灯
      const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.18, 14), brassMat);
      lampStem.position.set(-0.78, 0.69, 0);
      const lampShade = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: 0xfff0d4, emissive: 0xffd28c, emissiveIntensity: 0.35, roughness: 0.7 }));
      lampShade.position.set(-0.78, 0.78, 0);
      g.add(lampStem, lampShade);
    } else if (type === 'coffee_table') {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.055, 28), walnutMat);
      top.position.y = 0.42;
      top.castShadow = top.receiveShadow = true;
      const shelf = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.035, 24), walnutMat);
      shelf.position.y = 0.16;
      g.add(top, shelf);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.02, 0.42, 10), walnutMat);
        leg.position.set(Math.cos(a) * 0.30, 0.21, Math.sin(a) * 0.30);
        g.add(leg);
      }
      // 精装书 + 暖花小瓶
      const book = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.035, 0.16), new THREE.MeshStandardMaterial({ color: 0x7c4830, roughness: 0.8 }));
      book.position.set(0.12, 0.465, 0.05);
      book.rotation.y = 0.25;
      const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.12, 14), creamMat);
      vase.position.set(-0.14, 0.51, -0.06);
      const flower = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), new THREE.MeshStandardMaterial({ color: 0xe68d54, roughness: 0.8 }));
      flower.position.set(-0.14, 0.60, -0.06);
      g.add(book, vase, flower);
    } else if (type === 'armchair') {
      const fabricMat = new THREE.MeshStandardMaterial({ color: 0xd9c7b0, roughness: 0.92 });
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.26, 0.66), fabricMat);
      seat.position.y = 0.31;
      seat.castShadow = true;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.50, 0.18), fabricMat);
      back.position.set(0, 0.62, -0.25);
      back.rotation.x = -0.12;
      back.castShadow = true;
      g.add(seat, back);
      [-0.36, 0.36].forEach((ax) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.64), walnutMat);
        arm.position.set(ax, 0.40, 0);
        arm.castShadow = true;
        g.add(arm);
      });
    } else if (type === 'floor_lamp') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.04, 20), brassMat);
      base.position.y = 0.02;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 1.52, 12), brassMat);
      pole.position.y = 0.78;
      pole.castShadow = true;
      const shadeMat = new THREE.MeshStandardMaterial({
        color: 0xfff1d6,
        emissive: 0xffc978,
        emissiveIntensity: 0.45,
        roughness: 0.75,
        side: THREE.DoubleSide
      });
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 0.28, 20, 1, true), shadeMat);
      shade.position.y = 1.56;
      const glow = new THREE.PointLight(0xffc074, 0.65, 5.2);
      glow.position.set(0, 1.44, 0);
      extraLight = { light: glow, shadeMat: shadeMat };
      g.add(base, pole, shade, glow);
    } else if (type === 'plant_fiddle') {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.38, 18), new THREE.MeshStandardMaterial({ color: 0xc2774f, roughness: 0.78 }));
      pot.position.y = 0.19;
      pot.castShadow = true;
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 16), new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.95 }));
      soil.position.y = 0.36;
      g.add(pot, soil);
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x4c7e47, roughness: 0.58, side: THREE.DoubleSide });
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const h = 0.62 + (i % 3) * 0.22;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), leafMat);
        leaf.scale.set(0.62, 1.45, 0.12);
        leaf.position.set(Math.cos(a) * 0.22, h, Math.sin(a) * 0.22);
        leaf.rotation.y = -a;
        leaf.rotation.z = -0.34;
        leaf.castShadow = true;
        g.add(leaf);
      }
    } else if (type === 'cat_tree') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.07, 0.82), oakMat);
      base.position.y = 0.035;
      base.castShadow = base.receiveShadow = true;
      const post1 = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 1.05, 16), sisalMat);
      post1.position.set(-0.14, 0.56, -0.10);
      post1.castShadow = true;
      const post2 = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.58, 14), sisalMat);
      post2.position.set(0.18, 0.33, 0.14);
      const midPlat = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 20), oakMat);
      midPlat.position.set(0.18, 0.64, 0.14);
      const topRim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.31, 0.12, 22), creamMat);
      topRim.position.set(-0.14, 1.12, -0.10);
      topRim.castShadow = true;
      g.add(base, post1, post2, midPlat, topRim);
    } else if (type === 'cat_bed') {
      const outer = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.095, 14, 28), creamMat);
      outer.rotation.x = Math.PI / 2;
      outer.position.y = 0.095;
      outer.castShadow = true;
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 20), new THREE.MeshStandardMaterial({ color: 0xe6d4be, roughness: 0.95 }));
      cushion.position.y = 0.04;
      g.add(outer, cushion);
    } else if (type === 'scratch_ball') {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.34), oakMat);
      frame.position.y = 0.02;
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.06), oakMat);
      pL.position.set(-0.18, 0.19, 0);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.06), oakMat);
      pR.position.set(0.18, 0.19, 0);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 16), sisalMat);
      ball.position.set(0, 0.22, 0);
      ball.castShadow = true;
      g.add(frame, pL, pR, ball);
    } else if (type === 'pastel_desk') {
      const lavMat   = new THREE.MeshStandardMaterial({ color: 0xcab4ee, roughness: 0.58 });
      const pinkMat  = new THREE.MeshStandardMaterial({ color: 0xf6c5e5, roughness: 0.62 });
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.055, 0.62), creamMat);
      top.position.y = 0.72;
      top.castShadow = top.receiveShadow = true;
      g.add(top);
      [[-0.56, -0.24], [0.56, -0.24], [-0.56, 0.24], [0.56, 0.24]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.022, 0.72, 10), lavMat);
        leg.position.set(lx, 0.36, lz);
        g.add(leg);
      });
      // 显示器 + 紫粉屏幕光 + 键盘
      const monStand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.06), lavMat);
      monStand.position.set(0, 0.81, -0.14);
      const monFrame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.04), lavMat);
      monFrame.position.set(0, 1.02, -0.15);
      monFrame.castShadow = true;
      const monScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.56, 0.30),
        new THREE.MeshStandardMaterial({ color: 0x3b245c, emissive: 0xb97aff, emissiveIntensity: 0.68, roughness: 0.25 })
      );
      monScreen.position.set(0, 1.02, -0.128);
      const kb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.022, 0.13), pinkMat);
      kb.position.set(-0.04, 0.76, 0.08);
      const mouse = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), pinkMat);
      mouse.scale.set(0.8, 0.5, 1.2);
      mouse.position.set(0.24, 0.76, 0.08);
      // 粉紫软垫小椅
      const chSeat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.40), pinkMat);
      chSeat.position.set(0, 0.44, 0.42);
      const chBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.07), lavMat);
      chBack.position.set(0, 0.65, 0.59);
      const chStem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.40, 10), creamMat);
      chStem.position.set(0, 0.22, 0.42);
      const chBase = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.03, 14), creamMat);
      chBase.position.set(0, 0.02, 0.42);
      g.add(monStand, monFrame, monScreen, kb, mouse, chSeat, chBack, chStem, chBase);
    } else if (type === 'neon_cat_lamp') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.05, 18), new THREE.MeshStandardMaterial({ color: 0x7b5ba6, roughness: 0.5 }));
      base.position.y = 0.025;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 1.18, 12), new THREE.MeshStandardMaterial({ color: 0xe9d8ff, roughness: 0.4 }));
      pole.position.y = 0.62;
      const neonMat = new THREE.MeshStandardMaterial({
        color: 0xf7d8ff,
        emissive: 0xc978ff,
        emissiveIntensity: 0.85,
        roughness: 0.35
      });
      const head = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 12, 24), neonMat);
      head.position.y = 1.32;
      const earL = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 4), neonMat);
      earL.position.set(-0.11, 1.48, 0);
      earL.rotation.z = 0.28;
      const earR = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 4), neonMat);
      earR.position.set(0.11, 1.48, 0);
      earR.rotation.z = -0.28;
      const glow = new THREE.PointLight(0xd285ff, 0.85, 5.6);
      glow.position.set(0, 1.32, 0.08);
      extraLight = { light: glow, shadeMat: neonMat };
      g.add(base, pole, head, earL, earR, glow);
    } else if (type === 'litter_box') {
      // 精致奶油原木高围挡双层猫砂盆
      const trayMat = new THREE.MeshStandardMaterial({ color: 0xdfd3c2, roughness: 0.68 });
      const rimMat  = new THREE.MeshStandardMaterial({ color: 0x8d6240, roughness: 0.60 });
      const sandMat = new THREE.MeshStandardMaterial({ color: 0xcab898, roughness: 0.96 });

      const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.52), trayMat);
      bottom.position.y = 0.03;
      bottom.castShadow = bottom.receiveShadow = true;
      // 三面高围挡 + 正面低入口
      const wBack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.26, 0.045), trayMat);
      wBack.position.set(0, 0.16, -0.238);
      wBack.castShadow = true;
      const wLeft = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.52), trayMat);
      wLeft.position.set(-0.318, 0.15, 0);
      wLeft.castShadow = true;
      const wRight = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.52), trayMat);
      wRight.position.set(0.318, 0.15, 0);
      wRight.castShadow = true;
      const wFront = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.10, 0.045), rimMat);
      wFront.position.set(0, 0.08, 0.238);
      // 砂面
      const sand = new THREE.Mesh(new THREE.BoxGeometry(0.59, 0.04, 0.43), sandMat);
      sand.position.set(0, 0.075, 0);
      sand.receiveShadow = true;

      // 便便、埋砂小土堆、飞溅砂粒容器
      const poopGroup = new THREE.Group();
      poopGroup.visible = false;
      const poopMat = new THREE.MeshStandardMaterial({ color: 0x6b4528, roughness: 0.75 });
      for (let i = 0; i < 3; i++) {
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.032 - i * 0.004, 10, 8), poopMat);
        p.scale.set(1.2, 0.85, 0.9);
        p.position.set((i - 1) * 0.036, 0.105, -0.02 + (i % 2) * 0.02);
        poopGroup.add(p);
      }

      const mound = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), sandMat);
      mound.scale.set(1.15, 0.45, 1.05);
      mound.position.set(0, 0.095, -0.01);
      mound.visible = false;

      // 脏污提示小气泡
      const badgeCanvas = document.createElement('canvas');
      badgeCanvas.width = 128;
      badgeCanvas.height = 128;
      const bctx = badgeCanvas.getContext('2d');
      bctx.fillStyle = 'rgba(255, 246, 232, 0.94)';
      bctx.beginPath();
      bctx.arc(64, 64, 52, 0, Math.PI * 2);
      bctx.fill();
      bctx.font = '58px sans-serif';
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';
      bctx.fillText('💩', 64, 68);
      const badgeTex = new THREE.CanvasTexture(badgeCanvas);
      const dirtyBadge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex, transparent: true }));
      dirtyBadge.scale.set(0.32, 0.32, 1);
      dirtyBadge.position.set(0, 0.56, 0);
      dirtyBadge.visible = false;

      // 刨砂粒子池
      const sandParticles = [];
      const grainGeo = new THREE.SphereGeometry(0.016, 6, 6);
      for (let i = 0; i < 16; i++) {
        const sp = new THREE.Mesh(grainGeo, sandMat);
        sp.visible = false;
        g.add(sp);
        sandParticles.push({ mesh: sp, vx: 0, vy: 0, vz: 0, life: 0 });
      }

      g.add(bottom, wBack, wLeft, wRight, wFront, sand, poopGroup, mound, dirtyBadge);

      litterCtrl = {
        state: 'clean', // 'clean' | 'pooped' | 'buried'
        poopGroup,
        mound,
        dirtyBadge,
        sandParticles,
        emitSandBurst: function () {
          for (let i = 0; i < sandParticles.length; i++) {
            const p = sandParticles[i];
            p.mesh.visible = true;
            p.mesh.position.set((Math.random() - 0.5) * 0.24, 0.11, (Math.random() - 0.5) * 0.18);
            p.vx = (Math.random() - 0.5) * 0.75;
            p.vy = 0.55 + Math.random() * 0.65;
            p.vz = (Math.random() - 0.5) * 0.75;
            p.life = 0.45 + Math.random() * 0.25;
          }
        },
        update: function (dt, elapsed) {
          if (dirtyBadge.visible) {
            dirtyBadge.position.y = 0.56 + Math.sin(elapsed * 4.2) * 0.04;
          }
          for (let i = 0; i < sandParticles.length; i++) {
            const p = sandParticles[i];
            if (p.life > 0) {
              p.life -= dt;
              p.vy -= 2.8 * dt;
              p.mesh.position.x += p.vx * dt;
              p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dt);
              p.mesh.position.z += p.vz * dt;
              if (p.life <= 0) p.mesh.visible = false;
            }
          }
        }
      };
    }

    return { group: g, extraLight, litterCtrl };
  }

  function createSelectionRing() {
    const ring = new THREE.Group();
    const barMat  = new THREE.MeshBasicMaterial({ color: 0x2ee67a, transparent: true, opacity: 0.94, depthTest: false });
    const padMat  = new THREE.MeshBasicMaterial({ color: 0x3bf08a, transparent: true, opacity: 0.16, depthTest: false });
    const dotMat  = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98, depthTest: false });
    const haloMat = new THREE.MeshBasicMaterial({ color: 0x22d66c, transparent: true, opacity: 0.95, depthTest: false });

    const pad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.024;
    ring.add(pad);

    const barT = 0.032;
    const barN = new THREE.Mesh(new THREE.PlaneGeometry(1, barT), barMat);
    const barS = new THREE.Mesh(new THREE.PlaneGeometry(1, barT), barMat);
    const barE = new THREE.Mesh(new THREE.PlaneGeometry(barT, 1), barMat);
    const barW = new THREE.Mesh(new THREE.PlaneGeometry(barT, 1), barMat);
    [barN, barS, barE, barW].forEach((b) => { b.rotation.x = -Math.PI / 2; b.position.y = 0.030; ring.add(b); });

    const dots = [];
    [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].forEach(([dx, dz]) => {
      const halo = new THREE.Mesh(new THREE.CircleGeometry(0.068, 18), haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(dx, 0.032, dz);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.038, 16), dotMat);
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(dx, 0.035, dz);
      ring.add(halo, dot);
      dots.push({ halo, dot, dx, dz });
    });

    ring.visible = false;
    return {
      group: ring,
      setSize: function (w, d) {
        pad.scale.set(w, d, 1);
        barN.scale.set(w, 1, 1); barN.position.set(0, 0.030, -d * 0.5);
        barS.scale.set(w, 1, 1); barS.position.set(0, 0.030,  d * 0.5);
        barE.scale.set(1, d, 1); barE.position.set( w * 0.5, 0.030, 0);
        barW.scale.set(1, d, 1); barW.position.set(-w * 0.5, 0.030, 0);
        dots.forEach((p) => {
          p.halo.position.set(p.dx * w, 0.032, p.dz * d);
          p.dot.position.set(p.dx * w, 0.035, p.dz * d);
        });
      }
    };
  }

  function createDecorSystem(scene, initialRoom) {
    let room = initialRoom || { obstacles: [], staticObstacles: [], bounds: { minX: -4, maxX: 4, minZ: -4, maxZ: 4 } };
    let currentRoomId = (room && room.id) || 'bruno';
    let currentDecorScale = 1.25;
    let currentDefaultLayout = (room && room.defaultDecor) || DEFAULT_LAYOUT;
    const itemsGroup = new THREE.Group();
    scene.add(itemsGroup);

    const selectionRing = createSelectionRing();
    scene.add(selectionRing.group);

    const items = [];
    const undoStack = [];
    let selectedItem = null;
    let nextUid = 1;

    function getMeta(type) {
      return CATALOG.find((c) => c.id === type) || CATALOG[0];
    }

    function snapshotLayout() {
      return items.map((it) => ({
        type: it.type,
        x: Number(it.group.position.x.toFixed(2)),
        z: Number(it.group.position.z.toFixed(2)),
        rotY: Number(it.group.rotation.y.toFixed(3))
      }));
    }

    function pushUndo() {
      undoStack.push(snapshotLayout());
      if (undoStack.length > 20) undoStack.shift();
    }

    function syncObstacles() {
      room.obstacles.length = 0;
      if (room.staticObstacles) { for (let k = 0; k < room.staticObstacles.length; k++) room.obstacles.push(room.staticObstacles[k]); }
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const m = it.meta;
        const x = it.group.position.x;
        const z = it.group.position.z;
        if (m.colType === 'box') {
          const c = Math.abs(Math.cos(it.group.rotation.y));
          const s = Math.abs(Math.sin(it.group.rotation.y));
          const hx = (m.hx * c + m.hz * s) * currentDecorScale;
          const hz = (m.hx * s + m.hz * c) * currentDecorScale;
          room.obstacles.push({
            type: 'box',
            name: m.name,
            minX: x - hx, maxX: x + hx,
            minZ: z - hz, maxZ: z + hz,
            x, z, r: Math.hypot(hx, hz)
          });
        } else {
          room.obstacles.push({ type: 'circle', name: m.name, x, z, r: m.r * currentDecorScale });
        }
      }
    }

    function saveToStorage() {
      try {
        localStorage.setItem(STORAGE_PREFIX + currentRoomId, JSON.stringify(snapshotLayout()));
      } catch (e) {}
    }

    function addItem(type, x, z, rotY, skipUndo) {
      if (!skipUndo) pushUndo();
      const meta = getMeta(type);
      const built = createItemMesh(type, currentDecorScale);
      const gx = THREE.MathUtils.clamp(Math.round(x * 10) / 10, room.bounds.minX + 0.35, room.bounds.maxX - 0.35);
      const gz = THREE.MathUtils.clamp(Math.round(z * 10) / 10, room.bounds.minZ + 0.35, room.bounds.maxZ - 0.35);
      built.group.position.set(gx, 0, gz);
      built.group.rotation.y = rotY || 0;
      const uid = nextUid++;
      built.group.userData.decorUid = uid;
      built.group.traverse((ch) => { ch.userData.decorUid = uid; });
      itemsGroup.add(built.group);

      const rec = {
        uid,
        type,
        meta,
        group: built.group,
        extraLight: built.extraLight,
        litterCtrl: built.litterCtrl
      };
      items.push(rec);
      syncObstacles();
      return rec;
    }

    function selectItem(rec) {
      selectedItem = rec || null;
      if (!selectedItem) {
        selectionRing.group.visible = false;
        return;
      }
      const m = selectedItem.meta;
      const w = m.colType === 'box' ? m.hx * 2 + 0.16 : m.r * 2 + 0.16;
      const d = m.colType === 'box' ? m.hz * 2 + 0.16 : m.r * 2 + 0.16;
      selectionRing.setSize(w, d);
      selectionRing.group.position.copy(selectedItem.group.position);
      selectionRing.group.rotation.y = selectedItem.group.rotation.y;
      selectionRing.group.visible = true;
    }

    function moveSelectedTo(wx, wz) {
      if (!selectedItem) return;
      const sx = Math.round(wx * 10) / 10;
      const sz = Math.round(wz * 10) / 10;
      const pad = 0.35;
      selectedItem.group.position.x = THREE.MathUtils.clamp(sx, room.bounds.minX + pad, room.bounds.maxX - pad);
      selectedItem.group.position.z = THREE.MathUtils.clamp(sz, room.bounds.minZ + pad, room.bounds.maxZ - pad);
      selectionRing.group.position.copy(selectedItem.group.position);
      syncObstacles();
    }

    function rotateSelected(deltaRad) {
      if (!selectedItem) return;
      pushUndo();
      selectedItem.group.rotation.y += (deltaRad || Math.PI / 4);
      selectionRing.group.rotation.y = selectedItem.group.rotation.y;
      syncObstacles();
      saveToStorage();
    }

    function deleteSelected() {
      if (!selectedItem) return;
      pushUndo();
      const idx = items.indexOf(selectedItem);
      if (idx >= 0) items.splice(idx, 1);
      itemsGroup.remove(selectedItem.group);
      selectItem(null);
      syncObstacles();
      saveToStorage();
    }

    function loadLayout(list) {
      while (items.length) {
        const it = items.pop();
        itemsGroup.remove(it.group);
      }
      selectItem(null);
      (list || DEFAULT_LAYOUT).forEach((d) => addItem(d.type, d.x, d.z, d.rotY, true));
      syncObstacles();
    }

    function undo() {
      if (!undoStack.length) return false;
      const prev = undoStack.pop();
      loadLayout(prev);
      saveToStorage();
      return true;
    }

    function setNightMode(isNight) {
      for (let i = 0; i < items.length; i++) {
        const el = items[i].extraLight;
        if (el) {
          el.light.intensity = isNight ? 1.55 : 0.65;
          el.shadeMat.emissiveIntensity = isNight ? 0.95 : 0.45;
        }
      }
    }

    function findLitterBox() {
      return items.find((it) => it.type === 'litter_box') || null;
    }

    function scoopAllLitter() {
      let cleaned = 0;
      items.forEach((it) => {
        if (it.litterCtrl && it.litterCtrl.state !== 'clean') {
          it.litterCtrl.state = 'clean';
          it.litterCtrl.poopGroup.visible = false;
          it.litterCtrl.mound.visible = false;
          it.litterCtrl.dirtyBadge.visible = false;
          cleaned++;
        }
      });
      return cleaned;
    }

    function hasDirtyLitter() {
      return items.some((it) => it.litterCtrl && it.litterCtrl.state !== 'clean');
    }

    function pickItemByMesh(obj) {
      let cur = obj;
      while (cur) {
        if (cur.userData && cur.userData.decorUid) {
          return items.find((it) => it.uid === cur.userData.decorUid) || null;
        }
        cur = cur.parent;
      }
      return null;
    }

    function getPickableMeshes() {
      const arr = [];
      items.forEach((it) => {
        it.group.traverse((ch) => { if (ch.isMesh) arr.push(ch); });
      });
      return arr;
    }

    function getSelectedScreenPos(camera, width, height) {
      if (!selectedItem) return null;
      const p = selectedItem.group.position.clone();
      p.y += 1.48;
      p.project(camera);
      return {
        x: (p.x * 0.5 + 0.5) * width,
        y: (-p.y * 0.5 + 0.5) * height
      };
    }

    function update(dt, elapsed) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].litterCtrl) items[i].litterCtrl.update(dt, elapsed);
      }
    }

    function switchRoom(newRoom, roomId, defaultDecor, decorScale) {
      room = newRoom;
      currentRoomId = roomId || (newRoom && newRoom.id) || 'bruno';
      currentDefaultLayout = defaultDecor || (newRoom && newRoom.defaultDecor) || DEFAULT_LAYOUT;
      const baseCatS = (newRoom && newRoom.catScale && newRoom.catScale[0]) ? newRoom.catScale[0] : 1.8;
      currentDecorScale = decorScale || Number((baseCatS * 0.88).toFixed(2));
      undoStack.length = 0;
      let layout = currentDefaultLayout;
      try {
        const raw = localStorage.getItem(STORAGE_PREFIX + currentRoomId);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) layout = parsed;
        }
      } catch (e) {}
      loadLayout(layout);
    }

    if (initialRoom) {
      switchRoom(initialRoom, initialRoom.id, initialRoom.defaultDecor);
    }

    return {
      CATALOG,
      switchRoom,
      items,
      addItem,
      selectItem,
      getSelected: function () { return selectedItem; },
      moveSelectedTo,
      rotateSelected,
      deleteSelected,
      undo,
      saveToStorage,
      setNightMode,
      findLitterBox,
      scoopAllLitter,
      hasDirtyLitter,
      pickItemByMesh,
      getPickableMeshes,
      getSelectedScreenPos,
      pushUndo,
      update
    };
  }

  return { createDecorSystem, CATALOG };
})();
