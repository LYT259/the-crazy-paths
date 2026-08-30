/** aggregator 自检:连聚合端点,订阅前缀,验证多机 pose 帧流入（一个连接看全场） */
import { WebSocket } from 'ws';

const ws = new WebSocket('ws://127.0.0.1:15810/nt/smoke-test', ['v4.1.networktables.first.wpi.edu']);
const announced = new Set();
let poseFrames = new Map(); // topic → 帧数
let done = false;

ws.on('open', () => {
  ws.send(JSON.stringify({ method: 'subscribe', params: { subuid: 1, topics: ['/ghpaths/'], options: { prefix: true } } }));
});
ws.on('message', (data, isBinary) => {
  const text = String(data);
  if (!isBinary) {
    try {
      for (const m of JSON.parse(text)) {
        if (m.method === 'announce') announced.add(m.params.name);
      }
    } catch { /* 二进制走 msgpack */ }
  }
  // 二进制帧粗计:无法在此解 msgpack（依赖在 fake-robot 侧）——用 announce 集合 + 收到二进制帧计数代替
  if (isBinary) binFrames++;
});
let binFrames = 0;

setTimeout(() => {
  done = true;
  const robots = new Set([...announced].map((n) => n.match(/\/ghpaths\/(\d+)\//)?.[1]));
  const hasPose = [...robots].every((r) => announced.has(`/ghpaths/${r}/pose`));
  console.log(`announce 数:${announced.size} 机器人数:${robots.size} 二进制帧:${binFrames}`);
  const okPass = robots.size >= 6 && hasPose && binFrames > 30;
  console.log(okPass ? 'PASS（一个连接看到 ≥6 机 pose announce + 数据帧流）' : 'FAIL');
  process.exit(okPass ? 0 : 1);
}, 3000);
