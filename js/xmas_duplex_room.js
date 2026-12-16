/**
 * 圣诞双层小屋（xmas_duplex · local）
 * - 来源：建模 bot 建模3 split（91 独立 GLB + items.json）
 * - 材质为纯色 PBR；发光用 emissiveFactor + KHR_materials_emissive_strength
 * - 地基/墙/梁/阁楼/栏杆/雪不可移动；其余可在「解耦」后拖拽
 * - 坐标已把原场景中心 (7,0,-7) 平移到原点
 */
window.XmasDuplexRoom = (function () {
  'use strict';

  const ROOM_ID = 'xmas_duplex';
  const FIXED_ASSETS = {
    Struct_Base: 1, Struct_Floor: 1, Struct_Wall_Left: 1, Struct_Wall_Right: 1,
    Struct_CornerPost: 1, Struct_Beam_Left: 1, Struct_Beam_Right: 1,
    Struct_Loft: 1, Struct_LoftRailing: 1, Struct_FrontRailing: 1,
    Struct_Snow_Ground: 1, Struct_Snow_Roof_Left: 1, Struct_Snow_Roof_Right: 1
  };

  const ICON_BY_ASSET = {
    Furniture_Sofa: '🛋️', Furniture_Armchair: '🪑', Furniture_Nightstand: '🗄️',
    Furniture_CoffeeTable: '🪵', Furniture_Stool: '🪑', Furniture_SideTable_Left: '🪵',
    Furniture_SideTable_Right: '🪵', Furniture_LoftTable: '🪵', Furniture_LoftChair: '🪑',
    Furniture_LoftCabinet: '🗄️', Furniture_LoftCabinet2: '🗄️',
    Decor_ChristmasTree: '🎄', Decor_Candles: '🕯️', Decor_Mug: '☕', Decor_SantaHat: '🎅',
    Decor_Snowflakes: '❄️', Decor_Rug_Green: '🟩', Decor_Rug_Check: '🟫',
    WallDecor_Picture: '🖼️', Light_TableLamp: '💡', Light_Lantern: '🏮'
  };

  let cachedDecoupledLayout = [];
  let sourceDecorScale = 1.55;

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

  function iconFor(assetId) {
    if (ICON_BY_ASSET[assetId]) return ICON_BY_ASSET[assetId];
    if (assetId.indexOf('Gift') >= 0) return '🎁';
    if (assetId.indexOf('Cushion') >= 0) return '🧶';
    if (assetId.indexOf('Plant') >= 0) return '🪴';
    if (assetId.indexOf('Wreath') >= 0) return '🎄';
    if (assetId.indexOf('Window') >= 0) return '🪟';
    if (assetId.indexOf('Shelf') >= 0) return '🗄️';
    if (assetId.indexOf('Sconce') >= 0 || assetId.indexOf('FairyLights') >= 0) return '✨';
    if (assetId.indexOf('Ornament') >= 0) return '🎀';
    if (assetId.indexOf('Light_') === 0) return '💡';
    if (assetId.indexOf('Furniture_') === 0) return '🪑';
    return '🎅';
  }

  function markHpaPolicy(node, assetId, meta) {
    const placement = (meta && meta.placement) || '';
    const ignoreAll = (
      FIXED_ASSETS[assetId] ||
      placement === 'wall' ||
      placement === 'floating' ||
      placement === 'surface' ||
      assetId.indexOf('Decor_Gift') === 0 ||
      assetId.indexOf('Decor_Cushion') === 0 ||
      assetId.indexOf('Decor_Rug') === 0 ||
      assetId.indexOf('WallDecor_') === 0 ||
      assetId.indexOf('Light_') === 0 ||
      assetId === 'Decor_Snowflakes' ||
      assetId === 'Decor_Candles' ||
      assetId === 'Decor_Mug' ||
      assetId === 'Decor_SantaHat'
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
        if (mat.map) {
          // solid-color scene should not rely on maps; drop broken/black maps if any
          const img = mat.map.image;
          if (img && img.width && img.height) {
            try {
              // leave intact
            } catch (e) {}
          }
        }
        if (mat.color && mat.color.isColor) {
          const hex = mat.color.getHex();
          // guard against accidental pure black baseColor
          if (hex === 0x000000 && (!mat.emissive || mat.emissive.getHex() === 0)) {
            mat.color.setHex(0x6b4a32);
          }
        }
        if (mat.emissive && mat.emissive.isColor && mat.emissive.getHex() > 0) {
          if (!mat.emissiveIntensity || mat.emissiveIntensity < 0.8) {
            mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 1, 1.4);
          } else {
            mat.emissiveIntensity = Math.min(8, mat.emissiveIntensity * 1.15);
          }
        }
        if (mat.roughness == null) mat.roughness = 0.72;
        if (mat.metalness == null) mat.metalness = 0.05;
        mat.needsUpdate = true;
      });
      const on = String(obj.name || '').toLowerCase();
      const isFloorish = on.indexOf('floor') >= 0 || on.indexOf('base') >= 0 || on.indexOf('snow_ground') >= 0;
      obj.castShadow = !isFloorish;
      obj.receiveShadow = true;
    });
  }

  function assetItemId(assetId) {
    return 'room_xmas_duplex_' + assetId;
  }

  function categoryFor(assetId, layoutAsset) {
    const cat = (layoutAsset && layoutAsset.category) || 'decor';
    if (cat === 'structure') return 'structure';
    if (cat === 'furniture') return 'furniture';
    if (cat === 'light') return 'light';
    return 'decor';
  }

  function decorTabFor(assetId, layoutAsset) {
    const cat = (layoutAsset && layoutAsset.category) || 'decor';
    if (cat === 'furniture') return 'sofa';
    if (cat === 'light') return 'light';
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
    const placement = (assetMeta && assetMeta.placement) || inst.placement || '';

    // Upper-floor / wall / floating props must not block ground walkability.
    if (y >= 1.35) return null;
    if (placement === 'wall' || placement === 'floating' || placement === 'surface') return null;
    if (FIXED_ASSETS[asset] && asset !== 'Struct_CornerPost') return null;
    if (asset.indexOf('Decor_Gift') === 0) return null;
    if (asset.indexOf('Decor_Cushion') === 0) return null;
    if (asset.indexOf('Decor_Rug') === 0) return null;
    if (asset.indexOf('Decor_Ornament') === 0) return null;
    if (asset === 'Decor_Candles' || asset === 'Decor_Mug' || asset === 'Decor_SantaHat') return null;
    if (asset === 'Decor_Snowflakes') return null;
    if (asset.indexOf('Light_') === 0) return null;
    if (asset.indexOf('WallDecor_') === 0) return null;
    if (asset.indexOf('Furniture_Loft') === 0) return null;

    if (asset === 'Decor_ChristmasTree') {
      return {
        type: 'circle', id: inst.id, name: name,
        x: x, z: z, r: 0.55,
        minY: 0, maxY: 2.8,
        topY: 1.1, scratchX: x + 0.85, scratchZ: z, scratchY: 0.95
      };
    }
    if (asset === 'Furniture_Sofa' || asset === 'Furniture_Armchair') {
      return {
        type: 'box', id: inst.id, name: name,
        minX: x - w * 0.38, maxX: x + w * 0.38,
        minY: Math.max(0, y), maxY: y + Math.min(h, 1.4),
        minZ: z - d * 0.38, maxZ: z + d * 0.38,
        x: x, z: z, topY: y + Math.min(h, 1.0) * 0.85
      };
    }
    if (asset === 'Furniture_CoffeeTable' || asset === 'Furniture_Stool' ||
        asset === 'Furniture_SideTable_Left' || asset === 'Furniture_SideTable_Right' ||
        asset === 'Furniture_Nightstand') {
      return {
        type: 'circle', id: inst.id, name: name,
        x: x, z: z, r: Math.max(0.22, Math.max(w, d) * 0.34),
        minY: 0, maxY: Math.max(0.45, h), topY: Math.max(0.4, h * 0.9)
      };
    }
    if (asset.indexOf('Decor_Plant') === 0) {
      return {
        type: 'circle', id: inst.id, name: name,
        x: x, z: z, r: Math.max(0.16, Math.max(w, d) * 0.28),
        minY: 0, maxY: Math.min(1.6, h)
      };
    }
    return {
      type: 'box', id: inst.id, name: name,
      minX: x - w * 0.36, maxX: x + w * 0.36,
      minY: Math.max(0, y), maxY: Math.max(0.4, y + Math.min(h, 1.8)),
      minZ: z - d * 0.36, maxZ: z + d * 0.36,
      x: x, z: z, topY: Math.max(0.4, y + Math.min(h, 1.1) * 0.85)
    };
  }

  function addWarmLights(group, lightsSpec) {
    if (!lightsSpec || !lightsSpec.length) return [];
    const created = [];
    // Keep a compact warm fill set so phones stay light.
    const prefer = /Win|Tree|Candle|Sconce|RoomFill|Lantern|Fairy/i;
    const picked = lightsSpec.filter((L) => prefer.test(L.name || '')).slice(0, 14);
    const list = picked.length ? picked : lightsSpec.slice(0, 10);
    list.forEach((L) => {
      const p = L.position_gltf_yup || [0, 2, 0];
      const col = L.color || [1, 0.75, 0.4];
      const energy = L.energy_W || 60;
      const intensity = Math.max(0.25, Math.min(2.2, energy / 90));
      const light = new THREE.PointLight(
        new THREE.Color(col[0], col[1], col[2]),
        intensity,
        10,
        2
      );
      light.position.set(p[0], p[1], p[2]);
      light.name = 'XmasDuplex_' + (L.name || 'light');
      group.add(light);
      created.push(light);
    });
    return created;
  }

  function getDecoupledLayout() {
    return cachedDecoupledLayout.slice();
  }

  async function buildXmasDuplex(scene) {
    const pack = window.PACK_XMAS_DUPLEX;
    if (!pack || !pack.glb || !pack.layout) {
      throw new Error('PACK_XMAS_DUPLEX missing');
    }
    const layout = pack.layout;
    const group = new THREE.Group();
    group.name = 'XmasDuplex';
    scene.add(group);
    const floorPlane = createFloorPlane(scene, 14);

    const shellGroup = new THREE.Group();
    shellGroup.name = 'XmasDuplexShell';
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
        markHpaPolicy(row.gltf.scene, row.id, layout.assets[row.id]);
        gltfByAsset[row.id] = row.gltf.scene;
      });
    }

    const staticObstacles = [];
    const decoupledLayout = [];
    const registered = {};
    const catScale0 = 1.7;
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
      node.userData.xmasDuplexAsset = inst.asset;
      node.userData.xmasDuplexMovable = !!inst.movable;
      prepareMaterials(node);
      markHpaPolicy(node, inst.asset, meta);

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
            entry.icon = iconFor(inst.asset);
            entry.category = categoryFor(inst.asset, meta);
            entry.decorTab = decorTabFor(inst.asset, meta);
            entry.collider = makeCollider(size);
            entry.desc = '圣诞双层小屋可摆放部件：' + (meta.label_zh || inst.asset);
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
    const warmLights = addWarmLights(group, layout.lights_in_blend || []);

    let nightTarget = 0;
    let nightCurr = 0;
    const dayBg = new THREE.Color('#2a1c28');
    const nightBg = new THREE.Color('#0d0810');

    const room = {
      id: ROOM_ID,
      name: '🎅 圣诞双层小屋',
      rootGroup: group,
      floorPlane,
      _cleanShell: shellGroup,
      _warmLights: warmLights,
      _origStaticObstacles: staticObstacles.map((o) => Object.assign({}, o)),
      // Keep cats inside the wooden floor, away from outer snow skirt / walls.
      bounds: { minX: -5.6, maxX: 5.6, minZ: -5.6, maxZ: 5.2 },
      staticObstacles: staticObstacles.slice(),
      obstacles: staticObstacles.slice(),
      // Open cutaway faces +X / -Z (walls sit on -X and +Z).
      camPortrait: new THREE.Vector3(12.8, 9.6, -13.0),
      camLandscape: new THREE.Vector3(11.2, 8.4, -11.4),
      target: new THREE.Vector3(0.15, 2.55, 0.55),
      catScale: [catScale0, 1.28],
      spawns: [
        { x: 1.6, z: -1.8 }, { x: -1.2, z: -2.2 },
        { x: 2.4, z: 0.6 }, { x: -0.4, z: -3.2 }
      ],
      defaultDecor: [
        { type: 'food_bowl',    x: 3.4, z: -3.0, rotY:  0.10 },
        { type: 'litter_box',   x: 4.0, z: -3.6, rotY: -0.25 },
        { type: 'scratch_ball', x: 2.2, z: -3.8, rotY:  0.00 }
      ],
      bgDay: '#2a1c28',
      bgNight: '#0d0810',
      setDayNight(isNight) {
        nightTarget = isNight ? 1.0 : 0.0;
      },
      update(dt, t, lights) {
        nightCurr += (nightTarget - nightCurr) * Math.min(1, dt * 5);
        if (scene.background && scene.background.isColor) {
          scene.background.copy(dayBg).lerp(nightBg, nightCurr);
        }
        if (lights) {
          if (lights.hemi) lights.hemi.intensity = 1.05 - 0.30 * nightCurr;
          if (lights.sun) {
            lights.sun.intensity = 0.90 - 0.35 * nightCurr;
            lights.sun.color.setHex(nightCurr > 0.5 ? 0xffd0b0 : 0xfff0dd);
          }
          if (lights.purple) lights.purple.intensity = 0.18 + 0.28 * nightCurr;
        }
        warmLights.forEach((L, i) => {
          const base = 0.55 + (i % 3) * 0.12;
          L.intensity = base + 0.55 * nightCurr;
        });
      }
    };

    return room;
  }

  return {
    ROOM_ID,
    buildXmasDuplex,
    getDecoupledLayout,
    assetItemId
  };
})();
