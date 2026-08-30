/**
 * unitPref —— 场地网格单位偏好（米/英尺/英寸,2026-08-27 §3c;英寸 2026-08-30 用户指令）。
 * 模型坐标系恒为米;单位只影响网格间距、标注与 HUD 显示。
 * 轻量订阅:自定义事件广播,useSyncExternalStore 接入 React——切换即时生效。
 */
import { useSyncExternalStore } from 'react';

export type UnitPref = 'm' | 'ft' | 'in';

const KEY = 'ghpaths.unit';
const EVT = 'ghpaths:unit-change';
/** 英尺网格步长:1ft = 0.3048m（模型坐标仍是米） */
export const FT_M = 0.3048;
/** 英寸:1in = 0.0254m */
export const IN_M = 0.0254;

export function getUnitPref(): UnitPref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'ft' || v === 'in' ? v : 'm';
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
  if (unit === 'ft') return { stepM: FT_M, label: '1 ft' };
  if (unit === 'in') return { stepM: IN_M, label: '1 in' };
  return { stepM: 1, label: '1 m' };
}
