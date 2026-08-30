/**
 * unitPref —— 场地网格单位偏好（米/英尺,2026-08-27 用户指令 §3c）。
 * 模型坐标系恒为米;单位只影响网格间距、标注与 HUD 显示。
 * 轻量订阅:自定义事件广播,useSyncExternalStore 接入 React。
 */
import { useSyncExternalStore } from 'react';

export type UnitPref = 'm' | 'ft';

const KEY = 'ghpaths.unit';
const EVT = 'ghpaths:unit-change';
/** 英尺网格步长:1ft = 0.3048m（模型坐标仍是米） */
export const FT_M = 0.3048;

export function getUnitPref(): UnitPref {
  try {
    return localStorage.getItem(KEY) === 'ft' ? 'ft' : 'm';
  } catch {
    return 'm';
  }
}

export function setUnitPref(u: UnitPref): void {
  try {
    localStorage.setItem(KEY, u);
  } catch { /* 配额满静默 */ }
  window.dispatchEvent(new CustomEvent(EVT, { detail: u }));
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(EVT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener('storage', cb);
  };
}

export function useUnitPref(): UnitPref {
  return useSyncExternalStore(subscribe, getUnitPref);
}

/** 当前单位的网格步长（米）与显示名 */
export function gridStep(unit: UnitPref): { stepM: number; label: string } {
  return unit === 'ft' ? { stepM: FT_M, label: '1 ft' } : { stepM: 1, label: '1 m' };
}
