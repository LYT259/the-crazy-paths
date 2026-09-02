package frc.ghpaths.show;

import edu.wpi.first.networktables.NetworkTableInstance;
import edu.wpi.first.networktables.DoubleSubscriber;

/**
 * SafetyLadder —— 首使能安全阶梯（§10.21 v1.24/ADR-0023,机器人端）。
 *
 * 订阅 /ghpaths/safety/ladder（演控广播的全局限幅系数 0.05/0.25/1.0）;
 * **未收到任何样本时默认 0.05（P1）——失效方向取最保守档**。
 * 应用:ShowTrajectory 规划限幅 × scale;KinematicDrive 伺服限幅 × scale。
 * 安全链不变:本类只限幅,不参与使能/急停/开演判定。
 */
public final class SafetyLadder {
    public static final String TOPIC = "/ghpaths/safety/ladder";
    public static final double DEFAULT_SCALE = 0.05;
    public static final double MIN_SCALE = 0.05;
    public static final double MAX_SCALE = 1.0;

    private final DoubleSubscriber sub;

    public SafetyLadder(NetworkTableInstance nt) {
        // 缺省值 = P1:未收到演控样本时 get() 返回最保守档
        sub = nt.getDoubleTopic(TOPIC).subscribe(DEFAULT_SCALE);
    }

    /** 当前限幅系数（钳制到 [0.05, 1.0]——坏数据不放大性能） */
    public double scale() {
        return clamp(sub.get());
    }

    /** 钳制（纯函数,单测锚点） */
    public static double clamp(double v) {
        if (Double.isNaN(v)) return MIN_SCALE;
        return Math.max(MIN_SCALE, Math.min(MAX_SCALE, v));
    }
}
