/**
 * useDiskFree —— 磁盘剩余空间估计（Preflight 闸门 §10.7-3）。
 * navigator.storage.estimate 的 quota 上限近似（浏览器沙盒下这是唯一同步可得口径;
 * Tauri 壳内 quota ≈ 分区剩余——WKWebView 语义,够用）。
 */
import { useEffect, useState } from 'react';

export function useDiskFree(): number | null {
  const [gb, setGb] = useState<number | null>(null);
  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => {
      if (e.quota != null) setGb(e.quota / 1e9);
    }).catch(() => { /* 无 API:不显示 */ });
  }, []);
  return gb;
}
