/**
 * useReplay —— 演出日志回放：解析 JSONL，按录制时间轴驱动画布。
 * 播放推进用 rAF（暂停即停帧）；位姿查找为二分（每台机器人独立时间线）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RobotId, ShowLogRecord } from '@ghpaths/show-protocol';
import { minSeparationFromPositions } from '@ghpaths/field-model';

export interface ReplayPose {
  tRecMs: number;
  tShowUs: number;
  xM: number;
  yM: number;
  headingRad: number;
}

export interface ReplayData {
  meta: Extract<ShowLogRecord, { type: 'meta' }> | null;
  teams: RobotId[];
  poses: Map<RobotId, ReplayPose[]>;
  /** 机构遥测（§8.2 录制;robot → channel → 样本） */
  mech: Map<RobotId, Map<string, Array<{ tRecMs: number; v: number }>>>;
  events: Array<{ tRecMs: number; event: string }>;
  durationMs: number;
  stats: ReplayStats;
}

export interface ReplayStats {
  minSeparationM: number;
  minSeparationAtMs: number;
  minBatteryVolts: number;
  minBatteryTeam: RobotId;
  /** 间距低于阈值的时段（秒数组 [start, end]） */
  separationBreaches: Array<[number, number]>;
}

export type ReplaySpeed = 0.5 | 1 | 2 | 4;

export interface ReplayNote {
  tRecMs: number;
  tShowUs: number;
  text: string;
}

export interface ReplayControl {
  data: ReplayData | null;
  /** 排练打点笔记（§10.7-2;回放可见） */
  notes: ReplayNote[];
  /** 对比场（叠加对照的第二份录像;同光标采样） */
  compare: ReplayData | null;
  compareError: string | null;
  loadCompareText: (text: string) => void;
  clearCompare: () => void;
  parseError: string | null;
  cursorMs: number;
  playing: boolean;
  /** 播放倍速（0.5/1/2/4;变速即时生效） */
  speed: ReplaySpeed;
  setSpeed: (s: ReplaySpeed) => void;
  /** 逐帧步进（±ms;自动暂停并钳制边界） */
  stepBy: (deltaMs: number) => void;
  loadText: (text: string) => void;
  close: () => void;
  seek: (ms: number) => void;
  setPlaying: (playing: boolean) => void;
  /** 当前时刻各机器人的位姿（最近的 ≤cursor 样本） */
  posesAtCursor: Map<RobotId, ReplayPose>;
  /** 光标前 5s 的轨迹窗（回放渲染用） */
  trailsAtCursor: Map<RobotId, Array<{ x: number; y: number }>>;
  tShowAtCursor: number;
  /** 对比场同光标位姿（叠加渲染） */
  comparePosesAtCursor: Map<RobotId, ReplayPose>;
  /** 回放机构遥测序列（robot → channel → 样本;全时段） */
  mechSeries: (robot: RobotId, channel: string) => Array<{ tRecMs: number; v: number }>;
}

function parseLog(text: string): { data: ReplayData | null; error: string | null; notes: ReplayNote[] } {
  const poses = new Map<RobotId, ReplayPose[]>();
  const mech = new Map<RobotId, Map<string, Array<{ tRecMs: number; v: number }>>>();
  const events: Array<{ tRecMs: number; event: string }> = [];
  const notesOut: ReplayNote[] = [];
  let meta: ReplayData['meta'] = null;
  let durationMs = 0;
  let lines = 0;
  let minBatt = Number.POSITIVE_INFINITY;
  let minBattTeam: RobotId = 0;
  for (const line of text.split('\n')) {
    const s = line.trim();
    if (s === '') continue;
    lines++;
    let rec: ShowLogRecord;
    try {
      rec = JSON.parse(s) as ShowLogRecord;
    } catch {
      continue; // 容忍个别坏行
    }
    if (rec.type === 'meta') meta = rec;
    else if (rec.type === 'pose') {
      // 结构校验：缺字段/非有限值的行按坏行处理（防幽灵机位与 NaN 变换）
      if (!Number.isFinite(rec.tRecMs) || !Number.isFinite(rec.tShowUs) ||
          !Number.isFinite(rec.xM) || !Number.isFinite(rec.yM) ||
          !Number.isFinite(rec.headingRad) || !Number.isInteger(rec.robot)) continue;
      const arr = poses.get(rec.robot) ?? [];
      arr.push({ tRecMs: rec.tRecMs, tShowUs: rec.tShowUs, xM: rec.xM, yM: rec.yM, headingRad: rec.headingRad });
      poses.set(rec.robot, arr);
      durationMs = Math.max(durationMs, rec.tRecMs);
    } else if (rec.type === 'note') {
      if (typeof rec.text === 'string' && rec.text.trim()) {
        notesOut.push({ tRecMs: rec.tRecMs, tShowUs: rec.tShowUs, text: rec.text.trim() });
      }
    } else if (rec.type === 'mech') {
      if (!Number.isFinite(rec.value)) continue;
      let byCh = mech.get(rec.robot);
      if (!byCh) { byCh = new Map(); mech.set(rec.robot, byCh); }
      const arr = byCh.get(rec.channel) ?? [];
      arr.push({ tRecMs: rec.tRecMs, v: rec.value });
      byCh.set(rec.channel, arr);
    } else if (rec.type === 'show') {
      events.push({ tRecMs: rec.tRecMs, event: rec.event });
      durationMs = Math.max(durationMs, rec.tRecMs);
    } else if (rec.type === 'ds') {
      if (rec.linked && Number.isFinite(rec.batteryVolts)) {
        if (rec.batteryVolts < minBatt) { minBatt = rec.batteryVolts; minBattTeam = rec.team; }
      }
    }
  }
  if (lines === 0) return { data: null, error: '空文件', notes: [] };
  if (poses.size === 0) return { data: null, error: '无位姿数据', notes: [] };
  // 时间轴归一化：tRecMs 是录制端绝对单调钟（performance.now），平移到 0 起
  let minT = Number.POSITIVE_INFINITY;
  for (const arr of poses.values()) {
    if (arr.length > 0) minT = Math.min(minT, arr[0]!.tRecMs);
  }
  for (const ev of events) minT = Math.min(minT, ev.tRecMs);
  if (Number.isFinite(minT) && minT > 0) {
    for (const arr of poses.values()) {
      for (const p of arr) p.tRecMs -= minT;
    }
    for (const byCh of mech.values()) {
      for (const arr of byCh.values()) {
        for (const m of arr) m.tRecMs -= minT;
      }
    }
    for (const ev of events) ev.tRecMs -= minT;
    durationMs -= minT;
  }
  // 统计:按 100ms 采样全时间轴,全对最小间距 + 电池最低值
  const allTeams = [...poses.keys()];
  const timestamps: number[] = [];
  // 用第一条路径的时间戳做基准（各机时间近似对齐——录制时间轴一致）
  const firstPath = poses.get(allTeams[0]!) ?? [];
  for (let i = 0; i < firstPath.length; i += 2) {
    timestamps.push(firstPath[i]!.tRecMs);
  }
  let minSep = Number.POSITIVE_INFINITY;
  let minSepAt = 0;
  const breaches: Array<[number, number]> = [];
  let inBreach = false;
  for (const t of timestamps) {
    const positions = new Map<number, { x: number; y: number }>();
    for (const team of allTeams) {
      const p = poseAt(poses.get(team) ?? [], t);
      if (p) positions.set(team, { x: p.xM, y: p.yM });
    }
    const d = minSeparationFromPositions(positions);
    if (d < minSep) { minSep = d; minSepAt = t; }
    if (d < 1.05 && !inBreach) { inBreach = true; breaches.push([t / 1000, t / 1000]); }
    else if (d >= 1.05 && inBreach) {
      inBreach = false;
      breaches[breaches.length - 1]![1] = t / 1000;
    }
  }

  const stats: ReplayStats = {
    minSeparationM: Number.isFinite(minSep) ? minSep : 0,
    minSeparationAtMs: minSepAt,
    minBatteryVolts: Number.isFinite(minBatt) ? minBatt : 0,
    minBatteryTeam: minBattTeam,
    separationBreaches: breaches,
  };

  return {
    data: { meta, teams: allTeams, poses, mech, events, durationMs, stats },
    error: null,
    notes: notesOut,
  };
}

function poseAt(samples: ReplayPose[], tMs: number): ReplayPose | null {
  if (samples.length === 0) return null;
  // 二分：最后一个 tRecMs ≤ tMs 的样本；tMs 早于首个样本 → 取首样本（光标 0 显示就位状态）
  let lo = 0;
  let hi = samples.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid]!.tRecMs <= tMs) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return samples[ans >= 0 ? ans : 0]!;
}

export function useReplay(): ReplayControl {
  const [data, setData] = useState<ReplayData | null>(null);
  const [notes, setNotes] = useState<ReplayNote[]>([]);
  const [compare, setCompare] = useState<ReplayData | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [cursorMs, setCursorMs] = useState(0);
  const [playing, setPlayingState] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(1);
  const cursorRef = useRef(0);
  const dataRef = useRef<ReplayData | null>(null);
  dataRef.current = data;
  const speedRef = useRef<ReplaySpeed>(1);
  speedRef.current = speed;

  const seek = useCallback((ms: number): void => {
    const d = dataRef.current;
    const clamped = Math.max(0, Math.min(ms, d?.durationMs ?? 0));
    cursorRef.current = clamped;
    setCursorMs(clamped);
  }, []);

  // rAF 播放推进
  useEffect(() => {
    if (!playing || !data) return;
    let raf = 0;
    let last = performance.now();
    const tick = (): void => {
      const now = performance.now();
      // 单帧步进钳制 ≤250ms（墙钟）：后台标签回前台不吞掉整段时间;倍速只放大回放推进
      cursorRef.current += Math.min(now - last, 250) * speedRef.current;
      last = now;
      if (cursorRef.current >= data.durationMs) {
        cursorRef.current = data.durationMs;
        setCursorMs(data.durationMs);
        setPlayingState(false);
        return;
      }
      setCursorMs(cursorRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, data]);

  const loadText = useCallback(
    (text: string): void => {
      const { data: d, error, notes: n } = parseLog(text);
      setParseError(error);
      setNotes(n);
      setData(d);
      cursorRef.current = 0;
      setCursorMs(0);
      setPlayingState(false);
    },
    [],
  );

  const close = useCallback((): void => {
    setData(null);
    setCompare(null);
    setCompareError(null);
    setParseError(null);
    setPlayingState(false);
  }, []);

  const loadCompareText = useCallback((text: string): void => {
    const { data: d, error } = parseLog(text);
    setCompareError(error ?? (d ? null : '对比文件无有效数据'));
    setCompare(d);
  }, []);

  const clearCompare = useCallback((): void => {
    setCompare(null);
    setCompareError(null);
  }, []);

  const stepBy = useCallback((deltaMs: number): void => {
    setPlayingState(false);
    const d = dataRef.current;
    const next = Math.max(0, Math.min(cursorRef.current + deltaMs, d?.durationMs ?? 0));
    cursorRef.current = next;
    setCursorMs(next);
  }, []);

  const setPlaying = useCallback((p: boolean): void => {
    const d = dataRef.current;
    if (p && d && cursorRef.current >= d.durationMs) {
      cursorRef.current = 0; // 播放到头后再按播放 → 从头
      setCursorMs(0);
    }
    setPlayingState(p);
  }, []);

  const posesAtCursor = new Map<RobotId, ReplayPose>();
  const trailsAtCursor = new Map<RobotId, Array<{ x: number; y: number }>>();
  let tShowAtCursor = 0;
  if (data) {
    for (const [robot, samples] of data.poses) {
      const p = poseAt(samples, cursorMs);
      if (p) {
        posesAtCursor.set(robot, p);
        tShowAtCursor = Math.max(tShowAtCursor, p.tShowUs);
      }
      // 轨迹窗：先二分定位光标下标，再回溯 ≤240 条（5s 窗，隔点采样 ≤120 点）
      let lo2 = 0;
      let hi2 = samples.length - 1;
      let idx = -1;
      while (lo2 <= hi2) {
        const mid = (lo2 + hi2) >> 1;
        if (samples[mid]!.tRecMs <= cursorMs) {
          idx = mid;
          lo2 = mid + 1;
        } else {
          hi2 = mid - 1;
        }
      }
      const trail: Array<{ x: number; y: number }> = [];
      for (let i = idx; i >= 0 && i > idx - 240; i -= 2) {
        const s = samples[i]!;
        if (s.tRecMs < cursorMs - 5000) break;
        trail.push({ x: s.xM, y: s.yM });
        if (trail.length >= 120) break;
      }
      if (trail.length > 0) trailsAtCursor.set(robot, trail.reverse());
    }
  }

  // 对比场同光标位姿（各自时长内取最近样本,超出时长则钳在末态）
  const comparePosesAtCursor = new Map<RobotId, ReplayPose>();
  if (compare) {
    const t = Math.min(cursorMs, compare.durationMs);
    for (const [robot, samples] of compare.poses) {
      const p = poseAt(samples, t);
      if (p) comparePosesAtCursor.set(robot, p);
    }
  }

  const mechSeries = useCallback((robot: RobotId, channel: string): Array<{ tRecMs: number; v: number }> => {
    return data?.mech.get(robot)?.get(channel) ?? [];
  }, [data]);

  return { data, notes, compare, compareError, loadCompareText, clearCompare, parseError, mechSeries, cursorMs, playing, speed, setSpeed, stepBy, loadText, close, seek, setPlaying, posesAtCursor, trailsAtCursor, tShowAtCursor, comparePosesAtCursor };
}
