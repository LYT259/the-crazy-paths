/**
 * 编辑器撤销/重做 + show 级时间轴 冒烟（playwright-core + 系统 Chrome）。
 * 前置：dev(5173)。运行：node scripts/editor-undo-smoke.mjs
 */
import { launchChromium, openEditToolsGroup } from './smoke-browser.mjs';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

// 3a 后默认初始为空白编排——本用例依赖演示路径,经 autosave 注入恢复旧初始态
const demoShowJson = readFileSync(new URL('./fixtures/demo-show.json', import.meta.url), 'utf8');
const browser = await launchChromium();
const ctx = await browser.newContext({ viewport: { width: 1100, height: 820 } });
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

// 进编辑模式
await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).click(); // Workspace 六页导航
await page.locator('.editor-bar').waitFor();

const wpCount = async () => (await page.locator('.editor-wp-bg, .editor-wp').count());

// ---- 1. 初始:撤销/重做禁用 ----
ok('初始撤销禁用', await page.getByRole('button', { name: /撤销/ }).isDisabled());
ok('初始重做禁用', await page.getByRole('button', { name: /重做/ }).isDisabled());

// ---- 2. 统一时间轴:六行 + 公共刻度 ----
const rows = await page.locator('.show-timeline .timeline-track').count();
ok(`统一时间轴 ${rows} 行（六机同屏）`, rows === 6);

// ---- 3. 选中航点并删除 ----
const before = await wpCount();
await page.locator('.editor-wp:not(.editor-wp-terminal)').nth(1).click();
await page.keyboard.press('Delete');
const afterDel = await wpCount();
ok(`删除航点（${before} → ${afterDel}）`, afterDel === before - 1);
ok('删除后撤销可用', !(await page.getByRole('button', { name: /撤销/ }).isDisabled()));

// ---- 4. 撤销（按钮）→ 恢复 ----
await page.getByRole('button', { name: /撤销/ }).click();
ok(`撤销恢复航点（${await wpCount()} = ${before}）`, (await wpCount()) === before);
ok('撤销后重做可用', !(await page.getByRole('button', { name: /重做/ }).isDisabled()));

// ---- 5. 快捷键 ⇧⌘Z 重做 / ⌘Z 再撤销 ----
await page.keyboard.press('Meta+Shift+Z');
ok(`⇧⌘Z 重做（${await wpCount()} = ${before - 1}）`, (await wpCount()) === before - 1);
await page.keyboard.press('Meta+Z');
ok(`⌘Z 撤销（${await wpCount()} = ${before}）`, (await wpCount()) === before);

// ---- 6. 时间轴行点击换选中机 ----
await page.locator('.show-timeline g.show-timeline-row-dim').first().click();
await page.waitForTimeout(200);
ok('点行换选中机（淡化行少于 6）', (await page.locator('.show-timeline-row-dim').count()) === 5);

// ---- 7. 恢复演示也入历史,可撤销 ----
// 「恢复演示」收在检查器「编辑工具」折叠组内(Workspace 六页改版)——先展开再点
await openEditToolsGroup(page);
await page.getByRole('button', { name: '恢复演示' }).click();
await page.waitForTimeout(200);
await page.getByRole('button', { name: /撤销/ }).click();
ok('恢复演示可撤销（重做可用）', !(await page.getByRole('button', { name: /重做/ }).isDisabled()));

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
