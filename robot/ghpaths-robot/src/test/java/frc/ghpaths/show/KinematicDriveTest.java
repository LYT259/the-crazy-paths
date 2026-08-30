package frc.ghpaths.show;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import frc.ghpaths.Constants;
import frc.ghpaths.show.ShowCommandReceiver.PathWaypoint;
import frc.ghpaths.show.ShowCommandReceiver.RobotPath;
import java.util.List;
import org.junit.Test;

/**
 * KinematicDrive 单元测试——伺服收敛、限幅、显式停、端到端跟随轨迹。
 * 用宽松限幅构造（便于小数值验证）+ 默认限幅的运动学性质验证。
 */
public class KinematicDriveTest {

    /** 远目标连续 follow:速度限幅爬坡、无过冲精确落点 */
    @Test
    public void convergesWithoutOvershoot() {
        KinematicDrive d = new KinematicDrive(0, 0, 0, 1.0, 2.0);
        double maxVSeen = 0, lastV = 0;
        for (int i = 0; i < 2000; i++) {
            d.follow(5, 0, 0);
            maxVSeen = Math.max(maxVSeen, d.velocityMps());
            assertTrue("加速度超限 @" + i,
                Math.abs(d.velocityMps() - lastV) <= 2.0 * KinematicDrive.DT_S + 1e-9);
            lastV = d.velocityMps();
        }
        assertEquals("最终精确落点", 5, d.poseXM(), 1e-9);
        assertEquals(0, d.velocityMps(), 1e-9);
        assertTrue("速度应达到过巡航（证明限幅而非不动）", maxVSeen > 0.9);
        assertTrue("速度不超限", maxVSeen <= 1.0 + 1e-9);
    }

    /** stop() 立即冻结速度,位姿保持 */
    @Test
    public void stopFreezesPose() {
        KinematicDrive d = new KinematicDrive(0, 0, 0, 1.5, 1.0);
        for (int i = 0; i < 50; i++) d.follow(3, 0, 0);
        assertTrue(d.velocityMps() > 0);
        double x = d.poseXM();
        d.stop();
        assertEquals(0, d.velocityMps(), 1e-9);
        d.follow(d.poseXM(), d.poseYM(), 0); // 停后 follow 到自身位姿:不动
        assertEquals(x, d.poseXM(), 1e-9);
    }

    /** 就位重置 */
    @Test
    public void resetToMovesPose() {
        KinematicDrive d = new KinematicDrive(0, 0, 0);
        d.resetTo(2, -1, 0.5);
        assertEquals(2, d.poseXM(), 1e-9);
        assertEquals(-1, d.poseYM(), 1e-9);
        assertEquals(0.5, d.poseHeadingRad(), 1e-9);
        assertEquals(0, d.velocityMps(), 1e-9);
    }

    /** 端到端:20ms 跟随 ShowTrajectory 采样跑完整场——末位姿≈路径终点,滞后有界 */
    @Test
    public void tracksTrajectoryToEnd() {
        double[] x = {0, 3, 3}, y = {0, 0, 2};
        List<PathWaypoint> wps = List.of(
            new PathWaypoint(0, 0, 0, 0),
            new PathWaypoint(3, 0, 0, 10_000_000L),
            new PathWaypoint(3, 2, 0, 20_000_000L));
        ShowTrajectory traj = ShowTrajectory.from(new RobotPath(9001, wps));
        KinematicDrive d = new KinematicDrive(0, 0, 0,
            Constants.MAX_SPEED_MPS, Constants.MAX_ACCEL_MPSS);
        double maxLag = 0;
        // 演出时钟结束后驱动仍需几拍收敛到末态——协调器在许可保持时持续 follow 末点采样
        for (double tS = 0; tS <= 23; tS += KinematicDrive.DT_S) {
            ShowTrajectory.State s = traj.sampleAt(Math.min(tS, 20));
            d.follow(s.xM, s.yM, s.headingRad);
            if (tS <= 20) {
                maxLag = Math.max(maxLag, Math.hypot(s.xM - d.poseXM(), s.yM - d.poseYM()));
            }
        }
        assertTrue("跟踪滞后有界(实测 " + maxLag + "m)", maxLag < 0.5);
        assertEquals("末位姿≈路径终点", 3, d.poseXM(), 0.05);
        assertEquals(2, d.poseYM(), 0.05);
    }
}
