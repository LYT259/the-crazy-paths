/**
 * 干测试锁冒烟（2026-08-29 用户指令:台架期不能让电机动）。
 * 开锁 → 启动演出/部署排练/一键回位/逐机使能全部不可点 + header 🔒徽章;
 * 急停按钮可用;Preferences 关锁 → 全部恢复。
 * 前置：dev(5173)+sim+ds。运行：node scripts/drytest-smoke.mjs
 */
import { chromium } from 'playwright-core';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1320, height: 860 } });
await ctx.addInitScript(() => {
  localStorage.setItem('ghpaths.lang', 'zh-CN');
  localStorage.setItem('ghpaths.firstrun.v1', 'done');
  localStorage.setItem('ghpaths.robots.active', '[9001,9002,9003]');
  // 注意:drytest 不走 initScript——addInitScript 每次 reload 都会重跑,会把"关锁"重置回 on
});
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.evaluate(() => localStorage.setItem('ghpaths.drytest', 'on'));
await page.reload();
await page.locator('.rail').waitFor();

// ---- 1. 锁定态:启动演出禁用 + 🔒徽章 ----
ok('🔒干测试徽章', (await page.locator('header .badge.dry-badge').count()) === 1);
const startBtn = page.locator('header button.show-start');
ok('启动演出禁用', await startBtn.isDisabled());

// ---- 2. 连机器(机器视图)后:使能禁用、急停可用 ----
await page.getByRole('button', { name: '机器' }).click();
await page.locator('.rm-connect-all').click();
for (let i = 0; i < 40; i++) { if (await page.locator('.robot-card[data-live="true"]').count() >= 3) break; await page.waitForTimeout(500); }
const enableBtn = page.locator('.robot-card').first().locator('button', { hasText: 'Enable' });
ok('逐机 Enable 禁用', await enableBtn.isDisabled());
ok('急停仍可用', await page.locator('.robot-card').first().locator('button.estop-btn').isEnabled());

// ---- 3. 编辑器:部署排练/一键回位禁用 ----
await page.getByRole('button', { name: '路径编辑' }).click();
await page.locator('.editor-bar').waitFor();
ok('部署排练禁用', await page.getByRole('button', { name: /部署排练/ }).isDisabled());
ok('一键回位禁用', await page.getByRole('button', { name: /一键回位/ }).isDisabled());

// ---- 4. Preferences 关锁 → 恢复（§10.21:关锁改走解除仪式——四条件+双确认;ladder-smoke 详测仪式本体） ----
await page.keyboard.press('Meta+,');
const dialog = page.locator('.prefs-card');
await dialog.waitFor({ state: 'visible', timeout: 3000 });
await dialog.getByRole('radio', { name: '关闭' }).click();
await page.locator('.ladder-ceremony').waitFor({ timeout: 3000 });
const boxes = page.locator('.lc-conditions input[type="checkbox"]');
for (let i = 0; i < await boxes.count(); i++) await boxes.nth(i).check();
const confirmBtn = page.locator('.ladder-ceremony .prefs-options button').first();
await confirmBtn.click();
await confirmBtn.click();
await page.waitForTimeout(300);
ok('徽章消失', (await page.locator('header .badge.dry-badge').count()) === 0);
ok('启动演出恢复', await startBtn.isEnabled());

// ---- 5. 持久化:reload 后仍关 ----
await page.reload();
await page.locator('.rail').waitFor();
ok('reload 后保持关闭', await page.locator('header button.show-start').isEnabled());

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
