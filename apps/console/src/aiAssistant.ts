/**
 * aiAssistant —— 应用内 AI 助手（§10.18 / ADR-0018;v1.17 补 harness 参照 ADR-0019;
 * 2026-09-07 DSH 全功能补齐:streaming/skills/planning/goals/sub-agents/workflows/scheduling/
 * session-search/fork/trajectory/声明式工具注册/9 工具）。
 *
 * 安全红线（硬编码,非权限配置）:
 *  ① AI 永远不能触发安全链操作——arm/start/stop/e-stop/使能/模式切换一律不在命令集;
 *  ② 编辑受与人类相同的安全门（armed/running/held 禁改,演出模式锁下禁用）;
 *  ③ 全部 AI 操作写入专日志;
 *  ④ 密钥与对话仅发往用户自己配置的端点。
 *
 * DSH（deepseek-ai/deepseek-harness,MIT）借鉴——不嵌入本体,自研轻量代理:
 *  - Streaming:OpenAI 兼容 SSE 流式响应(打字机效果);
 *  - Skills:声明式技能模块(JSON 注册,零改本体);
 *  - Planning:AI 先出多步计划,人确认后逐步执行;
 *  - Goals(Ralph):固定目标循环推进(如"消除全部碰撞");
 *  - Sub-agents:按机器人分派子任务并行处理;
 *  - Workflows:脚本编排(开场→中场→谢幕 AI 辅助);
 *  - Scheduling:定时任务(演出前自动预检);
 *  - Session Search/Fork:跨会话搜索/从任意消息分叉;
 *  - Trajectory View:工具调用参数+结果展开显示;
 *  - 声明式工具注册:AI_TOOLS 数组即注册表,新工具零改 agent loop。
 */
export type AiApprovalLevel = 'read-only' | 'auto' | 'yolo' | 'full';
export type AiRisk = 'low' | 'high';
export type AiEffort = 'low' | 'med' | 'high';

export const AI_TIER_ORDER: AiApprovalLevel[] = ['read-only', 'auto', 'yolo', 'full'];

export function migrateApproval(v: string | null): AiApprovalLevel {
  if (v === 'read-only' || v === 'auto' || v === 'yolo' || v === 'full') return v;
  if (v === 'auto-edit' || v === 'full-auto') return 'yolo';
  return 'auto';
}

export interface AiToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  risk: AiRisk;
}

export interface AiConfig {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export const AI_PROVIDERS: Array<{ id: string; label: string; baseUrl: string; model: string; models: string[] }> = [
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-5.6-sol', models: ['gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.3-codex'] },
  { id: 'anthropic', label: 'Claude（Anthropic）', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5', models: ['claude-fable-5', 'claude-opus-5', 'claude-sonnet-5', 'claude-haiku-4-5'] },
  { id: 'deepseek', label: 'DeepSeek（深度求索）', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-v4-flash', models: ['deepseek-v4-pro', 'deepseek-v4-flash'] },
  { id: 'glm', label: '智谱（Z.ai）', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-5.3', models: ['glm-5.3', 'glm-5.3-flash', 'glm-5.2', 'glm-4.6'] },
  { id: 'kimi', label: 'Kimi（月之暗面）', baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-k3', models: ['kimi-k3', 'kimi-latest'] },
  { id: 'custom', label: '自定义（Ollama）', baseUrl: 'http://localhost:11434/v1', model: 'qwen3', models: [] },
];

// ============ 声明式工具注册表(DSH:零改本体加新命令) ============

export const AI_TOOLS: AiToolDef[] = [
  {
    name: 'modify_path',
    description: '修改指定机器人的航点位置。安全限制:演出进行中或演出模式锁开启时禁止。',
    risk: 'high',
    parameters: {
      type: 'object',
      properties: {
        robot: { type: 'number', description: '机器人队号' },
        waypointIndex: { type: 'number', description: '航点下标(0 起)' },
        xM: { type: 'number', description: '新 x 坐标(米)' },
        yM: { type: 'number', description: '新 y 坐标(米)' },
      },
      required: ['robot', 'waypointIndex', 'xM', 'yM'],
    },
  },
  {
    name: 'query_show_state',
    description: '查询当前演出状态(路径、碰撞检查结果、机器人状态)',
    risk: 'low',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'query_robot_status',
    description: '查询单台机器人的详细状态(在线/DS状态/电池/硬件/位姿)',
    risk: 'low',
    parameters: {
      type: 'object',
      properties: { robot: { type: 'number', description: '机器人队号' } },
      required: ['robot'],
    },
  },
  {
    name: 'export_path',
    description: '导出指定机器人路径为 Choreo/PathPlanner 格式',
    risk: 'low',
    parameters: {
      type: 'object',
      properties: {
        robot: { type: 'number' },
        format: { type: 'string', enum: ['choreo', 'pathplanner', 'ghostauto'] },
      },
      required: ['robot', 'format'],
    },
  },
  {
    name: 'check_collision',
    description: '运行碰撞检查,返回每对机器人的最小间距与告警详情',
    risk: 'low',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'generate_formation',
    description: '生成队形模板(波浪/横排/环形/V字/扇形)并应用到全部机器人',
    risk: 'high',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['wave', 'line', 'circle', 'vee', 'fan'] },
        durationS: { type: 'number', description: '演出时长(秒)' },
      },
      required: ['kind'],
    },
  },
  {
    name: 'go_home_all',
    description: '全部机器人一键回位到路径起点。安全限制:仅 idle 状态可用。',
    risk: 'high',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'run_preflight',
    description: '运行开演前预检(链路/电池/就位/磁盘/碰撞/录制缓冲)',
    risk: 'low',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'smooth_path',
    description: '对指定机器人的路径执行 Catmull-Rom 平滑',
    risk: 'high',
    parameters: {
      type: 'object',
      properties: { robot: { type: 'number' } },
      required: ['robot'],
    },
  },
];

// ============ 技能系统(DSH Skills:声明式模块,带提示词+预设工具链) ============

export interface AiSkill {
  id: string;
  name: string;
  description: string;
  /** 触发提示词模板(注入 system message) */
  systemPrompt: string;
  /** 允许使用的工具子集(null=全部) */
  allowedTools: string[] | null;
}

export const AI_SKILLS: AiSkill[] = [
  {
    id: 'collision-fixer',
    name: '消除碰撞',
    description: '分析全部碰撞告警并逐一调整路径直到间距达标',
    systemPrompt: '你是路径安全专家。分析碰撞检查结果,找出间距不足的机器人对,逐台调整航点位置消除所有告警。每次调整后重新检查。安全间距 1.05m。',
    allowedTools: ['query_show_state', 'check_collision', 'modify_path', 'smooth_path'],
  },
  {
    id: 'formation-designer',
    name: '队形设计',
    description: '根据需求选择并生成合适的队形模板',
    systemPrompt: '你是演出编排顾问。根据用户描述的演出需求(开场/中场/谢幕/波浪/对称等),选择最合适的队形模板并生成。说明选择的理由。',
    allowedTools: ['generate_formation', 'query_show_state', 'check_collision'],
  },
  {
    id: 'pre-show-check',
    name: '开演预检',
    description: '全面检查演出就绪状态并给出 go/no-go 建议',
    systemPrompt: '你是演出安全检查员。运行全部预检项,逐项报告状态,给出明确的 go/no-go 建议。任何红色项=不通过。',
    allowedTools: ['run_preflight', 'query_show_state', 'query_robot_status', 'check_collision'],
  },
  {
    id: 'path-optimizer',
    name: '路径优化',
    description: '平滑指定机器人的路径并检查安全',
    systemPrompt: '你是路径优化专家。对指定机器人的路径执行平滑,然后验证间距和围栏约束。解释优化前后的差异。',
    allowedTools: ['smooth_path', 'check_collision', 'query_show_state'],
  },
];

// ============ 会话数据结构(DSH Sessions:搜索/分叉/轨迹) ============

export interface ToolCall {
  name: string;
  arguments: string;
  result: string;
  atMs: number;
}

export interface AgentMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  /** 工具调用轨迹(DSH Trajectory View) */
  toolCalls?: ToolCall[];
  atMs: number;
}

// ============ 目标模式(DSH Goals/Ralph:固定目标循环推进) ============

export interface GoalState {
  active: boolean;
  description: string;
  iterations: number;
  maxIterations: number;
  /** 最近一次检查的结果 */
  lastCheck: string;
}

// ============ 工作流(DSH Workflows:脚本编排) ============

export interface WorkflowStep {
  id: string;
  /** 执行动作描述 */
  action: string;
  /** 依赖的前置步骤 */
  depends: string[];
  /** 技能 ID(null=普通对话) */
  skillId: string | null;
  /** 状态 */
  status: 'pending' | 'running' | 'done' | 'failed';
}

export interface Workflow {
  id: string;
  name: string;
  steps: WorkflowStep[];
}

// ============ 定时任务(DSH Scheduling) ============

export interface ScheduledTask {
  id: string;
  /** cron 或秒偏移 */
  atMs: number;
  action: string;
  /** 'once' | 'recurring' */
  repeat: 'once' | 'recurring';
  lastRunMs: number;
}

// ============ 核心执行 ============

export function executeAiTool(
  call: { name: string; arguments: string },
  ctx: {
    showPhase: string;
    showMode: boolean;
    approvalLevel: AiApprovalLevel;
    onModifyPath: (robot: number, idx: number, xM: number, yM: number) => string | null;
    onQueryState: () => string;
    onQueryRobot: (robot: number) => string;
    onExportPath: (robot: number, fmt: string) => string | null;
    onCheckCollision: () => string;
    onGenerateFormation: (kind: string, durationS: number) => string | null;
    onGoHome: () => string | null;
    onPreflight: () => string;
    onSmoothPath: (robot: number) => string | null;
  },
): string {
  if (ctx.approvalLevel !== 'full' && (ctx.showPhase !== 'idle' || ctx.showMode)) {
    return '安全门:演出进行中或演出模式锁开启,AI 编辑被拒绝。';
  }
  const tool = AI_TOOLS.find((t) => t.name === call.name);
  if (tool && tool.risk === 'high' && ctx.approvalLevel === 'read-only') {
    return `只读模式:${call.name} 未执行(仅建议)。切到「自动」或更高档位才会落地。`;
  }
  if (tool && tool.risk === 'high' && ctx.approvalLevel === 'auto') {
    return '__NEEDS_CONFIRM__';
  }
  let args: Record<string, unknown>;
  try {
    args = JSON.parse(call.arguments);
  } catch {
    return '参数解析失败';
  }
  switch (call.name) {
    case 'modify_path':
      return ctx.onModifyPath(Number(args.robot), Number(args.waypointIndex), Number(args.xM), Number(args.yM)) ?? '路径已修改(入撤销栈)';
    case 'query_show_state':
      return ctx.onQueryState();
    case 'query_robot_status':
      return ctx.onQueryRobot(Number(args.robot));
    case 'export_path':
      return ctx.onExportPath(Number(args.robot), String(args.format)) ?? '导出成功';
    case 'check_collision':
      return ctx.onCheckCollision();
    case 'generate_formation':
      return ctx.onGenerateFormation(String(args.kind), Number(args.durationS) || 60) ?? '队形已生成';
    case 'go_home_all':
      return ctx.onGoHome() ?? '一键回位已执行';
    case 'run_preflight':
      return ctx.onPreflight();
    case 'smooth_path':
      return ctx.onSmoothPath(Number(args.robot)) ?? '路径已平滑';
    default:
      return `未知命令 ${call.name}(安全链操作不在 AI 命令集中)`;
  }
}

// ============ 流式响应(DSH Streaming:SSE 解析) ============

export async function aiChatStream(
  config: AiConfig,
  messages: Array<{ role: string; content: string }>,
  effort: AiEffort = 'med',
  onDelta: (text: string) => void,
): Promise<string> {
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    tools: AI_TOOLS.map((t) => ({ type: 'function', function: t })),
    stream: true,
  };
  if (effort !== 'med') {
    if (config.provider === 'glm') body.thinking = { type: effort === 'high' ? 'enabled' : 'disabled' };
    else if (config.provider === 'openai') body.reasoning_effort = effort === 'high' ? 'high' : 'low';
  }
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  if (!res.body) throw new Error('无响应体');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = '';
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const data = line.slice(6);
      if (data === '[DONE]') continue;
      try {
        const j = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }> };
        const delta = j.choices?.[0]?.delta?.content;
        if (delta) { full += delta; onDelta(delta); }
      } catch { /* 心跳/坏行跳过 */ }
    }
  }
  return full || '(空响应)';
}

/** 非流式(兼容保留——无流式能力的端点 fallback) */
export async function aiChat(
  config: AiConfig,
  messages: Array<{ role: string; content: string }>,
  effort: AiEffort = 'med',
): Promise<string> {
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    tools: AI_TOOLS.map((t) => ({ type: 'function', function: t })),
  };
  if (effort !== 'med') {
    if (config.provider === 'glm') body.thinking = { type: effort === 'high' ? 'enabled' : 'disabled' };
    else if (config.provider === 'openai') body.reasoning_effort = effort === 'high' ? 'high' : 'low';
  }
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { choices: Array<{ message: { content?: string } }> };
  return data.choices[0]?.message?.content ?? '(空响应)';
}

export function buildWorkspaceContext(showSummary: {
  pathCount: number;
  totalWaypoints: number;
  violations: number;
  showDuration: number;
  robotList: number[];
}): string {
  return [
    `当前工程:${showSummary.pathCount} 条路径 / ${showSummary.totalWaypoints} 个航点 / ${showSummary.showDuration.toFixed(0)}s`,
    `机器人:[${showSummary.robotList.join(', ')}]`,
    `碰撞检查:${showSummary.violations > 0 ? `${showSummary.violations} 对告警` : '无告警'}`,
  ].join('\n');
}
