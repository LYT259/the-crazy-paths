/** 队形模板单元检查:五种模板生成 + 安全断言通过 + 航点/时长形状 */
import { createFormationShow, FORMATION_KINDS, SAFETY_MIN_SEPARATION_M, minSeparationM } from '@ghpaths/field-model';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const TEAMS = [9001, 9002, 9003, 9004, 9005, 9006];
for (const kind of FORMATION_KINDS) {
  try {
    const show = createFormationShow(kind, TEAMS);
    const minPair = Math.min(...(() => {
      const seps = [];
      for (let i = 0; i < show.paths.length; i++)
        for (let j = i + 1; j < show.paths.length; j++)
          seps.push(minSeparationM(show.paths[i], show.paths[j]));
      return seps;
    })());
    const wpCounts = show.paths.map((p) => p.waypoints.length);
    ok(`${kind}: 生成成功（${wpCounts[0]} 航点/机,时长 ${show.durationShowUs / 1e6}s）`,
      show.paths.length === 6 && wpCounts.every((n) => n >= 2));
    ok(`${kind}: 全对最小间距 ${minPair.toFixed(2)}m ≥ ${SAFETY_MIN_SEPARATION_M}m`,
      minPair >= SAFETY_MIN_SEPARATION_M);
    const t0 = show.paths[0].waypoints.map((w) => w.tShowUs);
    ok(`${kind}: 时间单调`, t0.every((t, i) => i === 0 || t > t0[i - 1]));
  } catch (e) {
    ok(`${kind}: 生成`, false, String(e).slice(0, 100));
  }
}
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
