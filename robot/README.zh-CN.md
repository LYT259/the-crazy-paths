**简体中文** | [English](./README.md)

# robot/ — 机器人端代码（roboRIO / WPILib 2026）

**状态：编译通过 + 单元测试 10/10**（2026-08-21 本机 Gradle 8.11 + GradleRIO 2026.1.1 + Zulu JDK 17;`gradle test` 见 src/test）。首次部署前仍在 WPILib VS Code 里过一遍 Build + deploy（ADR-0004 冻结栈）。

## 工程结构

```
ghpaths-robot/
├── build.gradle                  GradleRIO 2026.1.1（deploy DSL 按 2026 实际 API,见工程日志 2026.8.21 续三）
├── gradle.properties             teamNumber（部署机器的队号）
├── vendordeps/PathplannerLib.json（2026.1.2,官方坐标;域名/artifactId 修正见续三）
├── src/main/java/frc/ghpaths/
│   ├── Main.java / Robot.java    入口 + 20ms 主循环
│   ├── Constants.java            topics/舞台/围栏/安全上限（与 show-protocol、field-model 对齐）
│   └── show/
│       ├── ShowClock.java          演出时钟消费（断时钟即停/跳变防护/hold 语义）
│       ├── ShowCommandReceiver.java arm/start/hold/resume/stop（就位检查、迟到 start 拒绝）
│       ├── ShowCoordinator.java    运动许可链总协调 + 地理围栏 + 就位检查
│       ├── ShowTrajectory.java     轨迹层:锚点精确 + 速度/加速度硬限的梯形规划（Phase 2）
│       ├── KinematicDrive.java     DriveInterface 无硬件实现（限幅伺服+位姿积分;真机换 DriveSubsystem）
│       └── TelemetryPublisher.java pose [tShowUs,x,y,heading] + health JSON 发布
└── src/test/java/frc/ghpaths/show/  JUnit 10 例（轨迹契约 + 驱动行为;`gradle test`）
```

## 与演控的接口（只走 show-protocol 定义的 NT4 topics）

- 订阅：`/ghpaths/clock`（演出时钟）、`/ghpaths/<team>/cmd`（演出命令）
- 发布：`/ghpaths/<team>/pose`（double[]，20ms）、`/ghpaths/<team>/health`（JSON）
- 语义与 sim/fake-robot **完全一致**（同一套探针验证过的行为：断时钟 750ms 停、跳变闩锁、就位检查 0.15m、围栏即停）

## 表演安全项（报告 §六.4，已写入 Constants 并由 ShowTrajectory/KinematicDrive 强制）

- 最大速度 1.5 m/s、最大加速度 1.0 m/s²（远低于比赛性能;轨迹规划与驱动伺服双重钳制）
- 地理围栏：外接圆内缩 + 0.05m 余量，越界立即停 + fault 上报
- 断时钟 750ms 即停；时钟跳变拒绝跟踪（就地保持）；DS 失能/estop 天然断使能
- 轨迹锚点不可达（预算 < 时间最优）→ 安全降速 + 告警,不闯限

## Phase 进度

1. ~~**Phase 0（首次编译）**~~ ✓ 2026-08-21（GradleRIO DSL 修正 + PathPlannerLib 坐标修正）
2. ~~**Phase 2（无硬件部分）**~~ ✓ 2026-08-21：ShowTrajectory 轨迹层 + KinematicDrive 驱动注入 + 就位检查启用（10 单测）
   - **PathPlannerLib 决策**：其 `generateTrajectory` 需要真实 `RobotConfig`（质量/轮组等底盘参数）——无硬件规格前使用等于伪精确,故轨迹层自写（锚点精确 + 硬限梯形）。真机到位后按实测参数重评。vendordep 保留（Path 文件装载等仍可用）。
3. **真机阶段**（等硬件）：KinematicDrive → 真实 DriveSubsystem（odometry + 电机闭环,接口不变）;arm 不再 teleport 位姿（就位检查把关）
4. **队号配置**：TeamNumberProvider.java + gradle.properties 同步改（Phase 0 可改为读 roboRIO 面板）

## vendordep 钉版本（ADR-0004 冻结栈）

WPILib 2026、PathPlannerLib 2026.x——**不随赛季升级**；升级属主动决策，须带协议回归测试（probe 八关 + ds-probe 四关）。

## 硬件画像（§10.15,ADR-0016）

`HardwareReporter.java`：robotInit 时读 device-tree / 镜像版本文件 → NT topic `<team>/hardware`（JSON `{rioModel, rioImage}`）。
- roboRIO 1.0 vs 2.0：`/proc/device-tree/compatible` 字符串区分（1.x 含 `ni,roborio-1.0`、2.x 含 `roborio-2`/`lx2160`）;
- 镜像版本：2.x 读 `/etc/natinst/share/scs_image_info.txt`、1.x 读 `/etc/natinst/share/ni-rt.ini`;
- radioModel 由演控端机器人档案录入（机器人侧不探测,§10.15 三层设计）;
- 上电一次即发布——演控端卡片🖥图标+悬停+Topic 浏览器消费。
