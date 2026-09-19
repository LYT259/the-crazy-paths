/**
 * 批次 2 冒烟:航点事件编辑(设置炮塔事件→导出含 event) + 规划偏差显示(演出中)。
 * 前置:dev+sim+ds。运行:node scripts/batch2-smoke.mjs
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

// ---- 1. 事件编辑:进编辑,选航点,设炮塔事件 ----
await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).click(); // Workspace 六页导航
await page.locator('.editor-bar').waitFor();
await page.locator('.editor-wp:not(.editor-wp-terminal)').nth(2).click();
await page.waitForTimeout(200);
ok('事件编辑面板出现', (await page.locator('.wp-event-editor').count()) === 1);
await page.locator('.wp-event-editor select').selectOption('turret');
await page.waitForTimeout(200);
ok('角度输入出现', (await page.locator('.wp-event-editor input').count()) === 1);
await page.locator('.wp-event-editor input').fill('90');
await page.waitForTimeout(200);

// 导出验证 event 字段
// 存配置包按钮已迁入原生菜单(headless 不可点)——直接读 autosave 验证内容
const bundleData = await page.evaluate(() => localStorage.getItem('ghpaths.show.autosave'));
await page.waitForTimeout(300);
// 用编辑器导出 JSON 按钮不方便(无下载名)——直接读 localStorage autosave
const autosave = await page.evaluate(() => localStorage.getItem('ghpaths.show.autosave'));
const show = JSON.parse(autosave);
const withEvents = show.paths.flatMap((p) => p.waypoints).filter((w) => w.event);
ok(`event 入库（${withEvents.length} 个航点有事件）`, withEvents.length >= 1);
ok('炮塔角度 90°=π/2', withEvents.some((w) => w.event?.kind === 'turret' && Math.abs(w.event.angleRad - Math.PI / 2) < 0.01));

// 恢复演示清理
await openEditToolsGroup(page); // 「恢复演示」收在检查器「编辑工具」折叠组
await page.getByRole('button', { name: '恢复演示' }).click();
await page.locator('.workspace-nav .rail-btn', { hasText: '现场演控' }).click(); // 退出编辑=侧栏切页

// ---- 2. 规划偏差:演出中显示 ----
await page.getByRole('button', { name: '启动演出' }).click();
await page.locator('.badge.rec').waitFor({ timeout: 3000 });
await page.waitForTimeout(1500);
// §3b 演出纯净页:偏差提示等非演出内容隐藏（开演自动锁定）
ok('演出纯净页:偏差提示隐藏', (await page.locator('.dev-hint').count()) === 0);
await page.getByRole('button', { name: '结束演出' }).click();

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
