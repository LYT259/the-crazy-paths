/**
 * themePref —— 浅/深双主题三态偏好（§10.4-9 v1.18 规格,v1.20 中性灰调色板）。
 *  - 偏好三态:auto(默认,跟随系统)/light/dark,持久化 localStorage
 *  - 解析态:data-theme=light|dark 挂根节点 + color-scheme(表单控件/滚动条原生适配)
 *  - 跟随系统时监听 prefers-color-scheme 变更,即时切换免重启
 */
import { useSyncExternalStore } from 'react';

export type ThemePref = 'auto' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const KEY = 'ghpaths.theme';
const EVT = 'ghpaths:theme-change';

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function setThemePref(p: ThemePref): void {
  try {
    localStorage.setItem(KEY, p);
  } catch { /* 配额满静默 */ }
  window.dispatchEvent(new CustomEvent(EVT, { detail: p }));
  applyTheme();
}

function systemDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolvedTheme(pref: ThemePref = getThemePref()): ResolvedTheme {
  return pref === 'auto' ? (systemDark() ? 'dark' : 'light') : pref;
}

/** 把解析态写到根节点——main.tsx 渲染前先调一次,避免主题闪变 */
export function applyTheme(): void {
  const r = resolvedTheme();
  document.documentElement.dataset.theme = r;
  document.documentElement.style.colorScheme = r;
}

/** 持续应用:偏好变更 + 系统深浅变更(auto 时)都即时生效 */
export function initTheme(): void {
  applyTheme();
  window.addEventListener(EVT, applyTheme as EventListener);
  window.addEventListener('storage', applyTheme);
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', () => {
    if (getThemePref() === 'auto') applyTheme();
  });
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(EVT, cb);
  return () => window.removeEventListener(EVT, cb);
}

/** 偏好(设置值) */
export function useThemePref(): ThemePref {
  return useSyncExternalStore(subscribe, getThemePref);
}

/** 解析态(实际渲染的主题)——3D 场景/图表取色用 */
export function useResolvedTheme(): ResolvedTheme {
  const cb = () => resolvedTheme();
  return useSyncExternalStore((c) => {
    window.addEventListener(EVT, c);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', c);
    return () => {
      window.removeEventListener(EVT, c);
      mq.removeEventListener('change', c);
    };
  }, cb);
}
