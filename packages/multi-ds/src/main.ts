/**
 * multi-DS 独立进程入口（ADR-0002）：N 个逻辑 DS + localhost:5899 控制 API。
 *
 * 运行（根目录）：npm run ds [-- --count 6 --base-team 9001 --grace-ms 2000]
 *
 * 安全语义：
 *  - 本进程被杀 → 心跳停止 → 机器人看门狗失效（预期行为，验收标准之一）；
 *  - UI 断连（或从未连接后一度连接再静默）超过宽限期 → 全部 disable（estop 闩锁不解除）。
 */
import { readFileSync } from 'node:fs';
import { WebSocketServer, WebSocket } from 'ws';
import { LogicalDs, type DsStatusEvent } from './logical-ds.ts';
import {
  MULTI_DS_CONTROL_PORT,
  simTopology,
  type MultiDsControl,
  type MultiDsRobotStatus,
} from '@ghpaths/show-protocol';

interface Options {
  count: number;
  baseTeam: number;
  graceMs: number;
  /** 编址配置文件（真机部署:每台机器的本地/机器人地址与端口;缺省 = sim 拓扑） */
  config?: string;
}

/** 真机编址条目（--config JSON）。端口按 ds-protocol-2026:控制 UDP 1110,状态 UDP 1150 */
interface RobotEndpoint {
  team: number;
  /** 本地绑定地址:真机建议本机在机器人网的 IP（如 10.TE.AM.5 alias 或 DHCP 所得） */
  localAddress: string;
  /** 机器人地址:mDNS 名（roboRIO-11019-FRC.local）或 IP */
  robotAddress: string;
  /** 本地控制源端口（真 DS 用 1110） */
  controlPort?: number;
  /** 机器人控制端口（1110） */
  robotPort?: number;
  /** 本地状态监听端口（1150;null=不监听） */
  statusPort?: number | null;
}

function loadEndpoints(path: string): RobotEndpoint[] {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (e) {
    console.error(`--config 读不到文件: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    console.error(`--config JSON 解析失败: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
  const list = Array.isArray(parsed) ? parsed : (parsed as { robots?: unknown[] })?.robots;
  if (!Array.isArray(list) || list.length === 0) {
    console.error('--config 需要 {robots:[...]} 或顶层数组,且至少一条');
    process.exit(1);
  }
  const out: RobotEndpoint[] = [];
  for (const item of list) {
    const r = item as Partial<RobotEndpoint>;
    if (!Number.isInteger(r.team) || (r.team ?? 0) < 1) {
      console.error(`--config 条目 team 非法: ${JSON.stringify(item)}`);
      process.exit(1);
    }
    if (typeof r.localAddress !== 'string' || typeof r.robotAddress !== 'string') {
      console.error(`--config 条目缺 localAddress/robotAddress: ${JSON.stringify(item)}`);
      process.exit(1);
    }
    out.push({
      team: r.team as number,
      localAddress: r.localAddress,
      robotAddress: r.robotAddress,
      controlPort: r.controlPort ?? 1110,
      robotPort: r.robotPort ?? 1110,
      statusPort: r.statusPort === undefined ? 1150 : r.statusPort,
    });
  }
  return out;
}

function parseArgs(argv: string[]): Options {
  const opts: Options = { count: simTopology.count, baseTeam: simTopology.teamBase, graceMs: 2000 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--count') opts.count = Number(argv[++i]);
    else if (a === '--base-team') opts.baseTeam = Number(argv[++i]);
    else if (a === '--grace-ms') opts.graceMs = Number(argv[++i]);
    else if (a === '--config') opts.config = argv[++i];
  }
  if (!Number.isInteger(opts.count) || opts.count < 1 || opts.count > 99) {
    console.error('--count 需要 1~99 的整数');
    process.exit(1);
  }
  if (!Number.isInteger(opts.baseTeam) || opts.baseTeam < 1) {
    console.error('--base-team 需要正整数队号');
    process.exit(1);
  }
  // 宽限期是安全链（可调不可关）：NaN 会让比较恒 false 而静默失效，必须硬校验
  if (!Number.isInteger(opts.graceMs) || opts.graceMs < 250) {
    console.error('--grace-ms 需要 ≥250 的整数（毫秒）');
    process.exit(1);
  }
  return opts;
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  // 端点来源:--config(真机编址,Phase 0 落地) 或 sim 拓扑(默认,回归口径不变)
  const endpoints: Array<Required<Omit<RobotEndpoint, 'statusPort'>> & { statusPort: number | null }> = opts.config
    ? loadEndpoints(opts.config).map((r) => ({
        team: r.team,
        localAddress: r.localAddress,
        robotAddress: r.robotAddress,
        controlPort: r.controlPort ?? 1110,
        robotPort: r.robotPort ?? 1110,
        statusPort: r.statusPort ?? 1150,
      }))
    : Array.from({ length: opts.count }, (_, i) => {
        const team = opts.baseTeam + i;
        // sim 地址模型：逻辑 DS 与机器人都在 127.0.0.1，用端口区分（macOS 127/8 其余地址默认不可 bind）。
        return {
          team,
          localAddress: '127.0.0.1',
          robotAddress: '127.0.0.1',
          controlPort: simTopology.dsControlPort(team),
          robotPort: simTopology.robotDsControlPort(team),
          statusPort: null as number | null,
        };
      });
  const teams = endpoints.map((e) => e.team);

  const dsByTeam = new Map<number, LogicalDs>();
  const robotState = new Map<number, { linked: boolean; batteryVolts: number }>();

  for (const ep of endpoints) {
    const team = ep.team;
    const ds = new LogicalDs(ep);
    ds.on('status', (ev: DsStatusEvent) => {
      robotState.set(ev.team, { linked: ev.linked, batteryVolts: ds.batteryVolts });
    });
    await ds.start();
    dsByTeam.set(team, ds);
    robotState.set(team, { linked: false, batteryVolts: 0 });
    console.log(`  team ${team}: DS ${ep.localAddress}:${ep.controlPort} → robot ${ep.robotAddress}:${ep.robotPort}`);
  }

  // ---- 控制API（仅 localhost）----
  const wss = new WebSocketServer({
    host: '127.0.0.1',
    port: MULTI_DS_CONTROL_PORT,
    // 浏览器页面必带 Origin：只接受本机来源（含 Tauri 壳的 tauri://localhost——ADR-0007 打包后的
    // 页面 Origin），挡掉任意网页连 5899 发 clearEstop/enableAll；无 Origin（本地进程，如探针）放行
    verifyClient: (info: { req: { headers: Record<string, string | string[] | undefined> } }): boolean => {
      const origin = info.req.headers.origin;
      if (origin === undefined) return true;
      try {
        const url = new URL(origin);
        return (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'tauri:') &&
          (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]');
      } catch {
        return false;
      }
    },
  });
  wss.on('error', (err: Error) => {
    console.error('multi-DS 控制 API 异常（5899 被占？）:', err.message);
    process.exit(1);
  });
  let lastUiActivityMs = 0;
  let uiHasConnected = false;

  const apply = (fn: (ds: LogicalDs) => void): void => {
    for (const ds of dsByTeam.values()) fn(ds);
  };

  wss.on('connection', (ws: WebSocket) => {
    uiHasConnected = true;
    lastUiActivityMs = performance.now();
    ws.on('message', (data) => {
      lastUiActivityMs = performance.now();
      let msg: MultiDsControl;
      try {
        msg = JSON.parse(String(data)) as MultiDsControl;
      } catch {
        return;
      }
      switch (msg.type) {
        case 'enable': dsByTeam.get(msg.team)?.enableAutonomous(); break;
        case 'disable': dsByTeam.get(msg.team)?.disable(); break;
        case 'estop': dsByTeam.get(msg.team)?.estop(); break;
        case 'clearEstop': dsByTeam.get(msg.team)?.clearEstop(); break;
        case 'enableAll': apply((ds) => ds.enableAutonomous()); break;
        case 'disableAll': apply((ds) => ds.disable()); break;
        case 'estopAll': apply((ds) => ds.estop()); break;
        case 'uiPing': break; // 只刷新活动时间
      }
    });
  });

  // UI 宽限期监控（ADR-0002：可调时长，不可关闭）
  setInterval(() => {
    if (uiHasConnected && performance.now() - lastUiActivityMs > opts.graceMs) {
      apply((ds) => ds.disable());
    }
  }, 200);

  // 10Hz 状态广播
  setInterval(() => {
    const robots: MultiDsRobotStatus[] = teams.map((team) => {
      const ds = dsByTeam.get(team)!;
      const rs = robotState.get(team) ?? { linked: false, batteryVolts: 0 };
      return {
        team,
        state: ds.currentState,
        linked: rs.linked,
        batteryVolts: rs.batteryVolts,
      };
    });
    const payload = JSON.stringify({ type: 'status', robots });
    for (const ws of wss.clients) {
      if (ws.readyState === WebSocket.OPEN) ws.send(payload);
    }
  }, 100);

  console.log(`multi-DS 就绪：${teams.length} 台，控制API ws://127.0.0.1:${MULTI_DS_CONTROL_PORT}（宽限期 ${opts.graceMs}ms）`);

  const shutdown = async (): Promise<void> => {
    console.log('multi-DS 关闭：全部 disable 后退出');
    apply((ds) => ds.disable());
    await Promise.all([...dsByTeam.values()].map((ds) => ds.stop()));
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err: unknown) => {
  console.error('multi-DS 启动失败:', err);
  process.exit(1);
});
