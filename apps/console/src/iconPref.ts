/**
 * iconPref —— 应用图标三态偏好（2026-11-17，独立于 themePref 的界面主题，键分开互不干扰）。
 *  - 偏好三态:auto(默认,跟随系统)/light/dark,持久化 localStorage `ghpaths.appIcon`
 *  - 仅 Tauri 壳内生效:set_dock_icon 命令把对应图稿显式推给运行中 App 的 Dock
 *    磁贴(setApplicationIconImage);auto 跟随系统深浅实时重推,固定 light/dark
 *    钉住对应图稿,不受系统外观与界面主题影响
 *  - Finder/启动台图标由 bundle 内 Assets.car(AppIcon.icon 浅/深双外观目录)
 *    随系统外观切换,无运行时覆盖通道(macOS 平台限制,设置界面有说明文案)
 *  - 浏览器端 no-op;与 themePref 同构:自定义事件广播 + useSyncExternalStore。
 */
import { useSyncExternalStore } from 'react';
import { isTauriShell } from './useBackends';

export type IconPref = 'auto' | 'light' | 'dark';
export type ResolvedIcon = 'light' | 'dark';

const KEY = 'ghpaths.appIcon';
const EVT = 'ghpaths:appIcon-change';

export function getIconPref(): IconPref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function setIconPref(p: IconPref): void {
  try {
    localStorage.setItem(KEY, p);
  } catch { /* 配额满静默 */ }
  window.dispatchEvent(new CustomEvent(EVT, { detail: p }));
  void pushDockIcon();
}

function systemDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolvedIcon(pref: IconPref = getIconPref()): ResolvedIcon {
  return pref === 'auto' ? (systemDark() ? 'dark' : 'light') : pref;
}

async function pushDockIcon(): Promise<void> {
  if (!isTauriShell()) return;
  try {
    const core = await import('@tauri-apps/api/core');
    await core.invoke('set_dock_icon', { dark: resolvedIcon() === 'dark' });
  } catch {
    /* 命令缺席(旧壳)或非 macOS 主机:静默,bundle 图标兜底 */
  }
}

/** 持续应用:偏好变更 + 系统深浅变更(auto 时)都即时重推 */
export function initIconPref(): void {
  void pushDockIcon();
  window.addEventListener(EVT, () => { void pushDockIcon(); });
  window.addEventListener('storage', () => { void pushDockIcon(); });
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', () => {
    if (getIconPref() === 'auto') void pushDockIcon();
  });
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(EVT, cb);
  return () => window.removeEventListener(EVT, cb);
}

/** 偏好(设置值)——Preferences 的单选组用 */
export function useIconPref(): IconPref {
  return useSyncExternalStore(subscribe, getIconPref);
}
