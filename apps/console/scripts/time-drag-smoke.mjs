/**
 * 时间轴标记拖拽冒烟：选中机中段航点在 ShowTimeline 上拖动改时刻 →
 * 一次撤销即复原（= 快照合并正确:一次拖动只入一张快照,而非每个 pointermove 一张）。
 * 前置：dev(5173)。运行：node scripts/time-drag-smoke.mjs
 */
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

// 3a 后默认初始为空白编排——本用例依赖演示路径,经 autosave 注入恢复旧初始态
const demoShowJson = readFileSync(new URL('./fixtures/demo-show.json', import.meta.url), 'utf8');
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 840 } });
await ctx.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); localStorage.setItem('ghpaths.robots.active', '[9001,9002,9003,9004,9005,9006]'); });
await ctx.addInitScript((d) => localStorage.setItem('ghpaths.show.autosave', d), demoShowJson);
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.rail').waitFor();
// §机器管理(2026-08-27):默认 1 台 0 在线——机队注入 6 台后一键连接
// §1d:机器坞已迁入 rail 机器视图——先进视图再一键连接
await page.getByRole('button', { name: '机器' }).click();
await page.locator('.rm-connect-all').click();
for (let i = 0; i < 40; i++) { if (await page.locator('.robot-card[data-live="true"]').count() >= 6) break; await page.waitForTimeout(500); }
await page.getByRole('button', { name: '路径编辑' }).click();
await page.locator('.editor-bar').waitFor();

// 选中机（默认 9001）时间轴行:取该行第 5 个可见菱形（中段航点）
const row = page.locator('.show-timeline g:not(.show-timeline-row-dim)').first();
await row.scrollIntoViewIfNeeded();
const diamond = row.locator('rect.timeline-wp, rect.timeline-wp-selected').nth(4);
const before = await diamond.evaluate((el) => el.getAttribute('x'));
const svgBox = await page.locator('.show-timeline svg').boundingBox();

// 拖:右移 1.5% 宽（演示编排航点密:相邻间距 4.17 单位——大幅会被单调性钳制,小幅在钳制带内）
const db = await diamond.boundingBox();
await page.mouse.move(db.x + db.width / 2, db.y + db.height / 2);
await page.mouse.down();
await page.mouse.move(db.x + db.width / 2 + svgBox.width * 0.015, db.y + db.height / 2, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(300);
const after = await diamond.evaluate((el) => el.getAttribute('x'));
ok(`拖动后时刻右移且未越邻点（x ${Number(before).toFixed(2)} → ${Number(after).toFixed(2)}）`, Number(after) > Number(before) + 0.8 && Number(after) < Number(before) + 3);

// 一次撤销即复原（若未合并,首次撤销只退一帧,复原不了）
await page.getByRole('button', { name: /撤销/ }).click();
await page.waitForTimeout(300);
const restored = await diamond.evaluate((el) => el.getAttribute('x'));
ok('一次撤销即复原（快照合并正确）', restored === before, `${restored} vs ${before}`);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
