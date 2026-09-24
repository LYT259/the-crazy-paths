**简体中文** | [English](./architecture.md)

# GHPaths 总体架构

来源：《GHPaths_可行性研究报告.md》§六（v1.14）。报告侧重论证，本文件是仓库内的**权威工程契约**。

## 组件图

```
                        ┌─────────────────────────────────────┐
                        │   演控电脑（一台 Mac）                │
                        │  ┌───────────────────────────────┐  │
                        │  │  apps/console  演控 UI          │  │
                        │  │  · 多机路径编辑器（画布/时间轴）    │  │
                        │  │  · 实时监控 2D/3D + 机构跟随      │  │
                        │  │  · 遥测图表 + 数值表 + Topic 浏览  │  │
                        │  │  · 演出预检（Preflight 闸门）      │  │
                        │  │  · 演出模式锁 / 排练速度缩放       │  │
                        │  │  · 录制/回放/WPILOG/CSV/报告      │  │
                        │  │  · 演出时钟广播（show-time,倍率）  │  │
                        │  │  · ChatGPT 式应用内更新           │  │
                        │  └────┬──────────────────┬────────┘  │
                        │   packages/nt-link     localhost:5899 │
                        │   （NT4 适配层）      packages/multi-ds │
                        │                        （独立进程）    │
                        └─────────┼──────────────────┼─────────┘
                                  │ NT4(5810)        │ DS 协议(1740/1110/1150)
                          ┌───────┴──────────────────┴───────┐
                          │   场地路由器/AP（有线连演控机）      │
                          └───┬────┬────┬────┬────┬────┬─────┘
                              R-01 …………………… R-06（roboRIO，桥接模式入网）
```

开发期另有 `sim/fake-robot`（+ `sim/aggregator` AS 聚合转发备胎）：在 127.0.0.1 上同时扮演「NT4 位姿源 + roboRIO DS 端点 + 机构遥测 + 硬件画像」，让 console / multi-DS 的日常开发不依赖实机（ADR-0005）。

## 模块与契约

| 模块 | 位置 | 职责 | 对外契约 |
|---|---|---|---|
| 演控台 UI | `apps/console` | 2D/3D/编辑三视图、遥测图表+数值表+Topic 浏览器、录制回放（倍速/逐帧/对比/机构曲线）、WPILOG/CSV/演出报告导出、**十语言 i18n**（zh-CN/zh-TW/zh-HK/en-US/es-MX/fr-CA/tr-TR/pt-BR/he-IL/ja-JP；注册表 `src/langs.ts`，语言列表按英文名 A→Z 排、各语言显示自称，he-IL 经 `dir=rtl` + CSS 逻辑属性镜像——ADR-0008 + ADR-0028）。两份繁体**运行时从简体派生**：各走本地字形标准（`cn→tw` / `cn→hk`）+ 共享词表与分区覆写（`traditional.ts`）；澳门（`zh-MO`）不单开 locale，就近并入 zh-HK、场地地图管理（赛季内置+用户导入）、队形模板库+平滑、事件标记→机构动作、演出预检+遥测数值表、演出模式锁、排练速度缩放/打点笔记/一键回位、静态障碍+OBB-SAT 碰撞、规划偏差、崩溃恢复、ChatGPT 式更新、首启向导。应用内 AI 助手（ADR-0018）**暗发布**：`src/aiFeature.ts` 一处开关撤下侧栏入口、AI 抽屉与偏好设置分组，`AiPanel.tsx`/`aiAssistant.ts` 实现原样保留并继续被冒烟门禁覆盖（ADR-0027） | — |
| NT 接入层 | `packages/nt-link` | 连演控机队（需求 4–6 台;sim 拓扑预留 9001–9009 号段,`--count/--base-team` 可调）收 pose/health/mech/componentPoses/hardware/RTT、发命令/时钟 | `NtLink` 接口（UI 只认它） |
| 演出协议 | `packages/show-protocol` | topic 命名、消息类型（Pose/Health/Mech/ComponentPoses/Hardware/ShowClock/ShowCommand/LogRecord 含 note 行）、时钟语义 | 纯类型，单一事实来源 |
| 场地模型 | `packages/field-model` | 舞台/足迹/路径/围栏 + FieldMap（WPILib AprilTag 互转）+ 队形模板生成（出厂安全断言）+ OBB-SAT 碰撞 + Catmull-Rom 平滑 + 静态障碍 + 标注层 + 机器人档案 | 纯类型 + 纯函数 |
| multi-DS | `packages/multi-ds` | DS 协议心跳、使能/急停 + **协议后端抽象**（DsBackend 接口;Systemcore 触发式轨道架构准备,§10.14） | 独立进程 + localhost WS 控制 API（:5899） |
| Tauri 壳 | `apps/console/src-tauri` | 桌面窗口 + sidecar 进程管理 + dialog/fs/shell/updater/store 插件 | GHPaths.app + DMG + 应用内更新（ADR-0007） |
| 模拟机器人 | `sim/fake-robot` | 无硬件回路（NT4 服务端 + DS 端点 + 机构遥测 + 电池耗电 + 硬件画像） | CLI |
| AS 聚合转发 | `sim/aggregator` | 6 机 /ghpaths/ 前缀转发到单一 NT4 服务端（:15810）——AdvantageScope 一个实例看全场 | CLI |
| 机器人代码 | `robot/` | roboRIO WPILib 2026：许可链/时钟/围栏 + ShowTrajectory（锚点精确限幅轨迹,ADR-0026）+ KinematicDrive + HardwareReporter（§10.15 RIO 型号/镜像上报） | show-protocol 的 NT topics |

> **回归门槛**：`npm run regression` 一条命令跑全套（typecheck/build/五组单元/robot gradle/**二十四套 GUI 冒烟 246 检查点**/~5min（全绿口径；套件一红就是 30s 超时下限，坏门禁实测 ~16min））——两段式纪律的 beta 验证与升 stable 门槛。`npm run release -- <版本>` 发版（签名+latest.json+SHA256SUMS）。

## 端口一览

| 端口 | 协议 | 用途 |
|---|---|---|
| 5810（/5811 TLS） | NT4 WebSocket | 位姿/命令/时钟（真机） |
| TCP 1740 | FRC DS | roboRIO → DS 连接管理（标签化数据；Phase 0） |
| UDP 1110 | FRC DS | DS → roboRIO 控制包（20ms 心跳；真机） |
| UDP 1150 | FRC DS | roboRIO → DS 状态包（20ms；真机） |
| 5899 | 本地 | multi-DS 控制 API（UI ↔ multi-DS，仅 localhost） |
| 15810 | 本地 | AS 聚合转发（NT4;AdvantageScope 备胎连入,§8.5 路径 1） |

**sim 端口约定**（macOS 127/8 其余地址默认不可 bind，故用端口区分；真机模式不受影响）：NT4 各机 15801~15806；机器人 DS 端点 15101~15106；逻辑 DS 15001~15006（收发同 socket，状态包回控制包来源端口——真机模式为独立 1150 socket，`LogicalDsConfig.statusPort` 区分）。

FMS 侧端口（1160/1750/1121 等）本项目不使用，记录在协议笔记里备查。

## NT4 Topic 全集（show-protocol ntTopics）

| topic | 类型 | 方向 | 内容 |
|---|---|---|---|
| `/ghpaths/<N>/pose` | double[] | 机器人→演控 | [tShowUs, x, y, heading]（20Hz） |
| `/ghpaths/<N>/health` | JSON | 机器人→演控 | {dsLinked, enabled, estopped, clockLinked, showState, fault} |
| `/ghpaths/<N>/cmd` | JSON | 演控→机器人 | arm（带路径）/ start / hold / resume / stop |
| `/ghpaths/clock` | JSON | 演控→全部 | {tMonotonicUs, tShowUs, running}（10Hz;倍率在此生效） |
| `/ghpaths/<N>/componentPoses` | JSON | 机器人→演控 | [{name,x,y,z,qx,qy,qz,qw}]（10Hz;AS Pose3d 约定） |
| `/ghpaths/<N>/telemetry/<ch>` | double | 机器人→演控 | 机构遥测通道（炮塔速度目标/实测/电压,10Hz） |
| `/ghpaths/<N>/hardware` | JSON | 机器人→演控 | {rioModel, rioImage}（启动一次;§10.15） |

## 演出启动数据流

1. **Preflight 闸门**（§10.7-3）：预检面板逐项体检（链路/在线/电池/就位/磁盘/碰撞/录制缓冲）→ 全绿才建议开演；
2. **演出模式锁**（可选,§10.7-1）：🎭 进入 → 强制 1.0×、隐藏编辑、急停放大；
3. UI → multi-DS（5899）：`enableAll`（DS 协议使能）；
4. UI → 各机器人 `arm`（NT4,可带编辑器路径）：预载轨迹 + 就位检查（>0.15m 拒绝）；
5. UI → NT4：`start(tStartShowUs)`——所有机器人以演出时钟到点起步，演出时长到点 UI 自动 hold；
6. 机器人持续发布 pose（20Hz）/ 机构遥测（10Hz）/ 组件姿态（10Hz），UI 叠加渲染；
7. 演出中：暂停/继续（时钟冻结/恢复）、N 键打点笔记、规划偏差实时显示；
8. 急停：UI → multi-DS `estop`（单播全部，不依赖 NT4 链路存活）。

## 安全链（谁崩溃了会怎样）

- **UI 崩溃** → multi-DS 失去控制连接 → 宽限期（默认 2s）后全部 disable；崩溃标记 → 重启后恢复横幅（§10.1-3）；
- **multi-DS 崩溃** → 心跳停止 → 机器人 NI NetComm 看门狗切断输出（数百 ms 量级，用户代码不可绕过）；
- **机器人代码崩溃** → robot code 标志位失效，DS 侧可见；
- **演出时钟断流 >750ms** → 机器人自动停（show-time 安全链）；
- **物理急停**：独立于以上一切软件链路（报告 §六.4）。

## 启动自检 / Preflight 闸门（已实现）

预检面板（§10.7-3）覆盖以下检查项（每次开演前点「预检」即跑）：

1. multi-DS 连接 ✓/✗
2. 机器人在线 N/6
3. 电池电压（<11.5V ⚠ / <11.0V ✗,标出最差机号）
4. 机器人就位 N/6（距路径起点 ≤0.15m）
5. 磁盘剩余空间（<5GB ⚠ / <1GB ✗）
6. 编排路径 + 碰撞告警（OBB-SAT 有向包围盒判定）
7. 录制缓冲干净（上一场已导出或无录制）

真机模式追加：本地 IP alias 就绪、macOS 本地网络权限——Phase 0 后接入（§7.3）。

## 发版与分发（ADR-0007 v2）

```bash
npm run release -- 0.1.1   # 构建+签名+latest.json+SHA256SUMS → dist/release/
```

- 三渠道：浏览器 dmg / 终端一行 / Homebrew tap（docs/RELEASE.md）；
- 应用内更新（§10.13）：启动静默检查 → 自动后台下载 → 进度角标 → idle-only 一键重启（演出安全门）;
- 详见 docs/RELEASE.md + packaging/homebrew/ghpaths.rb。

## 关键 ADR 索引

| ADR | 主题 |
|---|---|
| 0002 | multi-DS 独立进程 + localhost 控制 API |
| 0003 | NT 访问只经 nt-link |
| 0004 | 2026 冻结栈 |
| 0006 | 可视化与遥测子系统 |
| 0007 v2 | 免费分发（三渠道+应用内更新） |
| 0008 | i18n 三语言 + 场地地图 |
| 0009 | 三工具功能对标甄别（AdvantageScope / Choreo / PathPlanner,报告 §九） |
| 0010~0012 | 演出运营功能三批 + 准入规矩 |
| 0013 | 外部路径导入（GHPathBlender core 接入） |
| 0014 | 多设备演出 / 音视频卡点 / 无硬件模拟 |
| 0015 | ChatGPT 式自动更新 |
| 0016 | Systemcore 触发式轨道 + 硬件画像 |
| 0017 | 许可证——自有代码 Apache-2.0 |
| 0018 | 路径/机器标识、Choreo 与 PathPlanner 导出、应用内 AI 助手、多设备实时同步 |
| 0019 | AI harness 参照（Codex / DSH）——借骨架不嵌本体 |
| 0020 | 浅色/深色双主题（三态设置） |
| 0021 | 运行时零 Chrome 依赖 |
| 0022 | 深色调色板重做——中性灰阶 |
| 0023 | 首使能安全阶梯、诊断包导出、片段重跑 |
| 0024 | 演出工程文件四要素与验证巡边 |
| 0025 | Linux 分发——.deb + AppImage 双格式与离线打包链路 |
| 0026 | 机器人轨迹层自写（锚点梯形）——原 0009 撞号重编 |
| 0027 | AI 助手界面暗发布——一个开关（`aiFeature.ts`），实现保留 |
| 0028 | 九语言界面——语言注册表、英文名排序键、RTL 边界 |

> **编号说明。** ADR-0009 曾由并行会话开出两份（2026-08-21 三工具对标甄别、2026-08-23 机器人轨迹层）；
> 按 ADR 编号纪律，先合入 beta 者保号，后者自本版起为 **ADR-0026**。**ADR-0025** 与 `docs/linux/setup.md`
> 由 Linux 开发机的 `feat/linux-stable-adapt` 分支写出，2026-09-18 移植入本仓库——那边只有中文原文，
> 英文变体仍欠（全仓双语化口径的遗留项）；该分支尚带撞号重编前的 `0009-robot-trajectory-layer`，
> 下次并枝时以本仓库 0026 为准、丢弃其重复件。下一个可用号：**0029**。
