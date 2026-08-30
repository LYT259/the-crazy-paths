/**
 * MechanismChart —— 机构遥测多通道曲线（报告 §8.4:炮塔速度目标 vs 实测、电压）。
 * 各通道独立归一化（量纲不同）;目标值虚线、实测实线;图例带实时值。
 * 窗口随 live 数据滚动。
 */
import type { MechPoint } from './useMech';

export interface MechSeries {
  name: string;
  color: string;
  dashed?: boolean;
  points: MechPoint[];
}

const W = 100;
const H = 120;
const PAD_L = 8;
const PAD_R = 8;
const PAD_T = 10;
const PAD_B = 16;

export function MechanismChart({ title, series, windowMs, noDataHint }: {
  title: string;
  series: MechSeries[];
  windowMs: number;
  noDataHint: string;
}): JSX.Element {
  // 回放全时段视图:windowMs ≥ 数据跨度即自然全覆盖（t0 = 末点 − 窗长 ≤ 0 时钳 0）
  const now = series.some((s) => s.points.length > 0)
    ? Math.max(...series.map((s) => s.points[s.points.length - 1]?.tMs ?? 0))
    : 0;
  const t0 = now - windowMs;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  return (
    <div className="chart-card mech-card">
      <div className="chart-title">{title}</div>
      <div className="mech-legend">
        {series.map((s) => (
          <span key={s.name} style={{ color: s.color }}>
            {s.name} {s.points.length > 0 ? s.points[s.points.length - 1]!.v.toFixed(2) : '—'}
          </span>
        ))}
      </div>
      {series.every((s) => s.points.length < 2) ? (
        <p className="hint mech-nodata">{noDataHint}</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" preserveAspectRatio="none">
          {series.map((s) => {
            const inWin = s.points.filter((p) => p.tMs >= t0);
            if (inWin.length < 2) return null;
            const vs = inWin.map((p) => p.v);
            const min = Math.min(...vs);
            const max = Math.max(...vs);
            const span = max - min || 1;
            const yOf = (v: number): number => PAD_T + (1 - (v - min) / span) * plotH;
            const path = inWin
              .map((p, i) => `${i === 0 ? 'M' : 'L'}${(PAD_L + ((p.tMs - t0) / windowMs) * plotW).toFixed(2)},${yOf(p.v).toFixed(2)}`)
              .join(' ');
            return (
              <path
                key={s.name}
                d={path}
                className="mech-line"
                fill="none"
                stroke={s.color}
                strokeWidth={s.dashed ? 0.7 : 1.1}
                strokeDasharray={s.dashed ? '1.5 1.2' : undefined}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
          <line x1={PAD_L} x2={W - PAD_R} y1={H - PAD_B} y2={H - PAD_B} className="chart-grid" />
        </svg>
      )}
    </div>
  );
}
