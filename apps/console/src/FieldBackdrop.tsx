/**
 * FieldBackdrop —— 场地地图 SVG 底层（ADR-0008 §8.8）：底图 + AprilTag 标记 + 方格纸网格。
 * App 画布与 EditorCanvas 共用;世界坐标 y 向上,SVG y 向下 → 渲染时翻转。
 * 只负责"场地长什么样",不承担路径/机器人层。
 */
import type { FieldMap } from '@ghpaths/field-model';
import { imageWorldRect } from './useFieldMap';
import { gridStep, type UnitPref } from './unitPref';

/** 底图 + 标签 + 围栏层（无底图无标签且无围栏 → 不渲染,舞台矢量边框兜底） */
export function FieldBackdrop({ map }: { map: FieldMap }): JSX.Element | null {
  const rect = imageWorldRect(map);
  if (!rect && map.tags.length === 0 && !map.walls) return null;
  const { widthM: w, depthM: d } = map.sizeM;
  return (
    <g className="field-backdrop" aria-hidden="true">
      {rect && (
        <image
          href={map.image!.url}
          x={rect.xM}
          y={-(rect.yM + rect.heightM)}
          width={rect.widthM}
          height={rect.heightM}
          preserveAspectRatio="none"
          className="field-image"
        />
      )}
      {/* 四周实体围栏（walls 标记,FRC 空场:画在场地界外侧,顶视图厚描边框） */}
      {map.walls && (
        <rect
          x={-w / 2 - 0.07}
          y={-d / 2 - 0.07}
          width={w + 0.14}
          height={d + 0.14}
          className="field-wall"
        />
      )}
      {map.tags.map((t) => (
        <g key={t.id} transform={`translate(${t.xM} ${-t.yM})`} className="field-tag">
          {/* 标签面朝向短线（yaw;有四元数才有） */}
          {t.yawRad != null && (
            <line
              x1={0} y1={0}
              x2={Math.cos(-t.yawRad) * 0.45} y2={Math.sin(-t.yawRad) * 0.45}
              className="field-tag-facing"
            />
          )}
          <rect x={-0.15} y={-0.15} width={0.3} height={0.3} className="field-tag-box" />
          <text x={0} y={0.55} textAnchor="middle" className="field-tag-label">{t.id}</text>
        </g>
      ))}
    </g>
  );
}

/** 方格纸网格（§3c 2026-08-27）：格距 1m/1ft,每 5 格主线 + 边缘刻度 + 角标注。
 *  纯展示层（pointer-events:none）不挡航点/拖柄。 */
export function FieldGrid({ w, d, unit }: { w: number; d: number; unit: UnitPref }): JSX.Element {
  const { stepM, label } = gridStep(unit);
  const vLines: Array<{ x: number; major: boolean; n: number }> = [];
  const hLines: Array<{ y: number; major: boolean; n: number }> = [];
  for (let x = Math.ceil(-w / 2 / stepM) * stepM, n = Math.round(x / stepM); x <= w / 2 + 1e-9; x += stepM, n++) {
    vLines.push({ x, major: n % 5 === 0, n });
  }
  for (let y = Math.ceil(-d / 2 / stepM) * stepM, n = Math.round(y / stepM); y <= d / 2 + 1e-9; y += stepM, n++) {
    hLines.push({ y, major: n % 5 === 0, n });
  }
  return (
    <g className="field-grid" aria-hidden="true">
      {hLines.map((l) => (
        <line key={`h${l.n}`} x1={-w / 2} y1={-l.y} x2={w / 2} y2={-l.y} className={l.major ? 'grid-major' : 'grid-minor'} />
      ))}
      {vLines.map((l) => (
        <line key={`v${l.n}`} x1={l.x} y1={-d / 2} x2={l.x} y2={d / 2} className={l.major ? 'grid-major' : 'grid-minor'} />
      ))}
      {/* 底边刻度:每 5 格标一次(英尺单位直接显示 ft 数) */}
      {vLines.filter((l) => l.major && l.n !== 0).map((l) => (
        <text key={`vt${l.n}`} x={l.x} y={d / 2 + 0.38} textAnchor="middle" className="grid-label">
          {unit === 'ft' ? `${l.n}′` : `${l.n}m`}
        </text>
      ))}
      {hLines.filter((l) => l.major && l.n !== 0).map((l) => (
        <text key={`ht${l.n}`} x={-w / 2 - 0.12} y={-l.y + 0.08} textAnchor="end" className="grid-label">
          {unit === 'ft' ? `${l.n}′` : `${l.n}`}
        </text>
      ))}
      {/* 角注:1 格 = 1 m / 1 ft */}
      <text x={w / 2 - 0.1} y={d / 2 + 0.38} textAnchor="end" className="grid-note">
        1 格 = {label}
      </text>
    </g>
  );
}
