/**
 * 圣诞阁楼场景（christmas · local）
 * - 来源：建模 bot 建模2 split（73 独立 GLB + manifest）
 * - 网页端：大树/礼物/花环/串灯等已用 gltf-transform weld+simplify+resize 减面
 * - 地基/墙/阁楼平台/楼梯/栏杆不可移动；其余可在「解耦」后拖拽
 */
window.ChristmasLoftRoom = (function () {
  'use strict';

  const ROOM_ID = 'christmas';
  const FIXED_ASSETS = {
    Floor: 1, Platform_Base: 1, Wall_Back: 1, Wall_Right: 1, Loft_Deck: 1,
    Stair: 1, Railing_Loft_Front: 1, Railing_Walkway: 1
  };

  const ICON_BY_ASSET = {
    Bed: '🛏️', Big_Christmas_Tree: '🎄', Small_Christmas_Tree: '🌲', Candy_Cane: '🍬',
    Coffee_Table: '🪵', Coffee_Table_Cookies: '🍪', Coffee_Table_Lantern: '🏮', Coffee_Table_Mug: '☕',
    Curtains_Right_Upper: '🪟', Fireplace: '🔥', Floor_Lamp: '💡', Garland_Railing: '🎀',
    Mantel_Candles: '🕯️', Mantel_Lantern: '🏮', Mushroom_Lamp: '🍄', Nightstand: '🗄️',
    Picture_Back_1: '🖼️', Picture_Back_2: '🖼️', Picture_Back_3: '🖼️', Picture_Mantel: '🖼️',
    Poinsettia: '🌺', Pouf: '🟠', Rug: '🟥', Shelf_Books: '📚', Shelf_Lantern: '🏮',
    Shelf_Plant: '🪴', Shelf_Unit: '🗄️', Sofa: '🛋️', Sofa_Pillow_Plaid: '🧶', Sofa_Pillow_Snow: '❄️',
    String_Lights: '✨', TV_Cabinet: '📺', TV_Cabinet_Lantern: '🏮', Tent: '⛺',
    Window_Back: '🪟', Window_Right_Lower: '🪟', Window_Right_Upper: '🪟', Wreath: '🎄'
  };

  let cachedDecoupledLayout = [];
  let sourceDecorScale = 1.6;

  function createFloorPlane(scene, size) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size || 14, size || 14),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.001;
    scene.add(m);
    return m;
  }

  function markHpaPolicy(node, assetId) {
    const ignoreAll = (
      assetId === 'Loft_Deck' ||
      assetId === 'Railing_Loft_Front' ||
      assetId === 'Railing_Walkway' ||
      assetId === 'Garland_Railing' ||
      assetId === 'String_Lights' ||
      assetId.indexOf('Gift_') === 0 ||
      assetId.indexOf('Picture_') === 0 ||
      assetId === 'Candy_Cane' ||
      assetId === 'Coffee_Table_Cookies' ||
      assetId === 'Coffee_Table_Lantern' ||
      assetId === 'Coffee_Table_Mug' ||
      assetId === 'Mantel_Candles' ||
      assetId === 'Mantel_Lantern' ||
      assetId === 'TV_Cabinet_Lantern' ||
      assetId === 'Shelf_Books' ||
      assetId === 'Shelf_Lantern' ||
      assetId === 'Shelf_Plant' ||
      assetId === 'Sofa_Pillow_Plaid' ||
      assetId === 'Sofa_Pillow_Snow' ||
      assetId === 'String_Lights' ||
      assetId === 'Garland_Railing' ||
      assetId === 'Wreath' ||
      assetId === 'Curtains_Right_Upper' ||
      assetId === 'Poinsettia' ||
      assetId === 'Mushroom_Lamp'
    );
    node.traverse((obj) => {
      if (!obj.isMesh) return;
      if (ignoreAll) obj.userData.hpaIgnore = true;
    });
  }

  function prepareMaterials(root) {
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((mat) => {
        if (!mat) return;
        if (obj.geometry && obj.geometry.attributes && obj.geometry.attributes.color) {
          mat.vertexColors = true;
        }
        if (mat.map) mat.map.encoding = THREE.sRGBEncoding;
        if (mat.emissiveMap) mat.emissiveMap.encoding = THREE.sRGBEncoding;
        // Keep emissive glow visible even without KHR_materials_emissive_strength
        if (mat.emissive && mat.emissive.isColor && mat.emissive.getHex() > 0) {
          if (!mat.emissiveIntensity || mat.emissiveIntensity < 0.6) mat.emissiveIntensity = 1.2;
        }
        mat.needsUpdate = true;
      });
      obj.castShadow = true;
      obj.receiveShadow = true;
    });
  }

  function assetItemId(assetId) {
    return 'room_christmas_' + assetId;
  }

  function categoryFor(assetId, layoutAsset) {
    const cat = (layoutAsset && layoutAsset.category) || 'decor';
    if (cat === 'structure') return 'structure';
    if (assetId.indexOf('Gift_') === 0) return 'decor';
    if (cat === 'lights') return 'light';
    if (cat === 'lower' || cat === 'upper') return 'furniture';
    return 'decor';
  }

  function decorTabFor(assetId, layoutAsset) {
    const cat = (layoutAsset && layoutAsset.category) || 'decor';
    if (cat === 'furniture' || cat === 'lower' || cat === 'upper') return 'sofa';
    if (cat === 'lights') return 'light';
    return 'light';
  }

  function makeCollider(size) {
    const w = Math.max(0.15, size.width_x || 0.5);
    const d = Math.max(0.15, size.depth_z || 0.5);
    const h = Math.max(0.08, size.height_y || 0.4);
    if (Math.max(w, d) < 1.0 && Math.abs(w - d) < 0.3) {
      return { shape: 'circle', r: +(Math.max(w, d) * 0.48).toFixed(2), h: +h.toFixed(2) };
    }
    return {
      shape: 'box',
      w: +w.toFixed(2), d: +d.toFixed(2), h: +h.toFixed(2),
      hx: +(w * 0.5).toFixed(2), hz: +(d * 0.5).toFixed(2)
    };
  }

  function obstacleFromInstance(inst, assetMeta) {
    const size = (assetMeta && assetMeta.size_m) || { width_x: 0.6, depth_z: 0.6, height_y: 0.6 };
    const p = inst.position_gltf_yup;
    const w = size.width_x || 0.6;
    const d = size.depth_z || 0.6;
    const h = size.height_y || 0.6;
    const x = p[0], z = p[2], y = p[1];
    const name = (assetMeta && assetMeta.label_zh) || inst.asset;
    const asset = inst.asset;

    if (asset === 'Floor' || asset === 'Platform_Base' || asset === 'Rug') return null;
    if (asset.indexOf('Gift_') === 0) return null;
    if (asset.indexOf('Picture_') === 0) return null;
    if (asset === 'Candy_Cane' || asset === 'Coffee_Table_Cookies' || asset === 'Coffee_Table_Mug') return null;
    if (asset === 'Coffee_Table_Lantern' || asset === 'Mantel_Candles' || asset === 'Mantel_Lantern') return null;
    if (asset === 'TV_Cabinet_Lantern' || asset === 'Shelf_Books' || asset === 'Shelf_Lantern' || asset === 'Shelf_Plant') return null;
    if (asset === 'Sofa_Pillow_Plaid' || asset === 'Sofa_Pillow_Snow') return null;
    if (asset === 'String_Lights' || asset === 'Garland_Railing' || asset === 'Wreath' || asset === 'Curtains_Right_Upper') return null;
    if (asset === 'Poinsettia' || asset === 'Mushroom_Lamp') return null;
    if (asset === 'Window_Back' || asset === 'Window_Right_Lower' || asset === 'Window_Right_Upper') return null;

    if (asset === 'Big_Christmas_Tree') {
      return {
        type: 'circle', id: inst.id, name: name,
        x: x, z: z, r: 0.55,
        minY: 0, maxY: 2.4,
        topY: 1.0, scratchX: x + 0.7, scratchZ: z, scratchY: 0.9
      };
    }
    if (asset === 'Small_Christmas_Tree') {
      return { type: 'circle', id: inst.id, name: name, x: x, z: z, r: 0.22, minY: y, maxY: y + h };
    }
    if (asset === 'Wall_Back' || asset === 'Wall_Right') {
      const hx = Math.max(0.12, w * 0.5), hz = Math.max(0.12, d * 0.5);
      return {
        type: 'box', id: inst.id, name: name,
        minX: x - hx, maxX: x + hx, minY: 0, maxY: Math.min(4.5, h),
        minZ: z - hz, maxZ: z + hz, x: x, z: z, topY: Math.min(4.5, h)
      };
    }
    if (asset === 'Stair') {
      return {
        type: 'box', id: inst.id, name: name,
        minX: x - w * 0.28, maxX: x + w * 0.28, minY: 0, maxY: Math.min(3.0, h),
        minZ: z - d * 0.28, maxZ: z + d * 0.28, x: x, z: z, topY: 1.4
      };
    }
    if (asset === 'Loft_Deck') {
      return null;
    }
    if (asset === 'Sofa' || asset === 'Bed' || asset === 'Tent') {
      return {
        type: 'box', id: inst.id, name: name,
        minX: x - w * 0.45, maxX: x + w * 0.45,
        minY: Math.max(0, y), maxY: y + Math.min(h, 1.6),
        minZ: z - d * 0.45, maxZ: z + d * 0.45,
        x: x, z: z, topY: y + Math.min(h, 1.1) * 0.85
      };
    }
    if (asset === 'Coffee_Table' || asset === 'TV_Cabinet' || asset === 'Nightstand' || asset === 'Pouf') {
      return {
        type: 'box', id: inst.id, name: name,
        minX: x - w * 0.45, maxX: x + w * 0.45,
        minY: Math.max(0, y), maxY: y + h,
        minZ: z - d * 0.45, maxZ: z + d * 0.45,
        x: x, z: z, topY: y + h * 0.95
      };
    }
    if (asset === 'Fireplace') {
      return {
        type: 'box', id: inst.id, name: name,
        minX: x - w * 0.48, maxX: x + w * 0.48, minY: 0, maxY: h,
        minZ: z - d * 0.48, maxZ: z + d * 0.48, x: x, z: z, topY: h
      };
    }
    return {
      type: 'box', id: inst.id, name: name,
      minX: x - w * 0.4, maxX: x + w * 0.4,
      minY: Math.max(0, y), maxY: Math.max(0.4, y + Math.min(h, 2.2)),
      minZ: z - d * 0.4, maxZ: z + d * 0.4,
      x: x, z: z, topY: Math.max(0.4, y + Math.min(h, 1.2) * 0.85)
    };
  }

  function getDecoupledLayout() {
    return cachedDecoupledLayout.slice();
  }

  async function buildChristmas(scene) {
    const pack = window.PACK_CHRISTMAS_LOFT;
    if (!pack || !pack.glb || !pack.layout) {
      throw new Error('PACK_CHRISTMAS_LOFT missing');
    }
    const layout = pack.layout;
    const group = new THREE.Group();
    group.name = 'ChristmasLoft';
    scene.add(group);
    const floorPlane = createFloorPlane(scene, 14);

    const shellGroup = new THREE.Group();
    shellGroup.name = 'ChristmasShell';
    shellGroup.visible = false;
    scene.add(shellGroup);

    const assetIds = Object.keys(layout.assets);
    const gltfByAsset = {};
    const batch = 8;
    for (let i = 0; i < assetIds.length; i += batch) {
      const slice = assetIds.slice(i, i + batch);
      const loaded = await Promise.all(slice.map((id) => {
        const b64 = pack.glb[id];
        if (!b64) return Promise.resolve(null);
        return window.RoomManager.parseGzipGlb(b64).then((gltf) => ({ id, gltf }));
      }));
      loaded.forEach((row) => {
        if (!row || !row.gltf) return;
        prepareMaterials(row.gltf.scene);
        markHpaPolicy(row.gltf.scene, row.id);
        gltfByAsset[row.id] = row.gltf.scene;
      });
    }

    const staticObstacles = [];
    const decoupledLayout = [];
    const registered = {};
    const catScale0 = 1.65;
    sourceDecorScale = Number((catScale0 * 0.88).toFixed(2));

    layout.instances.forEach((inst) => {
      const tmpl = gltfByAsset[inst.asset];
      if (!tmpl) return;
      const meta = layout.assets[inst.asset] || {};
      const node = tmpl.clone(true);
      const p = inst.position_gltf_yup;
      const rotY = (inst.rotation_y_deg || 0) * Math.PI / 180;
      const sc = (inst.scale == null) ? 1 : inst.scale;
      node.position.set(p[0], p[1], p[2]);
      node.rotation.set(0, rotY, 0);
      node.scale.setScalar(sc);
      node.name = inst.id;
      node.userData.christmasAsset = inst.asset;
      node.userData.christmasMovable = !!inst.movable;
      prepareMaterials(node);
      markHpaPolicy(node, inst.asset);

      const isFixed = FIXED_ASSETS[inst.asset] || inst.movable === false;
      if (isFixed) {
        group.add(node);
        shellGroup.add(node.clone(true));
      } else {
        group.add(node);
        const itemId = assetItemId(inst.asset);
        decoupledLayout.push({
          type: itemId,
          x: +p[0].toFixed(3),
          y: +p[1].toFixed(3),
          z: +p[2].toFixed(3),
          rotY: +((inst.rotation_y_deg || 0) * Math.PI / 180).toFixed(4),
          exact: true
        });
        if (!registered[inst.asset] && window.FurnitureDecoupler && window.FurnitureDecoupler.registerExtractedModel) {
          const template = tmpl.clone(true);
          template.position.set(0, 0, 0);
          template.rotation.set(0, 0, 0);
          template.scale.setScalar(1);
          prepareMaterials(template);
          const size = meta.size_m || { width_x: 0.6, depth_z: 0.6, height_y: 0.6 };
          window.FurnitureDecoupler.registerExtractedModel(itemId, template, {
            w: size.width_x, d: size.depth_z, h: size.height_y,
            sourceScale: sourceDecorScale,
            roomId: ROOM_ID,
            name: meta.label_zh || inst.asset
          });
          const entry = window.FurnitureDecoupler.getEntry && window.FurnitureDecoupler.getEntry(itemId);
          if (entry) {
            entry.icon = ICON_BY_ASSET[inst.asset] || (inst.asset.indexOf('Gift_') === 0 ? '🎁' : '🎄');
            entry.category = categoryFor(inst.asset, meta);
            entry.decorTab = decorTabFor(inst.asset, meta);
            entry.collider = makeCollider(size);
            entry.desc = '圣诞阁楼可摆放部件：' + (meta.label_zh || inst.asset);
            if (entry.collider.shape === 'box') {
              entry.perchY = (size.height_y > 0.35 && size.height_y < 1.8) ? +(size.height_y * 0.9).toFixed(2) : null;
            }
          }
          registered[inst.asset] = 1;
        }
      }

      const obs = obstacleFromInstance(inst, meta);
      if (obs) staticObstacles.push(obs);
    });

    cachedDecoupledLayout = decoupledLayout;

    let nightTarget = 0;
    let nightCurr = 0;
    const dayBg = new THREE.Color('#2a1828');
    const nightBg = new THREE.Color('#100814');

    const room = {
      id: ROOM_ID,
      name: '🎄 圣诞阁楼',
      rootGroup: group,
      floorPlane,
      _cleanShell: shellGroup,
      _origStaticObstacles: staticObstacles.map((o) => Object.assign({}, o)),
      bounds: { minX: -3.4, maxX: 3.4, minZ: -3.4, maxZ: 3.4 },
      staticObstacles: staticObstacles.slice(),
      obstacles: staticObstacles.slice(),
      camPortrait: new THREE.Vector3(6.8, 5.2, 7.6),
      camLandscape: new THREE.Vector3(5.8, 4.4, 6.4),
      target: new THREE.Vector3(0.0, 1.7, -0.6),
      catScale: [catScale0, 1.25],
      spawns: [
        { x: -0.8, z: 1.8 }, { x: 0.4, z: 2.2 },
        { x: -2.0, z: 1.2 }, { x: 1.6, z: 1.6 }
      ],
      // Keep pet decor sparse so 解耦 does not drown the loft look
      defaultDecor: [
        { type: 'food_bowl',    x: -2.6, z:  2.4, rotY:  0.15 },
        { type: 'litter_box',   x: -2.8, z:  2.9, rotY: -0.20 },
        { type: 'scratch_ball', x:  0.2, z:  2.6, rotY:  0.00 }
      ],
      bgDay: '#2a1828',
      bgNight: '#100814',
      setDayNight(isNight) {
        nightTarget = isNight ? 1.0 : 0.0;
      },
      update(dt, t, lights) {
        nightCurr += (nightTarget - nightCurr) * Math.min(1, dt * 5);
        if (scene.background && scene.background.isColor) {
          scene.background.copy(dayBg).lerp(nightBg, nightCurr);
        }
        if (lights) {
          if (lights.hemi) lights.hemi.intensity = 1.05 - 0.35 * nightCurr;
          if (lights.sun) {
            lights.sun.intensity = 0.95 - 0.40 * nightCurr;
            lights.sun.color.setHex(nightCurr > 0.5 ? 0xffd0b0 : 0xfff0dd);
          }
          if (lights.purple) lights.purple.intensity = 0.25 + 0.35 * nightCurr;
        }
      }
    };

    return room;
  }

  return {
    ROOM_ID,
    buildChristmas,
    getDecoupledLayout,
    assetItemId
  };
})();
