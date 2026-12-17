/**
 * v10.9.0 写死的「与小陈的回忆」相册数据（只读）
 * ------------------------------------------------------------------
 * - 每个房间一个数组，每一项是一张照片：
 *     { src: 'memories/bruno/001.jpg', title: '标题', date: '2025.05.20', note: '背面留言' }
 * - src 写相对路径（放在 memories/<房间id>/ 下），node build_standalone.js 打包时
 *   会自动把这些图片转成 base64 内嵌进 index_standalone.html，手机单文件直接能看。
 * - 每个相册面板一页放 10 张大照片，超过 10 张自动分页（上一页 / 下一页）。
 * - 房间 id：bruno / at / gpt6 / apt_living / apt_kitchen / sooah / ivan / anuj
 *   以后新增房间，只要在 rooms 里加一个同名 id 的数组即可。
 * - 数组为空时，相册显示「回忆待放入」占位卡片。
 * - 详细放照片流程见 memories/README_放照片说明.md
 *
 * v10.9.2：放入「我们」的 91 张照片（D:\Download\我们_1），按拍摄时间排序，
 *   依次平均分到有相册墙的 10 个小屋（公寓厨房没有相册墙，保持为空）。
 *   v10.9.2：樱花庭院不放相册，原 sakura 的 9 张改挂到红色圣诞小屋（christmas），
 *   照片文件仍在 memories/sakura/，christmas 共 18 张、每页 10 张、分 2 页。
 *   行尾注释是原始文件名，方便对照。标题和背面留言暂留空。
 *
 * dev-nophoto 分支：基于 v10.9.2，去掉全部 91 张回忆照片（文件已删除，各房间数组清空），
 *   方便继续开发并生成体积小的手机单文件。相册墙显示「回忆待放入」占位卡片，功能不变。
 *   以后放回照片：把照片放进 memories/<房间>/，并在对应数组里按下面格式加一行即可。
 *     { src: 'memories/bruno/001.jpg', title: '标题', date: '2026.01.02', note: '背面留言' }
 */
window.MEMORIES_DATA = {
  version: 1,
  perPage: 10,

  // 相册底部留言条（只读），按房间写；没写的房间用 defaultWallNote
  defaultWallNote: { text: '这里的每一张，都是我们一起走过的日子。', author: '小陈' },
  wallNotes: {
    // bruno: { text: '……', author: '小陈' },
  },

  rooms: {
    bruno: [],
    at: [],
    gpt6: [],
    apt_living: [],
    apt_kitchen: [],
    sooah: [],
    ivan: [],
    anuj: [],
    sakura: [],
    christmas: [],
    xmas_duplex: []
  }
};
