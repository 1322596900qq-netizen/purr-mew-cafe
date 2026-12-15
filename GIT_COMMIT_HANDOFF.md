# Git Commit Handoff (v10.8.4)

- 基于远端 `dev`：`953115f`（v10.7.1 碰撞体校准），保留 `rooms_extra.js` / `rooms_top4.js` / `sooah_room.js` 的 v10.7.1 数值。
- v10.8.0 ~ v10.8.3 源码由 v10.8.3 单文件 `index_standalone.html` 无损还原（重新拼接与原单文件逐字节一致），改动文件：`index.html`、`css/styles.css`、`js/cat_personality.js`、`js/rigged_cat_controller.js`、`js/main.js`，新增 `UPDATE_LOG_v10.8.3.md`。
- v10.8.4 只改 `js/main.js`：猫抓球/猫爬架 360° 槽位与站位搜索、玩家放下任务绝不静默取消、绕球平滑走位；新增 `UPDATE_LOG_v10.8.4.md`。
- 红线资产 `js/cat_mesh_data.js` 未修改；全部 js 通过 `node --check`。
- `index_standalone.html` 已在 .gitignore 中，按惯例不提交（包内附带的是最新生成版，供手机体验）。

## 推荐提交
```bash
git checkout dev && git pull origin dev
git add -A
git commit -m "feat(v10.8.4): restore v10.8.0-v10.8.3 (sleepy/play needs, litter & bed enter_facility, drag-drop snapping) and fix scratch_ball play spot 360° search"
```
