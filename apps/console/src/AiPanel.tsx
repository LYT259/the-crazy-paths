/**
 * AiPanel —— 智能体侧栏（2026-08-30 彻底重做,参照 Codex / CC Switch / DeepSeek Harness）。
 *  - 首页 = 对话列表（标题/相对时间/条数,hover 删除）;点入才进聊天,← 返回列表
 *  - 多线程持久化 ghpaths.ai.threads;旧 ghpaths.ai.thread 单线程自动迁移为首条
 *  - composer:＋ 上下文菜单（附带演出状态/添加文件） + 自绘下拉
 *    （模型按供应商分组 / 权限四档:只读·自动·YOLO·完全访问[橙] / 思考:快·标准·深度）
 *  - 设置层:整层即面板（无外框,发丝线分区）——供应商下拉 + 密钥（可显隐） + 历史配置
 *  - 安全红线不变:安全链操作不在命令集;完全访问=解除演出态编辑锁,其余档位保留该锁
 */
import { useEffect, useRef, useState } from 'react';
import { useI18n } from './i18n';
import { GearIcon, SparkIcon } from './NavIcons';
import {
  executeAiTool, aiChat, buildWorkspaceContext, AI_PROVIDERS, AI_TIER_ORDER, migrateApproval,
  type AiApprovalLevel, type AiConfig, type AiEffort,
} from './aiAssistant';
import type { Strings } from './ui-strings';

interface Msg {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface Thread {
  id: string;
  title: string;
  updatedAt: number;
  msgs: Msg[];
}

const THREADS_KEY = 'ghpaths.ai.threads';
const OLD_THREAD_KEY = 'ghpaths.ai.thread';
const THREADS_MAX = 30;
const HIST_KEY = 'ghpaths.ai.configHistory';
const HIST_MAX = 20;
const ATTACH_MAX = 4000;

const titleFrom = (s: string | undefined): string => (s && s.trim() ? s.trim().slice(0, 24) : '新对话');

function loadThreads(): Thread[] {
  try {
    const raw = localStorage.getItem(THREADS_KEY);
    if (raw) {
      const v = JSON.parse(raw) as Thread[];
      if (Array.isArray(v)) return v.filter((t) => t && Array.isArray(t.msgs));
    }
    // 旧单线程 → 首条对话
    const old = localStorage.getItem(OLD_THREAD_KEY);
    if (old) {
      const m = JSON.parse(old) as Msg[];
      if (Array.isArray(m) && m.length > 0) {
        const firstUser = m.find((x) => x.role === 'user');
        const t: Thread = { id: `t-${Date.now()}`, title: titleFrom(firstUser?.content), updatedAt: Date.now(), msgs: m.slice(-200) };
        try { localStorage.setItem(THREADS_KEY, JSON.stringify([t])); localStorage.removeItem(OLD_THREAD_KEY); } catch { /* */ }
        return [t];
      }
    }
  } catch { /* */ }
  return [];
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

/** 档位显示名（兼容历史记录里的旧值） */
function tierName(v: string, S: Strings): string {
  switch (migrateApproval(v)) {
    case 'read-only': return S.aiTierReadOnly;
    case 'auto': return S.aiTierAuto;
    case 'yolo': return S.aiTierYolo;
    default: return S.aiTierFull;
  }
}

function tierDesc(v: AiApprovalLevel, S: Strings): string {
  switch (v) {
    case 'read-only': return S.aiTierReadOnlyD;
    case 'auto': return S.aiTierAutoD;
    case 'yolo': return S.aiTierYoloD;
    default: return S.aiTierFullD;
  }
}

/** ---------- 自绘下拉（替代原生 select;与 ＋ 菜单同一套浮层） ---------- */
interface AiMenuItem {
  key: string;
  label: string;
  desc?: string;
  group?: string;
  warn?: boolean;
  check?: boolean;
}

function Chevron(): JSX.Element {
  return (
    <svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 4.5 6 8l3.5-3.5" />
    </svg>
  );
}

function CheckMark(): JSX.Element {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8.5l3.4 3.4L13 5" />
    </svg>
  );
}

export function AiDropdown({ label, value, items, onPick, disabled, up = true, width }: {
  label: string;
  value: string;
  items: AiMenuItem[];
  onPick: (k: string) => void;
  disabled?: boolean;
  /** 向上弹（composer）;设置层向下弹 */
  up?: boolean;
  width?: number;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  let lastGroup = '';
  return (
    <div className="ai-dd">
      <button className="ai-ctl" aria-label={label} title={label} disabled={disabled}
        aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="ai-ctl-val">{value}</span>
        <Chevron />
      </button>
      {open && (
        <>
          <div className="ai-dd-backdrop" onClick={() => setOpen(false)} />
          <div className={`ai-menu ${up ? 'ai-menu-up' : ''}`} role="menu" style={width ? { minWidth: width } : undefined}>
            {items.map((it) => {
              const head = it.group && it.group !== lastGroup ? it.group : null;
              lastGroup = it.group ?? lastGroup;
              return (
                <div key={it.key}>
                  {head && <div className="ai-menu-group">{head}</div>}
                  <button role="menuitem" className={it.warn ? 'ai-menu-warn' : ''} onClick={() => { onPick(it.key); setOpen(false); }}>
                    <span className="ai-menu-main">
                      {it.label}
                      {it.check && <span className="ai-menu-check"><CheckMark /></span>}
                    </span>
                    {it.desc && <span className="ai-menu-desc">{it.desc}</span>}
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** ---------- 面板 ---------- */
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
  const [showKey, setShowKey] = useState(false);
  const [approval, setApproval] = useState<AiApprovalLevel>(() => migrateApproval(localStorage.getItem('ghpaths.ai.approval')));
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

  // 多线程
  const [threads, setThreads] = useState<Thread[]>(loadThreads);
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    try { localStorage.setItem(THREADS_KEY, JSON.stringify(threads.slice(0, THREADS_MAX))); } catch { /* */ }
  }, [threads]);
  const active = threads.find((t) => t.id === activeId) ?? null;

  const patchActive = (fn: (m: Msg[]) => Msg[]): void => {
    setThreads((ts) => ts.map((t) => (t.id === activeId ? { ...t, msgs: fn(t.msgs), updatedAt: Date.now() } : t)));
  };

  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingCall, setPendingCall] = useState<{ name: string; args: string } | null>(null);

  // 新消息自动滚到底
  useEffect(() => {
    msgsRef.current?.scrollTo({ top: msgsRef.current.scrollHeight });
  }, [active?.msgs.length, busy]);

  const prov = AI_PROVIDERS.find((pr) => pr.id === aiProvider) ?? AI_PROVIDERS[0]!;
  const config: AiConfig = {
    provider: aiProvider,
    baseUrl: prov.baseUrl,
    apiKey: aiKey,
    model: aiModel || prov.model,
  };

  const send = async (): Promise<void> => {
    if (!input.trim() || busy || !activeId) return;
    const text = input.trim();
    setInput('');
    setBusy(true);
    const userMsg: Msg = { role: 'user', content: text };
    setThreads((ts) => ts.map((t) => (t.id === activeId
      ? { ...t, msgs: [...t.msgs, userMsg], title: t.msgs.length === 0 ? titleFrom(text) : t.title, updatedAt: Date.now() }
      : t)));
    const history = [...(active?.msgs ?? []), userMsg];
    try {
      if (!config.apiKey) {
        patchActive((m) => [...m, { role: 'assistant', content: S.aiNeedKey }]);
        return;
      }
      const sysPrompt = `你是 GHPaths 演控台的智能体。当前演出工程状态:\n${buildWorkspaceContext(ctx.workspaceSummary)}\n安全规则:你不能触发急停/使能/开演/停止——这些操作永远不在你的权限内。你可以:查询状态、导出路径、修改路径(需用户确认)。`;
      const reply = await aiChat(config, [
        { role: 'system', content: sysPrompt },
        ...history,
      ], effort);
      patchActive((m) => [...m, { role: 'assistant', content: reply }]);
    } catch (e) {
      patchActive((m) => [...m, { role: 'assistant', content: `API 错误: ${e instanceof Error ? e.message : String(e)}` }]);
    } finally {
      setBusy(false);
    }
  };

  /** ＋菜单:附带演出状态（编排/时长/碰撞摘要 → 输入框） */
  const insertShowContext = (): void => {
    const snap = buildWorkspaceContext(ctx.workspaceSummary);
    setInput((v) => (v ? `${v}\n` : '') + `〈演出状态〉\n${snap}`);
    setPlusOpen(false);
  };

  /** ＋菜单:添加文件（截断到 ATTACH_MAX 字符） */
  const onFile = async (f: File): Promise<void> => {
    const text = (await f.text()).slice(0, ATTACH_MAX);
    const note = f.size > ATTACH_MAX ? '…(已截断)' : '';
    setInput((v) => (v ? `${v}\n` : '') + `〈文件 ${f.name}〉\n${text}${note}`);
    setPlusOpen(false);
  };

  const relTime = (ts: number): string => {
    const dt = Date.now() - ts;
    if (dt < 60_000) return '刚刚';
    if (dt < 3_600_000) return `${Math.floor(dt / 60_000)} 分钟前`;
    if (dt < 86_400_000) return `${Math.floor(dt / 3_600_000)} 小时前`;
    return new Date(ts).toLocaleDateString();
  };

  // composer 三下拉的数据
  const modelItems: AiMenuItem[] = prov.models.map((m) => ({
    key: m, label: m, group: prov.label, check: m === config.model,
  }));
  const tierItems: AiMenuItem[] = AI_TIER_ORDER.map((t) => ({
    key: t, label: tierName(t, S), desc: tierDesc(t, S), check: t === approval, warn: t === 'full',
  }));
  const effortItems: AiMenuItem[] = (['low', 'med', 'high'] as const).map((e) => ({
    key: e,
    label: e === 'low' ? S.aiEffortFast : e === 'med' ? S.aiEffortStd : S.aiEffortDeep,
    check: e === effort,
  }));

  const disabled = ctx.showPhase !== 'idle' || ctx.showMode;
  const inChat = activeId !== null;

  return (
    <div className="ai-panel">
      <div className="ai-panel-head">
        {inChat && (
          <button className="ai-head-ghost" title={S.aiBack} aria-label={S.aiBack} onClick={() => setActiveId(null)}>←</button>
        )}
        <span className="ai-head-glyph"><SparkIcon /></span>
        <span className="spacer" />
        {inChat && (
          <button className="ai-head-ghost" title={S.aiNewChat} onClick={() => { startChat(); setPendingCall(null); }}>
            ✧ {S.aiNewChat}
          </button>
        )}
        <button className="ai-cfg-btn" title={S.aiSection} aria-label={S.aiSection} aria-expanded={cfgOpen} onClick={() => setCfgOpen((v) => !v)}>
          <GearIcon />
        </button>
        <button className="ai-head-ghost" title={S.aiPanel} aria-label={S.aiPanel} onClick={onClose}>✕</button>
      </div>
      {disabled && <p className="ai-locked-banner">{S.aiDisabled}（演出态/模式锁）</p>}

      {/* ---------- 首页:对话列表 ---------- */}
      {!inChat && (
        <div className="ai-threads">
          <button className="ai-threads-new" onClick={startChat}>✧ {S.aiNewChat}</button>
          {threads.map((t) => (
            <div key={t.id} className="ai-thread-row" role="button" tabIndex={0}
              onClick={() => setActiveId(t.id)}
              onKeyDown={(e) => { if (e.key === 'Enter') setActiveId(t.id); }}>
              <span className="ai-thread-title">{t.title}</span>
              <span className="ai-thread-meta">
                {S.aiThreadsCount(t.msgs.length)} · {relTime(t.updatedAt)}
                <button className="ai-thread-del" title={S.aiDeleteThread} aria-label={S.aiDeleteThread}
                  onClick={(e) => { e.stopPropagation(); setThreads((ts) => ts.filter((x) => x.id !== t.id)); }}>
                  ✕
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {/* ---------- 聊天视图 ---------- */}
      {inChat && (
        <>
          <div className="ai-msgs" ref={msgsRef}>
            {active && active.msgs.map((m, i) => (
              <div key={i} className={`ai-msg ai-msg-${m.role}`}>{m.content}</div>
            ))}
            {busy && <div className="ai-msg ai-msg-assistant ai-typing">●●●</div>}
          </div>
          {pendingCall && (
            <div className="ai-confirm">
              <p>{S.aiConfirmBody(pendingCall.name)}</p>
              <div className="prefs-options">
                <button className="show-start" onClick={() => {
                  const r = executeAiTool({ name: pendingCall.name, arguments: pendingCall.args }, { ...ctx, approvalLevel: 'yolo' });
                  patchActive((m) => [...m, { role: 'system', content: `⟨已执行 ${pendingCall.name}: ${r}⟩` }]);
                  setPendingCall(null);
                }}>{S.aiConfirmYes}</button>
                <button onClick={() => setPendingCall(null)}>{S.aiConfirmNo}</button>
              </div>
            </div>
          )}
          <div className="ai-composer">
            <div className="ai-input-row">
              <div className="ai-plus-wrap">
                <button className="ai-plus" aria-label={S.aiCtxShow} title={S.aiCtxShow} onClick={() => setPlusOpen((o) => !o)} disabled={disabled}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </button>
                {plusOpen && (
                  <>
                    <div className="ai-plus-backdrop" onClick={() => setPlusOpen(false)} />
                    <div className="ai-menu ai-menu-up" role="menu">
                      <button role="menuitem" onClick={insertShowContext}>
                        <span className="ai-menu-main">◈ {S.aiCtxShow}</span>
                        <span className="ai-menu-desc">{S.aiCtxShowDesc}</span>
                      </button>
                      <button role="menuitem" onClick={() => fileRef.current?.click()}>
                        <span className="ai-menu-main">🗎 {S.aiAttachFile}</span>
                      </button>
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
                <AiDropdown label={S.aiModel} value={config.model} items={modelItems}
                  onPick={(m) => setAi('model', m)} disabled={disabled} />
              ) : (
                <input className="ai-ctl ai-ctl-text" aria-label={S.aiModel} title={S.aiModel}
                  value={aiModel} placeholder={prov.model} onChange={(e) => setAi('model', e.target.value)} disabled={disabled} />
              )}
              <AiDropdown label={S.aiPermission} value={tierName(approval, S)} items={tierItems}
                onPick={(k) => setAi('approval', k)} disabled={disabled} />
              <AiDropdown label={S.aiEffort}
                value={effort === 'low' ? S.aiEffortFast : effort === 'med' ? S.aiEffortStd : S.aiEffortDeep}
                items={effortItems} onPick={(k) => setAi('effort', k)} disabled={disabled} />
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
        </>
      )}

      {/* ---------- 设置层（整层即面板,无外框;发丝线分区） ---------- */}
      {cfgOpen && (
        <div className="ai-config" role="dialog" aria-label={S.aiSection}>
          <div className="ai-config-head">
            <h2>{S.aiSection}</h2>
            <button aria-label={S.aiClose} title={S.aiClose} onClick={() => setCfgOpen(false)}>✕</button>
          </div>
          <div className="ai-cfg-sec">
            <p className="ai-cfg-label">{S.aiProvider}</p>
            <AiDropdown label={S.aiProvider} value={prov.label} up={false}
              items={AI_PROVIDERS.map((p) => ({
                key: p.id, label: p.label, desc: p.baseUrl, check: p.id === aiProvider,
              }))}
              onPick={(id) => {
                setAi('provider', id);
                const p = AI_PROVIDERS.find((x) => x.id === id);
                if (p) setAi('model', p.model);
              }} />
          </div>
          <div className="ai-cfg-sec">
            <p className="ai-cfg-label">{S.aiApiKey}</p>
            <div className="ai-key-field">
              <input type={showKey ? 'text' : 'password'} value={aiKey}
                onChange={(e) => setAi('key', e.target.value)} placeholder="sk-..." />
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
          {hist.length > 0 && (
            <div className="ai-cfg-sec">
              <p className="ai-cfg-label">{S.aiCfgHist}</p>
              <ul className="ai-cfg-hist">
                {hist.map((h, i) => (
                  <li key={i}>
                    <span className="ai-hist-at">{h.at}</span>
                    <span className="ai-hist-body">
                      {AI_PROVIDERS.find((p) => p.id === h.provider)?.label ?? h.provider} · {h.model} ·{' '}
                      {tierName(h.approval, S)} ·{' '}
                      {h.effort === 'low' ? S.aiEffortFast : h.effort === 'high' ? S.aiEffortDeep : S.aiEffortStd}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );

  /** 新建对话（空线程,首条消息发出时定标题） */
  function startChat(): void {
    const t: Thread = { id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: S.aiNewChat, updatedAt: Date.now(), msgs: [] };
    setThreads((ts) => [t, ...ts].slice(0, THREADS_MAX));
    setActiveId(t.id);
    setInput('');
    setPendingCall(null);
  }
}
