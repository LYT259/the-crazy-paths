/**
 * i18n GUI 冒烟（playwright-core + 系统 Chrome,headless）——ADR-0008 骨架 + ADR-0028 九语扩展。
 * 覆盖：默认跟随系统 → ⌘, 开 Preferences → 逐语言切换即时生效（含六门新语言与 he-IL RTL 镜像）
 *       → 语言列表口径（跟随系统钉顶 + 英文名 A→Z + 自称显示）→ 检测链（精确 region→主语言→en-US）
 *       → localStorage 持久化（reload 保持）→ 跟随系统恢复 → Esc 关闭。
 * 运行：node scripts/i18n-gui-smoke.mjs（需 dev server 在 5173）
 */
import { launchChromium } from './smoke-browser.mjs';

const BASE = 'http://localhost:5173/';
let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const browser = await launchChromium();
const ctx = await browser.newContext({ locale: 'en-US' }); // 模拟英文系统 → 默认应 en-US
await ctx.addInitScript(() => localStorage.setItem('ghpaths.firstrun.v1', 'done')); // 首启向导不干扰
const page = await ctx.newPage();
await page.goto(BASE);
await page.waitForLoadState('domcontentloaded');

// ---- 1. 跟随系统：en-US 环境默认英文 ----
// Workspace 重构后 header 无常驻启动按钮——语言指示锚点改用侧栏「机器」按钮(三语言文案:Robots/机器/機器)
const agentText = async () => ((await page.locator('.workspace-nav .rail-btn').nth(1).textContent()) ?? '').trim();
let lang = await agentText();
ok('跟随系统:en-US 环境默认英文', lang === 'Robots', `lang="${lang}"`);

// ---- 2. ⌘, 打开 Preferences ----
await page.keyboard.press('Meta+,');
const dialog = page.locator('.settings-window'); // 偏好设置=分类窗口(Workspace/设置重构后)
await dialog.waitFor({ state: 'visible', timeout: 3000 });
ok('⌘, 打开 Preferences', await dialog.isVisible());
let prefTitle = await dialog.locator('.settings-titlebar h2').textContent();
ok('Preferences 标题随语言(英文)', prefTitle === 'Settings', `title="${prefTitle}"`);

// ---- 3. 切简体:立即生效 ----
await dialog.locator('.settings-choice', { hasText: '简体中文' }).click();
lang = await agentText();
ok('切简体:机器按钮即时切换', lang === '机器', `lang="${lang}"`);

// ---- 4. 切繁体（弹窗仍开着——⌘, 是切换语义,勿重复按） ----
await dialog.locator('.settings-choice', { hasText: '繁體中文（台灣）' }).click();
lang = await agentText();
// §1d:机器坞在侧栏「机器」页里——先关弹窗(遮罩挡侧栏),进视图再断言文案
await page.keyboard.press('Escape');
await page.locator('.workspace-nav .rail-btn').nth(1).click();
const hint = await page.locator('.rm-title').textContent();
ok('切繁体:机器按钮已转换', lang === '機器', `lang="${lang}"`);
ok('切繁体:提示文案已转换', /機|連|場|啟/.test(hint ?? ''), `hint="${hint?.slice(0, 30)}"`);

// ---- 5. 持久化:reload 后保持繁体 ----
await page.reload();
await page.waitForLoadState('domcontentloaded');
lang = await agentText();
const stored = await page.evaluate(() => localStorage.getItem('ghpaths.lang'));
ok('持久化:localStorage=zh-TW', stored === 'zh-TW', `stored="${stored}"`);
ok('持久化:reload 后仍繁体', lang === '機器', `lang="${lang}"`);

// ---- 6. reload 后弹窗已重置:⌘, 重开 + 跟随系统恢复 + Esc 关闭 ----
// （reload 后界面仍是繁体——选项文案也是繁体,故按位置取第一项 = 跟随系统）
await page.keyboard.press('Meta+,');
await dialog.waitFor({ state: 'visible', timeout: 3000 });
await dialog.locator('.settings-choice').first().click(); // reload 后回到通用分节,第一项=跟随系统
lang = await agentText();
ok('恢复跟随系统:回到英文(en-US 环境)', lang === 'Robots', `lang="${lang}"`);
await page.keyboard.press('Escape');
ok('Esc 关闭 Preferences', !(await dialog.isVisible().catch(() => false)));

// ---- 7. 侧栏偏好设置按钮打开（Workspace 重构:⚙ 随侧栏工具区） ----
await page.locator('.prefs-btn').click();
ok('侧栏偏好设置按钮打开 Preferences', await dialog.isVisible());

// ---- 8. 语言列表口径（ADR-0028）：「跟随系统」钉顶 + 其余按英文名 A→Z 显示自称 ----
const ORDER = ['简体中文', '繁體中文（香港）', '繁體中文（台灣）', 'English', 'Français (Canada)', 'עברית', '日本語', 'Português (Brasil)', 'Español (América Latina)', 'Türkçe'];
// 通用分节里有多个 radiogroup（语言/主题）——按"含简体中文"锁定语言那一组（自称不随界面语言变）
const langGroup = dialog.locator('.settings-choices').filter({ hasText: '简体中文' }).first();
const choiceTexts = (await langGroup.locator('.settings-choice').allTextContents()).map((t) => t.trim());
ok(`语言列表 ${ORDER.length} 项 + 跟随系统钉顶`,
  choiceTexts.length === ORDER.length + 1 && choiceTexts.slice(1).join('|') === ORDER.join('|') && !ORDER.includes(choiceTexts[0]),
  choiceTexts.join(' | '));

// ---- 8b. 繁体两制（§8.7 v1.33）：台/港各走自己的字形与词彙标准，且必须真的不同 ----
const tradProbe = async (label) => {
  await dialog.locator('.settings-choice', { hasText: label }).click();
  const texts = await page.locator('.workspace-nav .rail-btn, .project-summary-top h2, .project-steps li button').allTextContents();
  return { lang: await page.evaluate(() => document.documentElement.lang), blob: texts.join(' ') };
};
const twPack = await tradProbe('繁體中文（台灣）');
const hkPack = await tradProbe('繁體中文（香港）');
ok(`zh-TW 用台湾标准（${twPack.lang}）`, twPack.lang === 'zh-TW' && /台|舞臺|预|預/.test(twPack.blob));
ok(`zh-HK 用香港标准（${hkPack.lang}）`, hkPack.lang === 'zh-HK' && /启|啓|舞台/.test(hkPack.blob) && !/舞臺/.test(hkPack.blob));
ok('两地输出确有差异（两制未被合并）', twPack.blob !== hkPack.blob);

// ---- 9. 六门新语言逐个切换：即时生效、lang 属性正确、无简体中文残留、he-IL 走 RTL ----
const HAN = /[一-鿿]/;
const railText = async () => ((await page.locator('.workspace-nav .rail-btn').nth(1).textContent()) ?? '').trim();
for (const [endonym, code, dir] of [
  ['Español (América Latina)', 'es-MX', 'ltr'], ['Français (Canada)', 'fr-CA', 'ltr'],
  ['Türkçe', 'tr-TR', 'ltr'], ['Português (Brasil)', 'pt-BR', 'ltr'],
  ['עברית', 'he-IL', 'rtl'], ['日本語', 'ja-JP', 'ltr'],
]) {
  await dialog.locator('.settings-choice', { hasText: endonym }).click();
  const gotLang = await page.evaluate(() => document.documentElement.lang);
  const gotDir = await page.evaluate(() => document.documentElement.dir);
  const rail = await railText();
  const title = await dialog.locator('.settings-titlebar h2').textContent();
  ok(`${code}:切换生效（${rail} / ${(title ?? '').trim()}）`, gotLang === code && (gotDir || 'ltr') === dir && !!rail && rail !== '机器' && rail !== '機器'
    && (code === 'ja-JP' || !HAN.test(rail)), `lang=${gotLang} dir=${gotDir} rail="${rail}"`);
  if (dir === 'rtl') {
    const box = await page.locator('.workspace-sidebar').boundingBox();
    ok('he-IL:侧栏镜像到右侧（RTL 生效）', !!box && (box?.x ?? 0) > 600, `sidebar.x=${box?.x}`);
  }
}
await page.keyboard.press('Escape');

// ---- 10. 检测链：精确 region → 主语言 → en-US 兜底（新语境,不共享 localStorage） ----
for (const [locale, want] of [['es-MX', 'es-MX'], ['es-AR', 'es-MX'], ['fr-FR', 'fr-CA'], ['he-IL', 'he-IL'], ['ja-JP', 'ja-JP'], ['tr', 'tr-TR'], ['de-DE', 'en-US']]) {
  const probeCtx = await browser.newContext({ locale });
  const probe = await probeCtx.newPage();
  await probe.goto(BASE);
  await probe.waitForLoadState('domcontentloaded');
  await probe.locator('.workspace-nav').waitFor();
  const got = await probe.evaluate(() => document.documentElement.lang);
  ok(`检测链:${locale} → ${want}`, got === want, `got=${got}`);
  await probeCtx.close();
}

await browser.close();
console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
