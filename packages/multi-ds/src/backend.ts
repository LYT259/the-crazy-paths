/**
 * DsProtocolBackend —— DS 协议后端抽象（报告 §10.14 / ADR-0016 Systemcore 触发式轨道的架构准备）。
 *
 * 把"DS 协议实现"隔离为可替换后端:
 *  - RoboRIO-2026 后端 = 现有 LogicalDs + packet.ts（UDP 1110/1150, FRCture 规范）;
 *  - Systemcore 后端 = 未来挂载（协议文档可得后实现;接口不变,multi-DS 主循环无感切换）。
 *
 * 触发条件（满足其一即立项 Systemcore 后端,见 ADR-0016）:
 *  ① 社团采购 Systemcore 机器人;
 *  ② FIRST 公开 Systemcore DS 协议文档;
 *  ③ 社区出现可靠开源 Systemcore DS 实现。
 */

/** 后端无关的 DS 控制语义（对 multi-DS 主循环暴露的全部能力） */
export interface DsBackend {
  /** 后端标识（roborio-2026 / systemcore-2027 / ...） */
  readonly id: string;
  /** 支持的机器人体系 */
  readonly platform: 'roborio' | 'systemcore' | 'mixed';

  /** 启动后端（bind 端口等;幂等） */
  start(): Promise<void>;
  /** 停止后端 */
  stop(): Promise<void>;

  /** 设置使能状态（false = disable;estop 为闩锁型,解除走 restartCode 路径） */
  setEnabled(team: number, enabled: boolean): void;
  /** 发送急停（闩锁） */
  estop(team: number): void;
  /** 解除急停（RoboRIO 路径 = 发带 restartCode 的包;Systemcore 按其协议） */
  clearEstop(team: number): void;

  /** 状态查询（链路在线/使能/急停——UI 轮询） */
  getStatus(team: number): { linked: boolean; enabled: boolean; estopped: boolean } | null;
}

/**
 * 后端注册表:按平台取后端。当前只有 roborio;Systemcore 触发后在此注册。
 * multi-DS 主循环只经此入口取后端——协议细节永不泄漏到主循环。
 */
const backends = new Map<string, DsBackend>();

export function registerBackend(backend: DsBackend): void {
  backends.set(backend.id, backend);
}

export function getBackend(id: string): DsBackend | undefined {
  return backends.get(id);
}

export function listBackends(): string[] {
  return [...backends.keys()];
}
