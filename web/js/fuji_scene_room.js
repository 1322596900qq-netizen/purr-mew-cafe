/**
 * 小小星球 · 富士山樱花电车站 / 樱花神社（fuji_station · fuji_shrine）
 * 来源：little-planet 圣诞礼物分支 art/scripts/fuji_sakura 的富士山电车站与樱花神社场景
 * 模型已合并网格、减面并缩放到猫咖房间尺度，单房间单 GLB（gzip+base64 内联于 pack_fuji_scenes.js）
 */
window.FujiSceneRoom = (function () {
  'use strict';

  const ROOM_CONFIG = {
    fuji_station: {
      id: 'fuji_station', name: '🚉 富士山樱花站',
      bounds: { minX: -8.8, maxX: 8.8, minZ: -3.5, maxZ: 4.1 },
      camPortrait: [13.41, 14.02, 26.84], camLandscape: [10.14, 9.77, 20.15], target: [0.16, 0.57, -0.32],
      catScale: [1.62, 1.22],
      spawns: [{ x: 2.4, z: 0.55 }, { x: -0.4, z: 0.55 }, { x: -1.7, z: 0.5 }, { x: 1.2, z: 0.1 }],
      defaultDecor: [{ type: 'food_bowl', x: 0.8, z: 0.55, rotY: 0 }, { type: 'litter_box', x: -1.6, z: 0.55, rotY: -0.262 }, { type: 'cat_tree', x: 3.4, z: 0.55, rotY: 0.314 }, { type: 'cat_bed', x: -0.4, z: 0, rotY: 0.14 }, { type: 'scratch_ball', x: 2, z: 0, rotY: 0 }],
      obstacles: [
        { type: 'box', id: 'fuji_station_box_0', name: '樱花电车站房', minX: -5.8, maxX: -2.65, minZ: -0.4, maxZ: 2.46, minY: 0, maxY: 1.6, x: -4.225, z: 1.03, topY: 1.6 },
        { type: 'box', id: 'fuji_station_box_1', name: '月台与轨道', minX: -4.3, maxX: 4.3, minZ: 1.1, maxZ: 3.3, minY: 0, maxY: 1.5, x: 0, z: 2.2, topY: 1.5 },
        { type: 'box', id: 'fuji_station_box_2', name: '神社鸟居', minX: 4.45, maxX: 6.25, minZ: 1.3, maxZ: 1.6, minY: 0, maxY: 1.3, x: 5.35, z: 1.45, topY: 1.3 },
        { type: 'box', id: 'fuji_station_box_3', name: '樱花小神社', minX: 4.4, maxX: 6.3, minZ: -0.92, maxZ: 0.92, minY: 0, maxY: 1.45, x: 5.35, z: 0, topY: 1.45 },
        { type: 'circle', id: 'fuji_station_cir_4', name: '樱花树01', x: -8.49, z: -0.93, r: 0.16, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_5', name: '樱花树02', x: -7.06, z: -0.96, r: 0.16, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_6', name: '樱花树03', x: -5.83, z: -0.76, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_7', name: '樱花树04', x: -3.01, z: -1.03, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_8', name: '樱花树05', x: -1.62, z: -0.98, r: 0.15, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_9', name: '樱花树06', x: 0.05, z: -0.9, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_10', name: '樱花树07', x: 1.26, z: -0.87, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_11', name: '樱花树08', x: 2.75, z: -0.73, r: 0.15, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_12', name: '樱花树09', x: 7.13, z: -0.84, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_13', name: '樱花树10', x: 8.64, z: -1.04, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_14', name: '樱花树11', x: -7.58, z: -1.67, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_15', name: '樱花树12', x: -5.94, z: -1.57, r: 0.16, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_16', name: '樱花树13', x: -4.64, z: -1.37, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_17', name: '樱花树14', x: -2.1, z: -1.62, r: 0.18, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_18', name: '樱花树15', x: -0.61, z: -1.42, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_19', name: '樱花树16', x: 0.74, z: -1.48, r: 0.15, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_20', name: '樱花树17', x: 2.02, z: -1.36, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_21', name: '樱花树18', x: 3.34, z: -1.53, r: 0.17, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_22', name: '樱花树19', x: 6.3, z: -1.64, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_23', name: '樱花树20', x: -3.49, z: -2.03, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_24', name: '樱花树21', x: -0.9, z: -2.24, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_25', name: '樱花树22', x: 0.65, z: -2.24, r: 0.15, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_26', name: '樱花树23', x: 1.88, z: -2.31, r: 0.18, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_27', name: '樱花树24', x: 3.19, z: -2.37, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_28', name: '樱花树25', x: 4.59, z: -1.99, r: 0.15, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_29', name: '樱花树26', x: 7.53, z: -1.88, r: 0.17, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_30', name: '樱花树27', x: -8.89, z: -3.36, r: 0.2, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_31', name: '樱花树28', x: -7.41, z: -3.16, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_32', name: '樱花树29', x: -6.23, z: -3.18, r: 0.19, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_33', name: '樱花树30', x: -4.81, z: -3.31, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_34', name: '樱花树31', x: -3.49, z: -3.25, r: 0.2, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_35', name: '樱花树32', x: -1.9, z: -3.03, r: 0.18, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_36', name: '樱花树33', x: -0.78, z: -3.34, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_37', name: '樱花树34', x: 0.78, z: -3.41, r: 0.19, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_38', name: '樱花树35', x: 2.21, z: -3.4, r: 0.19, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_39', name: '樱花树36', x: 3.6, z: -3.13, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_40', name: '樱花树37', x: 4.77, z: -3.24, r: 0.18, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_41', name: '樱花树38', x: 6.06, z: -3.1, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_42', name: '樱花树39', x: 7.57, z: -3.38, r: 0.21, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_43', name: '樱花树40', x: 8.75, z: -3.3, r: 0.18, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_44', name: '樱花树41', x: -8.47, z: 0.77, r: 0.23, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_45', name: '樱花树42', x: -7.7, z: 2.63, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_46', name: '樱花树43', x: 7.83, z: 2.61, r: 0.14, minY: 0, maxY: 2.2, topY: 2.2 },
        { type: 'circle', id: 'fuji_station_cir_47', name: '樱花树44', x: 8.69, z: 0.82, r: 0.22, minY: 0, maxY: 2.2, topY: 2.2 },
      ]
    },
    fuji_shrine: {
      id: 'fuji_shrine', name: '⛩️ 樱花神社',
      bounds: { minX: -7.3, maxX: 7.3, minZ: -7.3, maxZ: 7.4 },
      camPortrait: [6.42, 14.12, 24.52], camLandscape: [4.96, 10.23, 19.03], target: [0.0, 0.92, 0.54],
      catScale: [1.62, 1.22],
      spawns: [{ x: -2.5, z: 4.7 }, { x: 2.5, z: 4.5 }, { x: -2.3, z: -1.5 }, { x: 2.3, z: -1.5 }],
      defaultDecor: [{ type: 'food_bowl', x: -2.4, z: 3.2, rotY: 0 }, { type: 'litter_box', x: 2.7, z: 3.4, rotY: -0.209 }, { type: 'cat_bed', x: -3.1, z: -0.9, rotY: 0.174 }, { type: 'scratch_ball', x: 2.8, z: 2, rotY: 0 }, { type: 'cat_tree', x: 3.2, z: -0.8, rotY: 0 }],
      obstacles: [
        { type: 'box', id: 'fuji_shrine_box_0', name: '拜殿', minX: -1.62, maxX: 1.62, minZ: -3.6, maxZ: -0.4, minY: 0, maxY: 2.4, x: 0, z: -2, topY: 2.4 },
        { type: 'box', id: 'fuji_shrine_box_1', name: '本殿', minX: -1.85, maxX: 1.85, minZ: -7.3, maxZ: -3.65, minY: 0, maxY: 2.9, x: 0, z: -5.475, topY: 2.9 },
        { type: 'box', id: 'fuji_shrine_box_2', name: '神社东殿', minX: -4.65, maxX: -1.8, minZ: -6.15, maxZ: -3.35, minY: 0, maxY: 2, x: -3.225, z: -4.75, topY: 2 },
        { type: 'box', id: 'fuji_shrine_box_3', name: '神社西殿', minX: 1.8, maxX: 4.65, minZ: -6.15, maxZ: -3.35, minY: 0, maxY: 2, x: 3.225, z: -4.75, topY: 2 },
        { type: 'box', id: 'fuji_shrine_box_4', name: '手水舍', minX: -2.75, maxX: -1.45, minZ: 0.3, maxZ: 1.85, minY: 0, maxY: 1.3, x: -2.1, z: 1.075, topY: 1.3 },
        { type: 'circle', id: 'fuji_shrine_cir_5', name: '鸟居左柱', x: 1.08, z: 6.32, r: 0.22, minY: 0, maxY: 1.83, topY: 1.83 },
        { type: 'circle', id: 'fuji_shrine_cir_6', name: '鸟居右柱', x: -1.08, z: 6.32, r: 0.22, minY: 0, maxY: 1.83, topY: 1.83 },
        { type: 'circle', id: 'fuji_shrine_cir_7', name: '狛犬左', x: 0.78, z: -0.3, r: 0.26, minY: 0, maxY: 0.67, topY: 0.67 },
        { type: 'circle', id: 'fuji_shrine_cir_8', name: '狛犬右', x: -0.78, z: -0.3, r: 0.26, minY: 0, maxY: 0.67, topY: 0.67 },
        { type: 'circle', id: 'fuji_shrine_cir_9', name: '石灯笼01', x: 0.86, z: 5.4, r: 0.14, minY: 0, maxY: 0.73, topY: 0.73 },
        { type: 'circle', id: 'fuji_shrine_cir_10', name: '石灯笼02', x: -0.86, z: 5.4, r: 0.14, minY: 0, maxY: 0.73, topY: 0.73 },
        { type: 'circle', id: 'fuji_shrine_cir_11', name: '石灯笼03', x: 0.86, z: 4.31, r: 0.14, minY: 0, maxY: 0.73, topY: 0.73 },
        { type: 'circle', id: 'fuji_shrine_cir_12', name: '石灯笼04', x: -0.86, z: 4.31, r: 0.14, minY: 0, maxY: 0.73, topY: 0.73 },
        { type: 'circle', id: 'fuji_shrine_cir_13', name: '石灯笼05', x: 0.86, z: 3.23, r: 0.14, minY: 0, maxY: 0.73, topY: 0.73 },
        { type: 'circle', id: 'fuji_shrine_cir_14', name: '石灯笼06', x: -0.86, z: 3.23, r: 0.14, minY: 0, maxY: 0.73, topY: 0.73 },
        { type: 'circle', id: 'fuji_shrine_cir_15', name: '石灯笼07', x: 0.86, z: 2.14, r: 0.14, minY: 0, maxY: 0.73, topY: 0.73 },
        { type: 'circle', id: 'fuji_shrine_cir_16', name: '石灯笼08', x: -0.86, z: 2.14, r: 0.14, minY: 0, maxY: 0.73, topY: 0.73 },
        { type: 'circle', id: 'fuji_shrine_cir_17', name: '石灯笼09', x: 0.86, z: 1.05, r: 0.14, minY: 0, maxY: 0.73, topY: 0.73 },
        { type: 'circle', id: 'fuji_shrine_cir_18', name: '石灯笼10', x: -0.86, z: 1.05, r: 0.14, minY: 0, maxY: 0.73, topY: 0.73 },
        { type: 'circle', id: 'fuji_shrine_cir_19', name: '神社樱花树01', x: -6.72, z: 4.88, r: 0.29, minY: 0, maxY: 2.4, topY: 2.4 },
        { type: 'circle', id: 'fuji_shrine_cir_20', name: '神社樱花树02', x: 6.61, z: 5.14, r: 0.24, minY: 0, maxY: 2.4, topY: 2.4 },
        { type: 'circle', id: 'fuji_shrine_cir_21', name: '神社樱花树03', x: -6.82, z: 1.53, r: 0.2, minY: 0, maxY: 2.4, topY: 2.4 },
        { type: 'circle', id: 'fuji_shrine_cir_22', name: '神社樱花树04', x: 6.87, z: 1.71, r: 0.23, minY: 0, maxY: 2.4, topY: 2.4 },
        { type: 'circle', id: 'fuji_shrine_cir_23', name: '神社樱花树05', x: -6.41, z: -1.87, r: 0.27, minY: 0, maxY: 2.4, topY: 2.4 },
        { type: 'circle', id: 'fuji_shrine_cir_24', name: '神社樱花树06', x: 6.45, z: -2.01, r: 0.21, minY: 0, maxY: 2.4, topY: 2.4 },
        { type: 'circle', id: 'fuji_shrine_cir_25', name: '神社樱花树07', x: -5.87, z: -5.23, r: 0.23, minY: 0, maxY: 2.4, topY: 2.4 },
        { type: 'circle', id: 'fuji_shrine_cir_26', name: '神社樱花树08', x: 6.02, z: -5.38, r: 0.22, minY: 0, maxY: 2.4, topY: 2.4 },
        { type: 'circle', id: 'fuji_shrine_cir_27', name: '神社樱花树09', x: -7.22, z: -4.09, r: 0.14, minY: 0, maxY: 2.4, topY: 2.4 },
        { type: 'circle', id: 'fuji_shrine_cir_28', name: '神社樱花树10', x: 7.16, z: -4.13, r: 0.18, minY: 0, maxY: 2.4, topY: 2.4 },
        { type: 'circle', id: 'fuji_shrine_cir_29', name: '神社樱花树11', x: -3.14, z: -7.03, r: 0.14, minY: 0, maxY: 2.4, topY: 2.4 },
        { type: 'circle', id: 'fuji_shrine_cir_30', name: '神社樱花树12', x: 3.33, z: -7.07, r: 0.22, minY: 0, maxY: 2.4, topY: 2.4 },
      ]
    }
  };

  function obstacleToRuntime(o) {
    const c = Object.assign({}, o);
    c.id = o.id;
    c.name = o.name;
    return c;
  }

  async function build(scene, roomId) {
    const cfg = ROOM_CONFIG[roomId];
    if (!cfg) throw new Error('Unknown Fuji room: ' + roomId);
    const pack = window.PACK_FUJI_SCENES;
    if (!pack || !pack.glb || !pack.glb[roomId]) {
      throw new Error('PACK_FUJI_SCENES missing room: ' + roomId);
    }
    const gltf = await window.RoomManager.parseGzipGlb(pack.glb[roomId]);
    if (!gltf || !gltf.scene) throw new Error('Failed to parse GLB for ' + roomId);

    const group = new THREE.Group();
    group.name = 'FujiScene_' + roomId;
    scene.add(group);

    const model = gltf.scene;
    model.name = roomId + '_model';
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        m.side = THREE.DoubleSide;
        if (m.map) m.map.encoding = THREE.sRGBEncoding;
        if (m.emissiveMap) m.emissiveMap.encoding = THREE.sRGBEncoding;
        if (m.emissive && m.emissive.getHex() !== 0) m.emissiveIntensity = Math.max(m.emissiveIntensity || 1, 1.2);
        m.needsUpdate = true;
      });
    });
    group.add(model);

    const b = cfg.bounds;
    const floorSize = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + 2;
    const floorPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(floorSize, floorSize),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    floorPlane.rotation.x = -Math.PI / 2;
    floorPlane.position.set((b.minX + b.maxX) / 2, 0.001, (b.minZ + b.maxZ) / 2);
    scene.add(floorPlane);

    const staticObstacles = cfg.obstacles.map(obstacleToRuntime);

    let nightTarget = 0;
    let nightCurr = 0;
    const dayBg = new THREE.Color('#8cc4f2');
    const nightBg = new THREE.Color('#131b38');
    const cDay = new THREE.Color(0xfff5e4);
    const cDusk = new THREE.Color(0xffb482);
    const cNight = new THREE.Color(0x9cb8ff);

    const room = {
      id: cfg.id,
      name: cfg.name,
      rootGroup: group,
      floorPlane,
      bounds: { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ },
      staticObstacles: staticObstacles.slice(),
      obstacles: staticObstacles.slice(),
      camPortrait: new THREE.Vector3(cfg.camPortrait[0], cfg.camPortrait[1], cfg.camPortrait[2]),
      camLandscape: new THREE.Vector3(cfg.camLandscape[0], cfg.camLandscape[1], cfg.camLandscape[2]),
      target: new THREE.Vector3(cfg.target[0], cfg.target[1], cfg.target[2]),
      catScale: cfg.catScale.slice(),
      spawns: cfg.spawns.map((p) => ({ x: p.x, z: p.z })),
      defaultDecor: cfg.defaultDecor.map((d) => ({ type: d.type, x: d.x, z: d.z, rotY: d.rotY })),
      bgDay: '#8cc4f2',
      bgNight: '#131b38',
      setDayNight(isNight) {
        nightTarget = isNight ? 1.0 : 0.0;
      },
      update(dt, t, lights) {
        const step = Math.min(1, dt * 0.78);
        if (Math.abs(nightTarget - nightCurr) <= step) nightCurr = nightTarget;
        else nightCurr += Math.sign(nightTarget - nightCurr) * step;
        if (scene.background && scene.background.isColor) {
          scene.background.copy(dayBg).lerp(nightBg, nightCurr);
        }
        if (lights) {
          if (lights.hemi) lights.hemi.intensity = 0.90 - 0.36 * nightCurr;
          if (lights.sun) {
            lights.sun.intensity = 0.98 - 0.46 * nightCurr;
            const dusk = Math.sin(nightCurr * Math.PI);
            lights.sun.color.copy(cDay).lerp(cNight, nightCurr).lerp(cDusk, dusk * 0.55);
          }
          if (lights.purple) lights.purple.intensity = 0.12 + 0.55 * nightCurr;
        }
      }
    };
    return room;
  }

  return { ROOM_CONFIG, build };
})();
