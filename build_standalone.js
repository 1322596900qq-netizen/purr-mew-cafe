/**
 * 将模块化 index.html + css/styles.css + js/*.js 一键内联打包为 index_standalone.html
 * 专供安卓手机文件管理器（content://）直接点击秒开，无需任何本地服务器。
 */
const fs = require('fs');
const path = require('path');

const dir = __dirname;
let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');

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

fs.writeFileSync(path.join(dir, 'index_standalone.html'), html, 'utf8');
console.log(`Built index_standalone.html (${(Buffer.byteLength(html, 'utf8') / 1024 / 1024).toFixed(2)} MB)`);
