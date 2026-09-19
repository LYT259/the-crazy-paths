/**
 * 仿真预演 GUI 冒烟：编辑模式 → 预演播放（幽灵机器人/走针/时间读数推进）→
 * 暂停（时间停）→ 回起点 → 实时间距读数存在。
 * 前置：dev(5173)。运行：node scripts/editor-preview-smoke.mjs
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
const ctx = await browser.newContext({ viewport: { width: 1100, height: 840 } });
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
await page.locator('.workspace-nav .rail-btn', { hasText: '路径编排' }).click(); // Workspace 六页导航
await page.locator('.editor-bar').waitFor();

const readout = () => page.locator('.pv-readout').textContent();

// ---- 1. 预演播放 ----
await page.getByRole('button', { name: /预演/ }).click();
await page.waitForTimeout(300);
const ghosts = await page.locator('.editor-ghost-body').count();
ok(`幽灵机器人渲染（${ghosts} 台）`, ghosts === 6);
ok('走针渲染', (await page.locator('.show-timeline-playhead').count()) === 1);
const t1 = await readout();
await page.waitForTimeout(1500);
const t2 = await readout();
ok(`时间读数推进（${(t1 ?? '').slice(0, 8)} → ${(t2 ?? '').slice(0, 8)}）`, t1 !== t2, `t1=${t1}`);
ok('实时间距读数存在', /此刻间距/.test(t2 ?? ''), t2);

// ---- 2. 暂停 → 时间停走 ----
await page.getByRole('button', { name: /暂停/ }).click();
const t3 = await readout();
await page.waitForTimeout(800);
const t4 = await readout();
ok('暂停后时间停走', t3 === t4, `${t3} vs ${t4}`);
ok('暂停后幽灵仍在（定格）', (await page.locator('.editor-ghost-body').count()) === 6);

// ---- 3. 回起点 ----
await page.locator('.editor-bar button[title="回起点"]').click();
const t5 = await readout();
ok('回起点（0.0s / 60.0s）', /0\.0s \/ 60\.0s/.test(t5 ?? ''), t5);

// ---- 3b. 点击时间轴选中行空白 → 预演跳转 ----
const row = page.locator('.show-timeline g:not(.show-timeline-row-dim)').first();
await row.scrollIntoViewIfNeeded();
const bb = await row.boundingBox();
const svgBox = await page.locator('.show-timeline svg').boundingBox();
// 点在行内 60% 处（避开标记;~36s）
await page.mouse.click(svgBox.x + svgBox.width * 0.6, bb.y + bb.height / 2);
await page.waitForTimeout(200);
const tSeek = await readout();
ok('点击时间轴跳转预演（≈36s）', /^3[5-7]\.\d+s \/ 60/.test(tSeek ?? ''), tSeek);

// ---- 4. 预演不产生录制（不经 NT/DS） ----
ok('无录制徽章（预演零副作用）', (await page.locator('.badge.rec').count()) === 0);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
