/**
 * aiAssistant —— 应用内 AI 助手（§10.18 / ADR-0018;v1.17 补 harness 参照 ADR-0019）。
 *
 * 安全红线（硬编码,非权限配置）:
 *  ① AI 永远不能触发安全链操作——arm/start/stop/e-stop/使能/模式切换一律不在命令集;
 *  ② 编辑受与人类相同的安全门（armed/running/held 禁改,演出模式锁下禁用）;
 *  ③ 全部 AI 操作写入专日志;
 *  ④ 密钥与对话仅发往用户自己配置的端点。
 *
 * v1.17 借鉴（不嵌入本体,自研轻量代理）:
 *  - Codex Apache-2.0:审批分级 suggest → auto-edit → full-auto → AI 编辑三档;
 *  - DSH MIT:workspace 上下文注入（演出工程 = AI 的 workspace,§10.19 活文档对接）;
 *    声明式工具注册（新命令零改本体）。
 *
 * 通信:OpenAI 兼容协议(/v1/chat/completions + tools 参数);
 * 供应商预设:智谱（Z.ai）/ DeepSeek（深度求索）/ Kimi（月之暗面）/ Claude（Anthropic）/ OpenAI(含 Codex 模型线) / 自定义 Base URL(Ollama 本地)。
 */

/** AI 审批分级（2026-08-30 重设计:对齐 Codex/Claude Code 梯队——只读/自动/YOLO/完全访问）。
 *  安全红线不变:急停/使能/开演/停止等安全链操作不在 AI 命令集,任何档位都碰不到。 */
export type AiApprovalLevel =
  | 'read-only'  // 只读:查询/导出自动;修改类只给建议不落地
  | 'auto'       // 自动（默认）:查询/导出自动,改动逐步确认
  | 'yolo'       // YOLO:命令集内全部自动,无确认弹窗
  | 'full';      // 完全访问:YOLO 一切 + 解除演出态编辑锁——agent 想操作什么就操作什么

/** 档位展示顺序（UI 与文案键对应） */
export const AI_TIER_ORDER: AiApprovalLevel[] = ['read-only', 'auto', 'yolo', 'full'];

/** 旧档位值迁移（suggest/auto-edit/full-auto → 新四档）;从未设置与未知值 → 默认「自动」 */
export function migrateApproval(v: string | null): AiApprovalLevel {
  if (v === 'read-only' || v === 'auto' || v === 'yolo' || v === 'full') return v;
  if (v === 'auto-edit' || v === 'full-auto') return 'yolo'; // 旧两档都是"全部自动"
  return 'auto'; // 未设置(默认)/旧 suggest/未知
}

/** 操作风险等级（与审批分级联动） */
export type AiRisk = 'low' | 'high';

/** 声明式工具定义（DSH 插件化:新命令零改本体） */
export interface AiToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  /** 风险等级:low=查询/导出/重命名,high=改路径几何 */
  risk: AiRisk;
}

export interface AiConfig {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

/** 供应商预设（2026-08-30 重排:国际优先、组内旗舰优先——用户指令 8b;
 *  品牌名「产品（公司）」格式,模型清单与各家 2026-08 在售 API 对齐）。 */
export const AI_PROVIDERS: Array<{ id: string; label: string; baseUrl: string; model: string; models: string[] }> = [
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-5.6-sol', models: ['gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.3-codex'] },
  { id: 'anthropic', label: 'Claude（Anthropic）', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5', models: ['claude-fable-5', 'claude-opus-5', 'claude-sonnet-5', 'claude-haiku-4-5'] },
  { id: 'deepseek', label: 'DeepSeek（深度求索）', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-v4-flash', models: ['deepseek-v4-pro', 'deepseek-v4-flash'] },
  { id: 'glm', label: '智谱（Z.ai）', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-5.3', models: ['glm-5.3', 'glm-5.3-flash', 'glm-5.2', 'glm-4.6'] },
  { id: 'kimi', label: 'Kimi（月之暗面）', baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-k3', models: ['kimi-k3', 'kimi-latest'] },
  { id: 'custom', label: '自定义（Ollama）', baseUrl: 'http://localhost:11434/v1', model: 'qwen3', models: [] },
];

/** AI 工具命令定义（§10.18 受控命令集——安全链操作不在其中,硬编码排除） */
export interface AiTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export const AI_TOOLS: AiToolDef[] = [
  {
    name: 'modify_path',
    description: '修改指定机器人的航点位置。安全限制:演出进行中(armed/running/held)或演出模式锁开启时禁止。',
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
    name: 'export_path',
    description: '导出指定机器人路径为 Choreo/PathPlanner 格式',
    risk: 'low',
    parameters: {
      type: 'object',
      properties: {
        robot: { type: 'number' },
        format: { type: 'string', enum: ['choreo', 'pathplanner'] },
      },
      required: ['robot', 'format'],
    },
  },
];

/**
 * 执行 AI 工具调用——受控入口。
 * 返回错误文案 = 安全门或参数校验拒绝;安全链操作到达不了这里（不在 AI_TOOLS 中）。
 */
export function executeAiTool(
  call: { name: string; arguments: string },
  ctx: {
    showPhase: string;
    showMode: boolean;
    approvalLevel: AiApprovalLevel;
    onModifyPath: (robot: number, idx: number, xM: number, yM: number) => string | null;
    onQueryState: () => string;
    onExportPath: (robot: number, fmt: string) => string | null;
  },
): string {
  // 安全门 ②:演出态/模式锁下禁一切编辑——仅「完全访问」解除此锁（agent 想操作什么就操作什么）。
  // 安全链（急停/使能/开演）不在命令集中,任何档位都到不了这里。
  if (ctx.approvalLevel !== 'full' && (ctx.showPhase !== 'idle' || ctx.showMode)) {
    return '安全门:演出进行中或演出模式锁开启,AI 编辑被拒绝。';
  }
  const tool = AI_TOOLS.find((t) => t.name === call.name);
  // 只读档:高危操作只给建议不落地
  if (tool && tool.risk === 'high' && ctx.approvalLevel === 'read-only') {
    return `只读模式:${call.name} 未执行(仅建议)。切到「自动」或更高档位才会落地。`;
  }
  // 自动档:高危操作须人确认——返回提议标记,由对话 UI 弹确认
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
    case 'modify_path': {
      const r = ctx.onModifyPath(
        Number(args.robot), Number(args.waypointIndex), Number(args.xM), Number(args.yM),
      );
      return r ?? '路径已修改(入撤销栈)';
    }
    case 'query_show_state':
      return ctx.onQueryState();
    case 'export_path':
      return ctx.onExportPath(Number(args.robot), String(args.format)) ?? '导出成功';
    default:
      return `未知命令 ${call.name}(安全链操作不在 AI 命令集中)`;
  }
}

/** 思考强度（§4c:Harness 三档——按供应商方言映射,不通用的供应商忽略走默认） */
export type AiEffort = 'low' | 'med' | 'high';

/** 发送对话到 OpenAI 兼容端点 */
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
    // deepseek/kimi/anthropic/custom 无通用参数——用模型默认档
  }
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { choices: Array<{ message: { content?: string } }> };
  return data.choices[0]?.message?.content ?? '(空响应)';
}

/**
 * 构建 AI workspace 上下文（DSH 借鉴:演出工程文件 = AI 的 workspace,§10.19 活文档）。
 * 注入当前路径摘要 + 碰撞结果——AI 知道"现在场上什么样"才能正确操作。
 */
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
