/**
 * FakeRobot —— 单台模拟机器人：NT4 服务端（Nt4ServerCore）+ 位姿/机构遥测生成器。
 *
 * NT4 协议实现抽至 ./nt4-server.ts（聚合转发器复用,报告 §8.5）;本类只保留
 * 机器人语义:位姿（演出时钟驱动/椭圆漫游）、health、机构遥测（§8.2）、
 * ShowCommand 处理（就位检查/迟到 start 拒绝）、时钟跳变防护。
 */
import { MECH_CHANNELS, ntTopics, simTopology, SHOW_CLOCK_TIMEOUT_MS, type RobotId } from '@ghpaths/show-protocol';
import { createDemoShow, poseOnPathAt, standbyFormation, type RobotShowPath } from '@ghpaths/field-model';
import { Nt4ServerCore } from './nt4-server.ts';
import { DsEndpoint } from './ds-endpoint.ts';

export interface FakeRobotOptions {
  team: RobotId;
  port: number;
  host: string;
  freeRun: boolean;
}

export class FakeRobot {
  private readonly core: Nt4ServerCore;
  private frozen = false;
  private simSeconds = 0;
  private lastTickNs = process.hrtime.bigint();
  private readonly startNs = this.lastTickNs;
  /** DS 端点（free-run=false 时创建）：运动许可的权威来源 */
  private ds: DsEndpoint | null = null;
  /** 演出驱动状态（show-time 语义见 show-protocol） */
  private showPath: RobotShowPath | null = null;
  private showStarted = false;
  private showStopped = false;
  private tStartShowUs = 0;
  private fault: string | null = null;
  private clock: { tShowUs: number; running: boolean; arrivalMs: number } | null = null;
  private lastTShowUs = 0;
  /** §10.21 安全阶梯限幅系数（未收到演控样本默认 5%——失效取最保守;演出运动按此缩放时间） */
  private ladderScale = 0.05;
  private curPose: [number, number, number];
  private mechTick = 0;
  private hwSent = false;

  private poseEntry!: ReturnType<Nt4ServerCore['addIntrinsicTopic']>;
  private healthEntry!: ReturnType<Nt4ServerCore['addIntrinsicTopic']>;
  private mechEntries: Array<ReturnType<Nt4ServerCore['addIntrinsicTopic']>> = [];
  private compsEntry: ReturnType<Nt4ServerCore['addIntrinsicTopic']> | null = null;
  private hwEntry: ReturnType<Nt4ServerCore['addIntrinsicTopic']> | null = null;
  private lastHealthJson = '';

  private readonly opts: FakeRobotOptions;

  constructor(opts: FakeRobotOptions) {
    this.opts = opts;
    // 待命位 = 全队待命纵列中本机位（standbyFormation 单一来源;9 台自适应间距）
    const home = standbyFormation(simTopology.teams()).find((s) => s.robot === opts.team)!;
    this.curPose = [home.xM, home.yM, home.headingRad];
    this.core = new Nt4ServerCore({
      port: opts.port,
      host: opts.host,
      onClientJson: (name, value) => this.onClientJson(name, value),
      onClientValue: (name, value) => {
        // §10.21 安全阶梯:double 系数（clamp 0.05~1,坏数据不放大性能）
        if (name === ntTopics.ladder && typeof value === 'number') {
          this.ladderScale = Math.max(0.05, Math.min(1, Number.isFinite(value) ? value : 0.05));
        }
      },
    });
  }

  async start(): Promise<void> {
    this.poseEntry = this.core.addIntrinsicTopic(ntTopics.pose(this.opts.team), 'double[]', [0, 0, 0, 0]);
    this.healthEntry = this.core.addIntrinsicTopic(ntTopics.health(this.opts.team), 'json', '');
    // 机构遥测（报告 §8.2）：炮塔速度目标/实测 + 电压;组件姿态
    this.mechEntries = MECH_CHANNELS.map((ch) => this.core.addIntrinsicTopic(ntTopics.mech(this.opts.team, ch), 'double', 0));
    this.compsEntry = this.core.addIntrinsicTopic(ntTopics.componentPoses(this.opts.team), 'json', '[]');
    // 硬件画像（§10.15:sim 模拟 roboRIO 2.0;真机端读 device-tree 上报）
    this.hwEntry = this.core.addIntrinsicTopic(ntTopics.hardware(this.opts.team), 'json', '{}');

    await this.core.start();

    if (!this.opts.freeRun) {
      this.ds = new DsEndpoint({ host: this.opts.host, port: simTopology.robotDsControlPort(this.opts.team) });
      await this.ds.start();
    }

    setInterval(() => this.tick(), 50);
  }

  /** 客户端 JSON 值（时钟/命令）——服务端核心回调 */
  private onClientJson(name: string, value: string): void {
    if (name === ntTopics.clock) {
      try {
        const sample = JSON.parse(value) as { tShowUs?: unknown; running?: unknown };
        if (typeof sample.tShowUs !== 'number') return;
        // 时钟跳变防护（安全约束 5）：running 期间样本只允许按真实到样间隔推进，不得回跳
        if (this.showStarted && this.clock !== null) {
          const gapMs = performance.now() - this.clock.arrivalMs;
          const deltaUs = sample.tShowUs - this.lastTShowUs;
          const allowUs = gapMs * 1000 + 150_000; // 50ms 采样节拍 + 100ms 余量
          // 向后容差 150ms:lastTShowUs 是 tick 的外推值,样本晚到一个周期时外推已过冲
          // （实测负载抖动下 -90ms 误闩,2026-08-23）;真跳变（stop 归零/重置）是秒级,不受影响
          if (deltaUs < -150_000 || deltaUs > allowUs) {
            this.fault = `时钟跳变 ${(deltaUs / 1e6).toFixed(2)}s（拒绝跟踪，就地保持）`;
            return;
          }
        }
        this.clock = { tShowUs: sample.tShowUs, running: sample.running === true, arrivalMs: performance.now() };
      } catch {
        // 坏时钟样本直接忽略
      }
    } else if (name === ntTopics.command(this.opts.team)) {
      this.handleCommand(value);
    }
  }

  private handleCommand(json: string): void {
    let cmd: { kind?: string; segmentId?: unknown; tStartShowUs?: unknown };
    try {
      cmd = JSON.parse(json);
    } catch {
      return;
    }
    switch (cmd.kind) {
      case 'stop':
      case 'hold':
        this.frozen = true;
        if (cmd.kind === 'stop') {
          this.showStarted = false;
          this.showStopped = true;
          this.showPath = null; // 演出结束：就地待命（不瞬移）
          this.lastTShowUs = 0;
          this.tStartShowUs = 0;
          this.fault = null;
        }
        break;
      case 'resume':
        this.frozen = false;
        break;
      case 'arm': {
        // arm 可携带编辑器路径（RobotShowPath JSON）;无 path 时用内置演示
        const cmdPath = (cmd as { path?: unknown }).path;
        this.showPath = isValidRobotPath(cmdPath) ? cmdPath : this.demoPath();
        this.showStarted = false;
        this.showStopped = false;
        this.fault = null;
        break;
      }
      case 'start': {
        // 开演前置检查：必须已 arm（迟到的 start 不得让闲置机器人入场）+ 就位检查（≤0.15m）
        if (!this.showPath) {
          this.fault = 'start 被拒绝：未先 arm';
          break;
        }
        this.tStartShowUs = typeof cmd.tStartShowUs === 'number' ? cmd.tStartShowUs : 0;
        const startPose = poseOnPathAt(this.showPath, this.tStartShowUs);
        if (!startPose) {
          this.fault = 'start 被拒绝：路径无效';
          break;
        }
        const off = Math.hypot(this.curPose[0] - startPose.x, this.curPose[1] - startPose.y);
        if (off > 0.15) {
          this.fault = `start 被拒绝：距路径起点 ${off.toFixed(2)}m > 0.15m（需重新就位）`;
          break;
        }
        this.fault = null;
        this.showStarted = true;
        this.frozen = false;
        break;
      }
      default:
        break;
    }
  }

  /** 内置演示演出的本机路径（arm 未带路径时的兜底） */
  private demoPath(): RobotShowPath {
    // 单机波浪（全队版最多 7 机，9 台拓扑下会抛错）。
    // 起点平移到本机待命位：start 守卫要求距路径起点 ≤0.15m，而 9 台纵列间距（0.85m）
    // 与任何固定车道 y 都不重合——兜底必须从机器人实际所站的位置起跑，否则 start 永远被拒。
    const base = createDemoShow([this.opts.team]).paths[0]!;
    const home = standbyFormation(simTopology.teams()).find((s) => s.robot === this.opts.team)!;
    const dy = home.yM - base.waypoints[0]!.yM;
    if (Math.abs(dy) < 1e-9) return base;
    return { ...base, waypoints: base.waypoints.map((w) => ({ ...w, yM: w.yM + dy })) };
  }

  private tick(): void {
    const nowNs = process.hrtime.bigint();
    const dt = Number(nowNs - this.lastTickNs) / 1e9;
    this.lastTickNs = nowNs;

    const clockFresh =
      this.clock !== null && performance.now() - this.clock.arrivalMs < SHOW_CLOCK_TIMEOUT_MS;
    // 运动许可链（多重与，任何一环断即停，兜底方向单调）：DS 使能 ∧ NT 未冻结 ∧ 演出进行中
    const dsPermits = this.opts.freeRun || (this.ds?.enabled ?? false);
    const showPermits =
      this.showPath !== null &&
      this.showStarted &&
      this.fault === null &&
      clockFresh &&
      this.clock!.running &&
      this.clock!.tShowUs >= this.tStartShowUs;
    const moving = dsPermits && !this.frozen && showPermits;

    if (this.opts.freeRun) {
      // 调试旁路：无视演出与时钟，椭圆漫游
      if (!this.frozen && dsPermits) this.simSeconds += dt;
      this.curPose = [...this.poseAt(this.simSeconds)] as [number, number, number];
    } else if (this.showPath !== null && moving) {
      // 演出时钟驱动：样本间隔内本地推进，保持 20Hz 平滑
      this.lastTShowUs = this.clock!.tShowUs + (performance.now() - this.clock!.arrivalMs) * 1000;
      // §10.21:采样时刻 × 阶梯系数——5% 档 = 以 5% 速率沿路径推进（链路与极低速验证形态）
      const p = poseOnPathAt(this.showPath, this.lastTShowUs * this.ladderScale);
      if (p) this.curPose = [p.x, p.y, p.heading];
    }
    // 其余情况：就地保持（idle/stopped/held/断时钟/跳变/未使能——安全方向一律不动）

    const ts = this.core.serverUs();
    // 位姿线格式 [tShowUs, x, y, heading]
    this.core.broadcastIntrinsic(
      this.poseEntry, ts,
      [Math.round(this.lastTShowUs), this.curPose[0], this.curPose[1], this.curPose[2]],
    );

    const showState: 'idle' | 'armed' | 'running' | 'held' | 'stopped' =
      this.showPath === null ? (this.showStopped ? 'stopped' : 'idle')
      : !this.showStarted ? 'armed'
      : moving ? 'running'
      : 'held';
    const hJson = JSON.stringify({
      dsLinked: this.ds?.dsLinked ?? false,
      enabled: this.opts.freeRun ? true : (this.ds?.enabled ?? false),
      estopped: this.ds?.estopped ?? false,
      clockLinked: clockFresh,
      showState,
      codeVersion: 'sim-0.5',
      fault: this.fault,
    });
    if (hJson !== this.lastHealthJson) {
      this.lastHealthJson = hJson;
      this.core.broadcastIntrinsic(this.healthEntry, ts, hJson);
    }

    // ---- 机构遥测（10Hz = 每 2 个 50ms tick）----
    // 炮塔 yaw 源（§10.12 模拟侧机构数据）:有路径事件标记时按事件序列内插;
    // 无事件（空闲/旧编排）退回正弦扫描——演示与排障仍有动感
    // 硬件画像:只发一次(静态;用 lastHealthJson 复用 dirty 逻辑——首 tick 发)
    if (this.hwEntry && !this.hwSent) {
      this.hwSent = true;
      this.core.broadcastIntrinsic(this.hwEntry, ts, JSON.stringify({
        rioModel: 'roboRIO 2.0',
        rioImage: '2026-frc-2.2.0',
      }));
    }
    this.mechTick = (this.mechTick + 1) % 2;
    if (this.mechTick === 0 && this.compsEntry) {
      const nowS = Number(nowNs - this.startNs) / 1e9;
      const i = (this.opts.team % 100) - 1;
      const w = 0.5 + 0.07 * i;
      let yaw = 0.6 * Math.sin(2 * Math.PI * w * nowS);
      const evYaw = this.turretYawAtEvents(this.lastTShowUs);
      if (evYaw !== null) yaw = evYaw;
      const speedTarget = 0.6 * 2 * Math.PI * w * Math.cos(2 * Math.PI * w * nowS);
      const speedActual = speedTarget + 0.04 * Math.sin(2 * Math.PI * 8.3 * nowS);
      const voltage = 6.5 + 2.5 * Math.sin(2 * Math.PI * w * nowS + 0.8);
      this.core.broadcastIntrinsic(this.mechEntries[0]!, ts, speedTarget);
      this.core.broadcastIntrinsic(this.mechEntries[1]!, ts, speedActual);
      this.core.broadcastIntrinsic(this.mechEntries[2]!, ts, voltage);
      // 组件姿态:base（原点）+ turret（局部安装位, yaw 四元数）——AS Pose3d 约定
      const halfYaw = yaw / 2;
      const comps = [
        { name: 'base', xM: 0, yM: 0, zM: 0, qx: 0, qy: 0, qz: 0, qw: 1 },
        { name: 'turret', xM: 0.15, yM: 0, zM: 0.35, qx: 0, qy: 0, qz: Math.sin(halfYaw), qw: Math.cos(halfYaw) },
      ];
      this.core.broadcastIntrinsic(this.compsEntry, ts, JSON.stringify(comps));
    }
  }

  /**
   * 路径事件序列的炮塔 yaw 内插（§9.2 事件标记→§10.12 模拟侧机构数据）。
   * 事件 waypoint.event={kind:'turret',angleRad} 视为关键帧,演出时钟在两帧间
   * 线性过渡（1s 过渡时间——机械感的平滑,非瞬跳）;首帧前保持上帧值。
   */
  private lastTurretYaw = 0;
  private turretYawAtEvents(tShowUs: number): number | null {
    const path = this.showPath;
    if (!path) return null;
    const frames = path.waypoints.filter((w) => w.event?.kind === 'turret');
    if (frames.length === 0) return null;
    const sorted = frames.map((w) => ({ t: w.tShowUs, a: (w.event as { angleRad: number }).angleRad }));
    for (let k = 0; k < sorted.length; k++) {
      const f = sorted[k]!;
      if (tShowUs < f.t) {
        const prev = sorted[k - 1];
        if (!prev || tShowUs >= prev.t + 1_000_000) return this.lastTurretYaw; // 过渡窗外保持
        const frac = Math.max(0, (tShowUs - prev.t) / 1_000_000);
        return prev.a + (f.a - prev.a) * frac;
      }
      this.lastTurretYaw = f.a;
    }
    return this.lastTurretYaw;
  }

  /** 椭圆漫游位姿（世界坐标：+x 右、+y 向观众、原点舞台中心、米/弧度） */
  private poseAt(t: number): [number, number, number] {
    const i = (this.opts.team % 100) - 1; // 0..5
    const cx = -3.5 + i * 1.4;
    const cy = i % 2 === 0 ? 1.2 : -1.2;
    const a = 1.1 + (i % 3) * 0.25;
    const b = 0.8;
    const w = 0.4 + 0.08 * i;
    const th = w * t + (i * 2 * Math.PI) / 6;
    const x = cx + a * Math.cos(th);
    const y = cy + b * Math.sin(th);
    const heading = Math.atan2(b * Math.cos(th), -a * Math.sin(th));
    return [x, y, heading];
  }
}

/** RobotShowPath 的结构校验（arm 命令的 path 字段;拒绝坏数据防幽灵机位） */
function isValidRobotPath(v: unknown): v is RobotShowPath {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as { robot?: unknown; waypoints?: unknown };
  if (typeof p.robot !== 'number' || !Array.isArray(p.waypoints) || p.waypoints.length < 2) return false;
  for (const wp of p.waypoints) {
    if (typeof wp !== 'object' || wp === null) return false;
    const w = wp as { xM?: unknown; yM?: unknown; headingRad?: unknown; tShowUs?: unknown };
    if (typeof w.xM !== 'number' || typeof w.yM !== 'number' ||
        typeof w.headingRad !== 'number' || typeof w.tShowUs !== 'number') return false;
  }
  return true;
}
