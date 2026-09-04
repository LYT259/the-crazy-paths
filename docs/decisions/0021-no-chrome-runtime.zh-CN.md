**简体中文** | [English](./0021-no-chrome-runtime.md)

# ADR-0021：运行时零 Chrome 依赖——无 Chrome 电脑开箱即用

日期：2026-08-27 · 状态：已接受

## 背景

用户指令（2026-08-27）：用户电脑上没有 Google Chrome 也要能正常运行并正常使用本软件。核查（同日）：Tauri 打包用**系统 WebView**（macOS WKWebView / Windows WebView2 / Linux WebKitGTK），bundle 不含不检测 Chromium 组件；仓库全部 Chrome 引用位于测试脚本（playwright-core + 系统 Chrome，`channel:'chrome'`），且 playwright-core 已在 devDependencies。"依赖 Chrome"的观感来自开发期浏览器形态与测试工具链，非产品运行时。

## 决策

1. **运行时红线**：`src/` 应用源码不得调用/检测/要求 Chrome；外链走系统默认浏览器（Tauri opener），不做浏览器特判。
2. **发版验收项**：每个正式版本在未安装 Chrome 的全新 macOS（干净 VM 或卸载机）上装 dmg → 首启 → 模拟演出全流程跑通；列入发版 checklist。
3. **CI 静态检查**：`src/` 禁现 chrome/chromium 引用，防测试依赖渗入运行时；playwright-core 维持 devDependencies。
4. **可选**：冒烟脚本 channel 参数化（WebKit/Firefox headless），降低测试基建对 Chrome 单渠道偏依赖——不阻塞。
5. Windows/Linux 平台会话在其 CI/实测中各自确认同条款（WebView2/WebKitGTK 均系统级提供）。

## 后果

- 该保证本质上是把既有架构事实固化为条款——实现成本≈0，价值在验收与防回归；
- 发版 checklist（ADR-0007 v2）新增一项；Windows/Ubuntu 平台引导文档的验收清单同步引用本 ADR；
- 测试脚本的 Chrome 依赖不受影响（dev 环境装有 Chrome 即可），但不得以任何形式进入 release 流程。
