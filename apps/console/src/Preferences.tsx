/** Preferences: categorized, solid-surface settings with immediate persistence. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { fieldDisplayName } from './fieldName';
import { useI18n, LANGUAGES, type LangPref } from './i18n';
import { BUILTIN_FIELDS } from './useFieldMap';
import { persistedSet } from './appStorage';
import { setUnitPref, useUnitPref } from './unitPref';
import { setUpdateChannel, useUpdateChannel } from './updateChannel';
import { AiProviderSettings } from './AiProviderSettings';
import { aiUiEnabled } from './aiFeature';
import { setThemePref, useThemePref } from './themePref';
import { setIconPref, useIconPref } from './iconPref';
import { isTauriShell } from './useBackends';
import { setDryTest, useDryTest } from './dryTest';
import { FieldMapDialog } from './FieldMapDialog';
import { PREFERENCE_STRINGS } from './preferences-strings';
import type { FieldMapApi } from './useFieldMap';
import type { UpdateInfo } from './updater';
import './preferences.css';

const FIELD_PREF_KEY = 'ghpaths.defaultField';
type Section = 'general' | 'field' | 'safety' | 'ai' | 'updates';
// AI 助手分组随入口开关一并撤下（aiFeature.ts:恢复只需改那一行）
const SECTIONS: Section[] = (['general', 'field', 'safety', 'ai', 'updates'] as Section[])
  .filter((s) => s !== 'ai' || aiUiEnabled());
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

function readFieldPref(): string {
  try { return localStorage.getItem(FIELD_PREF_KEY) ?? 'last'; }
  catch { return 'last'; }
}

function SettingsIcon({ section }: { section: Section }): JSX.Element {
  const paths: Record<Section, ReactNode> = {
    general: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="3" /><circle cx="15" cy="17" r="3" /></>,
    field: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M12 5v14M3 9h4v6H3m18-6h-4v6h4" /></>,
    safety: <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
    ai: <><rect x="4" y="6" width="16" height="14" rx="4" /><path d="M12 3v3M8 15h8M8 10v1m8-1v1" /></>,
    updates: <><path d="M20 10a8 8 0 1 0-2 8M20 4v6h-6" /><path d="M12 8v8m-3-3 3 3 3-3" /></>,
  };
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[section]}</svg>;
}

function ChoiceGroup<T extends string>({ label, value, options, onChange, disabled = false }: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  disabled?: boolean;
}): JSX.Element {
  const name = useId();
  return <div className="settings-choices" role="radiogroup" aria-label={label}>
    {options.map((option) => <label key={option.value} className={`settings-choice${value === option.value ? ' is-selected' : ''}${disabled ? ' is-disabled' : ''}`}>
      <input type="radio" name={name} value={option.value} checked={value === option.value} disabled={disabled} onChange={() => onChange(option.value)} />
      <span>{option.label}</span>
    </label>)}
  </div>;
}

function SettingGroup({ title, hint, children }: { title: string; hint?: string; children: ReactNode }): JSX.Element {
  return <section className="settings-group"><h3>{title}</h3>{children}{hint && <p className="settings-help">{hint}</p>}</section>;
}

export function Preferences({ fieldMap, open: openProp, onClose, onRequestDryTestOff, updateBlocked }: {
  fieldMap: FieldMapApi;
  /** Keep the existing safety release ceremony in the host. */
  onRequestDryTestOff?: () => void;
  open?: boolean;
  onClose?: () => void;
  /** Installing restarts the application; disallow it during a show. */
  updateBlocked?: boolean;
}): JSX.Element {
  const { pref, setPref, S, lang } = useI18n();
  const T = PREFERENCE_STRINGS[lang];
  const id = useId();
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<Section>('general');
  const [fmOpen, setFmOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const fieldLayerRef = useRef<HTMLDivElement>(null);
  const fieldButtonRef = useRef<HTMLButtonElement>(null);
  const unit = useUnitPref();
  const updChannel = useUpdateChannel();
  const theme = useThemePref();
  const icon = useIconPref();
  const dryTest = useDryTest();
  const [fieldPref, setFieldPrefState] = useState(readFieldPref);
  const [updState, setUpdState] = useState<'idle' | 'checking' | 'none' | 'found' | 'installing' | 'failed' | 'check-failed'>('idle');
  const [updInfo, setUpdInfo] = useState<UpdateInfo | null>(null);
  const [updPct, setUpdPct] = useState<number | null>(null);
  const showDlg = openProp ?? open;
  const busy = updState === 'checking' || updState === 'installing';
  const close = (): void => { setOpen(false); setFmOpen(false); onClose?.(); };

  const doCheck = async (): Promise<void> => {
    setUpdState('checking');
    try {
      const { manualCheck } = await import('./updater');
      const result = await manualCheck();
      setUpdInfo(result.status === 'found' ? result.info : null);
      setUpdState(result.status === 'found' ? 'found' : result.status === 'latest' ? 'none' : 'check-failed');
    } catch { setUpdState('check-failed'); }
  };
  const doInstall = async (): Promise<void> => {
    if (updateBlocked) return;
    setUpdState('installing');
    setUpdPct(null);
    try {
      const { installUpdate } = await import('./updater');
      const ok = await installUpdate(setUpdPct);
      if (!ok) setUpdState('failed');
    } catch { setUpdState('failed'); }
  };

  useEffect(() => {
    if (!showDlg) return;
    const previous = document.activeElement;
    dialogRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, [showDlg]);
  useEffect(() => {
    if (fmOpen) fieldLayerRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [fmOpen]);
  useEffect(() => {
    if (!showDlg) return;
    const onKey = (event: KeyboardEvent): void => {
      // The field manager owns Escape while it is the top dialog.
      if (event.key === 'Escape' && !fmOpen && !event.defaultPrevented) {
        event.preventDefault(); close();
      }
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      const root = fmOpen ? fieldLayerRef.current : dialogRef.current;
      const items = Array.from(root?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
        .filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0
          && (!(element instanceof HTMLInputElement) || element.type !== 'radio' || element.checked));
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && (document.activeElement === first || !root?.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !root?.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDlg, fmOpen, onClose]);

  const descriptions: Record<Section, string> = {
    general: T.generalDescription, field: T.fieldDescription, safety: T.safetyDescription,
    ai: T.aiDescription, updates: T.updatesDescription,
  };

  return <>
    {openProp === undefined && <button className="prefs-btn" title={`${S.prefs} (⌘,)`} aria-label={S.prefs} onClick={() => setOpen(true)}>⚙</button>}
    {showDlg && <div className="settings-overlay" onClick={close}>
      <div ref={dialogRef} className="settings-window" role="dialog" aria-modal="true" aria-hidden={fmOpen || undefined} aria-labelledby={`${id}-title`} onClick={(event) => event.stopPropagation()}>
        <header className="settings-titlebar">
          <h2 id={`${id}-title`}>{S.prefTitle}</h2>
          <button className="settings-close" aria-label={T.close} title={`${T.close} (Esc)`} onClick={close}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </header>
        <div className="settings-body">
          <nav className="settings-sidebar" aria-label={T.categories}>
            <div role="tablist" aria-label={T.categories} aria-orientation="vertical">
              {SECTIONS.map((item, index) => <button key={item} id={`${id}-tab-${item}`} role="tab" aria-selected={section === item}
                aria-controls={`${id}-panel`} tabIndex={section === item ? 0 : -1}
                className={`settings-nav-item${section === item ? ' is-selected' : ''}`} onClick={() => setSection(item)}
                onKeyDown={(event) => {
                  const next = event.key === 'ArrowDown' ? (index + 1) % SECTIONS.length
                    : event.key === 'ArrowUp' ? (index + SECTIONS.length - 1) % SECTIONS.length
                    : event.key === 'Home' ? 0 : event.key === 'End' ? SECTIONS.length - 1 : null;
                  if (next === null) return;
                  event.preventDefault();
                  const nextSection = SECTIONS[next]!;
                  setSection(nextSection);
                  document.getElementById(`${id}-tab-${nextSection}`)?.focus();
                }}><span className="settings-nav-icon"><SettingsIcon section={item} /></span>{T[item]}</button>)}
            </div>
            <p className="settings-sidebar-note">GHPaths</p>
          </nav>
          <div className="settings-content" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${section}`} tabIndex={0}>
            <div className="settings-page-heading"><h2>{T[section]}</h2><p>{descriptions[section]}</p></div>
            {section === 'general' && <>
              <SettingGroup title={S.prefLanguage} hint={S.prefLangHint}>
                {/* 语言列表口径（ADR-0028）：「跟随系统」钉顶,其余按注册表顺序=英文名 A→Z,显示各语言自称 */}
                <ChoiceGroup<LangPref> label={S.prefLanguage} value={pref} onChange={setPref} options={[
                  { value: 'auto', label: S.prefLangAuto },
                  ...LANGUAGES.map((l) => ({ value: l.code as LangPref, label: l.endonym })),
                ]} />
              </SettingGroup>
              <SettingGroup title={S.themeSection}>
                <ChoiceGroup label={S.themeSection} value={theme} onChange={setThemePref} options={[
                  { value: 'auto', label: S.themeAuto }, { value: 'light', label: S.themeLight }, { value: 'dark', label: S.themeDark },
                ]} />
              </SettingGroup>
              {isTauriShell() && <SettingGroup title={S.iconSection} hint={S.iconHint}>
                {/* 应用图标(2026-11-17):独立于界面主题;选项语义同主题三态,故复用其词条。
                    浏览器端无 Dock 磁贴,整组只在 Tauri 壳内出现 */}
                <ChoiceGroup label={S.iconSection} value={icon} onChange={setIconPref} options={[
                  { value: 'auto', label: S.themeAuto }, { value: 'light', label: S.themeLight }, { value: 'dark', label: S.themeDark },
                ]} />
              </SettingGroup>}
            </>}
            {section === 'field' && <>
              <SettingGroup title={T.fieldCurrent}>
                <div className="settings-field-row"><div><strong>{fieldDisplayName(S, fieldMap.map)}</strong><p className="settings-help">{S.fmSize(fieldMap.map.sizeM.widthM, fieldMap.map.sizeM.depthM)}</p></div>
                  <button ref={fieldButtonRef} className="settings-action" onClick={() => setFmOpen(true)}>{S.fmManage}</button>
                </div>
              </SettingGroup>
              <SettingGroup title={S.prefField} hint={S.prefFieldHint}>
                <select className="settings-select" aria-label={S.prefField} value={fieldPref} onChange={(event) => { setFieldPrefState(event.target.value); persistedSet(FIELD_PREF_KEY, event.target.value); }}>
                  <option value="last">{S.prefFieldLast}</option><option value="default-stage">{S.prefFieldDefaultStage}</option>
                  {BUILTIN_FIELDS.map((field) => <option key={field.map.id} value={field.map.id}>{fieldDisplayName(S, field.map)}</option>)}
                </select>
              </SettingGroup>
              <SettingGroup title={S.unitSection} hint={S.unitHint}>
                <ChoiceGroup label={S.unitSection} value={unit} onChange={setUnitPref} options={[
                  { value: 'm', label: S.unitM }, { value: 'ft', label: S.unitFt }, { value: 'in', label: S.unitIn },
                ]} />
              </SettingGroup>
            </>}
            {section === 'safety' && <SettingGroup title={S.drySection}>
              <div className="settings-safety-state"><span className={`settings-safety-symbol${dryTest ? ' is-locked' : ''}`}><SettingsIcon section="safety" /></span>
                <div><strong>{dryTest ? T.lockEnabled : T.lockDisabled}</strong><p className="settings-help">{dryTest ? S.dryHintOn : T.lockOffHint}</p></div>
              </div>
              <button className={`settings-action${dryTest ? '' : ' settings-primary'}`} onClick={() => dryTest
                ? (onRequestDryTestOff ? onRequestDryTestOff() : setDryTest(false)) : setDryTest(true)}>{dryTest ? T.disableLock : T.enableLock}</button>
            </SettingGroup>}
            {section === 'ai' && <SettingGroup title={S.aiSection}><div className="settings-ai"><AiProviderSettings /></div></SettingGroup>}
            {section === 'updates' && <>
              <SettingGroup title={S.updChannelSection} hint={S.updChannelHint}>
                <ChoiceGroup label={S.updChannelSection} value={updChannel} disabled={busy} onChange={(channel) => { setUpdateChannel(channel); setUpdState('idle'); setUpdInfo(null); }} options={[
                  { value: 'stable', label: S.updChannelStable }, { value: 'beta', label: S.updChannelPreview },
                ]} />
              </SettingGroup>
              <SettingGroup title={S.updSection} hint={S.updBrowserHint}>
                <div className="settings-update-state" role="status" aria-live="polite">
                  {updState === 'checking' && <p>{S.updChecking}</p>}
                  {updState === 'none' && <p className="stat-ok">{S.updNone}</p>}
                  {updState === 'found' && updInfo && <p className="stat-ok">{S.updFound(updInfo.version)}</p>}
                  {updState === 'installing' && <><p>{S.updInstalling(updPct)}</p><progress aria-label={S.updInstall} value={updPct ?? undefined} max={100} /></>}
                  {updState === 'failed' && <p className="stat-bad">{S.updFailed}</p>}
                  {updState === 'check-failed' && <p className="stat-bad">{T.checkFailed}</p>}
                </div>
                <div className="settings-actions">
                  <button className="settings-action" disabled={busy} onClick={() => void doCheck()}>{S.updCheck}</button>
                  {updState === 'found' && updInfo && <button className="settings-action settings-primary" onClick={() => void doInstall()} disabled={updateBlocked} title={updateBlocked ? S.updBadgeBlocked : undefined}>{S.updInstall}</button>}
                </div>
                {updState === 'found' && updateBlocked && <p className="settings-help">{S.updBadgeBlocked}</p>}
              </SettingGroup>
            </>}
          </div>
        </div>
        <footer className="settings-footer"><span>{T.immediate}</span><span>{S.prefCloseHint}</span></footer>
      </div>
    </div>}
    <div ref={fieldLayerRef} className="settings-field-layer"><FieldMapDialog fieldMap={fieldMap} open={fmOpen && showDlg} onClose={() => { setFmOpen(false); fieldButtonRef.current?.focus(); }} /></div>
  </>;
}
