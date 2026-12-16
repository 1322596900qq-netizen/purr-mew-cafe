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
    bruno: [
      { src: 'memories/bruno/001.jpg', title: '', date: '2026.01.02', note: '' },  // IMG_20260102_132731.jpg
      { src: 'memories/bruno/002.jpg', title: '', date: '2026.01.02', note: '' },  // IMG_20260102_155412.jpg
      { src: 'memories/bruno/003.png', title: '', date: '2026.01.02', note: '' },  // IMG_20260102_210630.png
      { src: 'memories/bruno/004.jpg', title: '', date: '2026.01.25', note: '' },  // Image_1769299940820.jpg
      { src: 'memories/bruno/005.jpg', title: '', date: '2026.01.25', note: '' },  // Image_1769299952669.jpg
      { src: 'memories/bruno/006.jpg', title: '', date: '2026.01.31', note: '' },  // Screenshot_20260131_230610.jpg
      { src: 'memories/bruno/007.jpg', title: '', date: '2026.02.01', note: '' },  // IMG_20260201_193322.jpg
      { src: 'memories/bruno/008.jpg', title: '', date: '2026.02.02', note: '' },  // mmexport1770040900281.jpg
      { src: 'memories/bruno/009.jpg', title: '', date: '2026.02.02', note: '' },  // IMG_20260202_220346.jpg
      { src: 'memories/bruno/010.jpg', title: '', date: '2026.02.02', note: '' },  // IMG_20260202_220457.jpg
    ],
    at: [
      { src: 'memories/at/001.jpg', title: '', date: '2026.02.02', note: '' },  // IMG_20260202_220554.jpg
      { src: 'memories/at/002.jpg', title: '', date: '2026.02.13', note: '' },  // Screenshot_20260213_233259.jpg
      { src: 'memories/at/003.jpg', title: '', date: '2026.03.28', note: '' },  // IMG_20260328_090157.jpg
      { src: 'memories/at/004.jpg', title: '', date: '2026.03.29', note: '' },  // IMG_20260329_074728.jpg
      { src: 'memories/at/005.png', title: '', date: '2026.03.29', note: '' },  // IMG_20260329_074728.png
      { src: 'memories/at/006.jpg', title: '', date: '2026.04.03', note: '' },  // mmexport1775224503779.jpg
      { src: 'memories/at/007.jpg', title: '', date: '2026.05.04', note: '' },  // mmexport1777900593496.jpg
      { src: 'memories/at/008.png', title: '', date: '2026.05.20', note: '' },  // mmexport1779249358060.png
      { src: 'memories/at/009.jpg', title: '', date: '2026.06.28', note: '' },  // wx_camera_1782617367442.jpg
    ],
    gpt6: [
      { src: 'memories/gpt6/001.jpg', title: '', date: '2026.06.28', note: '' },  // IMG_20260628_132659.jpg
      { src: 'memories/gpt6/002.jpg', title: '', date: '2026.06.28', note: '' },  // IMG_20260628_132920.jpg
      { src: 'memories/gpt6/003.jpg', title: '', date: '2026.06.28', note: '' },  // IMG_20260628_133123.jpg
      { src: 'memories/gpt6/004.jpg', title: '', date: '2026.06.28', note: '' },  // IMG_20260628_133231.jpg
      { src: 'memories/gpt6/005.jpg', title: '', date: '2026.06.28', note: '' },  // IMG_20260628_135623.jpg
      { src: 'memories/gpt6/006.jpg', title: '', date: '2026.06.28', note: '' },  // IMG_20260628_135800.jpg
      { src: 'memories/gpt6/007.jpg', title: '', date: '2026.07.10', note: '' },  // Screenshot_20260710_085122.jpg
      { src: 'memories/gpt6/008.jpg', title: '', date: '2026.07.10', note: '' },  // Screenshot_20260710_085127.jpg
      { src: 'memories/gpt6/009.jpg', title: '', date: '2026.08.16', note: '' },  // Screenshot_20260816_105319_com.tencent.tmgp.sgame.jpg
    ],
    apt_living: [
      { src: 'memories/apt_living/001.jpg', title: '', date: '2026.08.30', note: '' },  // IMG_20260830_075914_q30.jpg
      { src: 'memories/apt_living/002.jpg', title: '', date: '2026.08.31', note: '' },  // IMG_20260831_072859.jpg
      { src: 'memories/apt_living/003.jpg', title: '', date: '2026.09.06', note: '' },  // IMG_20260906_004903.jpg
      { src: 'memories/apt_living/004.jpg', title: '', date: '2026.09.11', note: '' },  // IMG_20260911_203025.jpg
      { src: 'memories/apt_living/005.jpg', title: '', date: '2026.09.18', note: '' },  // IMG_20260918_212537.jpg
      { src: 'memories/apt_living/006.jpg', title: '', date: '2026.09.18', note: '' },  // IMG_20260918_212629.jpg
      { src: 'memories/apt_living/007.jpg', title: '', date: '2026.09.21', note: '' },  // IMG_20260921_214442_q35.jpg
      { src: 'memories/apt_living/008.jpg', title: '', date: '2026.09.25', note: '' },  // IMG_20260925_142939.jpg
      { src: 'memories/apt_living/009.jpg', title: '', date: '2026.09.25', note: '' },  // IMG_20260925_144347.jpg
    ],
    apt_kitchen: [],
    sooah: [
      { src: 'memories/sooah/001.jpg', title: '', date: '2026.09.25', note: '' },  // IMG_20260925_204712.jpg
      { src: 'memories/sooah/002.jpg', title: '', date: '2026.09.27', note: '' },  // mmexport1790439088685.jpg
      { src: 'memories/sooah/003.jpg', title: '', date: '2026.09.27', note: '' },  // mmexport1790440246078.jpg
      { src: 'memories/sooah/004.jpg', title: '', date: '2026.09.27', note: '' },  // mmexport1790440337981.jpg
      { src: 'memories/sooah/005.jpg', title: '', date: '2026.09.27', note: '' },  // mmexport1790440340946.jpg
      { src: 'memories/sooah/006.jpg', title: '', date: '2026.09.27', note: '' },  // mmexport1790440344374.jpg
      { src: 'memories/sooah/007.jpg', title: '', date: '2026.09.27', note: '' },  // mmexport1790440347234.jpg
      { src: 'memories/sooah/008.jpg', title: '', date: '2026.10.06', note: '' },  // mmexport1791273862398.jpg
      { src: 'memories/sooah/009.jpg', title: '', date: '2026.10.06', note: '' },  // mmexport1791274250312.jpg
    ],
    ivan: [
      { src: 'memories/ivan/001.png', title: '', date: '2026.12.14', note: '' },  // Screenshot_2026_1214_224238.png
      { src: 'memories/ivan/002.jpg', title: '', date: '2026.12.15', note: '' },  // Screenshot_20261215_211757.jpg
      { src: 'memories/ivan/003.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797340954910.jpg
      { src: 'memories/ivan/004.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341056786.jpg
      { src: 'memories/ivan/005.jpg', title: '', date: '2026.12.15', note: '' },  // Screenshot_20261215_212551.jpg
      { src: 'memories/ivan/006.jpg', title: '', date: '2026.12.15', note: '' },  // Screenshot_20261215_212636.jpg
      { src: 'memories/ivan/007.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341299158.jpg
      { src: 'memories/ivan/008.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341301415.jpg
      { src: 'memories/ivan/009.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341340772.jpg
    ],
    anuj: [
      { src: 'memories/anuj/001.jpg', title: '', date: '2026.12.15', note: '' },  // Screenshot_20261215_212940.jpg
      { src: 'memories/anuj/002.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341422163.jpg
      { src: 'memories/anuj/003.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341426416.jpg
      { src: 'memories/anuj/004.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341449137.jpg
      { src: 'memories/anuj/005.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341550193.jpg
      { src: 'memories/anuj/006.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341554622.jpg
      { src: 'memories/anuj/007.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341561544.jpg
      { src: 'memories/anuj/008.png', title: '', date: '2026.12.15', note: '' },  // Screenshot_2026_1215_213446.png
      { src: 'memories/anuj/009.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341783988.jpg
    ],
    // v10.9.2：樱花庭院（中式庭院）不放相册，原来分到这里的 9 张照片并入红色圣诞小屋 christmas
    sakura: [],
    christmas: [
      { src: 'memories/sakura/001.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341828155.jpg
      { src: 'memories/sakura/002.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341947966.jpg
      { src: 'memories/sakura/003.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341958042.jpg
      { src: 'memories/sakura/004.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797341979963.jpg
      { src: 'memories/sakura/005.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342001307.jpg
      { src: 'memories/sakura/006.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342039783.jpg
      { src: 'memories/sakura/007.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342057350.jpg
      { src: 'memories/sakura/008.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342064505.jpg
      { src: 'memories/sakura/009.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342121512.jpg
      { src: 'memories/christmas/001.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342153374.jpg
      { src: 'memories/christmas/002.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342158204.jpg
      { src: 'memories/christmas/003.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342227491.jpg
      { src: 'memories/christmas/004.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342230586.jpg
      { src: 'memories/christmas/005.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342235853.jpg
      { src: 'memories/christmas/006.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342238985.jpg
      { src: 'memories/christmas/007.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342241936.jpg
      { src: 'memories/christmas/008.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342268746.jpg
      { src: 'memories/christmas/009.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342322294.jpg
    ],
    xmas_duplex: [
      { src: 'memories/xmas_duplex/001.jpg', title: '', date: '2026.12.15', note: '' },  // mmexport1797342392757.jpg
      { src: 'memories/xmas_duplex/002.jpg', title: '', date: '2026.12.15', note: '' },  // Screenshot_20261215_214810.jpg
      { src: 'memories/xmas_duplex/003.png', title: '', date: '2026.12.15', note: '' },  // Screenshot_2026_1215_214856.png
      { src: 'memories/xmas_duplex/004.jpg', title: '', date: '2026.12.15', note: '' },  // Screenshot_20261215_215000.jpg
      { src: 'memories/xmas_duplex/005.jpg', title: '', date: '2026.12.15', note: '' },  // Screenshot_20261215_215035.jpg
      { src: 'memories/xmas_duplex/006.jpg', title: '', date: '2026.12.15', note: '' },  // Screenshot_20261215_215131.jpg
      { src: 'memories/xmas_duplex/007.jpg', title: '', date: '2026.12.15', note: '' },  // Screenshot_20261215_215204.jpg
      { src: 'memories/xmas_duplex/008.jpg', title: '', date: '2026.12.16', note: '' },  // IMG_20261216_125353.jpg
      { src: 'memories/xmas_duplex/009.jpg', title: '', date: '', note: '' },  // tmp_7b3bc445a7950d71041151bea51adcaf.jpg
    ]
  }
};
