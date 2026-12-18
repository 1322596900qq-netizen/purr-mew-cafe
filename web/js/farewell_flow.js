/**
 * v10.9.1 告别流程（FarewellFlow —— 简爱化）
 * ------------------------------------------------------------------
 * 「只想要猫咖？不想要与小陈的回忆？」按钮 → 逐字显现游戏内弹窗 → 两个分支 →
 * 文字未显示完前禁止进入下一场景；分手情绪与页面切换更慢、更昏暗；
 * 真正离开页面使用有哭泣节奏的模糊微颤 + 赛博拉伸/电视花屏闪烁效果。
 * 只有点击【将小陈归于人海】后才真正执行删除（阻塞式慢速分阶段百分比进度条）。
 *
 * 【给后续 AI / 开发者的持久化与正式版说明 — 必读】
 * 1. 测试版（文件名带 _test 后缀，如 *_test.html，或 URL 带 ?test=1）：
 *    - 故意不做持久化（不读也不写 localStorage），忽略浏览器残留记录；
 *    - 进度条跑完刷新后自动回到告别前状态，方便反复体验流程。
 * 2. Web 正式版（文件名不带 _test）：
 *    - 维持写入 localStorage（键名 purr_mew_farewell_v1），并在刷新/重开后保持清空结果。
 * 3. 最终 Unity 正式版（项目最终计划迁移至 Unity）：
 *    - 不要依赖浏览器 localStorage；请将告别状态（done / branch / deleteMochi / at）
 *      持久化到 Unity 应用私有目录：Path.Combine(Application.persistentDataPath, "farewell_state.json")
 *      （或加密写入本地存档），清空回忆照片/留言与麻薯角色状态也一并落盘至该目录；
 *    - 这样既能保证正式版重开后保持“归于人海”结果，又能实现卸载/清理应用数据时自然重置，
 *      不会像 Web file:// 那样跨文件串状态。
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

  // A2 散落话语（昏暗夜色中的记忆回声）—— 可点，点了只淡出消失，不推进流程
  const A2_ECHOES = [
    { text: '我需要你...', x: 3, y: 7, rot: -4 },
    { text: '别留下我一个人...', x: 48, y: 5, rot: 3 },
    { text: '我舍不得你...', x: 6, y: 16, rot: 3 },
    { text: '求你回来我身边', x: 55, y: 14, rot: -3 },
    { text: '"我们别勉强下去了..."', x: 2, y: 25, rot: -2 },
    { text: '我不能没有你', x: 58, y: 24, rot: 4 },
    { text: '让我想想办法...', x: 4, y: 73, rot: 2 },
    { text: '我还爱你...', x: 62, y: 71, rot: -3 },
    { text: '不要离开我...', x: 8, y: 83, rot: -2 },
    { text: '求你不要走...', x: 52, y: 85, rot: 3 }
  ];

  // 不同情绪阶段的节奏参数（毫秒）
  const PACING = {
    normal: {
      charMs: 78,
      commaMs: 240,
      stopMs: 460,
      preTypeMs: 420,
      btnDelayMs: 380,
      leaveMs: 720,
      gapMs: 320
    },
    dusk: {
      charMs: 96,
      commaMs: 310,
      stopMs: 560,
      preTypeMs: 520,
      btnDelayMs: 500,
      leaveMs: 900,
      gapMs: 460
    },
    breakup: {
      charMs: 122,
      commaMs: 380,
      stopMs: 720,
      preTypeMs: 620,
      btnDelayMs: 650,
      leaveMs: 1120,
      gapMs: 680
    },
    abyss: {
      charMs: 142,
      commaMs: 440,
      stopMs: 820,
      preTypeMs: 720,
      btnDelayMs: 780,
      leaveMs: 1180,
      gapMs: 760
    }
  };

  let hooks = {};
  let running = false;
  let currentStep = null;
  let choice = { branch: null, deleteMochi: false };
  let sessionDoneState = null;
  let rootEl = null;
  let dimEl = null;
  let textDone = false;
  let transitioning = false;
  let stepSeq = 0;
  const activeTimers = new Set();

  function later(fn, ms) {
    const id = setTimeout(function () {
      activeTimers.delete(id);
      fn();
    }, ms);
    activeTimers.add(id);
    return id;
  }

  function clearTimers() {
    activeTimers.forEach((id) => clearTimeout(id));
    activeTimers.clear();
  }

  // ---------- 测试版检测（文件名带 _test 或 URL 带 ?test=1 时不持久化） ----------
  // 注意：Web 正式版不带 _test，正常读写 localStorage；最终 Unity 版请改为 Application.persistentDataPath 存档文件。
  const IS_TEST_BUILD = (function () {
    try {
      // 1) 单文件测试包在 <head> 内置标志（兼容安卓 content:// 无法读取真实文件名的情况）
      if (window.__PURR_MEW_TEST_BUILD__ === true) return true;
      const qs = new URLSearchParams(window.location.search || '');
      if (qs.get('test') === '1') return true;
      const href = decodeURIComponent(window.location.href || '');
      const path = decodeURIComponent(window.location.pathname || '');
      if (/_test(?:\.html?)?(?:$|[?#])/i.test(path) || /_test\.html?/i.test(href)) return true;
    } catch (e) {}
    return false;
  })();

  // ---------- 状态 ----------
  function getState() {
    // 测试版：不读 localStorage，但保留当前页面本次流程完成后的内存态（关闭重开即自动重置）
    if (IS_TEST_BUILD) {
      return sessionDoneState ? Object.assign({}, sessionDoneState) : { done: false, deleteMochi: false, branch: null, testMode: true };
    }
    if (sessionDoneState && sessionDoneState.done) return Object.assign({}, sessionDoneState);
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
    const lightMap = {
      soft: 0.62,
      medium: 0.36,
      deep: 0.08,
      abyss: 0.05
    };
    const k = level && typeof lightMap[level] === 'number' ? lightMap[level] : 1.0;
    if (typeof hooks.dimScene === 'function') {
      try { hooks.dimScene(k); } catch (e) {}
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  }

  function splitGraphemes(text) {
    const list = [];
    try {
      if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        for (const s of new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(text)) {
          list.push(s.segment);
        }
        return list;
      }
    } catch (e) {}
    return Array.from(text);
  }

  function buildCharSpansHtml(chars) {
    let out = '';
    for (let i = 0; i < chars.length; i++) {
      out += '<span class="fw-ch" data-ci="' + i + '">' + escapeHtml(chars[i]) + '</span>';
    }
    return out;
  }

  function charDelayMs(ch, pacing) {
    if ('。？！…?!'.indexOf(ch) >= 0) return pacing.stopMs;
    if ('，、；,;'.indexOf(ch) >= 0) return pacing.commaMs;
    return pacing.charMs;
  }

  // 缓出当前卡片 → 短暂静默留白 → 进入下一步
  function transitionTo(nextFn, pacingKey) {
    if (transitioning) return;
    transitioning = true;
    clearTimers();
    const p = PACING[pacingKey] || PACING.normal;
    const card = rootEl ? rootEl.querySelector('.fw-card') : null;
    const echoes = rootEl ? rootEl.querySelector('.fw-echoes') : null;
    if (card) {
      card.classList.remove('fw-card-enter');
      card.classList.add('fw-card-leave');
    }
    if (echoes) echoes.classList.add('fw-echoes-leave');
    const mySeq = ++stepSeq;
    later(function () {
      if (mySeq !== stepSeq) return;
      transitioning = false;
      nextFn();
    }, p.leaveMs + p.gapMs);
  }

  // opts: { id, text, buttons:[{label, kind, onClick}], image, emoji, pacing,
  //         duskScene, darkLeave, sobGlitch, sobGentle, softBless, finalBreathe,
  //         requireDoubleConfirm, echoes }
  function showStep(opts) {
    clearTimers();
    const mySeq = ++stepSeq;
    const root = ensureRoot();
    const p = PACING[opts.pacing] || PACING.normal;
    currentStep = opts.id;
    textDone = false;
    transitioning = false;

    const isSlow = opts.pacing === 'breakup' || opts.pacing === 'abyss';
    root.className = 'fw-root'
      + (isSlow ? ' fw-slow-scene' : '')
      + (opts.duskScene ? ' fw-dusk-scene' : '')
      + (opts.darkLeave ? ' fw-dark-leave' : '')
      + (opts.sobGlitch ? ' fw-sob-glitch' : '')
      + (opts.sobGentle ? ' fw-sob-gentle' : '')
      + (opts.softBless ? ' fw-soft-bless' : '')
      + (opts.finalBreathe ? ' fw-final-breathe' : '');
    root.setAttribute('data-step', opts.id);

    const chars = splitGraphemes(opts.text || '');
    const spansHtml = buildCharSpansHtml(chars);
    const hasGlitch = !!(opts.sobGlitch || opts.sobGentle);

    let html = '<div class="fw-backdrop"></div>';
    html += '<div class="fw-card fw-card-enter" role="dialog" aria-modal="true">';
    if (opts.image) {
      html += '<div class="fw-img-wrap"><img class="fw-img" alt="" src="' + opts.image + '"></div>';
    }
    if (opts.emoji) {
      if (opts.softBless) {
        const list = splitGraphemes(opts.emoji);
        html += '<div class="fw-emoji fw-bless-row" aria-hidden="true">';
        list.forEach((ch) => {
          const big = ch === '🥹' ? ' fw-emo-big' : '';
          html += '<span class="' + big.trim() + '">' + ch + '</span>';
        });
        html += '</div>';
      } else {
        html += '<div class="fw-emoji" aria-hidden="true"><span>' + opts.emoji + '</span></div>';
      }
    }

    html += '<div class="fw-text"><div class="fw-text-stage">';
    html += '<div class="fw-text-main">' + spansHtml + '</div>';
    if (hasGlitch) {
      html += '<div class="fw-glitch-layer fw-g1" aria-hidden="true">' + spansHtml + '</div>';
      html += '<div class="fw-glitch-layer fw-g2" aria-hidden="true">' + spansHtml + '</div>';
      html += '<div class="fw-scanline-veil" aria-hidden="true"></div>';
    }
    html += '</div></div>';

    // 初始锁定按钮：文字未全部显现前不可点击
    html += '<div class="fw-btns fw-btns-locked" aria-hidden="true">';
    opts.buttons.forEach((b, i) => {
      const lbl = escapeHtml(b.label);
      if (hasGlitch) {
        html += '<button class="fw-btn ' + (b.kind || '') + '" data-fw-btn="' + i + '" disabled aria-disabled="true">'
          + '<span class="fw-btn-stage">'
          + '<span class="fw-btn-main">' + lbl + '</span>'
          + '<span class="fw-btn-glitch fw-g1" aria-hidden="true">' + lbl + '</span>'
          + '<span class="fw-btn-glitch fw-g2" aria-hidden="true">' + lbl + '</span>'
          + '</span></button>';
      } else {
        html += '<button class="fw-btn ' + (b.kind || '') + '" data-fw-btn="' + i + '" disabled aria-disabled="true">'
          + '<span>' + lbl + '</span></button>';
      }
    });
    html += '</div>';
    if (opts.showCancel !== false) {
      html += '<div class="fw-cancel-wrap"><button type="button" class="fw-cancel-link" data-fw-cancel="1">取消</button></div>';
    }
    html += '</div>';

    // A2：弹窗周围散落记忆回声（文字播完后逐条浮现，点击仅淡出，不改变流程）
    if (opts.echoes && opts.echoes.length) {
      html += '<div class="fw-echoes" aria-hidden="false">';
      opts.echoes.forEach((ec, i) => {
        html += '<button type="button" class="fw-echo" data-fw-echo="' + i + '"'
          + ' style="left:' + ec.x + '%;top:' + ec.y + '%;--fw-erot:' + ec.rot + 'deg">'
          + '<span>' + escapeHtml(ec.text) + '</span></button>';
      });
      html += '</div>';
    }
    root.innerHTML = html;

    // 散落话语点击：柔和淡出消失
    root.querySelectorAll('[data-fw-echo]').forEach((el) => {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        if (el.classList.contains('fw-echo-gone')) return;
        el.classList.add('fw-echo-gone');
        later(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 650);
      });
    });

    // 每一步通用的「取消」：随时可点，单次即柔和退出，不推进也不删除
    const cancelEl = root.querySelector('[data-fw-cancel]');
    if (cancelEl) {
      cancelEl.addEventListener('click', function (e) {
        e.stopPropagation();
        smoothClose();
      });
    }

    // 真按钮点击：严格校验 textDone && !transitioning
    let primedBtn = -1;
    const btnsWrap = root.querySelector('.fw-btns');
    const btnEls = Array.from(root.querySelectorAll('[data-fw-btn]'));
    btnEls.forEach((el) => {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!textDone || transitioning) return;
        const idx = Number(el.getAttribute('data-fw-btn'));
        const b = opts.buttons[idx];
        if (!b || typeof b.onClick !== 'function') return;
        if (opts.requireDoubleConfirm) {
          if (primedBtn !== idx) {
            btnEls.forEach((x) => x.classList.remove('fw-btn-primed'));
            el.classList.add('fw-btn-primed');
            primedBtn = idx;
            return; // 第一次点仅加深，需二次确认
          }
        }
        b.onClick();
      });
    });

    // 启动简爱式逐字显现（同步主层与花屏重影层）
    const mainChars = root.querySelectorAll('.fw-text-main .fw-ch');
    const g1Chars = hasGlitch ? root.querySelectorAll('.fw-glitch-layer.fw-g1 .fw-ch') : null;
    const g2Chars = hasGlitch ? root.querySelectorAll('.fw-glitch-layer.fw-g2 .fw-ch') : null;
    const echoEls = Array.from(root.querySelectorAll('[data-fw-echo]'));

    let idx = 0;
    function unlockButtons() {
      if (mySeq !== stepSeq) return;
      textDone = true;
      if (btnsWrap) {
        btnsWrap.classList.remove('fw-btns-locked');
        btnsWrap.removeAttribute('aria-hidden');
      }
      btnEls.forEach((b) => {
        b.disabled = false;
        b.removeAttribute('aria-disabled');
      });
      // A2 回声在文字结束后错落浮现
      if (echoEls.length) {
        echoEls.forEach((el, k) => {
          later(function () {
            if (mySeq !== stepSeq) return;
            el.classList.add('fw-echo-in');
          }, 180 + k * 210);
        });
      }
    }

    function revealNext() {
      if (mySeq !== stepSeq) return;
      if (idx >= chars.length) {
        later(unlockButtons, p.btnDelayMs);
        return;
      }
      if (mainChars[idx]) mainChars[idx].classList.add('fw-ch-show');
      if (g1Chars && g1Chars[idx]) g1Chars[idx].classList.add('fw-ch-show');
      if (g2Chars && g2Chars[idx]) g2Chars[idx].classList.add('fw-ch-show');
      const ch = chars[idx];
      idx++;
      later(revealNext, charDelayMs(ch, p));
    }

    later(revealNext, p.preTypeMs);
  }

  function closeUi() {
    clearTimers();
    stepSeq++;
    textDone = false;
    transitioning = false;
    currentStep = null;
    if (rootEl) { rootEl.className = 'fw-root hidden'; rootEl.innerHTML = ''; }
    setDim(null);
    running = false;
  }

  function smoothClose() {
    if (transitioning) return;
    transitioning = true;
    clearTimers();
    const card = rootEl ? rootEl.querySelector('.fw-card') : null;
    if (card) {
      card.classList.remove('fw-card-enter');
      card.classList.add('fw-card-leave');
    }
    setDim(null);
    const mySeq = ++stepSeq;
    later(function () {
      if (mySeq !== stepSeq) return;
      closeUi();
    }, 760);
  }

  // ---------- 流程 ----------
  function start() {
    if (running || isDone()) return false;
    running = true;
    choice = { branch: null, deleteMochi: false };
    if (typeof hooks.onStart === 'function') { try { hooks.onStart(); } catch (e) {} }
    setDim('soft');
    showStep({
      id: 'confirm',
      showCancel: false,
      emoji: '🐾🥺',
      pacing: 'normal',
      text: '接下来将会保留猫咖只会清空与小陈的全部回忆，确定要这么做吗？',
      buttons: [
        { label: '确定', kind: 'primary', onClick: function () { transitionTo(stepReason, 'normal'); } },
        { label: '取消', kind: 'ghost', onClick: smoothClose }
      ]
    });
    return true;
  }

  function stepReason() {
    setDim('soft');
    showStep({
      id: 'reason',
      emoji: '🥹',
      pacing: 'normal',
      text: '真的要这么做吗？是什么原因呢？',
      buttons: [
        { label: '想要忘记小陈开始新的生活', kind: 'soft', onClick: function () { transitionTo(stepA1, 'dusk'); } },
        { label: '已经遇见对的人了', kind: 'soft', onClick: function () { transitionTo(stepB1, 'normal'); } }
      ]
    });
  }

  // 分支 A：想要忘记小陈开始新的生活
  function stepA1() {
    choice.branch = 'A';
    setDim('medium');
    showStep({
      id: 'A1',
      emoji: '🥲💔',
      pacing: 'breakup',
      duskScene: true,
      text: '一直以来都是你在坚持与承受压力，辛苦了。好吧，那么我尊重你，谢谢你出现在我的生命中，如果你选择忘记，那么我会离开。',
      buttons: [
        { label: '确定', kind: 'primary', onClick: function () { transitionTo(stepA2, 'breakup'); } }
      ]
    });
  }

  function stepA2() {
    setDim('deep');
    showStep({
      id: 'A2',
      emoji: '🌙😢💔',
      pacing: 'abyss',
      darkLeave: true,
      sobGlitch: true,
      requireDoubleConfirm: true,
      echoes: A2_ECHOES,
      text: '再见了坤坤公主。晚安，刘宇坤。麻薯我也会带走哦',
      buttons: [
        {
          label: '好的，分开吧...',
          kind: 'sad',
          onClick: function () {
            choice.deleteMochi = true;
            transitionTo(stepA3, 'abyss');
          }
        }
      ]
    });
  }

  function stepA3() {
    setDim('abyss');
    showStep({
      id: 'A3',
      emoji: '🌙🥲✨',
      pacing: 'abyss',
      darkLeave: true,
      sobGentle: true,
      finalBreathe: true,
      text: '希望你早早治好病，早日考上编，遇到对的人。愿我们在彼此看不见的岁月熠熠生辉',
      buttons: [
        { label: '将小陈归于人海', kind: 'final', onClick: function () { transitionTo(stepFinalConfirm, 'abyss'); } }
      ]
    });
  }

  // 分支 B：已经遇见对的人了
  function stepB1() {
    choice.branch = 'B';
    setDim('soft');
    showStep({
      id: 'B1',
      emoji: '🥹😊💐',
      pacing: 'normal',
      text: '祝你们幸福，希望他对你的好和爱胜过于我。',
      buttons: [
        { label: '好的谢谢', kind: 'primary', onClick: function () { transitionTo(stepB2, 'dusk'); } }
      ]
    });
  }

  function stepB2() {
    choice.deleteMochi = true;
    setDim('medium');
    showStep({
      id: 'B2',
      emoji: '🥹🐾',
      pacing: 'dusk',
      duskScene: true,
      text: '小陈就要永远的从你的记忆中离开啦，麻薯我也要带走哦。',
      buttons: [
        { label: '确定', kind: 'primary', onClick: function () { transitionTo(stepB3, 'dusk'); } }
      ]
    });
  }

  function stepB3() {
    setDim('soft');
    showStep({
      id: 'B3',
      emoji: '🎉💐🥳✨🥹',
      pacing: 'dusk',
      softBless: true,
      finalBreathe: true,
      text: '希望你早早治好病，早日考上编。恭喜你遇到对的人。愿我们在彼此看不见的岁月熠熠生辉。祝你们幸福',
      buttons: [
        { label: '将小陈归于人海', kind: 'final', onClick: function () { transitionTo(stepFinalConfirm, 'dusk'); } }
      ]
    });
  }

  // 最终不可逆确认（按下【将小陈归于人海】后弹出，仍可取消）
  function stepFinalConfirm() {
    setDim('abyss');
    showStep({
      id: 'finalConfirm',
      emoji: '🕯️',
      pacing: 'abyss',
      darkLeave: true,
      sobGentle: true,
      finalBreathe: true,
      text: '真的要这么做吗？一旦选择，一切就无法回头了。',
      buttons: [
        { label: '确定，无法回头', kind: 'final', onClick: function () { transitionTo(execute, 'abyss'); } }
      ]
    });
  }

  // ---------- 尾声：逐渐白屏 → 拿着行李箱离开的小陈 → 逐渐白屏 → 呼噜喵语馆（手动点击进入） ----------
  function showSuitcaseEpilogue(state) {
    clearTimers();
    const mySeq = ++stepSeq;
    const root = ensureRoot();
    currentStep = 'epilogue_suitcase';
    textDone = false;
    transitioning = false;
    setDim(null);
    root.className = 'fw-root fw-white-mode';
    root.setAttribute('data-step', 'epilogue_suitcase');

    const line = '很幸运遇见了你，有了这么多美好的回忆，但是很可惜我们没有走到最后。';
    const chars = splitGraphemes(line);
    root.innerHTML =
      '<div class="fw-epilogue-stage" id="fw-epi-stage">' +
        '<img class="fw-epi-suitcase-img" alt="" src="' + FAREWELL_IMG + '">' +
        '<div class="fw-epi-caption" id="fw-epi-cap">' + buildCharSpansHtml(chars) + '</div>' +
      '</div>';

    const stage = root.querySelector('#fw-epi-stage');
    const capChars = root.querySelectorAll('#fw-epi-cap .fw-ch');
    // 柔和淡入拿着行李箱离开的小陈
    later(function () {
      if (mySeq !== stepSeq) return;
      if (stage) stage.classList.add('fw-epi-show');
    }, 180);

    // 缓慢逐字打出最后的告别语
    let ci = 0;
    function typeNext() {
      if (mySeq !== stepSeq) return;
      if (ci >= chars.length) {
        textDone = true;
        // 静静目送离开约 4.5 秒后，再次逐渐白屏进入「呼噜喵语馆」起始页
        later(function () {
          if (mySeq !== stepSeq) return;
          if (stage) {
            stage.classList.remove('fw-epi-show');
            stage.classList.add('fw-epi-hide');
          }
          later(function () {
            if (mySeq !== stepSeq) return;
            showTitleScreen(state);
          }, 2200);
        }, 4500);
        return;
      }
      if (capChars[ci]) capChars[ci].classList.add('fw-ch-show');
      const ch = chars[ci];
      ci++;
      later(typeNext, charDelayMs(ch, PACING.breakup));
    }
    later(typeNext, 1300);
  }

  // 首次打开应用先展示「呼噜喵语馆」首页 → 点击【进入】→ 佩戴耳机提示 → 再开始加载 3D 房间
  let welcomeEnterCb = null;
  function showWelcome(onEnterCb) {
    if (running) return false;
    welcomeEnterCb = typeof onEnterCb === 'function' ? onEnterCb : null;
    showTitleScreen(null);
    // v10.9.2：脚本加载期间在静态首页上点过的按钮，这里补执行
    const pending = Array.isArray(window.__fwBootPending) ? window.__fwBootPending.splice(0) : [];
    if (pending.indexOf('album') >= 0 && typeof window.__openSnapAlbumModal === 'function') {
      window.__openSnapAlbumModal();
    } else if (pending.indexOf('enter') >= 0) {
      const eb = rootEl && rootEl.querySelector('#fw-btn-enter');
      if (eb) eb.click();
    }
    return true;
  }

  function showTitleScreen(state) {
    clearTimers();
    const mySeq = ++stepSeq;
    const root = ensureRoot();
    currentStep = 'epilogue_title';
    textDone = true;
    transitioning = false;
    root.className = 'fw-root fw-white-mode';
    root.setAttribute('data-step', 'epilogue_title');

    // 分手完成后：若拍照相册有照片，提供「贴到墙上」选择（与墙上回忆相册独立）
    const afterFarewell = !!(state && state.done);
    // v10.9.9：showWelcome 启动时传入 null，封面所需的分手状态以已保存的告别状态为准
    const savedState = getState();
    const coverAfter = !!((state && state.done) || (savedState && savedState.done));
    const wallChoiceHtml = afterFarewell
      ? ('<div class="fw-wall-choice" id="fw-wall-choice">' +
           '<div class="fw-wall-choice-title">要把拍照相册里的照片贴到墙上吗？</div>' +
           '<div class="fw-wall-choice-sub" id="fw-wall-choice-sub">分手后墙上是空白相框，可把小屋里拍的照片加进去</div>' +
           '<div class="fw-wall-choice-actions">' +
             '<button type="button" class="fw-album-btn" id="fw-btn-wall-skip">先不用</button>' +
             '<button type="button" class="fw-enter-btn" id="fw-btn-wall-apply" style="min-width:150px;min-height:44px;padding:10px 18px;font-size:14px;letter-spacing:1px">贴到墙上</button>' +
           '</div>' +
         '</div>')
      : '';

    // v10.9.9 封面，共四张，按屏幕方向 + 分手状态选一张，cover 铺满（方向由 CSS 媒体查询决定）：
    //   横屏分手前 = 横版有麻薯；横屏分手后 = 横版没有麻薯；竖屏分手前 = 竖版有麻薯；竖屏分手后 = 竖版没有麻薯
    root.className = 'fw-root fw-white-mode fw-cover-mode';
    root.setAttribute('data-cover', coverAfter ? 'after' : 'before');

    root.innerHTML =
      '<div class="fw-cover" aria-hidden="true">' +
        '<img class="fw-cover-img fw-cover-bl" alt="" src="assets/cover_before_mashu_landscape.webp">' +
        '<img class="fw-cover-img fw-cover-bp" alt="" src="assets/cover_before_mashu_portrait.webp">' +
        '<img class="fw-cover-img fw-cover-al" alt="" src="assets/cover_after_no_mashu_landscape.webp">' +
        '<img class="fw-cover-img fw-cover-ap" alt="" src="assets/cover_after_no_mashu_portrait.webp">' +
      '</div>' +
      '<div class="fw-epilogue-stage" id="fw-title-stage">' +
        '<div class="fw-title-paw" aria-hidden="true">🐾</div>' +
        '<h1 class="fw-title-name">呼噜喵语馆</h1>' +
        '<p class="fw-title-sub">温暖的小屋与猫咪，一直在这里等你</p>' +
        '<div class="fw-title-actions">' +
          '<button type="button" class="fw-enter-btn" id="fw-btn-enter">进入</button>' +
          '<button type="button" class="fw-album-btn" id="fw-btn-snap-album">📷 拍照相册</button>' +
        '</div>' +
        wallChoiceHtml +
      '</div>';

    const stage = root.querySelector('#fw-title-stage');
    const enterBtn = root.querySelector('#fw-btn-enter');
    const albumBtn = root.querySelector('#fw-btn-snap-album');
    const wallChoice = root.querySelector('#fw-wall-choice');
    const wallSkip = root.querySelector('#fw-btn-wall-skip');
    const wallApply = root.querySelector('#fw-btn-wall-apply');
    const wallSub = root.querySelector('#fw-wall-choice-sub');

    // v10.9.2：首页直接显示，不再从透明慢慢淡入（原来 180ms 后开始、1.8s 淡入，看起来像闪一下再加载）
    if (stage) stage.classList.add('fw-epi-show');
    const bootEl = document.getElementById('fw-boot');
    if (bootEl && bootEl.parentNode) bootEl.parentNode.removeChild(bootEl);

    if (afterFarewell && wallChoice && window.SnapshotAlbum) {
      window.SnapshotAlbum.count().then(function (n) {
        if (mySeq !== stepSeq) return;
        if (!n) {
          wallChoice.style.display = 'none';
        } else if (wallSub) {
          wallSub.textContent = '拍照相册里有 ' + n + ' 张，可贴到墙上空白相框（与回忆相册独立）';
        }
      }).catch(function () {});
    }

    if (albumBtn) {
      albumBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (typeof window.__openSnapAlbumModal === 'function') {
          window.__openSnapAlbumModal();
        }
      });
    }

    if (wallSkip) {
      wallSkip.addEventListener('click', function (e) {
        e.stopPropagation();
        if (wallChoice) wallChoice.style.display = 'none';
      });
    }
    if (wallApply) {
      wallApply.addEventListener('click', function (e) {
        e.stopPropagation();
        const run = (typeof window.__applySnapshotsToWall === 'function')
          ? window.__applySnapshotsToWall()
          : (window.SnapshotAlbum ? window.SnapshotAlbum.applyToWallAlbum({ newestFirst: true }) : Promise.resolve({ added: 0 }));
        Promise.resolve(run).then(function (res) {
          if (wallSub) {
            if (res && res.added > 0) wallSub.textContent = '已贴上 ' + res.added + ' 张～ 进入小屋后可在墙上看到';
            else if (res && res.reason === 'empty') wallSub.textContent = '拍照相册还是空的';
            else wallSub.textContent = '没有可贴的空相框，或尚未加载相册数据';
          }
          if (wallApply) { wallApply.disabled = true; wallApply.textContent = '已处理'; }
        }).catch(function () {
          if (wallSub) wallSub.textContent = '贴墙时出了点问题，进入后再试';
        });
      });
    }

    if (enterBtn) {
      enterBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (transitioning) return;
        transitioning = true;
        enterBtn.disabled = true;
        showHeadphoneTip(state);
      });
    }
  }

  function showHeadphoneTip(state) {
    clearTimers();
    const mySeq = ++stepSeq;
    const root = ensureRoot();
    currentStep = 'headphone_tip';
    textDone = true;
    transitioning = false;
    root.className = 'fw-root fw-white-mode';
    root.setAttribute('data-step', 'headphone_tip');
    const hpSvg =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M4 13a8 8 0 0 1 16 0"/>' +
        '<rect x="3" y="13" width="3.5" height="6.5" rx="1.6"/>' +
        '<rect x="17.5" y="13" width="3.5" height="6.5" rx="1.6"/>' +
      '</svg>';
    root.innerHTML =
      '<div class="fw-hp-card" role="dialog" aria-modal="true">' +
        '<div class="fw-hp-icon">' + hpSvg + '</div>' +
        '<div class="fw-hp-title">戴上耳机体验更佳</div>' +
        '<div class="fw-hp-sub">静谧轻音乐与猫咪呼噜声<br>佩戴耳机可获得更好的沉浸体验</div>' +
        '<button type="button" class="fw-hp-btn" id="fw-btn-hp-ok">好的，进入</button>' +
      '</div>';

    const okBtn = root.querySelector('#fw-btn-hp-ok');
    if (okBtn) {
      okBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (transitioning) return;
        transitioning = true;
        okBtn.disabled = true;
        // [Audio Hook] 后续接入音频时，在此用户手势回调内解锁 AudioContext 并启动日常轻音乐 BGM；
        // 猫咪叫声在交互/行为处播放；进入告别分手阶段（A1/A2/A3 等）时平滑切入分手配乐。
        if (state && typeof hooks.onFinish === 'function') {
          try { hooks.onFinish(state); } catch (err) {}
        }
        if (!state && typeof welcomeEnterCb === 'function') {
          const cb = welcomeEnterCb;
          welcomeEnterCb = null;
          closeUi();
          try { cb(); } catch (err) {}
          return;
        }
        root.classList.add('fw-white-fadeout');
        later(function () {
          if (mySeq !== stepSeq) return;
          closeUi();
        }, 1200);
      });
    }
  }

  // ---------- 执行删除（只在最终不可逆确认之后） ----------
  function execute() {
    clearTimers();
    stepSeq++;
    textDone = false;
    transitioning = false;
    setDim('abyss');
    const root = ensureRoot();
    currentStep = 'progress';
    root.className = 'fw-root fw-progress-mode';
    root.setAttribute('data-step', 'progress');
    // 5 个清理阶段，每个阶段刻意放慢到约 10 秒，带一点不舍停顿感
    const stages = [
      { from: 0,  to: 20,  ms: 10200, text: '正在把墙上的照片一张张取下…' },
      { from: 20, to: 42,  ms: 10400, text: '正在清空回忆…' },
      { from: 42, to: 64,  ms: 10000, text: '正在擦去留言…' },
      { from: 64, to: 84,  ms: 10800, text: choice.deleteMochi ? '麻薯正在和大家告别…' : '麻薯会留下来，继续陪着你…' },
      { from: 84, to: 100, ms: 10200, text: '正在换上新的空白相框…' }
    ];
    const finalText = '已将小陈归于人海。';
    root.innerHTML =
      '<div class="fw-progress-panel">' +
        '<div class="fw-progress-emoji">' + (choice.branch === 'B' ? '💐🐾' : '🧳🌙') + '</div>' +
        '<div class="fw-progress-title">将小陈归于人海</div>' +
        '<div class="fw-progress-pct" id="fw-pct">0%</div>' +
        '<div class="fw-progress-track"><div class="fw-progress-fill" id="fw-fill"></div></div>' +
        '<div class="fw-progress-step" id="fw-step">' + stages[0].text + '</div>' +
      '</div>';
    const pctEl = root.querySelector('#fw-pct');
    const fillEl = root.querySelector('#fw-fill');
    const stepEl = root.querySelector('#fw-step');

    // 1) 正式版持久化结果（之后即使中途关闭，重新打开也保持删除后的状态）
    //    测试版（IS_TEST_BUILD）故意不写入 localStorage；未来 Unity 正式版请写入 Application.persistentDataPath/farewell_state.json
    const state = { done: true, branch: choice.branch, deleteMochi: !!choice.deleteMochi, at: new Date().toISOString(), v: '10.9.1' };
    sessionDoneState = state;
    if (!IS_TEST_BUILD) {
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    }
    // 2) 清空普通相册里任何旧内容，换成空白相框
    const clearP = (window.PhotoAlbumData && window.PhotoAlbumData.clearUserAlbum)
      ? window.PhotoAlbumData.clearUserAlbum().catch(function () {})
      : Promise.resolve();
    if (typeof hooks.onExecute === 'function') { try { hooks.onExecute(state); } catch (e) {} }

    function setCaption(txt) {
      if (!stepEl || stepEl.textContent === txt) return;
      stepEl.classList.add('fw-step-fade');
      later(function () {
        stepEl.textContent = txt;
        stepEl.classList.remove('fw-step-fade');
      }, 360);
    }

    // 阶段内缓动：缓慢起步 + 中段微微犹豫停顿 + 缓缓靠近阶段终点
    function hesitantEase(u) {
      const s = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const pause = 0.045 * Math.sin(u * Math.PI * 2) * (1 - u);
      return Math.max(0, Math.min(1, s + pause));
    }

    let stageIdx = 0;
    let stageStart = performance.now();
    let lastShownPct = 0;

    function tick() {
      const st = stages[stageIdx];
      const u = Math.min(1, (performance.now() - stageStart) / st.ms);
      const rawPct = st.from + (st.to - st.from) * hesitantEase(u);
      const shownPct = Math.max(lastShownPct, Math.min(st.to, Math.floor(rawPct)));
      lastShownPct = shownPct;
      pctEl.textContent = shownPct + '%';
      fillEl.style.width = rawPct.toFixed(2) + '%';

      if (u < 1) {
        later(tick, 90);
        return;
      }
      // 完成当前阶段
      lastShownPct = st.to;
      pctEl.textContent = st.to + '%';
      fillEl.style.width = st.to + '%';
      stageIdx++;
      if (stageIdx < stages.length) {
        stageStart = performance.now();
        setCaption(stages[stageIdx].text);
        later(tick, 120);
      } else {
        pctEl.textContent = '100%';
        fillEl.style.width = '100%';
        setCaption(finalText);
        clearP.then(function () {
          later(function () {
            // 逐渐白屏，进入拿着行李箱离开的小陈（无论分支 A/B 都能看到）
            const curtain = document.createElement('div');
            curtain.className = 'fw-white-curtain';
            document.body.appendChild(curtain);
            // 强制触发重排以启动 2.2s 渐白过渡
            void curtain.offsetWidth;
            curtain.classList.add('fw-white-on');
            later(function () {
              showSuitcaseEpilogue(state);
              later(function () {
                curtain.classList.remove('fw-white-on');
                later(function () {
                  if (curtain.parentNode) curtain.parentNode.removeChild(curtain);
                }, 2300);
              }, 120);
            }, 2250);
          }, 2400);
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
    showWelcome,
    isDone,
    getState,
    isTestBuild: function () { return IS_TEST_BUILD; },
    isRunning: function () { return running; },
    isTextDone: function () { return textDone; },
    getStep: function () { return currentStep; },
    getChoice: function () { return Object.assign({}, choice); },
    debugReset
  };
})();
