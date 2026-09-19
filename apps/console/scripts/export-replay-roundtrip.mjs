/**
 * 导出↔回放 往返 GUI 验证（playwright-core + 系统 Chrome）——清偿 IAB 环境受限项。
 * 真实手势链：开演（自动录制）→ 结束 → 导出 JSONL/WPILOG（捕获真实下载事件）→
 *            回放日志（真实文件上传,fire change 事件）→ 播放/拖动 → 退出回放。
 * 运行前置：dev(5173) + npm run sim + npm run ds 均已启动。
 * 运行：node scripts/export-replay-roundtrip.mjs
 */
import { launchChromium } from './smoke-browser.mjs';
import { mkdirSync, readFileSync, statSync } from 'node:fs';

const BASE = 'http://localhost:5173/';
const OUT = '/tmp/ghpaths-export-test';
mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

// 3a 后默认初始为空白编排——本用例依赖演示路径,经 autosave 注入恢复旧初始态
const demoShowJson = readFileSync(new URL('./fixtures/demo-show.json', import.meta.url), 'utf8');
const browser = await launchChromium();
const ctx = await browser.newContext({ acceptDownloads: true });
// 界面固定中文（顺带验证 zh-CN 持久化生效于流程文案）
await ctx.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); localStorage.setItem('ghpaths.robots.active', '[9001,9002,9003,9004,9005,9006]'); });
await ctx.addInitScript((d) => localStorage.setItem('ghpaths.show.autosave', d), demoShowJson);
const page = await ctx.newPage();
await page.goto(BASE);
await page.locator('.rail').waitFor();
// §机器管理(2026-08-27):默认 1 台 0 在线——机队注入 6 台后一键连接
// §1d:机器坞在 rail 机器视图——先进视图连接,再回演出视图
await page.locator('.workspace-nav .rail-btn', { hasText: '机器' }).click(); // Workspace 六页导航
await page.locator('.rm-connect-all').click();
for (let i = 0; i < 40; i++) { if (await page.locator('.robot-card[data-live="true"]').count() >= 6) break; await page.waitForTimeout(500); }

// ---- 1. 在线就绪（连接为显式动作 §机器管理——等 6 台 data-live） ----
for (let i = 0; i < 40; i++) {
  if ((await page.locator('.robot-card[data-live="true"]').count()) >= 6) break;
  await page.waitForTimeout(500);
}
ok('机器人在线（6/6）', (await page.locator('.robot-card[data-live="true"]').count()) === 6);
for (let i = 0; i < 20; i++) { if (await page.locator('.card-batt').filter({ hasText: /V/ }).count() >= 6) break; await page.waitForTimeout(500); }
ok('multi-DS 链路就绪(电池读数)', (await page.locator('.card-batt').filter({ hasText: /V/ }).count()) >= 6);
// 就绪断言留在机器视图里——回演出视图再开演（§1d）
await page.locator('.workspace-nav .rail-btn', { hasText: '现场演控' }).click(); // Workspace 六页导航

// ---- 2. 开演 → 自动录制 ----
await page.getByRole('button', { name: '启动演出' }).click();
await page.locator('.badge.rec').waitFor({ timeout: 3000 });
ok('开演后录制徽章出现', true);
const rec1 = Number((await page.locator('.badge.rec').textContent())?.replace(/\D/g, '') ?? 0);
await page.waitForTimeout(5000);
const rec2 = Number((await page.locator('.badge.rec').textContent())?.replace(/\D/g, '') ?? 0);
ok(`录制行数增长（${rec1} → ${rec2}）`, rec2 > rec1 && rec2 > 50, `rec=${rec2}`);

// ---- 3. 结束演出 → 导出按钮出现 ----
await page.getByRole('button', { name: '结束演出' }).click();
// 导出区在「录制与回放」页(2026-09-18 三处收尾)
await page.locator('.workspace-nav .rail-btn', { hasText: '录制与回放' }).click();
await page.getByRole('button', { name: '导出日志' }).waitFor({ timeout: 3000 });
ok('结束后出现导出按钮', true);

// ---- 4. 导出 JSONL（真实下载事件） ----
const dl1 = page.waitForEvent('download', { timeout: 5000 });
await page.getByRole('button', { name: '导出日志' }).click();
const jsonlDl = await dl1;
const jsonlPath = OUT + '/showlog-test.jsonl';
await jsonlDl.saveAs(jsonlPath);
const jsonlBytes = statSync(jsonlPath).size;
const jsonlText = readFileSync(jsonlPath, 'utf8');
const jsonlLines = jsonlText.trim().split('\n').length;
ok(`导出 JSONL（${(jsonlBytes / 1024).toFixed(0)}KB, ${jsonlLines} 行）`, jsonlBytes > 1000 && jsonlLines > 50);
ok('JSONL 首行可解析为 JSON', (() => { try { JSON.parse(jsonlText.split('\n')[0]); return true; } catch { return false; } })());

// ---- 5. 导出 WPILOG（真实下载事件 + 魔数校验） ----
const dl2 = page.waitForEvent('download', { timeout: 5000 });
await page.getByRole('button', { name: '导出 WPILOG' }).click();
const wpiDl = await dl2;
const wpiPath = OUT + '/showlog-test.wpilog';
await wpiDl.saveAs(wpiPath);
const wpiHead = readFileSync(wpiPath).subarray(0, 6).toString('latin1');
ok(`导出 WPILOG（${(statSync(wpiPath).size / 1024).toFixed(0)}KB）`, statSync(wpiPath).size > 1000);
ok('WPILOG 魔数 = "WPILOG"', wpiHead === 'WPILOG', `head="${wpiHead}"`);

// ---- 6. 回放：真实文件上传（setInputFiles 触发 change,等价手选文件） ----
await page.getByRole('button', { name: '回放日志' }).waitFor({ timeout: 3000 });
const fileInput = page.locator('input[type="file"][accept*="jsonl"]');
ok('回放文件输入存在', await fileInput.count() === 1);
await fileInput.setInputFiles(jsonlPath);
await page.locator('.replay-bar').waitFor({ timeout: 5000 });
ok('上传后进入回放模式（回放条出现）', true);
await page.locator('header .badge:has-text("回放中")').waitFor({ timeout: 3000 });
ok('头部"回放中"徽章', true);
const statsText = await page.locator('.replay-stats').textContent();
ok(`回放统计含最窄间距（${statsText?.trim().slice(0, 40)}）`, /最窄间距/.test(statsText ?? ''));

// ---- 7. 回放播放与进度 ----
await page.getByRole('button', { name: '暂停回放' }).waitFor({ timeout: 3000 }).catch(() => {});
const t1 = await page.locator('.replay-time').textContent();
await page.getByRole('button', { name: /播放回放|继续/ }).click().catch(() => {});
await page.waitForTimeout(2000);
const t2 = await page.locator('.replay-time').textContent();
ok(`播放中时间推进（${t1?.slice(0, 8)} → ${t2?.slice(0, 8)}）`, t1 !== t2, `t1=${t1} t2=${t2}`);

// ---- 7b. 倍速与逐帧 ----
// 先停住播放（上一项检查遗留播放态会污染步进读数）
await page.getByRole('button', { name: '暂停回放' }).click().catch(() => {});
await page.waitForTimeout(200);
const cur0 = Number(await page.locator('input[type="range"]').inputValue());
await page.getByRole('button', { name: '⏭' }).click();
const cur1 = Number(await page.locator('input[type="range"]').inputValue());
ok(`步进 +100ms（${cur0} → ${cur1}）`, cur1 === cur0 + 100);
await page.keyboard.press('ArrowLeft');
const cur1b = Number(await page.locator('input[type="range"]').inputValue());
ok(`← 键步退（${cur1} → ${cur1b}）`, cur1b === cur1 - 100);
// 倍速:2× 播放 1.6s 墙钟 → 光标推进 ≈3.2s（容差 ±0.8s）
await page.locator('.replay-speed button').nth(2).click(); // 2×
await page.getByRole('button', { name: /播放回放|继续/ }).click().catch(() => {});
const tA = Number(await page.locator('input[type="range"]').inputValue());
await page.waitForTimeout(1600);
const tB = Number(await page.locator('input[type="range"]').inputValue());
ok(`2× 播放推进（${((tB - tA) / 1000).toFixed(1)}s / 1.6s 墙钟）`, tB - tA > 2000 && tB - tA < 4600);
ok('2× 高亮', await page.locator('.replay-speed button.active').textContent() === '2×');
await page.getByRole('button', { name: '暂停回放' }).click().catch(() => {});

// ---- 7b2. 回放模式 3D 可用（默认即 3D §3a;机构曲线面板已按 2026-08-27 指令删除）----
await page.waitForTimeout(1200);
ok('回放模式 3D 画布可用', (await page.locator('.stage3d canvas').count()) >= 1);
await page.getByRole('button', { name: '2D', exact: true }).click();
await page.waitForTimeout(400);

// ---- 7c. 对比回放:载入第二份录像（用刚导出的同一文件验证管线） ----
await page.getByRole('button', { name: /载入对比/ }).click();
await page.locator('input[type="file"][accept*="jsonl"]').last().setInputFiles(jsonlPath);
await page.waitForTimeout(500);
const ghostN = await page.locator('.replay-ghost .robot-body').count();
ok(`对比幽灵渲染（${ghostN} 台虚线轮廓）`, ghostN === 6);
const stats = await page.locator('.replay-stats').textContent();
ok('对比统计显示（对比场最窄）', /对比场最窄/.test(stats ?? ''), stats?.slice(0, 60));
await page.getByRole('button', { name: /对比：开/ }).click(); // 清除对比
await page.waitForTimeout(200);
ok('清除对比后幽灵移除', (await page.locator('.replay-ghost .robot-body').count()) === 0);

// ---- 8. 退出回放 → 回到就绪态 ----
await page.getByRole('button', { name: '退出回放' }).click();
await page.locator('.replay-bar').waitFor({ state: 'hidden', timeout: 3000 });
await page.locator('text=就绪').waitFor({ timeout: 3000 }).catch(() => {});
ok('退出回放回到就绪态', !(await page.locator('.replay-bar').isVisible().catch(() => false)));

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
console.log(`产物: ${jsonlPath} (${jsonlLines} 行) | ${wpiPath}`);
process.exit(fail > 0 ? 1 : 0);
