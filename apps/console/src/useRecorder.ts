/**
 * useRecorder —— 演出日志录制（ShowLogRecord v1，JSONL；见 show-protocol）。
 * 内存缓冲 + 手动导出（浏览器环境无文件写入；导出 .jsonl 下载）。
 * 上限保护：超限丢最旧（保存最近 ~30 分钟位姿量级）。
 */
import { useCallback, useRef, useState } from 'react';
import type { RobotHealth, RobotId, PoseSample, ShowLogRecord } from '@ghpaths/show-protocol';

const MAX_LINES = 300_000;

export interface Recorder {
  recording: boolean;
  lineCount: number;
  /** 上一场已导出？（未导出就开新场时，调用方应先救出旧日志） */
  exported: boolean;
  begin: (teams: RobotId[], showId: string | null) => void;
  end: () => void;
  pushPose: (robot: RobotId, pose: PoseSample) => void;
  pushHealth: (robot: RobotId, health: RobotHealth) => void;
  pushMech: (robot: RobotId, channel: string, value: number) => void;
  pushNote: (tShowUs: number, text: string) => void;
  pushDs: (team: RobotId, state: 'disabled' | 'enabled' | 'estopped', linked: boolean, batteryVolts: number) => void;
  pushShowEvent: (event: 'start' | 'hold' | 'resume' | 'stop' | 'ended') => void;
  /** §10.21:安全阶梯变更入演出日志（录制中才落盘;常态走 useLadder 审计环） */
  pushLadder: (level: 'P1' | 'P2' | 'P3', event: 'up' | 'down') => void;
  /** §10.22 诊断包:只读查看日志文本（无副作用） */
  peekText: () => string | null;
  /** 导出 JSONL 文本（调用方负责触发下载） */
  exportText: () => string | null;
}

export function useRecorder(): Recorder {
  const [recording, setRecording] = useState(false);
  const [lineCount, setLineCount] = useState(0);
  const linesRef = useRef<string[]>([]);
  const recordingRef = useRef(false);
  const exportedRef = useRef(true);
  const [exported, setExported] = useState(true);
  // meta 不进环形缓冲（淘汰只丢数据行，导出恒有头）
  const metaLineRef = useRef<string | null>(null);
  // DS 行按内容去重（10Hz 状态广播 × 6 台，只在变化时落盘）
  const lastDsRef = useRef(new Map<RobotId, string>());

  const append = useCallback((line: ShowLogRecord): void => {
    if (!recordingRef.current) return;
    const arr = linesRef.current;
    arr.push(JSON.stringify(line));
    // 分块淘汰（避免每条 splice 搬移 30 万元素）；lineCount 更新节流
    if (arr.length > MAX_LINES + 8192) arr.splice(0, 8192);
    if (arr.length % 64 === 0) setLineCount(arr.length);
  }, []);

  const begin = useCallback((teams: RobotId[], showId: string | null): void => {
    linesRef.current = [];
    lastDsRef.current.clear();
    recordingRef.current = true;
    exportedRef.current = false;
    setExported(false);
    setRecording(true);
    setLineCount(0);
    metaLineRef.current = JSON.stringify({
      type: 'meta', v: 1, recordedAt: new Date().toISOString(), teams, showId,
    });
  }, []);

  const end = useCallback((): void => {
    recordingRef.current = false;
    setRecording(false);
  }, []);

  const pushPose = useCallback(
    (robot: RobotId, pose: PoseSample): void => {
      // 非有限值（NaN 等）落盘会变 null 坐标，直接跳过该样本
      if (!Number.isFinite(pose.tShowUs) || !Number.isFinite(pose.xM) ||
          !Number.isFinite(pose.yM) || !Number.isFinite(pose.headingRad)) return;
      append({
        type: 'pose',
        tRecMs: performance.now(),
        tShowUs: pose.tShowUs,
        robot,
        xM: pose.xM,
        yM: pose.yM,
        headingRad: pose.headingRad,
      });
    },
    [append],
  );

  const pushHealth = useCallback(
    (robot: RobotId, health: RobotHealth): void => {
      append({ type: 'health', tRecMs: performance.now(), robot, health });
    },
    [append],
  );

  const pushNote = useCallback(
    (tShowUs: number, text: string): void => {
      append({ type: 'note', tRecMs: performance.now(), tShowUs, text });
    },
    [append],
  );

  const pushMech = useCallback(
    (robot: RobotId, channel: string, value: number): void => {
      append({ type: 'mech', tRecMs: performance.now(), robot, channel, value });
    },
    [append],
  );

  const pushDs = useCallback(
    (team: RobotId, state: 'disabled' | 'enabled' | 'estopped', linked: boolean, batteryVolts: number): void => {
      const key = `${state}|${linked}|${batteryVolts.toFixed(1)}`;
      if (lastDsRef.current.get(team) === key) return;
      lastDsRef.current.set(team, key);
      append({ type: 'ds', tRecMs: performance.now(), team, state, linked, batteryVolts });
    },
    [append],
  );

  const pushShowEvent = useCallback(
    (event: 'start' | 'hold' | 'resume' | 'stop' | 'ended'): void => {
      append({ type: 'show', tRecMs: performance.now(), event });
    },
    [append],
  );

  const pushLadder = useCallback(
    (level: 'P1' | 'P2' | 'P3', event: 'up' | 'down'): void => {
      append({ type: 'ladder', tRecMs: performance.now(), level, event });
    },
    [append],
  );

  /** 只读查看当前日志文本（§10.22 诊断包用——不置 exported,不动拦截提示语义） */
  const peekText = useCallback((): string | null => {
    if (linesRef.current.length === 0) return null;
    const meta = metaLineRef.current;
    return (meta ? meta + '\n' : '') + linesRef.current.join('\n') + '\n';
  }, []);

  const exportText = useCallback((): string | null => {
    if (linesRef.current.length === 0) return null;
    exportedRef.current = true;
    setExported(true);
    const meta = metaLineRef.current;
    return (meta ? meta + '\n' : '') + linesRef.current.join('\n') + '\n';
  }, []);

  return {
    recording,
    lineCount,
    exported,
    begin,
    end,
    pushPose,
    pushHealth,
    pushMech,
    pushNote,
    pushDs,
    pushShowEvent,
    pushLadder,
    peekText,
    exportText,
  };
}
