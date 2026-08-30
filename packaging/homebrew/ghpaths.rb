# GHPaths Homebrew Cask 模板（推送到 gh-frc/homebrew-ghpaths tap 仓库后生效;ADR-0007 v2 渠道三）
cask "ghpaths" do
  version "0.1.1"
  sha256 "REPLACE_AT_RELEASE"  # 发版时以 SHA256SUMS.txt 填写

  url "https://github.com/GH-FRC/GHPaths/releases/download/v#{version}/GHPaths_#{version}_aarch64.dmg"
  name "GHPaths"
  desc "FRC multi-robot performance control console"
  homepage "https://github.com/GH-FRC/GHPaths"

  app "GHPaths.app"

  # 首启本地网络权限仍会弹（隐私权限,与签名无关;首启向导有引导）
end
