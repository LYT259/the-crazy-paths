/**
 * pathExport —— 路径导出 writers（§10.17 / ADR-0018）。
 * 把 GHPaths 演出路径导出为 Choreo .traj / PathPlanner .path / .ghostauto 格式。
 *
 * 语义降级（诚实边界,导出对话框明示）:GHPaths 特有的演出时钟倍率/hold 停顿/
 * 事件卡点/多机段落在目标格式中不存在——导出的是"几何 + 时间"近似。
 */
import type { RobotShowPath } from '@ghpaths/field-model';
import { poseOnPathAt } from '@ghpaths/field-model';

/** Choreo .traj:时间采样轨迹 JSON */
export function toChoreoTraj(path: RobotShowPath, sampleHz = 20): string {
  const wps = path.waypoints;
  const t0 = wps[0]?.tShowUs ?? 0;
  const t1 = wps[wps.length - 1]?.tShowUs ?? 0;
  const samples = [];
  const stepUs = 1e6 / sampleHz;
  for (let t = t0; t <= t1; t += stepUs) {
    const p = poseOnPathAt(path, t);
    if (p) {
      samples.push({
        timestamp: Number(((t - t0) / 1e6).toFixed(4)),
        x: Number(p.x.toFixed(4)),
        y: Number(p.y.toFixed(4)),
        heading: Number(p.heading.toFixed(6)),
      });
    }
  }
  return JSON.stringify({
    name: `ghpaths-${path.robot}`,
    version: 'v1',
    samples,
  }, null, 2);
}

/** PathPlanner .path:路点 + 全局约束 */
export function toPathPlannerPath(path: RobotShowPath): string {
  const wps: Array<{ anchor: number[]; heading: number; prevControl?: null; nextControl?: null }> = path.waypoints.map((wp, i) => ({
    anchor: [Number(wp.xM.toFixed(4)), Number(wp.yM.toFixed(4))],
    heading: Number(wp.headingRad.toFixed(6)),
    ...(i === 0 ? { prevControl: null } : {}),
    ...(i === wps.length - 1 ? { nextControl: null } : {}),
  }));
  return JSON.stringify({
    version: '2026.1.2',
    wayPoints: wps,
    globalConstraints: {
      maxVelocity: 1.5,
      maxAcceleration: 1.0,
      maxAngularVelocity: 540.0,
      maxAngularAcceleration: 720.0,
    },
    goalEndState: { velocity: 0, rotation: Number((wps[wps.length - 1]?.heading ?? 0).toFixed(6)) },
    reversed: false,
  }, null, 2);
}

/** .ghostauto:采样 + 保险杠几何（103 fork 格式） */
export function toGhostAuto(path: RobotShowPath, sampleHz = 20): string {
  const wps = path.waypoints;
  const t0 = wps[0]?.tShowUs ?? 0;
  const t1 = wps[wps.length - 1]?.tShowUs ?? 0;
  const samples = [];
  const stepUs = 1e6 / sampleHz;
  for (let t = t0; t <= t1; t += stepUs) {
    const p = poseOnPathAt(path, t);
    if (p) {
      samples.push([
        Number(((t - t0) / 1e6).toFixed(4)),
        Number(p.x.toFixed(4)),
        Number(p.y.toFixed(4)),
        Number(p.heading.toFixed(6)),
      ]);
    }
  }
  return JSON.stringify({
    robot: path.robot,
    bumper: { front: 0.45, back: 0.45, sides: 0.4 }, // DEFAULT_FOOTPRINT
    samples,
  }, null, 2);
}
