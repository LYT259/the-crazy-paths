/**
 * exportSave —— 导出落盘/打开的壳适配（ADR-0006 §8.5 路径 2「在 AS 中打开」）。
 * 浏览器：blob + a.click（原路径,下载目录）。
 * Tauri 壳：系统保存面板选位置写文件（dialog+fs）;openWith 供 WPILOG 一键送进 AdvantageScope。
 */
import { isTauriShell } from './useBackends';

export async function saveBytes(bytes: Uint8Array, defaultName: string, mime: string): Promise<boolean> {
  if (!isTauriShell()) {
    const url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  }
  const dialog = await import('@tauri-apps/plugin-dialog');
  const fs = await import('@tauri-apps/plugin-fs');
  const path = await dialog.save({ defaultPath: defaultName });
  if (!path) return false;
  await fs.writeFile(path, bytes);
  return true;
}

export async function saveText(text: string, defaultName: string, mime: string): Promise<boolean> {
  return saveBytes(new TextEncoder().encode(text), defaultName, mime);
}

/** 用系统默认关联应用打开文件（Tauri 壳;WPILOG 装了 AdvantageScope 即直接打开——§8.5 路径 2）。浏览器返回 false。 */
export async function openWithSystem(path: string): Promise<boolean> {
  if (!isTauriShell()) return false;
  const shell = await import('@tauri-apps/plugin-shell');
  await shell.open(path);
  return true;
}
