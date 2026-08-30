/**
 * 真机 NT4 只读探针（干测试专用,2026-08-29 用户指令:不许电机动,只许测试）。
 * 只 connect+订阅+打印,绝不 sendCommand/publishClock/enable——机器人代码以
 * DriverStation.isEnabled() 为驱动门控(ShowCoordinator:133),NT 只读零动作。
 * 用法：node --experimental-strip-types scripts/hw-nt-probe.mts <robotId> <host>
 */
import { createNtLink } from '../packages/nt-link/src/index.ts';

const robot = Number(process.argv[2] ?? 11019);
const host = process.argv[3];
if (!host) { console.error('用法: node scripts/hw-nt-probe.mts <robotId> <host>'); process.exit(1); }
const link = createNtLink();

console.log(`[probe] connect ws://${host}:5810 (robot=${robot}) — READ ONLY`);
const conn = await link.connectRobot(robot as never, `${host}:5810`).catch((e) => {
  console.error('[probe] 连接失败:', e instanceof Error ? e.message : e);
  process.exit(1);
});
console.log(`[probe] 已连接 rtt=${conn.rttMs}ms`);

let poseN = 0, healthN = 0, hwN = 0, mechN = 0;
conn.onPose((p) => { if (poseN++ < 3) console.log(`[pose] t=${(p.tShowUs / 1e6).toFixed(2)}s x=${p.xM.toFixed(2)} y=${p.yM.toFixed(2)} h=${p.headingRad.toFixed(2)}`); });
conn.onHealth((h) => { if (healthN++ < 3) console.log(`[health]`, JSON.stringify(h)); });
conn.onHardware((hw) => { if (hwN++ < 1) console.log(`[hw] rio=${hw.rioModel} image=${hw.rioImage}`); });
conn.onMech((m) => { if (mechN++ < 2) console.log(`[mech] ${m.channel}=${m.value}`); });

await new Promise((r) => setTimeout(r, 5000));
console.log(`[probe] 5s 样本: pose×${poseN} health×${healthN} hw×${hwN} mech×${mechN}`);
link.closeAll();
process.exit(0);
