/**
 * DsProtocolBackend —— DS 协议后端抽象（报告 §10.14 / ADR-0016 Systemcore 触发式轨道的架构准备）。
 *
 * 把"DS 协议实现"隔离为可替换后端:
 *  - RoboRIO-2026 后端 = LogicalDs + packet.ts（UDP 1110/1150, FRCture 规范）,见 logical-ds.ts;
 *  - Systemcore 后端 = 未来挂载（协议文档可得后实现;接口不变,multi-DS 主循环无感切换）。
 *
 * 2026-09-18 接线（feat/ds-backend-wiring）：主循环（main.ts）只经本文件取后端,
 * 协议细节（含 LogicalDs 的 socket/心跳/闩锁）不再出现在主循环里——抽象从骨架变成唯一的门。
 *
 * 触发条件（满足其一即立项 Systemcore 后端,见 ADR-0016）:
 *  ① 社团采购 Systemcore 机器人;
 *  ② FIRST 公开 Systemcore DS 协议文档;
 *  ③ 社区出现可靠开源 Systemcore DS 实现。
 */

/** DS 控制三态（本抽象持有词汇表,实现侧导入——避免 backend↔logical-ds 循环依赖） */
export type DsControlState = 'disabled' | 'enabled' | 'estopped';

/** 状态快照（只读,不含任何控制语义;UI 10Hz 状态广播的数据源） */
export interface DsSnapshot {
  state: DsControlState;
  linked: boolean;
  batteryVolts: number;
}

/** 状态变化事件（后端在链路/使能/急停变化时推送,主循环据此刷新状态表） */
export interface DsStatusSnapshot extends DsSnapshot {
  team: number;
}

/** 后端无关的 DS 控制语义（对 multi-DS 主循环暴露的全部能力） */
export interface DsBackend {
  /** 后端标识（roborio-2026 / systemcore-2027 / ...） */
  readonly id: string;
  /** 支持的机器人体系 */
  readonly platform: 'roborio' | 'systemcore' | 'mixed';
  /** 本后端承载的队号（构造时由端点清单决定;主循环不得要求后端隐式新建实例） */
  readonly teams: number[];

  /** 启动后端（bind 端口等;幂等,重复调用不再 bind） */
  start(): Promise<void>;
  /** 停止后端（安全方向：RoboRIO 实现须在关 socket 前发一个 disable 心跳） */
  stop(): Promise<void>;

  /** 设置使能状态（false = disable;estop 为闩锁型,解除走 clearEstop） */
  setEnabled(team: number, enabled: boolean): void;
  /** 发送急停（闩锁） */
  estop(team: number): void;
  /** 解除急停（RoboRIO 路径 = 发带 restartCode 的包;Systemcore 按其协议） */
  clearEstop(team: number): void;

  /** 状态查询（链路/使能/急停/电量;队号不归本后端管时返回 null） */
  snapshot(team: number): DsSnapshot | null;
  /** 订阅状态变化（注册式,不重复;Systemcore 后端按自己的推送形态实现同一出口） */
  onStatus(listener: (ev: DsStatusSnapshot) => void): void;
}

/**
 * 后端注册表:按 id 取后端。当前只有 roborio;Systemcore 触发后在此注册。
 * multi-DS 主循环只经此入口取后端——协议细节永不泄漏到主循环。
 */
const backends = new Map<string, DsBackend>();

/** 注册后端（同名覆盖:同一进程内一个 id 只有一个实例） */
export function registerBackend(backend: DsBackend): void {
  backends.set(backend.id, backend);
}

export function getBackend(id: string): DsBackend | undefined {
  return backends.get(id);
}

/** 取后端并在缺失时硬失败——主循环不得带着"没有后端"的状态继续跑使能链路 */
export function requireBackend(id: string): DsBackend {
  const backend = backends.get(id);
  if (!backend) throw new Error(`DS 后端未注册: ${id}（可用: ${[...backends.keys()].join(', ') || '无'}）`);
  return backend;
}

export function listBackends(): string[] {
  return [...backends.keys()];
}
