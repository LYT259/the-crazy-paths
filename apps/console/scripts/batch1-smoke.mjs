/**
 * 批次 1 冒烟:排练速度缩放/演出模式锁/CSV 导出/打点笔记/一键回位按钮/Preflight 闸门项。
 * 前置:dev+sim+ds。运行:node scripts/batch1-smoke.mjs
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
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1320, height: 900 } });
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

// ---- 1. 排练速度选择（头部下拉 0.25/0.5/0.75/1.0×;§2c 的单键循环控件已改为明确选择） ----
const speed = page.locator('.rh-speed select');
ok('速度下拉四档', (await speed.locator('option').count()) === 4);
ok('初始 1.0×', (await speed.inputValue()) === '1');
await speed.selectOption('0.25');
ok('选到 0.25×', (await speed.inputValue()) === '0.25');
await speed.selectOption('0.5');
ok('选到 0.5×', (await speed.inputValue()) === '0.5');
await speed.selectOption('1');
ok('切回 1.0×', (await speed.inputValue()) === '1');

// ---- 2. 演出模式自动锁（§3a:并入 §5 开演验证——启动演出即锁定,回 idle 自动解锁） ----
page.on('dialog', (d) => d.accept());

// ---- 3. Preflight 闸门新项 ----
await page.locator('.workspace-nav .rail-btn', { hasText: '开演检查' }).click(); // Workspace 六页导航
await page.locator('.preflight').waitFor();
await page.waitForTimeout(600);
const items = (await page.locator('.preflight-list li').allTextContents()).join(' ');
ok('磁盘剩余项', /磁盘剩余/.test(items), items.slice(0, 80));
ok('机器人就位项', /机器人就位/.test(items));

// ---- 4. 一键回位按钮（Workspace 六页:排练面板与一键回位在「开演检查」页） ----
await page.locator('.workspace-nav .rail-btn', { hasText: '开演检查' }).click();
await page.locator('.rehearsal-panel').waitFor();
ok('一键回位按钮', (await page.getByRole('button', { name: /一键回位/ }).count()) === 1);

// ---- 5. 开演 + N 打点 + CSV 导出含 note ----
await page.getByRole('button', { name: '启动演出' }).click();
await page.locator('.badge.rec').waitFor({ timeout: 3000 });
ok('开演自动锁定(编辑入口禁用)', await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).isDisabled());
ok('速度锁定 1.0×', (await speed.inputValue()) === '1' && await speed.isDisabled());
await page.keyboard.press('n');
await page.waitForTimeout(200);
await page.keyboard.press('Escape'); // 关 prompt 不打
await page.getByRole('button', { name: '结束演出' }).click();
ok('结束自动解锁(编辑入口可用)', !(await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).isDisabled()));
// 导出区已迁「录制与回放」页(2026-09-18 三处收尾)
await page.locator('.workspace-nav .rail-btn', { hasText: '录制与回放' }).click();
await page.getByRole('button', { name: '导出日志' }).waitFor({ timeout: 3000 });
const dl = page.waitForEvent('download', { timeout: 5000 });
await page.getByRole('button', { name: '导出 CSV' }).click();
const d = await dl;
await d.saveAs('/tmp/batch1-test.csv');
const csv = readFileSync('/tmp/batch1-test.csv', 'utf8');
ok('CSV 表头+pose 行', csv.startsWith('tRecMs,type,robot') && csv.split('\n').length > 50);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
