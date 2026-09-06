/**
 * PreflightPanel —— 演出预检（architecture.md 规划的"启动自检"落地）。
 * 一键体检开演就绪度:链路/在线/电压/场地/编排/录制缓冲。
 * 全绿才建议开演;✗/⚠ 项给出具体定位。真机时代扩展:本地网络授权、6 IP alias。
 */
import { useI18n } from './i18n';
import type { MultiDsRobotStatus } from '@ghpaths/show-protocol';
import type { RobotState } from './useRobots';
import type { Show } from '@ghpaths/field-model';

export type PfState = 'ok' | 'warn' | 'fail';

export interface PfCheck {
  state: PfState;
  label: string;
  detail?: string;
}

const BATT_WARN_V = 11.5;
const BATT_CRIT_V = 11.0;

export function buildPreflight(opts: {
  S: ReturnType<typeof useI18n>['S'];
  multiDsConnected: boolean;
  robots: RobotState[];
  dsMap: Map<number, MultiDsRobotStatus>;
  fieldName: string;
  show: Show;
  violations: number;
  recording: boolean;
  pendingLines: number;
  exported: boolean;
  /** 闸门升级（§10.7-3）:磁盘剩余 GB + 各机就位（距路径起点 ≤0.15m） */
  diskFreeGb?: number;
  robotsAtStart?: number;
  /** §10.21 首使能安全阶梯当前档 */
  ladderLevel?: string;
  /** §10.24 四要素缺项清单(非空 = 门禁 fail——全部通过才允许开演) */
  fourElementIssues?: string[];
}): PfCheck[] {
  const { S, multiDsConnected, robots, dsMap, fieldName, show, violations, recording, pendingLines, exported, diskFreeGb, robotsAtStart, ladderLevel, fourElementIssues } = opts;
  const checks: PfCheck[] = [];

  checks.push({
    state: multiDsConnected ? 'ok' : 'fail',
    label: S.pfMultiDs,
  });

  // §10.21:Preflight 显示当前安全阶梯档位（P1 5%/P2 25%/P3 100%）
  checks.push({
    state: 'ok',
    label: S.pfLadder(ladderLevel ?? 'P1'),
  });

  // §10.24 四要素门禁:缺项 = fail(内容必备——每机路线/音频/视频/验证路线)
  const issues = fourElementIssues ?? [];
  checks.push({
    state: issues.length === 0 ? 'ok' : 'fail',
    label: issues.length === 0 ? S.pfFourOk : S.pfFourMissing(issues.length),
    detail: issues.length > 0 ? issues.join('; ') : undefined,
  });

  const live = robots.filter((r) => r.live).length;
  checks.push({
    state: live === robots.length && robots.length > 0 ? 'ok' : live > 0 ? 'warn' : 'fail',
    label: S.pfRobots(live, robots.length),
  });

  const batts: Array<{ r: number; v: number }> = [];
  for (const r of robots) {
    const ds = dsMap.get(r.robot);
    if (ds?.linked && Number.isFinite(ds.batteryVolts)) batts.push({ r: r.robot, v: ds.batteryVolts });
  }
  const worst = batts.reduce<Array<{ r: number; v: number }>>((acc, b) => (acc.length === 0 || b.v < acc[0]!.v ? [b] : acc), []);
  const battState: PfState = worst.length === 0 ? 'warn'
    : worst[0]!.v < BATT_CRIT_V ? 'fail'
    : worst[0]!.v < BATT_WARN_V ? 'warn' : 'ok';
  checks.push({
    state: battState,
    label: S.pfBattery,
    detail: batts.length === 0 ? '—'
      : `${S.pfBatteryTeam(worst[0]!.r, worst[0]!.v)}${worst[0]!.v < BATT_WARN_V ? ` · ${S.pfBatteryLow(worst[0]!.v)}` : ''}`,
  });

  checks.push({ state: 'ok', label: S.pfField(fieldName) });
  checks.push({
    state: violations > 0 ? 'fail' : 'ok',
    label: S.pfPaths(show.paths.length, show.durationShowUs / 1e6),
    detail: violations > 0 ? S.pfViolations(violations) : undefined,
  });

  checks.push(
    recording
      ? { state: 'warn' as PfState, label: S.pfTitle + ': recording' }
      : pendingLines > 0 && !exported
        ? { state: 'warn' as PfState, label: S.pfRecorderPending(pendingLines) }
        : { state: 'ok' as PfState, label: S.pfRecorder },
  );

  // ---- 闸门升级（§10.7-3 v1.10）----
  if (diskFreeGb != null) {
    checks.push({
      state: diskFreeGb < 1 ? 'fail' : diskFreeGb < 5 ? 'warn' : 'ok',
      label: S.pfDisk(diskFreeGb),
    });
  }
  if (robotsAtStart != null) {
    checks.push({
      state: robotsAtStart === robots.length ? 'ok' : 'warn',
      label: S.pfAtStart(robotsAtStart, robots.length),
    });
  }

  return checks;
}

export function PreflightPanel({ checks }: { checks: PfCheck[] }): JSX.Element {
  const { S } = useI18n();
  const fails = checks.filter((c) => c.state === 'fail').length;
  const warns = checks.filter((c) => c.state === 'warn').length;
  return (
    <section className="preflight" aria-label={S.pfTitle}>
      <div className="preflight-head">
        <b>{S.pfTitle}</b>
        <span className={fails > 0 ? 'stat-bad' : warns > 0 ? 'preflight-warn-text' : 'stat-ok'}>
          {fails > 0 || warns > 0 ? S.pfIssues : S.pfAllOk}
          {fails > 0 ? ` (${fails}✗` : warns > 0 ? ` (${warns}⚠` : ''}
          {fails > 0 && warns > 0 ? `/${warns}⚠` : ''}
          {fails > 0 || warns > 0 ? ')' : ''}
        </span>
      </div>
      <ul className="preflight-list">
        {checks.map((c, i) => (
          <li key={i} className={`pf-${c.state}`}>
            <span className="pf-mark">{c.state === 'ok' ? '✓' : c.state === 'warn' ? '⚠' : '✗'}</span>
            <span className="pf-label">{c.label}</span>
            {c.detail && <span className="pf-detail">{c.detail}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * TelemetryTable —— 数值表（§9.4 AS 甄别:轻量排障视图——§8.4 图表的表格形态）。
 * 每机一行:电池/时钟链路/演出态/电压 sparkline。实时刷新(随 App 渲染周期)。
 */
export function TelemetryTable({ robots, dsMap }: {
  robots: RobotState[];
  dsMap: Map<number, MultiDsRobotStatus>;
}): JSX.Element {
  return (
    <section className="telemetry-table" aria-label="遥测数值表">
      <table>
        <thead>
          <tr><th>#</th><th>Batt</th><th>DS</th><th>Show</th></tr>
        </thead>
        <tbody>
          {robots.map((r) => {
            const ds = dsMap.get(r.robot);
            return (
              <tr key={r.robot} className={r.live ? '' : 'offline'}>
                <td>{r.robot}</td>
                <td>{ds?.linked ? `${ds.batteryVolts.toFixed(1)}V` : '—'}</td>
                <td>{ds?.state ?? '—'}</td>
                <td>{r.health?.showState ?? '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/**
 * TopicBrowser —— 通用 NT topic 浏览器（§9.4 AS"任意 topic 绘图"的排障起步形态）。
 * 列出当前订阅到的全部 /ghpaths/ topic + 最近值 + 更新频率;后续接通用绘图。
 */
export function TopicBrowser({ robots }: { robots: RobotState[] }): JSX.Element {
  const topics: Array<{ name: string; value: string; hz: string }> = [];
  for (const r of robots) {
    const ds = r.robot;
    if (r.pose) {
      topics.push({
        name: `/ghpaths/${ds}/pose`,
        value: `${r.pose.xM.toFixed(2)},${r.pose.yM.toFixed(2)}`,
        hz: r.live ? '20Hz' : '—',
      });
    }
    if (r.health) {
      topics.push({
        name: `/ghpaths/${ds}/health`,
        value: r.health.showState,
        hz: 'on-change',
      });
    }
    topics.push({ name: `/ghpaths/${ds}/telemetry/turretSpeedTarget`, value: 'mech', hz: '10Hz' });
    topics.push({ name: `/ghpaths/${ds}/telemetry/turretSpeedActual`, value: 'mech', hz: '10Hz' });
    topics.push({ name: `/ghpaths/${ds}/telemetry/turretVoltage`, value: 'mech', hz: '10Hz' });
    topics.push({ name: `/ghpaths/${ds}/componentPoses`, value: 'json', hz: '10Hz' });
    topics.push({
      name: `/ghpaths/${ds}/hardware`,
      value: r.hardware ? `${r.hardware.rioModel}` : '—',
      hz: 'on-boot',
    });
  }
  topics.push({ name: '/ghpaths/clock', value: 'show-clock', hz: '10Hz' });
  return (
    <details className="topic-browser">
      <summary>NT Topics（{topics.length} 活跃）</summary>
      <table>
        <thead><tr><th>topic</th><th>值</th><th>频率</th></tr></thead>
        <tbody>
          {topics.map((tp) => (
            <tr key={tp.name}>
              <td className="topic-name">{tp.name}</td>
              <td>{tp.value}</td>
              <td>{tp.hz}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
