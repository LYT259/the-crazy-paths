/**
 * EditorCanvas —— 路径编辑画布（Phase 3 第一块）。
 *
 * 交互：
 *  - 点击航点选中（白描边放大）;拖动移动（pointer capture,画布坐标→世界坐标）
 *  - 段中点显示插入预览点（+）,点击插入
 *  - Delete/Backspace 删除选中航点（首尾航点不可删——路径端点固定）
 *  - 选中机器人 = 当前编辑层;其余图层淡化但可见（全局上下文）
 *  - 碰撞违规对:违规路径段标红(状态色只承担告警语义)
 *
 * 世界→屏幕:y 翻转与 App 画布同约定;米单位,viewBox 与舞台同尺寸。
 */
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_FOOTPRINT, DEFAULT_FIELD_MAP, stageGeofence, type FieldMap, type Show, type StageObstacle, type Waypoint } from '@ghpaths/field-model';
import type { RobotId } from '@ghpaths/show-protocol';
import type { PathEditor } from './usePathEditor';
import { useI18n } from './i18n';
import { FieldBackdrop, FieldGrid } from './FieldBackdrop';
import type { UnitPref } from './unitPref';

/** 预演幽灵机器人（半透明;由 App 按演出时钟采样 poseOnPathAt 喂入） */
export interface PreviewGhost {
  robot: RobotId;
  xM: number;
  yM: number;
  headingRad: number;
}

const RAD2DEG = 180 / Math.PI;

const INSERT_HIT_R = 0.28; // 插入预览点命中半径（米）

export function EditorCanvas({
  editor,
  running,
  map,
  unit = 'm',
  ghosts,
  obstacles = [],
  obstacleMode = false,
  onToggleObstacle,
}: {
  editor: PathEditor;
  running: boolean;
  /** 网格单位（§3c:米/英尺,随 Preferences 切换） */
  unit: UnitPref;
  /** 场地地图（ADR-0008 §8.8）——画布尺寸与底图来自当前地图;缺省内置舞台 */
  map?: FieldMap;
  /** 预演幽灵（仿真预演:App 按演出时钟采样;空 = 不渲染） */
  ghosts?: PreviewGhost[];
  /** 静态障碍列表（§9.3 舞台布景） */
  obstacles?: StageObstacle[];
  /** 障碍编辑模式（点击放置/移除） */
  obstacleMode?: boolean;
  onToggleObstacle?: (xM: number, yM: number) => void;
}): JSX.Element {
  const { S } = useI18n();
  const fieldMap = map ?? DEFAULT_FIELD_MAP;
  const { widthM: w, depthM: d } = fieldMap.sizeM;
  const fence = fieldMap.geofence ?? stageGeofence(fieldMap.sizeM, DEFAULT_FOOTPRINT);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hoverSeg, setHoverSeg] = useState<number | null>(null);
  /** 停姿朝向拖柄（选中机首/末航点;idx = 航点下标） */
  const [headingDrag, setHeadingDrag] = useState<number | null>(null);
  /** 安全走廊可视化（1.05m 间隙圆,§10 碰撞缓解的可视支撑） */
  const [showCorridor, setShowCorridor] = useState(false);

  const selectedPath = editor.show.paths.find((p) => p.robot === editor.selectedRobot);
  const violatingRobots = new Set(
    editor.violations.flatMap((v) => [v.a, v.b]),
  );

  /**
   * 指针 → 世界坐标。必须走 SVG 自身的屏幕变换矩阵：编辑页画布用
   * `position:absolute; inset:0; width/height:100%` 铺满容器，容器宽高比
   * 与 viewBox（12 × 9.2）不一致时 `preserveAspectRatio` 默认 meet 会左右留白，
   * 按 rect 折算会把点/拖的位置整体放大并偏移。
   * 2026-09-18 实测（1100×840 视口）：留白 90px、实际 41.7px/m 而 rect 折算得
   * 56.7px/m——点空白处加航点会落在离指针 ~2 米外。
   */
  const toWorld = (e: React.PointerEvent): { x: number; y: number } => {
    const svg = svgRef.current!;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const u = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: u.x, y: -u.y }; // viewBox y 向下 → 世界 +y 朝观众
  };

  // 键盘删除
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (running || e.defaultPrevented || e.isComposing) return;
      const target = e.target;
      if (target instanceof HTMLElement && (
        target.closest('input, textarea, select') || target.isContentEditable
      )) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && editor.selectedWaypoint !== null) {
        const idx = editor.selectedWaypoint;
        if (idx > 0 && idx < (selectedPath?.waypoints.length ?? 0) - 1) {
          e.preventDefault();
          editor.deleteWaypoint(idx);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, selectedPath, running]);

  const onPointerMove = (e: React.PointerEvent): void => {
    if (headingDrag !== null) {
      // 停姿朝向:柄指向 = 航点 → 指针的世界方向（y 已由 toWorld 翻转）
      const { x, y } = toWorld(e);
      const wp = selectedPath?.waypoints[headingDrag];
      if (wp) {
        editor.updateWaypointHeading(editor.selectedRobot, headingDrag, Math.atan2(y - wp.yM, x - wp.xM));
      }
      return;
    }
    if (!dragging) return;
    const { x, y } = toWorld(e);
    editor.moveWaypoint(x, Math.max(-fence.depthM / 2, Math.min(fence.depthM / 2, y)));
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`${-w / 2} ${-d / 2 - 0.6} ${w} ${d + 1.2}`}
      className="stage"
      onPointerMove={onPointerMove}
      onPointerDown={(e) => {
        if (obstacleMode && onToggleObstacle) {
          const { x, y } = toWorld(e);
          onToggleObstacle(x, y);
        }
      }}
      onPointerUp={() => { setDragging(false); setHeadingDrag(null); editor.endDrag(); }}
      onPointerLeave={() => { setDragging(false); setHeadingDrag(null); editor.endDrag(); }}
    >
      {/* 走廊开关（左上角小按钮,SVG foreignObject 不用——直接 SVG 组当按钮） */}
      <g
        transform={`translate(${-w / 2 + 0.3} ${-d / 2 - 0.35})`}
        className="editor-corridor-toggle"
        style={{ cursor: 'pointer' }}
        onClick={() => setShowCorridor((v) => !v)}
      >
        <rect x={0} y={-0.22} width={2.6} height={0.44} rx={0.1} className={showCorridor ? 'editor-corridor-btn on' : 'editor-corridor-btn'} />
        <text x={1.3} y={0.1} textAnchor="middle" className="editor-corridor-btn-text">{S.edCorridor}</text>
      </g>
      {/* 场地底图 + AprilTag（编辑器与主画布同一地图,单一来源） */}
      <FieldBackdrop map={fieldMap} />
      <FieldGrid w={w} d={d} unit={unit} />
      <rect x={-w / 2} y={-d / 2} width={w} height={d} className="stage-border" />
      <rect
        x={-fence.widthM / 2}
        y={-fence.depthM / 2}
        width={fence.widthM}
        height={fence.depthM}
        className="geofence"
      />

      {/* 各机器人路径层 */}
      {editor.show.paths.map((path) => {
        const isSel = path.robot === editor.selectedRobot;
        const isViolating = violatingRobots.has(path.robot);
        const idx = editor.show.paths.indexOf(path);
        return (
          <g key={path.robot} className={isSel ? '' : 'editor-layer-dim'}>
            <polyline
              points={path.waypoints.map((wp) => `${wp.xM},${-wp.yM}`).join(' ')}
              className={`path-preview ${isViolating ? 'editor-path-violating' : 'robot-path-' + ((idx % 6) + 1)}`}
            />
            {/* 命中线（加宽命中区,不可见） */}
            {isSel && (
              <polyline
                points={path.waypoints.map((wp) => `${wp.xM},${-wp.yM}`).join(' ')}
                className="editor-hit-line"
                fill="none"
                onPointerEnter={() => setHoverSeg(0)}
                onPointerLeave={() => setHoverSeg(null)}
              />
            )}
            {/* 航点（选中层可交互;端点方形=固定,中间圆形可拖） */}
            {path.waypoints.map((wp, i) => {
              const isTerminal = i === 0 || i === path.waypoints.length - 1;
              const isSelected = isSel && editor.selectedWaypoint === i;
              if (isSel) {
                return (
                  <g key={i}>
                    {isSelected && (
                      <circle cx={wp.xM} cy={-wp.yM} r={0.22} className="editor-wp-selected-ring" />
                    )}
                    {isTerminal ? (
                      <rect
                        x={wp.xM - 0.1}
                        y={-wp.yM - 0.1}
                        width={0.2}
                        height={0.2}
                        className="editor-wp-terminal"
                      />
                    ) : (
                      <circle
                        cx={wp.xM}
                        cy={-wp.yM}
                        r={0.13}
                        className={`editor-wp ${isSelected ? 'editor-wp-selected' : `robot-wp-${(idx % 6) + 1}`}`}
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDragging(true);
                          editor.selectWaypoint(i);
                        }}
                        style={{ cursor: 'grab' }}
                      />
                    )}
                  </g>
                );
              }
              return (
                <circle
                  key={i}
                  cx={wp.xM}
                  cy={-wp.yM}
                  r={0.07}
                  className="editor-wp-bg"
                />
              );
            })}
            {/* 段中点插入预览（仅选中层;hover 段时显示） */}
            {isSel && hoverSeg !== null &&
              path.waypoints.slice(0, -1).map((a, i) => {
                const b = path.waypoints[i + 1]!;
                return (
                  <circle
                    key={`ins-${i}`}
                    cx={(a.xM + b.xM) / 2}
                    cy={-(a.yM + b.yM) / 2}
                    r={INSERT_HIT_R}
                    className="editor-insert-hint"
                    onClick={() => editor.insertWaypoint(i)}
                  >
                    <title>{S.edInsertWaypoint}</title>
                  </circle>
                );
              })}
          </g>
        );
      })}

      {/* 静态障碍（§9.3 舞台布景;障碍模式点击放置/移除） */}
      {obstacles.map((o) => (
        <rect
          key={o.id}
          x={o.xM - o.widthM / 2}
          y={-o.yM - o.depthM / 2}
          width={o.widthM}
          height={o.depthM}
          className="editor-obstacle"
          style={{ cursor: obstacleMode ? 'crosshair' : 'default' }}
        />
      ))}
      {/* 安全走廊:选中机每航点 1.05m 间隙圆——圆相交=该处机间距不足（可开关） */}
      {showCorridor && selectedPath && (
        <g className="editor-corridor" pointerEvents="none">
          {selectedPath.waypoints.map((wp, i) => (
            <circle key={`cor-${i}`} cx={wp.xM} cy={-wp.yM} r={1.05} className="editor-corridor-ring" />
          ))}
        </g>
      )}
      {/* 停姿朝向拖柄（选中机首/末航点;headingRad 机器人侧消费:就位/结束停姿） */}
      {selectedPath && [0, selectedPath.waypoints.length - 1].map((idx) => {
        const wp = selectedPath.waypoints[idx]!;
        const hx = wp.xM + 0.55 * Math.cos(wp.headingRad);
        const hy = -(wp.yM + 0.55 * Math.sin(wp.headingRad));
        return (
          <g key={`hd-${idx}`} className="editor-heading-handle">
            <line x1={wp.xM} y1={-wp.yM} x2={hx} y2={hy} />
            <circle
              cx={hx}
              cy={hy}
              r={0.14}
              className="editor-heading-dot"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setHeadingDrag(idx);
              }}
              style={{ cursor: 'grab' }}
            >
              <title>{S.edHeadingTip}</title>
            </circle>
          </g>
        );
      })}
      {/* 预演幽灵层（半透明机器人;渲染在路径之上、横幅之下） */}
      {ghosts && ghosts.length > 0 && (
        <g className="editor-ghosts">
          {ghosts.map((g) => {
            const fl = DEFAULT_FOOTPRINT.lengthM / 2;
            const fw = DEFAULT_FOOTPRINT.widthM / 2;
            return (
              <g key={g.robot} transform={`translate(${g.xM} ${-g.yM}) rotate(${-g.headingRad * 180 / Math.PI})`}>
                <rect x={-fl} y={-fw} width={fl * 2} height={fw * 2} rx={0.05} className="editor-ghost-body" />
                <line x1={fl} y1={0} x2={fl + 0.3} y2={0} className="editor-ghost-heading" />
              </g>
            );
          })}
        </g>
      )}
      {running && <EditorFooter text={S.edShowRunning} depthM={d} />}
    </svg>
  );
}

function EditorFooter({ text, depthM }: { text: string; depthM: number }): JSX.Element {
  return (
    <text x={0} y={-depthM / 2 - 0.2} textAnchor="middle" className="editor-banner">
      {text}
    </text>
  );
}
