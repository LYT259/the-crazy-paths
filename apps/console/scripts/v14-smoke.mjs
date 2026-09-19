/**
 * v1.14 冒烟:硬件画像(卡片🖥图标+topic 浏览器 hardware 行) + 更新角标不阻塞。
 * 前置:dev+sim。运行:node scripts/v14-smoke.mjs
 */
import { launchChromium } from './smoke-browser.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const browser = await launchChromium();
const ctx = await browser.newContext({ viewport: { width: 1320, height: 900 } });
await ctx.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); localStorage.setItem('ghpaths.robots.active', '[9001,9002,9003,9004,9005,9006]'); });
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.rail').waitFor();
// §机器管理(2026-08-27):默认 1 台 0 在线——机队注入 6 台后一键连接
// §1d:机器坞已迁入 rail 机器视图——先进视图再一键连接
await page.locator('.workspace-nav .rail-btn', { hasText: '机器' }).click(); // Workspace 六页导航
await page.locator('.rm-connect-all').click();
for (let i = 0; i < 40; i++) { if (await page.locator('.robot-card[data-live="true"]').count() >= 6) break; await page.waitForTimeout(500); }
await page.waitForTimeout(1000); // hardware topic 首帧

// 1. 卡片硬件图标
const hwIcons = await page.locator('.card-hw').count();
ok(`硬件图标 ${hwIcons}/6`, hwIcons === 6);
const hwTitle = await page.locator('.card-hw').first().getAttribute('title');
ok(`硬件悬停信息（${(hwTitle ?? '').slice(0, 25)}）`, /roboRIO 2\.0/.test(hwTitle ?? ''), hwTitle);

// 2. Topic 浏览器含 hardware 行（Workspace 六页:遥测/Topic 收在「开演检查」页的「诊断」折叠组内）
await page.locator('.workspace-nav .rail-btn', { hasText: '开演检查' }).click(); // Workspace 六页导航
await page.locator('details.diagnostic-details > summary').click();
await page.locator('.topic-browser').waitFor();
await page.locator('.topic-browser summary').click();
await page.waitForTimeout(300);
const hwRows = await page.locator('.topic-browser td', { hasText: 'roboRIO' }).count();
ok(`Topic 浏览器 hardware 行（${hwRows} 行）`, hwRows >= 1);

// 3. 更新角标:浏览器模式无 session → 不显示(不崩溃)
ok('更新角标浏览器模式不显示', (await page.locator('.upd-badge').count()) === 0);

// 4. 后端抽象:backend.ts 存在(代码层面;冒烟验证 multi-DS 仍正常工作)
//    机器卡只渲染在侧栏「机器」页——从「开演检查」页切回去再看
await page.locator('.workspace-nav .rail-btn', { hasText: '机器' }).click();
for (let i = 0; i < 20; i++) { if (await page.locator('.card-batt').filter({ hasText: /V/ }).count() >= 6) break; await page.waitForTimeout(500); }
ok('multi-DS 仍工作(抽象不改行为)', (await page.locator('.card-batt').filter({ hasText: /V/ }).count()) >= 1);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
