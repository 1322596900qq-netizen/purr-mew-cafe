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

    // v12.1: 程序化大气天球（蓝天白云 + 柔和太阳 + 暮色过渡 + 繁星弯月夜空，彻底告别扎眼纯蓝/纯黑！）
    const skyUniforms = {
      uNightMix: { value: 0.0 },
      uTime: { value: 0.0 }
    };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uNightMix;
        uniform float uTime;
        varying vec3 vLocalDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0, amp = 0.5;
          mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
          for (int i = 0; i < 4; i++) {
            v += amp * noise2(p);
            p = rot * p * 2.04 + vec2(17.1, 31.7);
            amp *= 0.5;
          }
          return v;
        }
        void main() {
          vec3 rawDir = normalize(vLocalDir);
          vec3 dir = normalize(vec3(rawDir.x, rawDir.y + 0.68, rawDir.z));
          float h = clamp(dir.y * 1.15, 0.0, 1.0);
          float nm = clamp(uNightMix, 0.0, 1.0);
          float sunset = sin(nm * 3.14159265);

          vec3 daySky = mix(vec3(0.66, 0.85, 0.99), vec3(0.34, 0.68, 0.97), smoothstep(0.0, 0.42, h));
          daySky = mix(daySky, vec3(0.16, 0.46, 0.88), smoothstep(0.35, 0.92, h));

          vec3 nightSky = mix(vec3(0.13, 0.17, 0.35), vec3(0.06, 0.10, 0.26), smoothstep(0.0, 0.40, h));
          nightSky = mix(nightSky, vec3(0.025, 0.04, 0.14), smoothstep(0.35, 0.95, h));

          vec3 sky = mix(daySky, nightSky, nm);

          float horizonBand = exp(-abs(dir.y - 0.14) * 5.0);
          vec3 sunsetCol = mix(vec3(0.99, 0.62, 0.42), vec3(0.84, 0.44, 0.62), smoothstep(0.08, 0.45, h));
          sky = mix(sky, sunsetCol, sunset * horizonBand * 0.68);

          vec3 sunDir = normalize(vec3(0.84, 0.44, -0.32));
          vec3 moonDir = normalize(vec3(0.40, 0.44, -0.80));

          float sunVis = clamp(1.0 - nm * 1.45, 0.0, 1.0);
          if (sunVis > 0.001) {
            float sd = max(0.0, dot(dir, sunDir));
            float sunHalo = pow(sd, 7.0) * 0.42 + pow(sd, 42.0) * 0.62;
            float sunDisc = smoothstep(0.9950, 0.9984, sd);
            sky += vec3(1.0, 0.92, 0.72) * sunHalo * sunVis;
            sky = mix(sky, vec3(1.0, 0.99, 0.92), sunDisc * sunVis * 0.98);
          }

          float moonVis = smoothstep(0.32, 0.92, nm);
          if (moonVis > 0.001) {
            float md = max(0.0, dot(dir, moonDir));
            float moonGlow = pow(md, 14.0) * 0.30 + pow(md, 80.0) * 0.50;
            sky += vec3(0.72, 0.84, 1.0) * moonGlow * moonVis;
            float moonMask = smoothstep(0.9955, 0.9978, md);
            vec3 moonOff = normalize(moonDir + vec3(-0.036, 0.022, 0.0));
            float shadowMask = smoothstep(0.9952, 0.9976, dot(dir, moonOff));
            float crescent = clamp(moonMask - shadowMask * 0.90, 0.0, 1.0);
            sky = mix(sky, vec3(0.99, 0.97, 0.86), clamp(crescent + moonMask * 0.18, 0.0, 1.0) * moonVis);
          }

          if (moonVis > 0.01 && dir.y > 0.04) {
            vec2 starUV = vec2(atan(dir.z, dir.x), asin(clamp(dir.y, -1.0, 1.0)));
            vec2 cell = floor(starUV * 62.0);
            vec2 local = fract(starUV * 62.0) - 0.5;
            float rnd = hash21(cell);
            if (rnd > 0.935) {
              float dStar = length(local);
              float twinkle = 0.60 + 0.40 * sin(uTime * (1.8 + fract(rnd * 97.3) * 3.0) + rnd * 62.8);
              float starB = smoothstep(0.28, 0.02, dStar) * twinkle * smoothstep(0.04, 0.24, dir.y);
              vec3 starCol = mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.95, 0.80), fract(rnd * 19.7));
              sky += starCol * starB * moonVis * 1.15;
            }
          }

          if (dir.y > 0.01) {
            vec2 cloudUV = dir.xz / (dir.y + 0.36);
            vec2 drift1 = vec2(uTime * 0.014, uTime * 0.005);
            vec2 drift2 = vec2(-uTime * 0.008, uTime * 0.010);
            float c1 = fbm(cloudUV * 0.92 + drift1);
            float c2 = fbm(cloudUV * 2.05 + drift2 + vec2(4.2, 1.7));
            float cloudMask = smoothstep(0.43, 0.69, c1 * 0.70 + c2 * 0.30);
            cloudMask *= smoothstep(0.02, 0.20, dir.y) * smoothstep(0.98, 0.45, dir.y);
            float shade = smoothstep(0.35, 0.70, fbm(cloudUV * 0.92 + drift1 + vec2(0.09, -0.06)));
            vec3 dayCloud = mix(vec3(0.65, 0.79, 0.94), vec3(1.00, 0.99, 0.97), shade);
            dayCloud = mix(dayCloud, vec3(1.0, 0.80, 0.68), sunset * 0.68);
            vec3 nightCloud = mix(vec3(0.11, 0.15, 0.30), vec3(0.28, 0.35, 0.56), shade);
            sky = mix(sky, mix(dayCloud, nightCloud, nm), cloudMask * mix(0.92, 0.42, nm));
          }
          gl_FragColor = vec4(clamp(sky, 0.0, 1.0), 1.0);
        }
      `
    });
    // Radius 68 stays cleanly inside camera.far (130) from isometric orbit distance!
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(68, 32, 20), skyMat);
    skyDome.name = 'SakuraAtmosphericSkyDome';
    skyDome.renderOrder = -100;
    skyDome.frustumCulled = false;
    skyDome.userData._isHelper = true;
    skyDome.userData.hpaIgnore = true;
    group.add(skyDome);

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
        skyUniforms.uNightMix.value = nightCurr;
        skyUniforms.uTime.value = t || 0;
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
