/**
 * v9.0 多场景统一调度器（RoomManager）
 * - 支持 6 套真实 3D 场景一键切换：
 *   1) bruno       (Top 1 · brunosimon/my-room-in-3d)
 *   2) at          (Top 2 · AT010303/Room_Portfolio)
 *   3) gpt6        (Top 3 · magicyan418/3D-ROOM-TEST)
 *   4) apt_living  (Top 4 · build-your-own-apartment 客厅)
 *   5) apt_kitchen (Top 4 · build-your-own-apartment 厨房)
 *   6) sooah       (基线 v8.0 · Sooah 疏朗大间距紫房)
 * - 切换前自动递归 dispose 旧场景几何体/材质/贴图，防止手机端 WebGL 显存溢出
 * - 全离线原生 gzip 解压 GLB，100% 兼容安卓 content:// 单文件直开与模块化源码
 */
window.RoomManager = (function () {
  'use strict';

  const gltfLoader = new THREE.GLTFLoader();

  async function parseGzipGlb(b64) {
    const binStr = atob(b64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('当前浏览器版本过旧，不支持原生 gzip 解压');
    }
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const ab = await new Response(ds.readable).arrayBuffer();
    return new Promise((resolve, reject) => {
      gltfLoader.parse(ab, '', resolve, reject);
    });
  }

  function loadDataTexture(dataUrl, flipY) {
    const tl = new THREE.TextureLoader();
    const tex = tl.load(dataUrl);
    tex.flipY = !!flipY;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }

  function createBakedLightMapMaterial(opts) {
    const vs = 'varying vec2 vUv; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vUv = uv; }';
    const fs = `
      uniform sampler2D uDay;
      uniform sampler2D uNight;
      uniform sampler2D uLightMap;
      uniform float uNightMix;
      uniform float uHasLightMap;
      uniform vec3 uLightRColor;
      uniform float uLightRStrength;
      uniform vec3 uLightGColor;
      uniform float uLightGStrength;
      uniform vec3 uLightBColor;
      uniform float uLightBStrength;
      varying vec2 vUv;

      vec3 blendLighten(vec3 base, vec3 blend, float opacity) {
        return mix(base, max(base, blend), opacity);
      }

      void main() {
        vec3 dayC = texture2D(uDay, vUv).rgb;
        vec3 nightC = texture2D(uNight, vUv).rgb;
        vec3 col = mix(dayC, nightC, uNightMix);
        if (uHasLightMap > 0.5) {
          vec3 lm = texture2D(uLightMap, vUv).rgb;
          col = blendLighten(col, uLightRColor, lm.r * uLightRStrength);
          col = blendLighten(col, uLightGColor, lm.g * uLightGStrength);
          col = blendLighten(col, uLightBColor, lm.b * uLightBStrength);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `;
    const dummyTex = opts.lightMap || opts.day;
    return new THREE.ShaderMaterial({
      uniforms: {
        uDay: { value: opts.day },
        uNight: { value: opts.night },
        uLightMap: { value: dummyTex },
        uNightMix: { value: opts.initialNight || 0.0 },
        uHasLightMap: { value: opts.lightMap ? 1.0 : 0.0 },
        uLightRColor: { value: new THREE.Color(opts.rColor || '#ff115e') },
        uLightRStrength: { value: opts.rStrength !== undefined ? opts.rStrength : 1.0 },
        uLightGColor: { value: new THREE.Color(opts.gColor || '#ff6700') },
        uLightGStrength: { value: opts.gStrength !== undefined ? opts.gStrength : 1.0 },
        uLightBColor: { value: new THREE.Color(opts.bColor || '#0082ff') },
        uLightBStrength: { value: opts.bStrength !== undefined ? opts.bStrength : 1.0 }
      },
      vertexShader: vs,
      fragmentShader: fs
    });
  }

  function createDynamicScreenTex(title, subtitle, c1, c2) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 160;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 256, 160);
    g.addColorStop(0, c1 || '#3b2667');
    g.addColorStop(1, c2 || '#bc78ec');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(16, 18, 224, 124);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title || 'Cat House v9.0', 128, 74);
    ctx.font = '14px sans-serif';
    ctx.fillStyle = 'rgba(255,245,255,0.92)';
    ctx.fillText(subtitle || '🐾 七七 · 奶油 · coco · 麻薯', 128, 108);
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.flipY = false;
    return tex;
  }

  function createCenterPivotY(obj, refAxisObj) {
    if (!obj || !obj.parent) return obj;
    const parent = obj.parent;
    parent.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(refAxisObj || obj);
    const worldCenter = box.getCenter(new THREE.Vector3());
    const localCenter = parent.worldToLocal(worldCenter.clone());
    const pivot = new THREE.Group();
    pivot.position.copy(localCenter);
    parent.add(pivot);
    pivot.updateMatrixWorld(true);
    // Use Three.js attach() to preserve exact world transform while reparenting under pivot
    pivot.attach(obj);
    return pivot;
  }

  function disposeObject3D(root) {
    if (!root) return;
    root.traverse((obj) => {
      if (obj.geometry && typeof obj.geometry.dispose === 'function') {
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (!m) return;
          ['map', 'lightMap', 'bumpMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'].forEach((k) => {
            if (m[k] && typeof m[k].dispose === 'function') m[k].dispose();
          });
          if (m.uniforms) {
            Object.keys(m.uniforms).forEach((uk) => {
              const v = m.uniforms[uk] && m.uniforms[uk].value;
              if (v && v.isTexture && typeof v.dispose === 'function') v.dispose();
            });
          }
          if (typeof m.dispose === 'function') m.dispose();
        });
      }
    });
  }

  const ROOM_CATALOG = [
    { id: 'bruno',       label: '🔥 Bruno 暖光', short: 'Bruno 暖光' },
    { id: 'at',          label: '🛏️ AT 卧室',    short: 'AT 互动卧' },
    { id: 'gpt6',        label: '🧸 GPT6 软陶',  short: 'GPT6 软陶' },
    { id: 'apt_living',  label: '🛋️ 公寓客厅',   short: '公寓客厅' },
    { id: 'apt_kitchen', label: '🍳 公寓厨房',   short: '公寓厨房' },
    { id: 'sooah',       label: '💜 Sooah 紫房', short: 'Sooah 紫房' },
    { id: 'ivan',        label: '🌌 08 紫夜卧',  short: '08紫夜卧' },
    { id: 'anuj',        label: '🍑 13 暖橘屋',  short: '13暖橘屋' },
    { id: 'sakura',      label: '🌸 樱花庭院',   short: '樱花庭院' },
    { id: 'christmas',   label: '🎄 圣诞阁楼',   short: '圣诞阁楼' },
    { id: 'xmas_duplex', label: '🎅 圣诞双层小屋', short: '双层小屋' }
  ];

  function createManager(scene, lights) {
    let activeRoom = null;
    let activeId = null;
    let switching = false;
    const roomCache = new Map();

    async function switchRoom(roomId, isNight) {
      if (switching) return null;
      switching = true;
      try {
        if (activeRoom) {
          if (activeRoom.rootGroup) activeRoom.rootGroup.visible = false;
          if (activeRoom.floorPlane) activeRoom.floorPlane.visible = false;
          activeRoom = null;
        }

        let built = roomCache.get(roomId);
        if (built) {
          if (built.rootGroup) built.rootGroup.visible = true;
          if (built.floorPlane) built.floorPlane.visible = true;
        } else if (roomId === 'sooah') {
          built = await new Promise((resolve, reject) => {
            const group = new THREE.Group();
            scene.add(group);
            let rObj = null;
            rObj = window.SooahRoom.buildSooahRoom(group, () => {
              rObj.rootGroup = group;
              rObj.id = 'sooah';
              rObj.name = 'Sooah 疏朗紫房 (v8.0)';
              rObj.camPortrait = new THREE.Vector3(29.8, 21.8, 30.8);
              rObj.camLandscape = new THREE.Vector3(22.2, 16.2, 23.0);
              rObj.target = new THREE.Vector3(0.0, 1.5, -0.3);
              rObj.catScale = [1.82, 1.38];
              rObj.spawns = [
                { x: -1.1, z: -0.7 }, { x: 1.9, z: -1.9 },
                { x:  2.0, z:  1.8 }, { x: -0.7, z:  2.7 }
              ];
              rObj.defaultDecor = [
                { type: 'food_bowl',    x:  1.0, z:  4.6, rotY:  0.00 },
                { type: 'litter_box',   x:  5.2, z:  4.8, rotY: -0.45 },
                { type: 'cat_tree',     x:  5.4, z: -1.0, rotY: -0.35 },
                { type: 'cat_bed',      x: -0.7, z: -4.9, rotY:  0.15 },
                { type: 'scratch_ball', x:  2.9, z:  2.8, rotY:  0.00 }
              ];
              rObj.bgDay = '#201926';
              rObj.bgNight = '#09070f';
              resolve(rObj);
            }, reject);
          });
        } else if (roomId === 'sakura') {
          built = await window.SakuraRoom.buildSakura(scene);
        } else if (roomId === 'christmas') {
          built = await window.ChristmasLoftRoom.buildChristmas(scene);
        } else if (roomId === 'xmas_duplex') {
          built = await window.XmasDuplexRoom.buildXmasDuplex(scene);
        } else if (roomId === 'ivan' || roomId === 'anuj') {
          built = await window.ExtraRooms.buildRoom(roomId, scene);
        } else {
          built = await window.Top4Rooms.buildRoom(roomId, scene);
        }

        roomCache.set(roomId, built);
        activeRoom = built;
        activeId = roomId;
        scene.background = new THREE.Color(isNight ? (built.bgNight || '#120d1d') : (built.bgDay || '#e8e2dc'));
        if (built.setDayNight) built.setDayNight(!!isNight);
        return built;
      } finally {
        switching = false;
      }
    }

    return {
      ROOM_CATALOG,
      switchRoom,
      getActiveRoom: () => activeRoom,
      getActiveId: () => activeId,
      isSwitching: () => switching
    };
  }

  return {
    ROOM_CATALOG,
    parseGzipGlb,
    loadDataTexture,
    createBakedLightMapMaterial,
    createDynamicScreenTex,
    createCenterPivotY,
    disposeObject3D,
    createManager
  };
})();
