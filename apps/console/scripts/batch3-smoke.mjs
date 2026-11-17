/**
 * 批次 3 冒烟:静态障碍(放置→碰撞违规→移除)/ 演出报告导出 / 遥测数值表。
 * 前置:dev+sim+ds。运行:node scripts/batch3-smoke.mjs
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
await page.getByRole('button', { name: '机器' }).click();
await page.locator('.rm-connect-all').click();
for (let i = 0; i < 40; i++) { if (await page.locator('.robot-card[data-live="true"]').count() >= 6) break; await page.waitForTimeout(500); }

// ---- 1. 静态障碍 ----
await page.getByRole('button', { name: '路径编排' }).click();
await page.locator('svg.stage').waitFor();
// 障碍开关在「演出场地」inspector 折叠组里(1d2cc0f 工作流重构后 .editor-bar 不复存在)——先开组再点
await page.locator('.inspector-group summary', { hasText: '演出场地' }).click();
await page.getByRole('button', { name: '障碍', exact: true }).click();
// 在画布中央点击放障碍（演示路径穿过中央→应出违规）
const svgEl = page.locator('svg.stage');
await svgEl.scrollIntoViewIfNeeded();
const svg = await svgEl.boundingBox();
await page.mouse.click(svg.x + svg.width / 2, svg.y + svg.height / 2);
await page.waitForTimeout(400);
ok('障碍渲染', (await page.locator('.editor-obstacle').count()) === 1);
const viol = await page.locator('.inspector-group .editor-violation').textContent().catch(() => null);
ok(`碰撞违规联动（${(viol ?? '').slice(0, 16)}）`, /距障碍/.test(viol ?? ''), viol);
// 再点同位置移除
await svgEl.scrollIntoViewIfNeeded();
const svg2 = await svgEl.boundingBox();
await page.mouse.click(svg2.x + svg2.width / 2, svg2.y + svg2.height / 2);
await page.waitForTimeout(300);
ok('点击移除障碍', (await page.locator('.editor-obstacle').count()) === 0);
await page.getByRole('button', { name: '障碍', exact: true }).click(); // 关模式
// 「退出编辑」按钮随 .editor-bar 一同移除——直接走 rail 导航

// ---- 2. 演出报告 ----
await page.getByRole('button', { name: '现场演控' }).click();
await page.getByRole('button', { name: '启动演出' }).click();
await page.locator('.badge.rec').waitFor({ timeout: 3000 });
await page.waitForTimeout(2000);
await page.getByRole('button', { name: '结束演出' }).click();
await page.getByRole('button', { name: '录制与回放' }).click();
await page.getByRole('button', { name: '导出日志' }).waitFor({ timeout: 3000 });
const dl = page.waitForEvent('download', { timeout: 5000 });
await page.getByRole('button', { name: '演出报告' }).click();
const d = await dl;
await d.saveAs('/tmp/batch3-report.md');
const md = readFileSync('/tmp/batch3-report.md', 'utf8');
ok('报告含标题', md.includes('# 演出报告'));
ok('报告含事件流', md.includes('- ') && /start|ended/.test(md));
ok('报告含电池表', md.includes('| 机器人 | 最低 | 结束 |'));

// ---- 3. 遥测数值表 ----
await page.getByRole('button', { name: '开演检查' }).click();
// 数值表在「诊断」折叠块里——先展开 details 再断言
await page.locator('.diagnostic-details summary', { hasText: '诊断详情' }).click();
await page.locator('.telemetry-table').waitFor();
const rows = await page.locator('.telemetry-table tbody tr').count();
ok(`数值表 ${rows} 行`, rows === 6);
const cell = await page.locator('.telemetry-table tbody tr').first().textContent();
ok('数值有读数', /V/.test(cell ?? ''), cell);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
