/**
 * 可装修家具系统 & 猫砂盆完整交互闭环（对标 Cozy Room 竖屏装修 UI + Yeswood 中古原木家具）
 * - 支持 10 种精装家具与猫玩具的自由摆放、拖拽网格吸附（0.1m）、45° 旋转、删除、撤销与 localStorage 存档
 * - 选中家具时脚下生成发光翠绿选中框（带四角圆点），并实时同步碰撞体到 room.obstacles
 * - 内置双层猫砂盆完整闭环：入盆蹲姿拉屎 → 前爪刨砂飞溅粒子 + 砂堆隆起埋砂 → 铲屎清理恢复整洁
 */
window.DecorSystem = (function () {
  'use strict';

  const STORAGE_PREFIX = 'cat_house_v1020_layout_';

  const CATALOG = [
    { id: 'food_bowl',    name: '双碗猫粮盆', icon: '🥣', cat: 'cat',   colType: 'box',    hx: 0.30, hz: 0.18 },
    { id: 'litter_box',   name: '双层猫砂盆', icon: '🚽', cat: 'cat',   colType: 'box',    hx: 0.36, hz: 0.28 },
    { id: 'cat_tree',     name: '原木猫爬架', icon: '🪵', cat: 'cat',   colType: 'box',    hx: 0.44, hz: 0.44 },
    { id: 'cat_bed',      name: '奶油软猫窝', icon: '🛏️', cat: 'cat',   colType: 'circle', r: 0.36 },
    { id: 'scratch_ball', name: '剑麻猫抓球', icon: '🧶', cat: 'cat',   colType: 'circle', r: 0.18 },
    { id: 'scratch_board',name: '瓦楞猫抓板', icon: '📦', cat: 'cat',   colType: 'box',    hx: 0.34, hz: 0.18, walkableFloor: true },
    { id: 'sofa_walnut',  name: '中古皮沙发', icon: '🛋️', cat: 'furn',  colType: 'box',    hx: 1.24, hz: 0.50 },
    { id: 'tv_cabinet',   name: '黑胶电视柜', icon: '📺', cat: 'furn',  colType: 'box',    hx: 1.15, hz: 0.32 },
    { id: 'coffee_table', name: '中古圆茶几', icon: '☕', cat: 'furn',  colType: 'circle', r: 0.52 },
    { id: 'armchair',     name: '碎花单人椅', icon: '🪑', cat: 'furn',  colType: 'circle', r: 0.46 },
    { id: 'floor_lamp',   name: '暖光落地灯', icon: '💡', cat: 'light', colType: 'circle', r: 0.26 },
    { id: 'plant_fiddle', name: '复古盆绿植', icon: '🪴', cat: 'light', colType: 'circle', r: 0.32 },
    { id: 'pastel_desk',  name: '紫粉电脑桌', icon: '💻', cat: 'furn',  colType: 'box',    hx: 0.66, hz: 0.36 },
    { id: 'neon_cat_lamp',name: '猫耳紫氛灯', icon: '💜', cat: 'light', colType: 'circle', r: 0.26 },
    { id: 'photo_wall',   name: '回忆相册墙', icon: '🖼️', cat: 'furn',  colType: 'box',    hx: 1.35, hz: 0.08, wallMounted: true }
  ];

  const DEFAULT_LAYOUT = [
    // 极简透气猫猫配套（保留大片开阔通道，所有物件可在装修模式自由增删拖拽）
    { type: 'litter_box',   x:  4.2, z:  3.8, rotY: 0.0 },
    { type: 'cat_tree',     x:  4.4, z: -0.6, rotY: 0.0 },
    { type: 'cat_bed',      x: -0.6, z: -3.9, rotY:  0.0 },
    { type: 'scratch_ball', x:  2.4, z:  2.4, rotY:  0.0 }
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
    let foodCtrl = null;
    let toyCtrl = null;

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
      // v9.8.3 真实蓬松织物猫窝：深棕防滑底垫 + 焦糖燕麦前开口软包靠垫圈 + 滚边缝线 + 羊羔绒凹陷内垫
      const bedBaseMat   = new THREE.MeshStandardMaterial({ color: 0x4e3a2b, roughness: 0.96, metalness: 0.0 });
      const bolsterMat   = new THREE.MeshStandardMaterial({ color: 0xb07248, roughness: 0.94, metalness: 0.0 });
      const pipingMat    = new THREE.MeshStandardMaterial({ color: 0x7a4b2c, roughness: 0.90, metalness: 0.0 });
      const sherpaMat    = new THREE.MeshStandardMaterial({ color: 0xead5ba, roughness: 0.98, metalness: 0.0 });
      const tuftMat      = new THREE.MeshStandardMaterial({ color: 0xcfb08b, roughness: 0.95, metalness: 0.0 });

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.345, 0.026, 28), bedBaseMat);
      base.position.y = 0.013;
      base.scale.set(1.06, 1.0, 0.98);
      base.receiveShadow = true;

      // 开口朝前 (+Z) 的 U 型环抱靠垫围栏（圆弧 275°），留出低矮前入口方便猫猫钻窝
      const bolsterArc = Math.PI * 1.54;
      const bolster = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.092, 16, 32, bolsterArc), bolsterMat);
      bolster.rotation.x = Math.PI / 2;
      bolster.rotation.z = Math.PI * 0.5 + (Math.PI * 2 - bolsterArc) * 0.5;
      bolster.scale.set(1.06, 0.98, 0.90);
      bolster.position.y = 0.095;
      bolster.castShadow = bolster.receiveShadow = true;

      // 两端圆润收口枕头帽，消除切口生硬感
      const halfGap = (Math.PI * 2 - bolsterArc) * 0.5;
      [-1, 1].forEach((side) => {
        const a = Math.PI * 0.5 + side * halfGap;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.090, 14, 12), bolsterMat);
        cap.scale.set(1.0, 0.90, 1.0);
        cap.position.set(Math.cos(a) * 0.270, 0.095, Math.sin(a) * 0.250);
        cap.castShadow = cap.receiveShadow = true;
        g.add(cap);
      });

      // 上沿深色滚边缝线增加布艺层次感
      const piping = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.014, 8, 28, bolsterArc), pipingMat);
      piping.rotation.x = Math.PI / 2;
      piping.rotation.z = bolster.rotation.z;
      piping.scale.set(1.06, 0.98, 1.0);
      piping.position.y = 0.168;

      // 蓬松羊羔绒内垫 + 中心绗缝压扣
      const innerPad = new THREE.Mesh(new THREE.SphereGeometry(0.235, 22, 14), sherpaMat);
      innerPad.scale.set(1.04, 0.26, 0.96);
      innerPad.position.set(0, 0.056, 0.01);
      innerPad.receiveShadow = true;

      const tuft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.012, 12), tuftMat);
      tuft.position.set(0, 0.112, 0.01);

      // 前入口软垫门槛 + 织唛小标签
      const lip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), sherpaMat);
      lip.scale.set(1.45, 0.34, 0.72);
      lip.position.set(0, 0.042, 0.205);
      lip.receiveShadow = true;

      const tag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.024, 0.008), pipingMat);
      tag.position.set(0, 0.030, 0.335);

      g.add(base, bolster, piping, innerPad, tuft, lip, tag);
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
      const stripe = new THREE.Mesh(
        new THREE.TorusGeometry(0.148, 0.012, 8, 20),
        new THREE.MeshStandardMaterial({ color: 0xb08452, roughness: 0.9 })
      );
      ball.add(stripe);
      g.add(frame, pL, pR, ball);
      toyCtrl = {
        spinVel: 0,
        spin: function (v) { this.spinVel = Math.max(this.spinVel, v || 7.5); },
        update: function (dt) {
          if (this.spinVel > 0.02) {
            ball.rotation.x += this.spinVel * dt;
            ball.rotation.z += this.spinVel * 0.35 * dt;
            this.spinVel *= Math.max(0, 1 - dt * 2.2);
          }
        }
      };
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

      // v9.5: 3 块可独立点击清理的猫砂便便结块 + 3D 交互猫砂铲
      const poopGroup = new THREE.Group();
      poopGroup.visible = false;
      const poopMat = new THREE.MeshStandardMaterial({ color: 0x6b4528, roughness: 0.75 });
      const clumpSandMat = new THREE.MeshStandardMaterial({ color: 0xb69e78, roughness: 0.94 });
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x3bf08a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false });
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });

      const clumpOffsets = [
        { x: -0.15, z: -0.05 },
        { x:  0.02, z:  0.06 },
        { x:  0.16, z: -0.04 }
      ];
      const clumps = [];
      for (let i = 0; i < 3; i++) {
        const cg = new THREE.Group();
        cg.position.set(clumpOffsets[i].x, 0.095, clumpOffsets[i].z);
        cg.visible = false;

        const cMound = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), clumpSandMat);
        cMound.scale.set(1.15, 0.55, 1.05);
        const cPoop = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), poopMat);
        cPoop.scale.set(1.25, 0.85, 0.95);
        cPoop.position.set(0, 0.02, 0);

        const cRing = new THREE.Mesh(new THREE.RingGeometry(0.065, 0.092, 24), ringMat.clone());
        cRing.rotation.x = -Math.PI / 2;
        cRing.position.y = 0.045;
        cRing.visible = false;

        // 慷慨的不可见点击球，确保手机触屏手指轻松点中每块结块
        const hitSphere = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), hitMat);
        hitSphere.position.y = 0.04;
        hitSphere.userData.isLitterClump = true;
        hitSphere.userData.litterClumpIdx = i;

        cg.add(cMound, cPoop, cRing, hitSphere);
        g.add(cg);
        clumps.push({ group: cg, mound: cMound, poop: cPoop, ring: cRing, hitSphere, active: false, basePos: cg.position.clone() });
      }

      // 兼容旧引用：poopGroup 与 mound 映射到整体结块状态
      const mound = new THREE.Mesh(new THREE.SphereGeometry(0.10, 12, 8), sandMat);
      mound.scale.set(1.1, 0.42, 1.0);
      mound.position.set(0, 0.092, 0);
      mound.visible = false;

      // 3D 猫砂铲模型（手柄 + 镂空铲头）
      const scoopGroup = new THREE.Group();
      const scoopMat = new THREE.MeshStandardMaterial({ color: 0xf7efe4, roughness: 0.42 });
      const scoopAccent = new THREE.MeshStandardMaterial({ color: 0x34c77b, roughness: 0.45 });
      const scoopHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.020, 0.24, 10), scoopAccent);
      scoopHandle.rotation.x = Math.PI * 0.42;
      scoopHandle.position.set(0, 0.08, 0.14);
      const scoopPan = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.018, 0.15), scoopMat);
      scoopPan.position.set(0, 0.0, 0);
      const scoopBack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.048, 0.016), scoopMat);
      scoopBack.position.set(0, 0.02, 0.072);
      const scoopL = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.04, 0.15), scoopMat);
      scoopL.position.set(-0.068, 0.018, 0);
      const scoopR = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.04, 0.15), scoopMat);
      scoopR.position.set(0.068, 0.018, 0);
      scoopGroup.add(scoopHandle, scoopPan, scoopBack, scoopL, scoopR);
      scoopGroup.visible = false;
      g.add(scoopGroup);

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

      let scoopAnim = null; // { idx, t, dur, startPos, onDone }
      let scoopHighlight = false;

      litterCtrl = {
        state: 'clean', // 'clean' | 'pooped' | 'buried'
        poopGroup,
        mound,
        dirtyBadge,
        sandParticles,
        clumps,
        scoopGroup,
        activateAllClumps: function (buried) {
          for (let i = 0; i < clumps.length; i++) {
            const c = clumps[i];
            c.active = true;
            c.group.visible = true;
            c.group.position.copy(c.basePos);
            c.group.scale.set(1, 1, 1);
            c.poop.visible = !buried;
            c.mound.scale.set(buried ? 1.25 : 0.7, buried ? 0.65 : 0.3, buried ? 1.15 : 0.7);
            c.ring.visible = scoopHighlight;
          }
          mound.visible = false;
          poopGroup.visible = false;
        },
        // v10.6: 一次上厕所只产生 1 坨猫砂坨坨（最多累积 3 坨）
        activateOneClump: function (buried) {
          mound.visible = false;
          poopGroup.visible = false;
          for (let i = 0; i < clumps.length; i++) {
            const c = clumps[i];
            if (!c.active) {
              c.active = true;
              c.group.visible = true;
              c.group.position.copy(c.basePos);
              c.group.scale.set(1, 1, 1);
              c.poop.visible = !buried;
              c.mound.scale.set(buried ? 1.25 : 0.7, buried ? 0.65 : 0.3, buried ? 1.15 : 0.7);
              c.ring.visible = scoopHighlight;
              return i;
            }
          }
          return -1;
        },
        buryClump: function (idx) {
          const c = clumps[idx];
          if (!c || !c.active) return;
          c.poop.visible = false;
          c.mound.scale.set(1.25, 0.65, 1.15);
        },
        hasRoomForClump: function () {
          return this.getRemainingCount() < clumps.length;
        },
        getRemainingCount: function () {
          let cnt = 0;
          for (let i = 0; i < clumps.length; i++) if (clumps[i].active) cnt++;
          return cnt;
        },
        setScoopHighlight: function (on) {
          scoopHighlight = !!on;
          for (let i = 0; i < clumps.length; i++) {
            clumps[i].ring.visible = scoopHighlight && clumps[i].active;
          }
        },
        getClumpHitMeshes: function () {
          const out = [];
          for (let i = 0; i < clumps.length; i++) {
            if (clumps[i].active) out.push(clumps[i].hitSphere);
          }
          return out;
        },
        scoopClump: function (idx, onDone) {
          if (scoopAnim) return false;
          const c = clumps[idx];
          if (!c || !c.active) return false;
          c.ring.visible = false;
          scoopAnim = { idx, t: 0, dur: 0.58, basePos: c.basePos.clone(), onDone: onDone || null };
          scoopGroup.visible = true;
          this.emitSandBurst();
          return true;
        },
        spawnSandBurst: function () { this.emitSandBurst(); },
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
          if (scoopHighlight) {
            const pulse = 0.92 + Math.sin(elapsed * 6.0) * 0.14;
            for (let i = 0; i < clumps.length; i++) {
              if (clumps[i].active && clumps[i].ring.visible) {
                clumps[i].ring.scale.set(pulse, pulse, 1);
              }
            }
          }
          if (scoopAnim) {
            scoopAnim.t += dt;
            const p = Math.min(1, scoopAnim.t / scoopAnim.dur);
            const c = clumps[scoopAnim.idx];
            const bp = scoopAnim.basePos;
            if (p < 0.35) {
              // 铲头滑入砂底
              const u = p / 0.35;
              scoopGroup.position.set(bp.x, 0.12 - u * 0.03, bp.z + 0.18 * (1 - u));
              scoopGroup.rotation.set(-0.25 * (1 - u), 0, 0);
            } else if (p < 0.78) {
              // 铲起结块并抖落猫砂
              const u = (p - 0.35) / 0.43;
              const liftY = 0.09 + u * 0.30;
              const shake = Math.sin(u * Math.PI * 5) * 0.05;
              scoopGroup.position.set(bp.x + shake * 0.3, liftY, bp.z + u * 0.06);
              scoopGroup.rotation.set(0.18, 0, shake * 2.5);
              c.group.position.set(bp.x + shake * 0.3, liftY + 0.02, bp.z + u * 0.06);
            } else {
              // 倾倒消失
              const u = (p - 0.78) / 0.22;
              const sVal = Math.max(0.01, 1 - u);
              scoopGroup.position.set(bp.x + u * 0.12, 0.39 - u * 0.08, bp.z + 0.06 + u * 0.10);
              scoopGroup.rotation.set(0.18, 0, u * 0.9);
              c.group.scale.set(sVal, sVal, sVal);
            }
            if (p >= 1) {
              c.active = false;
              c.group.visible = false;
              c.group.position.copy(bp);
              c.group.scale.set(1, 1, 1);
              scoopGroup.visible = false;
              const doneCb = scoopAnim.onDone;
              scoopAnim = null;
              if (this.getRemainingCount() === 0) {
                this.state = 'clean';
                dirtyBadge.visible = false;
                scoopHighlight = false;
              }
              if (doneCb) doneCb(this.getRemainingCount());
            }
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
    } else if (type === 'food_bowl') {
      // 原木双碗猫粮盆（左碗猫粮堆 + 右碗清水 + 缺粮红点提示 + 倒猫粮下落粒子）
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.30), oakMat);
      stand.position.y = 0.04;
      stand.castShadow = stand.receiveShadow = true;

      const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xfbf7f0, roughness: 0.32 });
      const bowlL = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.095, 0.07, 20), ceramicMat);
      bowlL.position.set(-0.14, 0.095, 0);
      bowlL.castShadow = true;
      const bowlR = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.095, 0.07, 20), ceramicMat);
      bowlR.position.set(0.14, 0.095, 0);
      bowlR.castShadow = true;

      const water = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.095, 0.014, 18),
        new THREE.MeshStandardMaterial({ color: 0x7fd2f5, roughness: 0.15, metalness: 0.1 })
      );
      water.position.set(0.14, 0.118, 0);

      const kibbleMat = new THREE.MeshStandardMaterial({ color: 0x8b5628, roughness: 0.85 });
      const kibbleMound = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), kibbleMat);
      kibbleMound.scale.set(1.0, 0.52, 1.0);
      kibbleMound.position.set(-0.14, 0.112, 0);

      // 空碗提示小气泡 🥣
      const ec = document.createElement('canvas');
      ec.width = 128; ec.height = 128;
      const ectx = ec.getContext('2d');
      ectx.fillStyle = 'rgba(255, 240, 232, 0.96)';
      ectx.beginPath(); ectx.arc(64, 64, 52, 0, Math.PI * 2); ectx.fill();
      ectx.strokeStyle = '#ff6b4a'; ectx.lineWidth = 7; ectx.stroke();
      ectx.font = '56px sans-serif'; ectx.textAlign = 'center'; ectx.textBaseline = 'middle';
      ectx.fillText('🥣', 64, 68);
      const emptyBadge = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(ec), transparent: true }));
      emptyBadge.scale.set(0.32, 0.32, 1);
      emptyBadge.position.set(-0.14, 0.46, 0);
      emptyBadge.visible = false;

      // 倒猫粮下落颗粒池
      const kibbleDrops = [];
      const pelGeo = new THREE.SphereGeometry(0.015, 6, 6);
      for (let i = 0; i < 20; i++) {
        const pm = new THREE.Mesh(pelGeo, kibbleMat);
        pm.visible = false;
        g.add(pm);
        kibbleDrops.push({ mesh: pm, vx: 0, vy: 0, vz: 0, life: 0 });
      }

      g.add(stand, bowlL, bowlR, water, kibbleMound, emptyBadge);

      foodCtrl = {
        foodLevel: 1.0, // 0..1
        kibbleMound,
        emptyBadge,
        syncVisual: function () {
          const lv = Math.max(0, Math.min(1, this.foodLevel));
          kibbleMound.visible = lv > 0.04;
          if (kibbleMound.visible) {
            const s = 0.45 + 0.55 * lv;
            kibbleMound.scale.set(s, 0.20 + 0.38 * lv, s);
            kibbleMound.position.y = 0.095 + 0.022 * lv;
          }
          emptyBadge.visible = lv <= 0.05;
        },
        consume: function (amt) {
          this.foodLevel = Math.max(0, this.foodLevel - (amt || 0.36));
          this.syncVisual();
          return this.foodLevel;
        },
        pourFood: function () {
          this.foodLevel = 1.0;
          this.syncVisual();
          for (let i = 0; i < kibbleDrops.length; i++) {
            const p = kibbleDrops[i];
            p.mesh.visible = true;
            p.mesh.position.set(-0.14 + (Math.random() - 0.5) * 0.12, 0.42 + Math.random() * 0.28, (Math.random() - 0.5) * 0.10);
            p.vx = (Math.random() - 0.5) * 0.16;
            p.vy = -0.35 - Math.random() * 0.45;
            p.vz = (Math.random() - 0.5) * 0.16;
            p.life = 0.55 + Math.random() * 0.25;
          }
        },
        update: function (dt, elapsed) {
          if (emptyBadge.visible) {
            emptyBadge.position.y = 0.46 + Math.sin(elapsed * 4.5) * 0.04;
          }
          for (let i = 0; i < kibbleDrops.length; i++) {
            const p = kibbleDrops[i];
            if (p.life > 0) {
              p.life -= dt;
              p.vy -= 2.4 * dt;
              p.mesh.position.x += p.vx * dt;
              p.mesh.position.y = Math.max(0.11, p.mesh.position.y + p.vy * dt);
              p.mesh.position.z += p.vz * dt;
              if (p.life <= 0) p.mesh.visible = false;
            }
          }
        }
      };
      foodCtrl.syncVisual();
    }

    if (!g.children.length && window.FurnitureDecoupler && (window.FurnitureDecoupler.hasExtractedModel && window.FurnitureDecoupler.hasExtractedModel(type) || window.FurnitureDecoupler.getEntry(type))) {
      const decMesh = window.FurnitureDecoupler.createDecoupledMeshSync(type, 1.0);
      if (decMesh && decMesh.userData && decMesh.userData._nativeWorldScale) {
        const ratio = (itemScale || 1.25) / decMesh.userData._nativeWorldScale;
        g.scale.setScalar(ratio);
        g.userData._extractedOrigGlb = true;
      }
      g.add(decMesh);
    }

    if (type === 'scratch_board') {
      // v10.2.1: 波浪形高密度瓦楞纸猫抓板（带瓦楞纹理、原木侧挡板与猫薄荷碎屑）
      const c = document.createElement('canvas');
      c.width = 256; c.height = 128;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#c89963';
      ctx.fillRect(0, 0, 256, 128);
      for (let x = 0; x < 256; x += 6) {
        ctx.fillStyle = (x % 12 === 0) ? '#a67642' : '#d8ad78';
        ctx.fillRect(x, 0, 3, 128);
      }
      // 少许淡绿色猫薄荷碎屑
      ctx.fillStyle = '#6f8f54';
      for (let k = 0; k < 28; k++) {
        ctx.fillRect((k * 37) % 244 + 6, (k * 53) % 116 + 6, 3, 2);
      }
      const corrTex = new THREE.CanvasTexture(c);
      corrTex.wrapS = THREE.RepeatWrapping;
      corrTex.wrapT = THREE.RepeatWrapping;
      corrTex.repeat.set(2, 1);
      const corrMat = new THREE.MeshStandardMaterial({ map: corrTex, roughness: 0.94 });
      const kraftSideMat = new THREE.MeshStandardMaterial({ color: 0xebd7bd, roughness: 0.78 });
      const trimMat = new THREE.MeshStandardMaterial({ color: 0xb88450, roughness: 0.85 });

      // 波浪曲面主体（由 7 段微拱瓦楞块平滑衔接）
      const segs = 7;
      const totalL = 0.64;
      const segL = totalL / segs;
      for (let s = 0; s < segs; s++) {
        const u = (s + 0.5) / segs; // 0..1
        const waveH = 0.055 + 0.032 * Math.sin(u * Math.PI * 2.0 - Math.PI * 0.5) + (u > 0.72 ? 0.028 * ((u - 0.72) / 0.28) : 0);
        const segMesh = new THREE.Mesh(new THREE.BoxGeometry(segL + 0.008, waveH, 0.30), corrMat);
        segMesh.position.set(-totalL * 0.5 + (s + 0.5) * segL, waveH * 0.5, 0);
        segMesh.castShadow = true;
        segMesh.receiveShadow = true;
        g.add(segMesh);
      }
      // 前后两条奶油木纹侧护板 + 爪印装饰圆点
      [-0.158, 0.158].forEach((sz) => {
        const side = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.072, 0.018), kraftSideMat);
        side.position.set(0, 0.036, sz);
        side.castShadow = true;
        side.receiveShadow = true;
        g.add(side);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.67, 0.012, 0.022), trimMat);
        cap.position.set(0, 0.074, sz);
        g.add(cap);
      });
    }

    let photoWallCtrl = null;
    if (type === 'photo_wall' && window.PhotoWallSystem) {
      const pwBuilt = window.PhotoWallSystem.createPhotoWallMesh(1.0);
      g.add(pwBuilt.group);
      photoWallCtrl = pwBuilt.photoWallCtrl;
      if (pwBuilt.extraLight) extraLight = pwBuilt.extraLight;
    }

    return { group: g, extraLight, litterCtrl, foodCtrl, toyCtrl, photoWallCtrl };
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
      setValid: function (ok) {
        const c = ok ? 0x2ee67a : 0xff4d5a;
        barMat.color.setHex(c);
        padMat.color.setHex(ok ? 0x3bf08a : 0xff3b4a);
        haloMat.color.setHex(ok ? 0x22d66c : 0xe03240);
      },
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
    let hpa = null;
    const itemsGroup = new THREE.Group();
    scene.add(itemsGroup);

    const selectionRing = createSelectionRing();
    scene.add(selectionRing.group);

    // 0.4m 装修网格叠加层（仅在装修模式显示）
    const GRID_STEP = 0.4;
    const gridGroup = new THREE.Group();
    gridGroup.visible = false;
    scene.add(gridGroup);

    let lastGridStats = { cols: 0, rows: 0, totalCells: 0, step: GRID_STEP, bounds: null, fullRoom: true };
    function sampleGridY(wx, wz) {
      let baseY = 0.028;
      if (hpa && typeof hpa.sampleHeight === 'function') {
        const h = hpa.sampleHeight(wx, wz);
        if (typeof h === 'number' && isFinite(h) && h >= 0 && h < 0.45) baseY = Math.max(baseY, h + 0.036);
      }
      if (room && Array.isArray(room.rugs)) {
        for (let i = 0; i < room.rugs.length; i++) {
          const rg = room.rugs[i];
          if (wx >= rg.minX - 0.5 && wx <= rg.maxX + 0.5 && wz >= rg.minZ - 0.5 && wz <= rg.maxZ + 0.5) {
            baseY = Math.max(baseY, (rg.topY || 0.14) + 0.095);
          }
        }
      }
      return baseY;
    }

    function rebuildFloorGrid() {
      while (gridGroup.children.length) {
        const ch = gridGroup.children.pop();
        if (ch.geometry) ch.geometry.dispose();
        if (ch.material) ch.material.dispose();
      }
      if (!room || !room.bounds) return;
      const b = room.bounds;
      const minX = Math.floor(b.minX / GRID_STEP) * GRID_STEP;
      const maxX = Math.ceil(b.maxX / GRID_STEP) * GRID_STEP;
      const minZ = Math.floor(b.minZ / GRID_STEP) * GRID_STEP;
      const maxZ = Math.ceil(b.maxZ / GRID_STEP) * GRID_STEP;
      const width = maxX - minX, depth = maxZ - minZ;
      const cols = Math.round(width / GRID_STEP), rows = Math.round(depth / GRID_STEP);
      lastGridStats = { cols, rows, totalCells: cols * rows, step: GRID_STEP, bounds: { minX, maxX, minZ, maxZ }, fullRoom: true };

      const tint = new THREE.Mesh(
        new THREE.PlaneGeometry(width, depth),
        new THREE.MeshBasicMaterial({ color: 0x22c97a, transparent: true, opacity: 0.08, depthWrite: false })
      );
      tint.rotation.x = -Math.PI / 2;
      tint.position.set((minX + maxX) * 0.5, 0.015, (minZ + maxZ) * 0.5);
      tint.renderOrder = 2;
      gridGroup.add(tint);

      const minorPts = [], majorPts = [];
      const segStep = Math.max(GRID_STEP, Math.min(1.2, Math.max(width, depth) / 28));
      for (let ci = 0; ci <= cols; ci++) {
        const x = minX + ci * GRID_STEP;
        const arr = (ci % 4 === 0 || ci === cols) ? majorPts : minorPts;
        for (let z = minZ; z < maxZ - 0.001; z += segStep) {
          const z2 = Math.min(maxZ, z + segStep);
          const ym = Math.max(sampleGridY(x, z), sampleGridY(x, z2));
          arr.push(x, ym, z, x, ym, z2);
        }
      }
      for (let ri = 0; ri <= rows; ri++) {
        const z = minZ + ri * GRID_STEP;
        const arr = (ri % 4 === 0 || ri === rows) ? majorPts : minorPts;
        for (let x = minX; x < maxX - 0.001; x += segStep) {
          const x2 = Math.min(maxX, x + segStep);
          const ym = Math.max(sampleGridY(x, z), sampleGridY(x2, z));
          arr.push(x, ym, z, x2, ym, z);
        }
      }
      if (minorPts.length) {
        const gMin = new THREE.BufferGeometry();
        gMin.setAttribute('position', new THREE.Float32BufferAttribute(minorPts, 3));
        const lMin = new THREE.LineSegments(gMin, new THREE.LineBasicMaterial({ color: 0x35f2a2, transparent: true, opacity: 0.34, depthWrite: false }));
        lMin.renderOrder = 3; gridGroup.add(lMin);
      }
      if (majorPts.length) {
        const gMaj = new THREE.BufferGeometry();
        gMaj.setAttribute('position', new THREE.Float32BufferAttribute(majorPts, 3));
        const lMaj = new THREE.LineSegments(gMaj, new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.62, depthWrite: false }));
        lMaj.renderOrder = 4; gridGroup.add(lMaj);
      }
    }

    function setGridVisible(vis) {
      if (vis) rebuildFloorGrid();
      gridGroup.visible = !!vis;
    }

    function snapGrid(v) {
      return Math.round(v / GRID_STEP) * GRID_STEP;
    }


    // v10.2.0: 六大房间真实 3D 墙面毫米级贴墙标定（紧贴墙体 0.01m 间隙，零悬空）
    const ROOM_WALL_SPECS = {
      bruno: {
        wallX: { axis: 'x', fixed: 14.64, rotY: -Math.PI * 0.5, min: -9.5, max: 9.8 },
        wallZ: { axis: 'z', fixed: -14.03, rotY: 0, min: -9.5, max: 9.5 },
        wallY: 16.16,
        wallScale: 2.12,
        defaultPos: { x: 14.64, y: 16.16, z: 5.20, rotY: -Math.PI * 0.5 }
      },
      at: {
        wallZ: { axis: 'z', fixed: -16.46, rotY: 0, min: -8.5, max: 10.2 },
        wallX: { axis: 'x', fixed: -13.38, rotY: Math.PI * 0.5, min: -11.0, max: 11.0 },
        wallY: 8.40,
        wallScale: 2.65,
        defaultPos: { x: 6.02, y: 8.40, z: -16.46, rotY: 0 }
      },
      gpt6: {
        wallX: { axis: 'x', fixed: -10.29, rotY: Math.PI * 0.5, min: -7.0, max: 10.2 },
        wallZ: { axis: 'z', fixed: -9.54, rotY: 0, min: -7.5, max: 10.2 },
        wallY: 6.65,
        wallScale: 2.15,
        defaultPos: { x: -10.29, y: 6.65, z: 6.45, rotY: Math.PI * 0.5 }
      },
      apt_living: {
        wallX: { axis: 'x', fixed: -9.70, rotY: Math.PI * 0.5, min: -5.8, max: 5.2 },
        wallZ: { axis: 'z', fixed: -7.50, rotY: 0, min: -7.0, max: 7.0 },
        wallY: 5.28,
        wallScale: 1.42,
        defaultPos: { x: -9.70, y: 5.28, z: 2.65, rotY: Math.PI * 0.5 }
      },
      sooah: {
        wallZ: { axis: 'z', fixed: -7.29, rotY: 0, min: -5.2, max: 5.2 },
        wallX: { axis: 'x', fixed: -6.99, rotY: Math.PI * 0.5, min: -5.2, max: 5.2 },
        wallY: 4.65,
        wallScale: 1.66,
        defaultPos: { x: -2.15, y: 4.65, z: -7.29, rotY: 0 }
      },
      ivan: {
        wallZ: { axis: 'z', fixed: -7.14, rotY: 0, min: -4.8, max: 5.2 },
        wallX: { axis: 'x', fixed:  7.14, rotY: -Math.PI * 0.5, min: -5.0, max: 5.2 },
        wallY: 4.85,
        wallScale: 1.65,
        defaultPos: { x: 4.35, y: 4.85, z: -7.14, rotY: 0 }
      },
      anuj: {
        wallZ: { axis: 'z', fixed: -5.65, rotY: 0, min: -4.2, max: 4.5 },
        wallX: { axis: 'x', fixed: -5.62, rotY: Math.PI * 0.5, min: -4.2, max: 4.2 },
        wallY: 5.75,
        wallScale: 0.90,
        defaultPos: { x: -5.62, y: 5.75, z: 2.78, rotY: Math.PI * 0.5 }
      },
      // v10.9.2：红色圣诞小屋（christmas 圣诞阁楼）补上相册墙，挂在阁楼后墙（内墙面 z=-3.0）上，配合略微抬高的默认视角能直接看到
      christmas: {
        wallZ: { axis: 'z', fixed: -2.96, rotY: 0, min: -1.6, max: 1.6 },
        wallX: { axis: 'x', fixed: 2.96, rotY: -Math.PI * 0.5, min: -1.2, max: 2.0 },
        wallY: 4.10,
        wallScale: 0.80,
        defaultPos: { x: 0.90, y: 4.10, z: -2.96, rotY: 0 }
      },
      // v10.10.1：圣诞双层小屋补上相册墙，挂在小屋左侧内墙（x=-6.80）靠前、阁楼之外的墙面
      xmas_duplex: {
        wallX: { axis: 'x', fixed: -6.80, rotY: Math.PI * 0.5, min: -6.2, max: 2.0 },
        wallZ: { axis: 'z', fixed: 6.80, rotY: Math.PI, min: -4.6, max: 4.6 },
        wallY: 5.50,
        wallScale: 0.75,
        // 挂在沙发上方、阁楼栏杆前，避免被楼梯/栏杆挡住
        defaultPos: { x: 2.40, y: 5.50, z: 3.20, rotY: Math.PI }
      },
      // 樱花庭院：小屋正面右侧白墙（朝庭院/镜头）
      sakura: {
        wallX: { axis: 'x', fixed: 4.45, rotY: -Math.PI * 0.5, min: -3.2, max: 0.4 },
        wallZ: { axis: 'z', fixed: 1.15, rotY: 0, min: 4.2, max: 8.4 },
        wallY: 2.00,
        wallScale: 0.60,
        defaultPos: { x: 6.30, y: 2.00, z: 1.15, rotY: 0 }
      }
    };

    // v10.9.2：不放相册墙的房间（公寓厨房保留为空）
    const NO_PHOTO_WALL_ROOMS = { apt_kitchen: true };

    function getBackWalls(meta) {
      const spec = ROOM_WALL_SPECS[currentRoomId];
      if (spec) return spec;
      const b = (room && room.bounds) || { minX: -4, maxX: 4, minZ: -4, maxZ: 4 };
      const cam = (room && room.camPortrait) || { x: 20, y: 15, z: 20 };
      const halfSpan = Math.min(((meta && meta.hx) || 1.15) * currentDecorScale * 0.85, Math.max(0.8, (b.maxX - b.minX) * 0.32));
      const inset = 0.02;
      const wallY = Math.max(3.6, 2.4 * currentDecorScale);
      const wallZ = cam.z >= 0
        ? { axis: 'z', fixed: b.minZ + inset, rotY: 0, min: b.minX + halfSpan, max: b.maxX - halfSpan }
        : { axis: 'z', fixed: b.maxZ - inset, rotY: Math.PI, min: b.minX + halfSpan, max: b.maxX - halfSpan };
      const wallX = cam.x >= 0
        ? { axis: 'x', fixed: b.minX + inset, rotY: Math.PI * 0.5, min: b.minZ + halfSpan, max: b.maxZ - halfSpan }
        : { axis: 'x', fixed: b.maxX - inset, rotY: -Math.PI * 0.5, min: b.minZ + halfSpan, max: b.maxZ - halfSpan };
      return { wallZ, wallX, wallY, wallScale: currentDecorScale * 0.86 };
    }

    function snapToWall(wx, wz, meta, preferRotY) {
      const { wallZ, wallX, wallY } = getBackWalls(meta);
      let useXWall = false;
      if (typeof preferRotY === 'number' && !isNaN(preferRotY)) {
        const dZ = Math.abs(Math.atan2(Math.sin(preferRotY - wallZ.rotY), Math.cos(preferRotY - wallZ.rotY)));
        const dX = Math.abs(Math.atan2(Math.sin(preferRotY - wallX.rotY), Math.cos(preferRotY - wallX.rotY)));
        useXWall = dX < dZ;
      } else {
        const distZ = Math.abs(wz - wallZ.fixed);
        const distX = Math.abs(wx - wallX.fixed);
        useXWall = distX < distZ;
      }
      if (useXWall) {
        const cz = THREE.MathUtils.clamp(snapGrid(wz), Math.min(wallX.min, wallX.max), Math.max(wallX.min, wallX.max));
        return { x: wallX.fixed, y: wallY, z: cz, rotY: wallX.rotY };
      }
      const cx = THREE.MathUtils.clamp(snapGrid(wx), Math.min(wallZ.min, wallZ.max), Math.max(wallZ.min, wallZ.max));
      return { x: cx, y: wallY, z: wallZ.fixed, rotY: wallZ.rotY };
    }

    function isPlacementValid(wx, wz, meta, rotY, ignoreUid) {
      const b = room && room.bounds;
      const pad = 0.25;
      if (b && (wx < b.minX + pad || wx > b.maxX - pad || wz < b.minZ + pad || wz > b.maxZ - pad)) return false;
      const c = Math.abs(Math.cos(rotY || 0)), s = Math.abs(Math.sin(rotY || 0));
      const hx = (meta.colType === 'box' ? (meta.hx * c + meta.hz * s) : meta.r) * currentDecorScale * 0.88;
      const hz = (meta.colType === 'box' ? (meta.hx * s + meta.hz * c) : meta.r) * currentDecorScale * 0.88;
      const rad = Math.min(hx, hz);

      const statics = (room && room.staticObstacles) || [];
      if (statics.length && hpa && hx < 1.2 && hz < 1.2 && !hpa.isOverheadClear(wx, wz, rad + 0.10)) return false;

      const walkMargin = 0.12;
      for (let i = 0; i < statics.length; i++) {
        const o = statics[i];
        if (o.type === 'box') {
          if (wx + hx + walkMargin > o.minX && wx - hx - walkMargin < o.maxX &&
              wz + hz + walkMargin > o.minZ && wz - hz - walkMargin < o.maxZ) return false;
        } else {
          if (Math.hypot(wx - o.x, wz - o.z) < (o.r || 0.6) + rad + walkMargin) return false;
        }
      }
      const soft = 0.72;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.uid === ignoreUid) continue;
        const m = it.meta;
        const c2 = Math.abs(Math.cos(it.group.rotation.y || 0)), s2 = Math.abs(Math.sin(it.group.rotation.y || 0));
        const hx2 = (m.colType === 'box' ? (m.hx * c2 + m.hz * s2) : m.r) * currentDecorScale * soft;
        const hz2 = (m.colType === 'box' ? (m.hx * s2 + m.hz * c2) : m.r) * currentDecorScale * soft;
        if (Math.abs(wx - it.group.position.x) < hx * 0.82 + hx2 &&
            Math.abs(wz - it.group.position.z) < hz * 0.82 + hz2) return false;
      }
      return true;
    }

    function findNearestFreeCell(startX, startZ, meta, rotY) {
      const sx = snapGrid(startX), sz = snapGrid(startZ);
      if (isPlacementValid(sx, sz, meta, rotY, -1)) return { x: sx, z: sz };
      for (let ring = 1; ring <= 24; ring++) {
        for (let dx = -ring; dx <= ring; dx++) {
          for (let dz = -ring; dz <= ring; dz++) {
            if (Math.abs(dx) !== ring && Math.abs(dz) !== ring) continue;
            const cx = sx + dx * GRID_STEP, cz = sz + dz * GRID_STEP;
            if (isPlacementValid(cx, cz, meta, rotY, -1)) return { x: cx, z: cz };
          }
        }
      }
      return { x: sx, z: sz };
    }

    const items = [];
    const undoStack = [];
    let selectedItem = null;
    let nextUid = 1;

    function getMeta(type) {
      const found = CATALOG.find((c) => c.id === type);
      if (found) return found;
      if (window.FurnitureDecoupler && window.FurnitureDecoupler.getDecorMeta) {
        const decMeta = window.FurnitureDecoupler.getDecorMeta(type);
        if (decMeta) return decMeta;
      }
      return CATALOG[0];
    }

    function snapshotLayout() {
      return items.map((it) => ({
        type: it.type,
        x: Number(it.group.position.x.toFixed(2)),
        z: Number(it.group.position.z.toFixed(2)),
        rotY: Number(it.group.rotation.y.toFixed(3)),
        exact: true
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
        if (m && (m.wallMounted || m.walkableFloor)) continue;
        const x = it.group.position.x;
        const z = it.group.position.z;
        if (it.type === 'cat_tree') {
          // v10.2.2: 猫爬架碰撞细分为两根立柱（保留双平台可跳上/可放置趴卧，并允许猫咪贴近柱子抓挠）
          const ry = it.group.rotation.y || 0;
          const cr = Math.cos(ry), sr = Math.sin(ry);
          const sc = currentDecorScale;
          const posts = [
            { lx: -0.14, lz: -0.10, r: 0.095, h: 1.08, nm: '猫爬架主柱' },
            { lx:  0.18, lz:  0.14, r: 0.085, h: 0.62, nm: '猫爬架副柱' }
          ];
          for (let pk = 0; pk < posts.length; pk++) {
            const p = posts[pk];
            const px = x + (p.lx * cr + p.lz * sr) * sc;
            const pz = z + (-p.lx * sr + p.lz * cr) * sc;
            room.obstacles.push({ type: 'circle', name: p.nm, x: px, z: pz, r: p.r * sc, minY: 0, maxY: p.h * sc });
          }
          continue;
        }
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
      if (hpa) {
        const decorOnly = room.obstacles.slice((room.staticObstacles || []).length);
        hpa.updateDynamicObstacles(decorOnly, 0.24 * (currentDecorScale / 1.25));
        if (hpa.setDynamicPerchMeshes) hpa.setDynamicPerchMeshes(getPickableMeshes().filter((m) => !m.userData.photoWallCtrl));
      }
    }

    function saveToStorage() {
      try {
        localStorage.setItem(STORAGE_PREFIX + currentRoomId, JSON.stringify(snapshotLayout()));
      } catch (e) {}
    }

    function addItem(type, x, z, rotY, skipUndo, exactPos) {
      if (!skipUndo) pushUndo();
      const meta = getMeta(type);
      const wallSpec = meta.wallMounted ? getBackWalls(meta) : null;
      const effScale = (meta.wallMounted && wallSpec && wallSpec.wallScale) ? wallSpec.wallScale : currentDecorScale;
      const built = createItemMesh(type, effScale);
      let gx = x, gz = z, gy = 0, finalRotY = rotY || 0;
      if (meta.wallMounted) {
        if (exactPos && wallSpec && wallSpec.defaultPos && Math.abs(x - wallSpec.defaultPos.x) < 0.05 && Math.abs(z - wallSpec.defaultPos.z) < 0.05) {
          gx = wallSpec.defaultPos.x;
          gy = wallSpec.defaultPos.y;
          gz = wallSpec.defaultPos.z;
          finalRotY = wallSpec.defaultPos.rotY;
        } else {
          const wpos = snapToWall(x, z, meta, typeof rotY === 'number' ? rotY : undefined);
          gx = wpos.x;
          gy = wpos.y;
          gz = wpos.z;
          finalRotY = wpos.rotY;
        }
      } else {
        if (!exactPos) {
          const free = findNearestFreeCell(x, z, meta, rotY || 0);
          gx = free.x;
          gz = free.z;
        }
        gy = hpa ? Math.max(0, hpa.sampleHeight(gx, gz) - 0.004) : 0;
      }
      built.group.position.set(gx, gy, gz);
      built.group.rotation.y = finalRotY;
      built.group.updateMatrixWorld(true);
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
        litterCtrl: built.litterCtrl,
        foodCtrl: built.foodCtrl,
        toyCtrl: built.toyCtrl,
        photoWallCtrl: built.photoWallCtrl || null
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
      selectionRing.setValid(true);
      selectionRing.setSize(w * currentDecorScale, d * currentDecorScale);
      selectionRing.group.position.copy(selectedItem.group.position);
      selectionRing.group.rotation.y = selectedItem.group.rotation.y;
      selectionRing.group.visible = true;
    }

    function moveSelectedTo(wx, wz) {
      if (!selectedItem) return false;
      if (selectedItem.meta.wallMounted) {
        const wpos = snapToWall(wx, wz, selectedItem.meta);
        selectionRing.setValid(true);
        selectedItem.group.position.set(wpos.x, wpos.y, wpos.z);
        selectedItem.group.rotation.y = wpos.rotY;
        selectedItem.group.updateMatrixWorld(true);
        selectionRing.group.position.set(wpos.x, 0.02, wpos.z);
        selectionRing.group.rotation.y = wpos.rotY;
        return true;
      }
      const pad = 0.35;
      const sx = THREE.MathUtils.clamp(snapGrid(wx), room.bounds.minX + pad, room.bounds.maxX - pad);
      const sz = THREE.MathUtils.clamp(snapGrid(wz), room.bounds.minZ + pad, room.bounds.maxZ - pad);
      const ok = isPlacementValid(sx, sz, selectedItem.meta, selectedItem.group.rotation.y, selectedItem.uid);
      selectionRing.setValid(ok);
      if (ok) {
        selectedItem.group.position.x = sx;
        selectedItem.group.position.z = sz;
        selectedItem.group.position.y = hpa ? Math.max(0, hpa.sampleHeight(sx, sz) - 0.004) : 0;
        selectedItem.lastValidX = sx;
        selectedItem.lastValidZ = sz;
        selectedItem.group.updateMatrixWorld(true);
        selectionRing.group.position.copy(selectedItem.group.position);
        syncObstacles();
      } else {
        selectionRing.group.position.set(sx, 0, sz);
      }
      return ok;
    }

    function commitDragSelected() {
      if (!selectedItem) return;
      selectionRing.setValid(true);
      selectionRing.group.position.copy(selectedItem.group.position);
    }

    function rotateSelected(deltaRad) {
      if (!selectedItem) return;
      pushUndo();
      if (selectedItem.meta.wallMounted) {
        const { wallZ, wallX, wallY } = getBackWalls(selectedItem.meta);
        const onZ = Math.abs(Math.atan2(Math.sin(selectedItem.group.rotation.y - wallZ.rotY), Math.cos(selectedItem.group.rotation.y - wallZ.rotY))) < 0.35;
        if (onZ) {
          const cz = THREE.MathUtils.clamp(selectedItem.group.position.z, Math.min(wallX.min, wallX.max), Math.max(wallX.min, wallX.max));
          selectedItem.group.position.set(wallX.fixed, wallY, cz);
          selectedItem.group.rotation.y = wallX.rotY;
        } else {
          const cx = THREE.MathUtils.clamp(selectedItem.group.position.x, Math.min(wallZ.min, wallZ.max), Math.max(wallZ.min, wallZ.max));
          selectedItem.group.position.set(cx, wallY, wallZ.fixed);
          selectedItem.group.rotation.y = wallZ.rotY;
        }
        selectedItem.group.updateMatrixWorld(true);
        selectionRing.group.position.set(selectedItem.group.position.x, 0.02, selectedItem.group.position.z);
        selectionRing.group.rotation.y = selectedItem.group.rotation.y;
        saveToStorage();
        return;
      }
      selectedItem.group.rotation.y += (deltaRad || Math.PI / 4);
      selectedItem.group.updateMatrixWorld(true);
      selectionRing.group.rotation.y = selectedItem.group.rotation.y;
      syncObstacles();
      saveToStorage();
    }

    function deleteSelected() {
      if (!selectedItem) return;
      pushUndo();
      const idx = items.indexOf(selectedItem);
      if (idx >= 0) items.splice(idx, 1);
      if (selectedItem.photoWallCtrl && selectedItem.photoWallCtrl.dispose) selectedItem.photoWallCtrl.dispose();
      itemsGroup.remove(selectedItem.group);
      selectItem(null);
      syncObstacles();
      saveToStorage();
    }

    function clearAllItems(skipUndo) {
      if (!skipUndo) pushUndo();
      selectItem(null);
      while (items.length) { const it = items.pop(); if (it.photoWallCtrl && it.photoWallCtrl.dispose) it.photoWallCtrl.dispose(); itemsGroup.remove(it.group); }
      syncObstacles();
      saveToStorage();
    }
    function replaceLayout(list, skipUndo) {
      if (!skipUndo) pushUndo();
      loadLayout(list || []);
      saveToStorage();
    }
    function getAllPlaceableCatalog() {
      if (window.FurnitureDecoupler && window.FurnitureDecoupler.getAllPlaceableDecorMeta) {
        return window.FurnitureDecoupler.getAllPlaceableDecorMeta();
      }
      return CATALOG;
    }

    function loadLayout(list) {
      while (items.length) {
        const it = items.pop();
        if (it.photoWallCtrl && it.photoWallCtrl.dispose) it.photoWallCtrl.dispose();
        itemsGroup.remove(it.group);
      }
      selectItem(null);
      const removedNative = (window.FurnitureDecoupler && window.FurnitureDecoupler.isRemovedNative) || null;
      (list || DEFAULT_LAYOUT).forEach((d) => {
        // v11.0：房间解耦取消后，旧存档里的原生解耦家具直接跳过
        if (d && removedNative && removedNative(d.type)) return;
        const rec = addItem(d.type, d.x, d.z, d.rotY, true, Boolean(d && d.exact));
        if (rec && d && typeof d.y === 'number' && isFinite(d.y)) {
          rec.group.position.y = d.y;
          rec.group.updateMatrixWorld(true);
        }
      });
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

    function findItemsByType(type) {
      return items.filter((it) => it.type === type);
    }

    function findLitterBox() {
      return items.find((it) => it.type === 'litter_box') || null;
    }

    function findFoodBowl(preferHasFood) {
      const bowls = items.filter((it) => it.type === 'food_bowl');
      if (!bowls.length) return null;
      if (preferHasFood) {
        const full = bowls.find((b) => b.foodCtrl && b.foodCtrl.foodLevel > 0.05);
        if (full) return full;
      }
      return bowls[0];
    }

    function refillAllFood() {
      let count = 0;
      items.forEach((it) => {
        if (it.type === 'food_bowl' && it.foodCtrl) {
          it.foodCtrl.pourFood();
          count++;
        }
      });
      return count;
    }

    function findCatBed() {
      return items.find((it) => it.type === 'cat_bed') || null;
    }

    function findToy() {
      return items.find((it) => it.type === 'scratch_board') || items.find((it) => it.type === 'scratch_ball') || items.find((it) => it.type === 'cat_tree') || null;
    }
    function findScratchBoard() {
      return items.find((it) => it.type === 'scratch_board') || null;
    }
    function findCatTree() {
      return items.find((it) => it.type === 'cat_tree') || null;
    }
    function getCatTreePostWorldPos(it) {
      if (!it || !it.group) return null;
      const ry = it.group.rotation.y || 0;
      const cr = Math.cos(ry), sr = Math.sin(ry);
      const sc = it.group.scale.x || currentDecorScale;
      return {
        x: it.group.position.x + (-0.14 * cr + -0.10 * sr) * sc,
        z: it.group.position.z + (0.14 * sr + -0.10 * cr) * sc,
        r: 0.068 * sc
      };
    }
    function getScratchBoardTopY(it) {
      if (!it || !it.group) return 0.07;
      const sc = it.group.scale.x || currentDecorScale;
      return (it.group.position.y || 0) + 0.062 * sc;
    }

    function findDirtyLitterBox() {
      return items.find((it) => it.litterCtrl && it.litterCtrl.state !== 'clean') || null;
    }

    function scoopAllLitter() {
      let cleaned = 0;
      items.forEach((it) => {
        if (it.litterCtrl && it.litterCtrl.state !== 'clean') {
          it.litterCtrl.state = 'clean';
          it.litterCtrl.clumps.forEach((c) => { c.active = false; c.group.visible = false; c.ring.visible = false; });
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


    function findPhotoWall() {
      return items.find((it) => it.type === 'photo_wall' && it.photoWallCtrl) || null;
    }

    function getPhotoWallHitMeshes() {
      const out = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].photoWallCtrl && items[i].photoWallCtrl.hitMeshes) {
          const hm = items[i].photoWallCtrl.hitMeshes;
          for (let j = 0; j < hm.length; j++) out.push(hm[j]);
        }
      }
      return out;
    }

    function update(dt, elapsed) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].litterCtrl) items[i].litterCtrl.update(dt, elapsed);
        if (items[i].foodCtrl)   items[i].foodCtrl.update(dt, elapsed);
        if (items[i].toyCtrl)       items[i].toyCtrl.update(dt, elapsed);
        if (items[i].photoWallCtrl) items[i].photoWallCtrl.update(dt, elapsed);
      }
    }

    function switchRoom(newRoom, roomId, defaultDecor, decorScale, hpaEngine) {
      if (hpaEngine !== undefined) hpa = hpaEngine;
      room = newRoom;
      currentRoomId = roomId || (newRoom && newRoom.id) || 'bruno';
      currentDefaultLayout = defaultDecor || (newRoom && newRoom.defaultDecor) || DEFAULT_LAYOUT;
      const baseCatS = (newRoom && newRoom.catScale && newRoom.catScale[0]) ? newRoom.catScale[0] : 1.8;
      currentDecorScale = decorScale || Number((baseCatS * 0.88).toFixed(2));
      undoStack.length = 0;
      let layout = currentDefaultLayout;
      let hasSaved = false;
      try {
        const raw = localStorage.getItem(STORAGE_PREFIX + currentRoomId);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) { layout = parsed; hasSaved = true; }
        }
      } catch (e) {}
      // 旧版 xmas_duplex 相册墙挂在右侧墙（x=-6.8, z=2.6）会被栏杆挡住；
      // 迁移到沙发上方的新默认位置（只迁移明显还在旧位置的情况）
      if (currentRoomId === 'xmas_duplex' && Array.isArray(layout)) {
        const oldWall = layout.find((d) => d && d.type === 'photo_wall');
        if (oldWall && Math.abs(oldWall.x + 6.8) < 0.9 && Math.abs(oldWall.z - 2.6) < 1.3) {
          oldWall.x = 2.40;
          oldWall.z = 3.20;
          oldWall.rotY = Math.PI;
        }
      }
      if (NO_PHOTO_WALL_ROOMS[currentRoomId] && Array.isArray(layout)) {
        layout = layout.filter((d) => !(d && d.type === 'photo_wall'));
      } else if ((!hasSaved || currentRoomId === 'christmas' || currentRoomId === 'xmas_duplex') && Array.isArray(layout) && !layout.some((d) => d && d.type === 'photo_wall')) {
        const spec = ROOM_WALL_SPECS[currentRoomId];
        if (spec && spec.defaultPos) {
          layout = layout.concat([{
            type: 'photo_wall',
            x: spec.defaultPos.x,
            z: spec.defaultPos.z,
            rotY: spec.defaultPos.rotY,
            exact: true
          }]);
        }
      }
      loadLayout(layout);
      if (gridGroup.visible) rebuildFloorGrid();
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
      GRID_STEP,
      setGridVisible,
      rebuildFloorGrid,
      getGridStats: function () { return lastGridStats; },
      clearAllItems,
      replaceLayout,
      getAllPlaceableCatalog,
      commitDragSelected,
      moveSelectedTo,
      rotateSelected,
      deleteSelected,
      undo,
      saveToStorage,
      setNightMode,
      findItemsByType,
      findFoodBowl,
      refillAllFood,
      findCatBed,
      findToy,
      findScratchBoard,
      findCatTree,
      getCatTreePostWorldPos,
      getScratchBoardTopY,
      findLitterBox,
      findDirtyLitterBox,
      scoopAllLitter,
      hasDirtyLitter,
      pickItemByMesh,
      getPickableMeshes,
      findPhotoWall,
      getPhotoWallHitMeshes,
      getSelectedScreenPos,
      pushUndo,
      update
    };
  }

  return { createDecorSystem, CATALOG };
})();
