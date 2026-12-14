四猫多场景互动小屋 · Top 4 全量集成手机直开模块化版 (v9.0)
================================================================

【集成 6 大真实 3D 治愈空间（顶部一键切换）】
1. Top 1 · Bruno 暖光工作室（brunosimon/my-room-in-3d）
   - 完整昼夜烘焙 + RGB 三通道霓虹灯效 + 咖啡热气 Shader + 动态摇椅/呼吸灯
2. Top 2 · AT 暖木红白互动卧室（AT010303/Room_Portfolio）
   - 7 张原版烘焙贴图 + 双层建筑/床/电竞椅/猫猫互动空间
3. Top 3 · GPT-6 软陶治愈书房（magicyan418/3D-ROOM-TEST）
   - 392 个精美软陶风网格 + 柔和日光/夜灯双模照明
4. Top 4 · 阳光公寓客厅（louisedesadeleer/build-your-own-apartment）
5. Top 4 · 阳光公寓厨房（louisedesadeleer/build-your-own-apartment）
6. 基线 v8.0 · Sooah 疏朗大间距紫房（andrewwoan/sooahs-room-folio）

【手机端直接打开方法（无需安装任何 App 或启动服务器）】
1. 解压本 ZIP 到手机本地文件夹。
2. 直接点击打开 `index_standalone.html`（用 Chrome / Edge / 系统浏览器打开即可秒开）。
   - 该文件由 `build_standalone.js` 自动内联生成，100% 离线，零网络请求、零 Draco WASM、完美兼容安卓 `content://`。

【PC 端 / 二次开发修改方法】
- 完整模块化源码位于 `index.html` + `css/styles.css` + `js/*.js` + `js/assets/pack_*.js`。
- 修改模块化源码后，运行 `node build_standalone.js` 即可重新生成手机直开版 `index_standalone.html`。
