# Git / GitHub / Gitee 自动提交交接单（Grok Bot 执行指令）

> **致 Grok Bot**：请按本文件下方规范，将当前压缩包中的全部模块化源码覆盖/合入 `purr-mew-cafe` 仓库（基线提交 `1e16393 · v9.2.0`）并提交推送到 `dev` 分支。请勿将自动构建产物 `index_standalone.html`（已写入 `.gitignore`）提交进 Git 仓库。

---

## 1. 版本与提交元数据

- **目标仓库**：`1322596900qq-netizen/purr-mew-cafe`
- **目标分支**：`dev`（与仓库当前默认分支保持一致）
- **基线提交**：`1e16393`（`v9.2.0`）
- **版本号 / Tag**：`v9.8.0`
- **日期**：`2026-12-14`
- **Git Author（如未由仓库指定覆盖）**：
  - `user.name`: `Gemini Neon`
  - `user.email`: `gemini-neon@stellar-era-works.ai`
- **Commit Title（首行）**：
  ```text
  feat(cat-house): v9.8 实装 HPA* 寻路、异步切房进度条、互动装修铲屎、1.6x 卧室扩容与真实猫科三态跳跃
  ```

---

## 2. 完整 Commit Message（供 `git commit -F` 或多行 `-m` 使用）

```text
feat(cat-house): v9.8 实装 HPA* 寻路、异步切房进度条、互动装修铲屎、1.6x 卧室扩容与真实猫科三态跳跃

核心变更（对比基线 1e16393 / v9.2 -> v9.8）：
1. HPA* 分层寻路与 2D 射线地毯高度场（新增 js/hpa_pathfinder.js）：
   - 实现 8×8 集群分块、Portal 通道提取、抽象图 A*、局部 A* 精化与 Bresenham 视线拉直
   - 基于真实 3D 网格向下射线烘焙 heightGrid 与 overheadGrid，猫咪爪子严格贴合地毯顶面（如公寓客厅白色地毯 y=0.1385），杜绝脚陷地毯与家具底下穿模生成
   - 新增设施并发槽位上限（猫窝 1 / 猫砂盆 1 / 猫粮盆 2 / 玩具 2）、猫-猫 PBD 硬碰撞分离、不可达放弃与卡顿 >2.5s 自动中断
2. 手机端零闪烁加固与切房异步进度条（防黑屏卡死）：
   - 抬高相机 near=0.35 / far=130、优化主光阴影 bias=-0.0008 / normalBias=0.025、地毯与阴影开启 polygonOffset
   - 将 HPA* 烘焙升级为非阻塞分片异步 bakeRoomAsync（每 2 行让出主线程）并内置房间缓存（二次切回 <0.3s），切房弹出实时百分比进度条（0% -> 100%）
3. 互动装修、倒猫粮与手点交互铲屎（升级 js/decor_system.js）：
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
git commit -m "feat(cat-house): v9.8 实装 HPA* 寻路、异步切房进度条、互动装修铲屎、1.6x 卧室扩容与真实猫科三态跳跃" -m "详见 GIT_COMMIT_HANDOFF.md 与 README.md（对比 v9.2 新增 HPA* 分层寻路与地毯高度场、异步切房进度条、手点 3D 铲屎、Bruno/AT 1.6x 扩容、单触抚摸与长按放高台、以及真实猫科三态生物力学跳跃；390x844 离线实测 SEVERE=0）。"

# 4. 打版本标签并推送至远端
git tag -a v9.8.0 -m "v9.8.0: HPA* pathfinding, async room loading bar, manual scooping, 1.6x bedrooms & 3-mode biomechanical cat jumps"
git push origin dev
git push origin v9.8.0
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
