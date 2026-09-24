import { WorkspaceSidebar, ProjectOverview, type WorkspacePage } from './Workspace';
import { fieldDisplayName } from './fieldName';
import { toChoreoTraj, toPathPlannerPath, toGhostAuto } from './pathExport';
import { AiPanel } from './AiPanel';
import { aiUiEnabled } from './aiFeature';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_FOOTPRINT, upgradeToFourElements, validateFourElements, emptyAudioTrack, emptyVideoTrack, defaultPerimeterPaths } from '@ghpaths/field-model';
import { simTopology, type MultiDsRobotStatus } from '@ghpaths/show-protocol';
import { useRobots, type RobotState } from './useRobots';
import { useMultiDs } from './useMultiDs';
import { useShow } from './useShow';
import { useRecorder } from './useRecorder';
import { useReplay } from './useReplay';
import { useBackends } from './useBackends';
import { jsonlToWpilog } from './wpilog-export';
import { useTelemetry } from './useTelemetry';
import { usePathEditor } from './usePathEditor';
import { EditorCanvas } from './EditorCanvas';
import { ShowTimeline } from './ShowTimeline';
import { Stage3D, type CameraPreset, type Robot3DData } from './Stage3D';
import { useMech } from './useMech';
import { useDiskFree } from './useDiskFree';
import { poseOnPathAt, minSeparationFromPositions } from '@ghpaths/field-model';
import { useI18n } from './i18n';
import type { Strings } from './ui-strings';
import { Preferences } from './Preferences';
import { FieldMapDialog } from './FieldMapDialog';
import { PreflightPanel, buildPreflight, TelemetryTable, TopicBrowser } from './PreflightPanel';
import { FirstRunGuide, shouldShowFirstRun } from './FirstRunGuide';
import { FieldBackdrop, FieldGrid } from './FieldBackdrop';
import { useFieldMap } from './useFieldMap';
import { isTauriShell } from './useBackends';
import { loadActive, saveActive, loadTargets, saveTargets, MAX_ROBOTS, type RobotTarget } from './robotRegistry';
import { useUnitPref, FT_M, IN_M } from './unitPref';
import { useResolvedTheme } from './themePref';
import { useDryTest } from './dryTest';
import { useLadder, setLadder, auditLadder, LADDER_SCALE, type LadderLevel } from './useLadder';
import { LadderCeremony } from './LadderCeremony';
import { exportDiagnostics, type DiagContext } from './diagnostics';
import { useUpdateChannel } from './updateChannel';
import { ReplayIcon } from './NavIcons';
// exportSave 按需动态导入(浏览器模式永不加载 Tauri 插件)

const RAD2DEG = 180 / Math.PI;

/** 世界坐标 → SVG 屏幕坐标（世界 +y 向观众，SVG y 向下 → 翻转 y；航向随之取负） */
function toScreen(x: number, y: number): string {
  return `${x.toFixed(3)},${(-y).toFixed(3)}`;
}

function RobotMarker({
  robot,
  x,
  y,
  headingRad,
  trail,
  live,
  dim,
  index,
  ghost = false,
}: {
  robot: number;
  x: number;
  y: number;
  headingRad: number;
  trail: Array<{ x: number; y: number }> | null;
  live: boolean;
  dim: boolean;
  index: number;
  /** 对比场幽灵（虚线轮廓,不画轨迹） */
  ghost?: boolean;
}): JSX.Element {
  const fw = DEFAULT_FOOTPRINT.widthM / 2;
  const fl = DEFAULT_FOOTPRINT.lengthM / 2;
  const headingDeg = -headingRad * RAD2DEG;
  // MK5i Swerve 框架底盘（2026-08-30 用户指令:无中间部分,只留四边框架 + 四角轮组）
  const pod = 0.17;                       // 轮组边长(米)
  const podX = fl - pod / 2 - 0.04;       // 轮组中心:贴前后梁
  const podY = fw - pod / 2 - 0.04;       // 贴左右梁
  return (
    <g className={`robot-layer robot-${(index % 6) + 1} ${live ? '' : 'idle'} ${dim ? 'dimmed' : ''} ${ghost ? 'replay-ghost' : ''}`}>
      {trail && !ghost && trail.length > 1 && (
        <polyline points={trail.map((p) => toScreen(p.x, p.y)).join(' ')} className="trail" />
      )}
      <g transform={`translate(${x} ${-y}) rotate(${headingDeg})`}>
        {/* 四边框架(描边不填充,长轴沿局部 +x 即航向) */}
        <rect x={-fl} y={-fw} width={fl * 2} height={fw * 2} rx={0.04} className="robot-body" />
        {/* 四角 swerve 轮组（2026-08-30 用户指令:圆形轮,非方块） */}
        {([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).map(([sx, sy]) => (
          <circle key={`${sx}${sy}`} cx={sx * podX} cy={sy * podY} r={pod / 2} className="robot-pod" />
        ))}
        {/* 航向指示：车头短线（局部 +x 端） */}
        <line x1={fl} y1={0} x2={fl + 0.3} y2={0} className="heading" />
      </g>
      {/* 名牌压在底盘框架中心（2026-08-30 用户指令:字样在机器上面而非旁边）;不随航向旋转,保持可读 */}
      <g transform={`translate(${x} ${-y})`} className={`robot-nameplate np-${(index % 6) + 1}`}>
        <text y={-0.09} textAnchor="middle" className="np-check" fill={live ? 'var(--ok)' : 'var(--text-faint)'}>
          {live ? '✓' : '✗'}
        </text>
        <text y={0.27} textAnchor="middle" className="np-name">
          {String(robot % 100).padStart(2, '0')}
        </text>
      </g>
    </g>
  );
}

function dsStateText(ds: MultiDsRobotStatus | undefined, ntLive: boolean, showState: string | undefined, S: Strings): string {
  if (!ds) return S.stMultiDsNotConn;
  if (ds.state === 'estopped') return S.stEstop;
  if (!ds.linked) return S.stOffline;
  if (ds.state !== 'enabled') return S.stNotEnabled;
  // DS 已使能：细分演出层
  switch (showState) {
    case 'running': return ntLive ? S.stMoving : S.stRunNoData;
    case 'held': return S.stHolding;
    case 'stopped': return S.stShowEnded;
    case 'armed': return S.stArmed;
    default: return S.stEnabled;
  }
}

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // Safari 对即时吊销的 blob URL 有中止下载的历史问题，延迟吊销
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function downloadJsonl(text: string): void {
  downloadBlob(
    new Blob([text], { type: 'application/jsonl' }),
    `showlog-${timestampForFilename()}.jsonl`,
  );
}


function timestampForFilename(): string {
  const now = new Date();
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
}

/** JSONL → CSV（§9.4 甄别纳入:pose 流表格化,复盘数据共享） */
function downloadCsv(jsonl: string): void {
  const rows: string[] = ['tRecMs,type,robot,tShowS,xM,yM,headingRad,value,channel'];
  for (const line of jsonl.split('\n')) {
    const s = line.trim();
    if (!s) continue;
    try {
      const r = JSON.parse(s) as Record<string, unknown>;
      if (r.type === 'pose') {
        rows.push([r.tRecMs, 'pose', r.robot, (Number(r.tShowUs) / 1e6).toFixed(3), r.xM, r.yM, r.headingRad, '', ''].join(','));
      } else if (r.type === 'mech') {
        rows.push([r.tRecMs, 'mech', r.robot, '', '', '', '', r.value, r.channel].join(','));
      }
    } catch { /* 坏行跳过 */ }
  }
  downloadBlob(new Blob([rows.join('\n')], { type: 'text/csv' }), `showlog-${timestampForFilename()}.csv`);
}

/** JSONL → Markdown 演出报告（§10.6-6:复盘会直接用） */
function downloadShowReport(jsonl: string, lineCount: number): void {
  const events: string[] = [];
  const notes: string[] = [];
  const batts = new Map<number, { min: number; last: number }>();
  for (const line of jsonl.split('\n')) {
    const s = line.trim();
    if (!s) continue;
    try {
      const r = JSON.parse(s) as Record<string, unknown>;
      if (r.type === 'show') events.push(`- ${(Number(r.tRecMs) / 1000).toFixed(1)}s ${r.event}`);
      else if (r.type === 'note') notes.push(`- ${(Number(r.tShowUs) / 1e6).toFixed(1)}s ${r.text}`);
      else if (r.type === 'ds' && r.linked === true && typeof r.batteryVolts === 'number') {
        const b = batts.get(Number(r.team)) ?? { min: r.batteryVolts, last: r.batteryVolts };
        b.min = Math.min(b.min, r.batteryVolts);
        b.last = r.batteryVolts;
        batts.set(Number(r.team), b);
      }
    } catch { /* 坏行跳过 */ }
  }
  const battLines = [...batts.entries()].map(([tm, b]) => `| ${tm} | ${b.min.toFixed(1)}V | ${b.last.toFixed(1)}V |`).join('\n');
  const md = [
    `# 演出报告（${new Date().toLocaleString('zh-CN')}）`,
    '',
    `- 日志规模：${lineCount} 行`,
    `- 事件流：${events.length} 个`,
    '',
    ...events.slice(0, 20),
    '',
    notes.length > 0 ? `## 排练笔记（${notes.length} 条）` : '',
    ...(notes.length > 0 ? notes : []),
    '',
    '## 电池',
    '| 机器人 | 最低 | 结束 |',
    '|---|---|---|',
    battLines,
    '',
    '> 由 GHPaths 自动生成（§10.6-6）;回放文件与 WPILOG 见同目录导出。',
  ].join('\n');
  downloadBlob(new Blob([md], { type: 'text/markdown' }), `show-report-${timestampForFilename()}.md`);
}

function downloadWpilog(jsonl: string): void {
  const blob = jsonlToWpilog(jsonl);
  if (blob) downloadBlob(blob, `showlog-${timestampForFilename()}.wpilog`);
}



export function App() {
  const { S } = useI18n();
  const fieldMap = useFieldMap();
  const recorder = useRecorder();
  const replay = useReplay();
  const backends = useBackends();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const compareInputRef = useRef<HTMLInputElement | null>(null);
  const telemetry = useTelemetry();
  const mech = useMech();
  // 活动机队与连接目标（§机器管理 2026-08-27:默认 1 台、上限 9、初始 0 在线）
  const [activeRobots, setActiveRobots] = useState<number[]>(loadActive);
  const [targets, setTargets] = useState<Record<number, RobotTarget>>(loadTargets);
  const [enabled, setEnabled] = useState<number[]>([]);
  const editor = usePathEditor(activeRobots);
  const [editMode, setEditMode] = useState(false);
  /** 3D 相机预设（§8.4:俯瞰/侧幕/单机跟踪） */
  const [camPreset, setCamPreset] = useState<CameraPreset>('overview');
  const [followRobot, setFollowRobot] = useState<number>(simTopology.teams()[0] ?? 9001);
  /** 队形时长参数（下一次应用队形模板时生效） */
  const [formDuration, setFormDuration] = useState(60);
  /** 最近一次 Tauri 壳内保存的 WPILOG 路径（「在 AS 中打开」用） */
  const [savedWpilog, setSavedWpilog] = useState<string | null>(null);
  // 部署排练:编辑器一键走真实链路（arm 编辑路径+使能+时钟+录制）,结束自动回编辑器
  const [rehearse, setRehearse] = useState(false);
  const sawRunRef = useRef(false);
  // 仿真预演（计划书 Phase 3）:编辑数据驱动的本地动画——不经 NT/DS/录制
  const [preview, setPreview] = useState<{ tS: number; playing: boolean }>({ tS: 0, playing: false });
  const previewRef = useRef(preview);
  previewRef.current = preview;
  const [view3D, setView3D] = useState(true); // 默认 3D（2026-08-27 §3a）
  /** 视图放大（2D/3D 右下角 ⛶,Esc 退出） */
  const [zoomed, setZoomed] = useState(false);
  const unit = useUnitPref();
  const themeDark = useResolvedTheme() === 'dark';
  /** 干测试锁（2026-08-29 用户指令:台架期锁死一切使能路径;急停/断开不受限） */
  const dryTest = useDryTest();
  /** 首使能安全阶梯（§10.21）;armed/running 禁升降由下方闸门保证 */
  const ladder = useLadder();
  const [ceremonyOpen, setCeremonyOpen] = useState(false);
  /** §10.22 诊断包:导出弹窗(现象速记)与结果反馈 */
  const [diagOpen, setDiagOpen] = useState(false);
  /** §10.24 四要素:音视频槽位(用户可经导出补)与加载缺项警告;巡边随场地/机队重算 */
  const [fourIssues, setFourIssues] = useState<string[]>([]);
  /** §菜单连接:File→连接机器 面板 */
  const [connectOpen, setConnectOpen] = useState(false);
  const [audioRef, setAudioRef] = useState('');
  const [videoRef, setVideoRef] = useState('');
  const [diagNote, setDiagNote] = useState('');
  const [diagMsg, setDiagMsg] = useState<string | null>(null);
  /** §10.13 启动/切通道静默检查 → 自动下载 → 完成即安装（退出也生效）;UI 提示可立即重启。
   *  全应用唯一的自动更新入口（2026-09-06 边界复查:此前启动另有独立 effect,同启双查双装） */
  const channel = useUpdateChannel();
  const channelRef = useRef(channel);
  channelRef.current = channel;
  useEffect(() => {
    if (!isTauriShell()) return;
    let cancelled = false;
    setUpdPct(null); setUpdReady(false); setUpdSession(null); // 清上一通道的角标残留
    void import('./updater').then(async (m) => {
      const session = await m.checkAndAutoDownload((pct) => {
        if (!cancelled) { setUpdPct(pct); if (pct === 100) setUpdReady(true); }
      });
      if (session && !cancelled) {
        setUpdSession({ version: session.info.version, installAndRestart: session.installAndRestart });
      }
    });
    return () => { cancelled = true; };
  }, [channel]);
  const [ladderConfirm, setLadderConfirm] = useState<LadderLevel | null>(null);

  const [preflightOpen, setPreflightOpen] = useState(false);
  /** 演出模式锁（§10.7-1 + §3a:开演自动进入,回 idle 自动退出）:强制 1.0×、禁编辑/调参、急停放大 */
  const [showMode, setShowMode] = useState(false);
  /** rail 视图（§1d:演出 | 机器;场地=对话框入口,编辑=editMode 覆盖视图） */
  const [view, setView] = useState<Exclude<WorkspacePage, 'edit'>>('project');
  const [mapDlgOpen, setMapDlgOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  /** 静态障碍编辑模式（§9.3） */
  const [obstacleMode, setObstacleMode] = useState(false);
  /** AI 助手面板（§10.18 v1.17）——界面开关见 aiFeature.ts:默认关,入口不渲染 */
  const aiUiOnStage = aiUiEnabled();
  const [aiOpen, setAiOpen] = useState(false);
  /** agent 面板高度（拖拽顶边把手调整;null = 满高） */
  const [aiPanelH, setAiPanelH] = useState<number | null>(() => {
    const v = Number(localStorage.getItem('ghpaths.ai.panelH'));
    return Number.isFinite(v) && v >= 280 ? v : null;
  });
  const [firstRun, setFirstRun] = useState(shouldShowFirstRun);
  const editorFileRef = useRef<HTMLInputElement | null>(null);
  const [editorMsg, setEditorMsg] = useState<string | null>(null);
  
  const { robots, sendCommand, publishClock, publishLadder } = useRobots({
    teams: activeRobots,
    targets,
    enabled,
    tap: {
      onPose: (robot, pose) => {
      recorder.pushPose(robot, pose);
      telemetry.onPose(robot, pose);
      telemetry.onShowClock(pose.tShowUs);
    },
    onHealth: recorder.pushHealth,
      onMech: (robot, sample) => {
        mech.push(robot, sample);
        recorder.pushMech(robot, sample.channel, sample.value);
      },
      onComponentPoses: mech.setComponentPoses,
    },
  });
  const multiDs = useMultiDs();
  const teams = activeRobots;
  // multiDs.send 可能随渲染换引用——急停链路（键盘/全局快捷键）走 ref 兜底
  const multiDsSendRef = useRef(multiDs.send);
  multiDsSendRef.current = multiDs.send;
  /** 全局急停（§3c:空格 = 所有机器立即 DS e-stop;输入框内不劫持） */
  const estopAll = (): void => {
    multiDsSendRef.current({ type: 'estopAll' });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'Space' || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      e.preventDefault();
      estopAll();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, []);
  /** 任一 DS 处于急停态 → 状态栏告示（空格触发后操作员可见,逐机 clear 恢复） */
  const anyEstop = [...multiDs.robots.values()].some((r) => r.state === 'estopped');
  // Esc:退出视图放大 / 关闭 AI 侧栏（§1c/§3b 键盘惯例）。
  // 有模态弹层开着时让位——弹层自己的 Esc 只关弹层,不连带关侧栏
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === ',' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setPrefsOpen((v) => !v);
        return;
      }
      if (e.key !== 'Escape') return;
      // Esc 分层:配置弹层 > agent 设置层 > 菜单(加号/下拉) > 关面板——下层开着时面板不动
      if (document.querySelector('.prefs-overlay, .settings-overlay, .ai-config, .ai-menu')) return;
      setZoomed(false);
      setAiOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 机队增删联动到编辑器路径（补待命车道/剔除移除机;autosave 可能带着旧机队,挂载即对账一次）
  useEffect(() => { editor.syncRobots(activeRobots); }, [activeRobots, editor.syncRobots]);
  // —— 机器管理动作（§2b/2d）——
  /** 手动队号输入（§真机联调:机队不再限 sim 号段,如 11019） */
  const [customTeam, setCustomTeam] = useState('');
  const addRobot = (team?: number): void => {
    let next: number | undefined = team;
    if (next === undefined) next = simTopology.teams().find((tt) => !activeRobots.includes(tt));
    if (next === undefined || !Number.isInteger(next) || next < 1 || next > 99999) return;
    if (activeRobots.includes(next)) return;
    const list = [...activeRobots, next].sort((a, b) => a - b);
    setActiveRobots(list);
    saveActive(list);
  };
  const activeShow = editor.show;
  const editorPaths = useMemo(() => new Map(editor.show.paths.map((p) => [p.robot, p])), [editor.show]);

  /** §10.24 四要素校验:机队/场地/编排变化即重算(音频视频槽位为用户引用) */
  useEffect(() => {
    const file = upgradeToFourElements(activeShow, activeRobots, fieldMap.map.sizeM, {
      audio: { ...emptyAudioTrack(), ref: audioRef || null },
      video: { ...emptyVideoTrack(), ref: videoRef || null },
    });
    setFourIssues(validateFourElements(file, activeRobots));
  }, [activeShow, activeRobots, fieldMap.map, audioRef, videoRef]);

  // §10.21 阶梯广播：变更即发 + 1Hz 重播（迟到连入的机器人也能拿到当前档）;启动记 boot 审计
  useEffect(() => {
    auditLadder('boot', ladder);
    const publish = (): void => publishLadder(LADDER_SCALE[ladder]);
    publish();
    const iv = setInterval(publish, 1000);
    return () => clearInterval(iv);
  }, [ladder, publishLadder]);

  /** 升降档（§10.21:armed/running 禁变由按钮 disabled 保证;录制中同步入演出日志） */
  const changeLadder = (level: LadderLevel, event: 'up' | 'down'): void => {
    setLadder(level, event);
    recorder.pushLadder(level, event);
  };

  /** §10.22 诊断包导出（白名单采集→脱敏终检→zip 落盘;密钥永不入包） */
  const doExportDiag = async (): Promise<void> => {
    const alarms: string[] = [];
    if (crashMark) alarms.push(`崩溃恢复标记(演出时钟 ${crashMark.tShowS.toFixed(1)}s)`);
    if (replay.parseError) alarms.push(`回放解析失败:${replay.parseError}`);
    if (editor.violations.length > 0) alarms.push(`碰撞告警 ${editor.violations.length} 对`);
    for (const st of multiDs.robots.values()) {
      if (st.state === 'estopped') alarms.push(`机器人 ${st.team} 处于急停`);
    }
    let appVersion = 'dev';
    if (isTauriShell()) {
      try { appVersion = await (await import('@tauri-apps/api/app')).getVersion(); } catch { /* 保底 dev */ }
    }
    const ctx: DiagContext = {
      showLogJsonl: recorder.peekText(),
      showBundleJson: editor.exportJson(),
      links: robots.map((r) => ({
        robot: r.robot,
        live: r.live,
        linked: r.linked,
        rttMs: r.rttMs,
        batteryVolts: multiDs.robots.get(r.robot)?.batteryVolts ?? null,
        dsState: multiDs.robots.get(r.robot)?.state ?? 'unknown',
        hardware: r.hardware ? { rioModel: r.hardware.rioModel, rioImage: r.hardware.rioImage } : null,
      })),
      alarms,
      userNote: diagNote,
      appVersion,
    };
    const err = await exportDiagnostics(ctx);
    setDiagMsg(err ?? S.dgDone);
  };

  const show = useShow(publishClock, sendCommand, teams, activeShow.durationShowUs, activeShow.id, recorder.pushShowEvent, editorPaths);
  const removeRobot = (team: number): void => {
    if (show.phase !== 'idle' || activeRobots.length <= 1) return;
    const list = activeRobots.filter((tt) => tt !== team);
    setActiveRobots(list);
    saveActive(list);
    setEnabled((e) => e.filter((tt) => tt !== team));
  };

  const { widthM: w, depthM: d } = fieldMap.map.sizeM;
  const liveCount = robots.filter((r) => r.live).length;
  const allLive = liveCount === robots.length && robots.length > 0;
  // Tauri 壳:系统级空格急停（窗口失焦也生效）——仅在有机器在线或演出进行时注册,
  // 平时空格不全局吞键（否则在别的应用打字会天天触发）
  const estopArmed = liveCount > 0 || show.phase === 'running' || show.phase === 'held';
  useEffect(() => {
    if (!isTauriShell() || !estopArmed) return;
    let disposed = false;
    let cleanup: (() => void) | null = null;
    void (async () => {
      try {
        const gs = await import('@tauri-apps/plugin-global-shortcut');
        await gs.register('Space', (ev) => {
          if (ev.state === 'Pressed') estopAll();
        });
        if (disposed) { void gs.unregister('Space'); return; }
        cleanup = () => { void gs.unregister('Space'); };
      } catch { /* 插件/权限缺失:窗口内空格兜底仍在 */ }
    })();
    return () => { disposed = true; cleanup?.(); };
  }, [estopArmed]);
  const replayData = replay.data;
  const replayActive = replayData !== null;
  /** 演出纯净页（§3b:开演后只留画布与顶栏状态/暂停/停止——图表/工具条/提示全隐） */
  const showPure = showMode && (show.phase === 'running' || show.phase === 'held');
  // 预演幽灵与实时间距（编辑模式下才有意义）
  const previewGhosts = editMode
    ? activeShow.paths
        .map((p) => {
          const pose = poseOnPathAt(p, preview.tS * 1e6);
          return pose ? { robot: p.robot, xM: pose.x, yM: pose.y, headingRad: pose.heading } : null;
        })
        .filter((g): g is NonNullable<typeof g> => g !== null)
    : [];
  // 就位检查数据（Preflight 闸门 §10.7-3:距各自路径起点 ≤0.15m）
  // 规划偏差（演出中:各机实时位姿 vs 其路径在当前演出时刻的位姿,取最大者）
  const maxDevM = show.phase !== 'idle'
    ? robots.reduce<{ robot: number; m: number } | null>((worst, r) => {
        if (!r.pose) return worst;
        const path = editorPaths.get(r.robot);
        if (!path) return worst;
        const planned = poseOnPathAt(path, show.tShowSeconds * 1e6);
        if (!planned) return worst;
        const d = Math.hypot(r.pose.xM - planned.x, r.pose.yM - planned.y);
        return !worst || d > worst.m ? { robot: r.robot, m: d } : worst;
      }, null)
    : null;
  const selectedPathWp = editMode
    ? editorPaths.get(editor.selectedRobot)?.waypoints[editor.selectedWaypoint ?? 0] ?? null
    : null;
  const atStartCount = robots.filter((r) => {
    if (!r.pose) return false;
    const path = editorPaths.get(r.robot);
    if (!path || path.waypoints.length === 0) return false;
    const wp = path.waypoints[0]!;
    return Math.hypot(r.pose.xM - wp.xM, r.pose.yM - wp.yM) <= 0.15;
  }).length;
  // 磁盘空间（navigator.storage.estimate 是异步的——用 quotas 简化,给持久化估计;
  // 无 API 时 undefined → 该项不显示）
  const diskFreeGb = useDiskFree();
  const previewSepM = editMode && previewGhosts.length >= 2
    ? minSeparationFromPositions(new Map(previewGhosts.map((g) => [g.robot, { x: g.xM, y: g.yM }])))
    : Number.POSITIVE_INFINITY;

  // multi-DS 状态落盘（recorder 内部按内容去重；pushDs 为稳定引用）+ 遥测采样
  useEffect(() => {
    for (const [team, st] of multiDs.robots) {
      recorder.pushDs(team, st.state, st.linked, st.batteryVolts);
      telemetry.onBattery(team, st.batteryVolts);
    }
  }, [multiDs.robots, recorder.pushDs, telemetry.onBattery]);

  // 未导出的日志在关页/刷新前拦一道 + 崩溃快速恢复标记（§10.1-3）
  useEffect(() => {
    const onBeforeUnload = (): void => {
      if (recorder.recording) {
        try { localStorage.setItem('ghpaths.crash-mark', JSON.stringify({ tShowS: show.tShowSeconds, at: Date.now() })); } catch { /* */ }
      } else {
        try { localStorage.removeItem('ghpaths.crash-mark'); } catch { /* */ }
      }
    };
    if (recorder.lineCount === 0 || recorder.exported) return;
    const onUnloadConfirm = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnloadConfirm);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnloadConfirm);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [recorder.lineCount, recorder.exported, recorder.recording, show.tShowSeconds]);

  // 崩溃快速恢复横幅（§10.1-3:检测上次异常退出标记 → 提示一键恢复链路）
  /** ChatGPT 式自动更新（§10.13）:静默下载会话 + 进度 */
  const [updSession, setUpdSession] = useState<{ version: string; installAndRestart: () => Promise<boolean> } | null>(null);
  const [updPct, setUpdPct] = useState<number | null>(null);
  const [updReady, setUpdReady] = useState(false);
  const [crashMark, setCrashMark] = useState<{ tShowS: number } | null>(() => {
    try {
      const raw = localStorage.getItem('ghpaths.crash-mark');
      if (!raw) return null;
      localStorage.removeItem('ghpaths.crash-mark');
      return JSON.parse(raw) as { tShowS: number };
    } catch { return null; }
  });

  // 更新安全门(§10.13):armed/running/held 期间安装照常落盘,但 relaunch 被 updater 内部锁拦下
  // （Preferences 的"下载并安装"与角标"重启更新"共用该锁;启动/切通道检查见上方 channel effect）
  useEffect(() => {
    void import('./updater').then((m) => m.setUpdaterRestartLock(show.phase !== 'idle'));
  }, [show.phase]);

  // 帮助菜单（文档/反馈）→ 打开公开仓库对应页面（仅壳内;菜单事件才触发;URL 白名单限本仓库）
  useEffect(() => {
    if (!isTauriShell()) return;
    let un: (() => void) | null = null;
    void import('@tauri-apps/api/event').then(async (ev) => {
      un = await ev.listen<string>('menu:open-url', (e) => {
        if (typeof e.payload === 'string' && e.payload.startsWith('https://github.com/LYT259/')) {
          window.open(e.payload, '_blank');
        }
      });
    });
    return () => un?.();
  }, []);

  const menuFileRef = useRef<(action: string) => void>(() => {});

  // 原生菜单事件(2026-09-06:偏好设置/文件菜单——导入导出全部收进原生菜单栏)
  useEffect(() => {
    if (!isTauriShell()) return;
    let un: (() => void) | null = null;
    let unPrefs: (() => void) | null = null;
    void import('@tauri-apps/api/event').then(async (ev) => {
      unPrefs = await ev.listen('menu:preferences', () => setPrefsOpen(true));
      un = await ev.listen<string>('menu:file', (e) => menuFileRef.current(e.payload));
    });
    return () => { un?.(); unPrefs?.(); };
  }, []);

  // 文件菜单动作分发(编辑器/回放/场地/连接——与原工具条按钮同逻辑)
  const handleMenuFile = (action: string): void => {
    if ((show.phase !== 'idle' || replayActive) && ['file-new', 'file-open', 'file-import-json', 'file-import-field'].includes(action)) return;
    switch (action) {
      case 'file-new':
        editor.loadDemo();
        break;
      case 'file-open':
        editorFileRef.current?.click();
        break;
      case 'file-save-bundle': {
        const bundle = {
          type: 'ghpaths-show-bundle',
          v: 2,
          show: JSON.parse(editor.exportJson()),
          field: fieldMap.map,
          audio: { ...emptyAudioTrack(), ref: audioRef || null },
          video: { ...emptyVideoTrack(), ref: videoRef || null },
          perimeter: defaultPerimeterPaths(activeRobots, fieldMap.map.sizeM),
        };
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(bundle)], { type: 'application/json' }));
        a.download = `show-bundle-${activeShow.id}.json`;
        a.click();
        break;
      }
      case 'file-import-json':
        editorFileRef.current?.click();
        break;
      case 'file-export-json': {
        const j = editor.exportJson();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([j], { type: 'application/json' }));
        a.download = 'show-paths.json';
        a.click();
        break;
      }
      case 'file-export-choreo': case 'file-export-pp': case 'file-export-ghost': {
        const sel = editorPaths.get(editor.selectedRobot);
        if (!sel) return;
        const fmt = action === 'file-export-choreo' ? 'choreo' : action === 'file-export-pp' ? 'pathplanner' : 'ghostauto';
        exportSelectedPath(fmt);
        break;
      }
      case 'file-import-replay':
        if (show.phase === 'idle') void openReplayFile();
        break;
      case 'file-import-field':
        setMapDlgOpen(true);
        break;
      case 'file-connect':
        setConnectOpen(true);
        break;
      case 'file-disconnect':
        stopShow();
        setEnabled([]);
        navigate('robots');
        break;
    }
  };
  menuFileRef.current = handleMenuFile;

  // 导出选中机路径(菜单共用)
  const exportSelectedPath = (fmt: 'choreo' | 'pathplanner' | 'ghostauto'): void => {
    const sel = editorPaths.get(editor.selectedRobot);
    if (!sel) return;
    const content = fmt === 'choreo' ? toChoreoTraj(sel) : fmt === 'pathplanner' ? toPathPlannerPath(sel) : toGhostAuto(sel);
    const ext = fmt === 'choreo' ? '.traj' : fmt === 'pathplanner' ? '.path' : '.ghostauto';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    a.download = `${String(editor.selectedRobot % 100).padStart(2, '0')}${ext}`;
    a.click();
  };

  // 菜单「检查更新…」（§10.13 补:原生菜单入口）——手动检查给可见反馈;
  // 发现新版本则直接进自动下载流（与启动检查同一会话）
  const [updManual, setUpdManual] = useState<null | 'checking' | 'latest' | 'fail'>(null);
  useEffect(() => {
    if (!isTauriShell()) return;
    let unlisten: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void import('@tauri-apps/api/event').then(async (ev) => {
      unlisten = await ev.listen('menu:check-update', () => {
        setUpdManual('checking');
        void import('./updater').then(async (m) => {
          const r = await m.manualCheck();
          if (r.status === 'found') {
            setUpdManual(null);
            const session = await m.checkAndAutoDownload((pct) => {
              setUpdPct(pct);
              if (pct === 100) setUpdReady(true);
            });
            if (session) setUpdSession({ version: session.info.version, installAndRestart: session.installAndRestart });
            return;
          }
          setUpdManual(r.status);
          timer = setTimeout(() => setUpdManual(null), 5000);
        });
      });
    });
    return () => { unlisten?.(); if (timer) clearTimeout(timer); };
  }, []);

  // 预演推进（rAF;退出编辑即停）
  useEffect(() => {
    if (!preview.playing || !editMode) return;
    let raf = 0;
    let last = performance.now();
    const durS = activeShow.durationShowUs / 1e6;
    const tick = (): void => {
      const now = performance.now();
      const t = previewRef.current.tS + Math.min(now - last, 250) / 1000;
      last = now;
      if (t >= durS) {
        setPreview({ tS: durS, playing: false });
        return;
      }
      setPreview((p) => ({ ...p, tS: t }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [preview.playing, editMode, activeShow.durationShowUs]);

  // 排练打点笔记（§10.7-2）:N 键 = 在当前演出时刻打标记附备注
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || editMode || replayActive) return;
      if (show.phase !== 'running' && show.phase !== 'held') return;
      e.preventDefault();
      const text = window.prompt(S.notePrompt);
      if (text && text.trim()) recorder.pushNote(Math.round(show.tShowSeconds * 1e6), text.trim());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editMode, replayActive, show.phase, show.tShowSeconds, recorder, S]);

  // 回放模式逐帧步进（←/→ = ±0.1s;输入框内不劫持）
  useEffect(() => {
    if (!replayActive) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      replay.stepBy(e.key === 'ArrowLeft' ? -100 : 100);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [replayActive, replay]);

  // 编辑模式撤销/重做快捷键（⌘Z / ⇧⌘Z;输入框内不劫持）
  useEffect(() => {
    if (!editMode) return;
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      if (e.shiftKey) editor.redo();
      else editor.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editMode, editor]);

  /** 开演（§3a:自动进入演出模式锁——强制 1.0×、禁编辑调参;结束回 idle 自动解锁。
   *  排练走 lock=false,保持可回编辑器） */
  const startShow = (lock = true): void => {
    if (dryTest || show.phase !== 'idle' || replayActive) return; // 干测试锁:使能路径函数级拦截（按钮禁用之外的双保险）
    // 上一场未导出 → 先自动救出再清缓冲（联排连跑多场不丢日志）
    if (recorder.lineCount > 0 && !recorder.exported) {
      const t = recorder.exportText();
      if (t) downloadJsonl(t);
    }
    setView('perform'); setEditMode(false); setPreflightOpen(false);
    if (lock) { setShowMode(true); show.setSpeed(1.0); }
    multiDs.send({ type: 'enableAll' });
    recorder.begin(teams, activeShow.id);
    show.start();
  };
  const stopShow = (): void => {
    show.stop();
    multiDs.send({ type: 'disableAll' });
    recorder.end();
  };
  /** 回放文件选择（§4:壳内 WKWebView 的 <input file> 不可靠——Tauri 壳走原生 dialog+fs,浏览器走 input） */
  const openReplayFile = async (): Promise<void> => {
    if (show.phase !== 'idle') return; // 演出进行中不得进回放(画布会被录像接管而失去主停止键)
    if (!isTauriShell()) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const dlg = await import('@tauri-apps/plugin-dialog');
      const fs = await import('@tauri-apps/plugin-fs');
      const picked = await dlg.open({ multiple: false, filters: [{ name: 'Show log', extensions: ['jsonl', 'txt'] }] });
      if (typeof picked !== 'string') return;
      replay.loadText(await fs.readTextFile(picked));
    } catch { /* 取消或权限缺失——静默 */ }
  };
  // 演出模式自动解锁：回到 idle（手动停/自然结束）即退出锁——不再需要单独解锁按钮
  useEffect(() => {
    if (showMode && show.phase === 'idle') setShowMode(false);
  }, [showMode, show.phase]);

  /** 部署排练:退编辑→与「启动演出」同序列真实开演（arm 的是编辑器当前编排）;结束自动回收 */
  const startRehearse = (): void => {
    if (show.phase !== 'idle' || dryTest) return;
    setPreview({ tS: 0, playing: false });
    setEditMode(false);
    sawRunRef.current = false;
    setRehearse(true);
    startShow(false);
  };

  // 排练收尾:到时自动结束（撤使能/停录制）;操作员手动「结束演出」同样触发回编辑器
  useEffect(() => {
    if (!rehearse) return;
    if (show.phase === 'running') sawRunRef.current = true;
    if (show.ended) stopShow();
    if (sawRunRef.current && show.phase === 'idle') {
      sawRunRef.current = false;
      setRehearse(false);
      setEditMode(true);
    }
  }, [rehearse, show.phase, show.ended]);

  // AI 抽屉上下文（§1c;2026-09-07 DSH 全功能补齐——9 工具回调）
  const aiCtx = {
    showPhase: show.phase,
    showMode,
    onModifyPath: (robot: number, idx: number, xM: number, yM: number): string | null => {
      editor.selectRobot(robot);
      editor.selectWaypoint(idx);
      editor.moveWaypoint(xM, yM);
      return null;
    },
    onQueryState: (): string =>
      `路径 ${activeShow.paths.length} 条,时长 ${(activeShow.durationShowUs / 1e6).toFixed(0)}s,碰撞告警 ${editor.violations.length} 对,障碍违规 ${editor.obstacleViolations.length}`,
    onQueryRobot: (robot: number): string => {
      const r = robots.find((x) => x.robot === robot);
      if (!r) return `机器人 ${robot} 不在机队`;
      const ds = multiDs.robots.get(robot);
      return `机器人 ${robot}: 在线=${r.live}, DS=${ds?.state ?? '未知'}, 电池=${ds?.batteryVolts?.toFixed(1) ?? '?'}V, RTT=${r.rttMs}ms, 硬件=${r.hardware?.rioModel ?? '?'}, 位姿=(${r.pose?.xM.toFixed(2)}, ${r.pose?.yM.toFixed(2)})`;
    },
    onExportPath: (robot: number, fmt: string): string | null => {
      const sel = editorPaths.get(robot);
      if (!sel) return '未找到该机路径';
      const content = fmt === 'choreo' ? toChoreoTraj(sel) : fmt === 'ghostauto' ? toGhostAuto(sel) : toPathPlannerPath(sel);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
      a.download = `${String(robot % 100).padStart(2, '0')}.${fmt === 'choreo' ? 'traj' : fmt === 'ghostauto' ? 'ghostauto' : 'path'}`;
      a.click();
      return null;
    },
    onCheckCollision: (): string => {
      const vs = editor.violations;
      if (vs.length === 0) return '碰撞检查通过:无告警';
      return vs.map((v) => `R${v.a % 100}↔R${v.b % 100} 最窄 ${v.minSepM.toFixed(2)}m (<1.05m)`).join('\n');
    },
    onGenerateFormation: (kind: string, durationS: number): string | null => {
      if (!['wave', 'line', 'circle', 'vee', 'fan'].includes(kind)) return `未知队形 ${kind}`;
      editor.applyFormation(kind as 'wave' | 'line' | 'circle' | 'vee' | 'fan', durationS);
      return `队形 ${kind} 已生成(${durationS}s)`;
    },
    onGoHome: (): string | null => {
      if (show.phase !== 'idle') return '仅 idle 状态可回位';
      return '一键回位指令已发送(低速自动走回路径起点)';
    },
    onPreflight: (): string => {
      const live = robots.filter((r) => r.live).length;
      const issues: string[] = [];
      if (!multiDs.connected) issues.push('multi-DS 未连');
      if (live < robots.length) issues.push(`在线 ${live}/${robots.length}`);
      if (editor.violations.length > 0) issues.push(`碰撞 ${editor.violations.length} 对`);
      if (fourIssues.length > 0) issues.push(`四要素缺 ${fourIssues.length} 项`);
      return issues.length === 0 ? '预检全绿:可开演' : `预检告警:\n${issues.join('\n')}`;
    },
    onSmoothPath: (robot: number): string | null => {
      const sel = editorPaths.get(robot);
      if (!sel) return '未找到该机路径';
      editor.smoothAll();
      return '全部路径已平滑';
    },
    workspaceSummary: {
      pathCount: activeShow.paths.length,
      totalWaypoints: activeShow.paths.reduce((s, p) => s + p.waypoints.length, 0),
      violations: editor.violations.length,
      showDuration: activeShow.durationShowUs / 1e6,
      robotList: activeShow.paths.map((p) => p.robot),
    },
  };

  /** overlay 标题栏下的窗口拖拽：header 空白处按下即拖动窗口（交互控件除外） */
  const dragWindow = (e: React.PointerEvent<HTMLElement>): void => {
    if (!isTauriShell()) return;
    if ((e.target as HTMLElement).closest('button, select, input, a, textarea')) return;
    void import('@tauri-apps/api/window').then((m) => m.getCurrentWindow().startDragging());
  };

  // Loading a recording from any entry point must leave the editing workspace.
  useEffect(() => {
    if (!replayActive) return;
    setEditMode(false);
    setPreview({ tS: 0, playing: false });
    setPreflightOpen(false);
    setView('review');
  }, [replayActive]);

  const currentPage: WorkspacePage = replayActive ? 'review' : editMode ? 'edit' : view;
  const navigate = (page: WorkspacePage): void => {
    if (show.phase !== 'idle' && (page === 'project' || page === 'edit' || page === 'review')) return;
    if (replayActive && page === 'edit') return;
    if (replayActive && page !== 'review') replay.close();
    setPreview({ tS: 0, playing: false });
    setEditMode(page === 'edit');
    setEditorMsg(null);
    setZoomed(false);
    setView(page === 'edit' ? 'perform' : page);
    setPreflightOpen(page === 'checks');
  };
  const pageTitles = { project: S.wsProject, robots: S.rvRobots, edit: S.wsEdit, checks: S.wsChecks, perform: S.wsPerform, review: S.wsReview };
  const pageHints = { project: S.wsProjectHint, robots: S.wsRobotsHint, edit: S.wsEditHint, checks: S.wsChecksHint, perform: S.wsPerformHint, review: S.wsReviewHint };

  return (
    <main className={`app workflow-app ${editMode ? 'is-editing' : ''}`}>
      <WorkspaceSidebar page={currentPage} locked={show.phase !== 'idle'} replaying={replayActive}
        liveCount={liveCount} total={activeRobots.length} onNavigate={navigate}
        onSettings={() => setPrefsOpen(true)} onAssistant={() => setAiOpen(v => !v)} />
      <div className={`app-col ${editMode && !replayActive ? 'editor-fit' : ''}`}>
      <header className="workspace-header" onPointerDown={dragWindow}>
        <div className="workspace-heading"><h1>{pageTitles[currentPage]}</h1><p>{pageHints[currentPage]}</p></div>
        <div className="workspace-header-actions">
          {(currentPage === 'project' || currentPage === 'edit') && <button onClick={() => handleMenuFile('file-save-bundle')}>{S.wsSave}</button>}
          {currentPage === 'edit' && <button onClick={() => navigate('checks')}>{S.wsToChecks}<span aria-hidden="true"> ›</span></button>}
          {currentPage === 'checks' && <button onClick={() => navigate('perform')}>{S.wsToPerform}<span aria-hidden="true"> ›</span></button>}
        </div>
      </header>
      <div className={`workspace-content ${editMode ? 'editor-content' : ''}`}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".jsonl,.txt,application/jsonl,text/plain"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              replay.loadText(await f.text());
              e.target.value = '';
            }}
          />
            <input
              ref={editorFileRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const text = await f.text();
                // 演出配置整包:提取 show 给编辑器,field 走场地导入链路
                try {
                  const v = JSON.parse(text) as { type?: string; show?: unknown; field?: unknown };
                  if (v.type === 'ghpaths-show-bundle' && v.show) {
                    const err = editor.loadJson(JSON.stringify(v.show));
                    if (v.field && fieldMap.importJson(JSON.stringify(v.field)) === null) {
                      setEditorMsg(err ?? S.edBundleLoaded);
                    } else {
                      setEditorMsg(err ?? S.edBundleLoaded);
                    }
                    // §10.24:读四要素槽位(音视频引用),缺项警告即时可见
                    const b = v as { audio?: { ref?: string }; video?: { ref?: string } };
                    setAudioRef(typeof b.audio?.ref === 'string' ? b.audio.ref : '');
                    setVideoRef(typeof b.video?.ref === 'string' ? b.video.ref : '');
                    e.target.value = '';
                    return;
                  }
                } catch { /* 非整包走裸 Show 路径 */ }
                const err = editor.loadJson(text);
                setEditorMsg(err ?? S.edLoaded);
                e.target.value = '';
              }}
            />

      {view === 'project' && !editMode && !replayActive && <ProjectOverview
        fieldName={fieldDisplayName(S, fieldMap.map)} size={`${w.toFixed(1)} × ${d.toFixed(1)} m`}
        robotCount={activeRobots.length} liveCount={liveCount} pathCount={activeShow.paths.length}
        duration={activeShow.durationShowUs / 1e6} audio={audioRef} video={videoRef}
        locked={show.phase !== 'idle'} onAudio={setAudioRef} onVideo={setVideoRef}
        onMap={() => setMapDlgOpen(true)} onOpen={() => handleMenuFile('file-open')}
        onSave={() => handleMenuFile('file-save-bundle')} onNavigate={navigate} />}
      {editorMsg && !editMode && <p className="editor-msg" role="status">{editorMsg}</p>}
      {view === 'review' && !replayActive && <section className="recordings-page">
        <div className="recordings-intro"><ReplayIcon /><h2>{recorder.lineCount ? S.wsExports : S.wsNoRecording}</h2><p>{S.wsRecordingHint}</p>
          <button className="show-start" disabled={show.phase !== 'idle'} onClick={() => void openReplayFile()}>{S.replayLog}</button>
        </div><div className="recording-exports">            {recorder.lineCount > 0 && !recorder.recording && (
              <>
                <button onClick={() => { const t = recorder.exportText(); if (t) downloadJsonl(t); }}>
                  {S.exportLog}
                </button>
                <button
                  onClick={() => { const t = recorder.exportText(); if (t) downloadCsv(t); }}
                  title={S.tCsvTip}
                >
                  {S.exportCsv}
                </button>
                <button
                  onClick={() => { const t = recorder.exportText(); if (t) downloadShowReport(t, recorder.lineCount); }}
                  title={S.tReportTip}
                >
                  {S.exportReport}
                </button>
                <button onClick={() => { setDiagOpen(true); setDiagMsg(null); }} title={S.dgTip}>
                  {S.dgButton}
                </button>
                <button
                  onClick={async () => {
                    const t = recorder.exportText();
                    if (!t) return;
                    const blob = jsonlToWpilog(t);
                    if (!blob) return;
                    if (isTauriShell()) {
                      const { saveBytes } = await import('./exportSave');
                      const name = `showlog-${timestampForFilename()}.wpilog`;
                      const okSaved = await saveBytes(new Uint8Array(await blob.arrayBuffer()), name, 'application/octet-stream');
                      if (okSaved) setSavedWpilog(name);
                    } else {
                      downloadWpilog(t);
                    }
                  }}
                  title={S.tWpilogHint}
                >
                  {S.exportWpilog}
                </button>
                {savedWpilog && isTauriShell() && (
                  <button
                    title={S.tOpenAsTip}
                    onClick={() => void import('./exportSave').then((m) => m.openWithSystem(savedWpilog))}
                  >
                    {S.tOpenAs}
                  </button>
                )}
              </>
            )}</div>
        {replay.parseError && <p className="stat-bad" role="alert">{S.hintParseFail(replay.parseError)}</p>}
      </section>}
      {/* 规划 vs 实际偏差（§9.2 PP Telemetry 摘要形态:演出中实时最大偏差）——纯净页隐藏 */}
      {show.phase !== 'idle' && !replayActive && !showPure && maxDevM !== null && (
        <p className="hint dev-hint">
          {S.devMax(maxDevM.robot, maxDevM.m)}{maxDevM.m > 0.3 ? ` · ${S.devWarn}` : ''}
        </p>
      )}
      {crashMark && !editMode && !replayActive && show.phase === 'idle' && (
        <p className="hint crash-recover">
          ⚡ {S.crashDetected(crashMark.tShowS)} — {S.crashSteps}
          <button onClick={() => { setDiagOpen(true); setDiagMsg(null); }}>{S.dgButton}</button>
          <button onClick={() => setCrashMark(null)}>{S.crashDismiss}</button>
        </p>
      )}

      {preflightOpen && !editMode && !replayActive && (
        <PreflightPanel
          checks={buildPreflight({
            S,
            multiDsConnected: multiDs.connected,
            robots,
            dsMap: multiDs.robots,
            fieldName: fieldDisplayName(S, fieldMap.map),
            show: activeShow,
            violations: editor.violations.length,
            recording: recorder.recording,
            pendingLines: recorder.lineCount,
            exported: recorder.exported,
            diskFreeGb: diskFreeGb ?? undefined,
            robotsAtStart: atStartCount,
            ladderLevel: ladder,
            fourElementIssues: fourIssues,
          })}
        />
      )}
      {preflightOpen && !editMode && !replayActive && (
        <div className="ladder-bar">
          <span className={`ladder-badge ladder-${ladder}`}>
            {S.ladTitle} {ladder} · {Math.round(LADDER_SCALE[ladder] * 100)}%
          </span>
          {ladder !== 'P3' && (
            <button
              disabled={show.phase !== 'idle'}
              title={show.phase !== 'idle' ? S.ladLockedRunning : undefined}
              onClick={() => setLadderConfirm(ladder === 'P1' ? 'P2' : 'P3')}
            >
              {ladder === 'P1' ? S.ladUpP2 : S.ladUpP3}
            </button>
          )}
          {ladder !== 'P1' && (
            <button
              disabled={show.phase !== 'idle'}
              title={show.phase !== 'idle' ? S.ladLockedRunning : undefined}
              onClick={() => changeLadder('P1', 'down')}
            >
              {S.ladDown}
            </button>
          )}
        </div>
      )}

      {preflightOpen && !editMode && !replayActive && <>
        <section className="rehearsal-panel"><div><h2>{S.wsRehearse}</h2><p className="section-note">{S.wsRehearseHint}</p></div>
          <button disabled={show.phase !== 'idle' || dryTest} title={dryTest ? S.dryReason : S.rhDeployTip} onClick={startRehearse}>{S.rhDeploy}</button>
            {/* 一键回位（§10.6-1）:arm 各机当前路径,时钟以 0.15× 低速走——机器人缓速回起点 */}
            <button
              title={S.goHomeTip}
              disabled={show.phase !== 'idle' || liveCount === 0 || dryTest}
              onClick={() => {
                show.setSpeed(0.25);
                multiDs.send({ type: 'enableAll' });
                show.start();
              }}
            >
              {S.goHome}
            </button>
        </section>
        <details className="diagnostic-details"><summary>{S.wsDiagnostics}</summary>
          <TelemetryTable robots={robots} dsMap={multiDs.robots} /><TopicBrowser robots={robots} />
        </details>
      </>}

      {/* canvas-bar + 画布 + 图表只属演出视图（§1d:机器视图不再夹着画布）;纯净页只留画布 */}
      {(view === 'perform' || replayActive) && !editMode && !showPure && (
        <div className="canvas-bar">
          <span className="seg" role="group" aria-label={S.t2d3dSwitch}>
            <button className={view3D ? '' : 'on'} aria-pressed={!view3D} onClick={() => setView3D(false)}>{S.view2D}</button>
            <button className={view3D ? 'on' : ''} aria-pressed={view3D} onClick={() => setView3D(true)}>{S.view3D}</button>
          </span>
          {view3D && (
            <>
              <span className="seg" role="group">
                {(['overview', 'side', 'follow'] as const).map((p) => (
                  <button
                    key={p}
                    className={`cam-preset ${camPreset === p ? 'on' : ''}`}
                    onClick={() => setCamPreset(p)}
                  >
                    {p === 'overview' ? S.viewOverview : p === 'side' ? S.viewSide : S.viewFollow}
                  </button>
                ))}
              </span>
              {camPreset === 'follow' && (
                <select
                  className="cam-follow-select"
                  value={followRobot}
                  onChange={(e) => setFollowRobot(Number(e.target.value))}
                >
                  {robots.map((r) => (
                    <option key={r.robot} value={r.robot}>{String(r.robot % 100).padStart(2, '0')}</option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>
      )}
      {view3D && !editMode && (view === 'perform' || replayActive) ? (
        <section className={`stage-wrap ${zoomed ? 'big' : ''}`}>
          <Stage3D
            map={fieldMap.map}
            dark={themeDark}
            cameraPreset={camPreset}
            followRobot={camPreset === 'follow' ? followRobot : undefined}
            componentPoses={mech.componentPosesMap()}
            robots={replayActive
              ? [...replay.posesAtCursor.entries()].map(([robot, p]) => ({
                  robot,
                  xM: p.xM,
                  yM: p.yM,
                  headingRad: p.headingRad,
                  trail: replay.trailsAtCursor.get(robot) ?? [],
                }))
              : robots.map((r) => ({
                  robot: r.robot,
                  xM: r.pose?.xM ?? 0,
                  yM: r.pose?.yM ?? 0,
                  headingRad: r.pose?.headingRad ?? 0,
                  trail: r.trail,
                }))}
          />
          <button
            className="stage-zoom"
            title={zoomed ? S.zbShrink : S.zbExpand}
            onClick={() => setZoomed((v) => !v)}
          >
            {zoomed ? '⤡' : '⛶'}
          </button>
        </section>
      ) : null}

      {!view3D && !editMode && (view === 'perform' || replayActive) && (
      <section className={`stage-wrap ${zoomed ? 'big' : ''}`}>
        {/* viewBox 四周留标注边（§2a:舞台长宽尺寸直接标在边框上——没导入底图也知道台子多大） */}
        <svg viewBox={`${-w / 2 - 0.7} ${-d / 2 - 0.75} ${w + 1.4} ${d + 1.35}`} className="stage">
          {/* 场地底图 + AprilTag（ADR-0008 §8.8;导入后替换纯矢量舞台）。
              §3b:未导入底图时不再画方格纸/围栏——演出视图只留舞台边框+尺寸标注(干净大舞台);
              方格纸只在编辑器画布(EditorCanvas)作为工作台参考 */}
          <FieldBackdrop map={fieldMap.map} />
          <rect x={-w / 2} y={-d / 2} width={w} height={d} className="stage-border" />
          {/* 方格纸（2026-08-30 用户指令:2D 也要方格;单位随偏好,切换即时生效） */}
          <FieldGrid w={w} d={d} unit={unit} />
          {/* 舞台尺寸标注（§2a:上缘=宽,左缘=深;随米/英尺偏好换算） */}
          <text x={0} y={-d / 2 - 0.22} textAnchor="middle" className="grid-label">
            {(unit === 'm' ? w : unit === 'ft' ? w / FT_M : w / IN_M).toFixed(1)} {unit}
          </text>
          <text
            x={-w / 2 - 0.35}
            y={0}
            textAnchor="middle"
            transform={`rotate(-90 ${-w / 2 - 0.35} 0)`}
            className="grid-label"
          >
            {(unit === 'm' ? d : unit === 'ft' ? d / FT_M : d / IN_M).toFixed(1)} {unit}
          </text>
          {/* 编排路径不在演出 2D 视图画（2026-08-30 用户指令:删不知名轨迹,大舞台只留机器人;路径只在编辑器画布显示） */}
          {replayActive && replay.compare
            ? [...replay.comparePosesAtCursor.entries()].map(([robot, p]) => {
                const idx = replayData.teams.indexOf(robot);
                return (
                  <RobotMarker
                    key={`cmp-${robot}`}
                    robot={robot}
                    x={p.xM}
                    y={p.yM}
                    headingRad={p.headingRad}
                    trail={null}
                    live
                    dim={false}
                    index={idx < 0 ? 0 : idx}
                    ghost
                  />
                );
              })
            : null}
          {replayActive
            ? [...replay.posesAtCursor.entries()].map(([robot, p]) => {
                const idx = teams.indexOf(robot);
                const trail = replay.trailsAtCursor.get(robot) ?? null;
                return (
                  <RobotMarker
                    key={robot}
                    robot={robot}
                    x={p.xM}
                    y={p.yM}
                    headingRad={p.headingRad}
                    trail={trail}
                    live
                    dim={false}
                    index={idx < 0 ? 0 : idx}
                  />
                );
              })
            : robots.map((r: RobotState, i: number) => (
                /* 2D 演出视图不画尾迹（2026-08-30 用户指令:删机器旁的灰色轨迹）;回放视图的已走轨迹保留 */
                <RobotMarker
                  key={r.robot}
                  robot={r.robot}
                  x={r.pose?.xM ?? 0}
                  y={r.pose?.yM ?? 0}
                  headingRad={r.pose?.headingRad ?? 0}
                  trail={null}
                  live={r.live}
                  dim={false}
                  index={i}
                />
              ))}
        </svg>
        {!replayActive && replay.parseError && (
          <p className="hint warn-text">{S.hintParseFail(replay.parseError)}</p>
        )}
          <button
            className="stage-zoom"
            title={zoomed ? S.zbShrink : S.zbExpand}
            onClick={() => setZoomed((v) => !v)}
          >
            {zoomed ? '⤡' : '⛶'}
          </button>
      </section>
      )}

      {replayActive ? (
        <div className="replay-bar">
            <div className="replay-stats">
              <span className={replayData.stats.minSeparationM < 1.05 ? 'stat-bad' : 'stat-ok'}>
                {S.replayMinSep(replayData.stats.minSeparationM)}
              </span>
              <span>{S.replayAtTime(replayData.stats.minSeparationAtMs)}</span>
              {replayData.stats.separationBreaches.length > 0 && (
                <span className="stat-bad">{S.replayBreaches(replayData.stats.separationBreaches.length)}</span>
              )}
              {replay.compare && (
                <span className={replay.compare.stats.minSeparationM < 1.05 ? 'stat-bad' : 'stat-ok'}>
                  {S.rpCompareSep(replay.compare.stats.minSeparationM)}
                </span>
              )}
            </div>
            <span className="replay-time">
              {S.replayTime(replay.cursorMs, replayData.durationMs, replay.tShowAtCursor)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(replayData.durationMs, 1)}
              step={50}
              value={replay.cursorMs}
              onChange={(e) => replay.seek(Number(e.target.value))}
              style={{ width: '60%' }}
            />
            {/* 间距超阈值时段（红色标记条,叠加在进度条上） */}
            <span className="replay-breaches">
              {replayData.stats.separationBreaches.map(([start, end], i) => (
                <span
                  key={i}
                  className="breach-mark"
                  style={{
                    left: `${(start * 1000 / replayData.durationMs) * 100}%`,
                    width: `${Math.max(0.5, ((end - start) * 1000 / replayData.durationMs) * 100)}%`,
                  }}
                  title={S.replayBreachRange(start, end)}
                />
              ))}
            </span>
            {replay.notes && replay.notes.length > 0 && (
              <span className="replay-notes" title={replay.notes.map((n) => `${(n.tShowUs / 1e6).toFixed(1)}s ${n.text}`).join('\n')}>
                📝 {replay.notes.length}
              </span>
            )}
            <span className="replay-events">
              {replayData.events.map((ev, i) => (
                <span key={i} className="event-mark" title={ev.event}>
                  {{ start: '▶', stop: '■', hold: '⏸', resume: '⏵', ended: '✓' }[ev.event] ?? ev.event[0]}
                </span>
              ))}
            </span>
          </div>
      ) : null}

      {editMode && !replayActive ? (
        <section className="editor-workspace">
          <div className="editor-center">
            <div className="editor-toolbar">          <div className="editor-robot-tabs">
            {[...editor.show.paths].sort((a, b) => a.robot - b.robot).map((p, i) => (
              <button
                key={p.robot}
                className={editor.selectedRobot === p.robot ? 'active' : ''}
                onClick={() => { editor.selectRobot(p.robot); editor.selectWaypoint(null); }}
              >
                <span className={`dot robot-dot-${(i % 6) + 1}`} data-on={editor.selectedRobot === p.robot} />
                {String(p.robot % 100).padStart(2, '0')}
              </button>
            ))}
          </div>
            <button
              disabled={!editor.canUndo}
              title={S.edUndoTip}
              onClick={() => editor.undo()}
            >
             {S.edUndo}
            </button>
            <button
              disabled={!editor.canRedo}
              title={S.edRedoTip}
              onClick={() => editor.redo()}
            >
              {S.edRedo}
            </button>
            <span className="vsep" />
</div>
          <div className="editor-canvas-wrap">
            <EditorCanvas
              editor={editor}
              running={show.phase !== 'idle'}
              map={fieldMap.map}
              unit={unit}
              ghosts={previewGhosts}
              obstacles={editor.obstacles}
              obstacleMode={obstacleMode}
              onToggleObstacle={editor.toggleObstacle}
            />
          </div>
          <ShowTimeline
            editor={editor}
            playheadTShowUs={editMode ? preview.tS * 1e6 : undefined}
            onSeek={(tUs) => setPreview((p) => ({ ...p, tS: tUs / 1e6 }))}
          />
            <div className="editor-bar local-preview"><span className="local-preview-label">{S.wsLocalPreview}</span>            {/* 仿真预演（计划书 Phase 3）:本地动画排练——不经 NT/DS/录制 */}
            {preview.playing ? (
              <button onClick={() => setPreview((p) => ({ ...p, playing: false }))}>{S.pvPause}</button>
            ) : (
              <button
                disabled={show.phase !== 'idle'}
                onClick={() => setPreview((p) => ({ tS: p.tS >= activeShow.durationShowUs / 1e6 - 0.05 ? 0 : p.tS, playing: true }))}
              >
                {S.pvPlay}
              </button>
            )}
            <button onClick={() => setPreview({ tS: 0, playing: false })} title={S.pvReset}>⟲</button>
            <span className={`pv-readout ${previewSepM < 1.05 ? 'stat-bad' : ''}`}>
              {S.pvTime(preview.tS, activeShow.durationShowUs / 1e6)}
              {Number.isFinite(previewSepM) ? ` · ${S.pvLiveSep(previewSepM)}` : ''}
            </span>
            <span className="vsep" />
</div>
            <p className="editor-guidance">{S.edHint} · {S.wsLocalHint}</p>
          </div>
          <aside className="editor-inspector" aria-label={S.wsInspector}>
            <h2>{S.wsInspector}</h2>
            <p className="inspector-selection">{S.rvRobots} {editor.selectedRobot}</p>
          {/* 航点事件编辑（§9.2:选中航点到达时触发——炮塔/停顿） */}
          {editor.selectedWaypoint !== null && (
            <div className="wp-event-editor">
              <span className="prefs-hint">{S.evLabel} #{editor.selectedWaypoint}</span>
              <select
                value={selectedPathWp?.event?.kind ?? 'none'}
                onChange={(e) => {
                  const v = e.target.value;
                  editor.setWaypointEvent(editor.selectedRobot, editor.selectedWaypoint ?? 0,
                    v === 'turret' ? { kind: 'turret', angleRad: 0 } : v === 'pause' ? { kind: 'pause', durationS: 1 } : null);
                }}
              >
                <option value="none">{S.evNone}</option>
                <option value="turret">{S.evTurret}</option>
                <option value="pause">{S.evPause}</option>
              </select>
              {selectedPathWp?.event?.kind === 'turret' && (
                <label>
                  {S.evTurretAngle}
                  <input
                    type="number" min={-180} max={180} step={5}
                    defaultValue={Math.round((selectedPathWp.event.angleRad * 180) / Math.PI)}
                    onChange={(e) => editor.setWaypointEvent(editor.selectedRobot, editor.selectedWaypoint ?? 0,
                      { kind: 'turret', angleRad: (Number(e.target.value) * Math.PI) / 180 })}
                  />
                </label>
              )}
              {selectedPathWp?.event?.kind === 'pause' && (
                <label>
                  {S.evPauseDur}
                  <input
                    type="number" min={0.1} max={30} step={0.5}
                    defaultValue={selectedPathWp.event.durationS}
                    onChange={(e) => editor.setWaypointEvent(editor.selectedRobot, editor.selectedWaypoint ?? 0,
                      { kind: 'pause', durationS: Number(e.target.value) })}
                  />
                </label>
              )}
            </div>
          )}
            <section className="inspector-group"><h3>{S.wsFormation}</h3>            {/* 路径平滑（usePathEditor"Phase 3 后续"项）:折角→样条曲线,锚点时刻不动 */}
            <button title={S.edSmoothTip} onClick={() => editor.smoothAll()}>
              {S.edSmooth}
            </button>
            <span className="vsep" />
            {/* 场地选择（§1c/§3e:历年真实场地/导入新地图——入口并入编辑器,rail 场地已撤） */}
            <button title={S.fmTitle} onClick={() => setMapDlgOpen(true)}>
              {S.rvMap}
            </button>
            {/* 队形模板库（计划书 Phase 3）：一键生成整场安全编排,可撤销继续微调 */}
            <label className="formation-dur" title={S.edFormDur}>
              {S.edFormDur}
              <input
                type="number"
                min={10}
                max={120}
                step={5}
                value={formDuration}
                onChange={(e) => setFormDuration(Number(e.target.value) || 60)}
              />
            </label>
            <select
              className="formation-select"
              title={activeRobots.length > 7 ? S.edFormMax7 : S.edFormation}
              value=""
              disabled={activeRobots.length > 7}
              onChange={(e) => {
                const kind = e.target.value;
                if (kind) editor.applyFormation(kind as Parameters<typeof editor.applyFormation>[0], formDuration);
                e.target.value = '';
              }}
            >
              <option value="" disabled>{S.edFormation}：{S.edFormPick}</option>
              <option value="wave">{S.edFormWave}</option>
              <option value="line">{S.edFormLine}</option>
              <option value="circle">{S.edFormCircle}</option>
              <option value="vee">{S.edFormVee}</option>
              <option value="fan">{S.edFormFan}</option>
            </select>
            {editor.violations.length > 0 ? (
              <span className="editor-violation">
                {S.edViolation(editor.violations.length, Math.min(...editor.violations.map(v => v.minSepM)))}
              </span>
            ) : (
              <span className="editor-ok">{S.edNoViolation}</span>
            )}
            <span className="vsep" />

</section>
            <details className="inspector-group"><summary>{S.wsStage}</summary>            {/* 静态障碍（§9.3 舞台布景:点击画布放置/移除,碰撞联动） */}
            <button
              className={obstacleMode ? 'active' : ''}
              title={S.obModeTip}
              onClick={() => setObstacleMode((v) => !v)}
            >
              {S.obMode}
            </button>
            {editor.obstacleViolations.length > 0 && (
              <span className="editor-violation">
                {S.obClearance(editor.obstacleViolations[0]!.clearanceM)} ×{editor.obstacleViolations.length}
              </span>
            )}
</details>
            <details className="inspector-group"><summary>{S.wsEditTools}</summary>            <div className="inspector-export"><button onClick={() => handleMenuFile('file-import-json')}>{S.wsOpen}</button>
              <button onClick={() => handleMenuFile('file-export-json')}>{S.edExportJson}</button>
              <button onClick={() => handleMenuFile('file-export-choreo')}>Choreo</button>
              <button onClick={() => handleMenuFile('file-export-pp')}>PathPlanner</button>
              <button onClick={() => handleMenuFile('file-export-ghost')}>Ghost</button>
            </div>
              <button onClick={() => editor.loadDemo()}>{S.edResetDemo}</button>
            </details>
            <section className="inspector-group"><h3>{S.wsMedia}</h3><p className="section-note">{S.wsMediaHint}</p><button onClick={() => navigate('project')}>{S.wsProject} ›</button></section>
            {fourIssues.length > 0 && <p className="section-note warn-text" title={fourIssues.join('; ')}>{S.pfFourMissing(fourIssues.length)}</p>}
            {editorMsg && <p className="editor-msg" role="status">{editorMsg}</p>}
            <button className="inspector-next" onClick={() => navigate('checks')}>{S.wsToChecks} ›</button>
          </aside>
        </section>
      ) : null}

      {/* 遥测图表与状态栏已撤出演出视图（§3a:演出页=大舞台;状态数据在 机器 视图与预检面板） */}

      {/* 机器视图（§1d-2:连接机器并查看机器状态——机队管理从演出页迁入,演出页保持清爽;
          演出进行中也可见,作为逐机使能/急停/清急停的操作面） */}
      {view === 'robots' && !editMode && !replayActive && (
      <section className="panel robots-panel">
        <div className="robots-mgmt">
          <b className="rm-title">{S.rmTitle}</b>
          <span className="rm-count">{S.rmCount(activeRobots.length, MAX_ROBOTS)}</span>
          {backends.available && backends.backends.map((b) => (
            <span key={b.which} className="backend-pill">
              <span className="dot" data-on={b.running} style={{ color: 'var(--c5)' }} />
              {b.which === 'sim' ? S.simLabel : S.multidsLabel}
              {b.running && <span className="backend-uptime">{b.uptimeSecs}s</span>}
              <button onClick={() => backends.toggle(b.which)}>{b.running ? S.stop : S.start}</button>
            </span>
          ))}
          <span className="spacer" />
          <input
            className="rm-team-input"
            type="number"
            min="1"
            max="99999"
            placeholder={S.rmTeamPh}
            value={customTeam}
            onChange={(e) => setCustomTeam(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { addRobot(Number(customTeam)); setCustomTeam(''); }
            }}
            aria-label={S.rmTeamPh}
          />
          <button
            className="rm-add"
            disabled={activeRobots.length >= MAX_ROBOTS || !customTeam || activeRobots.includes(Number(customTeam))}
            title={activeRobots.length >= MAX_ROBOTS ? S.rmMax : S.rmAddTip}
            onClick={() => { addRobot(Number(customTeam)); setCustomTeam(''); }}
          >
            ＋ {S.rmAdd}
          </button>
          <button
            className="rm-connect-all"
            disabled={enabled.length === activeRobots.length && activeRobots.length > 0}
            title={S.rmConnectAllTip}
            onClick={() => {
              const next = { ...targets };
              for (const team of activeRobots) next[team] = { kind: 'sim' };
              setTargets(next);
              saveTargets(next);
              setEnabled(activeRobots);
            }}
          >
            {S.rmConnectAll}
          </button>
          <button disabled={enabled.length === 0} onClick={() => setEnabled([])}>{S.rmDisconnectAll}</button>
        </div>
        <div className="fleet">
        {robots.map((r, i) => {
          const ds = multiDs.robots.get(r.robot);
          const tgt = targets[r.robot] ?? { kind: 'sim' as const };
          return (
            <div key={r.robot} className={`robot-card ${r.live ? '' : 'offline'}`} data-live={r.live}>
              <button
                className="card-remove"
                title={S.rmRemove}
                disabled={show.phase !== 'idle' || activeRobots.length <= 1}
                onClick={() => removeRobot(r.robot)}
              >
                ✕
              </button>
              <div className="card-row-top">
                <span className={`dot robot-dot-${(i % 6) + 1}`} data-on={r.live} />
                <span className="card-team">{String(r.robot % 100).padStart(2, '0')}</span>
                <span className={`card-state ${ds?.state === 'estopped' ? 'estop' : ''}`}>
                  {dsStateText(ds, r.live, r.health?.showState, S)}
                </span>
                {r.rttMs > 0 && <span className="card-rtt" title="NT RTT">{r.rttMs.toFixed(0)}ms</span>}
                <span className="card-hw" title={r.hardware ? `${S.hwRio(r.hardware.rioModel)} · ${S.hwImage(r.hardware.rioImage)}` : S.hwUnknown}>
                  {r.hardware ? `🖥${r.hardware.rioModel.includes('2') ? '2' : '1'}` : ''}
                </span>
                <span className={`card-batt ${ds?.linked && ds.batteryVolts < 11 ? 'batt-critical' : ds?.linked && ds.batteryVolts < 11.5 ? 'batt-warn' : ''}`}>
                  {ds?.linked ? `${ds.batteryVolts.toFixed(1)}V` : ''}
                </span>
              </div>
              {r.live ? (
                <div className="card-row-btns">
                  {ds?.state === 'estopped' ? (
                    <button onClick={() => multiDs.send({ type: 'clearEstop', team: r.robot })}>{S.clearEstop}</button>
                  ) : (
                    <>
                      <button
                        disabled={dryTest && ds?.state !== 'enabled'}
                        title={dryTest && ds?.state !== 'enabled' ? S.dryReason : undefined}
                        onClick={() => multiDs.send({ type: ds?.state === 'enabled' ? 'disable' : 'enable', team: r.robot })}
                      >
                        {ds?.state === 'enabled' ? S.disable : S.enable}
                      </button>
                      <button className="estop-btn" onClick={() => multiDs.send({ type: 'estop', team: r.robot })}>
                        ⏹ {S.estop}
                      </button>
                    </>
                  )}
                  <button className="card-disconnect" title={S.rmDisconnect} onClick={() => setEnabled((e) => e.filter((tt) => tt !== r.robot))}>
                    {S.rmDisconnect}
                  </button>
                </div>
              ) : (
                <div className="card-row-conn">
                  <select
                    className="conn-target"
                    value={tgt.kind}
                    disabled={r.linked}
                    onChange={(e) => {
                      const kind = e.target.value;
                      const next = { ...targets };
                      next[r.robot] = kind === 'real' ? { kind: 'real', host: '', port: 5810 } : { kind: 'sim' };
                      setTargets(next);
                      saveTargets(next);
                    }}
                    aria-label={S.rmTarget}
                  >
                    <option value="sim">{S.rmSim}</option>
                    <option value="real">{S.rmReal}</option>
                  </select>
                  {tgt.kind === 'real' && (
                    <input
                      className="conn-host"
                      type="text"
                      placeholder={S.rmHostPh}
                      value={tgt.kind === 'real' ? tgt.host : ''}
                      disabled={r.linked}
                      onChange={(e) => {
                        const cur = targets[r.robot];
                        const next = { ...targets };
                        next[r.robot] = { kind: 'real', host: e.target.value.trim(), port: cur?.kind === 'real' ? cur.port : 5810 };
                        setTargets(next);
                        saveTargets(next);
                      }}
                    />
                  )}
                  {r.linked ? (
                    <button className="card-disconnect" onClick={() => setEnabled((e) => e.filter((tt) => tt !== r.robot))}>
                      {S.rmDisconnect}
                    </button>
                  ) : (
                    <button
                      className="show-start card-connect"
                      disabled={tgt.kind === 'real' && !tgt.host}
                      onClick={() => setEnabled((e) => [...e, r.robot])}
                    >
                      {S.rmConnect}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        </div>
      </section>
      )}
      </div>
      <header className="session-transport" aria-label={S.wsPerform}>
        {replayActive ? (
          <span className="badge">{S.replayMode}</span>
        ) : (
          <span className={`badge ${show.phase === 'running' ? 'ok' : show.phase === 'held' ? 'warn' : ''}`}>
            {show.phase === 'idle'
              ? S.showNotStarted
              : show.ended
                ? S.showEnded
                : show.phase === 'held'
                  ? S.showPaused
                  : S.showClock(show.tShowSeconds)}
          </span>
        )}
        {recorder.recording && <span className="badge rec">{S.recording(recorder.lineCount)}</span>}
        {anyEstop && <span className="badge estop-badge">⛔ {S.sbEstopped}</span>}
        {dryTest && <span className="badge dry-badge">🔒 {S.dryBadge}</span>}
        <div className="spacer" />
        {/* 排练速度明确选择;正式演出自动锁 1.0×。 */}
        {!replayActive && (
          <label className="rh-speed">{S.rhSpeed}
            <select aria-label={S.rhSpeed} value={show.speed} disabled={show.phase !== 'idle' || showMode}
              onChange={e => {
                const rate = Number(e.target.value);
                if (rate === 0.25 || rate === 0.5 || rate === 0.75 || rate === 1) show.setSpeed(rate);
              }}>
              {[0.25, 0.5, 0.75, 1].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
            </select>
          </label>
        )}
        {replayActive ? (
          <>
            <button onClick={() => replay.setPlaying(!replay.playing)}>{replay.playing ? S.pauseReplay : S.playReplay}</button>
            <button title={S.rpStepBack} onClick={() => replay.stepBy(-100)}>⏮</button>
            <button title={S.rpStepFwd} onClick={() => replay.stepBy(100)}>⏭</button>
            <span className="replay-speed" role="group" aria-label={S.rpSpeed}>
              {[0.5, 1, 2, 4].map((s) => (
                <button
                  key={s}
                  className={replay.speed === s ? 'active' : ''}
                  onClick={() => replay.setSpeed(s as 0.5 | 1 | 2 | 4)}
                >
                  {s}×
                </button>
              ))}
            </span>
            {replay.compare ? (
              <button title={S.rpCompareClear} onClick={() => replay.clearCompare()}>⇄ {S.rpCompareOn}</button>
            ) : (
              <button title={S.rpCompare} onClick={() => compareInputRef.current?.click()}>⇄ {S.rpCompare}</button>
            )}
            <input
              ref={compareInputRef}
              type="file"
              accept=".jsonl,.txt,application/jsonl,text/plain"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) replay.loadCompareText(await f.text());
                e.target.value = '';
              }}
            />
            <button onClick={() => replay.close()}>{S.exitReplay}</button>
          </>
        ) : (
          <>
            {show.phase === 'idle' ? (!editMode && (view === 'perform' || view === 'checks') ? (
              <button
                className="show-start"
                disabled={dryTest}
                title={dryTest ? S.dryReason : undefined}
                onClick={() => startShow()}
              >
                {S.startShow}
              </button>
            ) : null) : (
              <>
                {show.phase === 'running' ? (
                  <button onClick={() => show.hold()}>{S.holdShow}</button>
                ) : show.ended ? null : (
                  <button onClick={() => show.resume()}>{S.resumeShow}</button>
                )}
                <button className="stop-all" onClick={stopShow}>
                  {S.stopShow}
                </button>
              </>
            )}

          </>
        )}
        {updSession && !showMode && (
          <button
            className={`upd-badge ${updReady ? 'ready' : ''} ${show.phase !== 'idle' ? 'blocked' : ''}`}
            title={show.phase !== 'idle' ? S.updBadgeBlocked : updReady ? S.updBadgeReady : `${S.updBadgeDownloading(updPct)} v${updSession.version}`}
            disabled={show.phase !== 'idle'}
            onClick={() => { if (show.phase === 'idle' && updReady) void updSession.installAndRestart(); }}
          >
            {updReady ? S.updBadgeReady : S.updBadgeDownloading(updPct)}
          </button>
        )}
        {updManual && (
          <span className={`badge ${updManual === 'fail' ? 'estop-badge' : 'ok'}`}>
            {updManual === 'checking' ? S.updChecking : updManual === 'latest' ? S.updNone : S.updFailed}
          </span>
        )}
        <button className="estop-btn global-estop" onClick={estopAll} title={S.stopAll}>
          <span className="estop-symbol" aria-hidden="true" />{S.stopAll}<kbd>Space</kbd>
        </button>
      </header>
      {ladderConfirm && (
        <div className="prefs-overlay" onClick={() => setLadderConfirm(null)}>
          <div className="prefs-card" role="dialog" aria-modal="true" aria-label={S.ladConfirmTitle} onClick={(e) => e.stopPropagation()}>
            <h2>{S.ladConfirmTitle}</h2>
            <p className="prefs-hint">{S.ladConfirmBody(ladderConfirm, Math.round(LADDER_SCALE[ladderConfirm] * 100))}</p>
            <div className="prefs-options">
              <button className="show-start" onClick={() => { changeLadder(ladderConfirm, 'up'); setLadderConfirm(null); }}>
                {S.ladConfirmYes}
              </button>
              <button onClick={() => setLadderConfirm(null)}>{S.ladConfirmNo}</button>
            </div>
          </div>
        </div>
      )}
      {ceremonyOpen && <LadderCeremony onDone={() => setCeremonyOpen(false)} />}
      {connectOpen && (
        <div className="prefs-overlay" onClick={() => setConnectOpen(false)}>
          <div className="prefs-card" role="dialog" aria-modal="true" aria-label={S.mcTitle} onClick={(e) => e.stopPropagation()}>
            <h2>{S.mcTitle}</h2>
            <p className="prefs-hint">{S.mcHint}</p>
            <div className="mc-robot-list">
              {robots.map((r, i) => (
                <div key={r.robot} className="mc-robot-row">
                  <span className={`dot robot-dot-${(i % 6) + 1}`} data-on={r.live} />
                  <span className="mc-robot-name">{String(r.robot % 100).padStart(2, '0')}</span>
                  <span className="mc-robot-state">{r.live ? (r.linked ? 'DS' : 'NT') : '离线'}</span>
                  {r.hardware && <span className="mc-robot-hw">{r.hardware.rioModel}</span>}
                </div>
              ))}
            </div>
            <div className="prefs-options">
              <button className="show-start" onClick={() => { navigate('robots'); setConnectOpen(false); }}>
                {S.mcManage}
              </button>
              <button onClick={() => setConnectOpen(false)}>{S.mcCancel}</button>
            </div>
          </div>
        </div>
      )}
      {diagOpen && (
        <div className="prefs-overlay" onClick={() => setDiagOpen(false)}>
          <div className="prefs-card" role="dialog" aria-modal="true" aria-label={S.dgTitle} onClick={(e) => e.stopPropagation()}>
            <h2>{S.dgTitle}</h2>
            <p className="ai-cfg-label">{S.dgNoteLabel}</p>
            <textarea
              className="dg-note"
              value={diagNote}
              onChange={(e) => setDiagNote(e.target.value)}
              placeholder={S.dgNotePh}
              rows={3}
            />
            <p className="prefs-hint dim">{S.dgScope}</p>
            {diagMsg && <p className={`prefs-hint ${diagMsg === S.dgDone ? 'stat-ok' : 'stat-bad'}`}>{diagMsg}</p>}
            <div className="prefs-options">
              <button className="show-start" onClick={() => void doExportDiag()}>{S.dgExport}</button>
              <button onClick={() => setDiagOpen(false)}>{S.dgCancel}</button>
            </div>
          </div>
        </div>
      )}
      {firstRun && <FirstRunGuide onClose={() => setFirstRun(false)} />}
      </div>
      {/* AI 侧栏（2026-08-30 重做:入口纯图标;顶边拖拽把手可上下调整对话区高度,高度记忆）
          2026-09-23 用户指令:界面入口整体撤下（aiFeature 开关）——抽屉与 AiPanel 代码原样保留 */}
      {aiUiOnStage && aiOpen && (
        <aside
          className="ai-drawer"
          role="dialog"
          aria-label={S.aiPanel}
          style={aiPanelH ? { height: aiPanelH } : undefined}
        >
          <div
            className="ai-resize"
            role="separator"
            aria-orientation="horizontal"
            title={S.aiPanel}
            onPointerDown={(e) => {
              e.preventDefault();
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (e.buttons !== 1) return;
              const h = Math.min(window.innerHeight, Math.max(280, window.innerHeight - e.clientY));
              setAiPanelH(h);
            }}
            onPointerUp={() => {
              try { localStorage.setItem('ghpaths.ai.panelH', String(aiPanelH ?? window.innerHeight)); } catch { /* */ }
            }}
          >
            <span className="ai-resize-grip" />
          </div>
          <AiPanel ctx={aiCtx} onClose={() => setAiOpen(false)} />
        </aside>
      )}
      <Preferences
        fieldMap={fieldMap}
        open={prefsOpen}
        updateBlocked={show.phase !== 'idle'}
        onClose={() => setPrefsOpen(false)}
        onRequestDryTestOff={() => { setPrefsOpen(false); setCeremonyOpen(true); }}
      />
      <FieldMapDialog fieldMap={fieldMap} open={mapDlgOpen} onClose={() => setMapDlgOpen(false)} />
    </main>
  );
}
