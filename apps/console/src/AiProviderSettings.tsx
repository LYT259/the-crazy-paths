/**
 * AiProviderSettings —— AI 供应商/密钥配置（§10.18;2026-09-05 用户指令:AI 设置统一收进 Preferences）。
 * 从 AiPanel 设置层抽出共用:供应商下拉（baseUrl 描述行）+ 密钥（显隐）+ 历史配置清单。
 * 读写同一组 ghpaths.ai.* 键——面板聊天与 Preferences 两处看到的状态恒一致。
 */
import { useState } from 'react';
import { useI18n } from './i18n';
import { AI_PROVIDERS } from './aiAssistant';
import { AiDropdown } from './AiPanel';

export function AiProviderSettings(): JSX.Element {
  const { S } = useI18n();
  const [aiProvider, setAiProvider] = useState(() => localStorage.getItem('ghpaths.ai.provider') ?? 'glm');
  const [aiKey, setAiKey] = useState(() => localStorage.getItem('ghpaths.ai.key') ?? '');
  const [showKey, setShowKey] = useState(false);
  const prov = AI_PROVIDERS.find((pr) => pr.id === aiProvider) ?? AI_PROVIDERS[0]!;

  const setKey = (v: string): void => {
    setAiKey(v);
    try { localStorage.setItem('ghpaths.ai.key', v); } catch { /* 配额满静默 */ }
  };
  const setProvider = (id: string): void => {
    setAiProvider(id);
    try { localStorage.setItem('ghpaths.ai.provider', id); } catch { /* */ }
    const p = AI_PROVIDERS.find((x) => x.id === id);
    if (p) {
      try { localStorage.setItem('ghpaths.ai.model', p.model); } catch { /* */ }
      window.dispatchEvent(new CustomEvent('ghpaths:ai-config-change', { detail: id }));
    }
  };

  return (
    <>
      <div className="ai-cfg-sec">
        <p className="ai-cfg-label">{S.aiProvider}</p>
        <AiDropdown label={S.aiProvider} value={prov.label} up={false}
          items={AI_PROVIDERS.map((p) => ({
            key: p.id, label: p.label, desc: p.baseUrl, check: p.id === aiProvider,
          }))}
          onPick={setProvider} />
      </div>
      <div className="ai-cfg-sec">
        <p className="ai-cfg-label">{S.aiApiKey}</p>
        <div className="ai-key-field">
          <input type={showKey ? 'text' : 'password'} value={aiKey}
            onChange={(e) => setKey(e.target.value)} placeholder="sk-..." />
          <button className="ai-key-eye" aria-label={showKey ? S.aiHideKey : S.aiShowKey}
            title={showKey ? S.aiHideKey : S.aiShowKey} onClick={() => setShowKey((v) => !v)}>
            {showKey ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9.9 5.2A9.8 9.8 0 0 1 12 5c7 0 10 7 10 7a17 17 0 0 1-3.1 4M6.6 6.6A16.7 16.7 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6M10 10a2.8 2.8 0 1 0 4 4" />
                <path d="M3.5 3.5l17 17" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z" />
                <circle cx="12" cy="12" r="2.8" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </>
  );
}
