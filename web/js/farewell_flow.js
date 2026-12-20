/**
 * 对外分支 · 首页封面流程（BootFlow）
 * ------------------------------------------------------------------
 * 原 farewell_flow.js（告别 / 分手仪式 / 60 条挽留标签 / 回忆清空）已整体移除，
 * 这里只保留「封面 → 进入」这条必要链路，保证游戏能正常启动与返回首页。
 *
 * 仍以 window.FarewellFlow 暴露同名 API，避免 main.js / photo_album_data.js 改动：
 *   showWelcome(cb)      启动封面，点「进入」后回调 cb（用于加载 3D 房间）
 *   showHomeCover(cb)    顶栏「🏠 主页」返回封面
 *   isDone() / getState() 永远表示「没有告别流程」
 *   init() / start() / debugReset() 全部为空实现
 *
 * 封面视觉（背景图 / LOGO）留空，等新素材到位后替换 .fw-cover 的背景即可。
 */
window.FarewellFlow = (function () {
  'use strict';

  var rootEl = null;
  var welcomeCb = null;
  var transitioning = false;

  function ensureRoot() {
    if (rootEl && rootEl.parentNode) return rootEl;
    rootEl = document.createElement('div');
    rootEl.id = 'fw-root';
    rootEl.className = 'fw-root fw-white-mode fw-cover-mode';
    document.body.appendChild(rootEl);
    return rootEl;
  }

  function closeUi() {
    if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
    rootEl = null;
  }

  function renderCover(onEnter) {
    var root = ensureRoot();
    root.className = 'fw-root fw-white-mode fw-cover-mode';
    root.setAttribute('data-step', 'boot_title');
    root.innerHTML =
      '<div class="fw-cover" aria-hidden="true" style="background:radial-gradient(120% 90% at 50% 18%, #f6e7d6 0%, #e9cdb4 38%, #c99a76 72%, #8a5a3c 100%);"></div>' +
      '<div class="fw-epilogue-stage fw-epi-show" id="fw-title-stage">' +
        '<div class="fw-title-logo" style="display:flex;align-items:center;justify-content:center;font-size:34px;border-radius:22px;background:rgba(255,248,239,0.9);color:#7c583c;box-shadow:0 8px 24px rgba(58,34,16,0.18)">🐾</div>' +
        '<h1 class="fw-title-name">呼噜喵语馆</h1>' +
        '<p class="fw-title-sub">温暖的小屋，一直在这里等你</p>' +
        '<div class="fw-title-actions">' +
          '<button type="button" class="fw-enter-btn" id="fw-btn-enter">进入</button>' +
        '</div>' +
      '</div>';

    // 静态首页（#fw-boot）与这里重复，进入交互后移除，避免两层封面叠加
    var bootEl = document.getElementById('fw-boot');
    if (bootEl && bootEl.parentNode) bootEl.parentNode.removeChild(bootEl);

    var enterBtn = root.querySelector('#fw-btn-enter');
    if (enterBtn) {
      enterBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (transitioning) return;
        transitioning = true;
        enterBtn.disabled = true;
        showHeadphoneTip(onEnter);
      });
    }
  }

  function showHeadphoneTip(onEnter) {
    var root = ensureRoot();
    transitioning = false;
    root.className = 'fw-root fw-white-mode';
    root.setAttribute('data-step', 'headphone_tip');
    var hpSvg =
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

    var okBtn = root.querySelector('#fw-btn-hp-ok');
    if (okBtn) {
      okBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (okBtn.disabled) return;
        okBtn.disabled = true;
        transitioning = true;
        closeUi();
        var cb = onEnter;
        setTimeout(function () {
          if (typeof cb === 'function') {
            try { cb(); } catch (err) {}
          }
          transitioning = false;
        }, 40);
      });
    }
  }

  function showWelcome(onEnterCb) {
    welcomeCb = typeof onEnterCb === 'function' ? onEnterCb : null;
    renderCover(function () {
      var cb = welcomeCb;
      welcomeCb = null;
      if (typeof cb === 'function') cb();
    });
    // 脚本加载期间在静态首页上点过的「进入」，这里补执行
    var pending = Array.isArray(window.__fwBootPending) ? window.__fwBootPending.splice(0) : [];
    if (pending.indexOf('enter') >= 0) {
      var eb = rootEl && rootEl.querySelector('#fw-btn-enter');
      if (eb) eb.click();
    }
    return true;
  }

  function showHomeCover(onResumeCb) {
    transitioning = false;
    renderCover(function () {
      if (typeof onResumeCb === 'function') {
        try { onResumeCb(); } catch (err) {}
      }
    });
  }

  return {
    showWelcome: showWelcome,
    showHomeCover: showHomeCover,
    init: function () {},
    start: function () { return false; },
    isDone: function () { return false; },
    getState: function () { return { done: false, deleteMochi: false, branch: null }; },
    isTestBuild: function () { return false; },
    debugReset: function () { return false; },
    closeUi: closeUi
  };
})();
