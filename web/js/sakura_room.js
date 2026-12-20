/**
 * 樱花庭院场景（sakura · v10.9.x）
 * - 来源：建模 bot 牢大 split_v4（63 独立 GLB + scene_layout.json；小屋加深至约 3:2）
 * - 网页端：cherry_tree / 花丛已用 gltf-transform 减面，保留 COLOR_0 顶点色
 * - 地基+铺装不可移动；其余实例可在「解耦改建」后进入装修网格拖拽
 */
window.SakuraRoom = (function () {
  'use strict';

  const ROOM_ID = 'sakura';
  const FIXED_ASSETS = { base_ground: 1, paving: 1 };

  const ICON_BY_ASSET = {
    base_ground: '🟩', paving: '⬛', cottage: '🏠', gate: '🚪', cherry_tree: '🌸',
    pond: '🪨', bench: '🪑', bench_small: '🪑', round_table: '🪵', stool_blanket: '🧶',
    plant_shelf: '🪴', plush_toy: '🐼', watering_can: '💧', wooden_planter: '🪴',
    lantern_wall: '🏮', lantern_gate: '🏮', plants_wall_beds: '🌺', plants_back_border: '🌿',
    plants_tree_surround: '🌷', plants_pond_surround: '🌼', plants_lawn_scatter: '🌱',
    plants_outer_rim: '☘️'
  };

  let cachedDecoupledLayout = [];
  let sourceDecorScale = 1.6;

  function createFloorPlane(scene, size) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size || 28, size || 28),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.001;
    scene.add(m);
    return m;
  }


  function markHpaPolicy(node, assetId) {
    const ignoreAll = (
      assetId.indexOf('plants_') === 0 ||
      assetId.indexOf('stepping_stone') === 0 ||
      assetId === 'cherry_tree' ||
      assetId === 'plush_toy' ||
      assetId === 'watering_can' ||
      assetId === 'lantern_wall' ||
      assetId === 'lantern_gate' ||
      assetId === 'wooden_planter' ||
      assetId === 'stool_blanket' ||
      assetId === 'bench_small' ||
      assetId === 'bench' ||
      assetId === 'round_table' ||
      assetId === 'plant_shelf'
    );
    node.traverse((obj) => {
      if (!obj.isMesh) return;
      const n = (obj.name || '').toLowerCase();
      const matName = (obj.material && obj.material.name ? String(obj.material.name) : '').toLowerCase();
      if (ignoreAll) {
        obj.userData.hpaIgnore = true;
        return;
      }
      if (assetId === 'cherry_tree') {
        if (matName.includes('petal') || matName.includes('blossom') || matName.includes('paper') ||
            matName.includes('chime') || matName.includes('glass') || n.includes('petal') || n.includes('blossom')) {
          obj.userData.hpaIgnore = true;
        }
      }
    });
  }

  function enableVertexColors(root) {
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((mat) => {
        if (!mat) return;
        if (obj.geometry && obj.geometry.attributes && obj.geometry.attributes.color) {
          mat.vertexColors = true;
        }
        mat.side = THREE.DoubleSide;
        if (mat.map) mat.map.encoding = THREE.sRGBEncoding;
        mat.needsUpdate = true;
      });
      obj.castShadow = true;
      obj.receiveShadow = true;
    });
  }

  function assetItemId(assetId) {
    return 'room_sakura_' + assetId;
  }

  function categoryFor(assetId, layoutAsset) {
    const cat = (layoutAsset && layoutAsset.category) || 'decor';
    if (cat === 'furniture') return 'table';
    if (cat === 'plant') return 'light';
    if (cat === 'structure') return 'cabinet';
    return 'light';
  }

  function decorTabFor(assetId, layoutAsset) {
    const cat = (layoutAsset && layoutAsset.category) || 'decor';
    if (cat === 'furniture') return 'sofa';
    if (cat === 'plant') return 'light';
    return 'light';
  }

  function makeCollider(size) {
    const w = Math.max(0.2, size.width_x || 0.6);
    const d = Math.max(0.2, size.depth_z || 0.6);
    const h = Math.max(0.1, size.height_y || 0.5);
    if (Math.max(w, d) < 1.2 && Math.abs(w - d) < 0.35) {
      return { shape: 'circle', r: +(Math.max(w, d) * 0.48).toFixed(2), h: +h.toFixed(2) };
    }
    return {
      shape: 'box',
      w: +w.toFixed(2), d: +d.toFixed(2), h: +h.toFixed(2),
      hx: +(w * 0.5).toFixed(2), hz: +(d * 0.5).toFixed(2)
    };
  }

  function obstacleFromInstance(inst, assetMeta) {
    const size = (assetMeta && assetMeta.size_m) || { width_x: 0.8, depth_z: 0.8, height_y: 0.8 };
    const p = inst.position_gltf_yup;
    const w = size.width_x || 0.8;
    const d = size.depth_z || 0.8;
    const h = size.height_y || 0.8;
    const x = p[0], z = p[2], y = p[1];
    const name = (assetMeta && assetMeta.label_zh) || inst.asset;
    if (inst.asset === 'base_ground' || inst.asset === 'paving') return null;
    if (inst.asset.indexOf('stepping_stone') === 0) return null;
    if (inst.asset.indexOf('plants_') === 0) return null;
    if (inst.asset === 'lantern_wall' || inst.asset === 'lantern_gate') return null;
    if (inst.asset === 'plush_toy' || inst.asset === 'watering_can') return null;
    if (inst.asset === 'cherry_tree') {
      return {
        type: 'circle', id: inst.id, name: name,
        x: x, z: z, r: 0.55,
        minY: 0, maxY: 2.4,
        topY: 1.2, scratchX: x + 0.7, scratchZ: z, scratchY: 0.9
      };
    }
    if (inst.asset.indexOf('wall_segment') === 0) {
      const hx = Math.max(0.12, w * 0.5), hz = Math.max(0.12, d * 0.5);
      return {
        type: 'box', id: inst.id, name: name,
        minX: x - hx, maxX: x + hx, minY: 0, maxY: Math.max(1.6, h),
        minZ: z - hz, maxZ: z + hz, x: x, z: z, topY: Math.max(1.6, h)
      };
    }
    if (inst.asset.indexOf('wall_pillar') === 0) {
      return { type: 'circle', id: inst.id, name: name, x: x, z: z, r: 0.22, minY: 0, maxY: Math.max(1.8, h) };
    }
    if (inst.asset === 'gate') {
      return {
        type: 'box', id: inst.id, name: name,
        minX: x - w * 0.5, maxX: x + w * 0.5, minY: 0, maxY: h,
        minZ: z - Math.max(0.12, d * 0.5), maxZ: z + Math.max(0.12, d * 0.5),
        x: x, z: z, topY: h
      };
    }
    if (inst.asset === 'cottage') {
      return {
        type: 'box', id: inst.id, name: name,
        minX: x - w * 0.48, maxX: x + w * 0.48, minY: 0, maxY: Math.min(3.2, h),
        minZ: z - d * 0.48, maxZ: z + d * 0.48, x: x, z: z, topY: 1.2
      };
    }
    if (inst.asset === 'pond') {
      return { type: 'circle', id: inst.id, name: name, x: x, z: z, r: Math.max(0.55, Math.max(w, d) * 0.42), minY: 0, maxY: 0.55 };
    }
    if (inst.asset === 'bench' || inst.asset === 'round_table' || inst.asset === 'bench_small') {
      return { type: 'circle', id: inst.id, name: name, x: x, z: z, r: Math.max(0.35, Math.max(w, d) * 0.42), minY: 0, maxY: Math.max(0.55, h), topY: Math.max(0.45, h * 0.7) };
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

  async function buildSakura(scene) {
    const pack = window.PACK_SAKURA_COURTYARD_V4;
    if (!pack || !pack.glb || !pack.layout) {
      throw new Error('PACK_SAKURA_COURTYARD_V4 missing');
    }
    const layout = pack.layout;
    const group = new THREE.Group();
    group.name = 'SakuraCourtyard';
    scene.add(group);
    const floorPlane = createFloorPlane(scene, 28);

    const shellGroup = new THREE.Group();
    shellGroup.name = 'SakuraShell';
    shellGroup.visible = false;
    scene.add(shellGroup);

    const assetIds = Object.keys(layout.assets);
    const gltfByAsset = {};
    // Load unique assets (parallel batches)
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
        enableVertexColors(row.gltf.scene);
        gltfByAsset[row.id] = row.gltf.scene;
      });
    }

    const staticObstacles = [];
    const decoupledLayout = [];
    const registered = {};

    // Estimate decor scale used by main.js: catScale[0]*0.88
    const catScale0 = 1.82;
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
      node.userData.sakuraAsset = inst.asset;
      node.userData.sakuraMovable = !!inst.movable;
      enableVertexColors(node);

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
          enableVertexColors(template);
          const size = meta.size_m || { width_x: 0.8, depth_z: 0.8, height_y: 0.8 };
          window.FurnitureDecoupler.registerExtractedModel(itemId, template, {
            w: size.width_x, d: size.depth_z, h: size.height_y,
            sourceScale: sourceDecorScale,
            roomId: ROOM_ID,
            name: meta.label_zh || inst.asset
          });
          // Enrich auto entry fields for catalog
          const entry = window.FurnitureDecoupler.getEntry && window.FurnitureDecoupler.getEntry(itemId);
          if (entry) {
            entry.icon = ICON_BY_ASSET[inst.asset] || (inst.asset.indexOf('stepping_stone') === 0 ? '🪨' : (inst.asset.indexOf('wall_') === 0 ? '🧱' : '🌸'));
            entry.category = categoryFor(inst.asset, meta);
            entry.decorTab = decorTabFor(inst.asset, meta);
            entry.collider = makeCollider(size);
            entry.desc = '樱花庭院可摆放部件：' + (meta.label_zh || inst.asset);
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

    // v12.2: 大气天球已统一升级为全局 11 间房共享的 GlobalSkyDome（见 main.js），此处仅保留庭院光照日夜过渡
    let nightTarget = 0;
    let nightCurr = 0;
    const dayBg = new THREE.Color('#8cc4f2');
    const nightBg = new THREE.Color('#131b38');

    const room = {
      id: ROOM_ID,
      name: '🌸 樱花庭院',
      rootGroup: group,
      floorPlane,
      _cleanShell: shellGroup,
      _origStaticObstacles: staticObstacles.map((o) => Object.assign({}, o)),
      bounds: { minX: -8.2, maxX: 8.2, minZ: -8.2, maxZ: 8.2 },
      staticObstacles: staticObstacles.slice(),
      obstacles: staticObstacles.slice(),
      camPortrait: new THREE.Vector3(-18.5, 16.5, 18.5),
      camLandscape: new THREE.Vector3(-14.0, 12.5, 14.0),
      target: new THREE.Vector3(0.2, 1.2, 0.4),
      catScale: [catScale0, 1.38],
      spawns: [
        { x:  1.2, z:  1.6 }, { x: -1.0, z:  2.2 },
        { x:  3.2, z: -0.6 }, { x: -3.4, z:  1.0 }
      ],
      defaultDecor: [
        { type: 'food_bowl',    x:  4.6, z:  3.2, rotY:  0.20 },
        { type: 'litter_box',   x:  5.4, z:  5.0, rotY: -0.35 },
        { type: 'cat_tree',     x: -5.2, z:  4.6, rotY:  0.55 },
        { type: 'cat_bed',      x:  5.0, z: -0.8, rotY: -0.25 },
        { type: 'scratch_ball', x:  0.6, z:  3.4, rotY:  0.00 }
      ],
      bgDay: '#8cc4f2',
      bgNight: '#131b38',
      setDayNight(isNight) {
        nightTarget = isNight ? 1.0 : 0.0;
      },
      update(dt, t, lights) {
        // 平滑 1.3s 暮色自然过渡
        const step = Math.min(1, dt * 0.78);
        if (Math.abs(nightTarget - nightCurr) <= step) nightCurr = nightTarget;
        else nightCurr += Math.sign(nightTarget - nightCurr) * step;
        if (scene.background && scene.background.isColor) {
          scene.background.copy(dayBg).lerp(nightBg, nightCurr);
        }
        if (lights) {
          if (lights.hemi) lights.hemi.intensity = 1.02 - 0.42 * nightCurr;
          if (lights.sun) {
            lights.sun.intensity = 1.12 - 0.52 * nightCurr;
            const dusk = Math.sin(nightCurr * Math.PI);
            const cDay = new THREE.Color(0xfff5e4);
            const cDusk = new THREE.Color(0xffb482);
            const cNight = new THREE.Color(0x9cb8ff);
            lights.sun.color.copy(cDay).lerp(cNight, nightCurr).lerp(cDusk, dusk * 0.55);
          }
          if (lights.purple) lights.purple.intensity = 0.15 + 0.55 * nightCurr;
        }
      }
    };

    return room;
  }

  return {
    ROOM_ID,
    buildSakura,
    getDecoupledLayout,
    assetItemId
  };
})();
