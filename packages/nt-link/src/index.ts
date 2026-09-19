/**
 * nt-link —— NT4 接入适配层。
 * 对上（console / sim）暴露稳定接口；对下隔离具体 NT 客户端实现。
 *
 * 背景与规范依据：
 *  - WPILib 无官方 JS/TS NT 客户端（ADR-0003），本包自带按 NT4 规范 4.1 实现的薄客户端
 *    （src/nt4-client.ts），浏览器与 Node 通用——真机（roboRIO:5810）与 sim 均可直连；
 *  - 位姿线格式：double[] = [tShowUs, x, y, heading]（弧度;演出时钟时间戳语义见 show-protocol）。
 */
import { Nt4Client, type Nt4Status } from './nt4-client.ts';
import {
  MECH_CHANNELS,
  ntTopics,
  type RobotHardware,
  type MechChannel,
  type MechComponentPose,
  type PoseSample,
  type RobotHealth,
  type RobotId,
  type ShowClockSample,
  type ShowCommand,
} from '@ghpaths/show-protocol';

export interface RobotConnection {
  readonly robot: RobotId;
  /** 'roboRIO-9001-FRC.local:5810' / '10.90.1.2:5810' / sim 场景 '127.0.0.1:15801' */
  readonly address: string;
  /** 当前连接状态（事件回调可能早于监听者挂载，UI 轮询此属性兜底） */
  readonly connected: boolean;
  /** 最近 RTT 毫秒（-1 = 未知;§10.6-5 链路质量） */
  readonly rttMs: number;
  connect(): Promise<void>;
  close(): void;
  /** 订阅位姿流，返回退订函数 */
  onPose(cb: (pose: PoseSample) => void): () => void;
  onHealth(cb: (health: RobotHealth) => void): () => void;
  /** 订阅机构遥测（§8.2;仅 MECH_CHANNELS 白名单通道） */
  onMech(cb: (sample: { channel: MechChannel; value: number }) => void): () => void;
  /** 订阅机构组件姿态（§8.2;AS Pose3d 约定） */
  onComponentPoses(cb: (poses: MechComponentPose[]) => void): () => void;
  /** 订阅硬件画像（§10.15:rioModel/rioImage） */
  onHardware(cb: (hw: RobotHardware) => void): () => void;
  onStatus(cb: (status: Nt4Status) => void): () => void;
  sendCommand(cmd: ShowCommand): void;
  /** 广播演出时钟样本（发布到该机器人的 /ghpaths/clock） */
  publishClock(sample: ShowClockSample): void;
  /** 首使能安全阶梯限幅系数广播（§10.21;机器人端未收到默认 5%） */
  publishLadder(scale: number): void;
}

export interface NtLink {
  /** 同步取连接对象（不存在则创建并开始连接）：回调可立即挂载，不等待首连成功 */
  openRobot(robot: RobotId, address: string): RobotConnection;
  /** 等待连接成功（超时约 10s 报错；连接对象本身持续重连，可稍后重试） */
  connectRobot(robot: RobotId, address: string): Promise<RobotConnection>;
  closeAll(): void;
}

const mechPrefix = (robot: RobotId): string => `/ghpaths/${robot}/telemetry/`;

class RobotConnectionImpl implements RobotConnection {
  private readonly client: Nt4Client;
  private readonly poses = new Set<(p: PoseSample) => void>();
  private readonly healths = new Set<(h: RobotHealth) => void>();
  private readonly mechs = new Set<(s: { channel: MechChannel; value: number }) => void>();
  private readonly compPoses = new Set<(p: MechComponentPose[]) => void>();
  private readonly hardwares = new Set<(hw: RobotHardware) => void>();
  private readonly statuses = new Set<(s: Nt4Status) => void>();

  readonly robot: RobotId;
  readonly address: string;

  get connected(): boolean {
    return this.client.connected;
  }

  /** 最近 RTT（毫秒;-1 = 未知）——链路质量面板（§10.6-5） */
  get rttMs(): number {
    return this.client.lastRttMs ?? -1;
  }

  constructor(robot: RobotId, address: string) {
    this.robot = robot;
    this.address = address;
    this.client = new Nt4Client({
      serverUrl: `ws://${address}`,
      clientName: `ghpaths-console-${robot}`,
      onValue: (topic, tsUs, value) => this.dispatch(topic.name, tsUs, value),
      onStatus: (s) => {
        for (const cb of this.statuses) cb(s);
      },
    });
    this.client.subscribe(['/ghpaths/']);
  }

  connect(): Promise<void> {
    // Nt4Client 在构造时已开始连接；此处等待首个连接成功（10s 超时则报错，连接对象仍会持续重连）
    if (this.client.connected) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const off = this.onStatus((s) => {
        if (s === 'connected') {
          clearTimeout(timer);
          off();
          resolve();
        }
      });
      const timer = setTimeout(() => {
        off();
        reject(new Error(`连接 ${this.address} 超时`));
      }, 10_000);
    });
  }

  close(): void {
    this.client.close();
  }

  onPose(cb: (pose: PoseSample) => void): () => void {
    this.poses.add(cb);
    return () => this.poses.delete(cb);
  }

  onHealth(cb: (health: RobotHealth) => void): () => void {
    this.healths.add(cb);
    return () => this.healths.delete(cb);
  }

  onMech(cb: (sample: { channel: MechChannel; value: number }) => void): () => void {
    this.mechs.add(cb);
    return () => this.mechs.delete(cb);
  }

  onComponentPoses(cb: (poses: MechComponentPose[]) => void): () => void {
    this.compPoses.add(cb);
    return () => this.compPoses.delete(cb);
  }

  onHardware(cb: (hw: RobotHardware) => void): () => void {
    this.hardwares.add(cb);
    return () => this.hardwares.delete(cb);
  }

  onStatus(cb: (status: Nt4Status) => void): () => void {
    this.statuses.add(cb);
    return () => this.statuses.delete(cb);
  }

  sendCommand(cmd: ShowCommand): void {
    this.client.publishJson(ntTopics.command(this.robot), JSON.stringify(cmd));
  }

  publishClock(sample: ShowClockSample): void {
    this.client.publishJson(ntTopics.clock, JSON.stringify(sample));
  }

  publishLadder(scale: number): void {
    this.client.publishNumber(ntTopics.ladder, scale);
  }

  private dispatch(topicName: string, tsUs: number, value: unknown): void {
    if (topicName === ntTopics.pose(this.robot)) {
      if (!Array.isArray(value) || value.length < 4) return;
      const [t, x, y, heading] = value as number[];
      if (typeof t !== 'number' || typeof x !== 'number' || typeof y !== 'number' || typeof heading !== 'number') return;
      const pose: PoseSample = { tShowUs: t, xM: x, yM: y, headingRad: heading };
      for (const cb of this.poses) cb(pose);
    } else if (topicName.startsWith(mechPrefix(this.robot))) {
      const ch = topicName.slice(mechPrefix(this.robot).length) as MechChannel;
      if (typeof value === 'number' && (MECH_CHANNELS as readonly string[]).includes(ch)) {
        for (const cb of this.mechs) cb({ channel: ch, value });
      }
    } else if (topicName === ntTopics.hardware(this.robot)) {
      if (typeof value !== 'string' || this.hardwares.size === 0) return;
      try {
        const h = JSON.parse(value) as Partial<RobotHardware>;
        if (typeof h.rioModel === 'string') {
          const hw: RobotHardware = {
            rioModel: h.rioModel,
            rioImage: typeof h.rioImage === 'string' ? h.rioImage : '?',
            radioModel: typeof h.radioModel === 'string' ? h.radioModel : undefined,
          };
          for (const cb of this.hardwares) cb(hw);
        }
      } catch { /* 坏数据 */ }
    } else if (topicName === ntTopics.componentPoses(this.robot)) {
      if (typeof value !== 'string' || this.compPoses.size === 0) return;
      try {
        const arr = JSON.parse(value) as unknown;
        if (!Array.isArray(arr)) return;
        const poses: MechComponentPose[] = [];
        for (const c of arr) {
          const m = c as Partial<MechComponentPose>;
          if (typeof m.name !== 'string') continue;
          poses.push({
            name: m.name,
            xM: m.xM ?? 0, yM: m.yM ?? 0, zM: m.zM ?? 0,
            qx: m.qx ?? 0, qy: m.qy ?? 0, qz: m.qz ?? 0, qw: m.qw ?? 1,
          });
        }
        for (const cb of this.compPoses) cb(poses);
      } catch {
        // 坏组件姿态忽略
      }
    } else if (topicName === ntTopics.health(this.robot)) {
      if (typeof value !== 'string') return;
      try {
        const h = JSON.parse(value) as Partial<RobotHealth>;
        for (const cb of this.healths) cb({
          dsLinked: h.dsLinked === true,
          enabled: h.enabled === true,
          estopped: h.estopped === true,
          clockLinked: h.clockLinked === true,
          showState: h.showState ?? 'idle',
          codeVersion: typeof h.codeVersion === 'string' ? h.codeVersion : '?',
          fault: typeof h.fault === 'string' ? h.fault : null,
        });
      } catch {
        // 非 JSON 的 health 值直接忽略
      }
    }
  }
}

class NtLinkImpl implements NtLink {
  private readonly connections = new Map<RobotId, RobotConnectionImpl>();

  openRobot(robot: RobotId, address: string): RobotConnection {
    const existing = this.connections.get(robot);
    if (existing && existing.address === address) return existing;
    if (existing) existing.close();
    const conn = new RobotConnectionImpl(robot, address);
    this.connections.set(robot, conn);
    return conn;
  }

  async connectRobot(robot: RobotId, address: string): Promise<RobotConnection> {
    const conn = this.openRobot(robot, address);
    await conn.connect();
    return conn;
  }

  closeAll(): void {
    for (const conn of this.connections.values()) conn.close();
    this.connections.clear();
  }
}

export function createNtLink(): NtLink {
  return new NtLinkImpl();
}
