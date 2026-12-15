# Git 提交交接说明（Purr-Mew Cafe v10.1.1）

- **目标仓库**: `https://github.com/1322596900qq-netizen/purr-mew-cafe`
- **目标分支**: `dev`
- **基于基线**: `1a229bc` (v9.8.7)
- **推荐提交作者**: `Gemini Neon <gemini-neon@stellar-era-works.ai>`

## 两个压缩包的用途区分

1. **`purr-mew-cafe-v10.1.1-pc-git.zip`（PC / Git 模块化源码包）**
   - 用于直接解压覆盖本地 Git 仓库目录并提交到 `dev` 分支。
   - **不含** `.git` 目录，**不含** 22MB 的单文件 `index_standalone.html`（需要手机单文件版请用另一个 ZIP，或在仓库根目录执行 `node build_standalone.js` 重新生成）。
   - 包含完整更新日志 `UPDATE_LOG_v10.1.1.md` 与本交接说明。
2. **`purr-mew-cafe-v10.1.1-mobile-standalone.zip`（手机离线直开单文件包）**
   - 包含构建完成的 `index_standalone.html`（已将 CSS 与全部 JS 离线内联，适配 Android `content://` / 文件管理器直接用浏览器打开）以及 `手机打开与更新说明.txt`、`UPDATE_LOG_v10.1.1.md`。
   - 如果你的仓库需要同步提交 `index_standalone.html`（双入口交付），把手机包里的 `index_standalone.html` 一并放入仓库根目录即可，或直接运行 `node build_standalone.js` 生成完全一致的文件。

## 推荐 Git 提交命令

将 PC 包解压覆盖到你的 `purr-mew-cafe` 仓库根目录（确认当前处于 `dev` 分支）后执行：

```bash
git checkout dev
git status
git add index.html css/styles.css js/main.js js/decor_system.js js/hpa_pathfinder.js \
        js/original_glb_splitter.js js/room_renovation.js js/furniture_decoupler.js js/catalog_ui.js \
        UPDATE_LOG_v10.1.1.md GIT_COMMIT_HANDOFF.md

git commit --author="Gemini Neon <gemini-neon@stellar-era-works.ai>" \
  -m "feat(v10.1.1): add lossless GLB room decoupling, full renovation, 3D catalog, and fix AT UV / OBB drag / perch bugs"

git push origin dev
```

*(若需同步提交手机单文件版 `index_standalone.html`，可先运行 `node build_standalone.js` 或从手机 ZIP 拷贝 `index_standalone.html` 后 `git add index_standalone.html` 一并提交。)*

## 已完成的验证检查

- `node --check`：仓库内所有 JS 模块与 `build_standalone.js` 语法检查 0 报错。
- 无头 Chromium（390×700 离线 `file://`）实测：
  - PC 模块化入口 `index.html`：0 控制台报错。
  - 手机离线单文件 `index_standalone.html`：0 控制台报错。
  - 卧室2（AT）解耦墙体 UV 保留（`hasUv: true`）、卧室1/卧室2 家具 OBB 拖拽与切房持久化通过、解耦家具猫咪落点 `raycastPerchSurface` 通过。
