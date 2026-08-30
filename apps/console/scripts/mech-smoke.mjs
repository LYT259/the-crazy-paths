/**
 * 机构遥测全链冒烟：sim 发布 → nt-link 订阅 → 图表渲染 → 录制入库 → 导出含 mech 行。
 * 前置：dev+sim+ds。运行：node scripts/mech-smoke.mjs
 */
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
await ctx.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); });
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.rail').waitFor();
for (let i = 0; i < 30; i++) {
  const t = await page.locator('header .badge').first().textContent();
  if (/6\/6/.test(t ?? '')) break;
  await page.waitForTimeout(500);
}

// 1. 图表出现且三通道图例有实时数值
await page.locator('.mech-card').waitFor({ timeout: 8000 });
await page.waitForTimeout(2500);
const legend = await page.locator('.mech-legend').textContent();
ok('图例三通道有数值', /速度目标 [\d.-]+/.test(legend ?? '') && /速度实测 [\d.-]+/.test(legend ?? '') && /电压 [\d.-]+/.test(legend ?? ''), legend);
const v1 = await page.locator('.mech-legend').textContent();
await page.waitForTimeout(1200);
const v2 = await page.locator('.mech-legend').textContent();
ok('数值实时更新', v1 !== v2);

// 2. 曲线渲染（svg path 三条）
const paths = await page.locator('.mech-card svg path.mech-line').count();
ok(`曲线渲染（${paths} 条）`, paths === 3);

// 3. 换机器人选择器
await page.locator('.mech-robot-select').selectOption({ index: 2 });
await page.waitForTimeout(1200);
const title = await page.locator('.mech-card .chart-title').textContent();
ok(`切换机器人（${title}）`, /9003/.test(title ?? ''), title);

// 4. 开演录制 → 导出 → mech 行入日志
await page.locator('.mech-robot-select').selectOption({ index: 0 });
await page.getByRole('button', { name: '启动演出' }).click();
await page.locator('.badge.rec').waitFor({ timeout: 3000 });
await page.waitForTimeout(3000);
await page.getByRole('button', { name: '结束演出' }).click();
await page.getByRole('button', { name: '导出日志' }).waitFor({ timeout: 3000 });
const dl = page.waitForEvent('download', { timeout: 5000 });
await page.getByRole('button', { name: '导出日志' }).click();
const d = await dl;
await d.saveAs('/tmp/ghpaths-mech-test.jsonl');
const text = readFileSync('/tmp/ghpaths-mech-test.jsonl', 'utf8');
const mechLines = text.split('\n').filter((l) => l.includes('"type":"mech"')).length;
const chans = new Set(text.split('\n').filter((l) => l.includes('"type":"mech"')).map((l) => { try { return JSON.parse(l).channel; } catch { return '?'; } }));
ok(`日志含 mech 行（${mechLines} 条）`, mechLines > 100);
ok(`三通道都在录（${[...chans].join(',')}）`, chans.size === 3);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
