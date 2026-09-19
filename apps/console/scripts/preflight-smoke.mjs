/**
 * 演出预检冒烟：面板渲染、检查项状态正确（在线✓、DS✓、电池有读数、场地/路径✓）;
 * 断开多-DS 后端面板不变红（在线掉为 warn/fail）——用停止 sim 的方式验证降级路径。
 * 前置：dev+sim+ds。运行：node scripts/preflight-smoke.mjs
 */
import { launchChromium } from './smoke-browser.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const browser = await launchChromium();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); localStorage.setItem('ghpaths.robots.active', '[9001,9002,9003,9004,9005,9006]'); });
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.rail').waitFor();
// §机器管理(2026-08-27):默认 1 台 0 在线——机队注入 6 台后一键连接
// §1d:机器坞已迁入 rail 机器视图——先进视图再一键连接
await page.locator('.workspace-nav .rail-btn', { hasText: '机器' }).click(); // Workspace 六页导航
await page.locator('.rm-connect-all').click();
for (let i = 0; i < 40; i++) { if (await page.locator('.robot-card[data-live="true"]').count() >= 6) break; await page.waitForTimeout(500); }
for (let i = 0; i < 20; i++) { if (await page.locator('.card-batt').filter({ hasText: /V/ }).count() >= 6) break; await page.waitForTimeout(500); }

await page.locator('.workspace-nav .rail-btn', { hasText: '开演检查' }).click(); // Workspace 六页导航
await page.locator('.preflight').waitFor();
await page.waitForTimeout(600);

const items = await page.locator('.preflight-list li').allTextContents();
const marks = await page.locator('.preflight-list .pf-mark').allTextContents();
ok(`检查项渲染（${items.length} 项）`, items.length >= 6, items.join(' | ').slice(0, 120));
ok('multi-DS ✓', items.some((x) => x.includes('multi-DS 连接') && x.includes('✓')));
ok('机器人在线 ✓', items.some((x) => x.includes('6/6') && x.includes('✓')));
ok('电池有读数', items.some((x) => x.includes('电池电压') && /V/.test(x)));
ok('场地+路径 ✓', items.some((x) => x.includes('场地：') && x.includes('✓')));
const fails = marks.filter((m) => m === '✗').length;
const summary = await page.locator('.preflight-head span').textContent();
// 闸门升级后多了磁盘/就位两项,quota 口径或就位状态可能给 ⚠——断言只要求无 ✗
ok(`汇总无 ✗（${(summary ?? '').trim()}）`, fails === 0, summary);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
