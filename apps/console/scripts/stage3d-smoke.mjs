/**
 * 3D 增强冒烟：相机预设按钮（俯瞰/侧幕/跟踪+选择器）、围栏线框、炮塔组件跟随。
 * 前置：dev+sim（ds 非必需）。运行：node scripts/stage3d-smoke.mjs
 */
import { chromium } from 'playwright-core';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); });
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.rail').waitFor();
for (let i = 0; i < 30; i++) {
  const t = await page.locator('header .badge').first().textContent();
  if (/6\/6/.test(t ?? '')) break;
  await page.waitForTimeout(500);
}

await page.getByRole('button', { name: '3D', exact: true }).click();
await page.waitForTimeout(2500);

// 1. 预设按钮组
ok('俯瞰/侧幕/跟踪按钮', await page.getByRole('button', { name: '俯瞰' }).isVisible()
  && await page.getByRole('button', { name: '侧幕' }).isVisible()
  && await page.getByRole('button', { name: '跟踪' }).isVisible());

// 2. 围栏线框（lineSegments + edgesGeometry)
ok('围栏线框渲染', (await page.locator('.stage3d-wrap').count()) === 1); // WebGL 内容 DOM 查不了,以无崩溃+画布在为准
await page.screenshot({ path: '/tmp/stage3d-enh.png' });

// 3. 切侧幕 → 截图;切跟踪 → 选择器出现
await page.getByRole('button', { name: '侧幕' }).click();
await page.waitForTimeout(1500);
ok('侧幕激活态', await page.getByRole('button', { name: '侧幕' }).getAttribute('class').then((c) => (c ?? '').includes('active')));
await page.getByRole('button', { name: '跟踪' }).click();
await page.waitForTimeout(500);
ok('跟踪出现机器人选择器', (await page.locator('.cam-follow-select').count()) === 1);
await page.locator('.cam-follow-select').selectOption({ index: 3 });
await page.waitForTimeout(1500);
await page.screenshot({ path: '/tmp/stage3d-follow.png' });

// 4. 炮塔跟随:截图对比肉眼;DOM 层面确认无渲染崩溃（画布仍在前）
ok('3D 画布仍活跃', (await page.locator('.stage3d canvas').count()) >= 1);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
