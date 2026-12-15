# Purr Mew Cafe v10.8.3 更新日志（根治真实拖拽松手失效 Bug）

## v10.8.3 核心根因修复（复盘实机录屏）
1. **根治「红圈/近距离松手后不触发玩耍/睡觉」的致命时序 Bug**：
   - **真正根因**：在真实手指松手事件 `finishPointerUp` 中，原本先调用了 `handleCatDroppedNearFurniture`，6 行之后才把 `holdState.lifted = false; holdState.cat = null;` 清掉。导致内部调用 `assignFacilityTask` 时第一行检查 `(holdState.lifted && holdState.cat === c)` 永远为 `true` 而直接 `return false` 静默拦截！之前用调试函数测试时没有经过 `holdState.lifted = true`，所以漏过了这个真机必现 Bug。
   - **修复**：改为在 `finishPointerUp` 中**先清除 `holdState.lifted / cat`**，再触发 1.3m 吸附判定与任务分配，并用真实 `finishPointerUp` 全链路测试验证通过。
2. **补全所有玩具类型支持**：
   - `DROP_FACILITY_MAP` 原本只写了 `scratch_ball`（玩具球），漏了 `cat_tree`（猫爬架）和 `scratch_board`（瓦楞猫抓板）。现已全部加入，扔到任意玩具 1.3m 内且 `想玩 ≥ 50%` 均会触发玩耍。
3. **防止自动干饭打断玩家刚放下的任务**：
   - 玩家手动放下触发的任务打上 `playerDirected = true` 标记，`updateCravingAndAutoEat` 不再在 1 秒后把刚放去玩耍/睡觉的猫抢去吃饭。
4. **红圈直接放在设施正上方落点优化**：
   - 放在猫窝/猫砂盆/玩具正上方（红圈碰撞）松手时，不再弹回很远的 `lastValidX/Z`，而是直接落在设施旁最近可行走点并平滑步入中心（即使 HPA 临时未连通也会直接步入猫窝/猫砂盆中心）。

## 已包含功能（v10.8.0 ~ v10.8.2）
- 1.3m 吸附半径 + 需求 ≥ 50% 统一阈值（困困 / 如厕 / 想玩 / 馋度）。
- 猫砂盆进盆正中心拉屎 → 前爪刨砂埋坨坨 → 平滑走出；猫窝钻进正中心蜷睡。
- 修复满心情依然流泪的 `🥹` 气泡 Bug。
