/**
 * 全屋拆除、原版毛坯房壳与一键解耦改建引擎（RoomRenovation · v10.1.1）
 * - 支持全 6 房三种状态持久化：'original' | 'decoupled' | 'empty'
 * - 优先使用 OriginalGLBSplitter 无损切分出的原版 Blender 房壳，保留原墙面、窗户、地板与烘焙光照
 * - 兼容 v9.8.7 房间实例缓存（roomCache），切房零显存泄漏
 */
window.RoomRenovation = (function () {
  'use strict';

  const STORAGE_PREFIX = 'cat_house_v1026_reno_';

  const SHELL_THEMES = {
    bruno:       { floor: 0xc99261, wall: 0xc74d62 },
    at:          { floor: 0xd1a272, wall: 0xeae1d7 },
    gpt6:        { floor: 0xe2c7a8, wall: 0xf2ebe3 },
    apt_living:  { floor: 0xd5a474, wall: 0xf4f5f7 },
    apt_kitchen: { floor: 0xd8d3c9, wall: 0xf4f5f7 },
    sooah:       { floor: 0xa67cb8, wall: 0xefe3f5 },
    ivan:        { floor: 0x52426e, wall: 0x6f5d8f },
    anuj:        { floor: 0xd9a882, wall: 0xf0c9ab },
    sakura:      { floor: 0x7fae6a, wall: 0xd9c3a5 },
    fuji_station: { floor: 0x7fae6a, wall: 0xcfe7ff },
    fuji_shrine:  { floor: 0x7fae6a, wall: 0xcfe7ff },
    christmas:   { floor: 0x6b3f2a, wall: 0x3d2a45 },
    xmas_duplex: { floor: 0x8a6238, wall: 0x3f6b45 }
  };

  function buildFallbackShell(room) {
    const theme = SHELL_THEMES[room.id] || SHELL_THEMES.bruno;
    const b = room.bounds || { minX: -6, maxX: 6, minZ: -6, maxZ: 6 };
    const w = (b.maxX - b.minX) + 0.9;
    const d = (b.maxZ - b.minZ) + 0.9;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;
    const g = new THREE.Group();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color: theme.floor, roughness: 0.82 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0, cz);
    floor.receiveShadow = true;
    g.add(floor);
    g.visible = false;
    return g;
  }

  function ensureRoomState(room, scene) {
    if (!room) return;
    if (!room._origStaticObstacles) {
      room._origStaticObstacles = (room.staticObstacles || []).map((o) => Object.assign({}, o));
    }
    if (!room._origRugs) {
      room._origRugs = (room.rugs || []).map((r) => Object.assign({}, r));
    }
    if (!room._cleanShell && scene) {
      if (window.OriginalGLBSplitter && window.OriginalGLBSplitter.splitRoom) {
        const split = window.OriginalGLBSplitter.splitRoom(room);
        if (split && split.shellGroup && split.shellGroup.children.length) {
          room._cleanShell = split.shellGroup;
          room._glbSplitStats = split.stats;
        }
      }
      if (!room._cleanShell) {
        room._cleanShell = buildFallbackShell(room);
      }
      scene.add(room._cleanShell);
    }
  }

  function getSavedMode(roomId) {
    try {
      const m = localStorage.getItem(STORAGE_PREFIX + roomId);
      if (m === 'empty' || m === 'decoupled' || m === 'original') return m;
    } catch (e) {}
    return 'original';
  }

  function saveMode(roomId, mode) {
    try { localStorage.setItem(STORAGE_PREFIX + roomId, mode); } catch (e) {}
  }

  function setRoomShellActive(room, scene, useCleanShell) {
    ensureRoomState(room, scene);
    if (room.rootGroup) room.rootGroup.visible = !useCleanShell;
    if (room._cleanShell) room._cleanShell.visible = !!useCleanShell;
    if (useCleanShell) {
      room.staticObstacles = [];
      room.obstacles = [];
      room.rugs = [];
    } else {
      room.staticObstacles = room._origStaticObstacles.map((o) => Object.assign({}, o));
      room.obstacles = room.staticObstacles.slice();
      room.rugs = room._origRugs.map((r) => Object.assign({}, r));
    }
  }

  function hideInactiveShells(activeRoom, allRooms) {
    if (!Array.isArray(allRooms)) return;
    for (let i = 0; i < allRooms.length; i++) {
      const r = allRooms[i];
      if (r && r !== activeRoom && r._cleanShell) r._cleanShell.visible = false;
    }
  }

  return { ensureRoomState, getSavedMode, saveMode, setRoomShellActive, hideInactiveShells };
})();
