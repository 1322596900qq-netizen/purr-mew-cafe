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

  // A2 挽留标签：一开始是灰色，点一下变黑、闪成晶亮后消失；
  // 每点掉一个，底部「取消」就亮一点，全部点完时「取消」最亮。
  const A2_TAGS = [
    '我真的很舍不得你...',
    '我还是很想你...',
    '我还是很喜欢你...',
    '还是放不下你...',
    '心里一直都有你...',
    '你对我真的很重要...',
    '还是好想见你...',
    '想起你还是会心软...',
    '我一直都没忘...',
    '坤坤，我好想你...',
    '想再抱抱你...',
    '还没好好抱够你...',
    '还想牵你的手...',
    '想再听听你的声音...',
    '想再看看你笑...',
    '还想待在你身边...',
    '再一起吃顿饭好不好...',
    '想再认真看你一眼...',
    '好想再见你一面...',
    '坤坤，再抱一下好不好...',
    '我还是很在意你...',
    '一直都在牵挂你...',
    '舍不得看你难过...',
    '别自己偷偷哭...',
    '别委屈自己...',
    '记得按时吃饭...',
    '怕你太累了...',
    '要好好照顾自己...',
    '我一直都在...',
    '别忘了我...',
    '总是不自觉想起你...',
    '有好多话想跟你说...',
    '你是我最舍不得的人...',
    '没有你总觉得少了点什么...',
    '满脑子都是你...',
    '这份喜欢一直都在...',
    '关于你的一切我都记得...',
    '坤坤，我还在想你...',
    '好怀念有你在的时候...',
    '心里最念着的还是你...',
    '想再静静陪着你...',
    '想再牵着你慢慢走...',
    '想再叫你一声坤坤...',
    '想再听你跟我分享日常...',
    '想把温柔都留给你...',
    '还想再陪你吹吹风...',
    '还想再摸摸你的头...',
    '还想再看看你的眼睛...',
    '坤坤公主，我想你了...',
    '还想再陪你散散步...',
    '怕你一个人难过...',
    '希望你每天都开心...',
    '难过的时候记得找我...',
    '累了就好好休息...',
    '晚上记得早点睡...',
    '别把委屈憋在心里...',
    '你真的很好...',
    '想到你就会觉得很温暖...',
    '我还是很心疼你...',
    '随时都可以来找我...'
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
  let tagResizeHandler = null;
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
    const tags = rootEl ? rootEl.querySelector('.fw-tag-cloud') : null;
    if (card) {
      card.classList.remove('fw-card-enter');
      card.classList.add('fw-card-leave');
    }
    if (tags) tags.classList.add('fw-tag-cloud-leave');
    const mySeq = ++stepSeq;
    later(function () {
      if (mySeq !== stepSeq) return;
      transitioning = false;
      nextFn();
    }, p.leaveMs + p.gapMs);
  }

  // opts: { id, text, buttons:[{label, kind, onClick}], image, emoji, pacing,
  //         duskScene, darkLeave, sobGlitch, sobGentle, softBless, finalBreathe,
  //         requireDoubleConfirm, tagCloud }
  function showStep(opts) {
    clearTimers();
    if (tagResizeHandler) {
      window.removeEventListener('resize', tagResizeHandler);
      tagResizeHandler = null;
    }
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
          const big = ch === '🥺' ? ' fw-emo-big' : '';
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

    // A2：卡片周围逐渐浮现的挽留标签（不遮住中间面板，点一个亮一个）
    if (opts.tagCloud && opts.tagCloud.length) {
      html += '<div class="fw-tag-cloud" aria-label="想对你说的话">';
      opts.tagCloud.forEach((text, i) => {
        html += '<button type="button" class="fw-tag" data-fw-tag="' + i + '"><span>' + escapeHtml(text) + '</span></button>';
      });
      html += '</div>';
    }
    root.innerHTML = html;

    // 每一步通用的「取消」：随时可点，单次即柔和退出，不推进也不删除
    const cancelEl = root.querySelector('[data-fw-cancel]');
    if (cancelEl) {
      cancelEl.addEventListener('click', function (e) {
        e.stopPropagation();
        smoothClose();
      });
    }

    let fwToastEl = null;
    let fwToastHideTimer = 0;
    function showFwToast(msg) {
      if (!root) return;
      if (!fwToastEl || !fwToastEl.parentNode) {
        fwToastEl = document.createElement('div');
        fwToastEl.className = 'fw-toast';
        root.appendChild(fwToastEl);
      }
      fwToastEl.textContent = msg || '请先看完留言吧....';
      fwToastEl.classList.add('fw-toast-show');
      if (fwToastHideTimer) clearTimeout(fwToastHideTimer);
      fwToastHideTimer = setTimeout(function () {
        if (fwToastEl) fwToastEl.classList.remove('fw-toast-show');
      }, 2200);
    }

    // 真按钮点击：严格校验 textDone && !transitioning；A2 标签未点完时弹提示「请先看完留言吧....」
    let primedBtn = -1;
    const btnsWrap = root.querySelector('.fw-btns');
    const btnEls = Array.from(root.querySelectorAll('[data-fw-btn]'));
    btnEls.forEach((el) => {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        if (transitioning) return;
        if (tagTotal && clickedTags < tagTotal) {
          if (textTyped && tagsShown >= tagTotal) showFwToast('请先看完留言吧....');
          return;
        }
        if (!textDone) return;
        const idx = Number(el.getAttribute('data-fw-btn'));
        const b = opts.buttons[idx];
        if (!b || typeof b.onClick !== 'function') return;
        if (opts.requireDoubleConfirm) {
          if (primedBtn !== idx) {
            btnEls.forEach((x) => x.classList.remove('fw-btn-primed'));
            el.classList.add('fw-btn-primed');
            // 第一次点不推进，但必须给出明确提示，避免看起来“点了没反应”
            el.querySelectorAll('.fw-btn-main, .fw-btn-glitch').forEach(function (node) {
              node.textContent = '再点一次，真的要分开吗…';
            });
            primedBtn = idx;
            return; // 第一次点仅进入二次确认
          }
        }
        b.onClick();
      });
    });

    // 启动简爱式逐字显现（同步主层与花屏重影层）
    const mainChars = root.querySelectorAll('.fw-text-main .fw-ch');
    const g1Chars = hasGlitch ? root.querySelectorAll('.fw-glitch-layer.fw-g1 .fw-ch') : null;
    const g2Chars = hasGlitch ? root.querySelectorAll('.fw-glitch-layer.fw-g2 .fw-ch') : null;

    // ---------- A2 挽留标签云 ----------
    const tagCloudEl = root.querySelector('.fw-tag-cloud');
    const tagEls = Array.from(root.querySelectorAll('[data-fw-tag]'));
    const tagTotal = tagEls.length;
    let tagsShown = 0;
    let clickedTags = 0;
    let textTyped = false;
    let uiUnlocked = false;

    function setTagFont() {
      const vw = window.innerWidth;
      const mobile = vw < 560 && window.innerHeight > vw;
      const fs = mobile ? 9.5 : (vw < 520 ? 10.5 : 12);
      tagEls.forEach(function (el) { el.style.fontSize = fs + 'px'; });
    }

    // 60 个标签零散随机散布在卡片四周的环带里（允许重叠），不压住中间面板
    function layoutTags() {
      if (!tagCloudEl || !tagEls.length) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const card = root.querySelector('.fw-card');
      if (!card) return;

      // 手机竖屏：卡片置顶，60 个标签在下方可滚动的标签区里正常换行，绝不盖住卡片
      const mobile = vw < 560 && vh > vw;
      root.classList.toggle('fw-tag-mobile', mobile);
      tagCloudEl.classList.toggle('fw-tag-cloud-mobile', mobile);
      if (mobile) {
        tagEls.forEach(function (el) {
          el.style.left = '';
          el.style.top = '';
          el.style.maxWidth = '';
        });
        const cr = card.getBoundingClientRect();
        tagCloudEl.style.top = Math.round(cr.bottom + 10) + 'px';
        tagCloudEl.style.bottom = '8px';
        return;
      }
      tagCloudEl.style.top = '';
      tagCloudEl.style.bottom = '';

      const cr = card.getBoundingClientRect();
      const pad = 8;
      const cx1 = Math.max(pad, cr.left - 16);
      const cx2 = Math.min(vw - pad, cr.right + 16);
      const cy1 = Math.max(pad, cr.top - 16);
      const cy2 = Math.min(vh - pad, cr.bottom + 16);

      // 卡片四周的可用环带（左 / 右 / 上 / 下），标签在这些环带里零散随机分布，允许彼此重叠
      const bands = [];
      if (cx1 - pad >= 56) bands.push({ x: pad, y: pad, w: cx1 - pad, h: vh - pad * 2 });
      if (vw - pad - cx2 >= 56) bands.push({ x: cx2, y: pad, w: vw - pad - cx2, h: vh - pad * 2 });
      if (cy1 - pad >= 36) bands.push({ x: cx1, y: pad, w: Math.max(0, cx2 - cx1), h: cy1 - pad });
      if (vh - pad - cy2 >= 36) bands.push({ x: cx1, y: cy2, w: Math.max(0, cx2 - cx1), h: vh - pad - cy2 });
      if (!bands.length) return;

      const bandWeight = [];
      let weightSum = 0;
      bands.forEach(function (bd) {
        const wt = Math.max(1, bd.w * bd.h);
        weightSum += wt;
        bandWeight.push(wt);
      });

      // 固定的伪随机序列：同一次布局多次调用位置一致，不会来回跳动
      function rnd(idx, salt) {
        const v = Math.sin(idx * 12.9898 + salt * 78.233) * 43758.5453;
        return v - Math.floor(v);
      }

      tagEls.forEach(function (el, idx) {
        if (!el.parentNode) return;
        // 按面积加权挑一条环带，再在带内随机落点
        let pick = rnd(idx, 1) * weightSum;
        let band = bands[0];
        for (let bi = 0; bi < bands.length; bi++) {
          pick -= bandWeight[bi];
          if (pick <= 0) { band = bands[bi]; break; }
        }
        const maxW = Math.max(140, Math.min(band.w - 6, 268));
        el.style.maxWidth = maxW + 'px';
        el.style.left = '';
        el.style.top = '';
        const w = Math.min(maxW, el.offsetWidth || maxW);
        const h = el.offsetHeight || 26;
        const spanX = Math.max(0, band.w - w - 6);
        const spanY = Math.max(0, band.h - h - 6);
        const px = band.x + 3 + rnd(idx, 2) * spanX;
        const py = band.y + 3 + rnd(idx, 3) * spanY;
        el.style.left = Math.round(px) + 'px';
        el.style.top = Math.round(py) + 'px';
        el.style.zIndex = String(10 + Math.floor(rnd(idx, 4) * 50));
        el.style.setProperty('--fw-tag-rot', ((rnd(idx, 5) - 0.5) * 16).toFixed(2) + 'deg');
      });
    }

    // 取消按钮亮度：严格按「已点标签数 / 总数」从暗到亮计算，越点越亮，满点后金光透亮
    function updateCancelGlow(p) {
      if (!cancelEl) return;
      const t = Math.max(0, Math.min(1, p));
      const e = Math.pow(t, 0.72);
      const r = Math.round(150 + (255 - 150) * e);
      const g = Math.round(140 + (228 - 140) * e);
      const b = Math.round(152 + (132 - 152) * e);
      const a = 0.42 + 0.58 * e;
      cancelEl.style.color = 'rgba(' + r + ',' + g + ',' + b + ',' + a.toFixed(3) + ')';
      cancelEl.style.textShadow =
        '0 0 ' + (2 + 26 * e).toFixed(1) + 'px rgba(255,238,180,' + (0.98 * e).toFixed(3) + '),' +
        ' 0 0 ' + (8 + 70 * e).toFixed(1) + 'px rgba(255,198,92,' + (0.92 * e).toFixed(3) + ')';
      cancelEl.style.background = 'rgba(255,214,126,' + (0.03 + 0.60 * e).toFixed(3) + ')';
      cancelEl.style.boxShadow = '0 0 ' + (4 + 30 * e).toFixed(1) + 'px rgba(255,222,138,' + (0.95 * e).toFixed(3) + ')';
      cancelEl.style.transform = 'scale(' + (1 + 0.08 * e).toFixed(3) + ')';
      cancelEl.classList.toggle('fw-cancel-full', t >= 0.999);
    }

    function burstTag(el) {
      for (let i = 0; i < 8; i++) {
        const s = document.createElement('span');
        s.className = 'fw-tag-spark';
        const ang = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
        const dist = 18 + Math.random() * 22;
        s.style.setProperty('--sx', Math.cos(ang) * dist + 'px');
        s.style.setProperty('--sy', Math.sin(ang) * dist + 'px');
        s.style.animationDelay = (Math.random() * 40) + 'ms';
        el.appendChild(s);
        later(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 900);
      }
    }

    function tryUnlock() {
      if (mySeq !== stepSeq || uiUnlocked) return;
      if (!textTyped) return;
      if (tagTotal && tagsShown < tagTotal) return;
      // 标签没点完：分手按钮保持可见，但灰掉不可点
      const blocked = !!(tagTotal && clickedTags < tagTotal);
      if (btnsWrap) {
        btnsWrap.classList.remove('fw-btns-locked');
        btnsWrap.removeAttribute('aria-hidden');
        btnsWrap.classList.toggle('fw-btns-wait', blocked);
      }
      if (blocked) {
        btnEls.forEach(function (b) {
          b.disabled = false;
          b.setAttribute('aria-disabled', 'true');
          b.classList.add('fw-btn-tag-locked');
        });
        return;
      }
      uiUnlocked = true;
      textDone = true;
      btnEls.forEach(function (b) {
        b.disabled = false;
        b.removeAttribute('aria-disabled');
        b.classList.remove('fw-btn-tag-locked');
      });
    }

    if (tagTotal) {
      updateCancelGlow(0);
      setTagFont();
      layoutTags();
      requestAnimationFrame(layoutTags);
      later(layoutTags, 1100);
      if (tagResizeHandler) window.removeEventListener('resize', tagResizeHandler);
      tagResizeHandler = function () { layoutTags(); };
      window.addEventListener('resize', tagResizeHandler, { passive: true });

      const revealStagger = window.innerWidth < 520 ? 68 : 55;
      tagEls.forEach(function (el, k) {
        later(function () {
          if (mySeq !== stepSeq) return;
          el.classList.add('fw-tag-in');
          tagsShown++;
          if (tagsShown >= tagTotal) later(tryUnlock, 320);
        }, p.preTypeMs + 180 + k * revealStagger);
      });

      tagEls.forEach(function (el) {
        el.addEventListener('click', function (e) {
          e.stopPropagation();
          if (el.classList.contains('fw-tag-gone') || el.classList.contains('fw-tag-hit')) return;
          el.classList.add('fw-tag-hit');
          clickedTags++;
          updateCancelGlow(clickedTags / tagTotal);
          tryUnlock();
          burstTag(el);
          later(function () { el.classList.add('fw-tag-glint'); }, 120);
          later(function () { el.classList.add('fw-tag-gone'); }, 430);
          later(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1100);
        });
      });
    }

    let idx = 0;
    function revealNext() {
      if (mySeq !== stepSeq) return;
      if (idx >= chars.length) {
        textTyped = true;
        later(tryUnlock, p.btnDelayMs);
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
    if (tagResizeHandler) {
      window.removeEventListener('resize', tagResizeHandler);
      tagResizeHandler = null;
    }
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
    if (typeof hooks.onCancel === 'function') { try { hooks.onCancel(); } catch (e) {} }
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
      emoji: '🥺',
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
      emoji: '🥺💔',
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
      tagCloud: A2_TAGS,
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
      emoji: '🌙🥺✨',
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
      emoji: '🥺😊💐',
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
      emoji: '🥺🐾',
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
      emoji: '🎉💐🥳✨🥺',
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
            // v10.10.0：从尾声白屏回到最初标题界面时，分手音乐 4.5s 渐弱并暂停
            if (state && state.done && window.MusicManager) {
              try { window.MusicManager.fadeOutToTitle(); } catch (e) {}
            }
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
        '<img class="fw-title-logo" src="assets/logo.png" alt="呼噜喵语馆" />' +
        '<h1 class="fw-title-name">呼噜喵语馆</h1>' +
        '<p class="fw-title-sub">温暖的小屋与猫咪，一直在这里等你</p>' +
        '<div class="fw-title-actions">' +
          '<button type="button" class="fw-enter-btn" id="fw-btn-enter">进入</button>' +
          '<button type="button" class="fw-album-btn" id="fw-btn-snap-album">📷 相册</button>' +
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

  // 游戏内随时返回主页封面（点击「进入」直接恢复房间，不重新加载）
  let homeResumeCb = null;
  function showHomeCover(onResumeCb) {
    if (running) return false;
    homeResumeCb = typeof onResumeCb === 'function' ? onResumeCb : null;
    showTitleScreen(null);
    const enterBtn = rootEl && rootEl.querySelector('#fw-btn-enter');
    if (enterBtn) {
      const freshBtn = enterBtn.cloneNode(true);
      enterBtn.parentNode.replaceChild(freshBtn, enterBtn);
      freshBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (transitioning) return;
        transitioning = true;
        freshBtn.disabled = true;
        const cb = homeResumeCb;
        homeResumeCb = null;
        closeUi();
        if (cb) { try { cb(); } catch (err) {} }
      });
    }
    return true;
  }

  return {
    KEY,
    FAREWELL_IMG,
    init: function (h) { hooks = Object.assign({}, hooks, h || {}); ensureRoot(); },
    start,
    showWelcome,
    showHomeCover,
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
