/**
 * Nt4ServerCore —— 从 FakeRobot 抽出的 NT4 服务端核心（规范 4.1）,可复用。
 * 聚合转发器（AS 备胎路径 1,报告 §8.5）以独立进程形态复用本核心:
 *  订阅 6 机的 /ghpaths/ 前缀 → 原值转发到自己服务端的同名 topic → AS 连一台看全场。
 * 规范实现要点（与 FakeRobot 时期一致）:子协议协商、announce/subscribe/publish/
 *  unpublish、cached 初值与 retained 更新、值帧跨连接转发、topic 生命周期
 *  （发布者归零即删除 + unannounce,服务端固有 topic 除外）、properties、RTT、PING 活性。
 */
import { createServer, type Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { encode, decodeMulti } from '@msgpack/msgpack';

const SUBPROTO_41 = 'v4.1.networktables.first.wpi.edu';
const SUBPROTO_40 = 'networktables.first.wpi.edu';

export const TYPE_CODE: Record<string, number> = { double: 1, json: 4, 'double[]': 17 };

interface TopicEntry {
  id: number;
  type: string;
  properties: Record<string, unknown>;
  lastTsUs: number;
  lastValue: number[] | string | number;
  intrinsic: boolean;
  clientPublisherCount: number;
}

interface SubEntry {
  subuid: number;
  topics: string[];
  prefix: boolean;
}

interface ConnState {
  lastPongMs: number;
  lastReceiveMs: number;
  protocol: string;
  subs: SubEntry[];
  pubs: Map<number, string>;
}

type StatefulSocket = WebSocket & { state?: ConnState };

export interface Nt4ServerOptions {
  port: number;
  host: string;
  /** 客户端发来的 JSON 字符串值回调（返回值无关;典型:命令/时钟消费） */
  onClientJson?: (topicName: string, value: string) => void;
  /** 客户端任意值回调（转发器用:把客户端值原样再广播,含二进制类型） */
  onClientValue?: (topicName: string, value: unknown) => void;
}

export class Nt4ServerCore {
  private readonly topics = new Map<string, TopicEntry>();
  private nextTopicId = 1;
  private readonly startNs = process.hrtime.bigint();
  private wss: WebSocketServer | null = null;
  private server: Server | null = null;
  private readonly opts: Nt4ServerOptions;

  constructor(opts: Nt4ServerOptions) {
    this.opts = opts;
  }

  async start(): Promise<void> {
    const server = createServer();
    const wss = new WebSocketServer({
      server,
      handleProtocols: (protocols: Set<string>): string | false => {
        if (protocols.has(SUBPROTO_41)) return SUBPROTO_41;
        if (protocols.has(SUBPROTO_40)) return SUBPROTO_40;
        return false;
      },
    });
    this.wss = wss;
    this.server = server;

    wss.on('connection', (ws: WebSocket, req) => {
      const sock = ws as StatefulSocket;
      if (!req.url?.startsWith('/nt/')) {
        ws.close(1008, 'expected /nt/<name>');
        return;
      }
      const now = performance.now();
      sock.state = { lastPongMs: now, lastReceiveMs: now, protocol: ws.protocol, subs: [], pubs: new Map() };
      this.setupConnection(sock);
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.opts.port, this.opts.host, resolve);
    });

    setInterval(() => this.pingSweep(), 1000);
  }

  /** 注册服务端固有 topic（发布者归零不删除） */
  addIntrinsicTopic(name: string, type: string, initial: number[] | string | number): TopicEntry {
    const entry: TopicEntry = {
      id: this.nextTopicId++,
      type,
      properties: {},
      lastTsUs: 0,
      lastValue: initial,
      intrinsic: true,
      clientPublisherCount: 0,
    };
    this.topics.set(name, entry);
    return entry;
  }

  topic(name: string): TopicEntry | undefined {
    return this.topics.get(name);
  }

  /** 服务端更新固有 topic 值并广播（tsUs 由调用方给） */
  broadcastIntrinsic(entry: TopicEntry, tsUs: number, value: number[] | string | number): void {
    entry.lastTsUs = tsUs;
    entry.lastValue = value;
    const frame = encode([entry.id, tsUs, TYPE_CODE[entry.type] ?? 5, value]);
    for (const ws of this.openClients()) ws.send(frame);
  }

  private setupConnection(ws: StatefulSocket): void {
    const state = ws.state;
    if (!state) return;
    ws.on('pong', () => {
      state.lastPongMs = performance.now();
    });
    ws.on('close', () => {
      for (const name of new Set(state.pubs.values())) this.releasePublisher(name);
      state.pubs.clear();
      state.subs = [];
    });
    ws.on('message', (data, isBinary) => {
      state.lastReceiveMs = performance.now();
      if (isBinary) {
        for (const frame of Array.from(decodeMulti(data as Buffer))) {
          if (!Array.isArray(frame) || frame.length !== 4) continue;
          const [pubuid, ts, dt, value] = frame as [number, number, number, unknown];
          if (pubuid === -1) {
            ws.send(encode([-1, this.serverUs(), dt, value]));
          } else {
            this.handleClientValue(ws, pubuid, ts, value, data as Buffer);
          }
        }
        return;
      }
      this.handleControlMessage(ws, String(data));
    });
  }

  private handleControlMessage(ws: StatefulSocket, text: string): void {
    const state = ws.state;
    if (!state) return;
    let msgs: unknown;
    try {
      msgs = JSON.parse(text);
    } catch {
      return;
    }
    for (const m of Array.isArray(msgs) ? msgs : [msgs]) {
      const { method, params } = (m ?? {}) as { method?: string; params?: Record<string, unknown> };
      if (method === 'subscribe' && params) {
        const sub: SubEntry = {
          subuid: Number(params.subuid),
          topics: (params.topics as string[]) ?? [],
          prefix: (params.options as { prefix?: boolean } | undefined)?.prefix === true,
        };
        const idx = state.subs.findIndex((s) => s.subuid === sub.subuid);
        if (idx >= 0) state.subs[idx] = sub;
        else state.subs.push(sub);
        for (const [name, topic] of this.topics) {
          if (this.matches(name, sub)) {
            this.sendAnnounce(ws, name, topic);
            ws.send(encode([topic.id, topic.lastTsUs, TYPE_CODE[topic.type] ?? 5, topic.lastValue]));
          }
        }
      } else if (method === 'publish' && params) {
        this.handlePublish(ws, params);
      } else if (method === 'unpublish' && params) {
        const pubuid = Number(params.pubuid);
        const name = state.pubs.get(pubuid);
        if (name !== undefined) {
          state.pubs.delete(pubuid);
          this.releasePublisher(name);
        }
      } else if (method === 'unsubscribe' && params) {
        const uid = Number(params.subuid);
        const idx = state.subs.findIndex((s) => s.subuid === uid);
        if (idx >= 0) state.subs.splice(idx, 1);
      } else if (method === 'setproperties' && params) {
        this.handleSetProperties(ws, params);
      }
    }
  }

  private handlePublish(ws: StatefulSocket, params: Record<string, unknown>): void {
    const state = ws.state;
    if (!state) return;
    const name = String(params.name);
    const pubuid = Number(params.pubuid);
    const prev = state.pubs.get(pubuid);
    if (prev !== undefined && prev !== name) this.releasePublisher(prev);
    const existing = this.topics.get(name);
    if (!existing) {
      const topic: TopicEntry = {
        id: this.nextTopicId++,
        type: String(params.type ?? 'json'),
        properties: (params.properties as Record<string, unknown> | undefined) ?? {},
        lastTsUs: 0,
        lastValue: '',
        intrinsic: false,
        clientPublisherCount: 0,
      };
      this.topics.set(name, topic);
      if (prev !== name) topic.clientPublisherCount++;
      this.sendAnnounce(ws, name, topic, pubuid);
      for (const other of this.openClients()) {
        if (other === ws) continue;
        if (this.matchesAny(other, name)) this.sendAnnounce(other, name, topic);
      }
    } else {
      if (prev !== name) existing.clientPublisherCount++;
      this.sendAnnounce(ws, name, existing, pubuid);
    }
    state.pubs.set(pubuid, name);
  }

  private handleClientValue(ws: StatefulSocket, pubuid: number, tsUs: number, value: unknown, raw: Buffer): void {
    const state = ws.state;
    if (!state) return;
    const name = state.pubs.get(pubuid);
    if (name === undefined) return;
    const topic = this.topics.get(name);
    if (topic && tsUs >= topic.lastTsUs) {
      topic.lastTsUs = tsUs;
      if (typeof value === 'string') topic.lastValue = value;
      else if (typeof value === 'number') topic.lastValue = value;
      else if (Array.isArray(value)) topic.lastValue = value as number[];
    }
    for (const other of this.openClients()) {
      if (other !== ws) other.send(raw);
    }
    this.opts.onClientValue?.(name, value);
    if (typeof value === 'string') this.opts.onClientJson?.(name, value);
  }

  private handleSetProperties(ws: StatefulSocket, params: Record<string, unknown>): void {
    const name = String(params.name);
    const update = (params.update ?? {}) as Record<string, unknown>;
    const topic = this.topics.get(name);
    if (!topic) return;
    for (const [k, v] of Object.entries(update)) {
      if (v === null) delete topic.properties[k];
      else topic.properties[k] = v;
    }
    ws.send(JSON.stringify([{ method: 'properties', params: { name, ack: true, update } }]));
    for (const other of this.openClients()) {
      other.send(JSON.stringify([{ method: 'properties', params: { name, update } }]));
    }
  }

  private releasePublisher(name: string): void {
    const topic = this.topics.get(name);
    if (!topic) return;
    topic.clientPublisherCount = Math.max(0, topic.clientPublisherCount - 1);
    if (topic.clientPublisherCount === 0 && !topic.intrinsic) {
      this.topics.delete(name);
      for (const ws of this.openClients()) {
        ws.send(JSON.stringify([{ method: 'unannounce', params: { name, id: topic.id } }]));
      }
    }
  }

  private openClients(): StatefulSocket[] {
    const out: StatefulSocket[] = [];
    if (!this.wss) return out;
    for (const ws of this.wss.clients) {
      if (ws.readyState === WebSocket.OPEN) out.push(ws as StatefulSocket);
    }
    return out;
  }

  private matchesAny(ws: StatefulSocket, topicName: string): boolean {
    return ws.state?.subs.some((s) => this.matches(topicName, s)) === true;
  }

  private matches(topicName: string, sub: SubEntry): boolean {
    return sub.prefix
      ? sub.topics.some((t) => topicName.startsWith(t))
      : sub.topics.includes(topicName);
  }

  private sendAnnounce(ws: StatefulSocket, name: string, topic: TopicEntry, pubuid?: number): void {
    ws.send(
      JSON.stringify([
        {
          method: 'announce',
          params: {
            name,
            id: topic.id,
            type: topic.type,
            ...(pubuid !== undefined ? { pubuid } : {}),
            properties: topic.properties,
          },
        },
      ]),
    );
  }

  private pingSweep(): void {
    const now = performance.now();
    for (const ws of this.openClients()) {
      const state = ws.state;
      if (!state) continue;
      if (state.protocol === SUBPROTO_41) {
        ws.ping();
        if (now - state.lastPongMs > 2500) ws.terminate();
      } else if (now - state.lastReceiveMs > 15000) {
        ws.terminate();
      }
    }
  }

  serverUs(): number {
    return Number((process.hrtime.bigint() - this.startNs) / 1000n);
  }

  close(): void {
    this.wss?.close();
    this.server?.close();
  }
}
