/**
 * updateChannel —— 更新通道偏好（§10.13 扩展:stable 稳定 / beta 抢先）。
 * stable = Releases「最新」（/releases/latest,自动指向最新正式版,来自 stable 分支）;
 * beta   = 常驻 `beta` 标签的 pre-release（/releases/download/beta,来自 beta 分支最新构建）。
 * 切换通道即触发一轮"检查→自动下载→提示安装";下载完成后立即安装(不强制重启,
 * 下次启动即新版,UI 仍可一键立即重启)——退出应用也不丢,安装已落盘。
 * 轻量订阅:与 unitPref 同款。
 */
import { useSyncExternalStore } from 'react';

export type UpdateChannel = 'stable' | 'beta';

const KEY = 'ghpaths.update.channel';
const EVT = 'ghpaths:update-channel-change';

// 旧版 preview 值一次性迁移为 beta——放在模块加载期,保持 getSnapshot 纯净
// (useSyncExternalStore 约定 getSnapshot 不得有副作用)
try {
  if (localStorage.getItem(KEY) === 'preview') localStorage.setItem(KEY, 'beta');
} catch { /* 无 localStorage(隐私模式/非浏览器):getter 自会兜底 stable */ }

export function getUpdateChannel(): UpdateChannel {
  try {
    return localStorage.getItem(KEY) === 'beta' ? 'beta' : 'stable';
  } catch {
    return 'stable';
  }
}

export function setUpdateChannel(c: UpdateChannel): void {
  try {
    localStorage.setItem(KEY, c);
  } catch { /* 配额满静默:事件照发,订阅方重读存储保持与真值一致 */ }
  window.dispatchEvent(new CustomEvent(EVT, { detail: c }));
}

export function subscribe(cb: () => void): () => void {
  window.addEventListener(EVT, cb);
  return () => window.removeEventListener(EVT, cb);
}

export function useUpdateChannel(): UpdateChannel {
  return useSyncExternalStore(subscribe, getUpdateChannel);
}
