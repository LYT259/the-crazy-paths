/**
 * AiPanel —— 智能体侧栏（§10.18 v1.17 + §4 Harness 改造 + 2026-08-28 批次六）。
 * Codex/DSH composer 形态:消息区撑满、输入框贴底,无散落下拉框;
 * 全部配置（供应商/模型/密钥/权限/强度）收进标题右侧 ⚙ 弹层,含历史配置记录;
 * 会话历史持久化(ghpaths.ai.thread)——重开面板不丢记录;
 * 安全:安全链操作不在命令集;演出态/模式锁下面板禁用。
 */
import { useEffect, useState } from 'react';
import { useI18n } from './i18n';
import {
  executeAiTool, aiChat, buildWorkspaceContext, AI_PROVIDERS,
  type AiApprovalLevel, type AiConfig, type AiEffort,
} from './aiAssistant';

interface Msg {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

const THREAD_KEY = 'ghpaths.ai.thread';
const THREAD_MAX = 200;
const HIST_KEY = 'ghpaths.ai.configHistory';
const HIST_MAX = 20;

function loadThread(): Msg[] {
  try {
    const raw = localStorage.getItem(THREAD_KEY);
    if (!raw) return [];
    const v = JSON.parse(raw) as Msg[];
    return Array.isArray(v) ? v.slice(-THREAD_MAX) : [];
  } catch { return []; }
}

interface ConfigHistEntry {
  at: string;
  provider: string;
  model: string;
  approval: string;
  effort: string;
}

function loadHist(): ConfigHistEntry[] {
  try {
    const raw = localStorage.getItem(HIST_KEY);
    if (!raw) return [];
    const v = JSON.parse(raw) as ConfigHistEntry[];
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

export function AiPanel({ ctx, onClose }: {
  ctx: {
    showPhase: string;
    showMode: boolean;
    onModifyPath: (robot: number, idx: number, xM: number, yM: number) => string | null;
    onQueryState: () => string;
    onExportPath: (robot: number, fmt: string) => string | null;
    workspaceSummary: { pathCount: number; totalWaypoints: number; violations: number; showDuration: number; robotList: number[] };
  };
  onClose: () => void;
}): JSX.Element {
  const { S } = useI18n();
  // 配置（仅存本机）
  const [aiProvider, setAiProvider] = useState(() => localStorage.getItem('ghpaths.ai.provider') ?? 'glm');
  const [aiModel, setAiModel] = useState(() => localStorage.getItem('ghpaths.ai.model') ?? '');
  const [aiKey, setAiKey] = useState(() => localStorage.getItem('ghpaths.ai.key') ?? '');
  const [approval, setApproval] = useState<AiApprovalLevel>(() => {
    const v = localStorage.getItem('ghpaths.ai.approval');
    return v === 'auto-edit' || v === 'full-auto' ? v : 'suggest';
  });
  const [effort, setEffort] = useState<AiEffort>(() => {
    const v = localStorage.getItem('ghpaths.ai.effort');
    return v === 'low' || v === 'high' ? v : 'med';
  });
  const [cfgOpen, setCfgOpen] = useState(false);
  const [hist, setHist] = useState<ConfigHistEntry[]>(loadHist);

  /** 配置变更 = 即时保存 + 记一条历史（与上一条相同则不重复记） */
  const setAi = (k: 'provider' | 'model' | 'key' | 'approval' | 'effort', v: string): void => {
    if (k === 'provider') setAiProvider(v);
    if (k === 'model') setAiModel(v);
    if (k === 'key') setAiKey(v);
    if (k === 'approval') setApproval(v as AiApprovalLevel);
    if (k === 'effort') setEffort(v as AiEffort);
    try { localStorage.setItem(`ghpaths.ai.${k}`, v); } catch { /* 配额满静默 */ }
    const next: ConfigHistEntry = {
      at: new Date().toLocaleString(),
      provider: k === 'provider' ? v : aiProvider,
      model: k === 'model' ? v : (aiModel || (AI_PROVIDERS.find((pr) => pr.id === (k === 'provider' ? v : aiProvider))?.model ?? '')),
      approval: k === 'approval' ? v : approval,
      effort: k === 'effort' ? v : effort,
    };
    setHist((h) => {
      const last = h[0];
      if (last && last.provider === next.provider && last.model === next.model
        && last.approval === next.approval && last.effort === next.effort) return h;
      const nh = [next, ...h].slice(0, HIST_MAX);
      try { localStorage.setItem(HIST_KEY, JSON.stringify(nh)); } catch { /* */ }
      return nh;
    });
  };

  // 弹层 Esc 关闭
  useEffect(() => {
    if (!cfgOpen) return;
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') setCfgOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cfgOpen]);

  // 会话历史持久化（§4d）
  const [msgs, setMsgs] = useState<Msg[]>(loadThread);
  useEffect(() => {
    try { localStorage.setItem(THREAD_KEY, JSON.stringify(msgs.slice(-THREAD_MAX))); } catch { /* */ }
  }, [msgs]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingCall, setPendingCall] = useState<{ name: string; args: string } | null>(null);

  const prov = AI_PROVIDERS.find((pr) => pr.id === aiProvider) ?? AI_PROVIDERS[0]!;
  const config: AiConfig = {
    provider: aiProvider,
    baseUrl: prov.baseUrl,
    apiKey: aiKey,
    model: aiModel || prov.model,
  };

  const send = async (): Promise<void> => {
    if (!input.trim() || busy) return;
    const userMsg: Msg = { role: 'user', content: input.trim() };
    setInput('');
    setBusy(true);
    const history = [...msgs, userMsg];
    setMsgs(history);
    try {
      if (!config.apiKey) {
        setMsgs((m) => [...m, { role: 'assistant', content: `${S.aiDisabled} — ${S.aiKeyHint}` }]);
        return;
      }
      const sysPrompt = `你是 GHPaths 演控台的智能体。当前演出工程状态:\n${buildWorkspaceContext(ctx.workspaceSummary)}\n安全规则:你不能触发急停/使能/开演/停止——这些操作永远不在你的权限内。你可以:查询状态、导出路径、修改路径(需用户确认)。`;
      const reply = await aiChat(config, [
        { role: 'system', content: sysPrompt },
        ...history,
      ], effort);
      setMsgs((m) => [...m, { role: 'assistant', content: reply }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: 'assistant', content: `API 错误: ${e instanceof Error ? e.message : String(e)}` }]);
    } finally {
      setBusy(false);
    }
  };

  const disabled = ctx.showPhase !== 'idle' || ctx.showMode;
  const modelOptions = aiModel && !prov.models.includes(aiModel) ? [aiModel, ...prov.models] : prov.models;

  return (
    <div className="ai-panel">
      <div className="ai-panel-head">
        <b>🤖 {S.aiPanel}</b>
        <span className="spacer" />
        <button className="ai-cfg-btn" title={S.aiSection} aria-label={S.aiSection} onClick={() => setCfgOpen(true)}>⚙</button>
        <button title={S.aiNewChat} onClick={() => { setMsgs([]); setPendingCall(null); }}>✧ {S.aiNewChat}</button>
        <button title={S.aiPanel} onClick={onClose}>✕</button>
      </div>
      {disabled && <p className="prefs-hint stat-bad">{S.aiDisabled}（演出态/模式锁）</p>}
      <div className="ai-msgs">
        {msgs.map((m, i) => (
          <div key={i} className={`ai-msg ai-msg-${m.role}`}>{m.content}</div>
        ))}
        {busy && <div className="ai-msg ai-msg-assistant">…</div>}
      </div>
      {pendingCall && (
        <div className="ai-confirm">
          <p>{S.aiConfirmBody(pendingCall.name)}</p>
          <div className="prefs-options">
            <button className="show-start" onClick={() => {
              const r = executeAiTool({ name: pendingCall.name, arguments: pendingCall.args }, { ...ctx, approvalLevel: 'full-auto' });
              setMsgs((m) => [...m, { role: 'system', content: `⟨已执行 ${pendingCall.name}: ${r}⟩` }]);
              setPendingCall(null);
            }}>{S.aiConfirmYes}</button>
            <button onClick={() => setPendingCall(null)}>{S.aiConfirmNo}</button>
          </div>
        </div>
      )}
      <div className="ai-input-row">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void send(); }}
          placeholder={S.aiInput}
          disabled={disabled}
        />
        <button onClick={() => void send()} disabled={disabled || busy}>{S.aiSend}</button>
      </div>

      {/* 配置弹层（§2c:标题右侧 ⚙——供应商/模型/密钥/权限/强度 + 历史配置记录） */}
      {cfgOpen && (
        <div className="prefs-overlay" onClick={() => setCfgOpen(false)}>
          <div
            className="prefs-card ai-config"
            role="dialog"
            aria-modal="true"
            aria-label={S.aiSection}
            onClick={(e) => e.stopPropagation()}
          >
            <h2>{S.aiSection}</h2>
            <div className="ai-config-body">
              <label>
                {S.aiProvider}
                <select value={aiProvider} onChange={(e) => {
                  setAi('provider', e.target.value);
                  const p = AI_PROVIDERS.find((x) => x.id === e.target.value);
                  if (p) setAi('model', p.model);
                }}>
                  {AI_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
              <label>
                {S.aiModel}
                {prov.models.length > 0 ? (
                  <select value={aiModel || prov.model} onChange={(e) => setAi('model', e.target.value)}>
                    {modelOptions.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                ) : (
                  <input type="text" value={aiModel} onChange={(e) => setAi('model', e.target.value)} placeholder={prov.model} />
                )}
              </label>
              <label>
                {S.aiApiKey}
                <input type="password" value={aiKey} onChange={(e) => setAi('key', e.target.value)} placeholder="sk-..." />
              </label>
              <label>
                {S.aiPermission}
                <select value={approval} onChange={(e) => setAi('approval', e.target.value)}>
                  <option value="suggest">{S.aiLevelSuggest}</option>
                  <option value="auto-edit">{S.aiLevelAuto}</option>
                  <option value="full-auto">{S.aiLevelFull}</option>
                </select>
              </label>
              <label>
                {S.aiEffort}
                <select value={effort} onChange={(e) => setAi('effort', e.target.value)}>
                  <option value="low">{S.aiEffortLow}</option>
                  <option value="med">{S.aiEffortMed}</option>
                  <option value="high">{S.aiEffortHigh}</option>
                </select>
              </label>
            </div>
            <p className="prefs-hint">{S.aiKeyHint}</p>
            {/* 历史配置记录（§2c:每次配置变更留痕,可回溯改了什么） */}
            <p className="prefs-section">{S.aiCfgHist}</p>
            {hist.length === 0 ? (
              <p className="prefs-hint dim">{S.aiCfgHistEmpty}</p>
            ) : (
              <ul className="ai-cfg-hist">
                {hist.map((h, i) => (
                  <li key={i}>
                    <span className="ai-hist-at">{h.at}</span>
                    <span className="ai-hist-body">
                      {AI_PROVIDERS.find((p) => p.id === h.provider)?.label ?? h.provider} · {h.model} ·{' '}
                      {h.approval === 'suggest' ? S.aiLevelSuggest : h.approval === 'auto-edit' ? S.aiLevelAuto : S.aiLevelFull} ·{' '}
                      {h.effort === 'low' ? S.aiEffortLow : h.effort === 'high' ? S.aiEffortHigh : S.aiEffortMed}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="prefs-hint dim">{S.prefCloseHint}</p>
          </div>
        </div>
      )}
    </div>
  );
}
