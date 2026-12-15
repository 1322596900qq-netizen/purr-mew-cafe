# Git Commit Handoff (v10.2.6)

- 基于远端 `origin/dev` `347af3b` (`v10.2.1`)，完整保留 `v10.2.1` 全部修复与 `v10.2.5` 猫咪行为/11种气泡表情系统，并修复手机端缓存错配导致卧室1/2/紫色卧室「家徒四壁」的问题。

## 两个交付压缩包
1. `purr-mew-cafe-v10.2.6-pc-git.zip`：PC 端模块化源码包（不含 `index_standalone.html` 与 `.git`）。
2. `purr-mew-cafe-v10.2.6-mobile-standalone.zip`：手机端 100% 离线单文件 `index_standalone.html` + 更新日志。

## 提交命令
```bash
git checkout dev && git pull origin dev
# 解压 pc-git.zip 覆盖仓库根目录，再放入 mobile-standalone.zip 中的 index_standalone.html
git add .
git commit -m "fix(v10.2.6): fix empty bare-shell rooms caused by stale localStorage renovation mode desync"
git push origin dev
```
