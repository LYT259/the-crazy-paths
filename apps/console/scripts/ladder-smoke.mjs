/**
 * ladder-smoke —— 首使能安全阶梯（§10.21 v1.24/ADR-0023）冒烟。
 * 前置:dev+sim+ds。运行:node scripts/ladder-smoke.mjs
 *  1 解锁仪式:Preferences 关干测试锁 → 双确认+四条件 → 解除即 P1
 *  2 Preflight 档位显示 + 升档确认 P2
 *  3 running 态禁升降
 */
import { launchChromium, openPrefsSection } from './smoke-browser.mjs';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const demoShowJson = readFileSync(new URL('./fixtures/demo-show.json', import.meta.url), 'utf8');
const browser = await launchChromium();
const ctx = await browser.newContext({ viewport: { width: 1320, height: 900 }, colorScheme: 'dark' });
await ctx.addInitScript(() => { localStorage.setItem('ghpaths.lang', 'zh-CN'); localStorage.setItem('ghpaths.firstrun.v1', 'done'); localStorage.setItem('ghpaths.drytest', 'on'); localStorage.setItem('ghpaths.robots.active', '[9001,9002,9003,9004,9005,9006]'); });
await ctx.addInitScript((d) => localStorage.setItem('ghpaths.show.autosave', d), demoShowJson);
const page = await ctx.newPage();
await page.goto('http://localhost:5173/');
await page.locator('.rail').waitFor();
ok('干测试锁开启徽章在位', (await page.locator('header .badge.dry-badge').count()) === 1);

// ---- 1. 解锁仪式 ----
await page.keyboard.press('Meta+,'); // 偏好设置已迁入原生菜单(⌘,)
// 偏好设置=分类窗口:干测试锁在「安全」分节,关锁入口是按钮(非单选)
const prefs = await openPrefsSection(page, /安全|Safety/);
await prefs.locator('.settings-action', { hasText: /解除干测试锁/ }).click();
await page.locator('.ladder-ceremony').waitFor();
ok('点关锁弹解除仪式(不直接关)', true);
const boxes = page.locator('.lc-conditions input[type="checkbox"]');
ok('四项条件清单', (await boxes.count()) === 4);
const btn1 = page.locator('.ladder-ceremony .prefs-options button').first();
ok('未勾选时确认不可点', await btn1.isDisabled());
for (let i = 0; i < 4; i++) await boxes.nth(i).check();
await btn1.click(); // 第一次确认
const btnText = (await btn1.textContent())?.trim() ?? '';
ok('第一次确认后变二次确认', btnText.includes('再次确认'), btnText);
await btn1.click(); // 第二次确认 → 解除 + P1
await page.waitForTimeout(400);
ok('仪式关闭且锁已解除', (await page.locator('header .badge.dry-badge').count()) === 0);
ok('解除即入 P1', (await page.evaluate(() => localStorage.getItem('ghpaths.ladder'))) === 'P1');
ok('仪式事件入审计环', (await page.evaluate(() => JSON.parse(localStorage.getItem('ghpaths.ladder.log') ?? '[]')[0]?.event)) === 'ceremony');

// ---- 2. Preflight 档位 + 升档 ----
await page.locator('.workspace-nav .rail-btn', { hasText: '开演检查' }).click(); // Workspace 六页导航
await page.waitForTimeout(400);
const badge = (await page.locator('.ladder-badge').textContent())?.trim() ?? '';
ok('Preflight 显示档位徽章 P1·5%', badge.includes('P1') && badge.includes('5%'), badge);
const pfRow = (await page.locator('.preflight-list li').allTextContents()).join(' ');
ok('Preflight 检查项含安全阶梯', pfRow.includes('安全阶梯'), pfRow.slice(0, 60));
await page.getByRole('button', { name: /升档 P2/ }).click();
await page.locator('.prefs-card h2', { hasText: '升档确认' }).waitFor();
await page.getByRole('button', { name: '确认升档' }).click();
await page.waitForTimeout(300);
const badge2 = (await page.locator('.ladder-badge').textContent())?.trim() ?? '';
ok('升档后 P2·25%', badge2.includes('P2') && badge2.includes('25%'), badge2);
ok('localStorage P2', (await page.evaluate(() => localStorage.getItem('ghpaths.ladder'))) === 'P2');

// ---- 3. running 态禁升降 ----
await page.locator('.workspace-nav .rail-btn', { hasText: '机器' }).click(); // Workspace 六页导航
await page.locator('.rm-connect-all').click();
for (let i = 0; i < 40; i++) { if (await page.locator('.robot-card[data-live="true"]').count() >= 6) break; await page.waitForTimeout(500); }
await page.locator('.workspace-nav .rail-btn', { hasText: '现场演控' }).click(); // Workspace 六页导航
await page.getByRole('button', { name: '启动演出' }).click();
await page.waitForTimeout(1500);
const upBtn = page.getByRole('button', { name: /升档|降回/ });
let locked = true;
const n = await upBtn.count();
for (let i = 0; i < n; i++) if (!(await upBtn.nth(i).isDisabled())) locked = false;
ok('演出进行中升降档全部禁用', locked, `buttons=${n}`);
await page.getByRole('button', { name: '结束演出' }).click();
await page.waitForTimeout(500);

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
