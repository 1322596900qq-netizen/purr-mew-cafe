# Git / GitHub / Gitee 自动提交交接单（Grok Bot 执行指令）


## v9.8.5 — 全 6 房 3D 真实家具碰撞体校准 + 椅子半径缩 10% + 泥鳅式切向平滑滑移 (2026-12-14)

### 提交信息（Commit Message）
```text
fix(collision): calibrate 3D furniture colliders across all 6 rooms, shrink chair radii by 10%, and add loach-style smooth tangent sliding
```

### 变更摘要
1. **全 6 房 3D 家具碰撞体精准贴合**（`js/rooms_top4.js`、`js/sooah_room.js`）
   - 基于 3D 网格世界坐标逐房标定 `minX/maxX/minY/maxY/minZ/maxZ`：修复 Bruno 白色茶几偏移、大沙发过宽及地贴式旧矩形框，同步校准 AT、GPT-6、公寓客厅、公寓厨房、Sooah 全 6 房真实 3D 碰撞箱。
   - 修复 `js/collision_system.js` 中 `createDebugVisuals` 未返回 `group` 导致切换房间开启 🛡️ 碰撞体显示时旧房间线框残留的缺陷。
2. **全部椅子碰撞半径统一缩小 10%**
   - Bruno 电竞椅、AT 电竞椅、GPT-6 软陶转椅、Sooah 粉紫电脑椅全部采用圆形柱体并缩减 10% 半径，大幅拓宽椅周通行走廊。
3. **泥鳅式切向平滑滑移与猫-猫迎面错身**（`js/collision_system.js`、`js/main.js`）
   - 新增 `computeSmoothSlideStep`：擦碰圆形椅子或家具边缘时剥离法向阻挡分量，沿较短一侧圆弧切线顺滑绕过；两猫迎面相遇时自动执行统一右手侧滑错身，消除死顶与卡顿。
4. **自测验收结果（全部红线通过）**
   - 6 房 HPA* 烘焙与碰撞体自检全部通过：`bruno(1922)`、`at(1943)`、`gpt6(1063)`、`apt_living(1567)`、`apt_kitchen(424)`、`sooah(950)`；`SEVERE = 0`。
   - 圆椅切向滑移实测：`maxStall = 0`，直穿目标点距离收敛至 `0.56m`，零卡顿放弃。
   - 双猫迎面错身实测：`crossed = True`，最小间距 `0.97m`，无穿模无顶牛。

---

> **致 Grok Bot**：请按本文件下方规范，将当前压缩包中的全部模块化源码覆盖/合入 `purr-mew-cafe` 仓库（基线提交 `1e16393 · v9.2.0`）并提交推送到 `dev` 分支。请勿将自动构建产物 `index_standalone.html`（已写入 `.gitignore`）提交进 Git 仓库。

---

## 1. 版本与提交元数据

- **目标仓库**：`1322596900qq-netizen/purr-mew-cafe`
- **目标分支**：`dev`（与仓库当前默认分支保持一致）
- **基线提交**：`1e16393`（`v9.2.0`）
- **版本号 / Tag**：`v9.8.4`
- **日期**：`2026-12-14`
- **Git Author（如未由仓库指定覆盖）**：
  - `user.name`: `Gemini Neon`
  - `user.email`: `gemini-neon@stellar-era-works.ai`
- **Commit Title（首行）**：
  ```text
  fix(cat-house): v9.8.4 修复 AT 卧室地板基准沉陷与 3D 家具真实碰撞体绑定
  ```

---

## 2. 完整 Commit Message（供 `git commit -F` 或多行 `-m` 使用）

```text
fix(cat-house): v9.8.4 修复 AT 卧室地板基准沉陷与 3D 家具真实碰撞体绑定

核心变更（对比基线 1e16393 / v9.2 -> v9.8）：
1. HPA* 分层寻路与 2D 射线地毯高度场（新增 js/hpa_pathfinder.js）：
   - 实现 8×8 集群分块、Portal 通道提取、抽象图 A*、局部 A* 精化与 Bresenham 视线拉直
   - 基于真实 3D 网格向下射线烘焙 heightGrid 与 overheadGrid，猫咪爪子严格贴合地毯顶面（如公寓客厅白色地毯 y=0.1385），杜绝脚陷地毯与家具底下穿模生成
   - 玩具、猫砂盆、猫窝、猫粮盆严格设为唯一独占资源（同一时刻 1 个设施仅服务 1 只猫，放 2 个则 2 只猫同时使用）
   - 新增猫咪头顶表情对话气泡系统（被占用/寻路不到冒晕 😵‍💫、开心 😻、难过 😿、饥饿 🐟）、猫-猫 PBD 硬碰撞分离、不可达放弃与卡顿 >2.5s 自动中断
2. 手机端零闪烁加固与切房异步进度条（防黑屏卡死）：
   - 抬高相机 near=0.35 / far=130、优化主光阴影 bias=-0.0008 / normalBias=0.025、地毯与阴影开启 polygonOffset
   - 将 HPA* 烘焙升级为非阻塞分片异步 bakeRoomAsync（每 2 行让出主线程）并内置房间缓存（二次切回 <0.3s），切房弹出实时百分比进度条（0% -> 100%）
3. 互动装修、倒猫粮与手点交互铲屎（升级 js/decor_system.js）：
   - 全部 6 房间猫砂盆、猫粮盆、猫窝、猫爬架默认朝向统一修正为 0° 正交对齐（与木地板和墙面平行，彻底消除猫砂盆斜歪）
   - 6 房间独立网格化装修与持久化（猫粮盆、猫砂盆、猫窝、抓抓球、猫爬架），初始与手动摆放均通过 3D 头顶净空校验（decorClear=True）
   - 支持手动倒猫粮与手点交互铲屎：点击「🧹 铲屎」聚焦猫砂盆并生成 3 团可点击猫砂结块，逐一点选触发 3D 猫砂铲舀起与飞沙清除动画
4. 房间比例校准与第 1、2 卧室 1.6x 扩容（js/rooms_top4.js & js/sooah_room.js）：
   - 紫色房间（Sooah）家具恢复 1:1 标准比例并保留宽敞外壳间距
   - 第 1 卧室（Bruno）与第 2 卧室（AT）X/Z 平面尺寸额外扩至 1.6x（墙高保持自然比例，Bruno 可通行格达 1445，AT 达 251），家具与障碍间距同比例向下取整
5. 单触摸抚摸、长按提猫放高台与真实猫科三态生物力学跳跃（js/rigged_cat_controller.js & js/main.js）：
   - 单触摸猫咪（带手机端 34px 触控容错）立即触发抚摸（呼噜动画 + 漂浮爱心 + 心情加成）
   - 长按 0.65s 显示环形 SVG 进度条并进入悬空晃脚喵叫状态，支持放到地板（绿圈）或沙发/凳子/茶几/书桌/床等平坦高台（天蓝圈），停留 10~30s 后随机决定继续休息、同高跨越或跳回地面
   - 实装真实猫科三态跳跃：
     * 高处跳下（down）：walk_edge(走至台面边缘) -> peer_down(低头前倾看地测距) -> push_off(后脚蹬发力) -> air_down(前倾俯冲+前脚张开迎地) -> land_front(前爪先着陆缓冲)
     * 同高跨越（level）：支持沙发 <-> 茶几等同高度相邻家具间优雅跨跳
     * 向上高跳（up）：按家猫日常舒适原地垂直起跳高度（约 80~95cm / 3.2×猫肩高，幼猫同比例更低）做严格上限校验，超高目标自动拒绝不穿模硬跳

6. 真实布艺猫窝重塑与 AT 卧室懒人沙发睡眠（v9.8.3）：
   - 将原白色圆环 cat_bed 重塑为深棕防滑底垫 + 焦糖燕麦前开口 U 型软包靠垫 + 滚边缝线 + 羊羔绒凹陷内垫与织唛标签
   - 将第 2 卧室（AT 卧室）原有大型蓝色懒人沙发注册为 builtInBeds 睡眠设施（保持 1 对 1 独占规则），猫咪寻路至开阔入口后自动起跳进入坐垫凹槽（y≈0.94）蜷缩入睡，睡醒后自动边缘下跳回地面

7. AT 卧室地板基准与 3D 家具碰撞体彻底修复（v9.8.4）：
   - 修正 buildAT() 中 GLB 房间高度偏移（holder.position.y = -0.148），使木地板严格齐平 y=0，彻底解决 AT 卧室猫砂盆、猫窝、猫粮盆和玩具沉在地板底下的问题，AT 可通行格由 251 提升至 1869
   - 废弃地面写死碰撞矩形，按真实 3D 家具网格精确提取单人床、电脑书桌、电竞椅（Box3.setFromObject 实时提取）、蓝色懒人沙发、象棋茶几、电视柜与垃圾桶的完整 3D 包围盒（含真实 minY/maxY 高度）
   - 升级 collision_system.js 调试可视化为 THREE.EdgesGeometry 3D 线框，完整贴合每件家具的真实三维高度

QA 验证结果：
- 全部 JS 文件通过 `node --check` 零语法错误
- 严格隔离 file:// 无头 Chromium (390x844) 全 6 房净空检测（decorClear=True）、切房进度条、单触抚摸、长按提猫、手点铲屎与三态跳跃全流程验收通过（SEVERE=0）
```

---

## 3. Grok Bot 推荐执行命令

```bash
# 1. 校验语法（安全检查）
for f in js/*.js js/assets/*.js build_standalone.js; do node --check "$f"; done

# 2. 配置作者身份（按需）
git config user.name "Gemini Neon"
git config user.email "gemini-neon@stellar-era-works.ai"

# 3. 确认当前位于 dev 分支，暂存并提交（.gitignore 会自动忽略 index_standalone.html）
git checkout dev
git add .
git commit -m "fix(cat-house): v9.8.4 修复 AT 卧室地板基准沉陷与 3D 家具真实碰撞体绑定" -m "详见 GIT_COMMIT_HANDOFF.md 与 README.md（对比 v9.2 新增 HPA* 分层寻路与地毯高度场、异步切房进度条、手点 3D 铲屎、Bruno/AT 1.6x 扩容、单触抚摸与长按放高台、以及真实猫科三态生物力学跳跃；390x844 离线实测 SEVERE=0）。"

# 4. 打版本标签并推送至远端
git tag -a v9.8.2 -m "v9.8.2: HPA* pathfinding, async room loading bar, manual scooping, 1.6x bedrooms & 3-mode biomechanical cat jumps"
git push origin dev
git push origin v9.8.2
```

---

## 4. 新增 / 主要变更文件清单与工程红线

- **新增** `js/hpa_pathfinder.js`：HPA* 分层寻路、异步分片高度场烘焙、房间缓存、台面边缘探测与高台跳跃目标搜索
- **更新** `js/main.js`：异步切房进度条调度、单触抚摸 vs 长按提猫放高台、三态生物力学跳跃状态机、槽位并发上限与防穿模
- **更新** `js/rigged_cat_controller.js`：新增 `held` 悬空晃脚与 9 段三态跳跃骨骼动画（`walk_edge` / `peer_down` / `push_off` / `air_down` / `crouch_level` / `air_level` / `crouch_up` / `air_up` / `land_front`）
- **更新** `js/decor_system.js`：3D 射线头顶净空防穿模校验、地毯高度贴合、手点 3 团猫砂 + 3D 猫砂铲交互动画
- **更新** `js/rooms_top4.js` / `js/sooah_room.js`：Bruno & AT 1.6× 长宽扩容、地毯与投影防闪烁 `polygonOffset`、Sooah 家具 1:1 比例校准
- **更新** `index.html` / `css/styles.css`：切房实时进度条遮罩、长按环形 SVG 进度条、手动铲屎提示栏、抚摸漂浮爱心动画
- **工程红线（严禁修改）**：`js/cat_mesh_data.js`（顶点总数 `V = 21006` 与三角面索引顺序不可改动，否则破坏毛发与皮肤贴图映射）
- **本地构建安卓单文件直开版**：运行 `node build_standalone.js` 生成 `index_standalone.html`（已写入 `.gitignore`，勿入库）
