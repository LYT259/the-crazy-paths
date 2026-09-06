**简体中文** | [English](./RELEASE.md)

# GHPaths 发布与安装（ADR-0007 v2:免费分发,三渠道）

> 面向演出装机/借机场景。 Releases 页固定含:安装包(dmg) + `latest.json` + 三渠道教程(本文件)。

> **2026-08-30 复核修订**：自 0.2.0 起产物为 **universal**（Apple Silicon + Intel 双架构,单一 dmg 通吃）;更新包 latest.json 的平台键同步为 `darwin-universal`。安装教程三渠道不变。

## 渠道一:浏览器下载（主渠道,约 1 分钟）

1. 打开 Releases 页,下载 `GHPaths_<版本>_universal.dmg`;
2. 双击 dmg,把 GHPaths 拖进 Applications;
3. 首次打开:macOS 会提示"无法验证开发者"（未付费公证的预期行为）——
   **系统设置 → 隐私与安全性 → 仍要打开**（需密码/Face ID,一次性,之后永久正常）;
4. 首次运行会弹"本地网络"权限——点**允许**（应用内弹窗,不用进设置）。

> 校验（可选）:`shasum -a 256 GHPaths_*.dmg` 对照 Release 页 SHA256SUMS。

## 渠道二:终端一行安装（零弹窗）

```bash
curl -L https://github.com/GH-FRC/ghpaths/releases/latest/download/GHPaths_universal.dmg -o /tmp/ghpaths.dmg \
  && hdiutil attach /tmp/ghpaths.dmg -nobrowse -quiet \
  && cp -R "/Volumes/GHPaths/GHPaths.app" /Applications/ \
  && hdiutil detach "/Volumes/GHPaths" -quiet \
  && xattr -dr com.apple.quarantine /Applications/GHPaths.app
```

最后一行移除隔离属性 = 跳过"仍要打开"仪式（**仅对自己信任的下载使用**）。

## 渠道三:Homebrew（tap 建立后;零弹窗,升级一条命令）

```bash
brew tap gh-frc/ghpaths https://github.com/GH-FRC/homebrew-ghpaths
brew install --cask ghpaths
brew upgrade --cask ghpaths   # 升级
```

> tap 仓库与 Cask 见 `packaging/homebrew/ghpaths.rb`（模板已备,等 GitHub 恢复后建仓推送）。

## 应用内更新（装好后的日常升级,免再批准）

应用启动时自动静默检查;也可 偏好设置（⌘,）→ 应用更新 → 检查更新。
发现新版本 → 下载并安装（签名校验,完成后自动重启）。离线环境检查失败不影响使用。
**更新通道**（偏好设置 → 应用更新）:**Stable** = 正式 Release（默认）;**Beta** = `beta`
分支的滚动构建——切换即检查+下载+安装（演出 armed/running 期间禁止自动重启,安装照常
落盘、下次启动生效）。

## 发版操作（维护者）

```bash
npm run release -- <版本号>          # stable 通道:构建+签名+生成 latest.json/SHA256SUMS → dist/release/
npm run release -- <版本号> beta     # beta 通道:常青资产名,latest.json 的 url → /releases/download/beta/
```

stable:tag `v<版本>` → 建 Release → 上传 dist/release/ 全部文件（`latest.json` 用**固定
文件名**上传——「latest」端点自动解析）→ 贴本文件教程。
beta:常青标签 `beta` 打在 beta 分支顶、标记**预发布**,每次滚动构建四资产 `--clobber`
覆盖上传。版本号须**大于 stable 现行版且大于上一 beta 构建**（semver:
`0.2.1-pre.2 > 0.2.1-pre > 0.2.0`——pre-release 后缀反而排得更小）。

- 签名:更新包用 `.tauri/ghpaths-updater.key`（**私钥绝不入库**;公钥已入 tauri.conf）;
- 检查清单:发版前 `npm run regression` 全绿;公开发布前复查当赛季场地素材条款（ADR-0008）。
