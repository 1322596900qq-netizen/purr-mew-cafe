/**
 * 高清 Canvas2D 程序化毛发与五官贴图生成器（100% 标准 WebGL 兼容，零自定义着色器风险）
 * 为长毛金渐层、长毛蓝猫、蓝双色布偶分别绘制精细的面部花纹、绒毛笔触、虹膜眼神与场景材质
 */

window.CatTextures = (function () {
  'use strict';

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function toTexture(canvas, repeatX, repeatY) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    if (repeatX || repeatY) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX || 1, repeatY || 1);
    }
    tex.needsUpdate = true;
    return tex;
  }

  // Deterministic pseudo-random for crisp repeatable fur strokes
  function mulberry32(seed) {
    let a = seed;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function paintFurStrokes(ctx, w, h, colors, count, seed, lenMin, lenMax, width) {
    const rand = mulberry32(seed);
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const len = lenMin + rand() * (lenMax - lenMin);
      const angle = Math.PI * 0.5 + (rand() - 0.5) * 0.35;
      ctx.strokeStyle = colors[Math.floor(rand() * colors.length)];
      ctx.lineWidth = width * (0.65 + rand() * 0.7);
      ctx.globalAlpha = 0.22 + rand() * 0.34;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      ctx.stroke();
    }
    ctx.globalAlpha = 1.0;
  }

  /**
   * 头部贴图（球面 UV：u=0.5 为正脸中心，v=0.5 为赤道鼻眼区）
   */
  function createHeadTexture(catId) {
    const w = 512, h = 512;
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');

    if (catId === 'golden') {
      // 暖蜂蜜金基底 + 奶油白下巴嘴周
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0.0, '#c9873d');
      g.addColorStop(0.45, '#dfa458');
      g.addColorStop(0.75, '#f0cc96');
      g.addColorStop(1.0, '#f8ebd2');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      paintFurStrokes(ctx, w, h, ['#b9762d', '#e5b26b', '#f6dfc0', '#a96824'], 3600, 101, 10, 24, 2.2);

      // 奶油白嘴周与下巴（正脸 u=0.5, v=0.58）
      const muzzle = ctx.createRadialGradient(w * 0.5, h * 0.59, 10, w * 0.5, h * 0.59, 95);
      muzzle.addColorStop(0.0, 'rgba(255, 248, 234, 0.96)');
      muzzle.addColorStop(0.55, 'rgba(250, 234, 204, 0.80)');
      muzzle.addColorStop(1.0, 'rgba(250, 234, 204, 0.0)');
      ctx.fillStyle = muzzle;
      ctx.fillRect(0, 0, w, h);

      // 额头标志性焦糖色 M 字虎斑细纹（u=0.5, v=0.28..0.44）
      ctx.strokeStyle = 'rgba(130, 72, 22, 0.72)';
      ctx.lineCap = 'round';
      const stripes = [
        [0.44, 0.42, 0.43, 0.30, 5.5],
        [0.475, 0.43, 0.47, 0.27, 6.0],
        [0.50, 0.43, 0.50, 0.25, 6.5],
        [0.525, 0.43, 0.53, 0.27, 6.0],
        [0.56, 0.42, 0.57, 0.30, 5.5],
        // 眼角延长暖棕线
        [0.37, 0.52, 0.30, 0.55, 4.5],
        [0.63, 0.52, 0.70, 0.55, 4.5]
      ];
      stripes.forEach(([x1, y1, x2, y2, lw]) => {
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(w * x1, h * y1);
        ctx.quadraticCurveTo(w * ((x1 + x2) * 0.5), h * ((y1 + y2) * 0.5 - 0.015), w * x2, h * y2);
        ctx.stroke();
      });

      // 脸颊浅奶油光泽
      [0.36, 0.64].forEach((cx) => {
        const ch = ctx.createRadialGradient(w * cx, h * 0.60, 8, w * cx, h * 0.60, 62);
        ch.addColorStop(0, 'rgba(255, 240, 212, 0.55)');
        ch.addColorStop(1, 'rgba(255, 240, 212, 0.0)');
        ctx.fillStyle = ch;
        ctx.fillRect(0, 0, w, h);
      });
    } else if (catId === 'blue') {
      // 烟灰炭蓝长毛基底 + 细腻银灰绒毛光泽
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0.0, '#444954');
      g.addColorStop(0.5, '#555b68');
      g.addColorStop(0.85, '#616876');
      g.addColorStop(1.0, '#4d5360');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      paintFurStrokes(ctx, w, h, ['#3a3f4a', '#687080', '#7c8496', '#2f343e'], 4000, 202, 10, 24, 2.3);

      // 鼻梁与腮帮柔和银灰提亮（还原照片中烟灰长毛的丝绒反光）
      const faceGlow = ctx.createRadialGradient(w * 0.5, h * 0.56, 12, w * 0.5, h * 0.56, 105);
      faceGlow.addColorStop(0.0, 'rgba(132, 140, 156, 0.34)');
      faceGlow.addColorStop(0.65, 'rgba(108, 116, 132, 0.16)');
      faceGlow.addColorStop(1.0, 'rgba(108, 116, 132, 0.0)');
      ctx.fillStyle = faceGlow;
      ctx.fillRect(0, 0, w, h);
    } else {
      // 蓝双色布偶：雪白底色 + 柔和灰褐/蓝灰正八字双色面具
      ctx.fillStyle = '#f6f5f2';
      ctx.fillRect(0, 0, w, h);
      paintFurStrokes(ctx, w, h, ['#ffffff', '#eceae4', '#e3dfd8'], 2400, 303, 10, 22, 2.2);

      // 左右柔和灰褐蓝双色面具（在 u=0.5 处留出经典雪白倒 V 正八字开脸！）
      // 左侧面具（u: 0.25 -> 0.48）
      const drawMaskSide = (dir) => {
        ctx.save();
        ctx.beginPath();
        // 从额头中线微偏处斜向下包覆眼睛与耳周
        ctx.moveTo(w * (0.5 + dir * 0.015), h * 0.26);
        ctx.quadraticCurveTo(w * (0.5 + dir * 0.055), h * 0.44, w * (0.5 + dir * 0.145), h * 0.57);
        ctx.quadraticCurveTo(w * (0.5 + dir * 0.22), h * 0.52, w * (0.5 + dir * 0.27), h * 0.36);
        ctx.quadraticCurveTo(w * (0.5 + dir * 0.18), h * 0.18, w * (0.5 + dir * 0.015), h * 0.26);
        ctx.closePath();

        const mg = ctx.createRadialGradient(
          w * (0.5 + dir * 0.13), h * 0.40, 12,
          w * (0.5 + dir * 0.13), h * 0.42, 115
        );
        mg.addColorStop(0.0, 'rgba(130, 126, 124, 0.96)');
        mg.addColorStop(0.65, 'rgba(154, 150, 146, 0.90)');
        mg.addColorStop(1.0, 'rgba(182, 178, 173, 0.55)');
        ctx.fillStyle = mg;
        ctx.fill();
        ctx.restore();
      };
      drawMaskSide(-1);
      drawMaskSide(1);

      // 后脑勺柔和浅灰褐过渡
      const backShade = ctx.createLinearGradient(0, 0, 0, h);
      backShade.addColorStop(0, 'rgba(150, 146, 142, 0.72)');
      backShade.addColorStop(0.45, 'rgba(180, 176, 172, 0.25)');
      backShade.addColorStop(0.7, 'rgba(246, 245, 242, 0.0)');
      ctx.fillStyle = backShade;
      ctx.fillRect(0, 0, w * 0.24, h);
      ctx.fillRect(w * 0.76, 0, w * 0.24, h);

      // 面具边缘叠细腻长毛笔触使其自然融合
      paintFurStrokes(ctx, w, h, ['#96928e', '#b8b4ae', '#ffffff'], 1600, 304, 8, 18, 1.8);

      // 再次提亮正中央倒 V 雪白鼻梁与下巴
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.35);
      ctx.lineTo(w * 0.41, h * 0.62);
      ctx.lineTo(w * 0.59, h * 0.62);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.fill();
      ctx.restore();
    }

    return toTexture(c, 1, 1);
  }

  /**
   * 身体与四肢毛发贴图
   */
  function createBodyTexture(catId) {
    const w = 512, h = 512;
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');

    if (catId === 'golden') {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0.0, '#cc8b3f');
      g.addColorStop(0.55, '#dfa458');
      g.addColorStop(1.0, '#f3d8ae');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      paintFurStrokes(ctx, w, h, ['#b9762d', '#e8b873', '#f7e1c2', '#aa6a26'], 4200, 401, 12, 28, 2.5);
    } else if (catId === 'blue') {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0.0, '#444a56');
      g.addColorStop(0.5, '#545b68');
      g.addColorStop(1.0, '#646c7a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      paintFurStrokes(ctx, w, h, ['#373c46', '#677080', '#7e8698', '#2e333c'], 4500, 402, 12, 28, 2.5);
    } else {
      // 布偶：奶油雪白底色 + 背部柔和浅银灰褐鞍纹
      ctx.fillStyle = '#f5f4f0';
      ctx.fillRect(0, 0, w, h);
      const saddle = ctx.createRadialGradient(w * 0.5, h * 0.35, 25, w * 0.5, h * 0.35, 210);
      saddle.addColorStop(0.0, 'rgba(176, 171, 165, 0.72)');
      saddle.addColorStop(0.65, 'rgba(205, 200, 194, 0.35)');
      saddle.addColorStop(1.0, 'rgba(245, 244, 240, 0.0)');
      ctx.fillStyle = saddle;
      ctx.fillRect(0, 0, w, h);
      paintFurStrokes(ctx, w, h, ['#ffffff', '#e6e2dc', '#c6c1ba', '#b3ada6'], 3600, 403, 12, 26, 2.3);
    }

    return toTexture(c, 1, 1);
  }

  /**
   * 逼真灵动的卡通大眼虹膜贴图（含眼神光环与竖椭圆形瞳孔）
   */
  function createEyeTexture(catId) {
    const s = 256;
    const c = makeCanvas(s, s);
    const ctx = c.getContext('2d');
    const cx = s / 2, cy = s / 2;

    // 眼白底色
    ctx.fillStyle = '#181c24';
    ctx.fillRect(0, 0, s, s);

    // 虹膜渐变
    const palettes = {
      golden: ['#1b4d3e', '#2f8a64', '#69c28c', '#b7e6b2'], // 祖母绿
      blue: ['#8c6308', '#d9a416', '#f4d03f', '#fff099'],   // 柠檬金黄
      ragdoll: ['#183f78', '#2d72c4', '#68b0f2', '#b9e0ff'] // 蓝宝石
    };
    const p = palettes[catId] || palettes.golden;

    const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 108);
    grad.addColorStop(0.0, p[3]);
    grad.addColorStop(0.45, p[2]);
    grad.addColorStop(0.82, p[1]);
    grad.addColorStop(1.0, p[0]);

    ctx.beginPath();
    ctx.arc(cx, cy, 108, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // 放射状虹膜纹理
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34);
      ctx.lineTo(cx + Math.cos(a) * 98, cy + Math.sin(a) * 98);
      ctx.stroke();
    }

    // 深邃黑色竖圆瞳孔
    ctx.beginPath();
    ctx.ellipse(cx, cy, 38, 56, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#090b10';
    ctx.fill();

    // 两颗晶莹白色眼神光（卡通灵动感的关键！）
    ctx.beginPath();
    ctx.arc(cx - 28, cy - 30, 18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx + 24, cy + 22, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fill();

    return toTexture(c, 1, 1);
  }

  /**
   * 客厅浅色原木地板贴图
   */
  function createWoodFloorTexture() {
    const w = 512, h = 512;
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d4b58f';
    ctx.fillRect(0, 0, w, h);

    const planks = 8;
    const pw = w / planks;
    const rand = mulberry32(808);
    for (let i = 0; i < planks; i++) {
      const shade = (rand() - 0.5) * 16;
      ctx.fillStyle = `rgb(${210 + shade}, ${178 + shade}, ${140 + shade})`;
      ctx.fillRect(i * pw + 1, 0, pw - 2, h);
      ctx.strokeStyle = 'rgba(130, 96, 62, 0.14)';
      ctx.lineWidth = 1.5;
      for (let g = 0; g < 18; g++) {
        const gx = i * pw + rand() * pw;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.bezierCurveTo(gx + 5, h * 0.33, gx - 5, h * 0.66, gx, h);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(95, 68, 42, 0.25)';
      ctx.fillRect(i * pw, 0, 1.5, h);
    }
    return toTexture(c, 4, 4);
  }

  /**
   * 客厅北欧编织地毯贴图
   */
  function createRugTexture() {
    const w = 256, h = 256;
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ddd6ca';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(165, 155, 140, 0.32)';
    ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let x = 0; x < w; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    return toTexture(c, 3, 2);
  }

  return {
    createHeadTexture,
    createBodyTexture,
    createEyeTexture,
    createWoodFloorTexture,
    createRugTexture
  };
})();
