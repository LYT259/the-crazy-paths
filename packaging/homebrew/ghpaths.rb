# GHPaths Homebrew Cask（ADR-0007 v2 渠道三;推到 LYT259/homebrew-ghpaths tap 仓库后生效）
#
# version / sha256 两行由 `npm run release -- <版本>`（stable 通道）自动回填,勿手改：
# 发版脚本按本次 dist/release/ 的 dmg 计算校验和,保证 cask 与产物同源。
# 事后单独重传 dmg 产物时,必须重新发版或按 dist/release/SHA256SUMS.txt 手工同步,否则 brew 会校验失败。
cask "ghpaths" do
  version "0.2.2"
  sha256 "4f2798b6deefdaf1799618bb24fbd897ef5bd20e1e16824bb7fb304a94ea32c7"  # 由 npm run release 回填（当前值为占位:仓库仍私有,发布前重跑发版）

  url "https://github.com/LYT259/ghpaths/releases/download/v#{version}/GHPaths_#{version}_universal.dmg"
  name "GHPaths"
  desc "FRC multi-robot performance control console"
  homepage "https://github.com/LYT259/ghpaths"

  app "GHPaths.app"

  # 首启本地网络权限仍会弹（隐私权限,与签名无关;首启向导有引导）
end
