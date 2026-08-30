/**
 * ShowTimeline —— show 级统一时间轴（计划书 Phase 3「统一时间轴」要求）。
 *
 * 全部机器人的航点时间分布同屏堆叠（公共时间刻度 → 多机对齐一眼可见）：
 *  - 每机一行:菱形标记 = 航点时刻;非选中行淡化、点击换选中机;
 *  - 选中行可拖动标记微调 tShowUs（钳制前后航点间,时间单调性不可破坏;
 *    首拍入撤销快照,pointerup 调 endDrag 合并）;
 *  - 底部公共时间刻度（0 → 全场最长）。
 * 取代单机视角的 TimelineBar（其交互语义已并入本组件选中行）。
 */
import { useRef, useState } from 'react';
import { useI18n } from './i18n';
import type { PathEditor } from './usePathEditor';

// 纵向单位按显示比例设计：viewBox 宽 100 横向铺满容器（~1000px）,
// 故 1 纵向单位 ≈ 10px——行高 2.6 ≈ 26px,整轴 ~250px（2026-08-23 修正:
// 初版纵向单位与 TimelineBar 单行同尺,六行撑到 1723px 高的布局事故）
const ROW_H = 2.6;
const ROW_GAP = 1.2;
const BAR_Y = ROW_H / 2; // 行内基线
const TIME_AXIS_H = 3;

export function ShowTimeline({ editor, playheadTShowUs, onSeek }: {
  editor: PathEditor;
  playheadTShowUs?: number;
  /** 点击轨道空白处回调（演出时钟 μs;仿真预演跳转用） */
  onSeek?: (tShowUs: number) => void;
}): JSX.Element | null {
  const { S } = useI18n();
  const paths = editor.show.paths;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState<{ robot: number; idx: number } | null>(null);

  if (paths.length === 0) return null;
  // 公共时间刻度:全场最长路径（多机对齐的基准）
  const durationUs = Math.max(...paths.map((p) => p.waypoints[p.waypoints.length - 1]?.tShowUs ?? 1), 1);
  const W = 100;
  const totalH = paths.length * (ROW_H + ROW_GAP) + TIME_AXIS_H;
  const xOf = (tUs: number): number => (tUs / durationUs) * W;

  const toTime = (e: React.PointerEvent): number => {
    const svg = svgRef.current!;
    const rect = svg.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    return Math.round(frac * durationUs);
  };

  const onMove = (e: React.PointerEvent): void => {
    if (!drag) return;
    const t = toTime(e);
    const path = paths.find((p) => p.robot === drag.robot);
    if (!path) return;
    // 钳制在前后航点之间（时间单调性;≥1ms 间隔）
    const prev = path.waypoints[drag.idx - 1]?.tShowUs ?? 0;
    const next = path.waypoints[drag.idx + 1]?.tShowUs ?? durationUs;
    const clamped = Math.max(prev + 1000, Math.min(next - 1000, t));
    editor.updateWaypointTime(drag.robot, drag.idx, clamped);
  };

  const endDrag = (): void => {
    if (drag) editor.endDrag();
    setDrag(null);
  };

  return (
    <div className="timeline-bar show-timeline">
      {editor.violations.length > 0 && (
        <span className="timeline-alert">{S.tlBreaches(editor.violations.length)}</span>
      )}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${totalH}`}
        className="timeline-svg"
        onPointerMove={onMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
      >
        {paths.map((path, r) => {
          const isSel = path.robot === editor.selectedRobot;
          const top = r * (ROW_H + ROW_GAP);
          const idx = paths.indexOf(path);
          return (
            <g
              key={path.robot}
              className={isSel ? '' : 'show-timeline-row-dim'}
              onPointerDown={(e) => {
                if (!isSel) {
                  editor.selectRobot(path.robot);
                  editor.selectWaypoint(null);
                } else if (onSeek) {
                  // 选中行空白处:预演跳到该时刻（点在标记上时由标记的 stopPropagation 拦下,不会到这）
                  const svg = svgRef.current!;
                  const rect = svg.getBoundingClientRect();
                  const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  onSeek(Math.round(frac * durationUs));
                }
              }}
            >
              {/* 行基线 */}
              <line x1={0} x2={W} y1={top + BAR_Y} y2={top + BAR_Y} className="timeline-track" />
              {/* 行标签（R01 式短号——§3c:队号 9001 是 DS 内部号,操作员叫的是 01/02） */}
              <text x={1.5} y={top + BAR_Y + 0.4} className={`timeline-label robot-path-${(idx % 6) + 1}`}>
                R{String(path.robot % 100).padStart(2, '0')}
              </text>
              {/* 航点标记（选中行可拖;端点固定不可拖） */}
              {path.waypoints.map((wp, i) => {
                const terminal = i === 0 || i === path.waypoints.length - 1;
                const x = xOf(wp.tShowUs);
                return (
                  <g key={i}>
                    {/* 可见菱形（~9px）;宽透明命中垫（~16px）便于拖拽 */}
                    <rect
                      x={x - 0.4}
                      y={top + BAR_Y - 0.4}
                      width={0.8}
                      height={0.8}
                      className={terminal ? 'timeline-wp-terminal' : isSel && drag?.idx === i ? 'timeline-wp-selected' : 'timeline-wp'}
                      transform={`rotate(45 ${x} ${top + BAR_Y})`}
                      pointerEvents="none"
                    />
                    <rect
                      x={x - 0.8}
                      y={top + BAR_Y - 0.8}
                      width={1.6}
                      height={1.6}
                      fill="transparent"
                      onPointerDown={(e) => {
                        if (!isSel || terminal) return;
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDrag({ robot: path.robot, idx: i });
                        editor.selectWaypoint(i);
                      }}
                      style={{ cursor: isSel && !terminal ? 'ew-resize' : 'default' }}
                    >
                      <title>
                        {`${(wp.tShowUs / 1e6).toFixed(2)}s · (${wp.xM.toFixed(2)}, ${wp.yM.toFixed(2)})`}
                      </title>
                    </rect>
                  </g>
                );
              })}
            </g>
          );
        })}
        {/* 预演走针（仿真预演时显示当前演出时刻） */}
        {playheadTShowUs != null && (
          <line
            x1={xOf(Math.min(playheadTShowUs, durationUs))}
            x2={xOf(Math.min(playheadTShowUs, durationUs))}
            y1={0}
            y2={totalH - TIME_AXIS_H + 2}
            className="show-timeline-playhead"
          />
        )}
        {/* 公共时间刻度 */}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <text
            key={f}
            x={f * W}
            y={totalH - 2}
            textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}
            className="timeline-tick"
          >
            {f === 0 ? '0s' : `${((f * durationUs) / 1e6).toFixed(0)}s`}
          </text>
        ))}
      </svg>
    </div>
  );
}
