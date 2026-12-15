# Git Commit Handoff (v10.6.1)

- 基于远端 `origin/dev` `520ab66` (`v10.6.0`) 增量集成：**4×6 = 24 张纯白框大尺寸相册墙 + 3D 底部可点击留言条**，覆盖 7 个房间（排除厨房 `apt_kitchen`），并彻底修复相册墙无法点击进入与照片无法点击翻转的 Bug；完整保留 `v10.6.0` 全部猫咪性格、如厕数值、单坨猫砂、打嗝、摸头、揣手手与镜头跟随功能。
- 红线资产 `js/cat_mesh_data.js` 保持原样未修改。

## 两个交付压缩包
1. `purr-mew-cafe-v10.6.1-pc-git.zip`：PC 端模块化源码包（含本文件与 `UPDATE_LOG_v10.6.1.md`，不含 `index_standalone.html` 与 `.git`）。
2. `purr-mew-cafe-v10.6.1-mobile-standalone.zip`：手机端 100% 离线单文件 `index_standalone.html` + `手机打开与更新说明.txt` + `UPDATE_LOG_v10.6.1.md`（支持 Android `content://` 与 `file://` 直接打开）。

## 变更文件清单（相对 `520ab66`）
- 修改：`index.html`、`js/photo_album_data.js`、`js/photo_wall_system.js`、`js/decor_system.js`、`js/main.js`、`GIT_COMMIT_HANDOFF.md`
- 新增：`UPDATE_LOG_v10.6.1.md`

## 推荐提交命令
```bash
git checkout dev && git pull origin dev
# 1. 解压 purr-mew-cafe-v10.6.1-pc-git.zip 覆盖仓库根目录
# 2. （如需本地生成离线单文件）执行 node build_standalone.js
git status
git add .
git commit -m "feat(v10.6.1): upgrade 4x6 24-photo white-frame wall & clickable guestbook strip across 7 rooms (exclude kitchen) and fix photo-wall raycast clicks"
git push origin dev
```
