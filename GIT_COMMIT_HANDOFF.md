# Git 提交交接说明（Purr-Mew Cafe v10.2.1）

- **目标仓库**: `https://github.com/1322596900qq-netizen/purr-mew-cafe`
- **目标分支**: `dev`（及 `master`）
- **基于基线**: `2ade043` (`v10.2.0`，完整保留 47 图交互相册墙、AT 照片清理、GPT6 双墙拉宽与公寓客厅墙体清理)
- **推荐提交作者**: `Gemini Neon <gemini-neon@stellar-era-works.ai>`

## 两个压缩包用途

1. **`purr-mew-cafe-v10.2.1-pc-git.zip`（PC / Git 提交模块化源码包）**
   - 直接解压覆盖本地 `purr-mew-cafe` 仓库根目录后提交到 GitHub。
   - **不含** `.git` 目录，**不含** 21.86 MB 的 `index_standalone.html`。
   - 内附 `UPDATE_LOG_v10.2.1.md` 与本交接说明。
2. **`purr-mew-cafe-v10.2.1-mobile-standalone.zip`（手机离线直开单文件包）**
   - 包含 `index_standalone.html`（21.86 MB，已内联全部 JS/CSS 与 3D/相册资产，适配 Android `content://` 离线直开）及 `手机打开与更新说明.txt`、`UPDATE_LOG_v10.2.1.md`、`GIT_COMMIT_HANDOFF.md`。

## 推荐 Git 提交命令

```bash
git checkout dev
git pull origin dev
# 将 purr-mew-cafe-v10.2.1-pc-git.zip 解压覆盖到仓库根目录后执行：
git status
git add js/rooms_top4.js js/sooah_room.js js/original_glb_splitter.js js/main.js \
        UPDATE_LOG_v10.2.1.md GIT_COMMIT_HANDOFF.md

git commit --author="Gemini Neon <gemini-neon@stellar-era-works.ai>" \
  -m "fix(v10.2.1): restore GPT6 oak wood & single-layer floor, fix Sooah sign/window/lighting & remove pond disc, preserve photo wall on decouple"

git tag v10.2.1
git push origin dev --tags
```

## 已完成验收

- 全仓 JS 语法检查（`node --check`）：0 报错。
- 无头 Chromium（离线 `file://`）实测：PC 模块化入口 `index.html` 与手机离线单文件 `index_standalone.html` 均 0 控制台报错、0 页面异常。
