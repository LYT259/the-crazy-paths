**简体中文** | [English](./0026-robot-trajectory-layer.md)

# ADR-0026：机器人轨迹层自写（锚点梯形规划），不用 PathPlannerLib 生成

日期：2026-08-23 · 状态：已接受

> **编号说明（2026-09-18）**：本 ADR 原编号 ADR-0009，与同日入账的《ADR-0009：三工具功能对标甄别》
> （2026-08-21，先合入 beta，保留 0009）撞号。按 AGENTS.md 的 ADR 编号纪律，后者保号、本条重编为 0026
> （0025 由 Linux 平台分支预留）。决策正文未改；`docs/architecture.zh-CN.md` 的交叉引用同一提交内更新。

## 背景

robot/README Phase 2 原计划"PathPlannerLib 轨迹装载"。调研（2026-08-21 编译验证时）发现 PathPlannerLib 2026.1.2 的 `generateTrajectory` 需要 `RobotConfig`（整车质量、轮组几何等底盘参数）——无硬件规格前填假参数等于伪精确。而演控的编排在时间锚点（tShowUs）上对齐：PathPlanner 的时间参数化由运动学最优决定，不认航点锚点。

## 决策

轨迹层自写（`robot/.../ShowTrajectory.java`）：

- 每段（航点 i→i+1）独立梯形速度规划：时间预算 = 锚点差；富余则拉伸 profile 精确踩锚点；
- 锚点不可达（预算 < 时间最优）→ 取时间最优并告警（安全降速优先,落后于演出时钟可接受）；
- 保证：|v|≤1.5m/s、|a|≤1.0m/s²（Constants 硬限）、锚点可达时精确到达；JUnit 10 例锁行为。

PathPlannerLib vendordep 保留（.path 文件装载等能力仍在）,真机到位后按实测 RobotConfig 重评（届时若引入其生成,锚点对齐仍需本项目的时间重映射层——ShowTrajectory 的接口不变）。

## 后果

- 无硬件期即可真实验证轨迹语义（单元测试）,不依赖假底盘参数;
- 多机对齐语义与 sim/field-model（分段线性 + 锚点）一致;
- 前段末速 0（航点=停顿/动作点,演出惯例）——跨段速度连续性留给真机阶段评估。
