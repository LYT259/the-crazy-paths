/**
 * appStorage —— 偏好持久化的双路存储（ADR-0008 §8.7「打包后迁 Tauri store」）。
 *
 * 策略：localStorage 始终为同步读缓存,Tauri 壳内以 plugin-store（prefs.json）为准——
 *  - 启动时 hydrateTauriStore() 把 plugin-store 的 ghpaths.* 条目压入 localStorage,
 *    再挂 React——消费方（i18n/useFieldMap）保持同步读,零改动、无首帧闪烁;
 *  - 写入 persistedSet() 双写（localStorage 同步 + plugin-store 异步 fire-and-forget）;
 *  - 浏览器（dev/CI）全程 localStorage,行为与迁移前完全一致。
 */
import { isTauriShell } from './useBackends';

const KEY_PREFIX = 'ghpaths.';
let storeLoader: Promise<{ set: (k: string, v: string) => Promise<void>; entries: () => Promise<Array<[string, unknown]>> }> | null = null;

function loadStore() {
  if (!storeLoader) {
    storeLoader = import('@tauri-apps/plugin-store')
      .then((m) => m.load('prefs.json', { autoSave: true }))
      .catch((e) => {
        console.warn('[ghpaths] plugin-store 不可用,偏好仅存 localStorage', e);
        storeLoader = null;
        throw e;
      });
  }
  return storeLoader;
}

/** Tauri 壳启动水合:plugin-store → localStorage（浏览器 no-op）。React 挂载前调用。 */
export async function hydrateTauriStore(): Promise<void> {
  if (!isTauriShell()) return;
  try {
    const store = await loadStore();
    const entries = await store.entries();
    for (const [k, v] of entries) {
      if (typeof k === 'string' && k.startsWith(KEY_PREFIX)) {
        try {
          localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
        } catch { /* localStorage 满则弃缓存,直读源仍可 */ }
      }
    }
  } catch {
    /* load 失败已在 loadStore 内告警 */
  }
}

/** 双路写入:localStorage（同步缓存）+ plugin-store（Tauri 壳内的持久真身） */
export function persistedSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch { /* 配额满:Tauri 壳内 plugin-store 仍是真身,可接受 */ }
  if (isTauriShell()) {
    void loadStore()
      .then((s) => s.set(key, value))
      .catch(() => { /* 已告警路径 */ });
  }
}
