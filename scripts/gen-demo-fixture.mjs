/**
 * 生成演示编排 fixture —— 冒烟测试经 localStorage autosave 注入（3a 改动后默认初始为空白编排）。
 * createDemoShow 变更后重跑：node scripts/gen-demo-fixture.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { createDemoShow } from '../packages/field-model/src/index.ts';
import { simTopology } from '../packages/show-protocol/src/index.ts';

const show = createDemoShow(simTopology.teams());
mkdirSync(new URL('../apps/console/scripts/fixtures/', import.meta.url), { recursive: true });
const out = new URL('../apps/console/scripts/fixtures/demo-show.json', import.meta.url);
writeFileSync(out, JSON.stringify(show));
console.log(`✓ ${out.pathname}（${show.paths.length} 机 × ${show.paths[0].waypoints.length} 航点, ${show.durationShowUs / 1e6}s）`);
