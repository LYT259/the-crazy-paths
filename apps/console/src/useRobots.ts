/**
 * useRobots —— console 的机器人连接层：经 nt-link 连接**活动机队**（§机器管理 2026-08-27）。
 *  - 连接是显式动作:enabled 集合内的机才建 NT 连接,其余保持离线（初始 0 在线）
 *  - 每台独立目标:模拟器(127.0.0.1)或真机(自填 host,NT4 端口默认 5810)
 *  - 维护位姿/健康/轨迹状态,定时器节流刷新到 React（20Hz 位姿流不逐帧 setState）
 */
import { useEffect, useRef, useState } from 'react';
import { createNtLink, type NtLink, type RobotConnection } from '@ghpaths/nt-link';
import {
  simTopology,
  type PoseSample,
  type RobotHardware,
  type RobotHealth,
  type RobotId,
  type ShowClockSample,
} from '@ghpaths/show-protocol';
import { targetAddr, type RobotTarget } from './robotRegistry';

/** 数据流引出（录制等），实现须为稳定引用（存 ref 内部轮换，不进 effect 依赖） */
export interface RobotsTap {
  onPose?: (robot: RobotId, pose: PoseSample) => void;
  onHealth?: (robot: RobotId, health: RobotHealth) => void;
  onMech?: (robot: RobotId, sample: { channel: import('@ghpaths/show-protocol').MechChannel; value: number }) => void;
  onComponentPoses?: (robot: RobotId, poses: import('@ghpaths/show-protocol').MechComponentPose[]) => void;
  onHardware?: (robot: RobotId, hw: RobotHardware) => void;
}

export interface RobotState {
  robot: RobotId;
  connected: boolean;
  /** 最近 1s 内有位姿（比 connected 更强的"活着"判据） */
  live: boolean;
  pose: PoseSample | null;
  health: RobotHealth | null;
  trail: Array<{ x: number; y: number }>;
  /** NT 往返延迟毫秒（-1 = 未知;§10.6-5） */
  rttMs: number;
  /** 硬件画像（§10.15;null = 未上报） */
  hardware: RobotHardware | null;
  /** 会话内是否已发起连接（enabled） */
  linked: boolean;
}

/** UI 会用到的演出命令子集（完整语义见 show-protocol 的 ShowCommand） */
export type UiCommand =
  | { kind: 'stop' }
  | { kind: 'resume' }
  | { kind: 'arm'; showId: string; segmentId: number; path?: unknown }
  | { kind: 'start'; showId: string; tStartShowUs: number };

const TRAIL_LIMIT = 240; // 20Hz × 12s

interface Entry {
  conn: RobotConnection | null;
  addr: string | null;
  connected: boolean;
  lastPoseMs: number;
  pose: PoseSample | null;
  health: RobotHealth | null;
  trail: Array<{ x: number; y: number }>;
  rttMs: number;
  hardware: RobotHardware | null;
}

function blankEntry(): Entry {
  return { conn: null, addr: null, connected: false, lastPoseMs: 0, pose: null, health: null, trail: [], rttMs: -1, hardware: null };
}

export function useRobots(
  opts: {
    /** 活动机队（升序） */
    teams: RobotId[];
    /** 每台连接目标;缺省 = 模拟器 */
    targets: Record<number, RobotTarget>;
    /** 已发起连接的机（会话态;不在此列的保持离线） */
    enabled: RobotId[];
    tap?: RobotsTap;
  },
): {
  robots: RobotState[];
  sendCommand: (robot: RobotId, cmd: UiCommand) => void;
  publishClock: (sample: ShowClockSample) => void;
  publishLadder: (scale: number) => void;
} {
  const { teams, targets, enabled } = opts;
  // publishClock 每次 render 都是稳定引用（只读 refs），可安全传入其它 hook
  const tapRef = useRef<RobotsTap | undefined>(opts.tap);
  tapRef.current = opts.tap;

  const linkRef = useRef<NtLink | null>(null);
  const entriesRef = useRef(new Map<RobotId, Entry>());

  const [robots, setRobots] = useState<RobotState[]>(() =>
    teams.map((robot) => ({ robot, connected: false, live: false, pose: null, health: null, trail: [], rttMs: -1, hardware: null, linked: false })),
  );

  // link 生命周期:仅挂载建/卸载销毁(不随 teams/enabled 变化重启全量连接)
  useEffect(() => {
    const link = createNtLink();
    linkRef.current = link;
    return () => {
      link.closeAll();
      linkRef.current = null;
      for (const entry of entriesRef.current.values()) {
        entry.conn = null;
        entry.addr = null;
      }
    };
  }, []);

  // 连接编排:进入 enabled 且地址就绪 → 建连;退出 enabled / 移出机队 → 断开。
  // 逐台对账——已连且地址未变的连接保持不动(增删一台不扰动其余)
  useEffect(() => {
    const link = linkRef.current;
    if (!link) return;

    const wanted = new Set(teams);
    const enabledSet = new Set(enabled);

    // 移出机队的:断开并清状态
    for (const [team, entry] of entriesRef.current) {
      if (!wanted.has(team)) {
        entry.conn?.close();
        entriesRef.current.delete(team);
      }
    }

    for (const team of teams) {
      let entry = entriesRef.current.get(team);
      if (!entry) {
        entry = blankEntry();
        entriesRef.current.set(team, entry);
      }
      const addr = targetAddr(team, targets[team]);
      const shouldConn = enabledSet.has(team);
      if (!shouldConn) {
        if (entry.conn) {
          entry.conn.close();
          entry.conn = null;
          entry.addr = null;
          entry.connected = false;
          entry.lastPoseMs = 0;
        }
        continue;
      }
      // 已连且地址未变 → 保持
      if (entry.conn && entry.addr === addr) continue;
      // 首连或目标切换:重建
      entry.conn?.close();
      entry.addr = addr;
      // openRobot 同步返回连接对象:回调立即挂载,不因首连超时而丢失
      // （先开 UI 后开 sim 的场景,画布在 sim 起来后自动点亮）
      const conn = link.openRobot(team, addr);
      entry.conn = conn;
      entry.connected = false;
      conn.onStatus((s) => {
        entry.connected = s === 'connected';
      });
      conn.onPose((p) => {
        entry.pose = p;
        entry.lastPoseMs = performance.now();
        entry.trail.push({ x: p.xM, y: p.yM });
        if (entry.trail.length > TRAIL_LIMIT) entry.trail.shift();
        tapRef.current?.onPose?.(team, p);
      });
      conn.onHealth((h) => {
        entry.health = h;
        tapRef.current?.onHealth?.(team, h);
      });
      conn.onMech((s) => {
        tapRef.current?.onMech?.(team, s);
      });
      conn.onComponentPoses((poses) => {
        tapRef.current?.onComponentPoses?.(team, poses);
      });
      conn.onHardware((hw) => {
        const e2 = entriesRef.current.get(team);
        if (e2) e2.hardware = hw;
        tapRef.current?.onHardware?.(team, hw);
      });
      void conn.connect().catch(() => {
        // 首连等待超时:内部自动重连,状态回调稍后点亮
      });
    }
    // targets 以地址串为依赖:引用变化但地址不变时不重连
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teams.join(','), enabled.join(','), JSON.stringify(teams.map((t) => targetAddr(t, targets[t])))]);

  useEffect(() => {
    const flush = () => {
      const now = performance.now();
      const enabledSet = new Set(enabled);
      setRobots(
        [...teams].sort((a, b) => a - b).map((team) => {
          const e = entriesRef.current.get(team);
          return {
            robot: team,
            connected: e?.conn?.connected === true,
            live: e !== undefined && e.lastPoseMs > 0 && now - e.lastPoseMs < 1000,
            pose: e?.pose ?? null,
            health: e?.health ?? null,
            trail: e?.trail ?? [],
            rttMs: e?.conn?.rttMs ?? -1,
            hardware: e?.hardware ?? null,
            linked: enabledSet.has(team),
          };
        }),
      );
    };
    const timer = setInterval(flush, 100);
    return () => clearInterval(timer);
  }, [teams, enabled]);

  const sendCommand = (robot: RobotId, cmd: UiCommand): void => {
    const entry = entriesRef.current.get(robot);
    entry?.conn?.sendCommand(cmd);
  };

  /** 向已连接机器人广播演出时钟样本（拓扑 B:逐机发布到各自 NT4 服务端）。
   *  引用稳定（useCallback 语义,只读 refs）——时钟发布器的 effect 依赖它。 */
  const publishClockRef = useRef<(sample: ShowClockSample) => void>((sample: ShowClockSample) => {
    for (const entry of entriesRef.current.values()) {
      entry.conn?.publishClock(sample);
    }
  });
  /** 广播安全阶梯限幅系数（§10.21;与时钟同拓扑,引用稳定） */
  const publishLadderRef = useRef<(scale: number) => void>((scale: number) => {
    for (const entry of entriesRef.current.values()) {
      entry.conn?.publishLadder(scale);
    }
  });
  return { robots, sendCommand, publishClock: publishClockRef.current, publishLadder: publishLadderRef.current };
}
