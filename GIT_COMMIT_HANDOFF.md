# Git Commit Handoff (v10.6.0)

- 基于远端 `origin/dev` `9d4890f` (`v10.3.0`)，整合 `v10.4.0 → v10.6.0` 全部特性：四猫独立性格与正面头像、吃饱轻打嗝与「嗝」气泡、两步五指手手撸猫（七七 100% / 其余 30% 蹭手）、全员揣手手姿态（coco 50% 优先）、全房间抓挠物理与键盘/鼠标垫精准落点修复、单猫标签镜头持续跟随与取消条、**想上厕所度 (`toilet`) 数值与自动如厕触发**、以及**一次上厕所只产生一坨猫砂坨坨**机制。
- 红线资产 `js/cat_mesh_data.js` 保持原样未修改。

## 两个交付压缩包
1. `purr-mew-cafe-v10.6.0-pc-git.zip`：PC 端模块化源码包（含本文件与 `UPDATE_LOG_v10.6.0.md`，不含 `index_standalone.html` 与 `.git`）。
2. `purr-mew-cafe-v10.6.0-mobile-standalone.zip`：手机端 100% 离线单文件 `index_standalone.html` + `手机打开与更新说明.txt` + `UPDATE_LOG_v10.6.0.md`（支持 Android `content://` 与 `file://` 直接打开）。

## 变更文件清单
- 修改：`index.html`、`css/styles.css`、`js/hpa_pathfinder.js`、`js/decor_system.js`、`js/rooms_extra.js`、`js/rigged_cat_controller.js`、`js/main.js`、`GIT_COMMIT_HANDOFF.md`
- 新增：`js/assets/cat_avatars.js`、`js/cat_personality.js`、`UPDATE_LOG_v10.6.0.md`

## 推荐提交命令
```bash
git checkout dev && git pull origin dev
# 1. 解压 purr-mew-cafe-v10.6.0-pc-git.zip 覆盖仓库根目录
# 2. （如需同步托管离线单文件）将 mobile-standalone.zip 中的 index_standalone.html 放入根目录，或本地执行 node build_standalone.js 重新生成
git status
git add .
git commit -m "feat(v10.6.0): add cat toilet need & 1-clump litter box, camera follow, loaf/burp/pet-hand, and scratch physics fixes"
git push origin dev
```
