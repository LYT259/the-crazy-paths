[简体中文](./0021-no-chrome-runtime.zh-CN.md) | **English**

# ADR-0021: Zero Chrome dependency at runtime — works out of the box on Chrome-less machines

Date: 2026-08-27 · Status: Accepted

## Background

User instruction (2026-08-27): the software must run and work normally on machines without Google Chrome. Same-day verification: Tauri packaging uses the **system WebView** (macOS WKWebView / Windows WebView2 / Linux WebKitGTK); the bundle contains and detects no Chromium components; all Chrome references in the repo live in test scripts (playwright-core + system Chrome, `channel:'chrome'`), and playwright-core is already a devDependency. The "depends on Chrome" impression comes from the dev-era browser form and the test toolchain, not the product runtime.

## Decision

1. **Runtime red line**: `src/` app code must not call/detect/require Chrome; external links go through the system default browser (Tauri opener), with no browser special-casing.
2. **Release acceptance item**: every official version installs its dmg on a fresh Chrome-less macOS (clean VM or an uninstalled machine) → first run → a full simulated show; added to the release checklist.
3. **CI static check**: `src/` must contain no chrome/chromium references, preventing test dependencies from leaking into the runtime; playwright-core stays a devDependency.
4. **Optional**: parameterize the smoke scripts' channel (WebKit/Firefox headless) to reduce single-channel reliance — non-blocking.
5. Windows/Linux platform sessions confirm the same clause in their CI/verification (WebView2/WebKitGTK are system-provided).

## Consequences

- The guarantee mostly codifies an existing architectural fact — implementation cost ≈ 0; the value is acceptance and regression prevention;
- One item added to the release checklist (ADR-0007 v2); the Windows/Ubuntu platform guides' acceptance lists reference this ADR;
- Test scripts' Chrome reliance is unaffected (dev machines having Chrome suffices) but must never enter the release flow in any form.
