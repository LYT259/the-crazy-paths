/**
 * 停姿朝向编辑冒烟:选中机首末航点各有一个朝向拖柄;拖动改变 headingRad
 * （读拖柄 line 的 x2/y2 前后对比）;撤销恢复。
 * 前置：dev(5173)。运行：node scripts/heading-smoke.mjs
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
await page.locator('.formation-select').selectOption('line'); // 首点 (-4.5,y) heading 0
await page.waitForTimeout(300);

// 1. 选中机两个拖柄（首/末）
const handles = page.locator('.editor-heading-handle');
ok(`拖柄渲染（${await handles.count()} 个 = 首+末）`, (await handles.count()) === 2);

// 2. 拖首点柄:从指向 +x 拖到斜向上（世界 ~45°）
const line = handles.nth(0).locator('line');
const dot = handles.nth(0).locator('circle');
const before = await line.evaluate((el) => ({ x2: el.getAttribute('x2'), y2: el.getAttribute('y2') }));
const db = await dot.boundingBox();
// 画布 SVG 坐标 → 屏幕:世界 1m ≈ svgBox.width/12 px
const svg = await page.locator('svg.stage').boundingBox();
const scale = svg.width / 12;
const cx = db.x + db.width / 2, cy = db.y + db.height / 2;
await page.mouse.move(cx, cy);
await page.mouse.down();
await page.mouse.move(cx + 0.5 * scale, cy - 0.5 * scale, { steps: 8 }); // 世界 +x,+y → 屏幕右、上
await page.mouse.up();
await page.waitForTimeout(300);
const after = await line.evaluate((el) => ({ x2: el.getAttribute('x2'), y2: el.getAttribute('y2') }));
ok('拖动后朝向变化', before.x2 !== after.x2 || before.y2 !== after.y2, JSON.stringify({ before, after }));
// 期望角:柄初始在 wp+0.55·(+x),指针再移 (+0.5,+0.5) → 目标向 (1.05,0.5) ≈ 25.5°（非 45°——柄有杆长）
const headingDeg = Math.atan2(-Number(after.y2) - -3.0, Number(after.x2) - -4.5) * 180 / Math.PI;
ok(`朝向 ≈ 25.5°（实测 ${headingDeg.toFixed(1)}°）`, headingDeg > 19 && headingDeg < 32);

// 3. 撤销恢复原朝向
await page.getByRole('button', { name: /撤销/ }).click();
await page.waitForTimeout(300);
const restored = await line.evaluate((el) => ({ x2: el.getAttribute('x2'), y2: el.getAttribute('y2') }));
ok('撤销恢复原朝向', restored.x2 === before.x2 && restored.y2 === before.y2, JSON.stringify(restored));

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
