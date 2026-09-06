/**
 * Preferences —— 偏好设置窗口（ADR-0008 §8.7 骨架）。
 * 自包含：头部 ⚙ 按钮 + ⌘,（macOS 惯例）打开;Esc/遮罩点击关闭。
 * 首选项：语言（跟随系统 / 简体中文 / 繁體中文 / English,立即生效并持久化）。
 * Phase 3 扩展位：team 号、默认场地、演出参数等——都挂到本窗口。
 */
import { useEffect, useState } from 'react';
import { useI18n, type LangPref } from './i18n';
import { BUILTIN_FIELDS } from './useFieldMap';
import { persistedSet } from './appStorage';
import { setUnitPref, useUnitPref } from './unitPref';
import { setUpdateChannel, useUpdateChannel } from './updateChannel';
import { AiProviderSettings } from './AiProviderSettings';
import { setThemePref, useThemePref } from './themePref';
import { setDryTest, useDryTest } from './dryTest';
import { FieldMapDialog } from './FieldMapDialog';
import type { FieldMapApi } from './useFieldMap';
import type { UpdateInfo } from './updater';

interface LangOption {
  value: LangPref;
  /** 选项文案;具体语言用各自原生名（业界惯例,不随当前语言翻译） */
  label: string | null; // null → 取 S.prefLangAuto
}

const OPTIONS: LangOption[] = [
  { value: 'auto', label: null },
  { value: 'zh-CN', label: '简体中文' },
  { value: 'zh-TW', label: '繁體中文' },
  { value: 'en-US', label: 'English' },
];

/** 默认场地偏好（'ghpaths.defaultField'）;仅影响下次启动,不切当前场地 */
const FIELD_PREF_KEY = 'ghpaths.defaultField';
type FieldPref = 'last' | 'default-stage' | string; // 其余 = 内置场地 id

function readFieldPref(): FieldPref {
  try {
    return localStorage.getItem(FIELD_PREF_KEY) ?? 'last';
  } catch {
    return 'last';
  }
}

export function Preferences({ fieldMap, open: openProp, onClose, onRequestDryTestOff, updateBlocked }: {
  fieldMap: FieldMapApi;
  /** §10.21:关闭干测试锁改走解除仪式（双确认+条件清单）;不传则直接关（兼容旧调用） */
  onRequestDryTestOff?: () => void;
  /** 受控模式（§1b:标题点击驱动,自带 ⚙ 按钮不渲染）;缺省 = 自带按钮的自包含模式 */
  open?: boolean;
  onClose?: () => void;
  /** §10.13 更新安全门:演出进行中（非 idle）禁用手动"下载并安装"——安装后自动重启会打断演出 */
  updateBlocked?: boolean;
}): JSX.Element {
  const { pref, setPref, S } = useI18n();
  const [open, setOpen] = useState(false);
  const [fmOpen, setFmOpen] = useState(false);
  const unit = useUnitPref();
  const updChannel = useUpdateChannel();
  const theme = useThemePref();
  const dryTest = useDryTest();
  const [fieldPref, setFieldPrefState] = useState<FieldPref>(readFieldPref);
  const [updState, setUpdState] = useState<'idle' | 'checking' | 'none' | 'found' | 'installing' | 'failed'>('idle');
  const [updInfo, setUpdInfo] = useState<UpdateInfo | null>(null);
  const [updPct, setUpdPct] = useState<number | null>(null);

  const doCheck = async (): Promise<void> => {
    setUpdState('checking');
    const { checkForUpdate } = await import('./updater');
    const info = await checkForUpdate();
    setUpdInfo(info);
    setUpdState(info ? 'found' : 'none');
  };

  const doInstall = async (): Promise<void> => {
    setUpdState('installing');
    const { installUpdate } = await import('./updater');
    const ok = await installUpdate((pct) => setUpdPct(pct));
    if (!ok) setUpdState('failed');
  };

  const setFieldPref = (p: FieldPref): void => {
    setFieldPrefState(p);
    persistedSet(FIELD_PREF_KEY, p);
  };

  // 受控模式(openProp)下内部 state 恒 false——Esc/遮罩/⌘, 都要跟"真值"走
  const showDlg = openProp ?? open;
  const close = (): void => { setOpen(false); onClose?.(); };
  useEffect(() => {
    if (!showDlg) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDlg]);

  // ⌘, 的开合已上移到 App（§1b 受控模式:组件内 setOpen 推不动宿主状态）
  return (
    <>
      {openProp === undefined && (
        <button
          className="prefs-btn"
          title={`${S.prefs} (⌘,)`}
          aria-label={S.prefs}
          onClick={() => setOpen(true)}
        >
          ⚙
        </button>
      )}
      {showDlg && (
        <div className="prefs-overlay" onClick={close}>
          <div
            className="prefs-card"
            role="dialog"
            aria-modal="true"
            aria-label={S.prefTitle}
            onClick={(e) => e.stopPropagation()}
          >
            <h2>{S.prefTitle}</h2>
            <p className="prefs-section">{S.prefLanguage}</p>
            <div className="prefs-options" role="radiogroup" aria-label={S.prefLanguage}>
              {OPTIONS.map((o) => (
                <button
                  key={o.value}
                  role="radio"
                  aria-checked={pref === o.value}
                  className={pref === o.value ? 'active' : ''}
                  onClick={() => setPref(o.value)}
                >
                  {o.label ?? S.prefLangAuto}
                </button>
              ))}
            </div>
            <p className="prefs-hint">{S.prefLangHint}</p>
            <p className="prefs-section">{S.themeSection}</p>
            <div className="prefs-options" role="radiogroup" aria-label={S.themeSection}>
              {(['auto', 'light', 'dark'] as const).map((th) => (
                <button
                  key={th}
                  role="radio"
                  aria-checked={theme === th}
                  className={theme === th ? 'active' : ''}
                  onClick={() => setThemePref(th)}
                >
                  {th === 'auto' ? S.themeAuto : th === 'light' ? S.themeLight : S.themeDark}
                </button>
              ))}
            </div>
            <p className="prefs-section">{S.drySection}</p>
            <div className="prefs-options" role="radiogroup" aria-label={S.drySection}>
              <button
                role="radio"
                aria-checked={!dryTest}
                className={!dryTest ? 'active' : ''}
                onClick={() => (onRequestDryTestOff ? onRequestDryTestOff() : setDryTest(false))}
              >
                {S.dryOff}
              </button>
              <button
                role="radio"
                aria-checked={dryTest}
                className={dryTest ? 'active' : ''}
                onClick={() => setDryTest(true)}
              >
                {S.dryOn}
              </button>
            </div>
            <p className="prefs-hint dim">{S.dryHintOn}</p>
                        <p className="prefs-section">{S.prefField}</p>
            <div className="prefs-options" role="radiogroup" aria-label={S.prefField}>
              <button
                role="radio"
                aria-checked={fieldPref === 'last'}
                className={fieldPref === 'last' ? 'active' : ''}
                onClick={() => setFieldPref('last')}
              >
                {S.prefFieldLast}
              </button>
              <button
                role="radio"
                aria-checked={fieldPref === 'default-stage'}
                className={fieldPref === 'default-stage' ? 'active' : ''}
                onClick={() => setFieldPref('default-stage')}
              >
                {S.prefFieldDefaultStage}
              </button>
              {BUILTIN_FIELDS.map((b) => (
                <button
                  key={b.map.id}
                  role="radio"
                  aria-checked={fieldPref === b.map.id}
                  className={fieldPref === b.map.id ? 'active' : ''}
                  onClick={() => setFieldPref(b.map.id)}
                >
                  {b.map.name}
                </button>
              ))}
            </div>
            <p className="prefs-hint">{S.prefFieldHint}</p>
            <button className="field-mgmt-btn" onClick={() => setFmOpen(true)}>{S.fmManage}</button>
            <p className="prefs-section">{S.unitSection}</p>
            <div className="prefs-options" role="radiogroup" aria-label={S.unitSection}>
              <button
                role="radio"
                aria-checked={unit === 'm'}
                className={unit === 'm' ? 'active' : ''}
                onClick={() => setUnitPref('m')}
              >
                {S.unitM}
              </button>
              <button
                role="radio"
                aria-checked={unit === 'ft'}
                className={unit === 'ft' ? 'active' : ''}
                onClick={() => setUnitPref('ft')}
              >
                {S.unitFt}
              </button>
              <button
                role="radio"
                aria-checked={unit === 'in'}
                className={unit === 'in' ? 'active' : ''}
                onClick={() => setUnitPref('in')}
              >
                {S.unitIn}
              </button>
            </div>
            <p className="prefs-hint">{S.unitHint}</p>
            <p className="prefs-section">{S.aiSection}</p>
            <AiProviderSettings />
            <p className="prefs-section">{S.updSection}</p>
            <div className="prefs-options" role="radiogroup" aria-label={S.updChannelSection}>
              <button
                role="radio"
                aria-checked={updChannel === 'stable'}
                className={updChannel === 'stable' ? 'active' : ''}
                onClick={() => setUpdateChannel('stable')}
              >
                {S.updChannelStable}
              </button>
              <button
                role="radio"
                aria-checked={updChannel === 'beta'}
                className={updChannel === 'beta' ? 'active' : ''}
                onClick={() => setUpdateChannel('beta')}
              >
                {S.updChannelPreview}
              </button>
            </div>
            <p className="prefs-hint dim">{S.updChannelHint}</p>
            {updState === 'idle' && (
              <>
                <button onClick={() => void doCheck()}>{S.updCheck}</button>
                <span className="prefs-hint">{S.updBrowserHint}</span>
              </>
            )}
            {updState === 'checking' && <span className="prefs-hint">{S.updChecking}</span>}
            {updState === 'none' && <span className="prefs-hint stat-ok">{S.updNone}</span>}
            {updState === 'found' && updInfo && (
              <>
                <span className="prefs-hint stat-ok">{S.updFound(updInfo.version)}</span>
                <button onClick={() => void doInstall()} disabled={updateBlocked} title={updateBlocked ? S.updBadgeBlocked : undefined}>
                  {S.updInstall}
                </button>
              </>
            )}
            {updState === 'installing' && <span className="prefs-hint">{S.updInstalling(updPct)}</span>}
            {updState === 'failed' && <span className="prefs-hint stat-bad">{S.updFailed}</span>}
            <p className="prefs-hint dim">{S.prefCloseHint}</p>
          </div>
        </div>
      )}
      <FieldMapDialog fieldMap={fieldMap} open={fmOpen} onClose={() => setFmOpen(false)} />
    </>
  );
}
