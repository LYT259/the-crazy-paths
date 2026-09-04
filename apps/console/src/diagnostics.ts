/**
 * diagnostics —— 诊断包一键导出（§10.22 v1.24/ADR-0023）。
 *
 * 排练/演出故障后 30 秒内产出完整排障上下文（zip + manifest），交给 AI 维护会话直接开工。
 * 内容白名单制（§10.22 红线:默认脱敏——绝不包含 AI 密钥等任何本地凭据,
 * §10.18 密钥隔离的延伸）:清单外的任何 localStorage/内存数据不进包。
 * zip 为零依赖 store-only 实现（CRC32 + local file headers,无压缩——诊断包小,够了）。
 */
import { saveBytes } from './exportSave';

export interface DiagRobotLink {
  robot: number;
  live: boolean;
  linked: boolean;
  rttMs: number;
  batteryVolts: number | null;
  dsState: string;
  hardware: { rioModel: string; rioImage: string } | null;
}

export interface DiagContext {
  /** 演出日志 JSONL（当前内存录制;null=无录制） */
  showLogJsonl: string | null;
  /** 演出工程文件快照（编辑器 exportJson） */
  showBundleJson: string;
  /** 机队链路/硬件快照 */
  links: DiagRobotLink[];
  /** 最近告警（人读一行一条） */
  alarms: string[];
  /** 现象速记（导出弹窗里用户填） */
  userNote: string;
  /** 应用版本（tauri/conf 同源） */
  appVersion: string;
}

/** 采集 → 文件集（白名单）;返回 [文件名, 内容][] */
export function buildDiagFiles(ctx: DiagContext): Array<[string, string]> {
  const now = new Date();
  const files: Array<[string, string]> = [];

  // manifest 一页速览（§10.22:时间/机型/现象速记）
  const macOs = macOsVersion();
  files.push(['manifest.md', [
    '# GHPaths 诊断包',
    '',
    `- 导出时间: ${now.toLocaleString()}`,
    `- 应用版本: ${ctx.appVersion}`,
    `- 系统环境: ${macOs}`,
    `- 机队: ${ctx.links.map((l) => `${l.robot}${l.live ? '✓' : '✗'}`).join(' ') || '（无）'}`,
    `- 最近告警: ${ctx.alarms.length ? `${ctx.alarms.length} 条（见 alarms.txt）` : '无'}`,
    '',
    '## 现象速记',
    '',
    ctx.userNote.trim() || '（未填写）',
    '',
    '## 内容清单',
    '',
    '- show-log.jsonl —— 演出日志（录制中/上一场）',
    '- show-bundle.json —— 演出工程文件快照（路径/时间轴/事件）',
    '- links.json —— NT/DS 链路质量与硬件画像快照',
    '- alarms.txt —— 最近告警',
    '',
    '> 脱敏声明:本包按 §10.22 白名单生成,不含任何密钥/凭据/本地偏好。',
  ].join('\n')]);

  // 演出日志
  files.push(['show-log.jsonl', ctx.showLogJsonl ?? '（本次会话无录制）\n']);

  // 工程快照
  files.push(['show-bundle.json', ctx.showBundleJson]);

  // 链路/硬件快照
  files.push(['links.json', JSON.stringify({
    capturedAt: now.toISOString(),
    robots: ctx.links,
  }, null, 2)]);

  // 告警
  files.push(['alarms.txt', ctx.alarms.length ? ctx.alarms.join('\n') + '\n' : '（无）\n']);

  return files;
}

/** macOS 版本（WKWebView userAgent 含 "Mac OS X 10_15_7" 样式;取不到给 ua 摘要） */
function macOsVersion(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const m = /Mac OS X ([0-9_]+)/.exec(ua);
  return m ? `macOS ${m[1]!.replace(/_/g, '.')}` : ua.slice(0, 80) || 'unknown';
}

// ---- 零依赖 store-only zip（CRC32 + local headers + central directory）----

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    const idx = (c ^ bytes[i]!) & 0xff;
    c = (CRC_TABLE[idx] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** 多文件 → zip 字节（store/无压缩;文件名 ASCII 化,内容 UTF-8） */
export function buildZip(files: Array<[string, string]>): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const nameBytes = enc.encode(name.replace(/[^\x20-\x7e]/g, '_'));
    const data = enc.encode(text);
    const crc = crc32(data);
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);        // version needed
    lv.setUint16(6, 0x0800, true);    // UTF-8 names
    lv.setUint16(8, 0, true);         // store
    lv.setUint16(10, 0, true); lv.setUint16(12, 0x2821, true); // time/date(任意固定)
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);
    chunks.push(lh, data);
    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true); cv.setUint16(14, 0x2821, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    central.push(cd);
    offset += lh.length + data.length;
  }
  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const total = offset + centralSize + 22;
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of [...chunks, ...central, eocd]) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

/** 脱敏终检:包内任何文件不得含密钥特征（双保险——白名单之外的最后闸门） */
export function diagSanityCheck(files: Array<[string, string]>): string | null {
  for (const [name, text] of files) {
    if (/sk-[A-Za-z0-9]{16,}/.test(text)) return `${name} 疑似含 API 密钥`;
    if (/ghpaths\.ai\.key/.test(text)) return `${name} 引用了密钥存储键`;
  }
  return null;
}

/** 导出诊断包（浏览器=下载;Tauri 壳=保存面板）;返回错误文案或 null */
export async function exportDiagnostics(ctx: DiagContext): Promise<string | null> {
  const files = buildDiagFiles(ctx);
  const bad = diagSanityCheck(files);
  if (bad) return `脱敏检查未通过:${bad}`;
  const zip = buildZip(files);
  const name = `ghpaths-diag-${ctx.appVersion}-${new Date().toISOString().slice(0, 10)}.zip`;
  const okSaved = await saveBytes(zip, name, 'application/zip');
  return okSaved ? null : '保存取消';
}
