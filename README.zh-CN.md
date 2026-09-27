**简体中文** | [English](./README.md)

# GHPaths

**面向机器人表演的 FRC 多机器人演控系统**——一台 Mac 统一监控、编排、启停最多 9 台 roboRIO 机器人：统一演出时钟驱动全队自动驾驶，画布叠加实时位姿与规划路径。

> 状态：**v0.2.2（Phase 0.5）**。模拟器全链路完整可用；真机链路（NT 遥测/DS 控制）已实测到"只读遥测"一级，使能控制随真机联调逐步开放。macOS 优先（universal 双架构——Apple Silicon 与 Intel 通用），Windows/Linux 平台链在开发中。

## 功能

- **演出时钟驱动**：全队共享一条演出时钟（时钟倍率、暂停、恢复、逐段回放），机器人只认演出时钟不认本地时钟
- **2D/3D 双视图**：3D 大舞台默认视图 + 2D 场地视图（方格米/英尺/英寸即时切换;内置 FRC 标准空场,可导入历年真实场地底图与 AprilTag 布局）
- **路径编辑器**：队形模板（波/线/圆/雁/扇）、航点/朝向/时间编辑、1.05 m 最小机间距与地理围栏实时校验、一键平滑、Choreo / PathPlanner / GhostAuto 三格式导出
- **机器管理**：任意队号机队（模拟器/真机混编）、逐机使能/急停/清急停、电池与链路状态
- **演出安全**：空格全局急停（系统级，窗口失焦也生效）、**干测试锁**（台架期锁死一切使能路径）、multi-DS 看门狗（控制进程被杀 → 机器自动失效）
- **预检面板**：开演前逐项自检（在线/就位/电池/磁盘/碰撞/录制）
- **录制与回放**：演出全程录制，逐帧回放、双场对比、导出 JSONL / CSV / WPILOG / 演出报告
- **智能体**（*当前暗发布，见 ADR-0027*）：内嵌 AI 助手（自配密钥;OpenAI / Claude / DeepSeek / 智谱 / Kimi），多会话管理、四级权限（只读 / 自动 / YOLO / 完全访问），经工具命令层受控操作软件——急停/使能/开演等安全链硬编码隔离，任何权限档都不可触。界面入口由 `apps/console/src/aiFeature.ts` 一处开关撤下，实现与冒烟覆盖全部留在树里,改回一行常量即可复原
- **浅色/深色双主题**（跟随系统）、**十语言界面**（简体中文 · 繁體中文（台灣）· 繁體中文（香港）· English · Español · Français · Türkçe · Português · עברית · 日本語，随系统自动判定、偏好设置内可切换）、应用内自动更新

## 安装（macOS · universal 双架构）

发版分两条通道：**Stable**（本页——`latest` 正式版）与 **Beta**（常青 [`beta` 标签](https://github.com/LYT259/ghpaths/releases/tag/beta)下的滚动预发布构建;偏好设置 → 应用更新 可切换,下次启动生效）。

1. 到 [Releases](https://github.com/LYT259/ghpaths/releases/latest) 下载 `.dmg`，把 GHPaths 拖进"应用程序"
2. 首次打开：右键 → 打开 → 再点"打开"（未购 Apple 开发者账号的免签路径，仅需一次）
3. 首次连接模拟器/机器人时，macOS 会弹"本地网络"授权——点允许

系统要求：macOS 13+（Apple Silicon 与 Intel 均可,发版为 universal 双架构包）。Windows/Linux 在计划中。装好后应用会静默自更新（偏好设置 → 应用更新 可看通道与状态）。

**卸载**：把"应用程序"里的 GHPaths 拖入废纸篓即可——无系统扩展、无后台守护。个人偏好（语言/主题/机队等）存于 `~/Library/Application Support/org.gh-frc.ghpaths/`,可一并删除。

## 快速上手（内置模拟器，零硬件）

```bash
npm install          # Node ≥ 23.6
npm run sim          # 模拟机器人（默认 sim 号段,`-- --count N --base-team 9001` 可调;需求机队 4~6 台）
npm run ds           # multi-DS 进程（使能/急停看门狗）
npm run dev          # 演控台 UI（浏览器）
```

或直接使用打包的 App：顶部导航进"机器"页一键连接模拟器机队，"编辑"页生成队形，回"演出"页点"启动演出"。

## 安全设计

- 机器人代码以 `DriverStation.isEnabled()` 为驱动门控；NT 连接纯只读
- **空格 = 全局急停**（所有机器立即 DS e-stop；逐机"清除急停"恢复）
- **干测试锁**（设置中开启）：台架接线/部署期间锁死"启动演出/部署排练/一键回位/逐机使能"，急停不受限
- multi-DS 进程消亡 → 全队自动失效（无任何"优雅保持使能"路径）

## 仓库结构

| 路径 | 内容 |
|---|---|
| `apps/console` | 演控台（React + Tauri 桌面壳，2D/3D/编辑/机器/回放） |
| `packages/show-protocol` | 演出协议：NT topic、消息类型、时钟语义（单一事实来源） |
| `packages/field-model` | 世界坐标系与场地/队形/安全间距模型 |
| `packages/nt-link` | NT4 客户端（唯一 NT 通道） |
| `packages/multi-ds` | 独立 multi-DS 进程与 5899 控制 API |
| `sim/fake-robot` | 模拟机器人 |
| `robot/ghpaths-robot` | 机器人端代码（演出时钟轨迹跟随） |
| `docs/` | 架构、ADR、DS 协议（2026 核查版） |

开发：`npm run typecheck`（全仓类型检查）· `npm run regression`（24 项 GUI 冒烟 + 单元 + 机器人 gradle）· `npm run release -- <版本>`（发版打包）。

## 许可

[Apache-2.0](LICENSE)，第三方声明见 [NOTICE.md](NOTICE.md)。机器人端依赖 WPILib（BSD-3）。
