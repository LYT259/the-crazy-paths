/**
 * smoke-browser —— GUI 冒烟的浏览器入口（2026-09-18 新增）。
 *
 * 为什么要这一层：ADR-0021 / 报告 §7.7 写的测试链口径是「playwright-core + 系统 Chrome」
 * （`scripts/stress-test.mjs` 一直就是 `channel: 'chrome'`），但 26 个冒烟脚本硬调
 * `chromium.launch({ headless: true })`——那等价于要求本机先 `npx playwright install`
 * 拉 178MB 自带浏览器。2026-09-18 实测：本机 ms-playwright 缓存缺失时，整套 GUI 门禁
 * 26/26 全红在启动浏览器这一步，与被测代码无关。
 *
 * 优先级：
 *   GH_SMOKE_EXECUTABLE=<绝对路径>   → 用指定浏览器
 *   GH_SMOKE_CHANNEL=<channel>       → 指定 channel（默认 chrome；Edge 可用 msedge）
 *   GH_SMOKE_CHANNEL=bundled         → 强制用 playwright 自带 chromium（原行为）
 *   以上都不适用                      → channel:'chrome' 失败后自动回落自带 chromium
 */
import { chromium } from 'playwright-core';

/** @param {import('playwright-core').LaunchOptions} [options] */
export async function launchChromium(options = {}) {
  const base = { headless: true, ...options };
  const { GH_SMOKE_EXECUTABLE, GH_SMOKE_CHANNEL } = process.env;

  if (GH_SMOKE_EXECUTABLE) return chromium.launch({ ...base, executablePath: GH_SMOKE_EXECUTABLE });
  if (GH_SMOKE_CHANNEL === 'bundled') return chromium.launch(base);

  const channel = GH_SMOKE_CHANNEL || 'chrome';
  try {
    return await chromium.launch({ ...base, channel });
  } catch (err) {
    const first = err instanceof Error ? err.message.split('\n')[0] : String(err);
    console.warn(`[smoke] 系统浏览器 channel=${channel} 不可用（${first}）→ 回落 playwright 自带 chromium`);
    return chromium.launch(base);
  }
}

/**
 * 展开编辑器检查器里的「编辑工具」折叠组（`details.inspector-group`）。
 * Workspace 六页改版后「恢复演示」等散落入口收进这个默认折叠的组里，
 * 未展开时按钮不存在于可点击区域——冒烟脚本点它必然超时。
 */
export async function openEditToolsGroup(page) {
  return openInspectorGroup(page, /编辑工具|Editing tools|編輯工具/);
}

/** 展开编辑器检查器里指定标题的折叠组（`details.inspector-group`,默认收起） */
export async function openInspectorGroup(page, title) {
  const group = page.locator('details.inspector-group').filter({ hasText: title }).first();
  await group.waitFor({ state: 'visible' });
  if ((await group.getAttribute('open')) === null) await group.locator('summary').click();
  return group;
}

/**
 * 打开偏好设置窗口的「场地」分节，返回窗口定位器。
 * 2026-09 起偏好设置 = 分类窗口（`.settings-window` + `.settings-nav-item`，
 * 分节 general/field/safety/ai/updates）——场地管理入口只在「场地」分节里。
 * 调用前需自行 ⌘, 打开窗口。
 */
export const openFieldSection = (page) => openPrefsSection(page, /场地|Field|場地/);

/** 打开偏好设置窗口的指定分节（label 正则）并返回窗口定位器 */
export async function openPrefsSection(page, label) {
  const win = page.locator('.settings-window');
  await win.waitFor({ state: 'visible' });
  const nav = win.locator('.settings-nav-item', { hasText: label });
  if ((await nav.getAttribute('aria-selected')) !== 'true') await nav.click();
  return win;
}

/**
 * 关掉偏好设置窗口。场地弹窗等叠在其上时一次 Escape 只退最上层,
 * 而 `.settings-overlay` 会持续拦截指针事件——循环 Escape 直到窗口消失。
 */
export async function closePrefs(page) {
  for (let i = 0; i < 4 && (await page.locator('.settings-window').count()) > 0; i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
}
