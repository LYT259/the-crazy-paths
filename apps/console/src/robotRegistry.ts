/**
 * robotRegistry —— 活动机队与连接目标（§机器管理 2026-08-27 用户指令）。
 *  - 活动集：默认仅 1 台,用户在机器管理区手动增删,上限 simTopology.count（9）
 *  - 连接目标：每台独立选 模拟器(127.0.0.1) 或 真机(自填 IP,NT4 端口默认 5810)
 *  - 持久化 localStorage;「已连接」与否是会话态(useRobots enabled),初始一律离线
 */
import { simTopology, type RobotId } from '@ghpaths/show-protocol';

export type RobotTarget = { kind: 'sim' } | { kind: 'real'; host: string; port: number };

const ACTIVE_KEY = 'ghpaths.robots.active';
const TARGET_KEY = 'ghpaths.robots.targets';

export const MAX_ROBOTS = simTopology.count;

/** 活动机队（升序去重;坏数据 → 默认 [9001]） */
export function loadActive(): RobotId[] {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    if (!raw) return [simTopology.teams()[0]!];
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v) || v.length === 0) return [simTopology.teams()[0]!];
    // 2026-08-29:机队不再限 sim 号段(9001~9009)——任意合法队号(如真机 11019)照收,
    // 仅做整数/范围/去重/上限校验;sim 号段以外的机器由 targets 指定真机地址
    const valid = [...new Set<number>(
      (v as unknown[]).filter((t): t is number => typeof t === 'number' && Number.isInteger(t) && t >= 1 && t <= 99999),
    )].sort((a, b) => a - b).slice(0, MAX_ROBOTS);
    return valid.length > 0 ? valid : [simTopology.teams()[0]!];
  } catch {
    return [simTopology.teams()[0]!];
  }
}

export function saveActive(list: RobotId[]): void {
  try {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify(list));
  } catch { /* 配额满静默 */ }
}

export function loadTargets(): Record<number, RobotTarget> {
  try {
    const raw = localStorage.getItem(TARGET_KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<number, RobotTarget> = {};
    for (const [k, tv] of Object.entries(v)) {
      const team = Number(k);
      if (!simTopology.teams().includes(team)) continue;
      if ((tv as RobotTarget).kind === 'real' && typeof (tv as { host: string }).host === 'string' && (tv as { host: string }).host) {
        const port = (tv as { port: number }).port;
        out[team] = { kind: 'real', host: (tv as { host: string }).host, port: Number.isFinite(port) && port > 0 ? port : 5810 };
      } else {
        out[team] = { kind: 'sim' };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveTargets(map: Record<number, RobotTarget>): void {
  try {
    localStorage.setItem(TARGET_KEY, JSON.stringify(map));
  } catch { /* 配额满静默 */ }
}

/** 目标 → NT 连接地址（host:port） */
export function targetAddr(team: RobotId, t: RobotTarget | undefined): string {
  if (t?.kind === 'real') return `${t.host}:${t.port}`;
  return simTopology.wsUrl(team).replace('ws://', '');
}
