/**
 * v10.9.0 告别流程（FarewellFlow）
 * ------------------------------------------------------------------
 * 「只想要猫咖？不想要与小陈的回忆？」按钮 → 一连串游戏内弹窗 → 两个分支 →
 * 只有点击【将小陈归于人海】后才真正执行删除（阻塞式百分比进度条）。
 * 结果写入 localStorage（purr_mew_farewell_v1），刷新 / 重新打开后保持。
 *
 * 调试重置（不在 UI 上暴露）：
 *   - URL 参数 ?resetMemories=1
 *   - window._behaviorDebug.resetMemories()  或  window.FarewellFlow.debugReset()
 */
window.FarewellFlow = (function () {
  'use strict';

  const KEY = 'purr_mew_farewell_v1';
  const ALBUM_DB = 'cat_house_photo_album_v1';
  const WALL_NOTE_KEY = 'cat_house_photo_wall_note_v1';
  const FAREWELL_IMG = 'assets/farewell_suitcase.png';

  // A2 散落话语（简爱式白底细边框小横条）—— 可点，点了只淡出消失
  const A2_ECHOES = [
    { text: '我需要你...', x: 3, y: 7, rot: -5 },
    { text: '别留下我一个人...', x: 48, y: 5, rot: 3 },
    { text: '我舍不得你...', x: 6, y: 16, rot: 4 },
    { text: '求你回来我身边', x: 55, y: 14, rot: -3 },
    { text: '"我们别勉强下去了..."', x: 2, y: 26, rot: -2 },
    { text: '我不能没有你', x: 58, y: 24, rot: 5 },
    { text: '让我想想办法...', x: 4, y: 72, rot: 3 },
    { text: '我还爱你...', x: 62, y: 70, rot: -4 },
    { text: '不要离开我...', x: 8, y: 82, rot: -3 },
    { text: '求你不要走...', x: 52, y: 84, rot: 4 }
  ];

  let hooks = {};
  let running = false;
  let currentStep = null;
  let choice = { branch: null, deleteMochi: false };
  let rootEl = null;
  let dimEl = null;

  // ---------- 状态 ----------
  function getState() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const st = JSON.parse(raw);
        if (st && st.done) return st;
      }
    } catch (e) {}
    return { done: false, deleteMochi: false, branch: null };
  }
  function isDone() { return !!getState().done; }

  function wipeDebugState() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    try { localStorage.removeItem(WALL_NOTE_KEY); } catch (e) {}
    return new Promise((resolve) => {
      try {
        if (typeof indexedDB === 'undefined') { resolve(); return; }
        const req = indexedDB.deleteDatabase(ALBUM_DB);
        const t = setTimeout(resolve, 1500);
        req.onsuccess = req.onerror = req.onblocked = function () { clearTimeout(t); resolve(); };
      } catch (e) { resolve(); }
    });
  }

  // ?resetMemories=1 —— 在 main.js 创建猫之前同步生效（localStorage 同步清除）
  try {
    const qs = new URLSearchParams(window.location.search || '');
    if (qs.get('resetMemories') === '1') {
      wipeDebugState();
      qs.delete('resetMemories');
      const rest = qs.toString();
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + (window.location.hash || ''));
      }
      console.info('[FarewellFlow] resetMemories=1：已恢复到告别前状态');
    }
  } catch (e) {}

  // ---------- UI ----------
  function ensureRoot() {
    if (rootEl) return rootEl;
    dimEl = document.createElement('div');
    dimEl.id = 'fw-dim';
    document.body.appendChild(dimEl);
    rootEl = document.createElement('div');
    rootEl.id = 'fw-root';
    rootEl.className = 'fw-root hidden';
    document.body.appendChild(rootEl);
    // 阻止事件穿透到 3D 场景
    ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'wheel', 'click'].forEach((ev) => {
      rootEl.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
    });
    return rootEl;
  }

  function setDim(level) {
    ensureRoot();
    dimEl.className = level ? ('fw-dim-on fw-dim-' + level) : '';
    if (typeof hooks.dimScene === 'function') {
      try { hooks.dimScene(level === 'deep' ? 0.32 : (level === 'soft' ? 0.7 : 1.0)); } catch (e) {}
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  }

  // opts: { id, text, buttons:[{label, kind, onClick}], image, tremble, celebrate }
  function showStep(opts) {
    const root = ensureRoot();
    currentStep = opts.id;
    root.className = 'fw-root'
      + (opts.tremble ? ' fw-trembling' : '')
      + (opts.softBless ? ' fw-soft-bless' : '')
      + (opts.finalTremble ? ' fw-final-tremble' : '');
    root.setAttribute('data-step', opts.id);
    let html = '<div class="fw-backdrop"></div>';
    // softBless：不再铺满屏彩带；只在顶部放一行装饰 emoji
    html += '<div class="fw-card" role="dialog" aria-modal="true">';
    if (opts.image) html += '<div class="fw-img-wrap"><img class="fw-img" alt="" src="' + opts.image + '"></div>';
    if (opts.emoji) {
      if (opts.softBless) {
        // 五个独立 emoji，🥹 放大放中间偏后更显眼
        const parts = Array.from(opts.emoji);
        // opts.emoji is a string of emoji (may be multi-codepoint); split carefully
        const list = [];
        try {
          // Prefer Intl.Segmenter when available
          if (typeof Intl !== 'undefined' && Intl.Segmenter) {
            for (const s of new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(opts.emoji)) list.push(s.segment);
          } else {
            list.push(...parts);
          }
        } catch (e) { list.push('🎉','💐','🥳','✨','🥹'); }
        html += '<div class="fw-emoji fw-bless-row" aria-hidden="true">';
        list.forEach((ch) => {
          const big = ch === '🥹' ? ' fw-emo-big' : '';
          html += '<span class="fw-tremble-e' + big + '">' + ch + '</span>';
        });
        html += '</div>';
      } else {
        html += '<div class="fw-emoji"><span class="fw-tremble-e">' + opts.emoji + '</span></div>';
      }
    }
    html += '<div class="fw-text"><span class="fw-tremble-t">' + escapeHtml(opts.text) + '</span></div>';
    html += '<div class="fw-btns">';
    opts.buttons.forEach((b, i) => {
      html += '<button class="fw-btn ' + (b.kind || '') + ' fw-tremble-b' + (i + 1) + '" data-fw-btn="' + i + '"><span>' + escapeHtml(b.label) + '</span></button>';
    });
    html += '</div></div>';
    // A2：弹窗周围散落简爱式白底小横条（不挡住真按钮）
    if (opts.tremble && opts.echoes) {
      html += '<div class="fw-echoes" aria-hidden="false">';
      opts.echoes.forEach((ec, i) => {
        html += '<button type="button" class="fw-echo" data-fw-echo="' + i + '"'
          + ' style="left:' + ec.x + '%;top:' + ec.y + '%;--fw-erot:' + ec.rot + 'deg">'
          + '<span>' + escapeHtml(ec.text) + '</span></button>';
      });
      html += '</div>';
    }
    root.innerHTML = html;

    // 散落话语：点了只淡出消失，不改变流程
    root.querySelectorAll('[data-fw-echo]').forEach((el) => {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        if (el.classList.contains('fw-echo-gone')) return;
        el.classList.add('fw-echo-gone');
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 420);
      });
    });

    // 真按钮：A2 需要点两次同一按钮才确认（第一次只加深颜色）
    let primedBtn = -1;
    root.querySelectorAll('[data-fw-btn]').forEach((el) => {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        const idx = Number(el.getAttribute('data-fw-btn'));
        const b = opts.buttons[idx];
        if (!b || typeof b.onClick !== 'function') return;
        if (opts.requireDoubleConfirm) {
          if (primedBtn !== idx) {
            root.querySelectorAll('.fw-btn').forEach((x) => x.classList.remove('fw-btn-primed'));
            el.classList.add('fw-btn-primed');
            primedBtn = idx;
            return; // 第一次无效，只变深
          }
        }
        b.onClick();
      });
    });
    if (opts.tremble) startJitter();
    else if (opts.finalTremble) startFinalTremble();
    else stopJitter();
  }

  // A2：细小快速发抖 + 按钮慢慢「跑调」躲开（有上限，始终点得到）
  let jitterTimer = null;
  let jitterT0 = 0;
  const btnDrift = []; // per-button slow offsets
  function startJitter() {
    stopJitter();
    jitterT0 = performance.now();
    btnDrift.length = 0;
    const btns = rootEl ? rootEl.querySelectorAll('.fw-btn') : [];
    btns.forEach((_, i) => {
      // 两个按钮反向跑调：一个往左上倾斜，一个往右下倾斜
      const dir = (i % 2 === 0) ? -1 : 1;
      btnDrift.push({
        x: 0, y: 0, rot: 0,
        vx: dir * (0.012 + Math.random() * 0.008),
        vy: (i % 2 === 0 ? -0.008 : 0.010) * (0.7 + Math.random() * 0.6),
        vr: dir * (0.008 + Math.random() * 0.006)
      });
    });
    jitterTimer = setInterval(function () {
      if (!rootEl) return;
      const elapsed = (performance.now() - jitterT0) / 1000;
      // 文案与 emoji：细小、快速、不规则发抖
      rootEl.querySelectorAll('.fw-tremble-t, .fw-tremble-e').forEach((el) => {
        const dx = (Math.random() - 0.5) * 1.6;
        const dy = (Math.random() - 0.5) * 1.4;
        const rot = (Math.random() - 0.5) * 0.9;
        el.style.setProperty('--fw-jx', dx.toFixed(2) + 'px');
        el.style.setProperty('--fw-jy', dy.toFixed(2) + 'px');
        el.style.setProperty('--fw-jr', rot.toFixed(2) + 'deg');
      });
      // 散落话语也轻轻发抖
      rootEl.querySelectorAll('.fw-echo:not(.fw-echo-gone)').forEach((el) => {
        const dx = (Math.random() - 0.5) * 1.4;
        const dy = (Math.random() - 0.5) * 1.2;
        const rot = (Math.random() - 0.5) * 0.8;
        el.style.setProperty('--fw-jx', dx.toFixed(2) + 'px');
        el.style.setProperty('--fw-jy', dy.toFixed(2) + 'px');
        el.style.setProperty('--fw-jr', rot.toFixed(2) + 'deg');
      });
      // 按钮：发抖 + 慢慢跑调（带一点迟疑的停顿感）
      const hesitate = (Math.sin(elapsed * 0.7) * 0.5 + 0.5) > 0.18; // 偶尔几乎停住
      rootEl.querySelectorAll('.fw-btn').forEach((el, i) => {
        const d = btnDrift[i] || (btnDrift[i] = { x: 0, y: 0, rot: 0, vx: 0.01, vy: 0.01, vr: 0.01 });
        if (hesitate) {
          d.x += d.vx;
          d.y += d.vy;
          d.rot += d.vr;
          // 上限：不出弹窗、仍可点
          d.x = Math.max(-18, Math.min(18, d.x));
          d.y = Math.max(-10, Math.min(14, d.y));
          d.rot = Math.max(-7, Math.min(7, d.rot));
          // 到边界后轻微反弹，像在犹豫
          if (Math.abs(d.x) >= 17.5) d.vx *= -0.6;
          if (Math.abs(d.y) >= 9.5) d.vy *= -0.6;
          if (Math.abs(d.rot) >= 6.5) d.vr *= -0.55;
        }
        const jx = (Math.random() - 0.5) * 1.8;
        const jy = (Math.random() - 0.5) * 1.5;
        const jr = (Math.random() - 0.5) * 1.0;
        el.style.setProperty('--fw-jx', (d.x + jx).toFixed(2) + 'px');
        el.style.setProperty('--fw-jy', (d.y + jy).toFixed(2) + 'px');
        el.style.setProperty('--fw-jr', (d.rot + jr).toFixed(2) + 'deg');
      });
    }, 55); // 更快的细抖
  }
  function stopJitter() {
    if (jitterTimer) { clearInterval(jitterTimer); jitterTimer = null; }
    btnDrift.length = 0;
  }

  // A3 / B3：【将小陈归于人海】细小舍不得的抖（文字与按钮一起微微抖）
  function startFinalTremble() {
    stopJitter();
    jitterTimer = setInterval(function () {
      if (!rootEl) return;
      rootEl.querySelectorAll('.fw-tremble-t, .fw-tremble-e, .fw-btn').forEach((el) => {
        const dx = (Math.random() - 0.5) * 1.2;
        const dy = (Math.random() - 0.5) * 1.0;
        const rot = (Math.random() - 0.5) * 0.7;
        el.style.setProperty('--fw-jx', dx.toFixed(2) + 'px');
        el.style.setProperty('--fw-jy', dy.toFixed(2) + 'px');
        el.style.setProperty('--fw-jr', rot.toFixed(2) + 'deg');
      });
    }, 70);
  }

  function confettiHtml() {
    // 只在左右两侧飘落，中间留给弹窗；整层在 .fw-card 后面（z-index 更低）
    const colors = ['#f7a072', '#f4d06f', '#9ad1d4', '#f2a7c3', '#b8e0a8', '#c7b5f2'];
    const emo = ['🎉', '💐', '🎊', '✨', '🥳', '💖'];
    let s = '';
    function sideLeft() { return (Math.random() * 16).toFixed(1); }          // 0~16%
    function sideRight() { return (84 + Math.random() * 14).toFixed(1); }    // 84~98%
    for (let k = 0; k < 10; k++) {
      const left = (k % 2 === 0) ? sideLeft() : sideRight();
      const drift = ((Math.random() - 0.5) * 28).toFixed(1) + 'px';
      s += '<b style="left:' + left + '%;--fw-drift:' + drift + ';animation-delay:' + (Math.random() * 2.8).toFixed(2) + 's;animation-duration:' + (4.2 + Math.random() * 2.2).toFixed(2) + 's">' + emo[k % emo.length] + '</b>';
    }
    for (let i = 0; i < 36; i++) {
      const left = (i % 2 === 0) ? sideLeft() : sideRight();
      const delay = (Math.random() * 2.8).toFixed(2);
      const dur = (3.6 + Math.random() * 2.6).toFixed(2);
      const drift = ((Math.random() - 0.5) * 36).toFixed(1) + 'px';
      const w = 5 + Math.floor(Math.random() * 5);
      const h = 9 + Math.floor(Math.random() * 7);
      s += '<i style="left:' + left + '%;--fw-drift:' + drift + ';animation-delay:' + delay + 's;animation-duration:' + dur + 's;background:' + colors[i % colors.length] + ';width:' + w + 'px;height:' + h + 'px"></i>';
    }
    return s;
  }

  function closeUi() {
    stopJitter();
    currentStep = null;
    if (rootEl) { rootEl.className = 'fw-root hidden'; rootEl.innerHTML = ''; }
    setDim(null);
    running = false;
  }

  // ---------- 流程 ----------
  function start() {
    if (running || isDone()) return false;
    running = true;
    choice = { branch: null, deleteMochi: false };
    if (typeof hooks.onStart === 'function') { try { hooks.onStart(); } catch (e) {} }
    setDim('soft');
    showStep({
      id: 'confirm', emoji: '🐾🥺',
      text: '接下来将会保留猫咖只会清空与小陈的全部回忆，确定要这么做吗？',
      buttons: [
        { label: '确定', kind: 'primary', onClick: stepReason },
        { label: '取消', kind: 'ghost', onClick: closeUi }
      ]
    });
    return true;
  }

  function stepReason() {
    showStep({
      id: 'reason', emoji: '🥹',
      text: '真的要这么做吗？是什么原因呢？',
      buttons: [
        { label: '想要忘记小陈开始新的生活', kind: 'soft', onClick: stepA1 },
        { label: '已经遇见对的人了', kind: 'soft', onClick: stepB1 }
      ]
    });
  }

  // 分支 A：想要忘记小陈开始新的生活
  function stepA1() {
    choice.branch = 'A';
    showStep({
      id: 'A1', emoji: '🥲💔',
      image: FAREWELL_IMG,
      text: '一直以来都是你在坚持与承受压力，辛苦了。好吧，那么我尊重你，谢谢你出现在我的生命中，如果你选择忘记，那么我会离开。很幸运遇见了你，有了这么多美好的回忆，但是很可惜我们没有走到最后。',
      buttons: [{ label: '确定', kind: 'primary', onClick: stepA2 }]
    });
  }
  function stepA2() {
    setDim('deep');
    showStep({
      id: 'A2', emoji: '🌙😢💔',
      tremble: true,
      requireDoubleConfirm: true,
      echoes: A2_ECHOES,
      text: '再见了坤坤公主。晚安，刘宇坤。麻薯我也会带走哦',
      buttons: [
        { label: '好的，分开吧...', kind: 'sad', onClick: function () { choice.deleteMochi = true; stepA3(); } },
        { label: '不要，留下麻薯吧...', kind: 'sad', onClick: function () { choice.deleteMochi = false; stepA3(); } }
      ]
    });
  }
  function stepA3() {
    showStep({
      id: 'A3', emoji: '🌙🥲✨',
      finalTremble: true,
      text: '希望你早早治好病，早日考上编，遇到对的人。愿我们在彼此看不见的岁月熠熠生辉',
      buttons: [{ label: '将小陈归于人海', kind: 'final', onClick: execute }]
    });
  }

  // 分支 B：已经遇见对的人了
  function stepB1() {
    choice.branch = 'B';
    showStep({
      id: 'B1', emoji: '🥹😊💐',
      text: '祝你们幸福，希望他对你的好和爱胜过于我。',
      buttons: [{ label: '好的谢谢', kind: 'primary', onClick: stepB2 }]
    });
  }
  function stepB2() {
    choice.deleteMochi = true;
    showStep({
      id: 'B2', emoji: '🥹🐾',
      text: '小陈就要永远的从你的记忆中离开啦，麻薯我也要带走哦。',
      buttons: [{ label: '确定', kind: 'primary', onClick: stepB3 }]
    });
  }
  function stepB3() {
    setDim(null);
    showStep({
      id: 'B3', emoji: '🎉💐🥳✨🥹',
      softBless: true,
      finalTremble: true,
      text: '希望你早早治好病，早日考上编。恭喜你遇到对的人。愿我们在彼此看不见的岁月熠熠生辉。祝你们幸福',
      buttons: [{ label: '将小陈归于人海', kind: 'final', onClick: execute }]
    });
  }

  // ---------- 执行删除（只在点击【将小陈归于人海】之后） ----------
  function execute() {
    stopJitter();
    const root = ensureRoot();
    currentStep = 'progress';
    root.className = 'fw-root fw-progress-mode';
    root.setAttribute('data-step', 'progress');
    const steps = [
      { at: 0,  text: '正在把墙上的照片一张张取下…' },
      { at: 22, text: '正在清空回忆…' },
      { at: 46, text: '正在擦去留言…' },
      { at: 64, text: choice.deleteMochi ? '麻薯正在和大家告别…' : '麻薯会留下来，继续陪着你…' },
      { at: 84, text: '正在换上新的空白相框…' },
      { at: 100, text: '已将小陈归于人海。' }
    ];
    root.innerHTML =
      '<div class="fw-progress-panel">' +
        '<div class="fw-progress-emoji">' + (choice.branch === 'B' ? '💐🐾' : '🧳🌙') + '</div>' +
        '<div class="fw-progress-title">将小陈归于人海</div>' +
        '<div class="fw-progress-pct" id="fw-pct">0%</div>' +
        '<div class="fw-progress-track"><div class="fw-progress-fill" id="fw-fill"></div></div>' +
        '<div class="fw-progress-step" id="fw-step">' + steps[0].text + '</div>' +
      '</div>';
    const pctEl = root.querySelector('#fw-pct');
    const fillEl = root.querySelector('#fw-fill');
    const stepEl = root.querySelector('#fw-step');

    // 1) 先持久化结果（之后即使中途关闭，重新打开也保持删除后的状态）
    const state = { done: true, branch: choice.branch, deleteMochi: !!choice.deleteMochi, at: new Date().toISOString(), v: '10.9.0' };
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    // 2) 清空普通相册里任何旧内容，换成空白相框
    const clearP = (window.PhotoAlbumData && window.PhotoAlbumData.clearUserAlbum)
      ? window.PhotoAlbumData.clearUserAlbum().catch(function () {})
      : Promise.resolve();
    if (typeof hooks.onExecute === 'function') { try { hooks.onExecute(state); } catch (e) {} }

    const TOTAL_MS = 7200;
    const t0 = performance.now();
    let stepIdx = 0;
    function tick() {
      const k = Math.min(1, (performance.now() - t0) / TOTAL_MS);
      // 缓入缓出，带一点「停顿感」
      const eased = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const pct = Math.floor(eased * 100);
      pctEl.textContent = pct + '%';
      fillEl.style.width = pct + '%';
      while (stepIdx + 1 < steps.length && pct >= steps[stepIdx + 1].at) {
        stepIdx++;
        stepEl.textContent = steps[stepIdx].text;
      }
      if (k < 1) {
        setTimeout(tick, 50);
      } else {
        pctEl.textContent = '100%';
        fillEl.style.width = '100%';
        stepEl.textContent = steps[steps.length - 1].text;
        clearP.then(function () {
          setTimeout(function () {
            root.classList.add('fw-fadeout');
            setTimeout(function () {
              if (typeof hooks.onFinish === 'function') { try { hooks.onFinish(state); return; } catch (e) {} }
              window.location.reload();
            }, 900);
          }, 900);
        });
      }
    }
    tick();
  }

  async function debugReset(noReload) {
    await wipeDebugState();
    if (!noReload) window.location.reload();
    return true;
  }

  return {
    KEY,
    FAREWELL_IMG,
    init: function (h) { hooks = Object.assign({}, hooks, h || {}); ensureRoot(); },
    start,
    isDone,
    getState,
    isRunning: function () { return running; },
    getStep: function () { return currentStep; },
    getChoice: function () { return Object.assign({}, choice); },
    debugReset
  };
})();
