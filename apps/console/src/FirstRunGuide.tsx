/**
 * FirstRunGuide —— 首启向导（§7.3 权限引导 + §8.7 覆盖范围"首启向导"）。
 * 首次启动展示一次（localStorage 标记）;语言/本地网络权限/后端/预检四条要点。
 */
import { useI18n } from './i18n';

const FLAG = 'ghpaths.firstrun.v1';

export function shouldShowFirstRun(): boolean {
  try {
    return localStorage.getItem(FLAG) !== 'done';
  } catch {
    return false;
  }
}

export function FirstRunGuide({ onClose }: { onClose: () => void }): JSX.Element {
  const { S } = useI18n();
  const close = (): void => {
    try {
      localStorage.setItem(FLAG, 'done');
    } catch { /* 无存储也放行 */ }
    onClose();
  };
  return (
    <div className="prefs-overlay">
      <div className="prefs-card firstrun-card" role="dialog" aria-modal="true" aria-label={S.frTitle}>
        <h2>{S.frTitle}</h2>
        <ul className="firstrun-list">
          <li><b>🌐</b> {S.frLang}</li>
          <li><b>🔓</b> {S.frNetwork}</li>
          <li><b>🤖</b> {S.frBackends}</li>
          <li><b>✅</b> {S.frPreflight}</li>
        </ul>
        <div className="prefs-options">
          <button className="show-start" onClick={close}>{S.frStart}</button>
        </div>
      </div>
    </div>
  );
}
