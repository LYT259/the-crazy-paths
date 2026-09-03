/**
 * updateChannel —— 更新通道偏好（§10.13 扩展:latest 稳定 / preview 抢先体验）。
 * stable = Releases「最新」(GitHub /releases/latest,自动指向最新非预发布版);
 * preview = 常驻 preview 标签的 pre-release(GitHub /releases/download/preview)。
 * 轻量订阅:与 unitPref 同款。
 */
import { useSyncExternalStore } from 'react';

export type UpdateChannel = 'stable' | 'preview';

const KEY = 'ghpaths.update.channel';
const EVT = 'ghpaths:update-channel-change';

export function getUpdateChannel(): UpdateChannel {
  try {
    return localStorage.getItem(KEY) === 'preview' ? 'preview' : 'stable';
  } catch {
    return 'stable';
  }
}

export function setUpdateChannel(c: UpdateChannel): void {
  try {
    localStorage.setItem(KEY, c);
  } catch { /* 配额满静默 */ }
  window.dispatchEvent(new CustomEvent(EVT, { detail: c }));
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(EVT, cb);
  return () => window.removeEventListener(EVT, cb);
}

export function useUpdateChannel(): UpdateChannel {
  return useSyncExternalStore(subscribe, getUpdateChannel);
}
