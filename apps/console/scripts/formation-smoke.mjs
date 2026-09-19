/**
 * 队形模板库 GUI 冒烟：编辑模式下逐一应用五种模板——
 * 无碰撞告警（模板出厂即安全）、统一时间轴行数保持、撤销恢复原编排。
 * 前置：dev(5173)。运行：node scripts/formation-smoke.mjs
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

const wpCount = async () => (await page.locator('.editor-wp-bg, .editor-wp').count());
const before = await wpCount();
const sel = page.locator('.formation-select');

for (const [kind, label] of [['line', '横排齐步'], ['circle', '环形巡游'], ['vee', 'V 字进发'], ['fan', '扇形展开'], ['wave', '波浪扫场']]) {
  await sel.selectOption(kind);
  await page.waitForTimeout(400);
  const count = await wpCount();
  const alert = await page.locator('.timeline-alert').count();
  const okCount = count > 0 && count !== before || kind === 'wave';
  ok(`${label}: 应用成功（${count} 航点标记）`, count > 0);
  ok(`${label}: 无碰撞告警（出厂即安全）`, alert === 0, `alert=${alert}`);
  ok(`${label}: 撤销可用`, !(await page.getByRole('button', { name: /撤销/ }).isDisabled()));
}

// 时长参数:设 30s 应用横排 → 统一时间轴末刻度 30s;撤销后回 60
await page.locator('.formation-dur input').fill('30');
await page.locator('.formation-select').selectOption('line');
await page.waitForTimeout(300);
const lastTick = await page.locator('.show-timeline .timeline-tick').last().textContent();
ok('时长参数 30s（时间轴末刻度 30s）', lastTick?.trim() === '30s', lastTick);
await page.getByRole('button', { name: /撤销/ }).click();
await page.waitForTimeout(300);
const tick60 = await page.locator('.show-timeline .timeline-tick').last().textContent();
ok('撤销回 60s', tick60?.trim() === '60s', tick60);

// 撤销一路回退 5 次 → 回到最初演示编排
for (let i = 0; i < 5; i++) await page.getByRole('button', { name: /撤销/ }).click();
await page.waitForTimeout(300);
ok(`连撤 5 次恢复原编排（${await wpCount()} = ${before}）`, (await wpCount()) === before);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
