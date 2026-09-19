/**
 * 停姿朝向编辑冒烟:选中机首末航点各有一个朝向拖柄;拖动改变 headingRad
 * （读拖柄 line 的 x2/y2 前后对比）;撤销恢复。
 * 前置：dev(5173)。运行：node scripts/heading-smoke.mjs
 */
import { launchChromium } from './smoke-browser.mjs';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

// 3a 后默认初始为空白编排——本用例依赖演示路径,经 autosave 注入恢复旧初始态
const demoShowJson = readFileSync(new URL('./fixtures/demo-show.json', import.meta.url), 'utf8');
const browser = await launchChromium();
const ctx = await browser.newContext({ viewport: { width: 1100, height: 840 } });
await ctx.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); localStorage.setItem('ghpaths.robots.active', '[9001,9002,9003,9004,9005,9006]'); });
await ctx.addInitScript((d) => localStorage.setItem('ghpaths.show.autosave', d), demoShowJson);
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.rail').waitFor();
// §机器管理(2026-08-27):默认 1 台 0 在线——机队注入 6 台后一键连接
// §1d:机器坞已迁入 rail 机器视图——先进视图再一键连接
await page.locator('.workspace-nav .rail-btn', { hasText: '机器' }).click(); // Workspace 六页导航
await page.locator('.rm-connect-all').click();
for (let i = 0; i < 40; i++) { if (await page.locator('.robot-card[data-live="true"]').count() >= 6) break; await page.waitForTimeout(500); }
await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).click(); // Workspace 六页导航
await page.locator('.editor-bar').waitFor();
await page.locator('.formation-select').selectOption('line'); // 首点 (-4.5,y) heading 0
await page.waitForTimeout(300);

// 1. 选中机两个拖柄（首/末）
const handles = page.locator('.editor-heading-handle');
ok(`拖柄渲染（${await handles.count()} 个 = 首+末）`, (await handles.count()) === 2);

// 2. 拖首点柄:从指向 +x 拖向右上方——断言「柄指向指针」这一不变量
//    （2026-09-18:Workspace 六页改版后画布/侧栏分宽,原先按 `svgBox.width/12` 估算
//     px/m 已失真,写死的 25.5° 期望测出假角度。改为两侧都用 SVG 自身的
//     getScreenCTM 逆变换换算用户坐标,不再依赖任何布局常量。）
const line = handles.nth(0).locator('line');
const dot = handles.nth(0).locator('circle');
// 朝向取拖柄自身向量（line 起点=航点,终点=柄头）
const headingOf = () => line.evaluate((el) => {
  const dx = Number(el.getAttribute('x2')) - Number(el.getAttribute('x1'));
  const dy = Number(el.getAttribute('y2')) - Number(el.getAttribute('y1'));
  return Math.atan2(-dy, dx) * 180 / Math.PI; // SVG y 向下 → 世界 y 向上
});
/** 屏幕 px → SVG 用户坐标（米） */
const toUser = (x, y) => page.locator('svg.stage').evaluate((el, p) => {
  const pt = el.createSVGPoint();
  pt.x = p.x; pt.y = p.y;
  const u = pt.matrixTransform(el.getScreenCTM().inverse());
  return { x: u.x, y: u.y };
}, { x, y });
const before = await line.evaluate((el) => ({ x2: el.getAttribute('x2'), y2: el.getAttribute('y2') }));
const wp = await line.evaluate((el) => ({ x: Number(el.getAttribute('x1')), y: Number(el.getAttribute('y1')) }));
const db = await dot.boundingBox();
const cx = db.x + db.width / 2, cy = db.y + db.height / 2;
const px = cx + 60, py = cy - 60; // 屏幕右上 → 世界 +x,+y
await page.mouse.move(cx, cy);
await page.mouse.down();
await page.mouse.move(px, py, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(300);
const after = await line.evaluate((el) => ({ x2: el.getAttribute('x2'), y2: el.getAttribute('y2') }));
ok('拖动后朝向变化', before.x2 !== after.x2 || before.y2 !== after.y2, JSON.stringify({ before, after }));
const u = await toUser(px, py);
const expectedDeg = Math.atan2(-(u.y - wp.y), u.x - wp.x) * 180 / Math.PI;
const headingDeg = await headingOf();
ok(`拖柄指向指针（期望 ${expectedDeg.toFixed(1)}° / 实测 ${headingDeg.toFixed(1)}°）`,
  Math.abs(headingDeg - expectedDeg) < 4 && headingDeg > 0 && headingDeg < 90,
  `wp=(${wp.x.toFixed(2)},${wp.y.toFixed(2)}) pointer=(${u.x.toFixed(2)},${u.y.toFixed(2)})`);

// 3. 撤销恢复原朝向
await page.getByRole('button', { name: /撤销/ }).click();
await page.waitForTimeout(300);
const restored = await line.evaluate((el) => ({ x2: el.getAttribute('x2'), y2: el.getAttribute('y2') }));
ok('撤销恢复原朝向', restored.x2 === before.x2 && restored.y2 === before.y2, JSON.stringify(restored));

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
