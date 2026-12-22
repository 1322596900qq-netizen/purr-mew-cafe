/**
 * 将模块化 index.html + css/styles.css + js/*.js 一键内联打包为 index_standalone.html
 * 专供安卓手机文件管理器（content://）直接点击秒开，无需任何本地服务器。
 */
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const isTest = process.argv.includes('--test');
let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
// 单文件版标志：源码版（file://）提示条据此隐藏
html = html.replace(/<head>/i, '<head>\n  <script>window.__PURR_MEW_STANDALONE__ = true;</script>');
if (isTest) {
  // 测试包内置标志：确保安卓 content:// 打开也能可靠识别测试版，不读不写 localStorage
  html = html.replace(/<head>/i, '<head>\n  <script>window.__PURR_MEW_TEST_BUILD__ = true;</script>');
}

// 1. 内联所有本地 <link rel="stylesheet" href="...">
html = html.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/g, (m, href) => {
  if (/^https?:\/\//i.test(href)) return m;
  const css = fs.readFileSync(path.join(dir, href), 'utf8');
  return `<style>\n${css}\n</style>`;
});

// 2. 内联所有本地 <script src="..."></script>（安全转义 </script> 防止截断）
html = html.replace(/<script\s+src="([^"]+)"><\/script>/g, (m, src) => {
  if (/^https?:\/\//i.test(src)) return m;
  const js = fs.readFileSync(path.join(dir, src), 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script>\n${js}\n</script>`;
});

// 3. v10.9.0：把回忆照片（memories/...）与资源图片（assets/...）内嵌为 base64 dataURL
//    v10.10.0：同时把音乐（audio/...）内嵌，保证单文件离线包也能听歌
const MIME = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav'
};
let embedCount = 0, embedBytes = 0;
const missing = [];
const embedCache = new Map();
html = html.replace(/([\\"'(])((?:memories|assets|audio)\/[^"'()\n\\]+?\.(?:jpe?g|png|webp|mp3|m4a|ogg|wav))([\\"')])/gi, (m, q1, rel, q2, offset, whole) => {
  // 注释里的示例路径（// ... 或 * ...）不处理
  const lineStart = whole.lastIndexOf('\n', offset) + 1;
  const before = whole.slice(lineStart, offset);
  if (/^\s*(\/\/|\*)/.test(before) || before.includes('// ')) return m;
  const abs = path.join(dir, rel);
  if (!fs.existsSync(abs)) { missing.push(rel); return m; }
  if (!embedCache.has(rel)) {
    const buf = fs.readFileSync(abs);
    const mime = MIME[path.extname(rel).toLowerCase()] || 'application/octet-stream';
    embedCache.set(rel, 'data:' + mime + ';base64,' + buf.toString('base64'));
    embedCount++;
    embedBytes += buf.length;
  }
  return q1 + embedCache.get(rel) + q2;
});
if (embedCount) console.log('Embedded ' + embedCount + ' images (' + (embedBytes / 1024 / 1024).toFixed(2) + ' MB raw)');
if (missing.length) console.warn('⚠️ 找不到以下图片（未内嵌，请检查文件名/路径）：\n  ' + Array.from(new Set(missing)).join('\n  '));

const outFile = isTest ? 'index_standalone_test.html' : 'index_standalone.html';
fs.writeFileSync(path.join(dir, outFile), html, 'utf8');
console.log(`Built ${outFile} (${(Buffer.byteLength(html, 'utf8') / 1024 / 1024).toFixed(2)} MB)${isTest ? ' [TEST BUILD: no persistence]' : ''}`);
