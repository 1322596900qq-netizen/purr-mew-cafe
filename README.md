# 呼噜喵语馆 · develop-only-cat

专一分支：**只保留四只小猫 + 🌸 樱花庭院**，方便给猫做皮肤和换装。不含回忆照片，也不含其它房间与 Unity 端。

## 目录

- `web/` — Three.js 网页项目（本分支全部玩法）
- 根目录 `README.md` — 本说明

后续还会有 `only-xxx-home` 一类专一分支；本分支不创建 home 变体。

## 包含内容

- 四只猫：七七、奶油、coco、麻薯
- 樱花庭院场景与原有互动（抚摸、倒粮、铲屎、装修、昼夜、拍照相册、图鉴等）
- 换装系统 v1.4：31 套服装（pack1–pack4）+ 可滚动双列衣橱 + 摇晃眩晕气泡 `😵‍💫`
- `js/cat_mesh_data.js` 为红线文件，请勿修改

## 不含内容

- 其它 10 个房间的模型包
- 墙面回忆相册照片（`memories/` 仅保留空目录占位）
- `unity/` 团结引擎工程（全量请看 `dev` / `master`）

## 本地打开

```bash
cd web
# 用本地静态服务器打开 index.html，例如：
npx --yes serve -p 5173
```

手机单文件版（不提交 Git）：

```bash
cd web
node build_standalone.js
```

生成的 `index_standalone.html` 已被 `.gitignore` 忽略。

## 与全量分支的关系

| 分支 | 用途 |
|------|------|
| `dev` / `master` | 全量：全部房间 + 照片 + `web/` + `unity/` |
| `develop-only-cat` | 本分支：猫 + 樱花庭院 + 换装，体积小 |
| `dev-nophoto` | 旧无照片线（历史保留，请优先用本分支） |
