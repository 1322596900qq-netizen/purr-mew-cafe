/**
 * Purr Mew Cafe 猫咪 AI 状态机可视化、JSONL 日志与行为断言器 (?debug=cat)
 * 功能：
 *  1. ?debug=cat 开启每只猫的实时调试浮层（state / target / pathLen / stuck / needs / locks / blocker）
 *  2. 输出可解析 JSON Lines (JSONL) 日志缓冲
 *  3. 实时断言：
 *     - jitter_flicker：目标未达成但连续多帧位移 < ε 或原地高频反转
 *     - need_ignored：高需求 + 可用设施长期（>=25s）未触发对应任务
 *     - permanent_pending：任意异步状态/任务阶段超时未结束
 *     - invalid_target：猫坐标越界、NaN 或非跳跃/高台时异常悬空
 */
(function () {
  'use strict';
  if (window.__CatAIDebug) return;

  const params = new URLSearchParams(location.search || '');
  const enabledOverlay = (params.get('debug') || '').toLowerCase().includes('cat');

  const MAX_LOGS = 2000;
  const jsonlLines = [];
  const assertions = {
    jitter_flicker: [],
    need_ignored: [],
    permanent_pending: [],
    invalid_target: []
  };
  const stats = {
    ticks: 0,
    simTime: 0,
    tasksCompleted: { eat: 0, litter: 0, sleep: 0, play: 0, scratch_furniture: 0, ball: 0 },
    tasksAbandoned: 0,
    lastStates: Object.create(null)
  };

  // 每只猫的追踪器
  const trackers = new Map();
  let overlayEl = null;
  let lastOverlayRender = 0;

  function pushLog(type, catKey, payload) {
    const rec = Object.assign({
      ts: +stats.simTime.toFixed(2),
      type: type,
      cat: catKey || ''
    }, payload || {});
    const line = JSON.stringify(rec);
    jsonlLines.push(line);
    if (jsonlLines.length > MAX_LOGS) jsonlLines.shift();
    if (enabledOverlay && type.indexOf('ASSERT_') === 0) {
      console.warn('[CAT-AI-JSONL]', line);
    }
    return rec;
  }

  function recordAssertion(kind, catKey, payload) {
    const arr = assertions[kind];
    if (!arr) return;
    // 防刷屏：同猫同类断言 3s 内只记录 1 次
    const last = arr.length ? arr[arr.length - 1] : null;
    if (last && last.cat === catKey && (stats.simTime - last.ts) < 3.0) return;
    const rec = pushLog('ASSERT_' + kind.toUpperCase(), catKey, payload);
    arr.push(rec);
    if (arr.length > 200) arr.shift();
  }

  function ensureOverlay() {
    if (!enabledOverlay || overlayEl || !document.body) return;
    overlayEl = document.createElement('div');
    overlayEl.id = 'pm-cat-ai-debug';
    overlayEl.style.cssText =
      'position:fixed;right:6px;top:92px;z-index:99998;max-width:340px;' +
      'background:rgba(14,12,24,0.86);color:#e9e4ff;font:11px/1.38 monospace;' +
      'padding:7px 9px;border-radius:10px;pointer-events:none;white-space:pre;' +
      'border:1px solid rgba(186,148,255,0.45);box-shadow:0 4px 16px rgba(0,0,0,0.4);';
    document.body.appendChild(overlayEl);
  }

  function getTracker(key) {
    let tr = trackers.get(key);
    if (!tr) {
      tr = {
        key: key,
        posHist: [], // { t, x, z, yaw }
        stuckSec: 0,
        phaseKey: '',
        phaseSince: 0,
        lastMode: '',
        lastTaskKind: '',
        needTimers: { craving: 0, toilet: 0, sleepy: 0, play: 0 }
      };
      trackers.set(key, tr);
    }
    return tr;
  }

  function phaseTimeoutFor(taskKind, taskPhase, mode, modeDur) {
    if (taskPhase === 'approach') return 14.0;
    if (taskPhase === 'jumping_to_bed' || taskPhase === 'jumping_to_desk') return 6.0;
    if (taskPhase === 'enter_facility') return 4.5;
    if (taskPhase === 'play_reposition') return 6.5;
    if (taskPhase === 'eating') return 14.0;
    if (taskPhase === 'squat') return 8.0;
    if (taskPhase === 'bury') return 8.0;
    if (taskPhase === 'exit') return 6.0;
    if (taskPhase === 'sleeping') return Math.max(48.0, (modeDur || 36) + 12);
    if (taskPhase === 'playing' || taskPhase === 'scratching_furniture') return Math.max(38.0, (modeDur || 30) + 10);
    if (mode === 'jump') return 6.0;
    if (mode === 'call') return 11.0;
    if (mode === 'burp') return 4.0;
    if (mode === 'stretch') return 7.0;
    if (mode === 'pet') return 10.0;
    return 0;
  }

  function tick(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.cats)) return;
    const dt = snapshot.dt || 0.016;
    stats.ticks++;
    stats.simTime = typeof snapshot.simTime === 'number' ? snapshot.simTime : (stats.simTime + dt);

    const bounds = snapshot.bounds || null;
    const avail = snapshot.facilities || {};
    const lines = [];
    if (enabledOverlay) {
      lines.push('🐱 CAT AI DEBUG  t=' + stats.simTime.toFixed(1) + 's  room=' + (snapshot.roomId || ''));
    }

    for (let i = 0; i < snapshot.cats.length; i++) {
      const c = snapshot.cats[i];
      const tr = getTracker(c.key);
      const x = c.x, y = c.y, z = c.z;

      // 1) 状态变化记录 & 任务完成计数
      const curStateSig = c.mode + '|' + (c.taskKind || '') + '|' + (c.taskPhase || '') + '|' + (c.ballMode || '');
      if (tr.lastStateSig !== curStateSig) {
        if (tr.lastTaskKind && !c.taskKind) {
          if (tr.lastTaskPhase === 'eating' || tr.lastTaskPhase === 'exit' || tr.lastTaskPhase === 'sleeping' ||
              tr.lastTaskPhase === 'playing' || tr.lastTaskPhase === 'scratching_furniture') {
            stats.tasksCompleted[tr.lastTaskKind] = (stats.tasksCompleted[tr.lastTaskKind] || 0) + 1;
          } else {
            stats.tasksAbandoned++;
          }
        }
        pushLog('STATE', c.key, {
          from: tr.lastStateSig || '',
          to: curStateSig,
          pos: [+x.toFixed(2), +z.toFixed(2)],
          needs: c.needs
        });
        tr.lastStateSig = curStateSig;
        tr.lastTaskKind = c.taskKind || '';
        tr.lastTaskPhase = c.taskPhase || '';
        if (tr.lastBallMode === 'chase' && c.ballMode !== 'chase' && (stats.simTime - tr.phaseSince) <= 0.20) {
          tr.shortChaseCount = (tr.shortChaseCount || 0) + 1;
          if (tr.shortChaseCount >= 3) {
            recordAssertion('jitter_flicker', c.key, {
              reason: 'ball_chase_micro_flicker',
              shortChaseCount: tr.shortChaseCount,
              durSec: +(stats.simTime - tr.phaseSince).toFixed(3),
              pos: [+x.toFixed(2), +z.toFixed(2)]
            });
            tr.shortChaseCount = 0;
          }
        } else if (tr.lastBallMode === 'chase' && c.ballMode !== 'chase') {
          tr.shortChaseCount = 0;
        }
        tr.lastBallMode = c.ballMode || '';
        tr.phaseSince = stats.simTime;
      }

      // 2) 非法坐标/越界/NaN 断言
      if (!isFinite(x) || !isFinite(y) || !isFinite(z)) {
        recordAssertion('invalid_target', c.key, { reason: 'NaN_pos', x, y, z });
      } else if (bounds && !c.held && !c.jumping) {
        const margin = 0.55;
        if (x < bounds.minX - margin || x > bounds.maxX + margin || z < bounds.minZ - margin || z > bounds.maxZ + margin) {
          recordAssertion('invalid_target', c.key, { reason: 'out_of_bounds', pos: [+x.toFixed(2), +z.toFixed(2)], bounds });
        }
      }
      if (!c.held && !c.jumping && !c.perched && !c.inFacility && typeof c.groundY === 'number') {
        if (y > c.groundY + 0.55) {
          recordAssertion('invalid_target', c.key, { reason: 'floating_midair', y: +y.toFixed(2), groundY: +c.groundY.toFixed(2) });
        }
      }

      // 3) 永久 Pending 超时断言
      const phaseDur = stats.simTime - tr.phaseSince;
      const limit = phaseTimeoutFor(c.taskKind, c.taskPhase, c.mode, c.modeDuration);
      if (limit > 0 && phaseDur > limit && !c.held && !c.paused) {
        recordAssertion('permanent_pending', c.key, {
          state: curStateSig,
          elapsedSec: +phaseDur.toFixed(2),
          limitSec: limit,
          pos: [+x.toFixed(2), +z.toFixed(2)],
          target: c.target
        });
      }

      // 4) 原地抖动/闪烁断言（移动目标未达成但 2.5s 净位移 < 0.08m 或 1.5s 内高频左右甩头 >= 5 次）
      const movingIntent = (c.taskPhase === 'approach') || (c.ballMode === 'chase') || (c.mode === 'walk' && c.pathLen > 0);
      if (movingIntent && !c.held && !c.jumping && !c.paused) {
        tr.posHist.push({ t: stats.simTime, x, z, yaw: c.yaw || 0 });
        while (tr.posHist.length > 2 && (stats.simTime - tr.posHist[0].t) > 2.6) tr.posHist.shift();
        if (tr.posHist.length >= 4 && (stats.simTime - tr.posHist[0].t) >= 2.2) {
          const p0 = tr.posHist[0];
          const netD = Math.hypot(x - p0.x, z - p0.z);
          let pathTraveled = 0;
          let yawFlips = 0;
          let prevSign = 0;
          for (let k = 1; k < tr.posHist.length; k++) {
            const a = tr.posHist[k - 1], b = tr.posHist[k];
            pathTraveled += Math.hypot(b.x - a.x, b.z - a.z);
            let dyaw = ((b.yaw - a.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
            if (dyaw < -Math.PI) dyaw += Math.PI * 2;
            if (Math.abs(dyaw) > 0.35) {
              const sg = dyaw > 0 ? 1 : -1;
              if (prevSign && sg !== prevSign) yawFlips++;
              prevSign = sg;
            }
          }
          if (netD < 0.08) {
            tr.stuckSec += dt;
            if (tr.stuckSec >= 1.2) {
              recordAssertion('jitter_flicker', c.key, {
                reason: yawFlips >= 4 ? 'oscillation_flicker' : 'stalled_in_place',
                state: curStateSig,
                netD: +netD.toFixed(3),
                pathTraveled: +pathTraveled.toFixed(3),
                yawFlips: yawFlips,
                pos: [+x.toFixed(2), +z.toFixed(2)],
                target: c.target,
                blocker: c.blocker || ''
              });
            }
          } else {
            tr.stuckSec = Math.max(0, tr.stuckSec - dt * 2);
          }
        }
      } else {
        tr.posHist.length = 0;
        tr.stuckSec = 0;
      }

      // 5) 高需求未执行断言（有可用空闲设施且未被玩家抱/摸，持续 >= 28s 仍不处理）
      if (!c.held && !c.paused && c.mode !== 'pet' && c.needs) {
        const n = c.needs;
        // Craving
        if (n.craving >= 65 && avail.freeFoodBowl && c.taskKind !== 'eat' && c.taskKind !== 'litter') {
          tr.needTimers.craving += dt;
          if (tr.needTimers.craving >= 28.0) {
            recordAssertion('need_ignored', c.key, { need: 'craving', value: n.craving, state: curStateSig, locks: c.locks });
            tr.needTimers.craving = 0;
          }
        } else {
          tr.needTimers.craving = 0;
        }
        // Toilet
        if (n.toilet >= 85 && avail.freeLitterBox && c.taskKind !== 'litter' && c.taskKind !== 'eat') {
          tr.needTimers.toilet += dt;
          if (tr.needTimers.toilet >= 28.0) {
            recordAssertion('need_ignored', c.key, { need: 'toilet', value: n.toilet, state: curStateSig, locks: c.locks });
            tr.needTimers.toilet = 0;
          }
        } else {
          tr.needTimers.toilet = 0;
        }
      }

      stats.lastStates[c.key] = {
        mode: c.mode,
        task: c.taskKind ? (c.taskKind + ':' + c.taskPhase) : (c.ballMode === 'chase' ? 'ball:chase' : '-'),
        pos: [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)],
        target: c.target,
        pathLen: c.pathLen || 0,
        stuckSec: +tr.stuckSec.toFixed(2),
        needs: c.needs,
        locks: c.locks || [],
        blocker: c.blocker || ''
      };

      if (enabledOverlay) {
        const n = c.needs || {};
        const tgtStr = c.target ? ('(' + c.target[0].toFixed(1) + ',' + c.target[1].toFixed(1) + ')') : '-';
        lines.push(
          c.name + ' [' + c.mode + '/' + (c.taskKind ? c.taskKind + ':' + c.taskPhase : (c.ballMode === 'chase' ? 'ball' : '-')) + ']\n' +
          '  tgt=' + tgtStr + ' pLen=' + (c.pathLen || 0) + ' stk=' + tr.stuckSec.toFixed(1) + 's blk=' + (c.blocker || '-') + '\n' +
          '  馋' + (n.craving || 0) + ' 厕' + (n.toilet || 0) + ' 困' + (n.sleepy || 0) + ' 玩' + (n.play || 0) + ' 心' + (n.mood || 0) +
          ' [' + ((c.locks || []).join(',') || 'free') + ']'
        );
      }
    }

    if (enabledOverlay) {
      ensureOverlay();
      const now = performance.now();
      if (overlayEl && now - lastOverlayRender > 220) {
        lastOverlayRender = now;
        const aTotal = assertions.jitter_flicker.length + assertions.need_ignored.length +
                       assertions.permanent_pending.length + assertions.invalid_target.length;
        lines.push('ASSERT total=' + aTotal +
          ' jit=' + assertions.jitter_flicker.length +
          ' need=' + assertions.need_ignored.length +
          ' pend=' + assertions.permanent_pending.length +
          ' inv=' + assertions.invalid_target.length);
        overlayEl.textContent = lines.join('\n');
      }
    }
  }

  function reset() {
    trackers.clear();
    jsonlLines.length = 0;
    assertions.jitter_flicker.length = 0;
    assertions.need_ignored.length = 0;
    assertions.permanent_pending.length = 0;
    assertions.invalid_target.length = 0;
    stats.ticks = 0;
    stats.tasksCompleted = { eat: 0, litter: 0, sleep: 0, play: 0, scratch_furniture: 0, ball: 0 };
    stats.tasksAbandoned = 0;
  }

  function getSummary() {
    return {
      simTime: +stats.simTime.toFixed(2),
      ticks: stats.ticks,
      tasksCompleted: Object.assign({}, stats.tasksCompleted),
      tasksAbandoned: stats.tasksAbandoned,
      assertionCounts: {
        jitter_flicker: assertions.jitter_flicker.length,
        need_ignored: assertions.need_ignored.length,
        permanent_pending: assertions.permanent_pending.length,
        invalid_target: assertions.invalid_target.length,
        total: assertions.jitter_flicker.length + assertions.need_ignored.length +
               assertions.permanent_pending.length + assertions.invalid_target.length
      },
      assertions: {
        jitter_flicker: assertions.jitter_flicker.slice(0, 15),
        need_ignored: assertions.need_ignored.slice(0, 15),
        permanent_pending: assertions.permanent_pending.slice(0, 15),
        invalid_target: assertions.invalid_target.slice(0, 15)
      },
      lastStates: stats.lastStates,
      logCount: jsonlLines.length
    };
  }

  window.__CatAIDebug = {
    enabled: enabledOverlay,
    tick: tick,
    reset: reset,
    pushLog: pushLog,
    getSummary: getSummary,
    getJSONL: function (limit) {
      const arr = limit ? jsonlLines.slice(-limit) : jsonlLines;
      return arr.join('\n');
    }
  };
})();
