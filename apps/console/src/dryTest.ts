/**
 * dryTest —— 干测试锁（2026-08-29 用户指令:接真机台架期间"不能让电机动,只能测试"）。
 *  - 开启后锁死全部使能路径:启动演出/部署排练/一键回位/逐机使能（点击不可达+函数级拦截双保险）;
 *  - 急停/清急停/NT 连接/断开不受限——安全方向与只读链路永远放行;
 *  - 持久化 localStorage,Preferences 可切换。
 */
import { useSyncExternalStore } from 'react';

const KEY = 'ghpaths.drytest';
const EVT = 'ghpaths:drytest-change';

export function isDryTest(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function setDryTest(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch { /* 配额满静默 */ }
  window.dispatchEvent(new CustomEvent(EVT, { detail: on }));
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(EVT, cb);
  return () => window.removeEventListener(EVT, cb);
}

export function useDryTest(): boolean {
  return useSyncExternalStore(subscribe, isDryTest);
}
