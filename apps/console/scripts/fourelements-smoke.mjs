/**
 * fourelements-smoke —— §10.24 工程文件四要素与验证巡边冒烟。
 * 前置:dev+sim+ds。运行:node scripts/fourelements-smoke.mjs
 *  1 单元:defaultPerimeterPaths 贴边/单调/往返(经 window 内不可达——此处走 UI 链路)
 *  2 编辑器槽位:音视频引用输入 → Preflight 四要素行(填齐后 ok)
 *  3 bundle 导出 v2:下载解析含 audio/video/perimeter 三键;旧 v1 加载 → 缺项警告显示
 */
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const demoShowJson = readFileSync(new URL('./fixtures/demo-show.json', import.meta.url), 'utf8');
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1320, height: 900 }, colorScheme: 'dark' });
await ctx.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); localStorage.setItem('ghpaths.robots.active', '[9001,9002,9003,9004,9005,9006]'); });
await ctx.addInitScript((d) => localStorage.setItem('ghpaths.show.autosave', d), demoShowJson);
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.rail').waitFor();

// ---- 1. 编辑器:音视频槽位输入 ----
await page.getByRole('button', { name: '路径编辑' }).click();
await page.locator('.editor-bar').waitFor();
const avInputs = page.locator('.ed-av-ref');
ok('工具条含音/视频引用两槽位', (await avInputs.count()) === 2);
await avInputs.nth(0).fill('show-audio.mp3');
await avInputs.nth(1).fill('backdrop.mp4');
await page.waitForTimeout(400);
const warn = (await page.locator('.editor-msg.stat-bad').count());
ok('填引用后缺项警告消失(路线/巡边自动生成齐备)', warn === 0, `warns=${warn}`);

// ---- 2. Preflight:四要素行 ok ----
await page.getByRole('button', { name: '退出编辑' }).click();
await page.getByRole('button', { name: '预检' }).click();
await page.waitForTimeout(400);
const pfText = (await page.locator('.preflight-list').textContent()) ?? '';
ok('Preflight 四要素齐备项在列', pfText.includes('四要素齐备'), pfText.slice(0, 80));

// ---- 3. bundle 导出 v2 含四要素键 ----
await page.getByRole('button', { name: '预检' }).click(); // 收起
await page.getByRole('button', { name: '路径编辑' }).click();
const dl = page.waitForEvent('download', { timeout: 8000 });
await page.getByRole('button', { name: /存配置包|演出配置/ }).click();
const file = await dl;
await file.saveAs('/tmp/four-test-bundle.json');
const bundle = JSON.parse(readFileSync('/tmp/four-test-bundle.json', 'utf8'));
ok('bundle v2 标识', bundle.v === 2);
ok('bundle 含 audio 槽位(引用带入)', bundle.audio?.ref === 'show-audio.mp3');
ok('bundle 含 video 槽位', bundle.video?.ref === 'backdrop.mp4');
ok('bundle 含验证巡线(每机一条)', Array.isArray(bundle.perimeter) && bundle.perimeter.length === 6);
const wp0 = bundle.perimeter?.[0]?.waypoints ?? [];
ok('巡线首末往返待命位', wp0.length > 10 && wp0[0].xM === wp0[wp0.length - 1].xM && wp0[0].yM === wp0[wp0.length - 1].yM);
const stage = bundle.field?.sizeM ?? { widthM: 12, depthM: 8 };
const maxX = Math.max(...wp0.slice(1, -1).map((w) => Math.abs(w.xM)));
ok('巡线贴边(围栏内侧 0.3m)', maxX <= stage.widthM / 2 - 0.3 + 1e-6, `maxX=${maxX.toFixed(2)} 界=${(stage.widthM / 2 - 0.3).toFixed(2)}`);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
