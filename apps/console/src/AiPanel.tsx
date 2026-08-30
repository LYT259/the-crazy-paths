/**
 * AiPanel —— 智能体侧栏（§10.18 v1.17 + §4 Harness 改造 + 2026-08-30 Codex 式重构）。
 * Codex composer 形态:无标题栏（图标+⚙+新对话+关闭）;输入区 = 圆角 composer 容器,
 * 内含左「＋」上下文菜单、无占位符输入框、圆形发送键,下沿一行紧凑控件（模型/权限/强度）;
 * 设置弹层只留供应商+密钥+历史配置（模型/权限/强度在 composer 调,与 Codex 一致）;
 * 会话历史持久化(ghpaths.ai.thread)——重开面板不丢记录;
 * 安全:安全链操作不在命令集;演出态/模式锁下面板禁用。
 */
import { useEffect, useRef, useState } from 'react';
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
const ATTACH_MAX = 4000;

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

/** 智能体星标（替代 emoji:四角星 + 轨道点,呼应"驻场智能体"） */
function AgentGlyph(): JSX.Element {
  return (
    <svg className="ai-glyph" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M7 1l1.7 4L13 7l-4.3 2L7 13l-1.7-4L1 7l4.3-2z" fill="currentColor" />
      <circle cx="13.4" cy="13.4" r="1.5" fill="currentColor" opacity="0.55" />
    </svg>
  );
}

/** 齿轮（SVG 描边,替代过小的 ⚙ 字形） */
function GearIcon(): JSX.Element {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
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
  const [plusOpen, setPlusOpen] = useState(false);
  const [hist, setHist] = useState<ConfigHistEntry[]>(loadHist);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const msgsRef = useRef<HTMLDivElement | null>(null);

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

  // 弹层/加号菜单 Esc 关闭
  useEffect(() => {
    if (!cfgOpen && !plusOpen) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { setCfgOpen(false); setPlusOpen(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cfgOpen, plusOpen]);

  // 会话历史持久化（§4d）
  const [msgs, setMsgs] = useState<Msg[]>(loadThread);
  useEffect(() => {
    try { localStorage.setItem(THREAD_KEY, JSON.stringify(msgs.slice(-THREAD_MAX))); } catch { /* */ }
  }, [msgs]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingCall, setPendingCall] = useState<{ name: string; args: string } | null>(null);

  // 新消息自动滚到底
  useEffect(() => {
    msgsRef.current?.scrollTo({ top: msgsRef.current.scrollHeight });
  }, [msgs, busy]);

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
        setMsgs((m) => [...m, { role: 'assistant', content: S.aiNoKey }]);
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

  /** ＋菜单:插入工程快照（workspace 上下文注入,DSH 借鉴） */
  const insertSnapshot = (): void => {
    const snap = buildWorkspaceContext(ctx.workspaceSummary);
    setInput((v) => (v ? `${v}\n` : '') + `〈工程快照〉\n${snap}`);
    setPlusOpen(false);
  };

  /** ＋菜单:附加文本文件（截断到 ATTACH_MAX 字符） */
  const onFile = async (f: File): Promise<void> => {
    const text = (await f.text()).slice(0, ATTACH_MAX);
    const note = f.size > ATTACH_MAX ? '…(已截断)' : '';
    setInput((v) => (v ? `${v}\n` : '') + `〈附件 ${f.name}〉\n${text}${note}`);
    setPlusOpen(false);
  };

  const disabled = ctx.showPhase !== 'idle' || ctx.showMode;
  const modelOptions = aiModel && !prov.models.includes(aiModel) ? [aiModel, ...prov.models] : prov.models;

  return (
    <div className="ai-panel">
      <div className="ai-panel-head">
        <span className="ai-head-glyph"><AgentGlyph /></span>
        <span className="spacer" />
        <button className="ai-cfg-btn" title={S.aiSection} aria-label={S.aiSection} aria-expanded={cfgOpen} onClick={() => setCfgOpen((v) => !v)}>
          <GearIcon />
        </button>
        <button className="ai-head-ghost" title={S.aiNewChat} onClick={() => { setMsgs([]); setPendingCall(null); }}>
          ✧ {S.aiNewChat}
        </button>
        <button className="ai-head-ghost" title={S.aiPanel} aria-label={S.aiPanel} onClick={onClose}>✕</button>
      </div>
      {disabled && <p className="ai-locked-banner">{S.aiDisabled}（演出态/模式锁）</p>}
      <div className="ai-msgs" ref={msgsRef}>
        {msgs.length === 0 && !busy && <div className="ai-msg-empty">{S.aiNoKey}</div>}
        {msgs.map((m, i) => (
          <div key={i} className={`ai-msg ai-msg-${m.role}`}>{m.content}</div>
        ))}
        {busy && <div className="ai-msg ai-msg-assistant ai-typing">●●●</div>}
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

      {/* Codex 式 composer:＋ 上下文菜单 + 无占位符输入 + 圆形发送;下沿一行紧凑控件 */}
      <div className="ai-composer">
        <div className="ai-input-row">
          <div className="ai-plus-wrap">
            <button className="ai-plus" aria-label={S.aiPanel} title={S.aiPlusSnapshot} onClick={() => setPlusOpen((o) => !o)} disabled={disabled}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
            {plusOpen && (
              <>
                <div className="ai-plus-backdrop" onClick={() => setPlusOpen(false)} />
                <div className="ai-plus-menu" role="menu">
                  <button role="menuitem" onClick={() => { setMsgs([]); setPendingCall(null); setPlusOpen(false); }}>
                    ✧ {S.aiNewChat}
                  </button>
                  <button role="menuitem" onClick={insertSnapshot}>◈ {S.aiPlusSnapshot}</button>
                  <button role="menuitem" onClick={() => fileRef.current?.click()}>🗎 {S.aiPlusAttach}</button>
                </div>
              </>
            )}
          </div>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void send(); }}
            disabled={disabled}
          />
          <button className="ai-send" aria-label={S.aiSend} title={S.aiSend} onClick={() => void send()} disabled={disabled || busy || !input.trim()}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m5 12 7-7 7 7M12 19V5" />
            </svg>
          </button>
        </div>
        <div className="ai-composer-controls">
          {prov.models.length > 0 ? (
            <select className="ai-ctl" aria-label={S.aiModel} title={S.aiModel}
              value={aiModel || prov.model} onChange={(e) => setAi('model', e.target.value)} disabled={disabled}>
              {modelOptions.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          ) : (
            <input className="ai-ctl ai-ctl-text" aria-label={S.aiModel} title={S.aiModel}
              value={aiModel} placeholder={prov.model} onChange={(e) => setAi('model', e.target.value)} disabled={disabled} />
          )}
          <select className="ai-ctl" aria-label={S.aiPermission} title={S.aiPermission}
            value={approval} onChange={(e) => setAi('approval', e.target.value)} disabled={disabled}>
            <option value="suggest">{S.aiLevelSuggest}</option>
            <option value="auto-edit">{S.aiLevelAuto}</option>
            <option value="full-auto">{S.aiLevelFull}</option>
          </select>
          <select className="ai-ctl" aria-label={S.aiEffort} title={S.aiEffort}
            value={effort} onChange={(e) => setAi('effort', e.target.value)} disabled={disabled}>
            <option value="low">{S.aiEffortLow}</option>
            <option value="med">{S.aiEffortMed}</option>
            <option value="high">{S.aiEffortHigh}</option>
          </select>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.md,.json,.csv,.log,text/plain"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) await onFile(f);
            e.target.value = '';
          }}
        />
      </div>

      {/* 设置层（2026-08-30 用户指令:只在 agent 区域内展开,不挡主界面——其余功能照常可用） */}
      {cfgOpen && (
        <div
          className="ai-config"
          role="dialog"
          aria-label={S.aiSection}
        >
          <div className="ai-config-head">
            <h2>{S.aiSection}</h2>
            <button aria-label={S.aiClose} title={S.aiClose} onClick={() => setCfgOpen(false)}>✕</button>
          </div>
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
                {S.aiApiKey}
                <input type="password" value={aiKey} onChange={(e) => setAi('key', e.target.value)} placeholder="sk-..." />
              </label>
            </div>
            {/* 历史配置记录（每次配置变更留痕,可回溯改了什么;空则整节不渲染） */}
            {hist.length > 0 && (
              <>
                <p className="prefs-section">{S.aiCfgHist}</p>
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
              </>
            )}
            <p className="prefs-hint dim">{S.prefCloseHint}</p>
        </div>
      )}
    </div>
  );
}
