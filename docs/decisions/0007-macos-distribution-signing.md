[简体中文](./0007-macos-distribution-signing.zh-CN.md) | **English**

# ADR-0007: Free macOS distribution — browser download primary + terminal/Homebrew parallel + in-app update

Date: 2026-08-19 · Status: Accepted (v2, same-day revision — the initial "buy Apple Developer Program for signing + notarization" decision was finalized by the user into fully free; revision history at the end)

## Background

User expectation: download .dmg → double-click → drag into Applications, no "malicious file" warning, no terminal, minimal Settings. First-hand verification 2026-08-19 (report §7.5):

- **AdvantageScope**: CI loads a Developer ID certificate + notarization credentials, zero-warning install — the only one of the three references that qualifies; **PathPlanner**: no signing step in CI; **Choreo**: maintainer says "let Tauri skip signing" (issue #428). The only regular zero-warning path = Apple Developer Program ($99/yr) + notarytool.
- **macOS 15 (Sequoia) removed the right-click→Open bypass**: first launch of an un-notarized app requires Settings → Privacy & Security → "Open Anyway" (+password); Gatekeeper only intercepts files with the quarantine attribute, which browser downloads attach (curl/in-app downloads/copies don't).
- **User's final call (2026-08-19), four points**: ① completely free, not a cent; ② no school/education fee waiver certification; ③ primary channel = direct browser download of the installer; ④ terminal / Homebrew remain parallel channels; the releases page carries both the installer and the install guide.

## Decision

1. **Free distribution, no developer account** (both the $99/yr and the education waiver are excluded; reopen the evaluation only if large-scale external zero-warning distribution is ever needed — record only).
2. **Primary channel: GitHub Releases browser download of the .dmg**. Accept a one-time "Open Anyway" ritual per Mac on first install (~30 s, no terminal); the same three-step illustrated guide (Chinese, with a screenshot of where "Open Anyway" lives) appears on the dmg background, the release notes, and the download page.
3. **Upgrades default to in-app update (Tauri updater)**: files downloaded by the app process carry no quarantine attribute and don't trigger Gatekeeper — only the first install needs approval; every later upgrade is zero-dialog. [Verified after packaging.]
4. **Parallel channels (zero dialogs, for internal/advanced users)**: a one-line terminal install script (curl download) and Homebrew (a cask in a self-maintained tap, e.g. `brew tap GH-FRC/ghpaths && brew install --cask ghpaths`).
5. **Releases page convention (user requirement, in the release checklist)**: every release fixedly contains — ① the installer (dmg etc.); ② the illustrated browser-install guide (with the three-step "Open Anyway" flow); ③ terminal and Homebrew commands. Made into a release template.
6. **Engineering red lines**: keep ad-hoc signing (Tauri default; stripping it from the build config is forbidden — a broken signature turns "Open Anyway" into a dead-end "damaged" dialog with only an xattr terminal escape); multi-DS and other subprocesses ship as sidecars inside the .app (bundle signature covers them; subprocesses don't trigger Gatekeeper individually); Info.plist declares `NSLocalNetworkUsageDescription` (the local-network prompt is an in-app dialog — click "Allow" and done; only a mistaken denial needs Settings, guided by the first-run wizard).

## Consequences

- First-install experience matches PathPlanner/Choreo, but guidance + in-app updates reduce it to "once per machine, ever";
- Manually re-downloading a new version in the browser still triggers one approval (docs steer users to in-app updates);
- Post-packaging verification list: ① dmg double-clicked on a fresh macOS walks the "Open Anyway" flow (not "damaged"); ② Tauri updater upgrade shows zero Gatekeeper dialogs; ③ sidecar subprocess local-network permission attributes to the parent app (one prompt covers main + multi-DS; if anomalous, move the DS socket into the main process); ④ Homebrew tap install is zero-dialog;
- Windows (SmartScreen) is a separate future decision; Mac follows this ADR.

## Revision history

- **v1 (2026-08-19 morning)**: buy Apple Developer Program ($99/yr) + Developer ID signing + notarytool, matching AdvantageScope's zero-warning experience.
- **v2 (2026-08-19, user's final call)**: fully free; browser download primary; terminal/Homebrew parallel; in-app update avoids per-version re-approval; releases carry the installer and the three-channel guide. v1 is void and kept only as decision history (this ADR had not yet merged to main; revised in place).
