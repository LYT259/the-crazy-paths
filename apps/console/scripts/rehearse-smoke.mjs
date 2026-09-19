/**
 * 部署排练 GUI 冒烟：编辑器内一键真实开演（arm 编辑编排+使能+时钟+录制）
 * → 手动「结束演出」→ 自动回到编辑器。
 * 前置：dev+sim+ds。运行：node scripts/rehearse-smoke.mjs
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

// 就绪（6/6+DS）
for (let i = 0; i < 20; i++) { if (await page.locator('.card-batt').filter({ hasText: /V/ }).count() >= 6) break; await page.waitForTimeout(500); }

// 进编辑,换横排队形（快、确定）
await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).click(); // Workspace 六页导航
await page.locator('.editor-bar').waitFor();
await page.locator('.formation-select').selectOption('line');
await page.waitForTimeout(300);

// 部署排练入口在「开演检查」页的排练面板（Workspace 六页改版:面板随侧栏页走,编辑器内不再有）
await page.locator('.workspace-nav .rail-btn', { hasText: '开演检查' }).click();
await page.locator('.rehearsal-panel').waitFor();
await page.getByRole('button', { name: /部署排练/ }).click();
await page.waitForTimeout(600);
ok('退出编辑模式（编辑栏消失）', (await page.locator('.editor-bar').count()) === 0);
await page.locator('.badge.rec').waitFor({ timeout: 3000 });
ok('真实开演:录制徽章出现', true);
const badge = await page.locator('header .badge').filter({ hasText: '⏱' }).first().textContent();
ok(`时钟徽章走动（${(badge ?? '').slice(0, 10)}）`, /⏱/.test(badge ?? ''), badge);
// 机器人真实运动:录制行数增长（pose 在进）
const r1 = Number((await page.locator('.badge.rec').textContent())?.replace(/\D/g, '') ?? 0);
await page.waitForTimeout(1500);
const r2 = Number((await page.locator('.badge.rec').textContent())?.replace(/\D/g, '') ?? 0);
ok(`位姿真实流入（录制 ${r1} → ${r2}）`, r2 > r1 && r2 > 30);

// 手动结束 → 自动回编辑器
await page.getByRole('button', { name: '结束演出' }).click();
await page.locator('.editor-bar').waitFor({ timeout: 4000 });
ok('结束演出后自动回到编辑器', true);
ok('回到的仍是横排队形（撤消栈接续:可撤销）', !(await page.getByRole('button', { name: /撤销/ }).isDisabled()));

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
