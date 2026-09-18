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
