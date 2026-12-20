/**
 * 对外分支 · 回忆相册数据（已清空）
 * ------------------------------------------------------------------
 * 原相册里的回忆照片188 张照片、留言与分手剧情已全部移除。
 * 这里保留原有数据结构，方便合作方按房间放入自己的照片：
 *
 *   rooms[roomId] = [{ src, title, date, note }]
 *   - src  相对 web 根目录，例如 "memories/xmas_duplex/001.jpg"
 *   - note 会显示在照片下方与大图里，留空则显示默认提示
 *
 * 空对象 = 相册墙显示空白相框，拍照（游戏内）照片仍会从第 20 页起追加。
 */
window.MEMORIES_DATA = {
  "version": 2,
  "perPage": 10,
  "defaultWallNote": { "text": "", "author": "" },
  "wallNotes": {},
  "rooms": {}
};
