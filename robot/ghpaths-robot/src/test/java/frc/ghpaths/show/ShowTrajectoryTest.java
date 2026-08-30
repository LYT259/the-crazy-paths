package frc.ghpaths.show;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import frc.ghpaths.Constants;
import frc.ghpaths.show.ShowCommandReceiver.PathWaypoint;
import frc.ghpaths.show.ShowCommandReceiver.RobotPath;
import java.util.List;
import org.junit.Test;

/**
 * ShowTrajectory 单元测试——Phase 2 轨迹层的契约：
 *  锚点精确（可达时）、速度/加速度硬限、不可达段安全降级、边界采样。
 */
public class ShowTrajectoryTest {

    private static RobotPath path(double[] x, double[] y, double[] tS) {
        List<PathWaypoint> wps = new java.util.ArrayList<>();
        for (int i = 0; i < x.length; i++) {
            wps.add(new PathWaypoint(x[i], y[i], 0, (long) (tS[i] * 1e6)));
        }
        return new RobotPath(9001, wps);
    }

    /** 富余预算（10s 走 3m——时间最优约 4s,充足）:锚点必须精确踩中 */
    @Test
    public void anchorsHitWhenFeasible() {
        double[] x = {0, 3, 3}, y = {0, 0, 2}, t = {0, 10, 20};
        ShowTrajectory traj = ShowTrajectory.from(path(x, y, t));
        assertTrue("富余路径不应有告警", traj.warnings().isEmpty());
        // 锚点时刻采样 = 航点位置（±1cm——驱动积分另有收敛环,这里只验轨迹层）
        ShowTrajectory.State s0 = traj.sampleAt(0);
        assertEquals(0, s0.xM, 1e-6);
        assertEquals(0, s0.yM, 1e-6);
        ShowTrajectory.State s1 = traj.sampleAt(10);
        assertEquals(3, s1.xM, 0.01);
        assertEquals(0, s1.yM, 0.01);
        ShowTrajectory.State s2 = traj.sampleAt(20);
        assertEquals(3, s2.xM, 0.01);
        assertEquals(2, s2.yM, 0.01);
        assertEquals(0, s2.velocityMps, 0.01); // 末锚点停
    }

    /** 全程密集采样:|v|≤MAX_SPEED,相邻样本 Δv/Δt ≤ MAX_ACCEL + 数值余量 */
    @Test
    public void kinematicLimitsHold() {
        double[] x = {0, 4, 1, -3}, y = {0, 1, 3, 0}, t = {0, 8, 16, 24};
        ShowTrajectory traj = ShowTrajectory.from(path(x, y, t));
        double dt = 0.02;
        ShowTrajectory.State prev = traj.sampleAt(0);
        for (double tS = dt; tS <= 24 + 1; tS += dt) {
            ShowTrajectory.State s = traj.sampleAt(tS);
            assertTrue("速度超限 @" + tS + ": " + s.velocityMps,
                s.velocityMps <= Constants.MAX_SPEED_MPS + 1e-6);
            double acc = Math.abs(s.velocityMps - prev.velocityMps) / dt;
            assertTrue("加速度超限 @" + tS + ": " + acc,
                acc <= Constants.MAX_ACCEL_MPSS + 0.02);
            prev = s;
        }
    }

    /** 预算不足（1s 走 3m:时间最优约 3.7s）→ 告警 + 时长拉伸 + 限内 */
    @Test
    public void infeasibleBudgetDegradesSafely() {
        double[] x = {0, 3}, y = {0, 0}, t = {0, 1};
        ShowTrajectory traj = ShowTrajectory.from(path(x, y, t));
        assertEquals("应有不可达告警", 1, traj.warnings().size());
        assertTrue("实际时长应超过 3s（拉伸到时间最优）", traj.durationS() > 3);
        for (double tS = 0; tS <= traj.durationS(); tS += 0.02) {
            ShowTrajectory.State s = traj.sampleAt(tS);
            assertTrue(s.velocityMps <= Constants.MAX_SPEED_MPS + 1e-6);
        }
        // 拉伸后终点仍精确到达（在拉伸后的时长处）
        ShowTrajectory.State end = traj.sampleAt(traj.durationS());
        assertEquals(3, end.xM, 0.01);
        assertEquals(0, end.velocityMps, 0.05);
    }

    /** 边界:首锚点前 → 起点;末锚点后 → 末点静止 */
    @Test
    public void outOfRangeClampsToEndpoints() {
        double[] x = {1, 2}, y = {1, 2}, t = {5, 10};
        ShowTrajectory traj = ShowTrajectory.from(path(x, y, t));
        ShowTrajectory.State before = traj.sampleAt(1);
        assertEquals(1, before.xM, 1e-6);
        assertEquals(1, before.yM, 1e-6);
        assertEquals(0, before.velocityMps, 1e-6);
        ShowTrajectory.State after = traj.sampleAt(99);
        assertEquals(2, after.xM, 1e-6);
        assertEquals(0, after.velocityMps, 1e-6);
    }

    /** 时间非递增 → 拒绝构建 */
    @Test(expected = IllegalArgumentException.class)
    public void nonMonotonicAnchorsRejected() {
        double[] x = {0, 1}, y = {0, 0}, t = {2, 2};
        ShowTrajectory.from(path(x, y, t));
    }

    @Test(expected = IllegalArgumentException.class)
    public void tooFewWaypointsRejected() {
        ShowTrajectory.from(new RobotPath(9001, List.of(new PathWaypoint(0, 0, 0, 0))));
    }
}
