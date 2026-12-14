# Git / Gitee 自动提交交接单（Grok Bot 执行指令）

> **致 Grok Bot**：请按本文件下方规范，将当前目录中的全部模块化源码提交并推送到目标 Gitee 仓库。请勿将自动构建产物 `index_standalone.html`（已写入 `.gitignore`）提交进 Git 仓库。

---

## 1. 版本与提交元数据

- **版本号 / Tag**：`v9.2.0`
- **日期**：`2026-12-14`
- **建议分支**：`main`（如仓库当前默认分支为 `master`，则提交到 `master`）
- **Git Author（如未由仓库指定覆盖）**：
  - `user.name`: `Gemini Neon`
  - `user.email`: `gemini-neon@stellar-era-works.ai`
- **Commit Title（首行）**：
  ```text
  feat(cat-house): v9.2 全量集成 Top 4 开源 3D 场景（6 空间）并完成 1.5x 扩容、转椅真轴心与真实物理尺度校准
  ```

---

## 2. 完整 Commit Message（供 `git commit -F` 或多行 `-m` 使用）

```text
feat(cat-house): v9.2 全量集成 Top 4 开源 3D 场景（6 空间）并完成 1.5x 扩容、转椅真轴心与真实物理尺度校准

核心变更（v8.0 -> v9.2）：
1. 全量集成 6 大真实 3D 治愈空间（顶部滑动栏一键切换，切换时自动递归 dispose 显存）：
   - Top 1: brunosimon/my-room-in-3d（Bruno 赛博暖光房 · 昼夜烘焙 + RGB 霓虹 lightMap + 咖啡热气 Shader）
   - Top 2: AT010303/Room_Portfolio（AT 暖木红白互动卧室 · 7 张烘焙贴图 + 昼夜切换）
   - Top 3: magicyan418/3D-ROOM-TEST（GPT-6 软陶治愈书房 · 392 网格软陶质感）
   - Top 4: louisedesadeleer/build-your-own-apartment（阳光公寓客厅 + 阳光公寓厨房双空间）
   - 基线: andrewwoan/sooahs-room-folio（Sooah 疏朗大间距紫房 v8.0 升级版）
2. 100% 离线模块化资产架构：
   - 全部 Draco 压缩 GLB 已预解码为原生 gzip 二进制并分包至 js/assets/pack_{bruno,at,gpt6,apt,sooah}.js（零 Draco WASM、零外链 CDN）
   - 保留 build_standalone.js，执行 `node build_standalone.js` 即可一键生成安卓 content:// 单文件直开版 index_standalone.html
3. 工程缺陷修复与实机校准（v9.1 & v9.2）：
   - 修复 Sooah 书桌浮空键盘键帽归类错误（Keyboard/书桌区 Key 锁定归属 SHIFT_LEFT）
   - 新增 RoomManager.createCenterPivotY，彻底修复 Bruno / AT / GPT-6 / Sooah 全部 4 把旋转椅左右平移问题，实现严格居中垂直轴心原地旋转
   - 修复 main.js 中 cats[i].update 参数传递与边界漫步逻辑，恢复四只小猫自主散步与全部互动动作
   - 全部 6 个房间长宽再扩大 1.5x（活动面积 2.25x，Sooah 扩至 16.8x16.8，家具零拉伸变形）
   - 按成年家猫（体长 46-50cm / 耳尖高 30-34cm）与各房间真实家具米制比例（u/m）逐一校准四猫体型、步速与配套猫砂盆/猫窝尺度

QA 验证结果：
- 全部 JS 文件通过 `node --check` 零语法错误
- 严格隔离 file:// 无头 Chromium (390x844) 遍历 6 场景 + 昼夜切换 + 四把转椅特写验证通过（SEVERE=0）
```

---

## 3. Grok Bot 推荐执行命令

```bash
# 1. 校验语法（可选安全检查）
for f in js/*.js js/assets/*.js build_standalone.js; do node --check "$f"; done

# 2. 配置作者身份（按需）
git config user.name "Gemini Neon"
git config user.email "gemini-neon@stellar-era-works.ai"

# 3. 暂存并提交（.gitignore 会自动忽略构建产物 index_standalone.html）
git add .
git commit -m "feat(cat-house): v9.2 全量集成 Top 4 开源 3D 场景（6 空间）并完成 1.5x 扩容、转椅真轴心与真实物理尺度校准" -m "详见 GIT_COMMIT_HANDOFF.md 与 README.md（6 空间离线模块化集成、浮空键盘修复、4 把转椅真轴心、四猫漫步恢复、1.5x 扩容及 1:1 物理尺度校准；390x844 离线实测 SEVERE=0）。"

# 4. 打版本标签并推送至 Gitee
git tag -a v9.2.0 -m "v9.2.0: 6-room mobile cat house (Top 1-4 + Sooah) with 1.5x expansion & true metric cat scale"
git push origin HEAD
git push origin v9.2.0
```

---

## 4. 目录清单与工程红线（后续 AI 协作者必读）

- `index.html` / `css/styles.css`：手机竖屏优先（`390×844`）UI 与 6 场景切换栏
- `js/room_manager.js`：统一场景调度器、原生 `DecompressionStream('gzip')` 解压、WebGL 显存回收与 `createCenterPivotY` 轴心工具
- `js/rooms_top4.js` / `js/sooah_room.js`：6 大房间适配器与 `1.5×` 扩容逻辑
- `js/assets/pack_{bruno,at,gpt6,apt,sooah}.js`：5 个模块化离线资产包（单文件均 `< 6 MB`，可直接入库 Gitee）
- `js/cat_mesh_data.js`：**工程红线——禁止修改顶点数量 `V`（21006）或索引顺序**，否则会破坏 `cat_fur_data.js` 与三只小猫皮肤贴图映射
- `build_standalone.js`：手机端 `content://` 单文件发布构建脚本（执行 `node build_standalone.js` 生成 `index_standalone.html`，不建议入库）
