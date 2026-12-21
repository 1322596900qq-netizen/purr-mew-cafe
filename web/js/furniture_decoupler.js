/**
 * 全资产图鉴、原版 GLB 解耦注册表与碰撞体积标准库（FurnitureDecoupler · v10.1.1）
 * - 统一管理 4 只猫咪、5 件猫道具、8 件通用家具、22+ 件 6 房原生解耦家具
 * - 优先复用 OriginalGLBSplitter 从原版 Blender GLB 无损切分的真实 3D 模型与贴图
 * - 独立 GLB 椅（PACK_BRUNO.glbs.chair / PACK_AT.glbs.chair）与全屋 0.4m 网格标准碰撞体
 */
window.FurnitureDecoupler = (function () {
  'use strict';

  const GRID_UNIT = 0.4;
  const EXTRACTED_MODELS = Object.create(null);

  const CATEGORIES = [
    { id: 'all',       label: '全部' },
    { id: 'cat',       label: '猫咪' },
    { id: 'pet_decor', label: '猫道具' },
    { id: 'sofa_bed',  label: '沙发与床' },
    { id: 'desk_pc',   label: '桌椅电脑' },
    { id: 'table',     label: '茶几餐桌' },
    { id: 'cabinet',   label: '柜灯摆件' },
    { id: 'plant',     label: '绿植盆栽' }
  ];

  const ROOM_LABELS = {
    all: '全屋通用', bruno: 'Bruno 暖光房', at: 'AT 卧室',
    gpt6: '软陶书房', apt_living: '公寓客厅', apt_kitchen: '公寓厨房', sooah: 'Sooah 紫房',
    ivan: '08 紫夜卧室', anuj: '13 暖橘小屋', sakura: '樱花庭院', christmas: '圣诞阁楼', xmas_duplex: '圣诞双层小屋',
    fuji_station: '富士山樱花站', fuji_shrine: '樱花神社'
  };

  const ENTRIES = [
    // 4 只猫咪
    { id: 'cat_qiqi',   name: '七七（金渐层长毛）', icon: '🧡', group: 'cat', category: 'cat', room: 'all', catKey: 'qiqi',   decoupleType: 'rigged_cat', collider: { shape: 'circle', r: 0.24, h: 0.42 }, perchY: null, desc: '温柔蓬松的金渐层长毛小猫，喜欢晒暖光与趴在沙发高处。' },
    { id: 'cat_naiyou', name: '奶油（雪白布偶）',   icon: '🤍', group: 'cat', category: 'cat', room: 'all', catKey: 'naiyou', decoupleType: 'rigged_cat', collider: { shape: 'circle', r: 0.24, h: 0.42 }, perchY: null, desc: '蓝眼雪白长毛小猫，喜欢在软猫窝和地毯上打盹。' },
    { id: 'cat_coco',   name: 'coco（烟灰蓝猫）',   icon: '💙', group: 'cat', category: 'cat', room: 'all', catKey: 'coco',   decoupleType: 'rigged_cat', collider: { shape: 'circle', r: 0.24, h: 0.42 }, perchY: null, desc: '机灵好奇的深灰蓝猫，最爱跳上电脑桌和茶几巡视。' },
    { id: 'cat_mashu',  name: '麻薯（软糯三花）',   icon: '🤎', group: 'cat', category: 'cat', room: 'all', catKey: 'mashu',  decoupleType: 'rigged_cat', collider: { shape: 'circle', r: 0.24, h: 0.42 }, perchY: null, desc: '食欲旺盛的软糯小猫，常在猫粮盆与猫爬架间溜达。' },

    // 5 件猫咪互动道具
    { id: 'food_bowl',   name: '双碗猫粮盆', icon: '🥣', group: 'pet_decor', category: 'pet_decor', decorTab: 'cat', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'box', w: 0.84, d: 0.46, h: 0.22, hx: 0.42, hz: 0.23 }, perchY: null, desc: '干粮与清水双碗实木架，支持点击倒粮与猫咪干饭互动。' },
    { id: 'litter_box',  name: '双层猫砂盆', icon: '🚽', group: 'pet_decor', category: 'pet_decor', decorTab: 'cat', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'box', w: 0.92, d: 0.68, h: 0.48, hx: 0.46, hz: 0.34 }, perchY: null, desc: '半封闭防带砂猫砂盆，支持猫咪如厕结块与手动铲屎模式。' },
    { id: 'cat_tree',    name: '原木猫爬架', icon: '🪵', group: 'pet_decor', category: 'pet_decor', decorTab: 'cat', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'circle', r: 0.56, h: 1.55 }, perchY: 1.28, desc: '多层剑麻柱与观景跳台，支持猫咪攀爬玩耍。' },
    { id: 'cat_bed',     name: '奶油软猫窝', icon: '🛏️', group: 'pet_decor', category: 'pet_decor', decorTab: 'cat', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'circle', r: 0.54, h: 0.28 }, perchY: 0.16, desc: '绒面加厚围边猫窝，供四只小猫蜷缩睡觉恢复心情。' },
    { id: 'scratch_ball',name: '剑麻猫抓球', icon: '🧶', group: 'pet_decor', category: 'pet_decor', decorTab: 'cat', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'circle', r: 0.36, h: 0.42 }, perchY: null, desc: '原木支架配可旋转剑麻球，供猫咪磨爪逗玩。' },

    // 8 件通用装修家具
    { id: 'sofa_walnut',   name: '中古胡桃皮沙发', icon: '🛋️', group: 'furniture', category: 'sofa_bed', decorTab: 'sofa',  room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'box', w: 2.34, d: 0.88, h: 0.96, hx: 1.17, hz: 0.44 }, perchY: 0.49, desc: '胡桃木框架与深色真皮坐垫，猫咪可跃上小憩。' },
    { id: 'sofa_cream',    name: '云朵布艺沙发',   icon: '🛋️', group: 'furniture', category: 'sofa_bed', decorTab: 'sofa',  room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'box', w: 2.24, d: 0.92, h: 0.90, hx: 1.12, hz: 0.46 }, perchY: 0.46, desc: '柔和奶油色布艺双人沙发，百搭各房间配色。' },
    { id: 'coffee_walnut', name: '胡桃木矮茶几',   icon: '☕', group: 'furniture', category: 'table',    decorTab: 'sofa',  room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'box', w: 1.24, d: 0.68, h: 0.42, hx: 0.62, hz: 0.34 }, perchY: 0.42, desc: '低矮实木茶几，适合放在沙发前作为猫咪跳板。' },
    { id: 'desk_oak',      name: '原木书桌',       icon: '🖥️', group: 'furniture', category: 'desk_pc',  decorTab: 'desk',  room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'box', w: 1.56, d: 0.72, h: 0.78, hx: 0.78, hz: 0.36 }, perchY: 0.78, desc: '宽敞橡木桌面，支持猫咪跳上桌陪你办公。' },
    { id: 'chair_accent',  name: '奶油休闲单椅',   icon: '🪑', group: 'furniture', category: 'desk_pc',  decorTab: 'desk',  room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'circle', r: 0.46, h: 0.86 }, perchY: 0.45, desc: '圆润弧背单人休闲椅，灵活适配角落布局。' },
    { id: 'bookshelf_oak', name: '原木落地书架',   icon: '📚', group: 'furniture', category: 'cabinet',  decorTab: 'furn',  room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'box', w: 1.16, d: 0.42, h: 1.80, hx: 0.58, hz: 0.21 }, perchY: null, desc: '多层原木收纳书架，适合靠墙摆放。' },
    { id: 'floor_lamp',    name: '黄铜暖光落地灯', icon: '💡', group: 'furniture', category: 'cabinet',  decorTab: 'light', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'circle', r: 0.34, h: 1.72 }, perchY: null, desc: '自带实时暖光光源，夜间模式自动增亮。' },
    { id: 'plant_monstera',name: '龟背竹绿植盆栽', icon: '🪴', group: 'furniture', category: 'plant',    decorTab: 'plant', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'circle', r: 0.46, h: 1.15 }, perchY: null, desc: '陶瓷盆龟背竹，为任意毛坯空房增添自然生机。' },
    { id: 'plant_pothos',   name: '绿萝垂吊盆栽',   icon: '🌿', group: 'furniture', category: 'plant',    decorTab: 'plant', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'circle', r: 0.22, h: 0.62 }, perchY: null, desc: '灰绿陶瓷盆绿萝，藤蔓垂下来，放茶几或书架边最有生机。' },
    { id: 'plant_succulent',name: '多肉组合小盆栽', icon: '🌵', group: 'furniture', category: 'plant',    decorTab: 'plant', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'circle', r: 0.17, h: 0.32 }, perchY: null, desc: '陶土浅盆里三株胖乎乎的多肉，桌面小景。' },
    { id: 'plant_osmanthus',name: '桂花木桶盆栽',   icon: '🌼', group: 'furniture', category: 'plant',    decorTab: 'plant', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'circle', r: 0.30, h: 1.22 }, perchY: null, desc: '木桶栽种的桂花树，枝叶间点点金黄，安静又香。' },
    { id: 'plant_narcissus',name: '水仙青瓷浅盆',   icon: '🏵️', group: 'furniture', category: 'plant',    decorTab: 'plant', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'circle', r: 0.22, h: 0.55 }, perchY: null, desc: '青瓷浅盆水培水仙，白花黄心配鹅卵石，冬天最应景。' },
    { id: 'plant_stand',    name: '原木植物花架',   icon: '🪜', group: 'furniture', category: 'plant',    decorTab: 'plant', room: 'all', decoupleType: 'decor_prefab', collider: { shape: 'box', w: 0.88, d: 0.38, h: 1.42, hx: 0.44, hz: 0.19 }, perchY: null, desc: '三层原木花架，专门用来摆各种盆栽，靠墙一放就很好看。' },

    // 22 件 6 房原生解耦家具（切分后自动绑定原版 Blender GLB 模型与真实尺寸）
    { id: 'room_bruno_desk',   name: '赛博双屏电脑长桌', icon: '🖥️', group: 'furniture', category: 'desk_pc',  decorTab: 'desk',  room: 'bruno', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 3.4, d: 1.1, h: 1.6, hx: 1.7, hz: 0.55 }, perchY: 0.95, desc: 'Bruno 暖光房原版双屏电脑长桌（含发光屏幕、笔记本与麦克风）。' },
    { id: 'room_bruno_chair',  name: '赛博电竞转椅',     icon: '🪑', group: 'furniture', category: 'desk_pc',  decorTab: 'desk',  room: 'bruno', decoupleType: 'standalone_glb', glbPack: 'PACK_BRUNO', glbKey: 'chair', collider: { shape: 'circle', r: 0.62, h: 1.45 }, perchY: 0.55, desc: 'Bruno 暖光房原版独立 GLB 电竞转椅。' },
    { id: 'room_bruno_sofa',   name: '暖光布艺大沙发',   icon: '🛋️', group: 'furniture', category: 'sofa_bed', decorTab: 'sofa',  room: 'bruno', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 2.24, d: 0.96, h: 0.88, hx: 1.12, hz: 0.48 }, perchY: 0.44, desc: 'Bruno 暖光房原版深紫布艺三人沙发（含靠枕与章鱼玩偶）。' },
    { id: 'room_bruno_table',  name: '奶油方茶几',       icon: '⬜', group: 'furniture', category: 'table',    decorTab: 'sofa',  room: 'bruno', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 1.28, d: 0.96, h: 0.48, hx: 0.64, hz: 0.48 }, perchY: 0.48, desc: 'Bruno 暖光房原版白色茶几（含桌面游戏手柄）。' },
    { id: 'room_bruno_tv',     name: '赛博影音电视柜',   icon: '📺', group: 'furniture', category: 'cabinet',  decorTab: 'light', room: 'bruno', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 1.8, d: 0.68, h: 1.25, hx: 0.9, hz: 0.34 }, perchY: 0.55, desc: 'Bruno 暖光房原版影音电视柜与主机组合。' },

    { id: 'room_at_bed',         name: '暖木单人床',     icon: '🛏️', group: 'furniture', category: 'sofa_bed', decorTab: 'sofa',  room: 'at', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 2.2, d: 1.3, h: 0.85, hx: 1.1, hz: 0.65 }, perchY: 0.52, desc: 'AT 暖木卧室原版单人床与枕被。' },
    { id: 'room_at_desk',        name: '暖木电脑书桌',   icon: '🖥️', group: 'furniture', category: 'desk_pc',  decorTab: 'desk',  room: 'at', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 1.9, d: 0.88, h: 1.35, hx: 0.95, hz: 0.44 }, perchY: 0.78, desc: 'AT 卧室原版双屏工作台与抽屉柜。' },
    { id: 'room_at_chair',       name: '暖木旋转办公椅', icon: '🪑', group: 'furniture', category: 'desk_pc',  decorTab: 'desk',  room: 'at', decoupleType: 'standalone_glb', glbPack: 'PACK_AT', glbKey: 'chair', collider: { shape: 'circle', r: 0.58, h: 1.35 }, perchY: 0.52, desc: 'AT 卧室原版独立 GLB 旋转办公椅。' },
    { id: 'room_at_beanbag',     name: '蓝色懒人沙发',   icon: '🛋️', group: 'furniture', category: 'sofa_bed', decorTab: 'sofa',  room: 'at', decoupleType: 'extracted_glb', collider: { shape: 'circle', r: 0.76, h: 0.72 }, perchY: 0.38, desc: 'AT 卧室原版蓝白豆袋懒人沙发。' },
    { id: 'room_at_chess_table', name: '原木象棋茶几',   icon: '♟️', group: 'furniture', category: 'table',    decorTab: 'sofa',  room: 'at', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 1.25, d: 0.85, h: 0.48, hx: 0.62, hz: 0.42 }, perchY: 0.48, desc: 'AT 卧室原版国际象棋矮茶几。' },
    { id: 'room_at_tv',          name: '红白卧室电视柜', icon: '📺', group: 'furniture', category: 'cabinet',  decorTab: 'light', room: 'at', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 1.75, d: 0.56, h: 1.2, hx: 0.88, hz: 0.28 }, perchY: 0.52, desc: 'AT 卧室原版电视机与影音柜。' },

    { id: 'room_gpt6_desk',  name: '软陶弧形书桌', icon: '🧸', group: 'furniture', category: 'desk_pc', decorTab: 'desk', room: 'gpt6', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 2.1, d: 0.95, h: 1.25, hx: 1.05, hz: 0.48 }, perchY: 0.82, desc: '软陶书房原版治愈弧形书桌组。' },
    { id: 'room_gpt6_chair', name: '软陶气压转椅', icon: '🪑', group: 'furniture', category: 'desk_pc', decorTab: 'desk', room: 'gpt6', decoupleType: 'extracted_glb', collider: { shape: 'circle', r: 0.56, h: 1.25 }, perchY: 0.52, desc: '软陶书房原版五爪转椅。' },

    { id: 'room_apt_sofa',            name: '奶油双人沙发',   icon: '🛋️', group: 'furniture', category: 'sofa_bed', decorTab: 'sofa',  room: 'apt_living',  decoupleType: 'extracted_glb', collider: { shape: 'box', w: 2.1, d: 0.95, h: 0.95, hx: 1.05, hz: 0.48 }, perchY: 0.46, desc: '阳光公寓客厅原版双人沙发。' },
    { id: 'room_apt_desk',            name: '阳光直播工作桌', icon: '💻', group: 'furniture', category: 'desk_pc',  decorTab: 'desk',  room: 'apt_living',  decoupleType: 'extracted_glb', collider: { shape: 'box', w: 1.45, d: 0.72, h: 0.85, hx: 0.72, hz: 0.36 }, perchY: 0.78, desc: '阳光公寓客厅原版右侧矮柜/工作台。' },
    { id: 'room_apt_coffee_table',    name: '北欧灰玻茶几',   icon: '☕', group: 'furniture', category: 'table',    decorTab: 'sofa',  room: 'apt_living',  decoupleType: 'extracted_glb', collider: { shape: 'box', w: 1.35, d: 0.82, h: 0.46, hx: 0.68, hz: 0.41 }, perchY: 0.46, desc: '阳光公寓客厅原版矮茶几。' },
    { id: 'room_apt_cabinet',         name: '胡桃木收纳边柜', icon: '🗄️', group: 'furniture', category: 'cabinet',  decorTab: 'light', room: 'apt_living',  decoupleType: 'extracted_glb', collider: { shape: 'box', w: 1.4, d: 0.55, h: 0.95, hx: 0.7, hz: 0.28 }, perchY: 0.88, desc: '阳光公寓客厅原版收纳边柜。' },
    { id: 'room_apt_kitchen_cabinet', name: '整体厨房橱柜',   icon: '🍳', group: 'furniture', category: 'cabinet',  decorTab: 'light', room: 'apt_kitchen', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 2.6, d: 0.72, h: 1.5, hx: 1.3, hz: 0.36 }, perchY: 0.92, desc: '阳光公寓厨房原版北侧橱柜与冰箱区。' },
    { id: 'room_apt_island',          name: '厨房中岛餐桌',   icon: '🍽️', group: 'furniture', category: 'table',    decorTab: 'sofa',  room: 'apt_kitchen', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 1.4, d: 0.85, h: 0.88, hx: 0.7, hz: 0.42 }, perchY: 0.85, desc: '阳光公寓厨房原版角落餐桌。' },

    { id: 'room_sooah_pc_desk',  name: 'Sooah 紫粉电脑桌组', icon: '🖥️', group: 'furniture', category: 'desk_pc', decorTab: 'desk',  room: 'sooah', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 2.2, d: 1.0, h: 1.5, hx: 1.1, hz: 0.5 }, perchY: 0.88, desc: 'Sooah 紫色小屋原版电脑桌与紫粉机箱。' },
    { id: 'room_sooah_piano',    name: '梦幻紫电钢琴',       icon: '🎹', group: 'furniture', category: 'desk_pc', decorTab: 'desk',  room: 'sooah', decoupleType: 'extracted_glb', collider: { shape: 'box', w: 1.6, d: 0.65, h: 1.1, hx: 0.8, hz: 0.32 }, perchY: 0.82, desc: 'Sooah 紫色小屋原版 88 键粉紫电钢琴。' },
    { id: 'room_sooah_fishtank', name: '圆凳玻璃鱼缸',       icon: '🐠', group: 'furniture', category: 'cabinet', decorTab: 'light', room: 'sooah', decoupleType: 'extracted_glb', collider: { shape: 'circle', r: 0.52, h: 1.15 }, perchY: null, desc: 'Sooah 紫色小屋原版圆凳与金鱼玻璃缸。' }
  ];

  const ENTRY_MAP = Object.create(null);
  ENTRIES.forEach((e) => { ENTRY_MAP[e.id] = e; });

  // v11.0：取消房间解耦后，6 房原生解耦家具不再进入装修家具库与图鉴
  function isRemovedNative(id) {
    const e = ENTRY_MAP[id];
    if (!e) return false;
    return e.decoupleType === 'extracted_glb' || e.decoupleType === 'standalone_glb';
  }

  function normalizeToGround(obj) {
    const box = new THREE.Box3().setFromObject(obj);
    if (!box.isEmpty()) {
      const c = new THREE.Vector3();
      box.getCenter(c);
      obj.position.x -= c.x;
      obj.position.z -= c.z;
      obj.position.y -= box.min.y;
    }
    return obj;
  }

  function buildCatPreviewMesh(catKey) {
    const g = new THREE.Group();
    if (window.RIGGED_CAT_DATA && window.CatTextures) {
      try {
        const d = window.RIGGED_CAT_DATA;
        const binStr = atob(d.rawB64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        const i16 = new Int16Array(bytes.buffer);
        const pos = new Float32Array(d.verts * 3);
        const sc = d.posScale || 1;
        for (let i = 0; i < pos.length; i++) pos[i] = i16[i] / sc;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        if (d.bodyTris) geo.setIndex(Array.from(d.bodyTris));
        geo.computeVertexNormals();
        const colMap = { qiqi: 0xe6a65c, naiyou: 0xf4eee6, coco: 0x626c7c, mashu: 0xc99c7c };
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: colMap[catKey] || 0xe6a65c, roughness: 0.82 }));
        m.scale.setScalar(0.55);
        normalizeToGround(m);
        g.add(m);
        return g;
      } catch (e) {}
    }
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshStandardMaterial({ color: 0xe6a65c, roughness: 0.8 }));
    body.position.y = 0.22;
    g.add(body);
    return g;
  }

  function buildFallbackBox(entry) {
    const col = entry.collider || { shape: 'box', w: 1.0, d: 0.8, h: 0.8 };
    const mat = new THREE.MeshStandardMaterial({ color: 0xb8a4c9, roughness: 0.72 });
    const m = col.shape === 'circle'
      ? new THREE.Mesh(new THREE.CylinderGeometry(col.r, col.r, col.h || 0.8, 20), mat)
      : new THREE.Mesh(new THREE.BoxGeometry(col.w, col.h || 0.8, col.d), mat);
    m.position.y = (col.h || 0.8) * 0.5;
    const g = new THREE.Group();
    g.add(m);
    return g;
  }

  async function loadStandaloneGlbPreview(entry) {
    const pack = window[entry.glbPack];
    if (!pack || !pack.glbs || !pack.glbs[entry.glbKey] || !window.RoomManager || !window.RoomManager.parseGzipGlb) return null;
    const gltf = await window.RoomManager.parseGzipGlb(pack.glbs[entry.glbKey]);
    const root = gltf.scene.clone(true);
    normalizeToGround(root);
    return root;
  }

  function registerExtractedModel(id, templateGroup, metrics) {
    if (!id || !templateGroup) return;
    const m = metrics || {};
    const srcScale = m.sourceScale || 1.25;
    EXTRACTED_MODELS[id] = {
      template: templateGroup,
      w: m.w || 1.2, d: m.d || 1.2, h: m.h || 1.0,
      sourceScale: srcScale, roomId: m.roomId || 'bruno'
    };

    const wNorm = +(Math.max(0.35, (m.w || 1.0) / srcScale)).toFixed(2);
    const dNorm = +(Math.max(0.35, (m.d || 1.0) / srcScale)).toFixed(2);
    const hNorm = +(Math.max(0.35, (m.h || 0.9) / srcScale)).toFixed(2);

    if (!ENTRY_MAP[id]) {
      const autoEntry = {
        id, name: m.name || id, icon: '🛋️',
        group: 'furniture', category: 'cabinet', decorTab: 'light',
        room: m.roomId || 'bruno', decoupleType: 'extracted_glb',
        collider: { shape: 'box', w: wNorm, d: dNorm, h: hNorm, hx: +(wNorm * 0.5).toFixed(2), hz: +(dNorm * 0.5).toFixed(2) },
        perchY: hNorm > 0.35 && hNorm < 1.6 ? +(hNorm * 0.92).toFixed(2) : null,
        desc: '从原版 Blender 房间 GLB 无损切分提取的独立 3D 家具，完整保留原建模与烘焙贴图。'
      };
      ENTRIES.push(autoEntry);
      ENTRY_MAP[id] = autoEntry;
    } else {
      const e = ENTRY_MAP[id];
      e.decoupleType = 'extracted_glb';
      if (e.collider && e.collider.shape === 'box') {
        e.collider.w = wNorm; e.collider.d = dNorm; e.collider.h = hNorm;
        e.collider.hx = +(wNorm * 0.5).toFixed(2); e.collider.hz = +(dNorm * 0.5).toFixed(2);
      } else if (e.collider && e.collider.shape === 'circle') {
        e.collider.r = +(Math.max(wNorm, dNorm) * 0.48).toFixed(2); e.collider.h = hNorm;
      }
    }
  }

  function createDecoupledMeshSync(id, scale) {
    const ext = EXTRACTED_MODELS[id];
    if (ext && ext.template) {
      const g = ext.template.clone(true);
      g.userData._nativeWorldScale = ext.sourceScale;
      g.userData._extractedOrigGlb = true;
      if (scale && scale !== 1.0) g.scale.setScalar(scale);
      return g;
    }
    const entry = ENTRY_MAP[id];
    const g = new THREE.Group();
    if (!entry) return g;
    if (entry.group === 'cat') {
      g.add(buildCatPreviewMesh(entry.catKey));
    } else if (entry.decoupleType === 'decor_prefab' && window.DecorSystem && window.DecorSystem.createItemMesh) {
      const built = window.DecorSystem.createItemMesh(id, 1.0);
      normalizeToGround(built.group);
      g.add(built.group);
    } else {
      g.add(buildFallbackBox(entry));
    }
    if (scale && scale !== 1.0) g.scale.setScalar(scale);
    return g;
  }

  async function createPreviewMeshAsync(id) {
    const ext = EXTRACTED_MODELS[id];
    if (ext && ext.template) {
      const g = new THREE.Group();
      const cloned = ext.template.clone(true);
      cloned.scale.setScalar(1.0 / (ext.sourceScale || 1.25));
      g.add(cloned);
      return g;
    }
    const entry = ENTRY_MAP[id];
    if (!entry) return new THREE.Group();
    if (entry.decoupleType === 'standalone_glb') {
      try {
        const glbMesh = await loadStandaloneGlbPreview(entry);
        if (glbMesh) return glbMesh;
      } catch (e) {}
    }
    return createDecoupledMeshSync(id, 1.0);
  }

  function createColliderWireframe(entry) {
    const g = new THREE.Group();
    if (!entry || !entry.collider) return g;
    const col = entry.collider;
    const wireMat = new THREE.LineBasicMaterial({ color: 0x35f2a2, transparent: true, opacity: 0.95 });
    const fillMat = new THREE.MeshBasicMaterial({ color: 0x22c97a, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide });
    if (col.shape === 'box') {
      const boxGeo = new THREE.BoxGeometry(col.w, col.h, col.d);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(boxGeo), wireMat);
      edges.position.y = col.h * 0.5;
      const fill = new THREE.Mesh(boxGeo, fillMat);
      fill.position.y = col.h * 0.5;
      g.add(edges, fill);
    } else {
      const cylGeo = new THREE.CylinderGeometry(col.r, col.r, col.h, 24);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(cylGeo), wireMat);
      edges.position.y = col.h * 0.5;
      const fill = new THREE.Mesh(cylGeo, fillMat);
      fill.position.y = col.h * 0.5;
      g.add(edges, fill);
    }
    if (entry.perchY) {
      const pw = col.shape === 'box' ? col.w * 0.92 : col.r * 1.6;
      const pd = col.shape === 'box' ? col.d * 0.92 : col.r * 1.6;
      const perchPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(pw, pd),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
      );
      perchPlane.rotation.x = -Math.PI / 2;
      perchPlane.position.y = entry.perchY + 0.008;
      g.add(perchPlane);
    }
    return g;
  }

  // 装修抽屉的分类映射：猫咪 / 家具 / 灯光 / 植物（v11.9：沙发、茶几等不再落到「全部」里看不见）
  function decorTabOf(e) {
    if (e.group === 'pet_decor') return 'cat';
    if (e.category === 'plant' || e.decorTab === 'plant') return 'plant';
    if (e.decorTab === 'light') return 'light';
    return 'furn';
  }

  function getDecorMeta(id) {
    const e = ENTRY_MAP[id];
    if (!e || e.group === 'cat' || isRemovedNative(id)) return null;
    const tab = decorTabOf(e);
    if (e.collider.shape === 'box') {
      return { id: e.id, name: e.name, icon: e.icon, cat: tab, colType: 'box', hx: e.collider.hx, hz: e.collider.hz };
    }
    return { id: e.id, name: e.name, icon: e.icon, cat: tab, colType: 'circle', r: e.collider.r };
  }

  function getAllPlaceableDecorMeta() {
    return ENTRIES.filter((e) => e.group !== 'cat' && !isRemovedNative(e.id)).map((e) => getDecorMeta(e.id));
  }

  function getDecoupledRoomLayout(roomId) {
    if (roomId === 'sakura' && window.SakuraRoom && window.SakuraRoom.getDecoupledLayout) {
      const layout = window.SakuraRoom.getDecoupledLayout();
      if (layout && layout.length) return layout.slice();
    }
    if (roomId === 'christmas' && window.ChristmasLoftRoom && window.ChristmasLoftRoom.getDecoupledLayout) {
      const layout = window.ChristmasLoftRoom.getDecoupledLayout();
      if (layout && layout.length) return layout.slice();
    }
    if (roomId === 'xmas_duplex' && window.XmasDuplexRoom && window.XmasDuplexRoom.getDecoupledLayout) {
      const layout = window.XmasDuplexRoom.getDecoupledLayout();
      if (layout && layout.length) return layout.slice();
    }
    if (window.OriginalGLBSplitter && window.OriginalGLBSplitter.getCachedSplit) {
      const sp = window.OriginalGLBSplitter.getCachedSplit(roomId);
      if (sp && sp.pieces && sp.pieces.length) {
        return sp.pieces.map((p) => ({ type: p.id, x: p.origX, z: p.origZ, rotY: 0, exact: true }));
      }
    }
    return [];
  }

  function getSummary() {
    return {
      total: ENTRIES.length,
      cats: ENTRIES.filter((e) => e.group === 'cat').length,
      petDecor: ENTRIES.filter((e) => e.group === 'pet_decor').length,
      furniture: ENTRIES.filter((e) => e.group === 'furniture').length,
      extractedGlb: Object.keys(EXTRACTED_MODELS).length,
      gridUnit: GRID_UNIT
    };
  }

  return {
    GRID_UNIT, CATEGORIES, ROOM_LABELS, ENTRIES,
    getEntry: function (id) { return ENTRY_MAP[id] || null; },
    getEntriesByCategory: function (catId) {
      const list = (!catId || catId === 'all') ? ENTRIES.slice() : ENTRIES.filter((e) => e.category === catId);
      return list.filter((e) => !isRemovedNative(e.id));
    },
    isRemovedNative,
    registerExtractedModel,
    hasExtractedModel: function (id) { return Boolean(EXTRACTED_MODELS[id]); },
    getDecorMeta, getAllPlaceableDecorMeta, getDecoupledRoomLayout,
    createDecoupledMeshSync, createPreviewMeshAsync, createColliderWireframe, getSummary
  };
})();
