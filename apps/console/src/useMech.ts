/**
 * useMech —— 机构遥测聚合（报告 §8.2）：炮塔速度目标/实测 + 电压的实时缓冲
 * 与组件姿态（componentPoses,3D 渲染用）。数据经 useRobots 的 tap 注入。
 * 缓冲环形（60s @10Hz/通道）;5Hz 通知重渲。
 */
import { useCallback, useRef, useState } from 'react';
import type { MechChannel, MechComponentPose, RobotId } from '@ghpaths/show-protocol';

export interface MechPoint {
  tMs: number;
  v: number;
}

const WINDOW_MS = 60_000;
const CAP = 700; // 每通道点数上限（60s × 10Hz + 余量）

export interface MechApi {
  /** 某机器人某通道的窗口内样本 */
  series: (robot: RobotId, channel: MechChannel) => MechPoint[];
  /** 各通道最新值（图例用） */
  latest: (robot: RobotId) => Partial<Record<MechChannel, number>>;
  /** 组件姿态（3D 用;null = 无数据） */
  componentPoses: (robot: RobotId) => MechComponentPose[] | null;
  /** 全机组件姿态快照（3D 视图 prop 用;数据变化时引用更新） */
  componentPosesMap: () => Map<RobotId, MechComponentPose[]>;
  push: (robot: RobotId, sample: { channel: MechChannel; value: number }) => void;
  setComponentPoses: (robot: RobotId, poses: MechComponentPose[]) => void;
  /** 重渲通知计数（图表消费） */
  version: number;
}

export function useMech(): MechApi {
  const bufRef = useRef(new Map<RobotId, Map<MechChannel, MechPoint[]>>());
  const compRef = useRef(new Map<RobotId, MechComponentPose[]>());
  const [version, setVersion] = useState(0);
  const lastFlushRef = useRef(0);

  const flush = useCallback((): void => {
    const now = performance.now();
    if (now - lastFlushRef.current < 200) return;
    lastFlushRef.current = now;
    setVersion((v) => v + 1);
  }, []);

  const push = useCallback((robot: RobotId, sample: { channel: MechChannel; value: number }): void => {
    let byCh = bufRef.current.get(robot);
    if (!byCh) {
      byCh = new Map();
      bufRef.current.set(robot, byCh);
    }
    const arr = byCh.get(sample.channel) ?? [];
    arr.push({ tMs: performance.now(), v: sample.value });
    while (arr.length > CAP || (arr.length > 0 && arr[0]!.tMs < performance.now() - WINDOW_MS)) arr.shift();
    byCh.set(sample.channel, arr);
    flush();
  }, [flush]);

  const setComponentPoses = useCallback((robot: RobotId, poses: MechComponentPose[]): void => {
    compRef.current.set(robot, poses);
    flush();
  }, [flush]);

  const series = useCallback((robot: RobotId, channel: MechChannel): MechPoint[] => {
    return bufRef.current.get(robot)?.get(channel) ?? [];
  }, []);

  const latest = useCallback((robot: RobotId): Partial<Record<MechChannel, number>> => {
    const byCh = bufRef.current.get(robot);
    if (!byCh) return {};
    const out: Partial<Record<MechChannel, number>> = {};
    for (const [ch, arr] of byCh) {
      const last = arr[arr.length - 1];
      if (last) out[ch] = last.v;
    }
    return out;
  }, []);

  const componentPoses = useCallback((robot: RobotId): MechComponentPose[] | null => {
    return compRef.current.get(robot) ?? null;
  }, []);

  const compMapRef = useRef(new Map<RobotId, MechComponentPose[]>());
  const componentPosesMap = useCallback((): Map<RobotId, MechComponentPose[]> => {
    return compMapRef.current;
  }, []);
  // setComponentPoses 同步快照引用（flush 之外立即更新,3D 帧循环读取）
  const setComponentPosesSnap = useCallback((robot: RobotId, poses: MechComponentPose[]): void => {
    compMapRef.current.set(robot, poses);
    setComponentPoses(robot, poses);
  }, [setComponentPoses]);

  return { series, latest, componentPoses, componentPosesMap, push, setComponentPoses: setComponentPosesSnap, version };
}
