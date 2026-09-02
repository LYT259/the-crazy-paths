package frc.ghpaths.show;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import frc.ghpaths.Constants;
import frc.ghpaths.show.ShowCommandReceiver.PathWaypoint;
import frc.ghpaths.show.ShowCommandReceiver.RobotPath;
import java.util.List;
import org.junit.Test;

/**
 * SafetyLadder 单测（§10.21）：钳制语义 + 阶梯限幅贯通到轨迹规划。
 */
public final class SafetyLadderTest {
    @Test
    public void clampKeepsValidScales() {
        assertEquals(0.05, SafetyLadder.clamp(0.05), 1e-9);
        assertEquals(0.25, SafetyLadder.clamp(0.25), 1e-9);
        assertEquals(1.0, SafetyLadder.clamp(1.0), 1e-9);
    }

    @Test
    public void clampFloorsGarbageAndCapsOversized() {
        // 坏数据不放大性能:过小/NaN 收敛到最保守档;超界大值钳到上限 1.0
        assertEquals(1.0, SafetyLadder.clamp(1.7), 1e-9);
        assertEquals(0.05, SafetyLadder.clamp(0.0), 1e-9);
        assertEquals(0.05, SafetyLadder.clamp(-1), 1e-9);
        assertEquals(0.05, SafetyLadder.clamp(Double.NaN), 1e-9);
    }

    @Test
    public void trajectoryHonorsLadderScale() {
        // 10s 走 3m（全速时间最优约 4s,预算富余）——采样峰值速度应随档位缩放
        double[] x = {0, 3, 3}, y = {0, 0, 2}, t = {0, 10, 20};
        ShowTrajectory full = ShowTrajectory.from(path(x, y, t), 1.0);
        ShowTrajectory p1 = ShowTrajectory.from(path(x, y, t), 0.05);
        double vFull = peakSpeed(full, t);
        double vP1 = peakSpeed(p1, t);
        assertTrue("P1 峰值 " + vP1 + " 应 ≤ 全速上限×5%",
            vP1 <= Constants.MAX_SPEED_MPS * 0.05 + 1e-6);
        assertTrue("全速峰值 " + vFull + " 应大于 P1 " + vP1, vFull > vP1);
    }

    private static double peakSpeed(ShowTrajectory traj, double[] tS) {
        double peak = 0;
        for (double t = 0; t <= tS[tS.length - 1]; t += 0.05) {
            peak = Math.max(peak, traj.sampleAt(t).velocityMps);
        }
        return peak;
    }

    private static RobotPath path(double[] x, double[] y, double[] tS) {
        List<PathWaypoint> wps = new java.util.ArrayList<>();
        for (int i = 0; i < x.length; i++) {
            wps.add(new PathWaypoint(x[i], y[i], 0, (long) (tS[i] * 1e6)));
        }
        return new RobotPath(9001, wps);
    }
}
