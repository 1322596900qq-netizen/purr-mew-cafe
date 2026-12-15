# Purr-Mew Cafe v10.2.0 协同合并更新日志

- **上游基线**: `dev` 分支 `9277938`（v10.1.1：原版 GLB 无损解耦 + 全物品拆除装修 + 3D 物品图鉴 + AT UV / OBB 拖拽 / 家具趴卧修复）
- **合并版本**: **v10.2.0**（完整保留 v10.1.1 全部功能 + 合并 47 图挂墙互动相册集与全 6 房墙面/第三方照片清理修复）
- **未改动红线**: `js/cat_mesh_data.js`（21,006 顶点与三角索引 100% 原样保留）；`js/original_glb_splitter.js`、`js/room_renovation.js`、`js/catalog_ui.js`、`js/hpa_pathfinder.js` 全部原样保留。

---

## 本次合并新增与修复内容

1. **47 图挂墙互动相册集模块化落地（`js/photo_album_data.js` + `js/photo_wall_system.js`）**
   - 独立封装离线相册数据层（IndexedDB 持久化、多图批量压缩导入、单张替换、每张照片独立标题/日期/背面手写寄语）。
   - 3D 挂墙实木相框 + 软木底板 + 黄铜画灯 + 6 排 47 张可独立 3D 翻转拍立得卡片。
   - 轻点墙上相册自动平滑推镜至垂直全墙视角；轻点单张照片放大并翻转查看/编辑背面文字；全 6 房默认毫米级紧贴墙体悬挂，不阻塞地面碰撞与猫爬架/解耦家具趴卧。
2. **AT 卧室第三方真人照片物理清理与红墙无痕修复（`js/assets/pack_at.js` + `js/rooms_top4.js`）**
   - 从 `js/assets/pack_at.js` 物理删除 4 张第三方真人照片贴图（`boardDay` / `boardNight` / `frameDay` / `frameNight`，共减少 `381.6 KB` 源码 / 约 `246 KB` ZIP 体积）。
   - 隐藏原书架相框与红墙挂绳/拍立得网格，剔除 `roomFurniture` 中的黑色照片板边框，并以昼夜联动的羽化红墙补丁无痕遮盖墙面烘焙贴图残留暗影与橙色背光，兼容 `OriginalGLBSplitter` 无损解耦。
3. **GPT-6 软陶书房双墙无缝延伸（`js/rooms_top4.js`）**
   - 左窗墙（+Z）与后书桌墙（+X）及顶线、踢脚线无缝延伸至扩容地板边缘，47 图相册墙紧贴左窗墙右侧悬挂。
4. **公寓客厅墙面遮挡修复（`js/rooms_top4.js` + `js/decor_system.js`）**
   - 剔除原红色相框并隐藏残留浅桃色背板 `living_living_root_clay`，相册墙高度避开下方补光灯，正面浏览无遮挡。
