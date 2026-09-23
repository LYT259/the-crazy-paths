/**
 * v1.17 冒烟:AI 面板(按钮/面板/审批分级/安全门) + 名牌 + 路径导出回归。
 * 前置:dev+sim。运行:node scripts/v17-smoke.mjs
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
const ctx = await browser.newContext({ viewport: { width: 1320, height: 900 } });
await ctx.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); localStorage.setItem('ghpaths.robots.active', '[9001,9002,9003,9004,9005,9006]'); localStorage.setItem('ghpaths.ai.ui', 'on'); }); // 2026-09-23:AI 界面入口默认撤下——本套件用开关强制拉起,继续覆盖整条链路
await ctx.addInitScript((d) => localStorage.setItem('ghpaths.show.autosave', d), demoShowJson);
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.rail').waitFor();
// §机器管理(2026-08-27):默认 1 台 0 在线——机队注入 6 台后一键连接
// §1d:机器坞已迁入 rail 机器视图——先进视图再一键连接
await page.locator('.workspace-nav .rail-btn', { hasText: '机器' }).click();
await page.locator('.rm-connect-all').click();
for (let i = 0; i < 40; i++) { if (await page.locator('.robot-card[data-live="true"]').count() >= 6) break; await page.waitForTimeout(500); }

// AI 侧栏（2026-08-30 重做:首页=对话列表;进对话才见 composer;自绘下拉替代原生 select）
await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).click();
await page.locator('.editor-bar').waitFor();
await page.locator('.workspace-sidebar .ai-entry').click(); // AI 入口(默认撤下,本套件用 ghpaths.ai.ui=on 拉起)
await page.locator('.ai-panel').waitFor();
ok('AI 侧栏打开(并排非遮罩)', (await page.locator('.ai-overlay').count()) === 0);
ok('首页=对话列表', (await page.locator('.ai-threads').count()) === 1);
await page.locator('.ai-panel-head .ai-head-ghost', { hasText: '新对话' }).click(); // 新对话按钮在头部(v4)
await page.locator('.ai-composer').waitFor();
ok('进入聊天(composer 可见)', true);
ok('composer 输入行无散落下拉框', (await page.locator('.ai-input-row select').count()) === 0);
ok('面板无 ⚙ 设置入口(AI 设置统一在 Preferences)', (await page.locator('.ai-cfg-btn').count()) === 0 && (await page.locator('.ai-panel .ai-config').count()) === 0);
const aiCtl = page.locator('.ai-composer-controls .ai-ctl');
ok('composer 下沿控件（模型/权限下拉+思考两态 toggle）', (await aiCtl.count()) === 2 && (await page.locator('.ai-effort-toggle').count()) === 1, `ctls=${await aiCtl.count()}`);
const permVal = (await aiCtl.nth(1).textContent())?.trim();
ok('权限默认自动', permVal === '自动', permVal);
ok('输入框存在', (await page.locator('.ai-input-row input').count()) === 1);

// 权限下拉四档 + 完全访问在列
await aiCtl.nth(1).click();
const tierTexts = await page.locator('.ai-menu button').allTextContents();
ok('权限四档含 YOLO/完全访问', tierTexts.some((t) => t.includes('YOLO')) && tierTexts.some((t) => t.includes('完全访问')), JSON.stringify(tierTexts));
await page.keyboard.press('Escape');
await page.locator('.ai-dd-backdrop').click().catch(() => {});

// 无密钥时发送 → 简短提示
await page.locator('.ai-input-row input').fill('你好');
await page.locator('.ai-send').click();
await page.waitForTimeout(500);
const aiMsg = await page.locator('.ai-msg-assistant').last().textContent().catch(() => '');
ok('无密钥友好提示', /密钥|key/i.test(aiMsg ?? ''), aiMsg);

// 关面板 → 重开:对话列表保留,点入历史仍在（§4d）
await page.locator('.ai-panel-head button', { hasText: '✕' }).click();
ok('面板关闭', (await page.locator('.ai-panel').count()) === 0);
await page.locator('.workspace-sidebar .ai-entry').click();
await page.locator('.ai-panel').waitFor();
ok('重开回到列表且对话保留', (await page.locator('.ai-thread-row').count()) >= 1);
await page.locator('.ai-thread-row').first().click();
ok('点入后历史保留', (await page.locator('.ai-msg').count()) >= 2);
await page.getByRole('button', { name: /新对话/ }).click();
ok('新对话清空', (await page.locator('.ai-msg').count()) === 0);
await page.locator('.ai-panel-head button', { hasText: '✕' }).click();

// 名牌回归（退出编辑=侧栏切回现场演控——机器坞在编辑器外不渲染画布）
await page.locator('.workspace-nav .rail-btn', { hasText: '现场演控' }).click();
await page.getByRole('button', { name: '2D' }).click(); // 默认 3D,名牌在 2D 视图
await page.waitForTimeout(400);
ok('名牌仍在线', (await page.locator('.np-check').filter({ hasText: '✓' }).count()) === 6);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
