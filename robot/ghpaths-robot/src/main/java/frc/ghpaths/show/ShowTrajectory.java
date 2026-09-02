package frc.ghpaths.show;

import frc.ghpaths.Constants;
import frc.ghpaths.show.ShowCommandReceiver.PathWaypoint;
import frc.ghpaths.show.ShowCommandReceiver.RobotPath;
import java.util.ArrayList;
import java.util.List;

/**
 * 演出轨迹层（robot/README Phase 2）——时间锚点精确 + 运动学硬限的轨迹规划。
 *
 * 设计（2026-08-21,无硬件期实现;PathPlannerLib 的 generateTrajectory 需要真实
 * RobotConfig 底盘参数——没有硬件规格前用它等于伪精确,故自写）：
 *  - 每段（航点 i→i+1）独立梯形速度规划:段长时间预算 ΔT = tShow 锚点差;
 *  - 时间最优梯形 T_opt(vmax,amax,L) > ΔT 时（全速也赶不上锚点）→ 取 T_opt,
 *    该段标记"不可达"（安全优先:减速到限内,落后于演出时钟;上游可从 warnings 上报）;
 *  - T_opt < ΔT（有富余）→ 拉伸 profile 恰好用满 ΔT（巡航降速,精确踩锚点）;
 *  - 采样 sampleAt(tShowS):段内梯形求距离 → 段上线性插值位姿（与 field-model
 *    poseOnPathAt 同式的分段线性几何,速度/加速度来自梯形解析式）。
 *
 * 保证:连续运动、|v|≤MAX_SPEED、|a|≤MAX_ACCEL、锚点可达时精确到达。
 * 多机对齐靠锚点;本类不假设他车。
 */
public final class ShowTrajectory {
    /** 采样状态（世界系;heading 为段方向,与 sim/field-model 一致） */
    public static final class State {
        public final double xM, yM, headingRad, velocityMps, accelMps2;
        State(double x, double y, double h, double v, double a) {
            xM = x; yM = y; headingRad = h; velocityMps = v; accelMps2 = a;
        }
    }

    /** 单段梯形:几何 + 时间预算 + 规划结果 */
    private static final class Segment {
        final PathWaypoint a, b;
        final double lengthM;
        /** 段开始/结束的演出时钟秒（锚点） */
        final double tStartS, tEndS;
        /** 规划后的实际时长（=ΔT 或退化后的 T_opt） */
        final double durationS;
        /** 梯形参数:加速度距离/减速距离/巡航速度（拉伸后） */
        final double cruiseV, accelDist;
        final boolean feasible;
        Segment(PathWaypoint a, PathWaypoint b, double budgetS, boolean feasible,
                double durationS, double cruiseV, double accelDist) {
            this.a = a; this.b = b; this.lengthM = dist(a, b);
            this.tStartS = a.tShowUs / 1e6; this.tEndS = tStartS + durationS;
            this.durationS = durationS; this.cruiseV = cruiseV; this.accelDist = accelDist;
            this.feasible = feasible;
        }
    }

    private final List<Segment> segments;
    private final List<String> warnings;

    private ShowTrajectory(List<Segment> segments, List<String> warnings) {
        this.segments = segments;
        this.warnings = warnings;
    }

    /** 不可达段告警（"段 i 落后锚点 X.Xs"）;空 = 全部锚点可达 */
    public List<String> warnings() {
        return warnings;
    }

    /** 路径总时长（演出时钟秒;含不可达段的超出） */
    public double durationS() {
        return segments.isEmpty() ? 0 : segments.get(segments.size() - 1).tEndS;
    }

    /** 路径起点（就位检查目标） */
    public PathWaypoint startPoint() {
        return segments.get(0).a;
    }

    /**
     * 从 arm 装载的路径构建轨迹。
     * 前后段在锚点处速度不连续（前段末速 0、后段初速 0,演出惯例:航点=停顿/动作点）
     * ——语义与 sim 的分段线性一致,不引入跨段耦合。
     */
    public static ShowTrajectory from(RobotPath path) {
        return from(path, SafetyLadder.MAX_SCALE);
    }

    /** §10.21:vmax/amax × 阶梯限幅系数（P1 5%/P2 25%/P3 100%——机器人端执行硬限幅） */
    public static ShowTrajectory from(RobotPath path, double scale) {
        List<PathWaypoint> wps = path.waypoints;
        if (wps == null || wps.size() < 2) {
            throw new IllegalArgumentException("轨迹至少需要 2 个航点");
        }
        List<String> warnings = new ArrayList<>();
        List<Segment> segs = new ArrayList<>();
        for (int i = 1; i < wps.size(); i++) {
            PathWaypoint a = wps.get(i - 1);
            PathWaypoint b = wps.get(i);
            double budgetS = (b.tShowUs - a.tShowUs) / 1e6;
            double lengthM = dist(a, b);
            segs.add(planSegment(warnings, segs.size(), a, b, budgetS, lengthM, scale));
        }
        return new ShowTrajectory(segs, warnings);
    }

    private static Segment planSegment(List<String> warnings, int idx, PathWaypoint a, PathWaypoint b,
                                       double budgetS, double lengthM, double scale) {
        final double vmax = Constants.MAX_SPEED_MPS * scale;
        final double amax = Constants.MAX_ACCEL_MPSS * scale;
        if (budgetS <= 0) {
            throw new IllegalArgumentException("航点时间必须严格递增（段 " + idx + "）");
        }
        // 时间最优梯形（三角/梯形）:加速距离 d = v²/(2a);三角时 d=L/2,v=√(L·a)
        double tOpt = timeOptimal(vmax, amax, lengthM);
        boolean feasible = tOpt <= budgetS + 1e-9;
        double durationS = feasible ? budgetS : tOpt;
        if (!feasible) {
            warnings.add(String.format("段 %d 落后锚点 %.2fs（%.2fm 需 %.2fs,预算 %.2fs;已安全降速）",
                idx, tOpt - budgetS, lengthM, tOpt, budgetS));
        }
        double v = solveCruise(amax, lengthM, durationS, vmax);
        double accelDist = v * v / (2 * amax);
        return new Segment(a, b, budgetS, feasible, durationS, v, accelDist);
    }

    /** 时间最优梯形总时长 */
    private static double timeOptimal(double vmax, double amax, double length) {
        double triangleV = Math.sqrt(length * amax); // 三角峰值
        if (triangleV <= vmax) {
            return 2 * triangleV / amax; // 纯三角
        }
        double accelDist = vmax * vmax / (2 * amax);
        return 2 * vmax / amax + (length - 2 * accelDist) / vmax;
    }

    /** 给定时长与长度解巡航速度（v∈(0, min(vmax,三角峰值)];二分——时长随 v 单调减）。
     *  上界钳到三角峰值:保证 v²/2a ≤ L/2,采样侧梯形分支始终自洽 */
    private static double solveCruise(double amax, double length, double duration, double vmax) {
        double lo = 0, hi = Math.min(vmax, Math.sqrt(length * amax));
        for (int i = 0; i < 60; i++) {
            double mid = (lo + hi) / 2;
            double t = timeWithCruise(amax, length, mid);
            if (t < duration) hi = mid; // 太快 → 降巡航
            else lo = mid;
        }
        return (lo + hi) / 2;
    }

    /** 指定巡航速度下走完 length 的总时长 */
    private static double timeWithCruise(double amax, double length, double v) {
        if (v <= 0) return Double.POSITIVE_INFINITY;
        double accelDist = v * v / (2 * amax);
        if (2 * accelDist >= length) {
            // 三角:峰值 v' = √(L·a)（≤v）,时长 = 2v'/a
            double peak = Math.sqrt(length * amax);
            return 2 * peak / amax;
        }
        return 2 * v / amax + (length - 2 * accelDist) / v;
    }

    /** 演出时钟 tS 采样;首段前 → 起点静止;末段后 → 末点静止 */
    public State sampleAt(double tS) {
        if (tS <= segments.get(0).tStartS) {
            PathWaypoint a = segments.get(0).a;
            return new State(a.xM, a.yM, headingOf(segments.get(0)), 0, 0);
        }
        for (Segment s : segments) {
            if (tS < s.tEndS) {
                double t = tS - s.tStartS; // 段内时间
                double amax = Constants.MAX_ACCEL_MPSS;
                double tAcc = s.cruiseV / amax;
                double dist, vel, acc;
                if (t < tAcc) {                                          // 加速段
                    dist = 0.5 * amax * t * t;
                    vel = amax * t;
                    acc = amax;
                } else if (t < s.durationS - tAcc) {                     // 巡航段
                    dist = s.accelDist + s.cruiseV * (t - tAcc);
                    vel = s.cruiseV;
                    acc = 0;
                } else {                                                 // 减速段
                    double td = Math.max(0, s.durationS - t);
                    dist = s.lengthM - 0.5 * amax * td * td;
                    vel = amax * td;
                    acc = -amax;
                }
                double f = s.lengthM > 0 ? Math.max(0, Math.min(1, dist / s.lengthM)) : 1;
                return new State(
                    s.a.xM + (s.b.xM - s.a.xM) * f,
                    s.a.yM + (s.b.yM - s.a.yM) * f,
                    headingOf(s), vel, acc);
            }
        }
        PathWaypoint last = segments.get(segments.size() - 1).b;
        return new State(last.xM, last.yM, last.headingRad, 0, 0);
    }

    /** 就位检查:当前位姿到路径起点的距离（米） */
    public double distanceToStart(double xM, double yM) {
        PathWaypoint s = startPoint();
        return Math.hypot(xM - s.xM, yM - s.yM);
    }

    private static double headingOf(Segment s) {
        return Math.atan2(s.b.yM - s.a.yM, s.b.xM - s.a.xM);
    }

    private static double dist(PathWaypoint a, PathWaypoint b) {
        return Math.hypot(b.xM - a.xM, b.yM - a.yM);
    }
}
