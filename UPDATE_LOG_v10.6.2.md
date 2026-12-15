# Purr Mew Cafe 更新日志 (v10.6.1 → v10.6.2)

针对 **Android 调用系统相册换图 / 导入照片失败** 问题完成全链路修复：

## 修复内容
1. **修复 `<input type="file">` 在 Android 浏览器/WebView 下的触发与回收问题**（`index.html` / `js/main.js`）：
   - 将 `display:none` 改为视觉不可见定位，避免部分安卓系统浏览器拦截文件选择器触发。
   - 「🖼️ 换图」（单张替换）改为 `multiple = false`，避免部分安卓系统相册在单张换图时异常；「📤 导入照片」保留 `multiple = true`。
   - `change` 回调先完整拷贝 `Array.from(pwFileInput.files)` 再重置 `value`，防止异步压缩期间 `FileList` 被安卓浏览器提前回收。
2. **修复 Android `content://` 选图 MIME 类型缺失 & 大图解码 OOM 失败**（`js/photo_album_data.js`）：
   - 放宽 `isLikelyImageFile` 过滤条件：兼容安卓系统相册常见的空 `file.type` 与 `application/octet-stream`。
   - `compressImageFile` 升级为 **三级降级压缩**：首选 `createImageBitmap` 零拷贝缩放（不爆内存）→ 降级 `URL.createObjectURL` → 最终兜底 `FileReader.readAsDataURL`。
3. **修复 Android `content://` 本地打开时 IndexedDB 挂起卡死**（`js/photo_album_data.js`）：
   - 为 `openDB()` 与写入事务 `tx` 增加 `1000ms / 1200ms` 超时保护与 `onblocked` 处理；即使在禁用 IndexedDB 的本地环境中，内存状态也会立刻更新并刷新 3D 相册墙，不再永久卡在「正在压缩...」。
4. **修复换图后的提示与视觉反馈**（`js/main.js` / `js/photo_wall_system.js`）：
   - 仅对 `http/https` 图片设置 `crossOrigin`，避免部分安卓内核处理 `data:` URL 时出错。
   - 单张换图成功后自动翻回正面立即展示新照片；若格式确实不支持则给出明确提示，不再静默失败。
