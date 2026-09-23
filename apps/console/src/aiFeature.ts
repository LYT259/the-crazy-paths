/**
 * aiFeature —— 应用内 AI 助手的**界面**开关（§10.18 / ADR-0018）。
 *
 * 2026-09-23 用户指令：AI 功能暂时不上台面——只撤入口，实现一行不删。
 * AiPanel.tsx / AiProviderSettings.tsx / aiAssistant.ts（9 工具 + 4 档权限 + 安全门）
 * 全部保留在原位，本文件唯一的职责就是决定"看得见 / 看不见"。
 *
 * 恢复显示：把下面的 AI_UI_ENABLED 改成 true —— 一处生效，
 * 侧栏「智能体」按钮、AI 抽屉、偏好设置里的「AI 助手」分组同时回来。
 * 临时预览（不改代码）：浏览器控制台 `localStorage.setItem('ghpaths.ai.ui','on')`
 * 后刷新——v16/v17 冒烟正是靠这个把隐藏链路继续跑在门禁里，防止代码烂掉。
 */
export const AI_UI_ENABLED = false;

/** 本地覆盖键（仅供开发/冒烟验证，界面不提供开关）。 */
const OVERRIDE_KEY = 'ghpaths.ai.ui';

/** AI 入口是否出现在界面上。每次渲染读取,不做运行时热切（改值需刷新页面生效）。 */
export function aiUiEnabled(): boolean {
  if (AI_UI_ENABLED) return true;
  try {
    return localStorage.getItem(OVERRIDE_KEY) === 'on';
  } catch {
    return false; // 隐私模式下 localStorage 不可用:按"隐藏"处理
  }
}
