/**
 * 首启向导冒烟：全新上下文（无 localStorage 标记）→ 向导出现;点开始 → 消失;
 * reload → 不再出现（标记持久化）。另验有标记时直接不出现。
 * 前置：dev(5173)。运行：node scripts/firstrun-smoke.mjs
 */
import { chromium } from 'playwright-core';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 840 } });
await ctx.addInitScript(() => localStorage.setItem('ghpaths.lang', 'zh-CN'));
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.firstrun-card').waitFor({ timeout: 5000 });
ok('全新首启:向导出现', true);
ok('四条要点渲染', (await page.locator('.firstrun-list li').count()) === 4);
await page.getByRole('button', { name: '开始使用' }).click();
await page.waitForTimeout(300);
ok('点开始后消失', (await page.locator('.firstrun-card').count()) === 0);
await page.reload();
await page.locator('.rail').waitFor();
await page.waitForTimeout(500);
ok('reload 后不再出现（标记持久化）', (await page.locator('.firstrun-card').count()) === 0);

// 有标记的上下文:直接不出现
const ctx2 = await browser.newContext();
await ctx2.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); });
const p2 = await ctx2.newPage();
await p2.goto('http://localhost:5173/');
await p2.locator('.rail').waitFor();
await p2.waitForTimeout(400);
ok('已看过用户:不出现', (await p2.locator('.firstrun-card').count()) === 0);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
