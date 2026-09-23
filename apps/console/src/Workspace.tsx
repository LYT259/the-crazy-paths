import { useI18n } from './i18n';
import { aiUiEnabled } from './aiFeature';
import { EditIcon, GearIcon, PerformIcon, PreflightIcon, ReplayIcon, RobotsIcon, SparkIcon } from './NavIcons';

export type WorkspacePage = 'project' | 'robots' | 'edit' | 'checks' | 'perform' | 'review';

export function WorkspaceSidebar({ page, locked, replaying, liveCount, total, onNavigate, onSettings, onAssistant }: {
  page: WorkspacePage; locked: boolean; replaying: boolean; liveCount: number; total: number;
  onNavigate: (page: WorkspacePage) => void; onSettings: () => void; onAssistant?: () => void;
}): JSX.Element {
  const { S } = useI18n();
  const items = [
    { id: 'project', text: S.wsProject, icon: <ProjectIcon /> },
    { id: 'robots', text: S.rvRobots, icon: <RobotsIcon /> },
    { id: 'edit', text: S.wsEdit, icon: <EditIcon /> },
    { id: 'checks', text: S.wsChecks, icon: <PreflightIcon /> },
    { id: 'perform', text: S.wsPerform, icon: <PerformIcon /> },
    { id: 'review', text: S.wsReview, icon: <ReplayIcon /> },
  ] as const;
  return <aside className="workspace-sidebar">
    <div className="workspace-brand"><span className="brand-mark"><PerformIcon /></span><div><strong>GHPaths</strong><small>{S.wsWorkflow}</small></div></div>
    <nav className="rail workspace-nav" aria-label={S.wsWorkflow}>
      {items.map(item => <button key={item.id} className={`rail-btn ${page === item.id ? 'on' : ''} ${item.id === 'edit' ? 'edit-mode-btn' : ''} ${item.id === 'checks' ? 'preflight-btn' : ''}`}
        aria-current={page === item.id ? 'page' : undefined}
        disabled={(locked && ['project', 'edit', 'review'].includes(item.id)) || (replaying && item.id === 'edit')}
        title={locked && ['project', 'edit', 'review'].includes(item.id) ? S.tNoEditDuringShow : item.text}
        onClick={() => onNavigate(item.id)}>{item.icon}<span>{item.text}</span></button>)}
    </nav>
    <div className="workspace-sidebar-bottom">
      <p className="sidebar-caption">{S.wsResources}</p>
      {/* AI 助手入口受 aiFeature 开关控制（2026-09-23 用户指令：先撤下,代码保留） */}
      {aiUiEnabled() && <button className="sidebar-tool ai-entry" onClick={onAssistant}><SparkIcon /><span>{S.aiPanel}</span></button>}
      <button className="sidebar-tool prefs-btn" onClick={onSettings}><GearIcon /><span>{S.prefs}</span><kbd>⌘,</kbd></button>
      <div className="sidebar-fleet"><span className="connection-dot" data-connected={liveCount > 0} /><span>{S.wsFleet}</span><b>{liveCount} / {total}</b></div>
    </div>
  </aside>;
}

function ProjectIcon(): JSX.Element {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3z" /><path d="M3 10h18" /></svg>;
}

export function ProjectOverview({ fieldName, size, robotCount, liveCount, pathCount, duration, audio, video, locked, onAudio, onVideo, onMap, onOpen, onSave, onNavigate }: {
  fieldName: string; size: string; robotCount: number; liveCount: number; pathCount: number; duration: number;
  audio: string; video: string; locked: boolean; onAudio: (value: string) => void; onVideo: (value: string) => void;
  onMap: () => void; onOpen: () => void; onSave: () => void; onNavigate: (page: WorkspacePage) => void;
}): JSX.Element {
  const { S } = useI18n();
  const steps = [
    [S.wsStepStage, fieldName, onMap],
    [S.wsStepRobots, `${liveCount} / ${robotCount} ${S.wsOnline}`, () => onNavigate('robots')],
    [S.wsStepEdit, `${pathCount} · ${duration.toFixed(1)} s`, () => onNavigate('edit')],
    [S.wsStepCheck, S.wsToChecks, () => onNavigate('checks')],
  ] as const;
  return <div className="project-overview">
    <section className="project-summary">
      <div className="project-summary-top"><div><p className="eyebrow">{S.wsStage}</p><h2>{fieldName}</h2><p className="project-subtitle">{size}</p></div><button onClick={onMap} disabled={locked}>{S.fmManage}</button></div>
      <dl className="project-metrics"><div><dt>{S.wsFleet}</dt><dd>{robotCount}</dd></div><div><dt>{S.wsPaths}</dt><dd>{pathCount}</dd></div><div><dt>{S.wsDuration}</dt><dd>{duration.toFixed(1)}<small> s</small></dd></div></dl>
      <div className="project-actions"><button className="show-start" disabled={locked} onClick={() => onNavigate('edit')}><EditIcon />{S.wsToEdit}</button><button onClick={onOpen} disabled={locked}>{S.wsOpen}</button><button onClick={onSave}>{S.wsSave}</button></div>
    </section>
    <section className="project-steps"><h2>{S.wsSteps}</h2><ol>{steps.map(([label, detail, action], index) => <li key={label}><button onClick={action} disabled={locked && index < 3}><span className="step-number">{index + 1}</span><span><strong>{label}</strong><small>{detail}</small></span><span className="step-arrow" aria-hidden="true">›</span></button></li>)}</ol><p className="section-note">{S.wsReadyHint}</p></section>
    <section className="project-media"><div><h2>{S.wsMedia}</h2><p className="section-note">{S.wsMediaHint}</p></div><div className="media-fields"><label>{S.wsAudio}<input className="ed-av-ref" value={audio} disabled={locked} placeholder={S.wsFilePlaceholder} onChange={e => onAudio(e.target.value)} /></label><label>{S.wsVideo}<input className="ed-av-ref" value={video} disabled={locked} placeholder={S.wsFilePlaceholder} onChange={e => onVideo(e.target.value)} /></label></div></section>
  </div>;
}
