package frc.ghpaths.show;

import frc.ghpaths.Constants;

/**
 * DriveInterface 的无硬件实现（robot/README Phase 2 第一步）。
 *
 *  - follow(target):朝目标位姿的限幅伺服——期望速度 = 方向 × 距离比例增益,
 *    经 MAX_SPEED/MAX_ACCEL 双重钳制后积分位姿（20ms 一拍）;
 *  - 位姿即"里程计":Phase 0 无真实传感器,积分位姿就是上报位姿的来源;
 *    有真机后本类被真实 DriveSubsystem（odometry + 电机闭环）替换,接口不变;
 *  - stop():速度立即归零并保持位姿（协调器在许可链断开时调用——对"保持最后
 *    指令值"型驱动的显式停,语义与 ShowCoordinator 的兜底方向一致）。
 *
 * 伺服增益取保守值:目标 1m 外期望速度即达上限（kP=1.5 1/s×上限）;
 * 轨迹跟随的滞后 = 上游 ShowTrajectory 采样点与本积分位姿之差——
 * 采样本身已限幅,滞后有界（滞后超 0.5m 时上游该停了,由协调器围栏兜底）。
 */
public final class KinematicDrive implements ShowCoordinator.DriveInterface {
    /** 速度环增益（1/s）:v_desired = min(MAX_SPEED, kP × 距离) */
    static final double KP = 1.5;
    /** 亚毫米吸附阈值（m）:距离小于此值直接落点（渐近收敛的精确终止） */
    static final double SNAP_M = 0.0005;
    /** 控制周期（s,robotPeriodic 20ms） */
    static final double DT_S = 0.02;

    private double xM, yM, headingRad;
    private double velocityMps;

    public KinematicDrive(double startX, double startY, double startHeadingRad) {
        this(startX, startY, startHeadingRad, Constants.MAX_SPEED_MPS, Constants.MAX_ACCEL_MPSS);
    }

    private double maxSpeed, maxAccel;

    KinematicDrive(double startX, double startY, double startHeadingRad, double maxSpeed, double maxAccel) {
        xM = startX; yM = startY; headingRad = startHeadingRad;
        velocityMps = 0;
        this.maxSpeed = maxSpeed;
        this.maxAccel = maxAccel;
    }

    /** §10.21 安全阶梯:伺服限幅随档位缩放（规划与伺服双重限幅的下游侧） */
    public void applyScale(double scale) {
        double s = SafetyLadder.clamp(scale);
        this.maxSpeed = Constants.MAX_SPEED_MPS * s;
        this.maxAccel = Constants.MAX_ACCEL_MPSS * s;
    }

    @Override
    public void follow(double targetXM, double targetYM, double targetHeadingRad) {
        double dx = targetXM - xM;
        double dy = targetYM - yM;
        double distance = Math.hypot(dx, dy);
        if (distance < SNAP_M) {
            // 亚毫米吸附:伺服渐近收敛永远差一截,这里精确落点并清速
            xM = targetXM; yM = targetYM;
            velocityMps = 0;
            if (!Double.isNaN(targetHeadingRad)) headingRad = targetHeadingRad;
            return;
        }
        // 期望速度:朝目标,近处按比例收敛（防过冲）,远处钳上限
        double vDesired = Math.min(maxSpeed, KP * distance);
        // 加速度钳制（含减速——伺服天然减速,斜率不超限）
        stepVelocity(vDesired);
        // 位姿积分（朝目标方向推进;heading 取运动方向,与段方向语义一致）
        double move = velocityMps * DT_S;
        if (move >= distance) {
            xM = targetXM; yM = targetYM;   // 本拍可达:精确落点,不过冲
            velocityMps = 0;
        } else {
            xM += dx / distance * move;
            yM += dy / distance * move;
        }
        if (distance > 0.02) {
            headingRad = Math.atan2(dy, dx);
        } else if (!Double.isNaN(targetHeadingRad)) {
            headingRad = targetHeadingRad;  // 静止时贴目标航向（末点停姿态）
        }
    }

    @Override
    public void stop() {
        velocityMps = 0;
    }

    /** 位姿重置（arm 时台架语义:放到路径起点;真机 odometry 下不调用） */
    public void resetTo(double xM, double yM, double headingRad) {
        this.xM = xM; this.yM = yM; this.headingRad = headingRad;
        this.velocityMps = 0;
    }

    @Override
    public double poseXM() { return xM; }
    @Override
    public double poseYM() { return yM; }
    @Override
    public double poseHeadingRad() { return headingRad; }

    /** 当前指令速度（测试/诊断） */
    public double velocityMps() { return velocityMps; }

    private void stepVelocity(double vDesired) {
        double dv = vDesired - velocityMps;
        double maxDv = maxAccel * DT_S;
        velocityMps += Math.max(-maxDv, Math.min(maxDv, dv));
    }
}
