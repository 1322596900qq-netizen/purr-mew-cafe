# Purr-Mew Cafe v10.1.1 更新日志

- **基线版本**: `dev` 分支 `1a229bc`（v9.8.7 性能优化基线）
- **当前版本**: **v10.1.1**（原版 GLB 无损解耦 + 全物品拆除装修 + 3D 物品图鉴 + 3 项关键 Bug 修复）
- **未改动红线**: `js/cat_mesh_data.js`（21,006 顶点与三角索引 100% 原样保留）；v9.8.5 / v9.8.7 全部性能优化完整保留。

---

## 一、核心新功能（v10.0 → v10.1）

1. **100% 原版 Blender GLB 无损解耦引擎（`js/original_glb_splitter.js`）**
   - 对 6 大房间场景（卧室1 Bruno、卧室2 AT、客厅 GPT6、客厅公寓、厨房、卧室3 紫色小屋 Sooah）的原始 GLB 模型，使用 **Union-Find 焊接连通域分析** 与 `staticObstacles` 空间归属算法，在浏览器运行时将原版模型拆分为「保留原版结构与烘焙贴图的房间外壳」与「可单独拖拽、旋转、删除的原版家具模型」。
   - 100% 保留原始 Blender 几何顶点、法线、UV 与烘焙光影贴图，不再用简模替代。
   - 内置 `overFurniture` 高度归属判定，正确分离卧室1（Bruno）桌面上的显示器与桌子。
2. **全物品拆除、一键解耦与一键复原（`js/room_renovation.js`）**
   - 右侧装修工具栏新增三键：
     - `🔓 解耦`：将当前房间切换为原版 GLB 无损解耦模式，房间内所有原生家具立刻变为可点选、拖拽、旋转、删除的独立物品。
     - `🧹 清空`：清空当前房间所有可摆放家具，保留原版空房外壳，方便从零自由装修。
     - `🏠 原屋`：一键恢复当前房间为未拆分的原始状态。
   - 每个房间的装修状态（`original` / `decoupled` / `empty`）与家具布局独立持久化到 `localStorage`（`cat_house_v10_reno_<roomId>`）。
3. **3D 物品图鉴与一键摆放（`js/catalog_ui.js` + `js/furniture_decoupler.js`）**
   - 顶部/侧栏新增 `📖 图鉴` 入口，支持 39+ 家具与猫咪资产的 3D 实时旋转预览、自动适配镜头距离、碰撞盒线框切换以及一键摆放到当前房间。
4. **全房 0.4m 贴地网格与自定义摆放增强（`js/decor_system.js`）**
   - 装修模式下展示覆盖全房地板与地毯起伏的 0.4m 贴合网格，支持空布局 `[]` 持久化，确保清空房间后切换场景或刷新不会回弹。

---

## 二、v10.1.1 关键 Bug 修复

1. **修复上游 `1a229bc` 切房黑屏/卡死 Bug（`js/main.js`）**
   - 上游 `switchToRoom` 在正常成功路径漏写了 `isRoomBusy = false`，导致切房后主渲染循环冻结。已在成功分支与异常分支完整复位。
2. **修复卧室2（AT）解耦后墙体全白 Bug（`js/original_glb_splitter.js`）**
   - 原合并同材质桶时对 `hasUv` 使用了逻辑与（`&&`），只要同一材质桶内混入一个无 UV 窗框网格就会把整面墙的 UV 清空导致白墙。现已改为逻辑或（`||`），对缺失 UV 的子网补零占位，完整保留墙体与家具贴图。
3. **修复解耦家具拖不动、切房回来位置才突变 Bug（`js/decor_system.js`）**
   - 将碰撞检测 `isPlacementValid` 从过大的外接圆半径（`Math.max(hx, hz)`）升级为精确的 **OBB 有向包围盒投影检测**（软容差系数 `0.72` / `0.82`），解除紧密相邻家具互锁导致的拖不动问题。
   - 拖拽与旋转实时调用 `updateMatrixWorld(true)`，并在 `snapshotLayout` 中持久化 `exact: true` 与 `_nativeWorldScale` 原始比例，消除切房返回后的位置/缩放漂移。
4. **修复解耦后猫咪无法放到家具上趴卧 Bug（`js/hpa_pathfinder.js` + `js/decor_system.js`）**
   - 在寻路与落点射线检测中新增 `dynamicPerchMeshes` 通道，在 `syncObstacles` 中自动注册 `getPickableMeshes()`，并同步接入 `raycastPerchSurface` 与 `samplePerchAt`，使猫咪可正常跳上或放置在解耦/新摆放的家具表面。

---

## 三、变更文件清单

- **新增文件（4 个）**：
  - `js/original_glb_splitter.js`
  - `js/room_renovation.js`
  - `js/furniture_decoupler.js`
  - `js/catalog_ui.js`
- **修改文件（5 个）**：
  - `index.html`
  - `css/styles.css`
  - `js/main.js`
  - `js/decor_system.js`
  - `js/hpa_pathfinder.js`
- **说明文档**：
  - `UPDATE_LOG_v10.1.1.md`（本文件）
  - `GIT_COMMIT_HANDOFF.md`（Git 提交命令与双包说明）
