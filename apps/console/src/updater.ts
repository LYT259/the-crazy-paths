/**
 * updater —— 应用内更新（报告 §7.5 / ADR-0007 v2;§10.13 扩展双通道）。
 * 壳内:启动后台静默检查（失败无声——离线演出环境是常态）;Preferences 手动检查。
 * 通道（stable=Releases 最新 / beta=抢先体验 pre-release）由 Rust 侧
 * updater_check_channel / updater_install_channel 按通道构造端点执行
 * （JS 插件 check() 不支持运行时换端点）;下载进度经 updater://progress 事件推送。
 * 下载+安装走 tauri updater（minisign 签名校验,密钥对见 keys-backup/;latest.json 由发版脚本生成）。
 * 浏览器:全部 no-op。
 *
 * 两条进程级防线（2026-09-06 边界复查补）:
 *  - 重启安全门:armed/running/held 期间安装允许落盘（下次启动生效）,但绝不自动重启;
 *  - 安装单飞:update.install 并发写应用包会损坏安装,同进程只允许一路 check→download→install。
 */
import { isTauriShell } from './useBackends';
import { getUpdateChannel, type UpdateChannel } from './updateChannel';

export interface UpdateInfo {
  version: string;
  notes?: string;
}

interface UpdateFound {
  version: string;
  notes: string | null;
}

/** 演出安全门(§10.13):App 在 phase 离开 idle 时上锁 */
let restartLocked = false;
export function setUpdaterRestartLock(locked: boolean): void {
  restartLocked = locked;
}

/** 安装单飞标记（inFlightInstall 的 promise 永不 reject,失败也返回 false） */
let inFlightInstall: Promise<boolean> | null = null;

async function checkWithChannel(channel: UpdateChannel): Promise<UpdateFound | null> {
  const core = await import('@tauri-apps/api/core');
  return core.invoke<UpdateFound | null>('updater_check_channel', { channel });
}

/** 订阅下载进度（0-100;null=未知总量）;返回退订 */
async function onInstallProgress(cb: (pct: number | null) => void): Promise<() => void> {
  const eventApi = await import('@tauri-apps/api/event');
  return eventApi.listen<number | null>('updater://progress', (e) => cb(e.payload));
}

async function installWithChannel(channel: UpdateChannel, onProgress?: (pct: number | null) => void): Promise<boolean> {
  const run = async (): Promise<boolean> => {
    const core = await import('@tauri-apps/api/core');
    const un = onProgress ? await onInstallProgress(onProgress) : null;
    try {
      await core.invoke('updater_install_channel', { channel });
      return true;
    } catch {
      return false;
    } finally {
      un?.();
    }
  };
  // 已有一路在装（切通道/菜单手动与自动流重叠是常态）:等它收尾再开自己的检查,
  // 绝不并行——两路 update.install 同时写 .app/AppImage 会互相踩坏安装。
  if (inFlightInstall) await inFlightInstall;
  const p = run();
  inFlightInstall = p;
  try {
    return await p;
  } finally {
    if (inFlightInstall === p) inFlightInstall = null;
  }
}

async function relaunch(): Promise<void> {
  const process = await import('@tauri-apps/plugin-process');
  await process.relaunch();
}

/**
 * ChatGPT 式自动更新（§10.13）:发现新版本后自动开始后台下载。
 * 返回可控的下载会话;调用方用 onProgress 更新角标,onReady 切换"一键重启"态。
 * 演出安全门:armed/running/held 由 restartLocked 拦住 relaunch,安装本身照常落盘。
 */
export interface AutoUpdateSession {
  info: UpdateInfo;
  /** 手动触发安装+重启（锁生效时只装不重启,返回 false）;安装失败返回 false 不重启 */
  installAndRestart: () => Promise<boolean>;
  /** 停止进度回调（Rust 侧无取消通道,下载会在后台走完并落盘——与"退出也不丢"语义一致） */
  cancel: () => void;
}

export async function checkAndAutoDownload(
  onProgress: (pct: number | null) => void,
): Promise<AutoUpdateSession | null> {
  if (!isTauriShell()) return null;
  try {
    const channel = getUpdateChannel();
    const found = await checkWithChannel(channel);
    if (!found) return null;
    // 静默开始下载（§10.13-2:不等用户确认、不弹窗、不打断）
    let cancelled = false;
    const downloadPromise = installWithChannel(channel, (pct) => {
      if (!cancelled) onProgress(pct);
    });
    return {
      info: { version: found.version, notes: found.notes ?? undefined },
      installAndRestart: async () => {
        const installed = await downloadPromise;
        if (!installed || restartLocked) return false; // 没装上/演出中:绝不重启
        await relaunch();
        return true;
      },
      cancel: () => { cancelled = true; },
    };
  } catch {
    return null; // 离线/服务未就绪:静默（§10.13 永不阻塞使用）
  }
}

/** 手动检查（菜单「检查更新…」）——区分"已是最新/失败",给用户可见反馈（§10.13 补） */
export type ManualCheckResult =
  | { status: 'found'; info: UpdateInfo }
  | { status: 'latest' }
  | { status: 'fail' };

export async function manualCheck(): Promise<ManualCheckResult> {
  if (!isTauriShell()) return { status: 'fail' };
  try {
    const found = await checkWithChannel(getUpdateChannel());
    return found
      ? { status: 'found', info: { version: found.version, notes: found.notes ?? undefined } }
      : { status: 'latest' };
  } catch {
    return { status: 'fail' }; // 离线/端点未就绪——手动场景要明说,不再静默
  }
}

export async function checkForUpdate(): Promise<UpdateInfo | null> {
  if (!isTauriShell()) return null;
  try {
    const found = await checkWithChannel(getUpdateChannel());
    return found ? { version: found.version, notes: found.notes ?? undefined } : null;
  } catch {
    return null; // 离线/端点未就绪:演出环境常态,静默
  }
}

export async function installUpdate(onProgress?: (pct: number | null) => void): Promise<boolean> {
  if (!isTauriShell()) return false;
  const ok = await installWithChannel(getUpdateChannel(), onProgress);
  if (!ok) return false;
  if (restartLocked) return true; // 已装,重启被安全门拦下——下次启动即新版
  await relaunch();
  return true;
}
