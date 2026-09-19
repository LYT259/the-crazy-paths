/**
 * 仿真真实性冒烟:电池耗电(电压随时间缓降,各机不同)+ 路径平滑(折角→加密)+ 走廊开关。
 * 前置:dev+sim+ds。运行:node scripts/sim-realism-smoke.mjs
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
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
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
// NT 6/6 早于 multi-DS 链路数据（电池/linked 经 5899 广播）——套件负载下有竞态,显式等电池就绪
for (let i = 0; i < 20; i++) {
  const n = await page.locator('.card-batt').filter({ hasText: /V/ }).count();
  if (n >= 6) break;
  await page.waitForTimeout(500);
}

// ---- 1. 电池电压:读两机电压,应不同(速率错开)且在合理范围 ----
const cards = await page.locator('.card-batt').allTextContents();
const volts = cards.map((c) => parseFloat(c.replace(/[^\d.]/g, ''))).filter((v) => !Number.isNaN(v));
ok(`电池有读数（${volts.length} 台,范围 ${Math.min(...volts).toFixed(1)}~${Math.max(...volts).toFixed(1)}V）`, volts.length >= 6 && Math.min(...volts) > 11 && Math.max(...volts) < 13);
const uniqueVolts = new Set(volts.map((v) => v.toFixed(2)));
ok(`各机电压错开（${uniqueVolts.size} 种值）`, uniqueVolts.size >= 3, [...uniqueVolts].join(','));

// ---- 2. 路径平滑:进编辑,V 字队形(有折角)→ 平滑 → 航点数增加;撤销恢复 ----
await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).click(); // Workspace 六页导航
await page.locator('.editor-bar').waitFor();
await page.locator('.formation-select').selectOption('vee'); // 2 航点/机——直线无折角,先用演示
await page.waitForTimeout(200);
const before = await page.locator('.editor-wp-bg, .editor-wp').count();
// 「恢复演示」收在检查器「编辑工具」折叠组内(Workspace 六页改版)——先展开再点
await openEditToolsGroup(page);
await page.getByRole('button', { name: /恢复演示/ }).click(); // 25 航点含折角
await page.waitForTimeout(300);
const demoN = await page.locator('.editor-wp-bg, .editor-wp').count();
await page.getByRole('button', { name: /平滑/ }).click();
await page.waitForTimeout(400);
const after = await page.locator('.editor-wp-bg, .editor-wp').count();
ok(`平滑加密（${demoN} → ${after} 航点标记）`, after > demoN);
ok('平滑后撤销可用', !(await page.getByRole('button', { name: /撤销/ }).isDisabled()));
await page.getByRole('button', { name: /撤销/ }).click();
await page.waitForTimeout(300);
const restored = await page.locator('.editor-wp-bg, .editor-wp').count();
ok(`撤销恢复（${restored} = ${demoN}）`, restored === demoN);

// ---- 3. 走廊开关 ----
const toggle = page.locator('.editor-corridor-toggle');
await toggle.click();
await page.waitForTimeout(200);
ok('走廊圆渲染', (await page.locator('.editor-corridor-ring').count()) > 10);
await toggle.click();
await page.waitForTimeout(200);
ok('走廊圆关闭', (await page.locator('.editor-corridor-ring').count()) === 0);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
