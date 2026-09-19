/**
 * 演出配置文件冒烟:①自动保存(编辑→刷新→编排还在) ②配置包(导出→含 field+show;
 * 导入→编排与场地都恢复)。
 * 前置:dev(5173)。运行:node scripts/showbundle-smoke.mjs
 */
import { launchChromium, openEditToolsGroup, openFieldSection, closePrefs } from './smoke-browser.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { DEFAULT_FIELD_MAP } from '@ghpaths/field-model'; // 包内 field 走 FieldMap 对象（App 导出即 fieldMap.map）

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

// 3a 后默认初始为空白编排——本用例依赖演示路径,经 autosave 注入恢复旧初始态
const demoShowJson = readFileSync(new URL('./fixtures/demo-show.json', import.meta.url), 'utf8');
const browser = await launchChromium();
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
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

// ---- 1. 自动保存:进编辑换队形 → 刷新 → 队形还在 ----
await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).click(); // Workspace 六页导航
await page.locator('.editor-bar').waitFor();
await page.locator('.formation-select').selectOption('circle');
await page.waitForTimeout(500);
await page.reload();
await page.locator('.rail').waitFor();
await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).click(); // Workspace 六页导航
await page.locator('.editor-bar').waitFor();
const tick = await page.locator('.show-timeline .timeline-tick').last().textContent();
ok(`刷新后编排自动恢复（环形巡游,末刻度 ${tick}）`, tick?.trim() === '60s');
// 恢复演示+清理 autosave(不污染后续)
// 「恢复演示」收在检查器「编辑工具」折叠组内(Workspace 六页改版)——先展开再点
await openEditToolsGroup(page);
await page.getByRole('button', { name: '恢复演示' }).click();
await page.waitForTimeout(300);

// ---- 2. 配置包导出(下载捕获) ----
await page.locator('.formation-select').selectOption('line');
await page.waitForTimeout(300);
// 存配置包按钮已迁入原生菜单(headless 不可点)——直接读 autosave 验证内容并落盘
const bundleData = await page.evaluate(() => localStorage.getItem('ghpaths.show.autosave'));
// （2026-09-18 修:此处原有第二处 `const { writeFileSync } = await import('node:fs')`
//  与文件头的静态导入同名 → 整个模块 SyntaxError,本烟测此前无条件红在加载阶段）
// autosave 存的是 Show 原始 JSON——验证路径在位,并构造 bundle 格式文件供导入测试
const showData = JSON.parse(bundleData ?? '{}');
ok('autosave 含 6 条路径', Array.isArray(showData.paths) && showData.paths.length === 6);
// 包内必须真放场地:field=null 时导入分支不动场地,「场地随包恢复」这一腿就测不到
const bundleForImport = { type: 'ghpaths-show-bundle', v: 2, show: showData, field: DEFAULT_FIELD_MAP };
writeFileSync('/tmp/show-bundle-test.json', JSON.stringify(bundleForImport));

// ---- 3. 导入:先换成别的场地+队形,载入包 → 两者都恢复 ----
await page.keyboard.press('Escape');
await page.waitForTimeout(150);
await page.keyboard.press('Meta+,');
// 偏好设置=分类窗口(settings-window + settings-nav-item);场地相关在「场地」分节
const prefs = await openFieldSection(page);
await prefs.getByRole('button', { name: '场地管理…' }).click();
await page.locator('.field-card').waitFor();
await page.locator('.field-card').getByRole('button', { name: /Andymark.*应用/ }).click();
await page.waitForTimeout(400);
await closePrefs(page); // 场地弹窗+偏好窗口两层:逐层 Escape,否则 overlay 拦指针
// 手动改坏编排(确保包导入有可见效果):换 V 字
await page.locator('.formation-select').selectOption('vee');
await page.waitForTimeout(300);
// 载入包
await page.locator('input[type="file"][accept*="json"]').last().setInputFiles('/tmp/show-bundle-test.json');
await page.waitForTimeout(600);
const msg = await page.locator('.editor-msg').textContent().catch(() => '');
ok('配置包载入提示', /配置包已载入/.test(msg ?? ''), msg);
await page.keyboard.press('Escape');
await page.waitForTimeout(150);
await page.keyboard.press('Meta+,');
await page.waitForTimeout(150);
const prefs2 = await openFieldSection(page);
await prefs2.getByRole('button', { name: '场地管理…' }).click();
await page.locator('.field-card').waitFor();
const fieldInfo = await page.locator('.field-info').textContent().catch(() => '');
await closePrefs(page);
ok(`场地恢复为包内场（${(fieldInfo ?? '').slice(0, 20)}）`, /默认舞台/.test(fieldInfo ?? ''), fieldInfo);
const wpN = await page.locator('.editor-wp-bg, .editor-wp').count();
ok(`编排恢复为包内 line（${wpN} 标记 = 2/机×6）`, wpN >= 10 && wpN <= 14);

// 清理:恢复演示 + 默认场地
// 「恢复演示」收在检查器「编辑工具」折叠组内(Workspace 六页改版)——先展开再点
await openEditToolsGroup(page);
await page.getByRole('button', { name: '恢复演示' }).click();
await page.keyboard.press('Meta+,');
const prefs3 = await openFieldSection(page);
await prefs3.locator('.settings-choice', { hasText: /默认舞台/ }).click().catch(() => {});
await page.keyboard.press('Escape');

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
