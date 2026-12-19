# 交接提示词 · 呼噜喵语馆（Purr Mew Cafe）

> 用法：把本文件整段发给接手的高级 AI。你是本项目现任主程，需完成三件事：**① 卡死/性能排查与修复 ② 猫咪行为逻辑（寻路/需求/卡死）排查与修复 ③ 现有外部 JS 全量、无缝移植为 Unity（C#）**。
> 注意：第三件事是**代码移植**（JS → Unity 引擎/C#），**不是语言翻译**，不需要把中文内容翻成英文。
> 预算没有上限（token 管够、时间管够），唯一硬指标是**结果正确、可复现、可验收**。不要为了省事做半成品。

---

## 0. 你的身份与总目标

你是接手「呼噜喵语馆」的主程。前任（我）已经用纯前端 Three.js 把游戏做出来了，现在进入**性能优化 + 逻辑正确性 + 引擎迁移**阶段。你的输出必须：

1. 每个结论都有**可复现的证据**（脚本、日志、火焰图、截图、数值），不接受"我觉得"。
2. 每次修复都有**修复前后对比数据**（FPS/帧耗时/P95/内存/对象数）。
3. Unity 移植必须是**完整可玩的版本**，不是 Demo；数值、手感、交互、文案、资源一致。

---

## 1. 仓库与运行方式

- 仓库：`d:\gitcode\purr-mew-cafe`（git 分支 `dev`，远端 `github` / `origin` 均为已授权地址）
- 网页版源码：`web/`（`index.html` + `js/*.js` + `css/*.css`；无框架、无打包器，纯 `<script>` 顺序加载）
- 单文件发行包：`node web/build_standalone.js` → `web/index_standalone.html`（已 gitignore，约 **85 MB**，内嵌 207 张图 + 音频）
- 本地调试：`cd web; python -m http.server 8765`，浏览器打开 `http://127.0.0.1:8765/index.html`
- 既有压测脚本：`web/qa_stress_test_10x.py`（时间加速/压力思路可复用）
- Unity 工程：`unity/`（团结引擎/Unity，`Assets/{Scripts,Scenes,PurrMew,Resources,Editor}` 已有骨架，**移植目标就在这里**）

### 关键文件地图（网页版）

| 文件 | 职责 | 备注 |
|---|---|---|
| `web/js/main.js`（≈5000 行） | 主控：渲染器/相机/光照、加载流程、交互、相册墙、拍照、装修抽屉、房间切换 | 渲染器 `antialias:true, preserveDrawingBuffer:true, pixelRatio=min(dpr,1.5), PCFShadowMap, ACES, exposure 1.02, near 0.35 / far 130` |
| `web/js/room_manager.js`、`rooms_top4.js`、`rooms_extra.js`、`sooah_room.js`、`sakura_room.js`、`christmas_loft_room.js`、`xmas_duplex_room.js` | 12 个房间场景构建（含 gzip GLB 解包、碰撞体、设施槽位） | `js/assets/pack_*.js` 为内嵌模型数据 |
| `web/js/rigged_cat_controller.js` | 四猫骨骼控制器、移动/步态/心情/互动、`CatAudio`（猫叫/呼噜） | 含 5 层 Shell Fur、毛发 alpha 贴图、位移兜底步态 |
| `web/js/hpa_pathfinder.js` | HPA* 分层寻路（网格 + 地毯高度图） | 球/猫会周期性重规划 |
| `web/js/toy_ball.js` | 玩具球物理与猫追球 | 每 700ms 重路径、长按抛球 |
| `web/js/cat_personality.js`、`cat_mesh_data.js`、`cat_fur_data.js`、`*_skin_data.js`、`cat_outfits*.js` | 猫性格/需求参数、网格与皮肤、换装 | 大量 base64 几何数据 |
| `web/js/decor_system.js` | 装修抽屉与所有程序化家具/植物建模（低模） | 新增 9 件：云朵沙发/胡桃矮茶几/原木书架/龟背竹/绿萝/多肉/桂花/水仙/三层花架；`createItemMesh` 统一做 sRGB→线性色空间修正 |
| `web/js/furniture_decoupler.js` | 家具目录/分类/碰撞体/解耦 | `decorTabOf`：cat / furn / light / plant |
| `web/js/photo_wall_system.js` | 3D 相册墙（188 张回忆 + 拍照、每页 10 张，canvas 贴图） | 翻页、聚焦、开大图 |
| `web/js/photo_album_data.js` | 相册数据层：全局时间轴 188 张、拍照接第 20 页、分手后过滤、留言覆盖 | `memory_notes.js` 覆盖表 |
| `web/js/memory_notes.js`、`memories_notes.json`、`web/js/memories_data.js` | 188 张回忆与留言（用户逐条校对） | 空字符串=故意留白 |
| `web/js/snapshot_album.js` | IndexedDB 拍照相册 | 上限 100 张 |
| `web/js/farewell_flow.js`、`music_manager.js`、`catalog_ui.js`、`collision_system.js`、`room_renovation.js` | 分手流程/封面、音乐、图鉴、碰撞、装修系统 | 分手后进入"空白相册"模式 |

---

## 2. 已知症状（用户实测）

1. **猫叫采样音频本身会把游戏卡死**：一播猫叫（`audio/meows/meow1..4.wav`、`coco1.wav`）就卡顿甚至整页无响应。
2. **运行一会儿就卡死**：不是立刻崩，通常玩一段时间（切换房间/翻相册/拍照/多猫追球后）出现掉帧 → 长卡 → 无响应。
3. **猫咪行为疑似卡逻辑**：
   - 馋度很高却不走向猫粮；想玩球却站着不动；
   - 猫在同一个点反复**原地抖动/闪烁**（想走又被推回来）；
   - 多只猫抢同一个目标（我称之为"群众上访"）时互相推挤、路径互锁；
   - 偶尔指令（walkTo/吃/玩/叼球）永远不结束，状态机卡在某个 state。
4. 移动端（手机竖屏 390×844）比桌面更容易卡死；单文件 85 MB 版本比 dev 服务器版本更容易卡死。

## 3. 我的怀疑清单（请逐条验证，不要当结论）

**渲染/内存类**
- `preserveDrawingBuffer: true`：每帧强制全屏拷贝，移动端代价极高。
- 相册墙：每张卡 384×528 canvas + `devicePixelRatio` 放大后转纹理；翻页/刷新是否 `texture.dispose()`、`material.dispose()`、canvas 引用是否释放；188 张回忆图 + 207 张内嵌图常驻显存/内存。
- 5 层 Shell Fur（alpha 混合、多层 Mesh）叠加 4 只猫 + 换装，fill rate / overdraw 爆炸。
- 12 房间 + 新增程序化家具/植物（大量独立 Mesh，未合批/未合并），draw call 数是否失控；`scene.traverse` 类热路径。
- 阴影：`PCFShadowMap` + 方向光 + 512 阴影贴图（是否每帧重算）、`castShadow` 遍地开。
- 每帧 DOM 回写（猫气泡投影 `left/top`、HUD 数字、状态栏）造成的样式重排。
- `renderer.setPixelRatio(min(dpr,1.5))` 在高分屏手机上仍是 1.5× 全屏渲染 + ACES。

**音频类（用户点名）**
- `CatAudio.playMeow` 使用 `HTMLAudioElement` 采样，`preload='auto'`；短促多次触发时同时解码/播放多个 wav，主线程解码 + 媒体管线争抢会卡。
- 是否每次 new Audio / 是否复用、是否有并发上限、`AudioContext` 是否单例、是否在用户手势外 resume、`AudioContext` 数量是否增长。
- 呼噜/咀嚼/抓挠等其它音效是否也在同一总线（`catBusNode`）上无限叠加。

**逻辑类**
- 需求阈值（馋度/困困/想玩/如厕）与"猫是否空闲"（sleep/jump/held/pet 互斥）判定冲突 → 想去但被 `isCatFree` 拦死 → 永远不执行。
- `toy_ball` 的 `walkTo` 与 HPA* 重规划互抢；猫到达后未 clear 目标 → 原地微调抖动；到达半径与碰撞半径不一致 → 抖动。
- PBD 猫间硬分离（推挤）与寻路目标重叠 → 两只猫互相推开再走回（闪烁）。
- 拖拽/长按/被抱、切换房间、分手流程、拍照暂停时，定时器与 state 未复位导致"卡在半状态"。
- 房间切换时旧对象/定时器/监听器未销毁 → 泄漏 + 幽灵逻辑（在旧房间继续执行）。

---

## 4. 任务一：卡死问题快速排查（性能 + 崩溃）

### 4.1 目标
定位所有"卡死"的**根因类别**（CPU 长任务 / 主线程阻塞 / 内存爆炸 / GPU 纹理/绘制调用失控 / 音频解码阻塞 / 死循环），并给出修复与回归数据。

### 4.2 必须产出的排查工具（放进 `web/tools/`，可复用、可参数化）
1. **时间加速开关**：`?speed=1|5|20|100`（或 `window.__timeScale`）。让"现实 1 秒 = 游戏内 N 秒"，把 30 分钟才出现的卡死压缩到 1~2 分钟复现。要求物理/动画/需求衰减/寻路都按加速倍率走，且**帧步长上限**存在（防 dt 爆炸）。
2. **卡死探测器**：
   - 心跳看门狗：主线程 `setInterval` 检查 `requestAnimationFrame` 间隔，连续 >2s 无帧 → 标记 HANG 并 dump 当前调用栈（`console.trace` 采样 / `performance.mark` 环形缓冲）。
   - 长任务记录：`PerformanceObserver('longtask')`，记录 >50ms 任务的开始时间、时长、触发热点（结合埋点名）。
   - 内存采样：`performance.memory`（Chrome）每 5s 记录 usedJSHeapSize；`renderer.info` 每 5s 记录 `calls / triangles / textures / geometries / programs`。
   - 帧耗时分布：P50/P95/P99、JS 时间 vs 渲染时间（`renderer.info.render` + `performance.now()` 包住 render）。
3. **自动化复现矩阵脚本**（Node + Playwright/Puppeteer，或浏览器内自动巡检）：
   - 场景 A：静止空跑 10 分钟（倍速 20×）。
   - 场景 B：四猫 + 玩具球 + 追球高频交互 5 分钟。
   - 场景 C：连续切 12 个房间各 30 秒。
   - 场景 D：相册墙连续翻 20 页 + 打开 30 张大图 + 拍照存 10 张。
   - 场景 E：装修抽屉反复添加/删除 9 件新家具与植物（各 20 次）。
   - 场景 F：分手流程全流程 + 音乐切换。
   - 每个场景输出：是否 HANG、峰值内存、draw calls 曲线、纹理数曲线、长任务列表、最终 FPS。
4. **音频专项**：
   - 统计 `new Audio` 实例数、`AudioContext` 数量、同一时刻并发播放数、解码耗时。
   - 提供"关闭某类音频"开关（`?mute=meow|bgm|all`）验证音频是否为卡死源。

### 4.3 修复要求
- 音频：改为 **WebAudio 预解码 + BufferSource 池**（或至少 1 个 AudioContext、并发上限、播放结束回收），明确并发策略（同一只猫不叠加、全局上限 N）；保留"coco 专用叫声音色、其余三只轮询 4 条采样"的既有设计。
- 渲染：给出并实测以下优化（按收益排序，做 A/B 数据）：关闭 `preserveDrawingBuffer`（拍照改用 `renderer.render` 后立刻 `toDataURL`）、`pixelRatio` 上限按设备分档、阴影按房间裁剪与静置不重算、毛发层数 LOD（近 5 层/中 3 层/远 1 层）、合批/合并不透明静态家具、相册贴图按需生成+LRU + `dispose`、DOM HUD 用 `transform` + 节流。
- 内存：单文件 85 MB 版本的图片解码策略（分批 `decode()`、离屏 canvas 缩略图、`img.decode` + `createImageBitmap`），给出 iOS/Android 的峰值内存估算与降级方案。
- 不允许用"删功能"换性能；确实需要降级时提供**可切换画质档**（低/中/高）。

### 4.4 验收
- 六个场景矩阵全部通过：**0 次 HANG**，内存曲线收敛（无单调上涨），P95 帧耗时 < 33ms（移动端低画质 < 50ms），draw calls 有明确上限并记录。
- 提交 `web/docs/perf-report.md`：症状 → 证据 → 根因 → 修复 → 前后数据对比表。

---

## 5. 任务二：逻辑卡死 / 行为异常排查（猫咪 AI）

### 5.1 目标
证明或排除"算法性卡死"，并让四只猫的**需求驱动行为**在任意房间稳定闭环：想吃→去吃，想玩→去玩，想睡→去睡，被抱/被拖→正确恢复，永不原地闪烁、永不死锁。

### 5.2 要做的诊断
1. **状态机可视化**：给每只猫加调试浮层（`?debug=cat`）：当前 state、目标点、路径长度、卡住时长、需求值、互斥锁（held/pet/jump/sleep）、被谁挡住。并输出可解析日志（JSON Lines）。
2. **确定性复现**：把随机数换成可播种 PRNG（`?seed=123`），保证同一 seed 的行为序列可重复；对"原地抖动""想去没去""永远不结束"写断言：连续 N 帧位移 < ε 且目标未达成 → 报警并 dump 上下文。
3. **冲突矩阵**：多猫同目标、猫 vs 球、猫 vs 家具碰撞体、猫 vs 门槛/台阶、拖拽到二楼、被抱时切房间、分手流程打断——逐个复现并记录失败率。
4. **根因修复方向**（自行验证）：
   - 统一"可执行动作仲裁"：需求优先级 + 冷却 + 目标占用（同一设施/玩具/食盆加锁与排队），避免"群众上访"无限竞争。
   - 到点判定用**目标容差 + 减速带 + 到达后锁定时长**，防止路径重规划与推挤互锁；PBD 分离只在"确实重叠"时生效，并允许短暂重叠阈值。
   - 所有异步动作（walkTo/吃/玩/叼球/被拖）必须有**超时与失败回退**（例如 8s 未到达 → 放弃/换目标/回 idle），杜绝永久 pending。
   - 房间切换/流程切换/暂停时统一 `resetAll() `，清定时器、清路径、清目标、清锁。
5. 找出并修复"想在墙上/柜子里/半空"生成目标点的问题（可达性校验：HPA* 走到 + 地毯高度图落地 + 碰撞体不重叠）。

### 5.3 验收
- 提供 `web/docs/cat-ai-report.md`：每类异常的复现步骤、失败率（修复前/后）、根因、修复点（文件+行号）。
- 加速 20× 连续跑 30 分钟：无死锁、无原地抖动（位移/目标达成断言全绿）、无"永远 pending"。

---

## 6. 任务三：外部 JS → Unity 无缝移植（重点交付）

### 6.1 原则
- **只做"代码 / 引擎"层面的移植（JavaScript/Three.js → Unity/C#），不做任何语言翻译**：不要把中文文案、UI、注释翻成英文，也不需要中英对照版；原文中文原样保留。
- **不是重做，是 1:1 平移**：保持玩法、数值、手感、文案、界面结构、音乐氛围、彩蛋与所有已实现需求（相册 188 张 + 拍照入册 + 分手后只留自拍、装修分类与植物、猫咪需求系统、玩具球、语音/音乐等）。
- 允许**重写实现方式**（Three.js → Unity），不允许**改玩法或删功能**。
- 语言/注释/UI 文案保持中文；代码命名保持语义一致，便于对照（建议 C# 类名与 JS 模块一一对应，如 `RiggedCatController`、`HpaPathfinder`、`PhotoAlbumData`、`DecorSystem`、`SnapshotAlbum`）。
- 现有 85 MB 单文件模组不需要带过去；但**资源与数值必须逐项核对**（遍历 `memories_data.js`、`memory_notes.js`、`pack_*.js`、家具目录、猫皮肤数据）。

### 6.2 建议的模块映射

| 网页版 | Unity 版 |
|---|---|
| Three.js 场景/相机/OrbitControls | `Scene` + `Camera` + 自写/`Cinemachine` 轨道相机（手机竖屏优先） |
| `room_manager` + `pack_*.js`（gzip GLB） | `Addressables`/`Resources` 加载 GLB→Prefab（或用 glTFast），保留房间碰撞体与设施槽位 |
| `rigged_cat_controller`（骨骼+毛壳） | `SkinnedMeshRenderer` + 自定义 Shell Fur Shader（层数 LOD 可切），保持步态/位移兜底逻辑 |
| `hpa_pathfinder` | 网格化 NavMesh 或保留 HPA* 移植（需与地毯高度图/台阶一致） |
| `toy_ball` 物理 | `Rigidbody` + 自定义弹跳/阻尼参数（保持现有手感常数） |
| `decor_system`（程序化低模） | 程序化生成 `GameObject`（MeshBuilder/ProBuilder）或转 Prefab；`createItemMesh` 的 sRGB→线性修正对应 Unity 的 `Color` 线性空间/`sRGB` 贴图设置 |
| `photo_wall_system`（canvas 贴图） | `RenderTexture` / `Texture2D` 动态生成，分页/LRU/dispose 规则沿用 |
| `photo_album_data` + `memory_notes` + `snapshot_album`（IndexedDB） | 数据层 ScriptableObject/JSON + 本地存档（`Application.persistentDataPath`），拍照存 `Texture2D`/PNG |
| `farewell_flow` + `music_manager` | UI 流程状态机 + `AudioMixer`（BGM 分组、猫叫 SFX 池） |
| `CatAudio.playMeow`（HTMLAudio） | `AudioSource` 池 + 预加载 `AudioClip`，并发上限与 coco 专用音色保持一致 |
| 碰撞/PBD 猫间分离 | `CapsuleCollider` + 自定义分离求解（或 `Physics.OverlapSphere` 手写） |
| 装修抽屉（DOM） | UGUI/UI Toolkit，横向滚动条与分类页签一致 |

### 6.3 性能预算（Unity）
- 目标设备与网页版一致（手机竖屏）；低画质档 60fps 或稳定 30fps，**不允许 GC 尖峰导致卡顿**（对象池、避免每帧 `new`、避免字符串拼接、`StringBuilder`、结构体传参）。
- 明确 draw call / SetPass / 三角面 / 纹理内存预算，并在 Unity Profiler 里记录基线数据（进 `web/docs` 或 `unity/Docs`）。

### 6.4 验收
- 可在 Unity 编辑器一键运行完整游戏：进入封面 → 进入小屋 → 12 房间切换 → 四猫行为 → 玩具球 → 装修（含分类与植物） → 相册墙（188 张 + 拍照入册 + 分手后过滤） → 拍照保存/删除 → 音乐/猫叫 → 分手流程。
- 提供 `unity/Docs/PORTING.md`：模块对照表、已迁移/未迁移清单（不允许"未迁移"项，除非明确说明原因并征得用户同意）、已知差异、性能基线。
- 手机端打包（Android 优先）可安装运行，跑通任务一的复现矩阵（Unity 版同等场景）。

---

## 7. 工作方式与硬性要求

1. **分支与提交**：在 `dev` 或新分支 `perf/unity-port`；小步提交，中文 conventional commit；不要 force push 到 main/master；不要绕过 hooks。
2. **不要问"要不要我做"**：按本文件执行；遇到需要取舍（画质 vs 手感）先做 A/B 数据再决策，并在报告里说明。
3. **任何"已修好"的结论必须有复现脚本 + 前后数据**；不接受的结论：改完没测、只测桌面不测手机、只测静止场景。
4. **不要动用户内容**：188 张回忆与 `memory_notes.js` 留言（含故意留白的空字符串）、音乐/音效、猫咪人设与文案，未经允许不得改写。
5. **资源与体积**：不要往仓库塞 >10MB 的单文件产物；单文件包继续走 gitignore；大模型走 Addressables/外部下载。
6. **沟通**：每完成一个任务，输出一段"结论 + 证据 + 下一步"的简报；中文。
7. **预算**：token 与时间不设上限，宁可分多轮做扎实，不要一次性糊一个"能跑但卡"的版本。

---

## 8. 最终验收清单（交付时逐条打勾）

- [ ] 任务一：六场景自动化矩阵 0 HANG，有 `perf-report.md` 与前后对比数据
- [ ] 猫叫音频不再导致卡顿（并发策略 + WebAudio/Unity AudioSource 池）
- [ ] 任务二：`cat-ai-report.md`，无死锁/无原地抖动/无永久 pending，加速 30 分钟回归通过
- [ ] 任务三：Unity 版可完整游玩，`PORTING.md` 模块对照 + 已迁移清单
- [ ] Unity 手机包可运行且达到性能预算
- [ ] 未改动用户内容（回忆/留言/音乐/文案）
- [ ] 所有脚本、日志、报告已入仓（`web/tools/`、`web/docs/`、`unity/Docs/`）
