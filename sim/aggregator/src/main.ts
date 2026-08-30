/**
 * aggregator —— NT4 聚合转发器（报告 §8.5 备胎路径 1,ADR-0006）。
 *
 * 一个 AS（AdvantageScope）实例同时看全部 6 台：本进程作为 NT4 客户端订阅
 * 各机 /ghpaths/ 前缀,把位姿/健康/机构遥测/组件姿态转发到自己服务端的
 * **同名 topic**（Nt4ServerCore——从 FakeRobot 抽出的服务端实现）。
 * AS 的 Robot Address 填本机 IP（默认端口 5810 对应这里 15810,见下方参数）。
 *
 * 启动：npm run aggregate（根目录;需 sim 已在跑——转发器不生成数据）。
 * 真机时代:各机 NT 在 10.TE.AM.2:5810,本进程同构改地址即可。
 */
import { createNtLink } from '@ghpaths/nt-link';
import { Nt4ServerCore } from '@ghpaths/fake-robot/src/nt4-server.ts';
import { ntTopics, simTopology, type MechChannel, type MechComponentPose, type PoseSample, type RobotHealth, type RobotId } from '@ghpaths/show-protocol';

const SERVER_PORT = Number(process.env.AGG_PORT ?? 15810);
const HOST = '127.0.0.1';

const core = new Nt4ServerCore({ port: SERVER_PORT, host: HOST });
const topics = new Map<string, ReturnType<Nt4ServerCore['addIntrinsicTopic']>>();

function pub(name: string, type: 'double[]' | 'json' | 'double', value: number[] | string | number): void {
  let entry = topics.get(name);
  if (!entry) {
    entry = core.addIntrinsicTopic(name, type, value);
    topics.set(name, entry);
  }
  core.broadcastIntrinsic(entry, core.serverUs(), value);
}

const link = createNtLink();
console.log(`[aggregator] 服务端 ws://${HOST}:${SERVER_PORT}/nt/<name>（AS 填本机地址即可连）`);

for (const team of simTopology.teams()) {
  const conn = link.openRobot(team, simTopology.wsUrl(team).replace('ws://', ''));
  conn.onPose((p: PoseSample) => {
    pub(ntTopics.pose(team), 'double[]', [p.tShowUs, p.xM, p.yM, p.headingRad]);
  });
  conn.onHealth((h: RobotHealth) => {
    pub(ntTopics.health(team), 'json', JSON.stringify(h));
  });
  conn.onMech((m: { channel: MechChannel; value: number }) => {
    pub(ntTopics.mech(team, m.channel), 'double', m.value);
  });
  conn.onComponentPoses((poses: MechComponentPose[]) => {
    pub(ntTopics.componentPoses(team), 'json', JSON.stringify(poses));
  });
  void conn.connect().catch(() => { /* 内部持续重连 */ });
  console.log(`[aggregator] 订阅 ${team} ← ${simTopology.wsUrl(team)}`);
}

await core.start();
console.log('[aggregator] 转发中（Ctrl+C 退出）');

// 保活 + 断连提示
setInterval(() => {
  for (const team of simTopology.teams()) void 0;
}, 10_000);
