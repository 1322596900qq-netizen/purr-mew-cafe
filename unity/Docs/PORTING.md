# 呼噜喵语馆（Purr Mew Cafe）Web → Unity/Tuanjie 1:1 移植说明（PORTING.md）

> 引擎版本：Tuanjie `2022.3.62t16`（Unity 2022.3 LTS 内核）  
> 目标平台：Android ARM64（IL2CPP，API 24+，APK Signature Scheme v2）  
> 分支：`perf/unity-port`  
> 产物：`unity/Build/Android/PurrMewCafe.apk`（125.11 MB，gitignored，不入库）

---

## 1. Web JS → Unity C# 模块完整映射表

| Web 原模块 (`web/js/`) | Unity C# 模块 (`unity/Assets/Scripts/` & `Editor/`) | 核心职责与任务 1/2 修复承接 |
|---|---|---|
| `main.js`（启动、质量档位、总控） | `GameManager.cs`、`QualityManager.cs`、`PurrMewHud.cs`、`OrbitCameraTouch.cs` | 封面→耳机提示→首房启动流；低/中/高三档画质 + 120 帧 P95/FPS/内存采样；触摸旋转/双指缩放/长按拎猫/点击摸头与踢球 |
| `main.js`（猫咪 AI 调度、互动、跳跃） | `CatAiCoordinator.cs` | **完整承接任务 2 修复**：统一 `IsCatFree`/`IsCatBusy` 仲裁、设施单槽位原子抢占 + 2.5s 退避、全异步阶段硬超时（approach 11.5s / stall 3.2s / enter 2s / jump 4.5s / exit 1.5s）、高台急需如厕/饥饿下跳、统一 `ResetAllCatAI()` |
| `rigged_cat_controller.js` | `RiggedCatController.cs` | 22 骨骼动画、4 姿态混合形、睁/闭眼贴图切换、12,000 丝绒绒毛 LOD、5 维需求（心情/馋意/便意/困意/玩心）、悬浮表情气泡 |
| `cat_personality.js` | `CatPersonality.cs` | 原样保留四猫中文性格档案（七七 INFJ / 奶油 ISTP / coco ISFP / 麻薯 ENTP）、需求增长速率与评级文案 |
| `cat_audio.js` | `CatAudioManager.cs`、`CatAudioSynth.cs` | **完整承接任务 1 修复**：预分配 AudioSource 池（并发上限猫叫 2 / SFX 4），coco 专属 `coco1.wav`，其余三猫轮询 `meow1..4.wav` |
| `music_manager.js` | `MusicManager.cs` | 三独立歌单（猫咖日常 4 首 / 圣诞小屋 3 首 / 告别回忆 2 首）、2s 淡入淡出、1.5s 曲间留白、3s 相册交叉淡化、4.5s 回封面渐弱、三路音量 `PlayerPrefs` 持久化 |
| `room_manager.js` + `rooms_top4.js` + `rooms_extra.js` + `sooah_room.js` + `sakura_room.js` + `christmas_room.js` + `xmas_duplex_room.js` | `RoomDefinitions.cs`、`RoomManager.cs`、`RoomRuntimeController.cs`、`Editor/PurrMewRoomBuilder.cs`、`Shaders/PurrMewBakedDayNight.shader` | 11 套房间全量预装配为 `Resources/Rooms/<id>.prefab`；RH glTF → LH Unity 坐标转换；**承接任务 1 LRU 淘汰**（移动端缓存上限 1 房，切房即 `Destroy` + `Resources.UnloadUnusedAssets()`）；烘焙日夜插值与 3 通道 Lightmap 着色器 |
| `hpa_pathfinder.js` | `HpaPathfinder.cs` | 0.35m 网格 A*（零 GC 复用缓冲）、Physics 高度采样、高台落点采样、装修变动实时重烘焙 |
| `collision_system.js` | `CatCollision.cs` | 2D 有向胶囊体 PBD 碰撞分离，内置任务 2 防抖动死区 `0.014 * minSr` |
| `decor_system.js` | `DecorSystem.cs`、`DecorMeshBuilder.cs` | 全部 23 件物品（含 6 件新绿植与 3 件新家具）、0.1m 吸附、旋转/移动/删除/撤销/JSON 存档；**承接任务 1 静态合批**（每件 1 个顶点色 Mesh = 1 DrawCall）与删除时显式 `Destroy(runtimeMesh)` |
| `toy_ball.js` | `ToyBallSystem.cs` | 沙滩球物理弹跳 + **承接任务 2 修复**：真实距离判拍、2.2s 防死追、8.5s 硬超时、墙角不可达放弃、`ReleaseCat` & `ResetState` |
| `photo_album_data.js` | `PhotoAlbumData.cs`、`Resources/Data/memories_manifest.json`、`StreamingAssets/Memories/` | 原样保留全部 **188 张回忆 JPG** 与 **157 条 `MEMORY_NOTES` 留言覆盖（含留白 `""`）**；按需加载（兼容 Android `jar:file://`）+ 16 纹理 LRU 淘汰 |
| `photo_wall_system.js` | `PhotoWallSystem.cs` | 3D 挂墙 10 格拍立得 + 2D 分页网格与全屏等比灯箱；切房销毁材质释放显存 |
| `snapshot_album.js` | `SnapshotAlbum.cs` | 相机 PNG 拍照写入 `persistentDataPath/Snapshots/`（上限 100 张），支持一键贴到告别后空白照片墙 |
| `farewell_flow.js` | `FarewellFlow.cs`、`CoverScreen.cs` | 完整中文告别文案、分支 A/B、60 条点击挽留标签与取消按钮渐亮、5 阶段进度条、行李箱尾声图、删除麻薯并切至无麻薯封面、`persistentDataPath/farewell_state.json` 持久化 |
| `cat_outfit_system.js` | `CatOutfitCatalog.cs`、`CatOutfitSystem.cs` | 31 套猫咪换装 + 摸头快速晃动眩晕彩蛋 |
| 资源导出与导入管线 | `Tools/export_web_assets.mjs`、`Tools/convert_webp_for_unity.py`、`Editor/PurrMewGlbImporter.cs`、`Editor/PurrMewAssetPostprocessor.cs` | Web 资产自动导出、>8MB GLB 透明 `.glbgz` 压缩（全库单文件 ≤ 7.98 MB < 10 MB）、WebP 自动转原生 JPG/PNG、Android ASTC 6x6 贴图与 ADPCM/Vorbis 音频自动化配置 |

---

## 2. 已迁移功能清单与内容完整性核对

- **4 只高模骨骼猫**：七七 / 奶油 / coco / 麻薯（21,006 顶点、22 骨骼、4 混合形、12,000 丝绒绒毛、睁/闭眼贴图）—— 完整保留
- **11 套 3D 房间**：圣诞双层小屋 (`xmas_duplex`)、圣诞复式小屋 (`christmas`)、樱花庭院 (`sakura`)、Bruno 赛博暖光房 (`bruno`)、AT 暖木互动卧室 (`at`)、Sooah 粉紫治愈书房 (`sooah`)、Ivan 紫夜代码屋 (`ivan`)、Anuj 暖橘治愈屋 (`anuj`)、GPT-6 软陶治愈屋 (`gpt6`)、阳光公寓客厅 (`apt_living`)、阳光公寓厨房 (`apt_kitchen`) —— 11/11 Prefab 预装配完成
- **回忆相册与留言**：`188/188` 回忆 JPG 打包至 APK `assets/Memories/`；`157` 条 `MEMORY_NOTES` 原样保留（含故意留白 `""` 与首条 `"还记得吗？这是我们第一次吃烤肉呢"`），零改写、零翻译
- **音频资产**：`5/5` 真实猫叫 WAV（`coco1` + `meow1..4`）+ `9/9` 真实 BGM MP3（3 歌单）
- **封面与告别仪式**：4 张方向/状态封面、`戴上耳机体验更佳` 提示、60 条中文挽留标签、`farewell_suitcase.png` 尾声图、拍照相册贴墙提示
- **换装与装修**：31 套服装（含 `"none"` 共 32 项）+ 23 件装修目录（含 6 件新植物、3 件新家具，单件 1 DrawCall）

---

## 3. 已知 Web ↔ Unity 差异说明

1. **资源加载方式**：Web 版运行时解压 base64+gzip GLB 与 WebP；Unity 版在编辑器构建期预先将 38 张外部 WebP 与 2 个 GLB 内嵌的 46 张 WebP 转为原生 JPG/PNG，并将 11 套房间预装配为 Prefab + Android ASTC 6x6 硬件压缩贴图，消除移动端首次进房解析卡顿。
2. **Shader 与光照**：Web 版使用 Three.js `ShaderMaterial` + `MeshStandardMaterial`；Unity 版使用自定义 `PurrMew/BakedDayNight`、`PurrMew/PBRVertexColor`、`PurrMew/PBRGlass`，并主动从 `AlwaysIncludedShaders` 中移除 Built-in `Standard`（避免 49,152 无用变体膨胀 APK 与首帧编译卡顿）。
3. **UI 渲染方式**：Unity 版采用 SafeArea 适配的自适应缩放中文 IMGUI（动态加载系统 CJK 字体 `Noto Sans CJK SC / PingFang SC / YaHei`），所有面板、灯箱、告别流与调试浮窗均针对竖屏与横屏手机触控做了尺寸与防穿透处理。
4. **存档位置**：Web 版使用 `localStorage` + `IndexedDB`；Unity Android 版统一使用 `Application.persistentDataPath`（`decor_<room>.json`、`farewell_state.json`、`user_album_v1.json`、`Snapshots/`）与 `PlayerPrefs`（音量与画质档位）。

---

## 4. Unity 6 场景自动化与 Profiler 性能基线

数据来源：`unity/Docs/unity_verify_report.json`（Tuanjie `2022.3.62t16` batchmode 实跑 `PurrMewVerificationTest.RunMatrix`）：

| 场景 | 校验内容 | 结果 | 耗时 | 实测指标 |
|---|---|---|---|---|
| **A** | 11 房 Prefab + 4 高模骨骼猫与贴图校验 | **PASS** | 754.5 ms | `rooms=11/11 (meshes=1698)`, `riggedCats=4/4` |
| **B** | 4 猫 AI 调度与玩具球 60s（1,200 tick）回归 | **PASS** | 411.8 ms | `completed=4 (eat=1, lit=1, slp=1, ply=1)`, `oob=0`, `nan=0`, `timeouts=0`（单步 0.34 ms） |
| **C** | 11 房双轮连续切房（22 次）+ LRU 缓存上限 | **PASS** | 4,630.6 ms | `switches=22`, `maxCached=2 (limit=2)`（移动端自动降至 1） |
| **D** | 188 回忆 + 157 原样留言 + 20 次翻页 LRU | **PASS** | 3,169.0 ms | `manifest=188/188`, `filesOnDisk=188/188`, `firstNoteOk=True`, `emptyPreserved=2`, `texLRU=16/16` |
| **E** | 装修 9 件新绿植/家具 × 20 轮增删 & 1-DC 合批 | **PASS** | 728.9 ms | `ops=360`, `meshFiltersPerItem=1` (1 DrawCall/件), `finalItems=4==base(4)` |
| **F** | 音频资产/并发上限 + 31 换装 + 60 告别挽留标签 | **PASS** | 10.7 ms | `audio=14/14`, `covers=4/4`, `suitcase=True`, `farewellA2Tags=60`, `outfits=32 (none+31)` |

- **托管堆内存（GC Managed Heap）**：测试前 `10.22 MB` → 全 6 场景压测并回收后 **`8.31 MB`**（零托管泄漏）。
- **Android 移动端运行预期**：默认中画质（`ScalableBuffer 0.92×`、Fur LOD `0.72×`、单房 LRU 缓存上限 `1`、相册纹理 LRU `16`、ASTC 6x6 显存压缩、单装修件 1 DC）。

---

## 5. Android APK 构建与验收记录

- **一键构建脚本**：`unity/script/build_android.bat`（执行 `BuildScripts.BuildAndroid`）
- **APK 产物路径**：`D:\gitcode\purr-mew-cafe\unity\Build\Android\PurrMewCafe.apk`
- **包体规格**：
  - 大小：**125.11 MB**（LZ4 压缩，构建 0 Errors，耗时 422.0s）
  - 包名：`com.purrmew.cafe`，应用名：`呼噜喵语馆`，版本：`1.0.0` (versionCode `100`)
  - 架构：`arm64-v8a`（IL2CPP，`libil2cpp.so` 11.09 MB + `libtuanjie.so` 33.35 MB + `libmain.so` 0.21 MB + `classes.dex`）
  - 最低系统：Android 7.0 (API 24)，目标版本：Auto，支持竖屏/横屏自动旋转
  - 内置资源：`assets/Memories/` 完整包含 **188 张回忆 JPG**（9.97 MB）；`assets/bin/Data/` 包含 11 房 Prefab、4 只高模骨骼猫与 14 份真实音频（102.56 MB）
  - 签名校验：`apksigner verify --verbose` 返回 **`Verifies`**（APK Signature Scheme v2: `true`，1 signer），可直接 `adb install -r PurrMewCafe.apk` 或拷贝至 Android 手机安装。
