# Purr Mew Cafe Web 版性能与假死/崩退诊断及优化报告

> 覆盖分支：`perf/unity-port`  
> 评测工具：`web/tools/perf_monitor.js`、`web/tools/run_matrix.mjs`  
> 原始基线与复测 JSON：`web/tools/results/`（`baseline_mobile.json`、`baseline_e_del.json`、`baseline_audio_muted.json`、`baseline_standalone.json`、`after_mobile_medium.json`、`after_mobile_low.json`、`after_d_3dwall.json`、`after_standalone.json`）

---

## 一、测试环境与复现命令

- **运行时**：Windows + Node.js v22 + 无头 Chrome (CDP)，移动端视口模拟 `390×844`、`DPR=2`、`mobile=true`。
- **可复现命令**：
  ```bash
  # 移动中画质全矩阵（A~F + 音频专项）
  node web/tools/run_matrix.mjs --label=after_mobile_medium --mobile --quality=medium --scenarios=A,B,C,D,E,F,AUDIO

  # 移动低画质专项（A/C/E）
  node web/tools/run_matrix.mjs --label=after_mobile_low --mobile --quality=low --scenarios=A,C,E

  # 85MB 单文件离线版专项（A/D/AUDIO）
  node web/tools/run_matrix.mjs --label=after_standalone --mobile --quality=medium --file=index_standalone.html --scenarios=A,D,AUDIO

  # 音频隔离对照（关闭猫叫）
  node web/tools/run_matrix.mjs --label=baseline_audio_muted --mobile --mute=meow --scenarios=AUDIO
  ```
- **实时观测参数**：页面支持 `?speed=1|5|20|100`（时间倍速）、`?mute=meow|bgm|all`（音频隔离）、`?quality=low|medium|high`（画质档位）、`?seed=2026`（可复现 PRNG）、`?perf=1`（实时性能浮层）。

---

## 二、核心故障与性能瓶颈定位（症状 → 证据 → 根因 → 修复）

### 根因 #1（P0 · 致命假死）：猫叫触发未定义变量异常 + HTMLAudioElement 并发/解码卡顿

- **症状**：运行游戏几秒至十几秒内（猫起跳、拍球、进食、呼唤或抓挠时），3D 画面突然完全卡死不动，且多次猫叫出现明显主线程顿卡与音画卡住。
- **证据**：
  - 未修复基线 `baseline_mobile.json` 中：
    - 场景 A（空跑 10 分钟）：**`HANG=1`（`render_loop_frozen` > 2s）**，页面未捕获异常 **`PageExc=2135`**；
    - 场景 B（四猫 + 追球 5 分钟）：**`HANG=1`**，**`PageExc=2127`**；
    - 场景 AUDIO（连播 40 次猫叫 + `cat.playMeow()`）：**`HANG=1`**，**`PageExc=320`**，`LongTask=351ms`，创建 5 个 `<audio>` 实例且并发达 5 路。
  - 异常堆栈直指：`ReferenceError: meowKey is not defined at Object.playMeow (rigged_cat_controller.js:184)`。
  - `?mute=meow` 对照（`baseline_audio_muted.json`）：关闭真实猫叫 wav 播放后，AUDIO 场景最大 LongTask 从 **351ms 降至 267ms**（缩短 **84ms**），且 `maxConcurrentHtmlPlaying` 从 5 降至 1（但未修 `meowKey` 前仍因 `ReferenceError` 抛错 319 次）。
- **根因**：
  1. `web/js/rigged_cat_controller.js` 原第 182–188 行将 `function playMeow()` 定义在模块顶层而非 `createRiggedCat()` 闭包内，导致其引用了不存在于外层作用域的局部变量 `meowKey`（声明于第 282 行）。当猫起跳（`main.js:2399`）或撞球（`toy_ball.js:470`）调用 `c.playMeow()` 时直接抛出 `ReferenceError`，打断 `stepSimulation()` —— `j.phase` 永远无法推进，随后每一帧都在 `renderer.render()` 之前抛错，**造成 3D 视口永久假死**。
  2. `CatAudio.playMeow` 原实现复用全局 `HTMLAudioElement` 池并直接调用 `el.play()`；高并发下存在 `el.onended` 竞态导致 `meowBusy` 泄漏、移动端每次 `play()` 重复触发媒体管线/解码 stall（+84ms）；同时每次 `playPurr/playScratch` 都重新创建 `scratchNoiseBuffer`。
  3. `rigged_cat_controller.js` 存在重复 `else if (newMode === 'pet')` 死分支，导致 `playPurr()` 和 `spawnHeart()` 从未执行。
- **修复**：
  - 将 `playMeow()` 移入 `createRiggedCat()` 内部正确绑定该猫 `meowKey`（保留 coco 独占 `coco1.wav`，其余三猫轮播 `meow1..4.wav` 的业务规则不变）；在 `main.js` 的 `animate()` 单步循环加入错误隔离兜底防止异常拖死渲染循环。
  - 在 `web/js/rigged_cat_controller.js` 重构 `CatAudio`：改用单一共享 `AudioContext` + **预解码 `AudioBuffer` 缓存** + 轻量 `AudioBufferSourceNode` 池，严格执行并发策略（同猫防重入 + 全局猫叫并发 ≤ 2 + 合成音效并发 ≤ 4，超额静默丢弃），同步兼容 HTTP 资源与单文件 `data:audio/wav;base64,...`，复用单份 `scratchNoiseBuffer`，`AudioContext` 未解锁时不堆积节点；`music_manager.js` 共享同一 `AudioContext` 并尊重 `?mute=bgm|all`。
  - 修复 `setMode('pet')` 重复分支；将 `spawnHeart()` 与 `spawnZzz()` 改为共享单例 `CanvasTexture`，消除粒子贴图泄漏。

---

### 根因 #2（P0 · 显存/内存单调泄漏）：切房无限缓存 + 装修增删零释放 + 9 件新家具/植物未合批

- **症状**：连续切换 11 个房间后 WebGL Textures/Geometries 单调飙升、移动端易触发 OOM/WebGL Context Lost；在装修抽屉里反复放置 9 件新植物/家具后，DrawCall 飙升至近万、帧率暴跌至 21 FPS，即使全部删除，显存几何体也不回收。
- **证据**：
  - 场景 C 基线（`baseline_mobile.json`）：切完 11 房后 `Tex=207`、`Geo=2207`（无回落，单调递增），`PeakMem=489.26MB`，`LongTask=27 (max 1937ms)`。
  - 场景 E 基线（`baseline_mobile.json` 仅添加 180 件）：**`FPS=21.2`**，**`P95=97.2ms`**，**`RenP95=89.4ms`**，**`DC=9246`**，**`Geo=9718`**，`LongTask=218`。
  - 场景 E 删除对照（`baseline_e_del.json` 增 180 + 删 180）：删空所有物品后 **`Geo` 仍永久停留在 `9943`**（初始仅 290，净泄漏 **9,653 个 BufferGeometry**）。
- **根因**：
  1. `web/js/room_manager.js` 的 `roomCache` 无上限且从未调用已写好的 `disposeObject3D()`，11 套房间的 GLB 几何体与 2K 烘焙贴图全部常驻显存。
  2. `web/js/decor_system.js` 的 9 件新增植物与家具由大量独立小 Mesh 拼装（如 `plant_succulent` 单件 93 个 Mesh、`plant_osmanthus` 单件 88 个 Mesh），每件产生 40–93 次 DrawCall；且 `deleteSelected()` / `clearAllItems()` / `loadLayout()` 仅做 `scene.remove(it.group)` 而从未释放几何体/材质/相册墙纹理。
- **修复**：
  - `web/js/room_manager.js`：引入 LRU 房间缓存（移动/中低画质 `maxCachedRooms = 1`，桌面高画质 `2`），淘汰旧房时从 `scene` 移除并递归 `disposeObject3D`（含 `rootGroup`/`floorPlane`/`_cleanShell`），`christmas_loft_room.js` 共享程序化贴图加 `userData.shared = true` 防误释。
  - `web/js/decor_system.js`：实现 `mergeStaticOpaqueGroup()`，将所有静态不透明程序化家具/植物按顶点色合并为 **1 个单一 DrawCall**（`plant_succulent` 93 DC → **1 DC**，`plant_osmanthus` 88 DC → **1 DC**），并立即 dispose 中间临时几何体与材质；在 `deleteSelected()`、`clearAllItems()`、`loadLayout()` 统一调用 `disposeDecorItem()` 释放 GPU 资源及 `photoWallCtrl.dispose()`。

---

### 根因 #3（P1 · 85MB 单文件图库/相册墙主线程阻塞）：188 张 Base64 同步解码 + 全尺寸 Canvas Blur

- **症状**：在 85MB 单文件版（`index_standalone.html`）打开相册总览或快速翻动 3D 相册墙时，出现超过 1.3 秒的明显卡顿掉帧。
- **证据**：
  - `baseline_standalone.json` 场景 D：**`LongTask max = 1388ms`**（打开 188 张内嵌 JPEG 相册弹窗时同步插入全部 `<img>` 并触发同步解码）。
  - `web/js/photo_wall_system.js` 每次绘制 768×1056 拍立得卡片均执行 `ctx.filter = 'blur(16px)'` 软件高斯模糊，且图片缓存无上限、切房不释放。
- **修复**：
  - `web/js/main.js`：`refreshSnapAlbumModal()` 改为每帧 18 张的 `requestAnimationFrame` 分批挂载 + `img.decoding = 'async'` + 版本号防并发重渲染；`standalone` 场景 D 最大 LongTask 从 **1388ms 降至 65ms**（下降 **95.3%**）。
  - `web/js/photo_wall_system.js`：用 24×32 极小离屏缩放画布替代 `ctx.filter = 'blur(16px)'`；增加图片解码并发队列（`MAX_CONCURRENT_DECODES = 2`）与缩放缩略图 LRU（上限 16 张、最大边 512px，解码完立即释放原始大图 `Image`）；复用卡片前表面 Canvas/Texture；限制聚焦放大倍数（高画质 1.5×、中低画质 1.0×）；补全 `ctrl.dispose()` 显式清空离屏画布与纹理。

---

### 根因 #4（P1 · WebGL 渲染管线与每帧 CPU/DOM 开销）

- **症状**：手机端开启 `preserveDrawingBuffer: true` 破坏双缓冲 tile 优化；阴影每帧全量重绘且视锥固定过宽；四只猫各 12,000 根毛簇远景仍全量提交（48,000 簇）；气泡/抚摸手每帧改写 CSS `left/top` 引发 Layout Reflow。
- **修复**：
  - `web/js/main.js`：关闭 `preserveDrawingBuffer: false`（拍照路径已在 `toDataURL` 前同步 `renderer.render(scene, camera)`，功能完全无损）；新增三档画质体系（`high` / `medium` / `low`，顶部新增 `#btn-quality` 切换按钮并持久化）：
    - `low`：DPR ≤ 1.0，关闭实时阴影，毛簇 LOD 上限 45%；
    - `medium`（移动端默认）：DPR ≤ 1.25，阴影每 4 帧刷新（切房/装修立即刷新），毛簇 LOD 按距离/档位动态裁减；
    - `high`（桌面默认）：DPR ≤ 1.5，阴影每 2 帧刷新，毛簇 LOD 满载。
    - 阴影相机视锥随房间 `room.bounds` 自适应收紧。
  - `web/js/rigged_cat_controller.js`：初始化时对 12,000 根毛簇索引做确定性 Fisher-Yates 洗牌，运行时按相机距离和画质档位通过 `furGeo.setDrawRange(0, count * 3)` 零开销均匀抽稀，远景不出现斑秃且三角面线性下降。
  - `web/js/main.js`：`updateCatBubbles` 与 `updatePetHand` 改用 `transform: translate3d(...)` + 整数像素脏检测消除每帧布局回流；`updateMoodHUD` 节流至 10Hz；`toy_ball.js` 复用 scratch 向量/平面消除每帧 GC，进度环弧度量化为 24 档减少 `RingGeometry` 重建。

---

## 三、修复前后全矩阵对比数据

### 3.1 移动端（`390×844` DPR=2）标准版对比（`index.html`）

| 场景 | 指标 | 修复前（基线） | 修复后（移动中画质 `medium`） | 修复后（移动低画质 `low`） | 变化 / 结论 |
|---|---|---:|---:|---:|---|
| **A. 静止空跑 10 分钟 (20×)** | HANG / PageExc | **1 / 2135** | **0 / 0** | **0 / 0** | 假死与异常完全清零 |
| | FPS / P95 / RenP95 | 142.7* / 7.1ms / 4.4ms | **143.7 / 7.0ms / 3.3ms** | **139.9 / 7.0ms / 2.2ms** | 渲染耗时 -25% ~ -50% |
| | Mem(cur/peak) | 159.9 / 192.0 MB | **150.9 / 200.4 MB**（稳定收敛） | **155.7 / 195.0 MB** | 内存曲线稳定无增长 |
| | WebGL (DC / Tex / Geo) | 160 / 21 / 237 | **161 / 23 / 226** | **156 / 22 / 155** | 零泄漏；低画质 Geo -35% |
| **B. 四猫+球交互 5 分钟 (10×)** | HANG / PageExc | **1 / 2127** | **0 / 0** | — | 假死与异常完全清零 |
| | FPS / P95 / RenP95 | 142.7* / 7.1ms / 4.0ms | **143.7 / 7.0ms / 3.5ms** | — | 达标 (< 33ms) |
| | Audio (HTML / WebAudio) | 5 HTML (并发 5) / 0 WA | **0 HTML / 46 WA (丢弃 93 并发)** | — | 零 `<audio>` 并发阻塞 |
| **C. 连续切换全部 11 个房间** | HANG / PageExc | 0 / **46** | **0 / 0** | **0 / 0** | 切房 0 异常 |
| | FPS / P95 / RenP95 | 88.8 / 13.9ms / 7.3ms | **90.8 / 8.3ms / 5.0ms** | **102.0 / 7.1ms / 3.2ms** | P95 -40% ~ -49% |
| | 结束 Tex / Geo | **207 / 2207**（单调涨） | **39 / 116**（max 65 / 644） | **38 / 115**（max 65 / 397） | 显存纹理 **-81%**，几何体 **-95%** |
| **D. 3D 相册墙 20 页 + 30 大图 + 10 拍照** | HANG / PageExc | 0 / **1** | **0 / 0** (`after_d_3dwall`) | — | 全流程 0 异常 |
| | FPS / P95 / RenP95 | 138.9 / 7.1ms / 2.1ms | **133.3 / 7.1ms / 2.1ms** | — | 极速流畅，LongTask 70ms |
| | PeakMem / Tex / Geo | 189.1 MB / 24 / 287 | **183.5 MB / 27 / 77** | — | 贴图收敛在 LRU 上限内 |
| **E. 9 件新家具/植物×20 次增删** | 添加峰值 DC | **9246**（不删）/ 182（即删） | **95**（单件仅 1 DC） | **131** | 合批降低 DrawCall **98.9%** |
| | 删空后残余 Geo | **9943**（净泄漏 +9653） | **87**（全程平直线，0 泄漏） | **83**（0 泄漏） | 几何体泄漏 **-99.1%** |
| | FPS / P95 | 21.2 / 97.2ms（满摆） | **75.7 / 34.6ms** | **77.5 / 27.8ms** | 满足移动预算（低画质 < 50ms） |
| **F. 告别流程 + 切歌** | HANG / PageExc / LongTask | 0 / 0 / 0 | **0 / 0 / 0** | — | FPS 114.3, P95 7.1ms |
| **AUDIO. 高频连播 40 次猫叫** | HANG / PageExc | **1 / 320** | **0 / 0** | — | `cat.playMeow()` 零报错 |
| | 音频引擎 | 5 HTML (并发 5) | **0 HTML / 5 预解码 Buffer (≤13ms)** | — | 8 路播出 / 32 路限流丢弃 |

> 注：基线场景 A/B 的“FPS 142.7”是因为异常发生在 `renderer.render()` 之前导致页面空跑 rAF 而实际 3D 视口已完全冻屏（由 Watchdog `render_loop_frozen` 捕获 `HANG=1`）。

### 3.2 85MB 单文件离线版对比（`index_standalone.html`，移动端 `medium`）

| 场景 | 指标 | 修复前 (`baseline_standalone`) | 修复后 (`after_standalone`) | 改善幅度 |
|---|---|---:|---:|---|
| **A. 空跑 10 分钟** | PageExc / PeakMem / RenP95 | 1 / 264.84 MB / 3.8ms | **0 / 229.85 MB / 2.8ms** | 峰值内存 **-35 MB**，渲染 **-26%** |
| **D. 相册 20 页 + 30 大图 + 10 拍照** | PageExc / **LongTask Max** | **333 / 1388ms** | **0 / 65ms** | 最大卡顿 **-95.3%** |
| | FPS / P95 / RenP95 | 123.2 / 7.1ms / 2.2ms | **128.9 / 13.9ms / 1.8ms** | 188 图分批异步解码无顿卡 |
| **AUDIO. 猫叫压测** | PageExc / HTMLAudio | **322 / 5** | **0 / 0**（WebAudio 预解码） | 彻底消除假死与异常 |

---

## 四、按收益排序的优化项清单

1. **修复 `playMeow()` 作用域错误 + 重构 WebAudio 预解码缓冲池**（收益：消除 100% 假死与数千次未捕获异常、主线程猫叫解码卡顿归零）
2. **房间 LRU 缓存 + 递归 `disposeObject3D`**（收益：11 房切换后显存纹理 `-81%`、几何体 `-95%`，根治切房 OOM）
3. **9 件新家具/植物静态合批 + 增删显存回收**（收益：峰值 DrawCall `9246 → 95`，增删 180 次后 Geo `9943 → 87`）
4. **单文件相册 188 图分批异步渲染 + PhotoWall 缩略图 LRU/快速模糊**（收益：单文件图库 LongTask `1388ms → 65ms`）
5. **三档画质 + `preserveDrawingBuffer: false` + 阴影节流 + 12,000 毛簇均匀 LOD + DOM Transform 合成**（收益：移动端低画质渲染耗时降低 33%–50%，场景 E 低画质 P95 `27.8ms`）

---

## 五、85MB 单文件版（`index_standalone.html`）移动端峰值内存拆解与降级方案

### 5.1 体积与内存占用估算

`web/index_standalone.html` 实测总大小 **85.17 MB**，内部资源构成与浏览器解包时的内存放大倍数如下：

| 组成部分 | 磁盘原始大小 | 单文件 Base64 膨胀后 | 浏览器解析/运行态峰值内存估算 |
|---|---:|---:|---|
| 11 套房间资源包 (`web/js/assets/pack_*.js`) | 45.91 MB（已含 gzip+b64） | 45.91 MB | **~110–160 MB**（JS 源码字符串 + 切房时 `atob` + `DecompressionStream` 瞬时 ArrayBuffer） |
| 188 张回忆照片 + 封面 (`web/memories/`, 207 图) | 24.37 MB | ~32.5 MB | **~45–65 MB**（JS DataURL 字符串驻留；若同步解码全部 188 张 RGBA Bitmap 曾瞬时飙升 **+180 MB**，已通过分批 + LRU≤16 限制在 **< 16 MB**） |
| 9 首 BGM + 5 份猫叫 (`web/audio/`) | 13.31 MB | 内嵌/外链 | **~15–25 MB**（猫叫 5 份 PCM 解码仅 ~1.6 MB；BGM 仅活跃曲目流式解码） |
| 4 只高模猫网格/毛簇/贴图 + 业务逻辑 JS | 4.90 MB | 4.90 MB | **~35–45 MB**（4×21k 顶点 + 4×12k 毛簇顶点缓冲 + 骨骼与物理状态） |
| WebGL 帧缓冲 + 当前房间 GPU 纹理/几何体 | — | — | **~40–70 MB**（LRU=1 仅保留 1 套房间显存；修复前 11 房同时驻留可达 **350–500 MB**） |
| **合计（修复后移动中/低画质）** | **85.17 MB** | **85.17 MB** | **常态 220–285 MB，连续切 11 房瞬时峰值 ~460–490 MB（GC 后回落至 ~360 MB）** |

> 对比实测：`after_standalone.json` 中场景 A 常态 `221.88 MB`（峰值 `229.85 MB`）、场景 D 峰值 `283.82 MB`，与理论估算高度一致。

### 5.2 移动端低内存设备（2–4GB RAM / 微信内置 WebView / iOS Safari）降级方案

1. **已落地降级**：
   - 自动检测移动视口默认启用 `medium`（LRU=1、DPR≤1.25、阴影 1/4 帧率、相册缩略图 ≤512px 且 LRU≤16）；用户可一键切换 `low`（关阴影、DPR≤1.0、毛簇 45%）。
   - 相册弹窗分批异步解码，避免 188 张图同时解码爆内存。
2. **单文件版局限与建议**：
   - 85MB 单文件因全部 `pack_*.js` 与 `memories_data.js` 位于同一 HTML 内，V8/JSC 首次解析即需 ~120MB 字符串常驻内存，在 iOS Safari（单 Tab 内存红线 ~400–600MB）快速切遍 11 房仍可能逼近红线。
   - **推荐分发策略**：Web 线上/PWA 环境优先使用拆分按需加载版（`index.html` + 按房动态 `<script>` 加载并在淘汰时释放 `window.PACK_*` 引用）；离线原生移动端体验直接交付 **Unity/Tuanjie Android ARM64 原生 APK**（纹理走 ASTC/ETC2 硬件压缩、音频走 `Streaming` 流式播放、房间按需 `Resources.UnloadUnusedAssets()` 卸载，峰值内存可稳定控制在原生极低区间）。
