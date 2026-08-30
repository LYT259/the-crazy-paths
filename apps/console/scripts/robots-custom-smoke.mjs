/**
 * 机队任意队号冒烟（2026-08-29 真机联调前置:sim 号段 9001-9009 之外可手动添加,如 11019）。
 * 输入队号添加 → 卡片 R19 式显示 → 目标切真机填 host → 连接不崩 → reload 持久化。
 * 前置：dev(5173)。运行：node scripts/robots-custom-smoke.mjs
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
});
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.rail').waitFor();

await page.getByRole('button', { name: '机器' }).click();
await page.locator('.robots-mgmt').waitFor();

// ---- 1. 手动添加 11019 ----
await page.locator('.rm-team-input').fill('11019');
await page.getByRole('button', { name: '＋ 添加机器人' }).click();
await page.waitForTimeout(300);
const card = page.locator('.robot-card', { hasText: 'R19' });
ok('11019 添加成功,显示 R19', (await card.count()) === 1);

// ---- 2. 重复添加被拒(按钮禁用) ----
await page.locator('.rm-team-input').fill('11019');
ok('重复队号按钮禁用', await page.getByRole('button', { name: '＋ 添加机器人' }).isDisabled());

// ---- 3. 目标切真机 + host,连接尝试不崩 ----
await card.locator('select.conn-target').selectOption('real');
await card.locator('input.conn-host').fill('10.90.1.2');
await card.getByRole('button', { name: '连接' }).click();
await page.waitForTimeout(1500);
ok('真机连接尝试后页面仍活', (await page.locator('.robot-card').count()) >= 2);
ok('未上线不误报', (await card.getAttribute('data-live')) === 'false');

// ---- 4. reload 持久化 ----
await page.reload();
await page.locator('.rail').waitFor();
await page.getByRole('button', { name: '机器' }).click();
ok('reload 后 11019 还在', (await page.locator('.robot-card', { hasText: 'R19' }).count()) === 1);

// ---- 5. 七台时第七台颜色取模(不缺色) ----
const stored = await page.evaluate(() => localStorage.getItem('ghpaths.robots.active'));
ok('机队持久化 JSON', Array.isArray(JSON.parse(stored)) && JSON.parse(stored).includes(11019), stored);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
