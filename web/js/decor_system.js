/**
 * 可装修家具系统 & 猫砂盆完整交互闭环（对标 Cozy Room 竖屏装修 UI + Yeswood 中古原木家具）
 * - 支持 10 种精装家具与猫玩具的自由摆放、拖拽网格吸附（0.1m）、45° 旋转、删除、撤销与 localStorage 存档
 * - 选中家具时脚下生成发光翠绿选中框（带四角圆点），并实时同步碰撞体到 room.obstacles
 * - 内置双层猫砂盆完整闭环：入盆蹲姿拉屎 → 前爪刨砂飞溅粒子 + 砂堆隆起埋砂 → 铲屎清理恢复整洁
 */
window.DecorSystem = (function () {
  'use strict';

  const STORAGE_PREFIX = 'cat_house_v1020_layout_';

  // v12.1: Sculta 0.4.7 精细建模猫用品预解码缓存（双碗猫粮盆 / 双层猫砂盆 / 奶油软猫窝 / 剑麻猫抓球 / 瓦楞猫抓板）
  const SCULTA_TYPES = ['scratch_ball', 'scratch_board', 'litter_box', 'food_bowl', 'cat_bed'];
  const scultaCache = Object.create(null);
  const scultaWaiters = Object.create(null);
  let scultaPreloadStarted = false;

  function cloneScultaModel(type) {
    const src = scultaCache[type];
    if (!src) return null;
    const cl = src.clone(true);
    cl.traverse(function (o) {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(function (m) {
        if (!m) return;
        m.userData = m.userData || {};
        m.userData.__srgbLinear = true;
      });
    });
    return cl;
  }

  function attachScultaVisual(type, holder, onMounted) {
    ensureScultaPreload();
    const applyNow = function () {
      const cl = cloneScultaModel(type);
      if (!cl) return false;
      while (holder.children.length) holder.remove(holder.children[0]);
      holder.add(cl);
      if (onMounted) onMounted(cl);
      return true;
    };
    if (applyNow()) return true;
    if (!scultaWaiters[type]) scultaWaiters[type] = [];
    scultaWaiters[type].push(applyNow);
    return false;
  }

  function ensureScultaPreload() {
    if (scultaPreloadStarted) return;
    if (!window.PACK_CAT_PROPS || !window.RoomManager || !window.RoomManager.parseGzipGlb) return;
    scultaPreloadStarted = true;
    SCULTA_TYPES.forEach(function (t) {
      const b64 = window.PACK_CAT_PROPS[t];
      if (!b64) return;
      window.RoomManager.parseGzipGlb(b64).then(function (gltf) {
        if (!gltf || !gltf.scene) return;
        scultaCache[t] = gltf.scene;
        const ws = scultaWaiters[t];
        if (ws && ws.length) {
          delete scultaWaiters[t];
          for (let i = 0; i < ws.length; i++) {
            try { ws[i](); } catch (e) {}
          }
        }
      }).catch(function () {});
    });
  }
  setTimeout(ensureScultaPreload, 0);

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
    { id: 'plant_fiddle', name: '复古盆绿植', icon: '🪴', cat: 'plant', colType: 'circle', r: 0.32 },
    { id: 'pastel_desk',  name: '紫粉电脑桌', icon: '💻', cat: 'furn',  colType: 'box',    hx: 0.66, hz: 0.36 },
    { id: 'neon_cat_lamp',name: '猫耳紫氛灯', icon: '💜', cat: 'light', colType: 'circle', r: 0.26 },
    { id: 'photo_wall',   name: '回忆相册墙', icon: '🖼️', cat: 'furn',  colType: 'box',    hx: 1.35, hz: 0.08, wallMounted: true },
    // v11.9 精细低模家具（与家具解耦库同 id，尺寸/碰撞体保持一致）
    { id: 'sofa_cream',    name: '云朵布艺沙发',   icon: '🛋️', cat: 'furn',  colType: 'box',    hx: 1.12, hz: 0.46 },
    { id: 'coffee_walnut', name: '胡桃木矮茶几',   icon: '☕', cat: 'furn',  colType: 'box',    hx: 0.62, hz: 0.34 },
    { id: 'desk_oak',      name: '原木书桌',       icon: '🖥️', cat: 'furn',  colType: 'box',    hx: 0.78, hz: 0.36 },
    { id: 'chair_accent',  name: '奶油休闲单椅',   icon: '🪑', cat: 'furn',  colType: 'circle', r: 0.46 },
    { id: 'bookshelf_oak', name: '原木落地书架',   icon: '📚', cat: 'furn',  colType: 'box',    hx: 0.58, hz: 0.21 },
    // v11.9 绿植盆栽（独立「植物」分类页签）
    { id: 'plant_monstera', name: '龟背竹绿植盆栽', icon: '🪴', cat: 'plant', colType: 'circle', r: 0.46 },
    { id: 'plant_pothos',   name: '绿萝垂吊盆栽',   icon: '🌿', cat: 'plant', colType: 'circle', r: 0.22 },
    { id: 'plant_succulent',name: '多肉组合小盆栽', icon: '🌵', cat: 'plant', colType: 'circle', r: 0.17 },
    { id: 'plant_osmanthus',name: '桂花木桶盆栽',   icon: '🌼', cat: 'plant', colType: 'circle', r: 0.30 },
    { id: 'plant_narcissus',name: '水仙青瓷浅盆',   icon: '🏵️', cat: 'plant', colType: 'circle', r: 0.22 },
    { id: 'plant_stand',    name: '原木植物花架',   icon: '🪜', cat: 'plant', colType: 'box',    hx: 0.44, hz: 0.19 }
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

    // ===== v11.9 低模精细建模小工具（陶盆 / 叶片 / 枝条 / 卵石）=====
    const LEAF = {
      deep:  new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.74 }),
      mid:   new THREE.MeshStandardMaterial({ color: 0x42894a, roughness: 0.70 }),
      light: new THREE.MeshStandardMaterial({ color: 0x65a867, roughness: 0.66 }),
      sage:  new THREE.MeshStandardMaterial({ color: 0x9bbb92, roughness: 0.62 }),
      olive: new THREE.MeshStandardMaterial({ color: 0x6d8a52, roughness: 0.70 })
    };
    const PEBBLE_A = new THREE.MeshStandardMaterial({ color: 0xc9c3b6, roughness: 0.9 });
    const PEBBLE_B = new THREE.MeshStandardMaterial({ color: 0x8f8b84, roughness: 0.95 });

    // 陶瓷花盆：盆身 + 盆口圆唇 + 土面（局部原点在盆底中心）
    function makePot(rTop, rBottom, hgt, bodyColor, rimColor, segs) {
      const grp = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.50, metalness: 0.03 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, hgt, segs || 20), bodyMat);
      body.position.y = hgt * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(rTop * 0.99, Math.max(0.007, rTop * 0.055), 8, 24),
        new THREE.MeshStandardMaterial({ color: rimColor || bodyColor, roughness: 0.44 })
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = hgt * 0.99;
      const soil = new THREE.Mesh(
        new THREE.CylinderGeometry(rTop * 0.90, rTop * 0.90, Math.max(0.012, hgt * 0.055), 18),
        new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.98 })
      );
      soil.position.y = hgt * 0.93;
      soil.receiveShadow = true;
      grp.add(body, rim, soil);
      return grp;
    }

    // 薄片叶片（球体压扁成椭圆片，低模但圆润）
    function makeBlade(mat, w, thick, len) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), mat);
      m.scale.set(w, thick, len);
      m.castShadow = true;
      return m;
    }

    function makeBranch(mat, len, rBase, rTop, segs) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBase, len, segs || 7), mat);
      m.castShadow = true;
      return m;
    }

    // 龟背竹单片大叶：中脉 + 一圈留缝的裂片，做出镂空开背的感觉
    function buildMonsteraLeaf(size, mat) {
      const leafG = new THREE.Group();
      const rib = makeBranch(LEAF.deep, size * 0.70, size * 0.020, size * 0.010, 6);
      rib.rotation.x = Math.PI / 2;
      rib.position.set(0, 0, size * 0.28);
      leafG.add(rib);
      const lobes = [
        { a: 0.00, w: 0.34, l: 0.50 },
        { a: 0.55, w: 0.30, l: 0.46 }, { a: -0.55, w: 0.30, l: 0.46 },
        { a: 1.10, w: 0.24, l: 0.38 }, { a: -1.10, w: 0.24, l: 0.38 },
        { a: 1.62, w: 0.18, l: 0.28 }, { a: -1.62, w: 0.18, l: 0.28 }
      ];
      lobes.forEach((lb) => {
        const blade = makeBlade(mat, lb.w * size, size * 0.028, lb.l * size);
        blade.rotation.y = lb.a;
        blade.rotation.x = -0.07;
        const d = lb.l * size * 0.44;
        blade.position.set(Math.sin(lb.a) * d, 0, Math.cos(lb.a) * d);
        leafG.add(blade);
      });
      return leafG;
    }

    // 土面撒几颗小鹅卵石
    function scatterPebbles(parent, count, radius, y, seed) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + (seed || 0);
        const rr = radius * (0.30 + 0.62 * ((i * 37 % 11) / 11));
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.013 + (i % 3) * 0.004, 7, 5), i % 2 ? PEBBLE_A : PEBBLE_B);
        p.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
        parent.add(p);
      }
    }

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
      const bedHolder = new THREE.Group();
      g.add(bedHolder);
      if (!attachScultaVisual('cat_bed', bedHolder)) {
        const sherpaMat = new THREE.MeshStandardMaterial({ color: 0xead5ba, roughness: 0.98 });
        const bolsterMat = new THREE.MeshStandardMaterial({ color: 0xb07248, roughness: 0.94 });
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.345, 0.026, 24), bolsterMat);
        base.position.y = 0.013;
        const innerPad = new THREE.Mesh(new THREE.SphereGeometry(0.235, 16, 12), sherpaMat);
        innerPad.scale.set(1.04, 0.26, 0.96);
        innerPad.position.set(0, 0.056, 0.01);
        bedHolder.add(base, innerPad);
      }
    } else if (type === 'scratch_ball') {
      const sbHolder = new THREE.Group();
      g.add(sbHolder);
      let spinPivot = null;
      const setupSpinPivot = function (rootModel) {
        const spinMeshes = [];
        rootModel.traverse(function (o) {
          if (!o.isMesh) return;
          const nm = (o.name || '').toLowerCase();
          if (nm.indexOf('sisal_ball') >= 0 || nm.indexOf('sisal_accent') >= 0) spinMeshes.push(o);
        });
        if (spinMeshes.length) {
          rootModel.updateMatrixWorld(true);
          const box = new THREE.Box3();
          spinMeshes.forEach(function (m) { box.expandByObject(m); });
          const ctr = new THREE.Vector3();
          box.getCenter(ctr);
          rootModel.worldToLocal(ctr);
          const piv = new THREE.Group();
          piv.position.copy(ctr);
          rootModel.add(piv);
          spinMeshes.forEach(function (m) {
            if (m.parent) m.parent.remove(m);
            m.position.sub(ctr);
            piv.add(m);
          });
          spinPivot = piv;
        }
      };
      if (!attachScultaVisual('scratch_ball', sbHolder, setupSpinPivot)) {
        const fallbackBall = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 14), sisalMat);
        fallbackBall.position.set(0, 0.22, 0);
        sbHolder.add(fallbackBall);
        spinPivot = fallbackBall;
      }
      toyCtrl = {
        spinVel: 0,
        spin: function (v) { this.spinVel = Math.max(this.spinVel, v || 7.5); },
        update: function (dt) {
          if (this.spinVel > 0.02) {
            if (spinPivot) spinPivot.rotation.x += this.spinVel * dt;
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
      // v12.1: Sculta 0.4.7 北欧半开放加高防溅双层猫砂盆 + 3 块独立结块 + 绿圈 + 3D 猫砂铲
      const sandMat = new THREE.MeshStandardMaterial({ color: 0xcab898, roughness: 0.96 });
      const lbHolder = new THREE.Group();
      g.add(lbHolder);
      if (!attachScultaVisual('litter_box', lbHolder)) {
        const trayMat = new THREE.MeshStandardMaterial({ color: 0xdfd3c2, roughness: 0.68 });
        const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.52), trayMat);
        bottom.position.y = 0.03;
        lbHolder.add(bottom);
      }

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

      g.add(poopGroup, mound, dirtyBadge);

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
      // v12.1: Sculta 0.4.7 实木架高护颈双碗猫粮盆（左碗猫粮堆 + 右碗清水 + 缺粮气泡 + 下落颗粒）
      const fbHolder = new THREE.Group();
      g.add(fbHolder);
      if (!attachScultaVisual('food_bowl', fbHolder)) {
        const stand = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.30), oakMat);
        stand.position.y = 0.04;
        fbHolder.add(stand);
      }

      const kibbleMat = new THREE.MeshStandardMaterial({ color: 0x8b5628, roughness: 0.85 });
      const kibbleMound = new THREE.Mesh(new THREE.SphereGeometry(0.086, 14, 10), kibbleMat);
      kibbleMound.scale.set(1.0, 0.48, 1.0);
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

      g.add(kibbleMound, emptyBadge);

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
    } else if (type === 'sofa_cream') {
      // v11.9 云朵布艺沙发：奶油织物 + 圆润厚坐垫 + 卷边扶手 + 原木矮脚（低模精细）
      const fabMain  = new THREE.MeshStandardMaterial({ color: 0xf4ecdd, roughness: 0.97, metalness: 0.0 });
      const fabDeep  = new THREE.MeshStandardMaterial({ color: 0xe6d9c3, roughness: 0.97, metalness: 0.0 });
      const fabShade = new THREE.MeshStandardMaterial({ color: 0xd8c7ac, roughness: 0.98, metalness: 0.0 });
      const legWood  = new THREE.MeshStandardMaterial({ color: 0xb08a5c, roughness: 0.60 });

      // 四只微外撇的锥形矮脚
      [[-0.86, -0.30], [0.86, -0.30], [-0.86, 0.30], [0.86, 0.30]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.020, 0.13, 10), legWood);
        leg.position.set(lx, 0.065, lz);
        leg.rotation.z = lx > 0 ? -0.07 : 0.07;
        leg.rotation.x = lz > 0 ? 0.06 : -0.06;
        leg.castShadow = true;
        g.add(leg);
      });
      // 原木底框 + 布艺座框
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.07, 0.80), legWood);
      plinth.position.y = 0.155;
      plinth.castShadow = plinth.receiveShadow = true;
      const sofaFrame = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.22, 0.86), fabDeep);
      sofaFrame.position.y = 0.30;
      sofaFrame.castShadow = sofaFrame.receiveShadow = true;
      g.add(plinth, sofaFrame);

      // 三块云朵坐垫（椭圆厚垫 + 顶面压痕）
      for (let i = 0; i < 3; i++) {
        const cx = (i - 1) * 0.645;
        const seat = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12), fabMain);
        seat.scale.set(0.64, 0.22, 0.80);
        seat.position.set(cx, 0.50, 0.02);
        seat.castShadow = seat.receiveShadow = true;
        const dent = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), fabShade);
        dent.scale.set(0.48, 0.075, 0.62);
        dent.position.set(cx, 0.585, 0.03);
        g.add(seat, dent);
      }

      // 靠背主体 + 三只厚靠垫 + 顶端卷边
      const backBody = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.42, 0.16), fabDeep);
      backBody.position.set(0, 0.62, -0.36);
      backBody.castShadow = true;
      const backRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 2.02, 16), fabMain);
      backRoll.rotation.z = Math.PI / 2;
      backRoll.position.set(0, 0.80, -0.335);
      backRoll.castShadow = true;
      g.add(backBody, backRoll);
      for (let i = 0; i < 3; i++) {
        const cx = (i - 1) * 0.645;
        const bk = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), fabMain);
        bk.scale.set(0.60, 0.44, 0.28);
        bk.position.set(cx, 0.60, -0.22);
        bk.rotation.x = -0.10;
        bk.castShadow = true;
        g.add(bk);
      }

      // 云朵卷边扶手
      [-1, 1].forEach((sx) => {
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.86, 18), fabMain);
        arm.rotation.x = Math.PI / 2;
        arm.position.set(sx * 0.97, 0.58, 0.0);
        arm.castShadow = arm.receiveShadow = true;
        const armPad = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), fabMain);
        armPad.scale.set(0.20, 0.19, 0.90);
        armPad.position.set(sx * 0.97, 0.615, 0.0);
        const armBase = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.30, 0.86), fabDeep);
        armBase.position.set(sx * 0.985, 0.34, 0);
        armBase.castShadow = true;
        g.add(arm, armPad, armBase);
      });

      // 两个撞色抱枕
      const pillowA = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), new THREE.MeshStandardMaterial({ color: 0xa8b39a, roughness: 0.96 }));
      pillowA.scale.set(0.33, 0.33, 0.13);
      pillowA.position.set(-0.68, 0.66, -0.03);
      pillowA.rotation.set(-0.14, 0.28, 0.20);
      const pillowB = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), new THREE.MeshStandardMaterial({ color: 0xc2a184, roughness: 0.96 }));
      pillowB.scale.set(0.31, 0.31, 0.12);
      pillowB.position.set(0.62, 0.65, -0.01);
      pillowB.rotation.set(-0.12, -0.34, -0.16);
      pillowA.castShadow = pillowB.castShadow = true;
      g.add(pillowA, pillowB);
    } else if (type === 'coffee_walnut') {
      // v11.9 胡桃木矮茶几：斜切桌面 + 抽屉 + 下层置物板 + 斜腿 + 桌面小景
      const wTop  = new THREE.MeshStandardMaterial({ color: 0x5c3720, roughness: 0.46 });
      const wMid  = new THREE.MeshStandardMaterial({ color: 0x7a4a2b, roughness: 0.52 });
      const wDark = new THREE.MeshStandardMaterial({ color: 0x422616, roughness: 0.55 });
      const tTop = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.045, 0.68), wTop);
      tTop.position.y = 0.398;
      tTop.castShadow = tTop.receiveShadow = true;
      const tLip = new THREE.Mesh(new THREE.BoxGeometry(1.27, 0.020, 0.71), wMid);
      tLip.position.y = 0.366;
      const apron = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.085, 0.56), wMid);
      apron.position.y = 0.325;
      apron.castShadow = true;
      g.add(tTop, tLip, apron);
      // 抽屉面板 + 黄铜小拉手
      const drawer = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.075, 0.018), wTop);
      drawer.position.set(0.24, 0.325, 0.287);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), brassMat);
      knob.position.set(0.24, 0.325, 0.298);
      g.add(drawer, knob);
      // 四条微外撇锥腿
      [[-0.54, -0.28], [0.54, -0.28], [-0.54, 0.28], [0.54, 0.28]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.017, 0.36, 10), wDark);
        leg.position.set(lx, 0.18, lz);
        leg.rotation.z = lx > 0 ? -0.06 : 0.06;
        leg.rotation.x = lz > 0 ? 0.05 : -0.05;
        leg.castShadow = true;
        g.add(leg);
      });
      // 下层置物板 + 两条横撑
      const tShelf = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.028, 0.50), wMid);
      tShelf.position.y = 0.105;
      tShelf.castShadow = tShelf.receiveShadow = true;
      [-0.49, 0.49].forEach((sx) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.50), wDark);
        rail.position.set(sx, 0.135, 0);
        g.add(rail);
      });
      g.add(tShelf);
      // 桌面小景：两本书 + 咖啡杯 + 小花瓶
      const bookA = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.030, 0.17), new THREE.MeshStandardMaterial({ color: 0x7d5340, roughness: 0.82 }));
      bookA.position.set(-0.33, 0.436, 0.04);
      bookA.rotation.y = 0.18;
      const bookB = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.026, 0.15), new THREE.MeshStandardMaterial({ color: 0xb9a279, roughness: 0.85 }));
      bookB.position.set(-0.32, 0.464, 0.05);
      bookB.rotation.y = -0.12;
      const cupBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.055, 14), creamMat);
      cupBody.position.set(0.16, 0.449, 0.15);
      const cupHandle = new THREE.Mesh(new THREE.TorusGeometry(0.020, 0.006, 6, 12), creamMat);
      cupHandle.position.set(0.205, 0.449, 0.15);
      cupHandle.rotation.y = Math.PI / 2;
      const coffee = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.006, 12), new THREE.MeshStandardMaterial({ color: 0x4a2d1c, roughness: 0.35 }));
      coffee.position.set(0.16, 0.474, 0.15);
      const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.058, 0.008, 16), creamMat);
      saucer.position.set(0.16, 0.424, 0.15);
      g.add(bookA, bookB, cupBody, cupHandle, coffee, saucer);
      const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 0.10, 12), new THREE.MeshStandardMaterial({ color: 0xdfd7c6, roughness: 0.45 }));
      vase.position.set(-0.10, 0.471, -0.17);
      g.add(vase);
      for (let i = 0; i < 3; i++) {
        const twig = makeBranch(LEAF.olive, 0.16 + i * 0.03, 0.004, 0.002, 5);
        twig.position.set(-0.10 + (i - 1) * 0.012, 0.575 + i * 0.012, -0.17 + (i - 1) * 0.008);
        twig.rotation.z = (i - 1) * 0.24;
        g.add(twig);
      }
    } else if (type === 'bookshelf_oak') {
      // v11.9 原木落地书架：木框 + 四层格 + 真实书脊 + 收纳筐 + 顶上小盆栽
      const oakMain = new THREE.MeshStandardMaterial({ color: 0xc89a66, roughness: 0.62 });
      const oakSide = new THREE.MeshStandardMaterial({ color: 0xb8874f, roughness: 0.66 });
      const oakBack = new THREE.MeshStandardMaterial({ color: 0x8f6438, roughness: 0.78 });
      [-1, 1].forEach((sx) => {
        const side = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.80, 0.40), oakSide);
        side.position.set(sx * 0.5625, 0.90, 0);
        side.castShadow = side.receiveShadow = true;
        g.add(side);
        const bead = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.78, 8), oakMain);
        bead.position.set(sx * 0.584, 0.90, 0.19);
        g.add(bead);
      });
      const bsTop = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.035, 0.42), oakMain);
      bsTop.position.y = 1.782;
      const bsBottom = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.035, 0.42), oakMain);
      bsBottom.position.y = 0.018;
      const bsBack = new THREE.Mesh(new THREE.BoxGeometry(1.10, 1.72, 0.014), oakBack);
      bsBack.position.set(0, 0.90, -0.202);
      bsTop.castShadow = bsBottom.castShadow = true;
      g.add(bsTop, bsBottom, bsBack);
      [0.44, 0.88, 1.32].forEach((sy) => {
        const sh = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.025, 0.375), oakMain);
        sh.position.set(0, sy, 0);
        sh.castShadow = sh.receiveShadow = true;
        g.add(sh);
      });
      const bsDivider = new THREE.Mesh(new THREE.BoxGeometry(0.022, 1.72, 0.355), oakSide);
      bsDivider.position.set(0, 0.89, 0.01);
      g.add(bsDivider);
      // 书：按格摆放，高低厚薄按序号确定
      const bookCols = [0x7a4b3a, 0x3f5c6b, 0x8a6f42, 0x6b4462, 0xa2543f, 0x4c6b4f, 0xc9a15a, 0x54627e, 0x8c5a4a];
      const bookLevels = [0.036, 0.455, 0.895, 1.335];
      bookLevels.forEach((ly, li) => {
        [-1, 1].forEach((sideSign) => {
          if (li === 0 && sideSign > 0) return; // 右下角留给收纳筐
          let cursor = sideSign * 0.05;
          const count = 5 + ((li + (sideSign > 0 ? 1 : 0)) % 3);
          for (let i = 0; i < count; i++) {
            const th = 0.022 + ((i * 13) % 4) * 0.004;
            const hgt = 0.19 + ((i * 7 + li * 3) % 5) * 0.014;
            const dep = 0.20 + ((i * 5) % 3) * 0.02;
            const bk = new THREE.Mesh(
              new THREE.BoxGeometry(th, hgt, dep),
              new THREE.MeshStandardMaterial({ color: bookCols[(li * 4 + i) % bookCols.length], roughness: 0.86 })
            );
            bk.position.set(cursor + sideSign * th * 0.5, ly + hgt * 0.5, 0.03);
            bk.castShadow = true;
            g.add(bk);
            cursor += sideSign * (th + 0.004);
          }
          const lean = new THREE.Mesh(
            new THREE.BoxGeometry(0.026, 0.21, 0.19),
            new THREE.MeshStandardMaterial({ color: bookCols[(li + 3) % bookCols.length], roughness: 0.86 })
          );
          lean.position.set(cursor + sideSign * 0.03, ly + 0.105, 0.03);
          lean.rotation.z = sideSign * 0.24;
          lean.castShadow = true;
          g.add(lean);
        });
      });
      // 收纳筐（右下格）
      const basketMat = new THREE.MeshStandardMaterial({ color: 0xc9a06a, roughness: 0.92, side: THREE.DoubleSide });
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.20, 14, 1, true), basketMat);
      basket.position.set(0.30, 0.14, 0.02);
      basket.castShadow = true;
      g.add(basket);
      for (let i = 0; i < 3; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.006, 6, 18), new THREE.MeshStandardMaterial({ color: 0xa87d4c, roughness: 0.9 }));
        ring.rotation.x = Math.PI / 2;
        ring.position.set(0.30, 0.07 + i * 0.065, 0.02);
        g.add(ring);
      }
      // 顶上小盆栽
      const shelfPot = makePot(0.056, 0.045, 0.085, 0xe8e2d4, 0xd3c9b6, 14);
      shelfPot.position.set(-0.34, 1.80, 0.02);
      g.add(shelfPot);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const lf = makeBlade(i % 2 ? LEAF.mid : LEAF.light, 0.075, 0.010, 0.095);
        lf.position.set(-0.34 + Math.cos(a) * 0.035, 1.905 + (i % 3) * 0.022, 0.02 + Math.sin(a) * 0.035);
        lf.rotation.set(-0.5, -a, 0);
        g.add(lf);
      }
    } else if (type === 'desk_oak') {
      // v11.9 原木书桌：厚实橡木桌面 + 三抽侧柜 + 细腿 + 桌面小景（台灯 / 书本 / 笔筒）
      const oakTop  = new THREE.MeshStandardMaterial({ color: 0xcaa273, roughness: 0.58 });
      const oakDeep = new THREE.MeshStandardMaterial({ color: 0xb08a5c, roughness: 0.62 });
      const oakDark = new THREE.MeshStandardMaterial({ color: 0x8f6a41, roughness: 0.66 });
      const tTop = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.055, 0.72), oakTop);
      tTop.position.y = 0.752;
      tTop.castShadow = tTop.receiveShadow = true;
      const apron = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.075, 0.62), oakDeep);
      apron.position.y = 0.690;
      apron.castShadow = true;
      g.add(tTop, apron);
      // 右侧三抽柜体
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.60, 0.60), oakDeep);
      cab.position.set(0.54, 0.36, 0);
      cab.castShadow = cab.receiveShadow = true;
      g.add(cab);
      [0.19, 0.36, 0.53].forEach((dy) => {
        const face = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.145, 0.014), oakTop);
        face.position.set(0.54, dy, 0.303);
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 8), brassMat);
        handle.rotation.z = Math.PI / 2;
        handle.position.set(0.54, dy, 0.318);
        g.add(face, handle);
      });
      // 左侧两条细腿 + 后背横撑
      [[-0.66, -0.28], [-0.66, 0.28], [0.14, -0.28], [0.14, 0.28]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.015, 0.66, 8), oakDark);
        leg.position.set(lx, 0.33, lz);
        leg.castShadow = true;
        g.add(leg);
      });
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.035, 0.028), oakDark);
      rail.position.set(-0.26, 0.14, -0.26);
      g.add(rail);
      // 桌面小景：台灯 + 两本书 + 笔筒
      const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.30, 8), brassMat);
      lampPole.position.set(-0.56, 0.93, -0.16);
      const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.016, 14), brassMat);
      lampBase.position.set(-0.56, 0.788, -0.16);
      const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.10, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0xf6efdf, roughness: 0.85, side: THREE.DoubleSide }));
      lampShade.position.set(-0.56, 1.10, -0.16);
      g.add(lampPole, lampBase, lampShade);
      const bkA = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.030, 0.16), new THREE.MeshStandardMaterial({ color: 0x6f7f63, roughness: 0.86 }));
      bkA.position.set(-0.05, 0.795, 0.12);
      bkA.rotation.y = 0.14;
      const bkB = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.026, 0.15), new THREE.MeshStandardMaterial({ color: 0xbfae8e, roughness: 0.88 }));
      bkB.position.set(-0.06, 0.823, 0.13);
      bkB.rotation.y = -0.10;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.034, 0.105, 14), new THREE.MeshStandardMaterial({ color: 0xe4dccb, roughness: 0.7 }));
      cup.position.set(0.30, 0.832, -0.10);
      g.add(bkA, bkB, cup);
    } else if (type === 'chair_accent') {
      // v11.9 奶油休闲单椅：圆弧靠背 + 厚坐垫 + 四条外撇木腿
      const chairFab  = new THREE.MeshStandardMaterial({ color: 0xefe4d2, roughness: 0.95 });
      const chairDeep = new THREE.MeshStandardMaterial({ color: 0xdccdb6, roughness: 0.95 });
      const chairWood = new THREE.MeshStandardMaterial({ color: 0xb98f60, roughness: 0.62 });
      const seat = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12), chairFab);
      seat.scale.set(0.86, 0.20, 0.86);
      seat.position.y = 0.44;
      seat.castShadow = seat.receiveShadow = true;
      const seatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.36, 0.12, 20), chairDeep);
      seatBase.position.y = 0.36;
      seatBase.castShadow = true;
      g.add(seat, seatBase);
      // 圆弧靠背（半环 + 厚垫）
      const backRing = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.075, 10, 26, Math.PI), chairFab);
      backRing.rotation.x = -Math.PI / 2;
      backRing.rotation.z = Math.PI;
      backRing.position.set(0, 0.74, -0.02);
      backRing.castShadow = true;
      const backPanel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.34, 22, 1, true, Math.PI * 0.15, Math.PI * 0.7), chairDeep);
      backPanel.material.side = THREE.DoubleSide;
      backPanel.position.set(0, 0.60, -0.02);
      backPanel.castShadow = true;
      g.add(backRing, backPanel);
      // 四条外撇木腿
      [[-0.30, -0.28], [0.30, -0.28], [-0.30, 0.28], [0.30, 0.28]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.016, 0.34, 10), chairWood);
        leg.position.set(lx, 0.17, lz);
        leg.rotation.z = lx > 0 ? -0.10 : 0.10;
        leg.rotation.x = lz > 0 ? 0.08 : -0.08;
        leg.castShadow = true;
        g.add(leg);
      });
      // 坐垫上的小抱枕
      const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), new THREE.MeshStandardMaterial({ color: 0xa8b39a, roughness: 0.96 }));
      cushion.scale.set(0.30, 0.30, 0.11);
      cushion.position.set(0, 0.60, -0.14);
      cushion.rotation.x = -0.16;
      cushion.castShadow = true;
      g.add(cushion);
    } else if (type === 'plant_monstera') {
      // v11.9 龟背竹：奶油陶瓷盆 + 六片开背大叶（低模镂空感）
      const potG = makePot(0.225, 0.165, 0.36, 0xf2ece1, 0xdcd2c0, 24);
      g.add(potG);
      scatterPebbles(g, 7, 0.16, 0.352, 0.6);
      const specs = [
        { h: 0.36, ox: -0.20, oz: 0.06, size: 0.80, spin: 0.5 },
        { h: 0.48, ox: 0.19, oz: -0.10, size: 0.92, spin: 2.4 },
        { h: 0.55, ox: 0.05, oz: 0.19, size: 1.00, spin: 1.1 },
        { h: 0.66, ox: -0.13, oz: -0.15, size: 0.86, spin: 3.4 },
        { h: 0.60, ox: 0.24, oz: 0.12, size: 0.72, spin: 5.1 },
        { h: 0.72, ox: -0.03, oz: 0.02, size: 0.64, spin: 0.2 }
      ];
      const upVec = new THREE.Vector3(0, 1, 0);
      specs.forEach((sp) => {
        const base = new THREE.Vector3(0, 0.34, 0);
        const tip = new THREE.Vector3(sp.ox, 0.34 + sp.h, sp.oz);
        const dir = tip.clone().sub(base);
        const stem = makeBranch(LEAF.mid, dir.length(), 0.016, 0.010, 7);
        stem.position.copy(base).addScaledVector(dir, 0.5);
        stem.quaternion.setFromUnitVectors(upVec, dir.clone().normalize());
        g.add(stem);
        const leaf = buildMonsteraLeaf(sp.size, sp.size > 0.8 ? LEAF.deep : LEAF.mid);
        leaf.position.copy(tip);
        leaf.rotation.y = sp.spin;
        leaf.rotation.x = -0.32;
        g.add(leaf);
      });
    } else if (type === 'plant_pothos') {
      // v11.9 绿萝：灰绿陶瓷盆 + 三条垂蔓 + 心形叶
      const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.012, 18), new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.5 }));
      saucer.position.y = 0.006;
      saucer.castShadow = saucer.receiveShadow = true;
      g.add(saucer);
      const potG = makePot(0.115, 0.090, 0.17, 0xdfe6dc, 0xc6d2c3, 20);
      potG.position.y = 0.012;
      g.add(potG);
      [0.5, 2.4, 4.3].forEach((a, vi) => {
        const pts = [];
        const drop = 0.18 + vi * 0.05;
        for (let i = 0; i < 4; i++) {
          const t = i / 3;
          const r = 0.05 + (0.13 + vi * 0.035) * t;
          const y = 0.30 + 0.10 * Math.sin(t * Math.PI * 0.9) - drop * t * t;
          pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0055, 5, false), LEAF.mid);
        tube.castShadow = true;
        g.add(tube);
        for (let k = 0; k < 4; k++) {
          const p = curve.getPoint(Math.min(1, 0.22 + k * 0.22));
          const lf = makeBlade(k % 2 ? LEAF.mid : LEAF.light, 0.085, 0.010, 0.105);
          lf.position.copy(p);
          lf.rotation.set(-0.25 - (k % 3) * 0.12, -a + (k - 1.5) * 0.5, 0.18);
          g.add(lf);
        }
      });
    } else if (type === 'plant_succulent') {
      // v11.9 多肉：陶土浅盆 + 三株层叠莲座 + 铺面石
      const potG = makePot(0.135, 0.112, 0.11, 0xc98a63, 0xb87a55, 20);
      g.add(potG);
      scatterPebbles(g, 9, 0.10, 0.108, 1.1);
      const rosette = (cx, cz, s, baseColor, tipColor) => {
        const matMain = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.55 });
        const matTip = new THREE.MeshStandardMaterial({ color: tipColor, roughness: 0.5 });
        for (let ring = 0; ring < 3; ring++) {
          const count = 6 + ring * 3;
          const rr = (0.018 + ring * 0.026) * s;
          for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2 + ring * 0.45;
            const lf = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), ring === 2 ? matTip : matMain);
            lf.scale.set(0.034 * s, 0.016 * s, 0.062 * s);
            lf.position.set(cx + Math.cos(a) * rr, 0.115 + (0.030 - ring * 0.006) * s, cz + Math.sin(a) * rr);
            lf.rotation.y = -a;
            lf.rotation.x = -0.55 + ring * 0.22;
            lf.castShadow = true;
            g.add(lf);
          }
        }
      };
      rosette(0, 0, 1.15, 0x9fbf95, 0xc9948a);
      rosette(0.062, 0.030, 0.75, 0xa9c49b, 0xcba08f);
      rosette(-0.052, 0.036, 0.62, 0x8fb58a, 0xbf8f86);
    } else if (type === 'plant_osmanthus') {
      // v11.9 桂花：木桶 + 主干分枝 + 叶簇 + 金黄小花
      const barrelMat = new THREE.MeshStandardMaterial({ color: 0x8a5a35, roughness: 0.86 });
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.150, 0.30, 14), barrelMat);
      barrel.position.y = 0.15;
      barrel.castShadow = barrel.receiveShadow = true;
      g.add(barrel);
      [0.07, 0.23].forEach((hy) => {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.183, 0.010, 6, 20), new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.45, metalness: 0.5 }));
        hoop.rotation.x = Math.PI / 2;
        hoop.position.y = hy;
        g.add(hoop);
      });
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.02, 16), new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.98 }));
      soil.position.y = 0.292;
      g.add(soil);
      const barkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a30, roughness: 0.9 });
      const trunk = makeBranch(barkMat, 0.52, 0.032, 0.020, 8);
      trunk.position.y = 0.55;
      g.add(trunk);
      [
        { a: 0.4, tilt: 0.38, y: 0.86, len: 0.34 },
        { a: 2.5, tilt: 0.44, y: 0.80, len: 0.30 },
        { a: 4.6, tilt: 0.30, y: 0.92, len: 0.28 }
      ].forEach((b) => {
        const br = makeBranch(barkMat, b.len, 0.014, 0.008, 6);
        br.position.set(Math.cos(b.a) * b.len * 0.35, b.y, Math.sin(b.a) * b.len * 0.35);
        br.rotation.z = Math.cos(b.a) * b.tilt;
        br.rotation.x = -Math.sin(b.a) * b.tilt;
        g.add(br);
      });
      const clusters = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.3;
        const rad = 0.16 + ((i * 7) % 5) * 0.022;
        const cy = 0.98 + ((i * 5) % 4) * 0.055;
        const cx = Math.cos(a) * rad;
        const cz = Math.sin(a) * rad;
        clusters.push({ x: cx, y: cy, z: cz });
        for (let k = 0; k < 4; k++) {
          const lf = makeBlade([LEAF.deep, LEAF.mid, LEAF.olive][(i + k) % 3], 0.085, 0.012, 0.125);
          lf.position.set(cx + Math.cos(a + k * 1.6) * 0.045, cy + (k % 2) * 0.035, cz + Math.sin(a + k * 1.6) * 0.045);
          lf.rotation.set(-0.35 + (k % 2) * 0.3, -a + k * 0.8, 0.2);
          g.add(lf);
        }
      }
      const flowerMat = new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0x6a4a08, emissiveIntensity: 0.25, roughness: 0.6 });
      clusters.forEach((c, ci) => {
        for (let f = 0; f < 4; f++) {
          const fl = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 5), flowerMat);
          fl.position.set(c.x + Math.cos(ci + f * 2) * 0.05, c.y + 0.012 * (f % 2), c.z + Math.sin(ci + f * 2) * 0.05);
          g.add(fl);
        }
      });
    } else if (type === 'plant_narcissus') {
      // v11.9 水仙：青瓷浅盆 + 清水 + 鹅卵石 + 白花黄心
      const bowl = makePot(0.170, 0.140, 0.095, 0xdce7e2, 0xbdd0c9, 24);
      g.add(bowl);
      const water = new THREE.Mesh(
        new THREE.CylinderGeometry(0.158, 0.158, 0.014, 22),
        new THREE.MeshStandardMaterial({ color: 0xa9d8dc, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.62 })
      );
      water.position.y = 0.092;
      g.add(water);
      scatterPebbles(g, 8, 0.12, 0.10, 2.2);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.4;
        const lf = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.34 + (i % 3) * 0.05, 0.008), i % 2 ? LEAF.mid : LEAF.light);
        lf.position.set(Math.cos(a) * 0.055, 0.26, Math.sin(a) * 0.055);
        lf.rotation.y = -a;
        lf.rotation.z = Math.cos(a) * 0.28;
        lf.rotation.x = -Math.sin(a) * 0.28;
        lf.castShadow = true;
        g.add(lf);
      }
      const petalMat = new THREE.MeshStandardMaterial({ color: 0xfdfaf2, roughness: 0.5 });
      const cupMat = new THREE.MeshStandardMaterial({ color: 0xf0a934, roughness: 0.45, emissive: 0x4a2a00, emissiveIntensity: 0.15 });
      [-0.4, 0.5, 1.6].forEach((a, fi) => {
        const stemH = 0.30 + fi * 0.03;
        const stem = makeBranch(LEAF.mid, stemH, 0.006, 0.004, 5);
        stem.position.set(Math.cos(a) * 0.05, 0.10 + stemH * 0.5, Math.sin(a) * 0.05);
        stem.rotation.z = Math.cos(a) * 0.18;
        stem.rotation.x = -Math.sin(a) * 0.18;
        g.add(stem);
        const head = new THREE.Group();
        head.position.set(Math.cos(a) * 0.10, 0.11 + stemH, Math.sin(a) * 0.10);
        head.rotation.set(-0.55, -a, 0);
        for (let p = 0; p < 6; p++) {
          const pa = (p / 6) * Math.PI * 2;
          const petal = makeBlade(petalMat, 0.055, 0.005, 0.032);
          petal.position.set(Math.cos(pa) * 0.026, 0, Math.sin(pa) * 0.026);
          petal.rotation.y = -pa;
          head.add(petal);
        }
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.014, 0.020, 10), cupMat);
        cup.position.y = 0.006;
        head.add(cup);
        g.add(head);
      });
    } else if (type === 'plant_stand') {
      // v11.9 原木植物花架：A 字三层 + 三联小盆栽
      const standMat = new THREE.MeshStandardMaterial({ color: 0xc79a66, roughness: 0.62 });
      const standDark = new THREE.MeshStandardMaterial({ color: 0xa87a4c, roughness: 0.68 });
      [-1, 1].forEach((sz) => {
        [-1, 1].forEach((sx) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.020, 1.28, 8), standMat);
          leg.position.set(sx * 0.36, 0.64, sz * 0.135);
          leg.rotation.z = sx * 0.05;
          leg.rotation.x = -sz * 0.05;
          leg.castShadow = true;
          g.add(leg);
        });
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.88, 0.018), standDark);
        brace.position.set(0, 0.62, sz * 0.155);
        brace.castShadow = true;
        g.add(brace);
      });
      [0.34, 0.74, 1.14].forEach((sy) => {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.026, 0.32), standMat);
        shelf.position.y = sy;
        shelf.castShadow = shelf.receiveShadow = true;
        const lip = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.030, 0.016), standDark);
        lip.position.set(0, sy + 0.026, 0.152);
        g.add(shelf, lip);
      });
      // 第一层：陶盆多肉 + 奶油小盆绿植
      const p1 = makePot(0.070, 0.058, 0.075, 0xc98a63, 0xb87a55, 16);
      p1.position.set(-0.16, 0.353, 0.02);
      g.add(p1);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const lf = makeBlade(LEAF.sage, 0.040, 0.014, 0.055);
        lf.position.set(-0.16 + Math.cos(a) * 0.028, 0.442, 0.02 + Math.sin(a) * 0.028);
        lf.rotation.set(-0.5, -a, 0);
        g.add(lf);
      }
      const p2 = makePot(0.062, 0.052, 0.085, 0xe6decd, 0xd2c6b1, 16);
      p2.position.set(0.14, 0.353, 0.0);
      g.add(p2);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.6;
        const lf = makeBlade(i % 2 ? LEAF.mid : LEAF.light, 0.055, 0.012, 0.07);
        lf.position.set(0.14 + Math.cos(a) * 0.035, 0.455 + (i % 3) * 0.022, Math.sin(a) * 0.035);
        lf.rotation.set(-0.45, -a, 0);
        g.add(lf);
      }
      // 第二层：小绿萝
      const p3 = makePot(0.075, 0.062, 0.090, 0xdfe6dc, 0xc6d2c3, 16);
      p3.position.set(-0.02, 0.753, 0.0);
      g.add(p3);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.3;
        const lf = makeBlade(i % 2 ? LEAF.mid : LEAF.olive, 0.062, 0.012, 0.078);
        lf.position.set(-0.02 + Math.cos(a) * 0.05, 0.855 + (i % 4) * 0.018, Math.sin(a) * 0.05);
        lf.rotation.set(-0.35, -a, 0.15);
        g.add(lf);
      }
      // 第三层：小桂花
      const p4 = makePot(0.066, 0.055, 0.080, 0x8a5a35, 0x6d4527, 16);
      p4.position.set(0.06, 1.153, 0.0);
      g.add(p4);
      const standBark = new THREE.MeshStandardMaterial({ color: 0x6b4a30, roughness: 0.9 });
      const twig = makeBranch(standBark, 0.16, 0.010, 0.006, 6);
      twig.position.set(0.06, 1.305, 0.0);
      g.add(twig);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const lf = makeBlade(i % 2 ? LEAF.deep : LEAF.olive, 0.05, 0.010, 0.07);
        lf.position.set(0.06 + Math.cos(a) * 0.05, 1.355 + (i % 3) * 0.022, Math.sin(a) * 0.05);
        lf.rotation.set(-0.3, -a, 0.2);
        g.add(lf);
      }
      const standFlowerMat = new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0x6a4a08, emissiveIntensity: 0.2, roughness: 0.6 });
      for (let f = 0; f < 6; f++) {
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.010, 6, 5), standFlowerMat);
        fl.position.set(0.06 + Math.cos(f) * 0.055, 1.375 + ((f * 3) % 4) * 0.018, Math.sin(f) * 0.055);
        g.add(fl);
      }
    }

    // 只有真正的原生解耦 GLB 才走解耦网格；decor_prefab 类型在上面都有程序化建模分支，
    // 否则 createDecoupledMeshSync 会回调本函数造成无限递归（原木书桌 / 奶油休闲单椅曾直接爆栈）
    if (!g.children.length && window.FurnitureDecoupler && window.FurnitureDecoupler.hasExtractedModel && window.FurnitureDecoupler.hasExtractedModel(type)) {
      const decMesh = window.FurnitureDecoupler.createDecoupledMeshSync(type, 1.0);
      if (decMesh && decMesh.userData && decMesh.userData._nativeWorldScale) {
        const ratio = (itemScale || 1.25) / decMesh.userData._nativeWorldScale;
        g.scale.setScalar(ratio);
        g.userData._extractedOrigGlb = true;
      }
      g.add(decMesh);
    }

    if (type === 'scratch_board') {
      // v12.1: Sculta 0.4.7 波浪弧形木框瓦楞猫抓板
      const brdHolder = new THREE.Group();
      g.add(brdHolder);
      if (!attachScultaVisual('scratch_board', brdHolder)) {
        const fallback = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.075, 0.32), oakMat);
        fallback.position.y = 0.038;
        brdHolder.add(fallback);
      }
    }

    let photoWallCtrl = null;
    if (type === 'photo_wall' && window.PhotoWallSystem) {
      const pwBuilt = window.PhotoWallSystem.createPhotoWallMesh(1.0);
      g.add(pwBuilt.group);
      photoWallCtrl = pwBuilt.photoWallCtrl;
      if (pwBuilt.extraLight) extraLight = pwBuilt.extraLight;
    }

    // v11.11：程序化材质里写的十六进制色值本质是 sRGB，而 three 的 material.color 按线性空间参与光照计算，
    // 不转换的话绿植/原木在房间强光 + ACES 下会整体泛白（只剩一点绿）。这里统一转成线性空间。
    // 带贴图的材质（原生家具、照片画布）已经由贴图做了 sRGB 解码，跳过避免二次变暗。
    g.traverse(function (o) {
      if (!o.isMesh && !o.isSprite) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(function (m) {
        if (!m || !m.color || m.map) return;
        if (m.userData && m.userData.__srgbLinear) return;
        m.color.convertSRGBToLinear();
        if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0) {
          m.emissive.convertSRGBToLinear();
        }
        m.userData = m.userData || {};
        m.userData.__srgbLinear = true;
      });
    });

    // v12.0 性能优化：对静态无贴图纯色程序化家具/植物做顶点色几何合批（例：多肉 93 DC -> 1 DC，桂花 88 DC -> 1 DC）
    const MERGEABLE_TYPES = {
      sofa_walnut: 1, sofa_cream: 1, coffee_walnut: 1, desk_oak: 1, chair_accent: 1,
      bookshelf_oak: 1, tv_cabinet: 1, coffee_table: 1, armchair: 1,
      plant_fiddle: 1, plant_monstera: 1, plant_pothos: 1, plant_succulent: 1,
      plant_osmanthus: 1, plant_narcissus: 1, plant_stand: 1, pastel_desk: 1
    };
    if (MERGEABLE_TYPES[type] && !extraLight && !litterCtrl && !foodCtrl && !toyCtrl && !photoWallCtrl) {
      mergeStaticOpaqueGroup(g);
    }

    return { group: g, extraLight, litterCtrl, foodCtrl, toyCtrl, photoWallCtrl };
  }

  function mergeStaticOpaqueGroup(root) {
    root.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const mat4 = new THREE.Matrix4();
    const normalMat = new THREE.Matrix3();
    const vPos = new THREE.Vector3();
    const vNrm = new THREE.Vector3();

    const toMerge = [];
    root.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.material || Array.isArray(o.material)) return;
      const m = o.material;
      if (m.map || m.transparent || (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01)) return;
      if (!o.geometry.attributes || !o.geometry.attributes.position) return;
      toMerge.push(o);
    });
    if (toMerge.length < 3) return;

    let totalVerts = 0;
    let totalIndices = 0;
    let roughSum = 0, metalSum = 0;
    for (let i = 0; i < toMerge.length; i++) {
      const geo = toMerge[i].geometry;
      const pos = geo.attributes.position;
      totalVerts += pos.count;
      totalIndices += geo.index ? geo.index.count : pos.count;
      roughSum += (typeof toMerge[i].material.roughness === 'number' ? toMerge[i].material.roughness : 0.7);
      metalSum += (typeof toMerge[i].material.metalness === 'number' ? toMerge[i].material.metalness : 0.05);
    }

    const outPos = new Float32Array(totalVerts * 3);
    const outNrm = new Float32Array(totalVerts * 3);
    const outCol = new Float32Array(totalVerts * 3);
    const outIdx = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

    let vOff = 0;
    let iOff = 0;
    const oldGeos = new Set();
    const oldMats = new Set();
    let anyCast = false;

    for (let i = 0; i < toMerge.length; i++) {
      const mesh = toMerge[i];
      const geo = mesh.geometry;
      const m = mesh.material;
      if (mesh.castShadow) anyCast = true;
      mat4.multiplyMatrices(invRoot, mesh.matrixWorld);
      normalMat.getNormalMatrix(mat4);

      const posAttr = geo.attributes.position;
      const nrmAttr = geo.attributes.normal;
      const colAttr = geo.attributes.color;
      const cr = m.color ? m.color.r : 1;
      const cg = m.color ? m.color.g : 1;
      const cb = m.color ? m.color.b : 1;

      const baseV = vOff;
      for (let v = 0; v < posAttr.count; v++) {
        vPos.fromBufferAttribute(posAttr, v).applyMatrix4(mat4);
        const o3 = vOff * 3;
        outPos[o3] = vPos.x; outPos[o3 + 1] = vPos.y; outPos[o3 + 2] = vPos.z;
        if (nrmAttr) {
          vNrm.fromBufferAttribute(nrmAttr, v).applyMatrix3(normalMat).normalize();
          outNrm[o3] = vNrm.x; outNrm[o3 + 1] = vNrm.y; outNrm[o3 + 2] = vNrm.z;
        } else {
          outNrm[o3] = 0; outNrm[o3 + 1] = 1; outNrm[o3 + 2] = 0;
        }
        if (colAttr) {
          outCol[o3] = colAttr.getX(v) * cr;
          outCol[o3 + 1] = colAttr.getY(v) * cg;
          outCol[o3 + 2] = colAttr.getZ(v) * cb;
        } else {
          outCol[o3] = cr; outCol[o3 + 1] = cg; outCol[o3 + 2] = cb;
        }
        vOff++;
      }

      if (geo.index) {
        const idxArr = geo.index.array;
        for (let k = 0; k < idxArr.length; k++) outIdx[iOff++] = baseV + idxArr[k];
      } else {
        for (let k = 0; k < posAttr.count; k++) outIdx[iOff++] = baseV + k;
      }

      oldGeos.add(geo);
      oldMats.add(m);
      if (mesh.parent) mesh.parent.remove(mesh);
    }

    oldGeos.forEach(function (g) { g.dispose(); });
    oldMats.forEach(function (m) { m.dispose(); });

    const mergedGeo = new THREE.BufferGeometry();
    mergedGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    mergedGeo.setAttribute('normal', new THREE.BufferAttribute(outNrm, 3));
    mergedGeo.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
    mergedGeo.setIndex(new THREE.BufferAttribute(outIdx, 1));
    mergedGeo.computeBoundingSphere();

    const mergedMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: roughSum / toMerge.length,
      metalness: metalSum / toMerge.length
    });
    mergedMat.userData = { __srgbLinear: true };
    const mergedMesh = new THREE.Mesh(mergedGeo, mergedMat);
    mergedMesh.castShadow = anyCast;
    mergedMesh.receiveShadow = true;
    root.add(mergedMesh);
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
    const NO_PHOTO_WALL_ROOMS = { apt_kitchen: true, fuji_station: true, fuji_shrine: true };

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

    function disposeDecorItem(it) {
      if (!it) return;
      if (it.photoWallCtrl && it.photoWallCtrl.dispose) {
        try { it.photoWallCtrl.dispose(); } catch (e) {}
      }
      if (it.group) {
        itemsGroup.remove(it.group);
        if (window.RoomManager && window.RoomManager.disposeObject3D) {
          window.RoomManager.disposeObject3D(it.group);
        }
      }
    }

    function deleteSelected() {
      if (!selectedItem) return;
      pushUndo();
      const idx = items.indexOf(selectedItem);
      if (idx >= 0) items.splice(idx, 1);
      disposeDecorItem(selectedItem);
      selectItem(null);
      syncObstacles();
      saveToStorage();
    }

    function clearAllItems(skipUndo) {
      if (!skipUndo) pushUndo();
      selectItem(null);
      while (items.length) {
        disposeDecorItem(items.pop());
      }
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
        disposeDecorItem(items.pop());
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

  // v11.9：把 createItemMesh 暴露出去，图鉴预览 / 解耦家具预览才能拿到真实模型（之前拿不到就画成白方块）
  return { createDecorSystem, CATALOG, createItemMesh };
})();
