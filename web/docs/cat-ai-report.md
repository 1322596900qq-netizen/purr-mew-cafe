# Purr Mew Cafe 猫咪 AI 逻辑漏洞与卡顿诊断及修复报告

> 覆盖分支：`perf/unity-port`  
> 诊断工具：`web/tools/cat_ai_diag.js`（`?debug=cat` 实时状态机浮层 + JSONL 日志 + 4 类运行期断言）  
> 自动化矩阵：`web/tools/run_cat_ai_matrix.mjs`（7 项必测冲突用例 + 20× 加速 30 分钟/1800s 确定性回归 `--seed=123`）  
> 原始证据 JSON：`web/tools/results/cat_ai_before.json`、`web/tools/results/cat_ai_after.json`

---

## 一、复现方式与观测体系

```bash
# 运行 7 项冲突矩阵 + 20x 加速 30 分钟长跑回归（确定性种子 123）
node web/tools/run_cat_ai_matrix.mjs --label=cat_ai_after --seed=123

# 页面交互式调试浮层
# 访问 http://127.0.0.1:<port>/index.html?debug=cat&seed=123&speed=5
```

`web/tools/cat_ai_diag.js` 每模拟 tick 对全部四只猫实时检查 4 类行为断言，同时记录可解析 JSONL 状态迁移流：
1. **`jitter_flicker`**：移动意图下 2.2s 净位移 `< 0.08m` 且持续卡顿、原地高频甩头、或追球 `<= 0.20s` 微闪退连续发生 ≥ 3 次；
2. **`need_ignored`**：饥饿（`craving ≥ 65`）或如厕（`toilet ≥ 85`）且存在空闲可用设施，持续 `≥ 28s` 未响应；
3. **`permanent_pending`**：任意异步阶段（`approach`、`jumping_to_bed`、`jumping_to_desk`、`enter_facility`、`play_reposition`、`exit`、`jump` 等）超时未结束；
4. **`invalid_target`**：坐标出现 `NaN`、越出 `room.bounds`、或非高台/跳跃状态下异常悬空（`y > groundY + 0.55m`）。

---

## 二、已定位并修复的 6 类核心 AI 逻辑漏洞（症状 → 精确代码定位 → 修复）

### 漏洞 #1：系统间并发抢占 —— 玩具球劫持正在吃饭/如厕的猫 + 自主生活 AI 无视追球锁
- **症状**：猫正在猫粮盆前吃饭或赶往猫砂盆途中，滚过的玩具球会强行清空其任务将其劫持去追球；反之追球时自主生活 AI 也会覆写猫状态。
- **定位**：
  - `web/js/main.js:375-380`：`ToyBallSystem.init` 的 `isCatFree(c)` 仅排除了 `sleep/jump/held/pet`，**未检查 `catTasks.has(c)`、`perchedCats.has(c)`、`activeJumps.has(c)`、`activePetHand` 及 `eat/scratch*/burp/call` 模式**。
  - `web/js/main.js:4077`：`updateAutoCatLife()` 未检查 `window.__BALL_BUSY_CATS.has(c)`。
- **修复**：统一收口 `isCatFree` 与 `isCatBusy` 仲裁边界，仅真正游离（`idle/walk/loaf/groom/stretch` 且无 `catTasks`/高台/跳跃/抚摸/冷却）才可响应玩具球；`updateAutoCatLife` 跳过追球猫；高优先级生理需求抢占时通过新增 `ToyBallSystem.releaseCat(c, cool)` 优雅释放球锁。

### 漏洞 #2：追球距离误判 + 墙角微闪（0.05s 反复进入/退出追球）
- **症状**：30 分钟长跑 JSONL 频繁出现麻薯/奶油每隔 1.5s 在 `0.05s`（单 tick）内 `idle → walk|chase → idle` 反复鬼畜闪拍，甚至球卡在障碍物/墙角不可走区域仍隔空触发拍球。
- **定位**：
  - `web/js/main.js:321-347`：`ballWalkTo()` 使用现实墙钟 `performance.now()`（与倍速不一致）、每 700ms 重寻路就无条件调用 `c.setMode('walk')` 重置步态，且返回的是**路径终点到猫的距离**而非**球到猫的真实世界距离**。
  - `web/js/toy_ball.js:459-482`：用路径终点距离 `< ball.r * 2.2 + 0.35` 判定命中，且缺少位移卡死看门狗。
- **修复**：`ballWalkTo` 改用 `_simTime` 且仅在非 `walk` 时切模式；`toy_ball.js` 改用猫与球的真实距离 `realDist` 判定拍球，并加入 2.2s 位移卡死检测、8.5s 追球总超时，以及“到达最近可行走边仍够不着球”时立刻放弃并拉长冷却至 10s；同时过滤停在不可达角落的静止球。

### 漏洞 #3：多猫争抢同一设施（“群众上访”空转）与先删任务后分配缺陷
- **症状**：多只猫同时高饥饿或高如厕去抢唯一猫粮盆/猫砂盆时，排队中的猫每帧被强行 `clearCatTask()` 清空原任务再分配失败，造成大量无效任务中断（30 分钟内废弃任务 82–87 次）与行为抖动。
- **定位**：
  - `web/js/main.js:3958-3969`、`4007-4035`：饥饿/如厕调度在调用 `assignBestFacilityTask` 之前就先调用了 `clearCatTask(c)`；如厕分支未校验槽位空闲（缺少 `hasFreeLitterBox()`）；失败后无退避。
  - `web/js/main.js:3641-3644`：如厕 `exit` 阶段结束只调用了 `clearCatTask(c)`，漏掉 `c.setMode('idle')` 和 `scheduleNextAutoIdle(c)`。
- **修复**：新增 `hasFreeLitterBox()`，严格按优先级（如厕 ≥82 > 饥饿 ≥50 > 常规如厕/吃饭 > 玩耍/睡觉）**先确认存在空闲槽位并尝试原子分配，失败时保留原任务并施加 2.5s 退避 `c._facilityBackoff`**；补全如厕 `exit` 结束后的 `scheduleNextAutoIdle` 与 `setMode('idle')`。

### 漏洞 #4：异步阶段永久 Pending 漏洞（`jumping_to_bed` / `jumping_to_desk` / `approach` / `activeJumps`）
- **症状**：如果猫上床/上桌跳跃被中途打断导致 `onLand` 回调未触发，`catTasks` 将永久停留在 `jumping_to_bed`；`approach` 阶段若猫沿障碍物慢慢蹭行每次超过 8cm，4.2s 停滞计时不断被清零，导致长时间（>14s）无法结束。
- **定位**：
  - `web/js/main.js:3167, 3352, 3451`：`updateCatTasks` 根本没有 `jumping_to_bed` / `jumping_to_desk` 处理分支。
  - `web/js/main.js:3096-3117`：`approach` 仅有相对位移 `stallTimer`，缺少绝对总时长超时上限。
- **修复**：为全部异步阶段补齐硬超时与自动回退 `idle`：
  - `jumping_to_bed` / `jumping_to_desk`：跳跃丢失 0.35s 或总时长 ≥ 4.5s 自动回退；
  - `approach`：新增绝对超时 `11.5s`（停滞阈值同步收紧至 `3.2s`）；
  - `play_reposition` / `enter_facility`：预计时长 + `1.5s` 硬上限；
  - `activeJumps`：全局 `4.5s` 超时安全落地兜底。

### 漏洞 #5：高台猫忽略急需如厕 + 跳上越界家具（`xmas_duplex` `z=6.2 > maxZ=5.2`）
- **症状**：被放到高处（二层阁楼/沙发/茶几）的猫在 `toilet=100%` 时完全不跳下，一直憋着直到高台定时器结束；且 `xmas_duplex` 静态障碍物中包含超出房间有效边界的沙发中心点（`z=6.2`），导致跳跃与落点触发大量 `out_of_bounds` 越界断言。
- **定位**：
  - `web/js/main.js:4026`：`if (!perchedCats.has(tc))` 直接跳过高台猫，未实现跳下接如厕逻辑。
  - `web/js/main.js:2352, 3854, 5050`：`startCatJump`、`tryAutonomousJump`、`_findPerchSpot` 均未校验目标点是否在 `room.bounds` 内。
- **修复**：新增 `wantToiletAfterJump` 集合，高台猫 `toilet ≥ 82` 立即触发安全 `findJumpDownLanding` 下跳并落地即刻入盆；新增 `isPointInRoomBounds(x, z, pad)` 在所有起跳/高台选点处过滤越界坐标。

### 漏洞 #6：PBD 微穿透切向滑移抖动 + 切房/告别状态复位不彻底
- **症状**：两猫在设施边缘 0.5mm 轻微接触时即被施加 `1.8cm` 恒定切向推力，引发停靠时来回晃动；切房或告别中断时 `wantEatAfterJump`、`ballWalkPaths`、`activePetHand`、`catAutoState` 等状态残留。
- **定位**：`web/js/collision_system.js:196, 214-222`；`web/js/main.js:1025-1030, 1584-1624, 5191`。
- **修复**：在 `collision_system.js` 引入 `deadzone = 0.014 * avgSr` 穿透死区与渐进切向滑移（仅 `pen > 0.024 * avgSr` 启动，取消恒定 `+0.018` 跃变）；在 `main.js` 抽象统一 `resetAllCatAI()`，覆盖切房、重烘焙 HPA、告别开始/取消/结束全部入口。

---

## 三、修复前后自动化验证结果对比

### 3.1 7 项必测冲突场景矩阵（`--seed=123`）

| 冲突用例 | 修复前 (`cat_ai_before`) | 修复后 (`cat_ai_after`) | 关键指标变化 |
|---|---|---|---|
| **C1. 多猫争同一设施（群众上访）** | **FAIL**（`jitter_flicker=1`, `relievedCats=2`） | **PASS**（0 断言，`fedCats=3, relievedCats=3`） | 4 猫有序轮流进食/如厕，无空转抖动 |
| **C2. 猫 vs 玩具球（防劫持 + 死角球）** | **FAIL**（进食中被球劫持 `hijacked=true`） | **PASS**（`hijacked=false`, 0 断言） | 进食/如厕受保护，墙角球快速放弃 |
| **C3. 猫 vs 家具碰撞体（窄道新增家具）** | PASS | **PASS**（0 断言） | 动态绕障与回退稳定 |
| **C4. 猫 vs 地毯/高低台阶（樱花庭院）** | PASS | **PASS**（0 断言） | 跨高度面无 Y 闪烁/悬空 |
| **C5. 拖猫到高台 + 急需如厕** | **FAIL**（`perched=true, toilet=100, need_ignored=1, invalid_target=10`） | **PASS**（`perched=false, toilet=45`, 0 断言） | 自动下跳并完成如厕，且不选越界高台 |
| **C6. 提猫过程中切房** | PASS（此前受残留断言波及） | **PASS**（`lifted=false, controlsEnabled=true`, 0 断言） | 全部锁与队列彻底复位 |
| **C7. 告别暂停/恢复 + 跳跃挂起自愈** | **FAIL**（`jumping_to_bed` 永久卡死，`permanent_pending=2`） | **PASS**（超时自动回退 `null`, 0 断言） | 异步状态不再永久 pending |
| **冲突通过率** | **3/7 ~ 4/7（43%~57%）** | **7/7（100%）** | **全部冲突用例 100% 通过** |

### 3.2 20× 加速 30 分钟长跑回归（1800s 模拟、36,000 ticks、`--seed=123`）

| 指标 | 修复前 (`cat_ai_before`) | 修复后 (`cat_ai_after`) | 改善 |
|---|---:|---:|---|
| 总体结论 | **FAIL** | **PASS** | 通过 |
| `jitter_flicker` 断言数 | **3**（追球 0.05s 微闪） | **0** | **-100%** |
| `need_ignored` 断言数 | 0 | **0** | 0 忽略 |
| `permanent_pending` 断言数 | **1**（`approach` 14.05s 卡顿） | **0** | **-100%** |
| `invalid_target` 断言数 | 0 | **0** | 0 越界/悬空 |
| 废弃任务数 `tasksAbandoned` | **82** | **47** | **-42.7%** |
| 正常完成如厕/干饭/睡觉/玩耍 | 3 / 55 / 31 / 17 | **50 / 52 / 22 / 19** | 如厕闭环完全恢复 |
| 页面异常 `pageExceptions` | 0 | **0** | 零异常 |
