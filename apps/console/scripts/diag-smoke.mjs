/**
 * diag-smoke —— 诊断包一键导出（§10.22 v1.24/ADR-0023）冒烟。
 * 前置:dev+sim+ds。运行:node scripts/diag-smoke.mjs
 *  1 录一小段演出 → 导出按钮区出现「导出诊断包」
 *  2 弹窗现象速记 → 导出 → 下载 zip
 *  3 解包验证:manifest/show-log/show-bundle/links/alarms 五件齐
 *  4 红线:密钥不入包(先在设置里放一个 sk- 测试密钥,包内容全局扫)
 */
import { chromium } from 'playwright-core';
import { readFileSync, rmSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const demoShowJson = readFileSync(new URL('./fixtures/demo-show.json', import.meta.url), 'utf8');
const OUT = '/tmp/ghpaths-diag-test';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1320, height: 900 }, colorScheme: 'dark' });
await ctx.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); localStorage.setItem('ghpaths.robots.active', '[9001,9002,9003,9004,9005,9006]'); localStorage.setItem('ghpaths.ai.key', 'sk-test-secret-key-1234567890abcdef'); });
await ctx.addInitScript((d) => localStorage.setItem('ghpaths.show.autosave', d), demoShowJson);
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.rail').waitFor();
// 连机队 + 开演 3 秒形成日志
await page.locator('.workspace-nav .rail-btn', { hasText: '机器' }).click();
await page.locator('.rm-connect-all').click();
for (let i = 0; i < 40; i++) { if (await page.locator('.robot-card[data-live="true"]').count() >= 6) break; await page.waitForTimeout(500); }
await page.locator('.workspace-nav .rail-btn', { hasText: '现场演控' }).click();
await page.getByRole('button', { name: '启动演出' }).click();
await page.waitForTimeout(3000);
await page.getByRole('button', { name: '结束演出' }).click();
await page.locator('.workspace-nav .rail-btn', { hasText: '录制与回放' }).click(); // 导出区已迁录制与回放页
await page.getByRole('button', { name: '导出日志' }).waitFor({ timeout: 3000 });

// 入口在位 + 弹窗
const diagBtn = page.getByRole('button', { name: '导出诊断包' });
ok('导出按钮区出现「导出诊断包」', (await diagBtn.count()) === 1);
await diagBtn.click();
await page.locator('.prefs-card textarea.dg-note').waitFor();
ok('弹窗含现象速记输入', true);
await page.locator('.dg-note').fill('冒烟测试:02 号机起步后偏移');
const dl = page.waitForEvent('download', { timeout: 8000 });
await page.getByRole('button', { name: '导出', exact: true }).click();
const file = await dl;
await file.saveAs(`${OUT}/diag.zip`);
ok('zip 已下载', true);

// 解包验证(store zip,unzip 可解)
try {
  execSync(`cd ${OUT} && (unzip -q diag.zip -d unpacked 2>/dev/null || python3 -m zipfile -e diag.zip unpacked/)`);
  const ls = execSync(`ls ${OUT}/unpacked`).toString().trim().split('\n');
  for (const want of ['manifest.md', 'show-log.jsonl', 'show-bundle.json', 'links.json', 'alarms.txt']) {
    ok(`包内含 ${want}`, ls.includes(want), ls.join(','));
  }
  const manifest = readFileSync(`${OUT}/unpacked/manifest.md`, 'utf8');
  ok('manifest 含现象速记', manifest.includes('02 号机起步后偏移'));
  ok('manifest 含版本与时间', manifest.includes('应用版本') && manifest.includes('导出时间'));
  const log = readFileSync(`${OUT}/unpacked/show-log.jsonl`, 'utf8');
  ok('演出日志非空(录制行)', log.split('\n').filter((l) => l.trim()).length > 10, `${log.length} bytes`);
  const links = readFileSync(`${OUT}/unpacked/links.json`, 'utf8');
  ok('链路快照含 6 机', (JSON.parse(links).robots ?? []).length === 6);
  // 红线:密钥绝不入包(全包内容扫描)
  const all = execSync(`cd ${OUT}/unpacked && cat * || true`).toString();
  ok('脱敏红线:sk- 密钥不入包', !all.includes('sk-test-secret'), '');
  ok('脱敏红线:不引用 ghpaths.ai.key', !all.includes('ghpaths.ai.key'));
} catch (e) {
  ok('zip 解包', false, String(e).slice(0, 120));
}

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
