/**
 * usePathEditor —— 多机路径编辑器状态（Phase 3 第一块：编辑画布与数据模型闭环）。
 *
 * 编辑模型：
 *  - 选中机器人（一次编辑一台）;选中航点（可拖动/插入/删除）
 *  - 拖动航点 → 实时更新 field-model 路径;时间由相邻航点等比重分配（简化时间模型,
 *    手动时间轴微调属后续）
 *  - 命名航点间的直线段是轨迹的**编辑视图**;机器人实际轨迹生成（PathPlanner 平滑）
 *    属 Phase 3 后续——编辑器先保证几何正确与碰撞检测
 *
 * 持久化：JSON 下载/加载（Show 格式 = field-model 的 Show,单一来源）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createDemoShow,
  createFormationShow,
  standbyFormation,
  distToObstacle,
  minObstacleClearanceM,
  obbPathsCollide,
  smoothPath,
  type StageObstacle,
  minSeparationM,
  SAFETY_MIN_SEPARATION_M,
  type FormationKind,
  type Show,
  type Waypoint,
} from '@ghpaths/field-model';
import { simTopology, type RobotId } from '@ghpaths/show-protocol';

export interface EditorState {
  show: Show;
  selectedRobot: RobotId;
  selectedWaypoint: number | null;
  /** 编辑过程中的最小间距违规（相邻对列表,实时碰撞检测） */
  violations: Array<{ a: RobotId; b: RobotId; minSepM: number }>;
  /** 静态障碍（§9.3 舞台布景;碰撞检测联动） */
  obstacles: StageObstacle[];
  /** 路径 vs 障碍的违规（距障碍 < 足迹外接圆半径） */
  obstacleViolations: Array<{ robot: RobotId; obstacle: string; clearanceM: number }>;
}

export interface PathEditor extends EditorState {
  selectRobot: (robot: RobotId) => void;
  selectWaypoint: (index: number | null) => void;
  /** 画布拖动：把选中机器人的选中航点移到世界坐标（保留时间戳） */
  moveWaypoint: (xM: number, yM: number) => void;
  /** 在段 t∈[0,1) 处插入航点（时间线性内插） */
  insertWaypoint: (afterIndex: number) => void;
  deleteWaypoint: (index: number) => void;
  /** 时间轴编辑：直接设置航点的 tShowUs（调用方保证单调性钳制） */
  updateWaypointTime: (robot: RobotId, index: number, tShowUs: number) => void;
  /** 停姿朝向编辑（首末航点的 headingRad——就位/结束停姿,机器人侧消费） */
  updateWaypointHeading: (robot: RobotId, index: number, headingRad: number) => void;
  /** 航点事件设置（§9.2 到达触发:炮塔/停顿;null = 清除） */
  setWaypointEvent: (robot: RobotId, index: number, event: import('@ghpaths/field-model').WaypointEvent | null) => void;
  /** 拖动结束（画布/时间轴 pointerup 调用——用于快照合并;连续拖动只记一次历史） */
  endDrag: () => void;
  /** 撤销/重做（Show 快照历史,容量 50;拖动类操作合并为一次） */
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** 应用队形模板（整场替换;入撤销历史;durationS 缩放时长,默认 60） */
  applyFormation: (kind: FormationKind, durationS?: number) => void;
  /** 平滑全部路径（Catmull-Rom 加密;锚点时刻不变,入撤销历史） */
  smoothAll: () => void;
  /** 障碍操作（§9.3:放置=无碰撞处;移除=点击已有障碍） */
  toggleObstacle: (xM: number, yM: number) => void;
  loadDemo: () => void;
  /** 机队增删联动:补新增机的待命车道、剔除移除机的路径(结构性变更,清撤销历史) */
  syncRobots: (teams: RobotId[]) => void;
  exportJson: () => string;
  loadJson: (json: string) => string | null;
}

const HISTORY_CAP = 50;

const AUTOSAVE_KEY = 'ghpaths.show.autosave';

/** 空白初始 Show：每机静止在待命位（standbyFormation 单一来源,sim 出生位同源），
 *  起点=终点、无预绘路径;编排从插入航点、拖拽或队形库开始。 */
function emptyShow(teams: RobotId[]): Show {
  const DUR = 60_000_000;
  return {
    id: 'empty',
    paths: standbyFormation(teams).map((s) => ({
      robot: s.robot,
      waypoints: [
        { xM: s.xM, yM: s.yM, headingRad: s.headingRad, tShowUs: 0 },
        { xM: s.xM, yM: s.yM, headingRad: s.headingRad, tShowUs: DUR },
      ],
    })),
    durationShowUs: DUR,
  };
}

/** 恢复自动保存的编排（无/坏数据 → null,调用方退回空白） */
function loadAutosave(): Show | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Show;
    if (!Array.isArray(v.paths) || v.paths.length === 0) return null;
    for (const p of v.paths) {
      if (!Array.isArray(p.waypoints) || p.waypoints.length < 2) return null;
    }
    return v;
  } catch {
    return null;
  }
}

export function usePathEditor(activeTeams: RobotId[]): PathEditor {
  const initial = useMemo(() => loadAutosave() ?? emptyShow(activeTeams), [activeTeams]);
  const [show, setShow] = useState<Show>(initial);
  const [selectedRobot, setSelectedRobot] = useState<RobotId>(activeTeams[0] ?? simTopology.teams()[0]!);
  const [selectedWaypoint, setSelectedWaypoint] = useState<number | null>(null);
  /** 拖动节流标记 */
  const dirtyRef = useRef(0);
  /** 快照历史（Show 整体快照;undo/redo 需触发重渲,故用 state） */
  const [undoStack, setUndoStack] = useState<Show[]>([]);
  const [redoStack, setRedoStack] = useState<Show[]>([]);
  /** 拖动快照合并:一次拖动（pointerdown→up）只入栈一张快照 */
  const dragOpenRef = useRef(false);

  /** 变更前入栈快照;redo 分支作废（任何新编辑使重做历史失效——线性历史语义） */
  const pushSnapshot = useCallback(
    (prev: Show): void => {
      setUndoStack((s) => [...s.slice(-(HISTORY_CAP - 1)), prev]);
      setRedoStack([]);
    },
    [],
  );

  const [obstacles, setObstacles] = useState<StageObstacle[]>([]);
  const obstacleViolations = useMemo(() => {
    const RADIUS = Math.hypot(0.9, 0.8) / 2; // 足迹外接圆（DEFAULT_FOOTPRINT 硬编码同步）
    const out: Array<{ robot: RobotId; obstacle: string; clearanceM: number }> = [];
    for (const path of show.paths) {
      for (const ob of obstacles) {
        const c = minObstacleClearanceM(path, ob);
        if (c < RADIUS) out.push({ robot: path.robot, obstacle: ob.label ?? ob.id, clearanceM: c });
      }
    }
    return out;
  }, [show, obstacles]);

  const toggleObstacle = useCallback((xM: number, yM: number): void => {
    setObstacles((prev) => {
      const hit = prev.find((o) => distToObstacle(o, xM, yM) === 0);
      if (hit) return prev.filter((o) => o !== hit);
      return [...prev, { id: `ob-${Date.now()}`, xM, yM, widthM: 1, depthM: 1 }];
    });
  }, []);

  const violations = useMemo(() => {
    const out: Array<{ a: RobotId; b: RobotId; minSepM: number }> = [];
    for (let i = 0; i < show.paths.length; i++) {
      for (let j = i + 1; j < show.paths.length; j++) {
        const sep = minSeparationM(show.paths[i]!, show.paths[j]!);
        // OBB-SAT（§10.9 规格）:有向包围盒实际相交 = 确定碰撞,minSep 降为参考值
        if (sep < SAFETY_MIN_SEPARATION_M || obbPathsCollide(show.paths[i]!, show.paths[j]!)) {
          out.push({ a: show.paths[i]!.robot, b: show.paths[j]!.robot, minSepM: sep });
        }
      }
    }
    return out;
  }, [show]);

  // 编辑自动保存（演出配置文件的第一半:路径层;刷新/崩溃不丢编排）
  useEffect(() => {
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(show));
    } catch { /* 配额满:静默——手动导出仍是兜底 */ }
  }, [show]);

  const updatePath = useCallback(
    (robot: RobotId, fn: (wps: Waypoint[]) => Waypoint[]): void => {
      setShow((prev) => ({
        ...prev,
        paths: prev.paths.map((p) => (p.robot === robot ? { ...p, waypoints: fn(p.waypoints) } : p)),
      }));
    },
    [],
  );

  const moveWaypoint = useCallback(
    (xM: number, yM: number): void => {
      if (selectedWaypoint === null) return;
      dirtyRef.current++;
      // 拖动首拍入快照,后续 move 合并（endDrag 关闸）
      if (!dragOpenRef.current) {
        pushSnapshot(show);
        dragOpenRef.current = true;
      }
      const idx = selectedWaypoint;
      updatePath(selectedRobot, (wps) =>
        wps.map((wp, i) => (i === idx ? { ...wp, xM, yM } : wp)),
      );
    },
    [selectedWaypoint, selectedRobot, updatePath, pushSnapshot, show],
  );

  const insertWaypoint = useCallback(
    (afterIndex: number): void => {
      pushSnapshot(show);
      updatePath(selectedRobot, (wps) => {
        if (afterIndex < 0 || afterIndex >= wps.length - 1) return wps;
        const a = wps[afterIndex]!;
        const b = wps[afterIndex + 1]!;
        const mid: Waypoint = {
          xM: (a.xM + b.xM) / 2,
          yM: (a.yM + b.yM) / 2,
          headingRad: a.headingRad,
          tShowUs: Math.round((a.tShowUs + b.tShowUs) / 2),
        };
        return [...wps.slice(0, afterIndex + 1), mid, ...wps.slice(afterIndex + 1)];
      });
      setSelectedWaypoint(afterIndex + 1);
    },
    [selectedRobot, updatePath, pushSnapshot, show],
  );

  const updateWaypointTime = useCallback(
    (robot: RobotId, index: number, tShowUs: number): void => {
      // 时间轴拖动与画布拖动同款合并:首拍入快照
      if (!dragOpenRef.current) {
        pushSnapshot(show);
        dragOpenRef.current = true;
      }
      updatePath(robot, (wps) =>
        wps.map((wp, i) => (i === index ? { ...wp, tShowUs } : wp)),
      );
    },
    [updatePath, pushSnapshot, show],
  );

  const setWaypointEvent = useCallback(
    (robot: RobotId, index: number, event: import('@ghpaths/field-model').WaypointEvent | null): void => {
      pushSnapshot(show);
      updatePath(robot, (wps) =>
        wps.map((wp, i) => (i === index ? { ...wp, event: event ?? undefined } : wp)),
      );
    },
    [updatePath, pushSnapshot, show],
  );

  const updateWaypointHeading = useCallback(
    (robot: RobotId, index: number, headingRad: number): void => {
      if (!dragOpenRef.current) {
        pushSnapshot(show);
        dragOpenRef.current = true;
      }
      updatePath(robot, (wps) =>
        wps.map((wp, i) => (i === index ? { ...wp, headingRad } : wp)),
      );
    },
    [updatePath, pushSnapshot, show],
  );

  const endDrag = useCallback((): void => {
    dragOpenRef.current = false;
  }, []);

  const deleteWaypoint = useCallback(
    (index: number): void => {
      pushSnapshot(show);
      updatePath(selectedRobot, (wps) =>
        wps.length <= 2 ? wps : wps.filter((_, i) => i !== index),
      );
      setSelectedWaypoint(null);
    },
    [selectedRobot, updatePath, pushSnapshot, show],
  );

  const exportJson = useCallback((): string => JSON.stringify(show, null, 2), [show]);

  const loadJson = useCallback((json: string): string | null => {
    try {
      const parsed = JSON.parse(json) as Show;
      if (!Array.isArray(parsed.paths) || parsed.paths.length === 0) return '无路径数据';
      for (const p of parsed.paths) {
        if (!Array.isArray(p.waypoints) || p.waypoints.length < 2) {
          return `机器人 ${p.robot} 航点不足`;
        }
      }
      pushSnapshot(show);
      setShow(parsed);
      setSelectedWaypoint(null);
      return null;
    } catch {
      return 'JSON 解析失败';
    }
  }, [pushSnapshot, show]);

  const smoothAll = useCallback((): void => {
    pushSnapshot(show);
    setShow({
      ...show,
      paths: show.paths.map((p) => smoothPath(p)),
    });
    setSelectedWaypoint(null);
  }, [pushSnapshot, show]);

  const applyFormation = useCallback((kind: FormationKind, durationS = 60): void => {
    pushSnapshot(show);
    let next = createFormationShow(kind, show.paths.map((p) => p.robot));
    if (durationS !== 60) {
      // 时长缩放:波浪(演示)模板硬编码 60s,其余生成器直收 durationS——统一事后缩放兜底
      const k = durationS / 60;
      next = {
        ...next,
        paths: next.paths.map((p) => ({
          ...p,
          waypoints: p.waypoints.map((w) => ({ ...w, tShowUs: Math.round(w.tShowUs * k) })),
        })),
        durationShowUs: Math.round(next.durationShowUs * k),
      };
    }
    setShow(next);
    setSelectedWaypoint(null);
  }, [pushSnapshot, show]);

  const loadDemo = useCallback((): void => {
    const teams = show.paths.map((p) => p.robot);
    if (teams.length > 7) return; // 演示最多 7 机(1.05m 安全车距);入口按钮已禁用,此处兜底
    pushSnapshot(show);
    setShow(createDemoShow(teams));
    setSelectedWaypoint(null);
  }, [pushSnapshot, show]);

  /** 机队增删联动(§机器管理):补新增机待命车道、剔除移除机;结构性变更清历史 */
  const syncRobots = useCallback((teams: RobotId[]): void => {
    setShow((prev) => {
      const kept = prev.paths.filter((p) => teams.includes(p.robot));
      const have = new Set(kept.map((p) => p.robot));
      const added = standbyFormation(teams)
        .filter((s) => !have.has(s.robot))
        .map((s) => ({
          robot: s.robot,
          waypoints: [
            { xM: s.xM, yM: s.yM, headingRad: s.headingRad, tShowUs: 0 },
            { xM: s.xM, yM: s.yM, headingRad: s.headingRad, tShowUs: prev.durationShowUs },
          ],
        }));
      const paths = [...kept, ...added].sort((a, b) => a.robot - b.robot);
      const structChanged = paths.length !== prev.paths.length || paths.some((p, i) => p.robot !== prev.paths[i]?.robot);
      if (!structChanged) return prev;
      setUndoStack([]);
      setRedoStack([]);
      setSelectedWaypoint(null);
      setSelectedRobot((sel) => (teams.includes(sel) ? sel : (teams[0] ?? sel)));
      return { ...prev, paths };
    });
  }, []);

  const undo = useCallback((): void => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const prev = stack[stack.length - 1]!;
      setRedoStack((r) => [...r.slice(-(HISTORY_CAP - 1)), show]);
      setShow(prev);
      setSelectedWaypoint(null);
      return stack.slice(0, -1);
    });
  }, [show]);

  const redo = useCallback((): void => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1]!;
      setUndoStack((s) => [...s.slice(-(HISTORY_CAP - 1)), show]);
      setShow(next);
      setSelectedWaypoint(null);
      return stack.slice(0, -1);
    });
  }, [show]);

  return {
    show,
    selectedRobot,
    selectedWaypoint,
    violations,
    obstacles,
    obstacleViolations,
    toggleObstacle,
    selectRobot: setSelectedRobot,
    selectWaypoint: setSelectedWaypoint,
    moveWaypoint,
    insertWaypoint,
    deleteWaypoint,
    updateWaypointTime,
    updateWaypointHeading,
    setWaypointEvent,
    endDrag,
    undo,
    redo,
    applyFormation,
    smoothAll,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    loadDemo,
    syncRobots,
    exportJson,
    loadJson,
  };
}
