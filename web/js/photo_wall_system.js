/**
 * 47 张挂墙互动相册集 3D 系统（PhotoWallSystem）
 * - 胡桃木外框 + 亚麻软木底板 + 顶部黄铜画廊射灯 + 6 排挂绳 + 47 张独立可翻转 3D 拍立得照片卡
 * - 点击任意照片卡：平滑前移抬起并 180° 3D 翻转，展现背面复古明信片手写文字
 * - 支持全墙视角 / 单张特写视角相机坐标自动计算（完美适配手机竖屏 390x844 与桌面横屏）
 */
window.PhotoWallSystem = (function () {
  'use strict';

  // v10.9.0：每个面板 10 张大照片（2 排 × 5 列），超过 10 张分页
  const TOTAL_PHOTOS = 10;
  const PER_PAGE = 10;
  const ROWS = 2;
  const COLS = 5;
  const BOARD_W = 2.68;
  const BOARD_H = 1.98;
  const BOARD_D = 0.044;
  const CARD_W = 0.48;
  const CARD_H = 0.66;
  const CARD_T = 0.010;
  const STEP_X = 0.51;
  const STEP_Y = 0.74;
  const GRID_TOP_Y = 0.515;
  const NOTE_STRIP_W = 2.44;
  const NOTE_STRIP_H = 0.245;
  const NOTE_STRIP_Y = -0.775;

  const activeControllers = new Set();

  // v12.0 图片解码 LRU 缓存与并发限流（杜绝 85MB 单文件 188 张回忆图同时解码撑爆内存）
  const IMG_LRU_MAX = 16;
  const imgLru = new Map(); // src -> { canvas/bitmap, w, h }
  let activeDecodes = 0;
  const MAX_CONCURRENT_DECODES = 2;
  const decodeQueue = [];

  function releaseBitmapEntry(entry) {
    if (!entry) return;
    if (entry.isBitmap && typeof entry.bmp.close === 'function') {
      try { entry.bmp.close(); } catch (e) {}
    } else if (entry.canvas) {
      entry.canvas.width = 0;
      entry.canvas.height = 0;
    }
  }

  function putImgLru(src, entry) {
    if (imgLru.has(src)) {
      imgLru.delete(src);
    }
    imgLru.set(src, entry);
    while (imgLru.size > IMG_LRU_MAX) {
      const oldestKey = imgLru.keys().next().value;
      const oldVal = imgLru.get(oldestKey);
      imgLru.delete(oldestKey);
      releaseBitmapEntry(oldVal);
    }
  }

  function pumpDecodeQueue() {
    while (activeDecodes < MAX_CONCURRENT_DECODES && decodeQueue.length > 0) {
      const job = decodeQueue.shift();
      if (!job || job.cancelled()) continue;
      if (imgLru.has(job.src)) {
        const hit = imgLru.get(job.src);
        imgLru.delete(job.src);
        imgLru.set(job.src, hit);
        job.done(hit.drawable);
        continue;
      }
      activeDecodes++;
      decodeImageScaled(job.src, 512)
        .then(function (entry) {
          activeDecodes = Math.max(0, activeDecodes - 1);
          if (entry) {
            putImgLru(job.src, entry);
            if (!job.cancelled()) job.done(entry.drawable);
          } else if (!job.cancelled()) {
            job.fail();
          }
          pumpDecodeQueue();
        })
        .catch(function () {
          activeDecodes = Math.max(0, activeDecodes - 1);
          if (!job.cancelled()) job.fail();
          pumpDecodeQueue();
        });
    }
  }

  function decodeImageScaled(src, maxSide) {
    return new Promise(function (resolve) {
      const img = new Image();
      img.decoding = 'async';
      if (/^https?:/i.test(src)) img.crossOrigin = 'anonymous';
      const finishImg = function () {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        if (!iw || !ih) { resolve(null); return; }
        // 缩放到最大边 <= maxSide 的轻量离屏缩略图，显存/内存占用降低 75%+
        const scale = Math.min(1, maxSide / Math.max(iw, ih));
        const dw = Math.max(1, Math.round(iw * scale));
        const dh = Math.max(1, Math.round(ih * scale));
        const c = document.createElement('canvas');
        c.width = dw; c.height = dh;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, dw, dh);
        // 立刻断开原始大图引用，协助 GC 回收
        img.onload = img.onerror = null;
        img.src = '';
        resolve({ drawable: c, canvas: c, w: dw, h: dh, isBitmap: false });
      };
      img.onload = function () {
        if (typeof img.decode === 'function') {
          img.decode().then(finishImg, finishImg);
        } else {
          finishImg();
        }
      };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  // 共享小型模糊缓冲画布（替代极耗 CPU 的 ctx.filter = 'blur(16px)'）
  let blurScratchCanvas = null;
  function drawFastBlurredBg(ctx, loadedImg, px, py, pw, ph, iw, ih) {
    if (!blurScratchCanvas) {
      blurScratchCanvas = document.createElement('canvas');
      blurScratchCanvas.width = 24;
      blurScratchCanvas.height = 32;
    }
    const bctx = blurScratchCanvas.getContext('2d');
    const coverScale = Math.max(24 / iw, 32 / ih);
    bctx.clearRect(0, 0, 24, 32);
    bctx.drawImage(
      loadedImg,
      (24 - iw * coverScale) * 0.5,
      (32 - ih * coverScale) * 0.5,
      iw * coverScale,
      ih * coverScale
    );
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(blurScratchCanvas, px, py, pw, ph);
    ctx.restore();
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function renderFrontCanvas(photo, loadedImg, total, opts, targetCanvas) {
    // v10.9.0：大照片竖版拍立得（每页 10 张）；v12.0 支持复用已有 canvas 避免频繁分配与 GC
    const opt = opts || {};
    const S = opt.scale || 1;
    const BW = 384, BH = 528;
    const tw = Math.round(BW * S);
    const th = Math.round(BH * S);
    const c = (targetCanvas && targetCanvas.width === tw && targetCanvas.height === th)
      ? targetCanvas
      : document.createElement('canvas');
    if (c.width !== tw) c.width = tw;
    if (c.height !== th) c.height = th;
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (S !== 1) ctx.scale(S, S);
    const totalN = total || TOTAL_PHOTOS;

    // 温暖拍立得纸边
    ctx.fillStyle = '#fcf9f3';
    ctx.fillRect(0, 0, BW, BH);

    // 照片内框区域（底部留出写字边：标题 + 两行留言）
    const NOTE_H = 104;
    const px = 16, py = 16, pw = BW - 32, ph = BH - 32 - NOTE_H;
    ctx.save();
    drawRoundedRect(ctx, px, py, pw, ph, 5);
    ctx.clip();

    if (loadedImg && loadedImg.width > 0) {
      const iw = loadedImg.naturalWidth || loadedImg.width;
      const ih = loadedImg.naturalHeight || loadedImg.height;
      if (opt.fit === 'contain') {
        // 放大查看时：用 24x32 降采样双线性模糊铺底（比 ctx.filter blur 快 50x，零主线程卡顿）
        drawFastBlurredBg(ctx, loadedImg, px, py, pw, ph, iw, ih);

        const fitScale = Math.min(pw / iw, ph / ih);
        const dw = iw * fitScale;
        const dh = ih * fitScale;
        const dx = px + (pw - dw) * 0.5;
        const dy = py + (ph - dh) * 0.5;
        ctx.drawImage(loadedImg, dx, dy, dw, dh);
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 3;
        ctx.strokeRect(dx, dy, dw, dh);
      } else {
        // 墙上缩略图：cover 居中裁剪填充
        const scale = Math.max(pw / iw, ph / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(loadedImg, px + (pw - dw) * 0.5, py + (ph - dh) * 0.5, dw, dh);
      }
    } else {
      // 温柔渐变占位卡片
      const pal = (photo && photo.palette) || ['#f6d5c4', '#e8a88a', '#7c4d3a'];
      const grad = ctx.createLinearGradient(px, py, px + pw, py + ph);
      grad.addColorStop(0, pal[0]);
      grad.addColorStop(1, pal[1]);
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, pw, ph);

      // 柔光圆 + 山丘剪影
      ctx.fillStyle = 'rgba(255,255,255,0.40)';
      ctx.beginPath();
      ctx.arc(px + pw * 0.72, py + ph * 0.24, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.moveTo(px, py + ph);
      ctx.quadraticCurveTo(px + pw * 0.28, py + ph * 0.62, px + pw * 0.60, py + ph * 0.84);
      ctx.quadraticCurveTo(px + pw * 0.82, py + ph * 0.70, px + pw, py + ph * 0.88);
      ctx.lineTo(px + pw, py + ph);
      ctx.closePath();
      ctx.fill();

      // 虚线内框 + 中心文字
      ctx.setLineDash([10, 8]);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, px + 22, py + 22, pw - 44, ph - 44, 14);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pal[2];
      ctx.globalAlpha = 0.85;
      if (photo && photo.placeholder) {
        ctx.font = '46px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
        ctx.fillText('💌', px + pw * 0.5, py + ph * 0.42);
        ctx.font = 'bold 30px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('回忆待放入', px + pw * 0.5, py + ph * 0.58);
      } else if (photo && photo.blank) {
        ctx.font = 'bold 64px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('＋', px + pw * 0.5, py + ph * 0.42);
        ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('放入你的照片', px + pw * 0.5, py + ph * 0.58);
      } else {
        const num = String((photo ? photo.index : 0) + 1).padStart(2, '0');
        ctx.font = 'bold 48px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText('#' + num, px + pw * 0.5, py + ph * 0.5);
      }
      ctx.globalAlpha = 1.0;
    }
    ctx.restore();

    // 照片框极细内阴影边
    ctx.strokeStyle = 'rgba(60,40,25,0.12)';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, px, py, pw, ph, 5);
    ctx.stroke();

    // 底部拍立得：小标题 + 照片下方的留言（不再翻面看背面）
    const idxNum = String((photo ? photo.index : 0) + 1).padStart(2, '0');
    const title = (photo && photo.title) || ('回忆 #' + idxNum);
    const stripTop = BH - NOTE_H + 2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#4a3a2e';
    ctx.font = '600 19px "PingFang SC", "Kaiti SC", "STKaiti", "Microsoft YaHei", sans-serif';
    ctx.fillText(String(title).slice(0, 14), 20, stripTop + 16);

    ctx.fillStyle = '#a08c7a';
    ctx.font = '600 15px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(idxNum + '/' + totalN, BW - 18, stripTop + 16);

    // 有 note 字段就照原样显示（空字符串=这页故意留白），只有完全没写才给提示语
    const noteText = (photo && typeof photo.note === 'string') ? photo.note : '这一张还没写下留言。';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7d6754';
    ctx.font = '400 17px "PingFang SC", "Kaiti SC", "STKaiti", "Microsoft YaHei", sans-serif';
    const noteLines = wrapLines(ctx, noteText, BW - 44, 3);
    for (let i = 0; i < noteLines.length; i++) {
      ctx.fillText(noteLines[i], 20, stripTop + 44 + i * 21);
    }

    return c;
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    const paragraphs = String(text || '').split(/\r?\n/);
    const lines = [];
    for (let p = 0; p < paragraphs.length; p++) {
      const para = paragraphs[p];
      if (!para) { lines.push(''); continue; }
      let cur = '';
      for (let i = 0; i < para.length; i++) {
        const ch = para[i];
        const test = cur + ch;
        if (ctx.measureText(test).width > maxWidth && cur.length > 0) {
          lines.push(cur);
          cur = ch;
          if (lines.length >= maxLines) return lines;
        } else {
          cur = test;
        }
      }
      if (cur) lines.push(cur);
      if (lines.length >= maxLines) return lines.slice(0, maxLines);
    }
    return lines.slice(0, maxLines);
  }

  function renderBackCanvas(photo, total) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 704;
    const ctx = c.getContext('2d');

    // 复古暖米色相纸背面
    ctx.fillStyle = '#f8f1e3';
    ctx.fillRect(0, 0, c.width, c.height);

    // 外框复古细线
    ctx.strokeStyle = 'rgba(138, 108, 78, 0.28)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, c.width - 36, c.height - 36);

    // 顶部邮戳与日期
    const idxNum = String((photo ? photo.index : 0) + 1).padStart(2, '0');
    const title = (photo && photo.title) || ('回忆 #' + idxNum);
    const date = (photo && photo.date) || '2026';

    ctx.fillStyle = '#7c583c';
    ctx.font = 'bold 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(title.slice(0, 14), 38, 38);

    // 右上角复古编号章
    ctx.save();
    ctx.strokeStyle = 'rgba(182, 92, 68, 0.65)';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, c.width - 134, 34, 96, 42, 8);
    ctx.stroke();
    ctx.fillStyle = '#b65c44';
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('#' + idxNum + '/' + (total || TOTAL_PHOTOS), c.width - 86, 56);
    ctx.restore();

    ctx.fillStyle = '#9c836c';
    ctx.font = '600 20px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(date, 38, 74);

    // 横向信纸暗线
    ctx.strokeStyle = 'rgba(154, 128, 100, 0.22)';
    ctx.lineWidth = 2;
    const lineStartY = 126;
    const lineGap = 46;
    for (let r = 0; r < 11; r++) {
      const ly = lineStartY + r * lineGap;
      ctx.beginPath();
      ctx.moveTo(36, ly);
      ctx.lineTo(c.width - 36, ly);
      ctx.stroke();
    }

    // 背面手写正文
    const noteText = (photo && photo.note) || (photo && photo.memory ? '这一格还在等一张我们的照片。' : '这张照片背后还没有写字，点击「写背面字」写下当时的心情吧～');
    ctx.fillStyle = '#3b2c22';
    ctx.font = '500 28px "PingFang SC", "Kaiti SC", "STKaiti", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const lines = wrapLines(ctx, noteText, c.width - 78, 8);
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], 40, lineStartY + i * lineGap + 30);
    }

    // 底部温馨小印记
    ctx.fillStyle = 'rgba(140, 112, 86, 0.72)';
    ctx.font = '500 19px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('🐾 轻点翻回正面', c.width - 36, c.height - 32);

    return c;
  }

  function makeCanvasTexture(canvas) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function renderNoteStripCanvas(msg) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 128;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#fff9ee';
    drawRoundedRect(ctx, 4, 4, c.width - 8, c.height - 8, 16);
    ctx.fill();
    ctx.strokeStyle = '#d4b483';
    ctx.lineWidth = 4;
    ctx.stroke();

    // 左侧暖橘徽章
    ctx.fillStyle = '#e7a95f';
    drawRoundedRect(ctx, 26, 34, 174, 60, 30);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('墙面留言条', 113, 64);

    // 中间留言正文
    const txt = (msg && msg.text) ? msg.text : '这是一面新的相册墙，点这里写下你想写的话～';
    const author = (msg && msg.author) ? (' — ' + msg.author) : '';
    const full = txt + author;
    ctx.fillStyle = '#4a3525';
    ctx.font = '600 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const maxW = 580;
    let display = full;
    if (ctx.measureText(display).width > maxW) {
      while (display.length > 4 && ctx.measureText(display + '...').width > maxW) {
        display = display.slice(0, -1);
      }
      display += '...';
    }
    ctx.fillText(display, 222, 64);

    // 右侧可点击提示胶囊
    ctx.fillStyle = '#f6e4c8';
    drawRoundedRect(ctx, c.width - 196, 36, 168, 56, 28);
    ctx.fill();
    ctx.strokeStyle = '#d4a35d';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#8a5824';
    ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((msg && msg.readOnly) ? '只读回忆' : '点击留言 ▸', c.width - 112, 64);

    return c;
  }

  function createCorkTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d9c4a3';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
      const rx = Math.abs(x) * 256;
      const ry = Math.abs(y) * 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130,96,62,0.12)' : 'rgba(255,248,232,0.16)';
      ctx.fillRect(rx, ry, 3, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createPhotoWallMesh(itemScale) {
    const group = new THREE.Group();
    group.scale.setScalar(itemScale || 1.25);

    const walnutMat = new THREE.MeshStandardMaterial({ color: 0x4b2e1b, roughness: 0.52, metalness: 0.06 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9ad5b, roughness: 0.30, metalness: 0.78 });
    const corkMat = new THREE.MeshStandardMaterial({ map: createCorkTexture(), roughness: 0.92 });
    const twineMat = new THREE.MeshStandardMaterial({ color: 0x9b7a55, roughness: 0.9 });
    const paperBodyMat = new THREE.MeshStandardMaterial({ color: 0xf7f0e4, roughness: 0.82 });

    // 1. 软木亚麻背板
    const backBoard = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W, BOARD_H, BOARD_D), corkMat);
    backBoard.position.set(0, 0, BOARD_D * 0.5);
    backBoard.receiveShadow = true;
    backBoard.userData.isPhotoWallBoard = true;
    group.add(backBoard);

    // 2. 四周胡桃木实木画框
    const ft = 0.062;
    const fd = 0.072;
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + ft * 2, ft, fd), walnutMat);
    topBar.position.set(0, BOARD_H * 0.5 + ft * 0.5, fd * 0.5);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + ft * 2, ft, fd), walnutMat);
    botBar.position.set(0, -BOARD_H * 0.5 - ft * 0.5, fd * 0.5);
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(ft, BOARD_H, fd), walnutMat);
    leftBar.position.set(-BOARD_W * 0.5 - ft * 0.5, 0, fd * 0.5);
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(ft, BOARD_H, fd), walnutMat);
    rightBar.position.set(BOARD_W * 0.5 + ft * 0.5, 0, fd * 0.5);
    [topBar, botBar, leftBar, rightBar].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.isPhotoWallBoard = true;
      group.add(m);
    });

    // 3. 顶部黄铜画廊暖光射灯条
    const lampArmL = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.16), brassMat);
    lampArmL.position.set(-0.62, BOARD_H * 0.5 + ft + 0.02, 0.10);
    const lampArmR = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.16), brassMat);
    lampArmR.position.set(0.62, BOARD_H * 0.5 + ft + 0.02, 0.10);
    const lampTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.56, 12), brassMat);
    lampTube.rotation.z = Math.PI * 0.5;
    lampTube.position.set(0, BOARD_H * 0.5 + ft + 0.02, 0.18);
    const lampGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff2d2,
      emissive: 0xffcc72,
      emissiveIntensity: 0.72,
      roughness: 0.35
    });
    const lampGlow = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.014, 0.026), lampGlowMat);
    lampGlow.position.set(0, BOARD_H * 0.5 + ft - 0.002, 0.18);
    const galleryLight = new THREE.PointLight(0xffdfb0, 0.55, 5.2, 1.8);
    galleryLight.position.set(0, BOARD_H * 0.5 - 0.06, 0.42);
    group.add(lampArmL, lampArmR, lampTube, lampGlow, galleryLight);

    // 4. 4 排横向麻绳挂线
    const startY = GRID_TOP_Y;
    for (let r = 0; r < ROWS; r++) {
      const ry = startY - r * STEP_Y + CARD_H * 0.44;
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, BOARD_W - 0.06, 6), twineMat);
      wire.rotation.z = Math.PI * 0.5;
      wire.position.set(0, ry, BOARD_D + 0.006);
      group.add(wire);
    }

    // 5. 24 张（4×6）独立可翻转 3D 纯白框大照片卡
    const cardGeo = new THREE.PlaneGeometry(CARD_W, CARD_H);
    const bodyGeo = new THREE.BoxGeometry(CARD_W, CARD_H, CARD_T);
    const clipGeo = new THREE.BoxGeometry(0.032, 0.044, 0.018);
    const PAD = window.PhotoAlbumData;
    const albumTotal = () => albumLen();
    const shownTotal = () => albumLen();
    const pageCount = () => Math.max(1, Math.ceil(Math.max(0, albumLen() - baseIndex) / PER_PAGE));
    let page = 0;
    let baseIndex = 0;   // 本房间在全局相册里的起始指针
    const cards = [];
    const cardHitMeshes = [];

    function albumLen() {
      const PAD = window.PhotoAlbumData;
      if (PAD && PAD.getAlbumTotal) return PAD.getAlbumTotal();
      return PAD && PAD.getTotal ? PAD.getTotal() : PER_PAGE;
    }
    // localIdx 是本房间相册内的相对序号，换成全局序号后取照片
    function albumPhotoAt(localIdx) {
      const PAD = window.PhotoAlbumData;
      if (!PAD) return null;
      const gi = baseIndex + localIdx;
      if (PAD.getAlbumPhoto) {
        const p = PAD.getAlbumPhoto(gi);
        if (p) return p;
        // 越过整本相册末尾：留一格空白，不留上一页的旧照片
        return { index: gi, src: '', title: '这一页的留白', date: '', note: '', placeholder: true };
      }
      return PAD.getPhoto ? PAD.getPhoto(gi) : null;
    }

    let idx = 0;
    for (let row = 0; row < ROWS; row++) {
      const colsInRow = COLS;
      const rowStartX = -((colsInRow - 1) * STEP_X) * 0.5;
      const cy = startY - row * STEP_Y;

      for (let col = 0; col < colsInRow && idx < TOTAL_PHOTOS; col++, idx++) {
        const cx = rowStartX + col * STEP_X;
        const photo = (PAD && albumPhotoAt(idx)) || { index: idx, title: '回忆 #' + String(idx + 1).padStart(2, '0'), note: '' };
        const restTilt = (((idx * 7) % 5) - 2) * 0.012;

        const pivot = new THREE.Group();
        pivot.position.set(cx, cy, BOARD_D + 0.016);
        pivot.rotation.z = restTilt;

        // 顶部小金夹子（挂在底板上不随照片翻转）
        const clip = new THREE.Mesh(clipGeo, brassMat);
        clip.position.set(cx, cy + CARD_H * 0.48, BOARD_D + 0.018);
        group.add(clip);

        const frontTex = makeCanvasTexture(renderFrontCanvas(photo, null, shownTotal()));
        const frontMat = new THREE.MeshStandardMaterial({
          map: frontTex,
          roughness: 0.62,
          metalness: 0.02
        });
        const frontMesh = new THREE.Mesh(cardGeo, frontMat);
        frontMesh.position.z = CARD_T * 0.5 + 0.0012;

        const backMat = new THREE.MeshStandardMaterial({
          color: 0xf8f1e3,
          roughness: 0.78,
          metalness: 0.0
        });
        const backMesh = new THREE.Mesh(cardGeo, backMat);
        backMesh.position.z = -(CARD_T * 0.5 + 0.0012);
        backMesh.rotation.y = Math.PI;

        const bodyMesh = new THREE.Mesh(bodyGeo, paperBodyMat);
        pivot.add(bodyMesh, frontMesh, backMesh);
        group.add(pivot);

        const cardRec = {
          index: idx,
          pivot,
          frontMesh,
          backMesh,
          frontMat,
          backMat,
          backRendered: false,
          restX: cx,
          restY: cy,
          restZ: BOARD_D + 0.016,
          restTilt,
          flipTarget: 0,
          flipAngle: 0,
          isFocused: false,
          img: null,
          imgSrc: '',
          frontMode: 'cover'
        };
        cards.push(cardRec);

        [bodyMesh, frontMesh, backMesh].forEach((m) => {
          m.userData.isPhotoCard = true;
          m.userData.photoIndex = idx;
          m.userData.photoIdx = idx;
          cardHitMeshes.push(m);
        });
      }
    }

    // 6. 底部可点击 3D 墙面留言条（带左右黄铜图钉）
    const initWallMsg = (window.PhotoAlbumData && window.PhotoAlbumData.getWallMessage)
      ? window.PhotoAlbumData.getWallMessage()
      : { text: '欢迎来到四猫暖光小屋，点这里写下你的专属留言条～', author: '铲屎官' };
    const noteStripTex = makeCanvasTexture(renderNoteStripCanvas(initWallMsg));
    const noteStripMat = new THREE.MeshStandardMaterial({
      map: noteStripTex,
      roughness: 0.68,
      metalness: 0.02
    });
    const noteStripBody = new THREE.Mesh(
      new THREE.BoxGeometry(NOTE_STRIP_W, NOTE_STRIP_H, 0.012),
      paperBodyMat
    );
    noteStripBody.position.set(0, NOTE_STRIP_Y, BOARD_D + 0.012);
    const noteStripMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(NOTE_STRIP_W, NOTE_STRIP_H),
      noteStripMat
    );
    noteStripMesh.position.set(0, NOTE_STRIP_Y, BOARD_D + 0.0195);
    const pinGeo = new THREE.SphereGeometry(0.022, 10, 8);
    const pinL = new THREE.Mesh(pinGeo, brassMat);
    pinL.position.set(-NOTE_STRIP_W * 0.47, NOTE_STRIP_Y + NOTE_STRIP_H * 0.34, BOARD_D + 0.024);
    const pinR = new THREE.Mesh(pinGeo, brassMat);
    pinR.position.set(NOTE_STRIP_W * 0.47, NOTE_STRIP_Y + NOTE_STRIP_H * 0.34, BOARD_D + 0.024);
    [noteStripBody, noteStripMesh].forEach((m) => {
      m.userData.isPhotoWallNoteStrip = true;
    });
    group.add(noteStripBody, noteStripMesh, pinL, pinR);

    function refreshWallNote() {
      const msg = (window.PhotoAlbumData && window.PhotoAlbumData.getWallMessage)
        ? window.PhotoAlbumData.getWallMessage()
        : initWallMsg;
      const tex = makeCanvasTexture(renderNoteStripCanvas(msg));
      if (noteStripMat.map) noteStripMat.map.dispose();
      noteStripMat.map = tex;
      noteStripMat.needsUpdate = true;
    }

    function ensureBackTexture(cardRec) {
      if (!cardRec || cardRec.backRendered) return;
      const photo = albumPhotoAt(page * PER_PAGE + cardRec.index);
      const tex = makeCanvasTexture(renderBackCanvas(photo, shownTotal()));
      if (cardRec.backMat.map) cardRec.backMat.map.dispose();
      cardRec.backMat.map = tex;
      cardRec.backMat.color.setHex(0xffffff);
      cardRec.backMat.needsUpdate = true;
      cardRec.backRendered = true;
    }

    // 聚焦时用 contain 完整显示原图（不裁切），缩略图仍用 cover；尽量复用已有 Canvas 与 Texture
    function renderCardFront(cardRec, photo, photoIndex) {
      if (!cardRec || !photo || cardRec.disposed) return;
      const focused = !!cardRec.isFocused;
      const tier = window.__qualityTier || 'medium';
      const focusScale = tier === 'high' ? 1.5 : 1.0;
      const opts = focused ? { fit: 'contain', scale: focusScale } : { fit: 'cover', scale: 1 };
      const existingTex = cardRec.frontMat.map;
      const existingCanvas = existingTex && existingTex.image && existingTex.image.tagName === 'CANVAS' ? existingTex.image : null;
      const cv = renderFrontCanvas(photo, cardRec.img || null, shownTotal(), opts, existingCanvas);
      if (existingTex && cv === existingCanvas) {
        existingTex.needsUpdate = true;
      } else {
        const fTex = makeCanvasTexture(cv);
        if (existingTex) existingTex.dispose();
        if (existingCanvas && existingCanvas !== cv) { existingCanvas.width = 0; existingCanvas.height = 0; }
        cardRec.frontMat.map = fTex;
        cardRec.frontMat.needsUpdate = true;
      }
      cardRec.frontMode = focused ? 'focus' : 'cover';
    }

    // photoIndex 为相册全局序号（page * 10 + slot）；不在当前页则忽略
    function refreshCard(photoIndex) {
      const slot = photoIndex - page * PER_PAGE;
      const cardRec = cards[slot];
      if (!cardRec || cardRec.disposed) return;
      const photo = albumPhotoAt(photoIndex);
      if (!photo) return;
      const totalN = shownTotal();
      const token = (cardRec.loadToken = (cardRec.loadToken || 0) + 1);

      // 更新背面（若已渲染或正处于背面则立即刷新）
      if (cardRec.backRendered || cardRec.flipTarget > 0.5) {
        const bTex = makeCanvasTexture(renderBackCanvas(photo, totalN));
        if (cardRec.backMat.map) cardRec.backMat.map.dispose();
        cardRec.backMat.map = bTex;
        cardRec.backMat.color.setHex(0xffffff);
        cardRec.backMat.needsUpdate = true;
        cardRec.backRendered = true;
      }

      // 更新正面照片：同一张已缓存时直接重绘，避免聚焦/翻页时闪烁
      if (photo.src && cardRec.img && cardRec.imgSrc === photo.src) {
        renderCardFront(cardRec, photo, photoIndex);
        return;
      }
      if (photo.src) {
        // 先查模块级缩放缩略图 LRU，命中即零延迟直接绘制
        const lruHit = imgLru.get(photo.src);
        if (lruHit) {
          imgLru.delete(photo.src);
          imgLru.set(photo.src, lruHit);
          cardRec.img = lruHit.drawable;
          cardRec.imgSrc = photo.src;
          renderCardFront(cardRec, photo, photoIndex);
          return;
        }
        // 未命中则先绘制轻量占位，异步限流解码队列完成再更新
        cardRec.img = null;
        cardRec.imgSrc = '';
        renderCardFront(cardRec, photo, photoIndex);
        decodeQueue.push({
          src: photo.src,
          cancelled: function () { return cardRec.disposed || token !== cardRec.loadToken; },
          done: function (drawable) {
            if (cardRec.disposed || token !== cardRec.loadToken) return;
            cardRec.img = drawable;
            cardRec.imgSrc = photo.src;
            renderCardFront(cardRec, photo, photoIndex);
          },
          fail: function () {
            if (cardRec.disposed || token !== cardRec.loadToken) return;
            cardRec.img = null;
            cardRec.imgSrc = '';
            renderCardFront(cardRec, photo, photoIndex);
          }
        });
        pumpDecodeQueue();
      } else {
        cardRec.img = null;
        cardRec.imgSrc = '';
        renderCardFront(cardRec, photo, photoIndex);
      }
    }

    function refreshAll() {
      if (page > pageCount() - 1) page = pageCount() - 1;
      if (page < 0) page = 0;
      for (let i = 0; i < cards.length; i++) {
        if (!cards[i].flipTarget) cards[i].backRendered = false;
        refreshCard(page * PER_PAGE + i);
      }
      refreshWallNote();
    }

    function setPage(p) {
      const n = pageCount();
      const next = ((p % n) + n) % n;
      page = next;
      for (let i = 0; i < cards.length; i++) {
        cards[i].flipTarget = 0;
        cards[i].flipAngle = 0;
        cards[i].isFocused = false;
        cards[i].backRendered = false;
        cards[i].img = null;
        cards[i].imgSrc = '';
        cards[i].frontMode = 'cover';
      }
      refreshAll();
      return page;
    }

    function setCardFlipped(photoIndex, flipped) {
      const c = cards[photoIndex];
      if (!c) return false;
      if (flipped) ensureBackTexture(c);
      c.flipTarget = flipped ? Math.PI : 0;
      return flipped;
    }

    function toggleCardFlip(photoIndex) {
      const c = cards[photoIndex];
      if (!c) return false;
      const next = c.flipTarget < Math.PI * 0.5;
      return setCardFlipped(photoIndex, next);
    }

    function isCardFlipped(photoIndex) {
      const c = cards[photoIndex];
      return !!(c && c.flipTarget >= Math.PI * 0.5);
    }

    function setFocusedCard(photoIndex) {
      for (let i = 0; i < cards.length; i++) {
        const next = (i === photoIndex);
        if (cards[i].isFocused === next) continue;
        cards[i].isFocused = next;
        const pIdx = page * PER_PAGE + i;
        const photo = albumPhotoAt(pIdx);
        renderCardFront(cards[i], photo, pIdx);
      }
    }

    function resetAllFlips() {
      for (let i = 0; i < cards.length; i++) {
        const wasFocused = cards[i].isFocused;
        cards[i].flipTarget = 0;
        cards[i].isFocused = false;
        if (wasFocused) {
          const pIdx = page * PER_PAGE + i;
          const photo = albumPhotoAt(pIdx);
          renderCardFront(cards[i], photo, pIdx);
        }
      }
    }

    function getWallCameraView(cameraFovDeg, aspect) {
      group.updateMatrixWorld(true);
      const center = new THREE.Vector3(0, 0, BOARD_D + 0.04).applyMatrix4(group.matrixWorld);
      const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(group.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const ws = new THREE.Vector3();
      group.getWorldScale(ws);
      const worldW = (BOARD_W + 0.24) * ws.x;
      const worldH = (BOARD_H + 0.28) * ws.y;
      const vFovRad = THREE.MathUtils.degToRad(cameraFovDeg || 38);
      const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * (aspect || 0.5));
      const distV = (worldH * 0.5) / Math.tan(vFovRad * 0.5);
      const distH = (worldW * 0.5) / Math.tan(hFovRad * 0.5);
      // 手机竖屏略留边距，保证顶部/底部 HUD 不挡照片
      const dist = Math.max(distV, distH) * 1.04;
      return {
        camPos: center.clone().addScaledVector(normal, dist),
        targetPos: center
      };
    }

    function getCardCameraView(photoIndex, cameraFovDeg, aspect) {
      const c = cards[photoIndex];
      if (!c) return getWallCameraView(cameraFovDeg, aspect);
      group.updateMatrixWorld(true);
      const localPos = new THREE.Vector3(c.restX, c.restY, c.restZ + 0.16);
      const center = localPos.applyMatrix4(group.matrixWorld);
      const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(group.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const ws = new THREE.Vector3();
      group.getWorldScale(ws);
      const worldW = CARD_W * 1.62 * ws.x;
      const worldH = CARD_H * 1.72 * ws.y;
      const vFovRad = THREE.MathUtils.degToRad(cameraFovDeg || 38);
      const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * (aspect || 0.5));
      const distV = (worldH * 0.5) / Math.tan(vFovRad * 0.5);
      const distH = (worldW * 0.5) / Math.tan(hFovRad * 0.5);
      const dist = Math.max(distV, distH) * 1.16;
      return {
        camPos: center.clone().addScaledVector(normal, dist),
        targetPos: center
      };
    }

    function update(dt) {
      const lerpK = Math.min(1, (dt || 0.016) * 10.5);
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        c.flipAngle += (c.flipTarget - c.flipAngle) * lerpK;
        if (Math.abs(c.flipTarget - c.flipAngle) < 0.002) c.flipAngle = c.flipTarget;
        c.pivot.rotation.y = c.flipAngle;

        // 翻转中段平滑前移，彻底避免和木板穿模；聚焦或背面态略微抬出放大
        const midArc = Math.sin(Math.min(Math.PI, Math.max(0, c.flipAngle))) * 0.14;
        const focusLift = c.isFocused ? 0.155 : (c.flipTarget > 0.5 ? 0.085 : 0);
        const targetZ = c.restZ + Math.max(midArc, focusLift);
        c.pivot.position.z += (targetZ - c.pivot.position.z) * lerpK;

        const targetScale = c.isFocused ? 1.38 : (c.flipTarget > 0.5 ? 1.10 : 1.0);
        const curS = c.pivot.scale.x + (targetScale - c.pivot.scale.x) * lerpK;
        c.pivot.scale.setScalar(curS);

        const targetTilt = (c.isFocused || c.flipTarget > 0.5) ? 0 : c.restTilt;
        c.pivot.rotation.z += (targetTilt - c.pivot.rotation.z) * lerpK;
      }
    }

    const hitMeshes = [backBoard, topBar, botBar, leftBar, rightBar, noteStripMesh, noteStripBody].concat(cardHitMeshes);

    function setBaseIndex(n) {
      const len = albumLen();
      baseIndex = Math.max(0, Math.min(Math.max(0, len - 1), n | 0));
      page = 0;
      refreshAll();
      return baseIndex;
    }

    const ctrl = {
      group,
      cards,
      hitMeshes,
      cardHitMeshes,
      noteStripMeshes: [noteStripMesh, noteStripBody],
      refreshWallNote,
      toggleCardFlip,
      setCardFlipped,
      isCardFlipped,
      setFocusedCard,
      resetAllFlips,
      refreshCard,
      refreshAll,
      setPage,
      setBaseIndex,
      getBaseIndex: function () { return baseIndex; },
      getPage: function () { return page; },
      getPageCount: pageCount,
      getTotal: albumTotal,
      PER_PAGE,
      getWallCameraView,
      getCardCameraView,
      update,
      dispose: function () {
        activeControllers.delete(ctrl);
        for (let i = 0; i < cards.length; i++) {
          const c = cards[i];
          c.disposed = true;
          c.loadToken = (c.loadToken || 0) + 1;
          c.img = null;
          c.imgSrc = '';
          if (c.frontMat && c.frontMat.map) {
            const img = c.frontMat.map.image;
            c.frontMat.map.dispose();
            c.frontMat.map = null;
            if (img && img.tagName === 'CANVAS') { img.width = 0; img.height = 0; }
          }
          if (c.backMat && c.backMat.map) {
            const img = c.backMat.map.image;
            c.backMat.map.dispose();
            c.backMat.map = null;
            if (img && img.tagName === 'CANVAS') { img.width = 0; img.height = 0; }
          }
        }
        if (noteStripMat && noteStripMat.map) {
          const img = noteStripMat.map.image;
          noteStripMat.map.dispose();
          noteStripMat.map = null;
          if (img && img.tagName === 'CANVAS') { img.width = 0; img.height = 0; }
        }
      }
    };

    hitMeshes.forEach((m) => { m.userData.photoWallCtrl = ctrl; });
    group.userData.photoWallCtrl = ctrl;

    activeControllers.add(ctrl);

    // v12.1: 整本相册拉通为统一列表 (baseIndex 恒为 0)，默认跳到当前房间对应的 (k-1)*2 页，允许自由向前/向后翻遍全站相册！
    if (window.PhotoAlbumData && window.PhotoAlbumData.getRoomStartPage) {
      page = window.PhotoAlbumData.getRoomStartPage(window.__ACTIVE_ROOM || '');
    }

    // 异步从 IndexedDB 载入用户已导入的照片与背面文字
    if (window.PhotoAlbumData && window.PhotoAlbumData.loadAll) {
      window.PhotoAlbumData.loadAll().then(function () {
        refreshAll();
      });
    } else {
      refreshAll();
    }

    return {
      group,
      extraLight: { light: galleryLight, shadeMat: lampGlowMat },
      photoWallCtrl: ctrl
    };
  }

  function refreshAllInstances(photoIndex) {
    activeControllers.forEach((ctrl) => {
      if (typeof photoIndex === 'number') ctrl.refreshCard(photoIndex);
      else ctrl.refreshAll();
    });
  }

  return {
    TOTAL_PHOTOS,
    PER_PAGE,
    BOARD_W,
    BOARD_H,
    createPhotoWallMesh,
    refreshAllInstances
  };
})();

