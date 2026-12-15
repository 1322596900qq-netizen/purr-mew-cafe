/**
 * 3D 全资产图鉴界面（CatalogUI · v10.1.1）
 * - 手机端优先弹层：列表页 + 3D 实时交互预览详情页
 * - 支持碰撞体积线框开关、自动适配原版 GLB 视距、一键投放至当前房间全屋网格
 */
window.CatalogUI = (function () {
  'use strict';

  function createCatalogUI(opts) {
    const modal = document.getElementById('catalog-modal');
    if (!modal || !window.FurnitureDecoupler) return null;

    const FD = window.FurnitureDecoupler;
    const summaryEl = document.getElementById('catalog-summary');
    const closeBtn = document.getElementById('btn-catalog-close');
    const tabsEl = document.getElementById('catalog-tabs');
    const gridEl = document.getElementById('catalog-grid');
    const listView = document.getElementById('catalog-list-view');
    const detailView = document.getElementById('catalog-detail-view');
    const backBtn = document.getElementById('btn-catalog-back');
    const colToggleBtn = document.getElementById('btn-catalog-collider');
    const stageEl = document.getElementById('catalog-preview-stage');
    const titleEl = document.getElementById('catalog-detail-title');
    const subEl = document.getElementById('catalog-detail-sub');
    const metaEl = document.getElementById('catalog-detail-meta');
    const descEl = document.getElementById('catalog-detail-desc');
    const actionBtn = document.getElementById('btn-catalog-action');

    let curCat = 'all';
    let curEntry = null;
    let showCollider = true;
    let pRenderer = null, pScene = null, pCamera = null, pAnim = 0;
    let currentMesh = null, currentWire = null;
    let orbitTheta = 0.65, orbitPhi = 0.52, orbitRadius = 2.6, orbitTargetY = 0.45;
    let dragging = false, lastX = 0, lastY = 0;

    function ensurePreviewRenderer() {
      if (pRenderer || !stageEl) return;
      const w = stageEl.clientWidth || 320;
      const h = stageEl.clientHeight || 220;
      pRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
      pRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      pRenderer.setSize(w, h);
      pRenderer.outputEncoding = THREE.sRGBEncoding;
      stageEl.innerHTML = '';
      stageEl.appendChild(pRenderer.domElement);

      pScene = new THREE.Scene();
      pScene.background = new THREE.Color('#201926');
      pCamera = new THREE.PerspectiveCamera(36, w / h, 0.1, 80);

      pScene.add(new THREE.AmbientLight(0xfff4eb, 0.85));
      const key = new THREE.DirectionalLight(0xfff5e8, 0.95);
      key.position.set(4, 7, 5);
      pScene.add(key);
      const grid = new THREE.GridHelper(6, 15, 0x5c4b7a, 0x372c4d);
      pScene.add(grid);

      pRenderer.domElement.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; });
      window.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        orbitTheta -= (e.clientX - lastX) * 0.012;
        orbitPhi = Math.max(0.18, Math.min(1.35, orbitPhi - (e.clientY - lastY) * 0.009));
        lastX = e.clientX; lastY = e.clientY;
      });
      window.addEventListener('pointerup', () => { dragging = false; });
    }

    function tickPreview() {
      pAnim = requestAnimationFrame(tickPreview);
      if (!pRenderer || !pScene || !pCamera || modal.classList.contains('hidden')) return;
      if (!dragging) orbitTheta += 0.008;
      pCamera.position.set(
        Math.sin(orbitTheta) * Math.cos(orbitPhi) * orbitRadius,
        orbitTargetY + Math.sin(orbitPhi) * orbitRadius,
        Math.cos(orbitTheta) * Math.cos(orbitPhi) * orbitRadius
      );
      pCamera.lookAt(0, orbitTargetY, 0);
      pRenderer.render(pScene, pCamera);
    }

    function renderTabs() {
      if (!tabsEl) return;
      tabsEl.innerHTML = '';
      FD.CATEGORIES.forEach((c) => {
        const b = document.createElement('button');
        b.className = 'cat-filter-btn' + (c.id === curCat ? ' active' : '');
        b.textContent = c.label;
        b.addEventListener('click', () => { curCat = c.id; renderTabs(); renderGrid(); });
        tabsEl.appendChild(b);
      });
    }

    function renderGrid() {
      if (!gridEl) return;
      const sum = FD.getSummary();
      if (summaryEl) summaryEl.textContent = '共 ' + sum.total + ' 项资产（' + sum.cats + ' 猫 · ' + sum.petDecor + ' 互动 · ' + sum.furniture + ' 家具）已确立碰撞体';
      gridEl.innerHTML = '';
      FD.getEntriesByCategory(curCat).forEach((entry) => {
        const card = document.createElement('button');
        card.className = 'catalog-card';
        const roomTxt = FD.ROOM_LABELS[entry.room] || entry.room;
        card.innerHTML = '<div class="cc-ico">' + entry.icon + '</div><div class="cc-name">' + entry.name + '</div><div class="cc-tag">' + roomTxt + '</div>';
        card.addEventListener('click', () => openDetail(entry.id));
        gridEl.appendChild(card);
      });
    }

    async function openDetail(entryId) {
      const entry = FD.getEntry(entryId);
      if (!entry) return null;
      curEntry = entry;
      if (listView) listView.classList.add('hidden');
      if (detailView) detailView.classList.remove('hidden');

      if (titleEl) titleEl.textContent = entry.icon + ' ' + entry.name;
      if (subEl) subEl.textContent = (FD.ROOM_LABELS[entry.room] || '') + ' · ' + (FD.hasExtractedModel(entry.id) ? '原版 Blender GLB 无损提取' : '3D 预制体');
      if (descEl) descEl.textContent = entry.desc || '';

      const col = entry.collider;
      const sizeStr = col.shape === 'box' ? (col.w + ' × ' + col.d + ' × ' + col.h + ' m') : ('半径 ' + col.r + 'm · 高 ' + col.h + 'm');
      const gx = col.shape === 'box' ? Math.max(1, Math.ceil(col.w / FD.GRID_UNIT)) : Math.max(1, Math.ceil((col.r * 2) / FD.GRID_UNIT));
      const gz = col.shape === 'box' ? Math.max(1, Math.ceil(col.d / FD.GRID_UNIT)) : gx;
      if (metaEl) {
        metaEl.innerHTML =
          '<div class="cd-box"><span>碰撞体积类型</span><b>' + (col.shape === 'box' ? 'OBB 矩形盒' : '圆柱体') + '</b></div>' +
          '<div class="cd-box"><span>标准尺寸 (W×D×H)</span><b>' + sizeStr + '</b></div>' +
          '<div class="cd-box"><span>全屋网格占用</span><b>' + gx + ' × ' + gz + ' 格 (0.4m/格)</b></div>' +
          '<div class="cd-box"><span>猫咪高台落脚</span><b>' + (entry.perchY ? ('支持 · 台面高 ' + entry.perchY + 'm') : '仅地面互动') + '</b></div>';
      }
      if (actionBtn) {
        actionBtn.textContent = entry.group === 'cat' ? '🐾 聚焦查看这只猫咪' : '🛋️ 放入当前房间装修网格';
      }

      ensurePreviewRenderer();
      if (currentMesh) { pScene.remove(currentMesh); currentMesh = null; }
      if (currentWire) { pScene.remove(currentWire); currentWire = null; }

      currentMesh = await FD.createPreviewMeshAsync(entry.id);
      pScene.add(currentMesh);
      currentWire = FD.createColliderWireframe(entry);
      currentWire.visible = showCollider;
      pScene.add(currentWire);

      const box = new THREE.Box3().setFromObject(currentMesh);
      const sz = new THREE.Vector3();
      box.getSize(sz);
      const maxDim = Math.max(col.shape === 'box' ? Math.max(col.w, col.d, col.h) : Math.max(col.r * 2, col.h), sz.x || 0, sz.y || 0, sz.z || 0);
      orbitRadius = Math.max(1.55, maxDim * 1.65);
      orbitTargetY = Math.max(0.28, Math.max(col.h || 0.5, sz.y || 0) * 0.44);
      if (!pAnim) tickPreview();
      return entry;
    }

    function open(catId) {
      if (catId) curCat = catId;
      modal.classList.remove('hidden');
      if (listView) listView.classList.remove('hidden');
      if (detailView) detailView.classList.add('hidden');
      renderTabs();
      renderGrid();
    }

    function close() {
      modal.classList.add('hidden');
    }

    if (closeBtn) closeBtn.addEventListener('click', close);
    if (backBtn) backBtn.addEventListener('click', () => {
      if (detailView) detailView.classList.add('hidden');
      if (listView) listView.classList.remove('hidden');
    });
    if (colToggleBtn) colToggleBtn.addEventListener('click', () => {
      showCollider = !showCollider;
      colToggleBtn.classList.toggle('active', showCollider);
      if (currentWire) currentWire.visible = showCollider;
    });
    if (actionBtn) actionBtn.addEventListener('click', () => {
      if (!curEntry) return;
      close();
      if (curEntry.group === 'cat' && opts && opts.onFocusCat) opts.onFocusCat(curEntry.catKey);
      else if (opts && opts.onPlaceFurniture) opts.onPlaceFurniture(curEntry.id);
    });

    return { open, close, openDetail };
  }

  return { createCatalogUI };
})();
