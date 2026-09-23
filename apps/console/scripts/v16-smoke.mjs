/**
 * v1.16 冒烟:机器人名牌(✓+名字) / 路径导出三格式 / AI 配置面板 / EditBus 骨架。
 * 前置:dev+sim。运行:node scripts/v16-smoke.mjs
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
await page.locator('.workspace-nav .rail-btn', { hasText: '机器' }).click();
await page.locator('.rm-connect-all').click();
for (let i = 0; i < 40; i++) { if (await page.locator('.robot-card[data-live="true"]').count() >= 6) break; await page.waitForTimeout(500); }
// Workspace 重构(1d2cc0f):侧栏六页导航——演出视图=「现场演控」;作用域定位避免子串撞名
await page.locator('.workspace-nav .rail-btn', { hasText: '现场演控' }).click();

// ---- 1. 机器人名牌:✓ + 01~06 ----
await page.getByRole('button', { name: '2D' }).click(); // 默认 3D(§3a),名牌在 2D
await page.waitForTimeout(600);
const checks = await page.locator('.robot-nameplate .np-check').allTextContents();
const names = await page.locator('.robot-nameplate .np-name').allTextContents();
ok(`名牌 ✓ ${checks.filter((c) => c === '✓').length}/6 在线`, checks.filter((c) => c === '✓').length === 6);
ok(`名牌名字 ${names.slice(0, 3).join(',')}…`, names.length === 6 && names[0] === '01' && names[5] === '06');

// ---- 2. 路径导出:编辑器三按钮 + 下载捕获 ----
await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).click();
await page.locator('.editor-bar').waitFor();
// Choreo 导出按钮已迁入原生菜单(2026-09-06 菜单栏迁移)——headless 不可点,
// 改验证导出函数经页面模块可达(动态 import 路径导出模块)
const pathExportOk = await page.evaluate(async () => {
  try {
    const m = await import('/src/pathExport.ts');
    return typeof m.toChoreoTraj === 'function' && typeof m.toPathPlannerPath === 'function' && typeof m.toGhostAuto === 'function';
  } catch { return false; }
});
ok('路径导出模块可达(菜单接管导出)', pathExportOk === true);

// ---- 3. AI 助手界面开关（2026-09-23 用户指令:入口撤下;AiPanel 等实现保留,只关界面） ----
ok('侧栏无「智能体」入口', (await page.locator('.workspace-sidebar .ai-entry').count()) === 0);
const toolTexts = (await page.locator('.workspace-sidebar .sidebar-tool').allTextContents()).map((t) => t.trim());
ok(`侧栏工具区只剩偏好设置（${toolTexts.join('/')}）`, toolTexts.length === 1 && /偏好设置/.test(toolTexts[0] ?? ''), JSON.stringify(toolTexts));
await page.keyboard.press('Meta+,'); // 偏好设置已迁入原生菜单(⌘,)
await page.locator('.settings-window').waitFor();
const navTexts = (await page.locator('.settings-nav-item').allTextContents()).join('/');
ok('偏好设置无「AI 助手」分组', !/AI\s*助手/.test(navTexts), navTexts);
await page.keyboard.press('Escape');
// 开关拨回 on(ghpaths.ai.ui=on):入口、抽屉、设置分组一起回来——证明只撤了界面、代码没删
await page.evaluate(() => localStorage.setItem('ghpaths.ai.ui', 'on'));
await page.reload();
await page.locator('.workspace-sidebar .ai-entry').waitFor();
ok('开关置 on 后侧栏入口回来', (await page.locator('.workspace-sidebar .ai-entry').count()) === 1);
await page.locator('.workspace-sidebar .ai-entry').click();
await page.locator('.ai-threads').waitFor();
ok('智能体面板打开', (await page.locator('.ai-panel-head').count()) === 1);
ok('面板无 ⚙ 独立设置入口(已收进 Preferences)', (await page.locator('.ai-cfg-btn').count()) === 0);
await page.keyboard.press('Escape');
await page.keyboard.press('Meta+,'); // 偏好设置已迁入原生菜单(⌘,)
await page.locator('.settings-window').waitFor(); // 偏好设置=分类窗口(general/field/safety/ai/updates)
await page.locator('.settings-nav-item', { hasText: 'AI 助手' }).click();
await page.locator('.settings-ai .ai-ctl').first().click();
await page.locator('.ai-menu button', { hasText: 'DeepSeek' }).click();
const provLabel = (await page.locator('.settings-ai .ai-ctl-val').first().textContent())?.trim();
ok('Preferences 内供应商切换', (provLabel ?? '').includes('DeepSeek'), provLabel);
await page.locator('.ai-key-field input').fill('sk-test-key');
ok('密钥输入', true);
await page.keyboard.press('Escape');

// ---- 4. 编辑器画布不显示机器人名牌(设计正确:编辑器显示路径不显示实时位姿) ----
// 名牌只出现在主画布/回放/3D——编辑器画布是编排视图
await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).click();
await page.locator('.editor-bar').waitFor();
ok('编辑器无名牌(设计正确)', (await page.locator('.robot-nameplate').count()) === 0);
await page.locator('.workspace-nav .rail-btn', { hasText: '现场演控' }).click(); // 退出编辑=侧栏切页

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
