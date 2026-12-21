# 呼噜喵语馆 · Purr Mew Cafe

四只小猫（奶油、coco、七七、麻薯）的 3D 互动猫咖，包含 13 个治愈空间。本仓库同时存放两端代码，方便同步开发：

- **web/**：网页版（Three.js），电脑浏览器打开，或打包成手机单文件 HTML 直接打开。
- **unity/**：团结引擎（Tuanjie / Unity）版，由 JS 版移植而来，目标支持 Android 和 WebGL（iOS 计划以网页形式提供，不上架）。

## 目录结构

```
purr-mew-cafe/
  README.md            本文件（项目唯一说明文档）
  .gitignore
  web/                 网页版源码
    index.html         入口
    css/  js/          样式与脚本（js/assets/pack_*.js 为各房间模型数据）
    assets/            图片资源
    memories/          回忆相册照片（按房间分子目录）
    build_standalone.js 生成手机单文件版的脚本
    docs/              构思文档
    qa_stress_test_10x.py 压力测试脚本
  unity/               团结引擎项目
    Assets/            场景、脚本、小猫与樱花庭院资源（含 .meta）
    Packages/          包依赖
    ProjectSettings/   项目设置
    script/            打开编辑器、打包 Android / WebGL 的批处理
```

## 运行网页版（web/）

- 电脑：直接用浏览器打开 `web/index.html`（部分浏览器直接打开本地文件时可能不显示照片，可用本地服务器，例如在 `web/` 下运行 `npx serve`）。
- 手机单文件版：在 `web/` 目录运行
  ```
  node build_standalone.js
  ```
  生成 `web/index_standalone.html`，把模型和照片全部内嵌，手机浏览器直接打开即可离线游玩。测试版（不读写本地存档）：`node build_standalone.js --test`。
  `index_standalone.html` 是构建产物，已被忽略，不提交到 Git。

## 打开与打包团结引擎版（unity/）

- 引擎版本：团结引擎 **2022.3.62t16**（Tuanjie 1.10.4），需要 Android 和 WebGL 模块。
- 打开编辑器：在团结 Hub 中添加 `unity/` 目录，或运行 `unity/script/run_editor.bat`。主场景为 `Assets/Scenes/Sample.unity`。
- 打包 Android：`unity/script/build_android.bat`，输出到 `unity/Build/Android/`。
- 打包 WebGL：`unity/script/build_webgl.bat`，输出到 `unity/Build/WebGL/`，解压后用本地服务器打开 `index.html`。
- 批处理里的路径相对于脚本自身，移动项目目录不影响使用；编辑器安装路径默认为 `C:\Program Files\Tuanjie\Hub\Editor\2022.3.62t16\Editor\Tuanjie.exe`。
- `unity/Library/`、`unity/Build/`、`unity/Logs/` 等中间产物和最终产物不进 Git，首次打开时会自动重新生成。
- `Assets/**/*.meta` 必须一起提交。

## Git 远端与分支

| 远端 | 地址 |
| --- | --- |
| `origin`（Gitee） | https://gitee.com/NanGong_918/purr-mew-cafe |
| `github`（GitHub） | https://github.com/1322596900qq-netizen/purr-mew-cafe.git |

- `master`：稳定版本。
- `dev`：日常开发分支（含回忆照片的全量版本）。
- `dev-nophoto`：基于 v10.9.2、去掉回忆照片的轻量分支。
- 两端同步：改完后在两台电脑上分别 `git pull`，提交后同时推送到 Gitee 和 GitHub。
- 不要提交 FBX、blend、mp4 等大文件；单文件构建包 `web/index_standalone.html` 也不提交。

## 版本简史

- **v9.x**（2026-10 ~ 12-14）：3D 猫咪小屋起步，集成开源 3D 场景、HPA* 寻路、装修与真实猫科跳跃。
- **v10.1 ~ v10.3**（12-15）：GLB 无损解耦、全物品装修、3D 图鉴、照片墙相册，扩展到 8 个房间。
- **v10.6 ~ v10.8**（12-15）：猫砂需求、镜头跟随、24 张照片墙、三键操作栏、碰撞与抓挠修复。
- **v10.9.0**（12-16）：写死的「与小陈的回忆」相册；新增樱花庭院、圣诞阁楼、圣诞双层小屋，共 11 个房间。
- **v10.9.1**：首页「呼噜喵语馆」与耳机提示、《拣爱》风格告别流程。
- **v10.9.2**：首页拍照相册、倒猫粮退出按钮、91 张压缩回忆照片。
- **v10.9.3**：集成 3D 猫咪换装（11 套衣服）与衣橱面板。
- **之后**：团结引擎版移植（小猫 + 樱花庭院）并入本仓库 `unity/`，网页版移入 `web/`。
- **Unity 移植后**（12-21）：从「小小星球 · 圣诞礼物」分支集成「富士山樱花电车站」「樱花神社」两套微缩场景，Web 与 Unity 同步扩展为 13 个房间。
