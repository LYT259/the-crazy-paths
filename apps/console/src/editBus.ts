/**
 * editBus —— 中心化编辑总线骨架（§10.19 / ADR-0018）。
 * 架构:主控 = 唯一权威。任何设备的编辑 → op 发给主控 → 主控串行化(走编辑器校验) →
 * WS 广播变更事件 → 全部设备增量应用。验收:< 200ms 到达所有已连设备。
 *
 * Phase 4 完整实现与 §10.10 多设备共享配对令牌与 WS 通道;
 * 本骨架定义 op 协议与本地事件分发,使编辑器变更已有正确的出口形态。
 */

/** 编辑操作（§10.19 op 协议——主控串行化的最小单元） */
export interface EditOp {
  /** 操作序号（主控分配,全局单调递增） */
  seq: number;
  /** 来源设备 */
  origin: string;
  /** 操作类型 */
  type: 'move_waypoint' | 'insert_waypoint' | 'delete_waypoint' | 'update_time' | 'update_heading' | 'set_event' | 'formation' | 'smooth' | 'obstacle';
  robot?: number;
  index?: number;
  /** 类型化负载（按 type 不同） */
  payload?: Record<string, unknown>;
  /** 主控时间戳（毫秒） */
  ts: number;
}

type EditListener = (op: EditOp) => void;

/**
 * EditBus——进程内事件总线。
 * 单机模式:编辑器变更 → dispatch → 本地监听者（撤销栈/碰撞检测/自动保存/时间轴刷新）;
 * 多设备模式:dispatch 附加发送到主控 WS,收到的广播也走同一 dispatch。
 */
export class EditBus {
  private seq = 0;
  private readonly listeners = new Set<EditListener>();

  subscribe(fn: EditListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** 本地编辑 → 分配序号 → 通知全部监听者 */
  dispatch(origin: string, type: EditOp['type'], data: Partial<EditOp>): EditOp {
    const op: EditOp = {
      seq: ++this.seq,
      origin,
      type,
      ...data,
      ts: Date.now(),
    };
    for (const fn of this.listeners) fn(op);
    return op;
  }

  /** 远端 op（主控广播）→ 直接通知（不重分配序号） */
  applyRemote(op: EditOp): void {
    for (const fn of this.listeners) fn(op);
  }

  get currentSeq(): number {
    return this.seq;
  }
}

/** 单例（进程内唯一总线） */
export const editBus = new EditBus();
