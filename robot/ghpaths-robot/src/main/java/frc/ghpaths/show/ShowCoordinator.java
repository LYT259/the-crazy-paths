package frc.ghpaths.show;

import edu.wpi.first.networktables.NetworkTableInstance;
import edu.wpi.first.wpilibj.DriverStation;
import frc.ghpaths.Constants;
import frc.ghpaths.show.ShowCommandReceiver.RobotPath;
import frc.ghpaths.show.ShowCommandReceiver.ShowState;

/**
 * ShowCoordinator —— 机器人侧演出总协调（每 20ms 由 Robot.robotPeriodic 调用）。
 *
 * 运动许可链（与 sim/fake-robot 完全一致,八关探针验证过的语义）：
 *   moving = DS 使能 ∧ NT 未冻结 ∧ 演出进行中 ∧ 无故障
 *   （演出进行中 = 已开演 ∧ 到 tStart 时刻 ∧ 时钟新鲜且在走）
 * 任何一环断即停,兜底方向单调（全部往"停"收敛）;断链时对驱动层显式下发停。
 *
 * Phase 2（2026-08-21,无硬件期）：
 *  - 轨迹跟随 = ShowTrajectory（锚点精确 + 速度/加速度硬限的梯形规划）替代占位插值;
 *  - 位姿来源 = KinematicDrive 积分位姿（Phase 0 的"里程计";真机换 DriveSubsystem）;
 *  - 就位检查启用:RUNNING 起步时距路径起点 >0.15m → fault（与 sim 同语义）。
 */
public final class ShowCoordinator {
    private final ShowClock clock;
    private final ShowCommandReceiver cmd;
    private final TelemetryPublisher telemetry;
    private final DriveInterface drive;
    /** §10.21 首使能安全阶梯（未收到演控样本默认 P1 5%——失效取最保守） */
    private final SafetyLadder ladder;

    /** 当前轨迹（arm 装载;null = 未装载） */
    private ShowTrajectory trajectory;
    private boolean wasStopped = true;
    private boolean wasRunning = false;

    /** pose 上报用的演出时钟（仅实际运动时推进;sim 的 lastTShowUs 同语义） */
    private double lastMovingTShowS;

    public ShowCoordinator(TelemetryPublisher telemetry) {
        NetworkTableInstance nt = NetworkTableInstance.getDefault();
        this.clock = new ShowClock(nt);
        this.cmd = new ShowCommandReceiver(nt);
        this.ladder = new SafetyLadder(nt);
        this.telemetry = telemetry;
        // Phase 0 台架:无真实驱动;arm 时重置到路径起点（sim 同语义——就位检查照常走）
        this.drive = new KinematicDrive(0, 0, 0);
        this.wasStopped = true;
    }

    public void tick() {
        clock.tick();
        cmd.tick();
        // §10.21:伺服限幅随阶梯档同步（每拍,演控 1Hz 重播;armed/running 档位冻结由演控保证）
        if (drive instanceof KinematicDrive k) {
            k.applyScale(ladder.scale());
        }

        // 状态转换联动：stop → 清时钟锚点（主控随后发归零时钟,按全新首样接受）;
        //              arm → 复位时钟故障 + 装载轨迹并把驱动放到路径起点
        if (cmd.state() == ShowState.STOPPED && !wasStopped) {
            clock.onShowStop();
            lastMovingTShowS = 0;
            trajectory = null;
        }
        wasStopped = cmd.state() == ShowState.STOPPED;
        if (cmd.state() == ShowState.ARMED && clock.isFaulted()) {
            clock.resetFault();
        }
        if (cmd.state() == ShowState.ARMED && cmd.armedPath() != null && trajectory == null) {
            armTrajectory(cmd.armedPath());
        }

        // ---- 运动许可链 ----
        boolean dsPermits = dsEnabled();
        boolean showStarted = cmd.state() == ShowState.RUNNING
            || cmd.state() == ShowState.HELD;
        boolean clockPermits = clock.isFresh() && clock.isRunning()
            && clock.tShowS() >= cmd.tStartShowS();
        boolean noFault = !clock.isFaulted() && cmd.fault().isEmpty();
        boolean moving = dsPermits && !cmd.ntFrozen() && showStarted && clockPermits && noFault;

        // ---- 就位检查（RUNNING 起步沿:距路径起点 >0.15m 拒绝——与 sim 一致） ----
        if (cmd.state() == ShowState.RUNNING && !wasRunning && trajectory != null) {
            double d = trajectory.distanceToStart(drive.poseXM(), drive.poseYM());
            if (d > Constants.START_TOLERANCE_M) {
                cmd.setFault(String.format("不在路径起点(差 %.2fm),需重新就位", d));
                moving = false;
            }
        }
        wasRunning = cmd.state() == ShowState.RUNNING;

        // ---- 地理围栏（超界即停+fault;报告 §六.4）----
        double fenceX = Constants.STAGE_WIDTH_M / 2 - Constants.GEOFENCE_RADIUS_M - Constants.GEOFENCE_MARGIN_M;
        double fenceY = Constants.STAGE_DEPTH_M / 2 - Constants.GEOFENCE_RADIUS_M - Constants.GEOFENCE_MARGIN_M;
        boolean insideFence = Math.abs(drive.poseXM()) <= fenceX && Math.abs(drive.poseYM()) <= fenceY;

        // ---- 轨迹跟随 / 停 ----
        if (moving && insideFence && trajectory != null) {
            lastMovingTShowS = clock.tShowS();
            ShowTrajectory.State s = trajectory.sampleAt(clock.tShowS());
            drive.follow(s.xM, s.yM, s.headingRad);
        } else {
            drive.stop(); // 许可断开对执行器显式停（防御"保持最后指令值"型驱动）
        }

        // ---- 20ms 上报（位姿来源 = 驱动层;字段语义与 fake-robot 逐项对齐）----
        double xM = drive.poseXM(), yM = drive.poseYM(), headingRad = drive.poseHeadingRad();
        String showState = deriveShowState(showStarted, moving);
        String fault = !clock.fault().isEmpty() ? clock.fault() : cmd.fault();
        if (!insideFence) {
            moving = false;
            fault = String.format("越界 (%.2f, %.2f) 围栏 ±%.2f×±%.2f", xM, yM, fenceX, fenceY);
        }
        telemetry.publish(xM, yM, headingRad, lastMovingTShowS,
            DriverStation.isDSAttached(), DriverStation.isEnabled(), DriverStation.isEStopped(),
            showState, clock.isFresh(), fault);
    }

    /** arm 装载:构建限幅轨迹;台架语义把驱动位姿放到路径起点
     *  （真机由操作员推到起点,就位检查把关——arm 不 teleport 真机）。 */
    private void armTrajectory(RobotPath path) {
        // §10.21:规划限幅 × 阶梯系数（P1=5% 只验链路与极低速动向）
        trajectory = ShowTrajectory.from(path, ladder.scale());
        for (String w : trajectory.warnings()) {
            System.out.println("[ghpaths] 轨迹告警: " + w);
        }
        var start = trajectory.startPoint();
        if (drive instanceof KinematicDrive k) {
            k.resetTo(start.xM, start.yM, start.headingRad);
        }
    }

    private String deriveShowState(boolean showStarted, boolean moving) {
        if (cmd.state() == ShowState.STOPPED) return "stopped";
        if (cmd.state() == ShowState.IDLE) return "idle";
        if (cmd.state() == ShowState.ARMED) return "armed";
        return moving ? "running" : "held";
    }

    /** DS 使能状态（autonomous 模式;表演全自动驾驶——teleop 不动作） */
    private static boolean dsEnabled() {
        return DriverStation.isEnabled()
            && DriverStation.isAutonomous()
            && !DriverStation.isEStopped();
    }

    /** Phase 2+ 注入:真实驱动/里程计实现（替换 KinematicDrive;接口不变） */
    public interface DriveInterface {
        /** 跟随目标位姿;实现方必须执行速度/加速度硬上限（Constants.MAX_*） */
        void follow(double targetXM, double targetYM, double targetHeadingRad);
        /** 显式停（运动许可断开时由协调器调用;实现方必须立即撤销执行器输出） */
        void stop();
        /** 当前位姿（世界坐标,与 field-model 一致） */
        double poseXM();
        double poseYM();
        double poseHeadingRad();
    }
}
