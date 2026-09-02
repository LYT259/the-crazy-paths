/**
 * useLadder —— 首使能安全阶梯状态（§10.21 v1.24/ADR-0023）。
 *  - 三档 P1 5% / P2 25% / P3 100%（LADDER_SCALE）;持久化 localStorage,默认 P1;
 *  - 升降档守卫在 UI 层:升档必须人工确认,armed/running 态禁止升降（App 闸门）;
 *  - 变更审计:ladder 事件写 localStorage 审计环 + 演出录制进行时同步入演出日志;
 *  - 解锁仪式（LadderCeremony）完成后强制回 P1——不存在直接全性能路径。
 */
import { useSyncExternalStore } from 'react';
import { LADDER_SCALE, isLadderLevel, type LadderLevel } from '@ghpaths/show-protocol';

export { LADDER_SCALE, type LadderLevel };

const KEY = 'ghpaths.ladder';
const EVT = 'ghpaths:ladder-change';
const AUDIT_KEY = 'ghpaths.ladder.log';
const AUDIT_MAX = 50;

export type LadderAuditEvent = 'ceremony' | 'up' | 'down' | 'boot';

export function getLadder(): LadderLevel {
  try {
    const v = localStorage.getItem(KEY);
    return isLadderLevel(v) ? v : 'P1';
  } catch {
    return 'P1';
  }
}

export function ladderScale(): number {
  return LADDER_SCALE[getLadder()];
}

/** 阶梯事件审计环（仪式/升档/降档/启动快照;演出录制另由 recorder 记入演出日志） */
export function auditLadder(event: 'ceremony' | 'up' | 'down' | 'boot', level: LadderLevel): void {
  try {
    const prev = JSON.parse(localStorage.getItem(AUDIT_KEY) ?? '[]') as unknown;
    const list = Array.isArray(prev) ? prev : [];
    list.unshift({ at: new Date().toISOString(), event, level });
    localStorage.setItem(AUDIT_KEY, JSON.stringify(list.slice(0, AUDIT_MAX)));
  } catch { /* 配额满静默 */ }
}

export function setLadder(level: LadderLevel, event: LadderAuditEvent): void {
  try {
    localStorage.setItem(KEY, level);
  } catch { /* 配额满静默 */ }
  auditLadder(event, level);
  window.dispatchEvent(new CustomEvent(EVT, { detail: level }));
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(EVT, cb);
  return () => window.removeEventListener(EVT, cb);
}

export function useLadder(): LadderLevel {
  return useSyncExternalStore(subscribe, getLadder);
}
